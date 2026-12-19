/**
 * Supervisor pairing → global shift → technician pages browser verification.
 *
 * Run via: tests/run-shift-dashboard-pages-browser.ps1
 *
 * What this proves, through the real login and the real API routes against a
 * fresh synthetic Auth + Firestore emulator:
 *   1. before any pair or shift exists, a technician's My Shift reports the
 *      "global operational shift-control record is unavailable" state (the
 *      screenshot baseline);
 *   2. a supervisor signs in, creates the permanent pair through the
 *      /supervisor/technician-pairs form, and schedules the first global shift;
 *   3. both paired technicians see that shift on /technician instead of the
 *      unavailable state;
 *   4. the first technician starts the shift and joins it, so attendance is
 *      recorded;
 *   5. the second technician joins the same active shift and gets their own
 *      attendance record;
 *   6. every technician, supervisor and administrator page renders with a 200,
 *      no error boundary, no page errors and no shift-control error text.
 *
 * Safety: refuses to run outside the synthetic "demo-shiftchange-v2" emulator
 * project, refuses a busy port, refuses to import existing emulator data,
 * never writes an account file and never logs a password.
 */
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";

const runCli = promisify(execFile);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const project = "demo-shiftchange-v2";
const authHost = "127.0.0.1:9099";
const firestoreHost = "127.0.0.1:8080";
const port = Number(process.env.SDV_BROWSER_PORT ?? 3102);
// Next dev reports request.nextUrl.origin from its own "localhost" hostname, and
// the shift start route compares the browser origin against that value. Serving
// the browser from localhost keeps both sides identical.
const origin = `http://localhost:${port}`;
const browserChannel = process.env.SDV_BROWSER_CHANNEL ?? "msedge";
const firebaseCli = process.env.SDV_FIREBASE_CLI
  ? resolve(process.env.SDV_FIREBASE_CLI)
  : [
      join(repoRoot, "node_modules", "firebase-tools", "lib", "bin", "firebase.js"),
      "C:/Users/Jonah/.qoder/bin/firebase-tools/node_modules/firebase-tools/lib/bin/firebase.js",
    ].find((candidate) => existsSync(candidate));

for (const key of ["FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_PROJECT_ID", "GCLOUD_PROJECT", "GOOGLE_CLOUD_PROJECT"]) {
  assert.equal(process.env[key], project, `${key} must be the synthetic demo project.`);
}
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, authHost);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, firestoreHost);
assert.equal(process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS, "true");
assert.equal(process.env.APP_ORIGIN, origin, "APP_ORIGIN must match the browser origin.");
assert.ok(!process.env.HANDOVER_V2_DEV, "This verification does not need the v2 handover gate.");

for (const path of [join(repoRoot, "firebase.presentation.json"), join(repoRoot, "node_modules", "next", "dist", "bin", "next")]) {
  assert.ok(existsSync(path), `Missing required local file: ${path}`);
}
assert.ok(firebaseCli, "firebase-tools was not found; set SDV_FIREBASE_CLI.");

const evidenceDir = join(repoRoot, ".demo", `shift-pages-${new Date().toISOString().replace(/[:.]/g, "-")}`);

async function portInUse(candidate) {
  return new Promise((settled) => {
    const socket = net.connect({ host: "127.0.0.1", port: candidate });
    socket.once("connect", () => { socket.destroy(); settled(true); });
    socket.once("error", () => { socket.destroy(); settled(false); });
    socket.setTimeout(750);
    socket.once("timeout", () => { socket.destroy(); settled(false); });
  });
}
for (const candidate of [8080, 8081, 9099, 9152, 4402, 4502, port]) {
  assert.equal(await portInUse(candidate), false, `Port ${candidate} is already in use — stop the other emulator or application first.`);
}

const { getAdminAuth, getAdminFirestore } = await import("../src/lib/firebase/admin/index.ts");
const auth = getAdminAuth();
const db = getAdminFirestore();
const ref = (collection, id) => db.collection(collection).doc(id);
const historical = "2020-01-01T00:00:00.000Z";

const emulatorLog = [];
const appLog = [];
const browserErrors = [];
let emulatorProcess = null;
let appProcess = null;
let browser = null;

const sleep = (ms) => new Promise((settled) => setTimeout(settled, ms));

async function killTree(child, label) {
  if (!child || child.exitCode !== null) return;
  try {
    await runCli("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
  } catch (failure) {
    console.warn(`teardown: ${label} (pid ${child.pid}) ${failure.message}`);
  }
}

async function waitFor(label, probe, timeoutMs, watch) {
  const deadline = Date.now() + timeoutMs;
  let last = "no response";
  while (Date.now() < deadline) {
    if (watch.exitCode !== null) {
      throw new Error(`${label} exited early (code ${watch.exitCode}):\n${emulatorLog.concat(appLog).join("").slice(-2500)}`);
    }
    try {
      if (await probe()) return;
    } catch (failure) {
      last = `${failure.message}${failure.cause ? ` (${failure.cause})` : ""}`;
    }
    await sleep(1000);
  }
  throw new Error(`${label} was not ready in time: ${last}`);
}

function captureErrors(page, label) {
  page.on("pageerror", (error) => browserErrors.push(`${label} pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/favicon\.ico/i.test(text)) return;
    // Chrome reports the deliberate pre-shift 409 (asserted below) as a
    // resource console error; that is expected evidence, not an app error.
    if (/Failed to load resource/.test(text) && /409/.test(text)) return;
    browserErrors.push(`${label} console: ${text}`);
  });
}

// Dev-mode route compiles broadcast HMR updates that can reload an open tab in
// the middle of a navigation. Chromium then reports ERR_ABORTED even though the
// page settles on the right URL, so aborted navigations are retried once.
async function navigate(page, action) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      if (!/ERR_ABORTED/.test(String(error))) throw error;
      await page.waitForLoadState("domcontentloaded", { timeout: 60_000 }).catch(() => undefined);
    }
  }
  return null;
}

async function openPage(page, url, waitUntil = "networkidle") {
  return navigate(page, () => page.goto(url, { waitUntil, timeout: 180_000 }));
}

async function reloadPage(page) {
  return navigate(page, () => page.reload({ waitUntil: "networkidle", timeout: 180_000 }));
}

async function signIn(page, account) {
  await openPage(page, `${origin}/login`);
  await page.locator("#email").fill(account.email);
  await page.locator("#password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(new RegExp(`^.*${account.home}(/|$)`), { timeout: 180_000 });
  return new URL(page.url()).pathname;
}

function password() {
  return `Sdv-${randomBytes(18).toString("base64url")}!`;
}

async function seedAccounts() {
  const prefix = `sdv${randomBytes(3).toString("hex")}`;
  const definitions = {
    supervisor: { role: "supervisor", home: "/supervisor", name: "Shift Supervisor" },
    technicianA: { role: "technician", home: "/technician", name: "Pair Technician Alpha" },
    technicianB: { role: "technician", home: "/technician", name: "Pair Technician Beta" },
    administrator: { role: "admin", home: "/admin", name: "Workspace Administrator" },
  };
  const uids = {};
  const accounts = {};
  const batch = db.batch();

  for (const [key, definition] of Object.entries(definitions)) {
    const uid = `${prefix}-${key.toLowerCase()}`;
    const email = `${prefix}-${key.toLowerCase()}@shift-pages.invalid`;
    const secret = password();
    const created = await auth.createUser({ uid, email, password: secret, displayName: definition.name });
    assert.equal(created.uid, uid, "The synthetic Auth emulator must honour the provisioned uid.");
    await auth.setCustomUserClaims(uid, { role: definition.role });
    uids[key] = uid;
    accounts[key] = { email, password: secret, role: definition.role, home: definition.home };
    batch.set(ref("users", uid), {
      uid,
      fullName: definition.name,
      email,
      role: definition.role,
      engineeringLocation: definition.role === "technician" ? "Accra Engineering Suite" : null,
      status: "active",
      statusOperation: null,
      mustChangePassword: false,
      createdBy: "isolated-shift-pages-verification",
      createdAt: historical,
      updatedAt: new Date().toISOString(),
    });
  }

  await batch.commit();
  return { uids, accounts };
}

async function checkPage(page, path, options = {}) {
  // A dev-mode HMR reload can abort the visit even after pre-warming, so a
  // whole visit (navigate plus assertions) is retried before failing.
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await visitPage(page, path, options);
    } catch (error) {
      lastError = error;
      await page.waitForLoadState("domcontentloaded", { timeout: 30_000 }).catch(() => undefined);
    }
  }
  throw lastError;
}

async function visitPage(page, path, { heading = null, texts = [], expectShift = true } = {}) {
  // "commit" resolves as soon as the document response lands, so a slow
  // dev-mode compile cannot stall the navigation check.
  const response = await openPage(page, `${origin}${path}`, "commit");
  if (response) {
    assert.equal(response.status(), 200, `${path} returned ${response.status()}.`);
  }
  await page.waitForLoadState("networkidle", { timeout: 120_000 }).catch(() => undefined);

  // Some supervisor pages render their own <main> inside the dashboard shell,
  // so read the innermost landmark.
  const main = page.locator("main").last();
  await main.waitFor({ state: "visible", timeout: 60_000 });
  const text = await main.innerText();

  assert.ok(!text.includes("Application error"), `${path} rendered an application error.`);
  assert.ok(!text.includes("Internal Server Error"), `${path} rendered a server error.`);
  if (expectShift) {
    assert.ok(!text.includes("Unable to verify shift status"), `${path} reported the unavailable shift-control state.`);
    assert.ok(!text.includes("global operational shift-control record is unavailable"), `${path} reported the unavailable shift-control record.`);
  }
  if (heading) {
    await page.getByRole("heading", { name: heading, exact: true }).first().waitFor({ timeout: 60_000 });
  }
  for (const expected of texts) {
    await main.getByText(expected, { exact: true }).first().waitFor({ timeout: 60_000 });
  }
  return text;
}

// Compile each route through the signed-in session before the sweep. In dev a
// first visit compiles the route and pushes an HMR update that reloads open
// tabs, aborting navigations under test; pre-compiling keeps the sweep quiet.
async function prewarm(request, paths) {
  for (const path of paths) {
    const response = await request.get(`${origin}${path}`, { timeout: 240_000 });
    assert.equal(response.status(), 200, `Prewarm ${path} returned ${response.status()}.`);
  }
}

async function main() {
  // A killed emulator run can leave the CLI hub locator behind; the next start
  // then blocks silently waiting on it instead of binding the ports.
  for (const candidate of [join(os.tmpdir(), `hub-${project}.json`), join(repoRoot, `hub-${project}.json`)]) {
    await rm(candidate, { force: true });
  }

  emulatorProcess = spawn(process.execPath, [
    firebaseCli,
    "emulators:start",
    "--config", "firebase.presentation.json",
    "--project", project,
    "--only", "auth,firestore",
    "--log-verbosity=QUIET",
  ], { cwd: repoRoot, env: process.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  emulatorProcess.stdout.on("data", (chunk) => emulatorLog.push(chunk.toString()));
  emulatorProcess.stderr.on("data", (chunk) => emulatorLog.push(chunk.toString()));

  await waitFor("Firebase emulators", async () => {
    const firestore = await fetch(`http://${firestoreHost}/v1/projects/${project}/databases/(default)/documents`);
    const authProbe = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=demo-browser-key`);
    return [200, 403, 404].includes(firestore.status) && authProbe.status < 500;
  }, 240_000, emulatorProcess);

  appProcess = spawn(process.execPath, [
    join(repoRoot, "node_modules", "next", "dist", "bin", "next"),
    "dev", "--webpack", "-H", "127.0.0.1", "-p", String(port),
  ], {
    cwd: repoRoot,
    env: (() => {
      const env = { ...process.env };
      delete env.NODE_OPTIONS;
      delete env.HANDOVER_V2_DEV;
      return env;
    })(),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  appProcess.stdout.on("data", (chunk) => appLog.push(chunk.toString()));
  appProcess.stderr.on("data", (chunk) => appLog.push(chunk.toString()));
  await waitFor("Next dev server", async () => (await fetch(`${origin}/login`)).ok, 300_000, appProcess);

  await mkdir(evidenceDir, { recursive: true });

  const seeded = await seedAccounts();
  const { uids, accounts } = seeded;

  const [existingPairs, existingShifts, existingControl] = await Promise.all([
    db.collection("technician_pairs").limit(1).get(),
    db.collection("shifts").limit(1).get(),
    ref("operational_shift_control", "global").get(),
  ]);
  assert.ok(existingPairs.empty && existingShifts.empty && !existingControl.exists,
    "This verification requires a fresh emulator database (no pair, shift or global control record).");

  browser = await chromium.launch({ channel: browserChannel, headless: true });
  const technicianPage = await browser.newPage();
  const supervisorPage = await browser.newPage();
  const adminPage = await browser.newPage();
  captureErrors(technicianPage, "technician");
  captureErrors(supervisorPage, "supervisor");
  captureErrors(adminPage, "administrator");

  try {
    // -----------------------------------------------------------------------
    // 1 — the screenshot baseline: no pair, no shift, no global control doc.
    // -----------------------------------------------------------------------
    const isShiftLookup = (response) =>
      new URL(response.url()).pathname === "/api/operations/technician/current-shift" &&
      response.request().method() === "GET";

    const [initialLookup, technicianLanding] = await Promise.all([
      technicianPage.waitForResponse(isShiftLookup, { timeout: 180_000 }),
      signIn(technicianPage, accounts.technicianA),
    ]);
    assert.equal(technicianLanding, "/technician");
    assert.equal(initialLookup.status(), 409);

    const myShift = technicianPage.getByRole("region", { name: "My Shift" });
    await myShift.getByRole("heading", { name: "Unable to verify shift status", exact: true }).waitFor();
    await myShift.getByText("The global operational shift-control record is unavailable.", { exact: true }).waitFor();
    await technicianPage.screenshot({ path: join(evidenceDir, "01-before-shift.png"), fullPage: true });
    console.log("PASS: before any pair or shift, My Shift reports the unavailable shift-control state.");

    // -----------------------------------------------------------------------
    // 2 — supervisor signs in, pairs both technicians through the form.
    // -----------------------------------------------------------------------
    await signIn(supervisorPage, accounts.supervisor);
    await openPage(supervisorPage, `${origin}/supervisor/technician-pairs`);

    const technicianSelect = (label) => supervisorPage.locator("label")
      .filter({ has: supervisorPage.getByText(label, { exact: true }) }).locator("select");
    await technicianSelect("Technician A").selectOption(uids.technicianA);
    await technicianSelect("Technician B").selectOption(uids.technicianB);

    const postTo = (path) => (response) =>
      new URL(response.url()).pathname === path && response.request().method() === "POST";

    const [pairResponse] = await Promise.all([
      supervisorPage.waitForResponse(postTo("/api/operations/technician-pairs"), { timeout: 120_000 }),
      supervisorPage.getByRole("button", { name: "Create pair", exact: true }).click(),
    ]);
    const pairResult = await pairResponse.json();
    assert.ok(pairResponse.ok() && pairResult.pair?.id, JSON.stringify(pairResult));

    const pair = await ref("technician_pairs", pairResult.pair.id).get();
    assert.equal(pair.get("createdBy"), uids.supervisor);
    assert.deepEqual([...pair.get("technicianIds")].sort(), [uids.technicianA, uids.technicianB].sort());
    assert.equal((await ref("operational_shift_control", "global").get()).exists, false,
      "Pairing must not consume the global operational slot.");
    console.log("PASS: supervisor signed in and created the permanent pair through the supervisor form.");

    // -----------------------------------------------------------------------
    // 3 — supervisor schedules the first global shift, starting within the
    //     activation window. The schedule is issued from the signed-in
    //     supervisor session (shared cookies), using the same route as the
    //     scheduling form. The request context is used instead of an in-page
    //     fetch so a late client navigation cannot destroy the JS context.
    // -----------------------------------------------------------------------
    const scheduledStart = new Date(Date.now() + 45_000).toISOString();
    const scheduledEnd = new Date(Date.now() + 9 * 3_600_000).toISOString();
    const scheduledResponse = await supervisorPage.request.post(`${origin}/api/operations/shifts`, {
      headers: { Origin: origin, "Content-Type": "application/json" },
      data: { shiftType: "morning", permanentPairId: pairResult.pair.id, scheduledStart, scheduledEnd },
    });
    const scheduledBody = await scheduledResponse.json().catch(() => null);
    assert.equal(scheduledResponse.status(), 201, JSON.stringify(scheduledBody));
    const shiftId = scheduledBody.shift.id;

    const shift = await ref("shifts", shiftId).get();
    const control = await ref("operational_shift_control", "global").get();
    assert.equal(shift.get("createdBy"), uids.supervisor);
    assert.equal(shift.get("permanentPairId"), pairResult.pair.id);
    assert.equal(control.get("shiftId"), shiftId);
    assert.equal(control.get("shiftStatus"), "scheduled");
    console.log("PASS: supervisor scheduled the first global shift; the global control slot is owned by it.");

    // -----------------------------------------------------------------------
    // 4 — both paired technicians see the shift on their dashboard.
    // -----------------------------------------------------------------------
    const [scheduledLookup] = await Promise.all([
      technicianPage.waitForResponse(isShiftLookup, { timeout: 120_000 }),
      reloadPage(technicianPage),
    ]);
    const scheduledView = await scheduledLookup.json();
    assert.equal(scheduledLookup.status(), 200, JSON.stringify(scheduledView));
    assert.equal(scheduledView.currentShift.id, shiftId);
    assert.equal(scheduledView.currentShift.status, "scheduled");

    await myShift.getByRole("heading", { name: "Morning Shift", exact: true }).waitFor();
    await myShift.getByText("Scheduled", { exact: true }).waitFor();
    await myShift.getByText("Primary Technician", { exact: true }).waitFor();
    await myShift.getByRole("button", { name: "Start Shift", exact: true }).waitFor();
    assert.equal(await myShift.getByRole("alert").count(), 0);
    await technicianPage.screenshot({ path: join(evidenceDir, "02-scheduled.png"), fullPage: true });
    console.log("PASS: technician A's dashboard shows the scheduled Morning shift instead of the unavailable state.");

    const technicianBPage = await browser.newPage();
    captureErrors(technicianBPage, "technician-b");
    await Promise.all([
      technicianBPage.waitForResponse(isShiftLookup, { timeout: 180_000 }),
      signIn(technicianBPage, accounts.technicianB),
    ]);
    const partnerShift = technicianBPage.getByRole("region", { name: "My Shift" });
    await partnerShift.getByRole("heading", { name: "Morning Shift", exact: true }).waitFor();
    await partnerShift.getByText("Scheduled", { exact: true }).waitFor();
    assert.equal(await partnerShift.getByRole("alert").count(), 0);
    console.log("PASS: technician B's dashboard shows the same scheduled shift.");

    // -----------------------------------------------------------------------
    // 5 — technician A starts and joins the shift.
    // -----------------------------------------------------------------------
    const [startResponse] = await Promise.all([
      technicianPage.waitForResponse((response) =>
        new URL(response.url()).pathname === `/api/operations/shifts/${shiftId}/start` &&
        response.request().method() === "POST", { timeout: 120_000 }),
      myShift.getByRole("button", { name: "Start Shift", exact: true }).click(),
    ]);
    assert.equal(startResponse.status(), 200, await startResponse.text());

    await myShift.getByText("Active", { exact: true }).waitFor();
    const joinButton = myShift.getByRole("button", { name: "Join Shift", exact: true });
    await joinButton.waitFor();

    const [joinResponse] = await Promise.all([
      technicianPage.waitForResponse((response) =>
        new URL(response.url()).pathname === `/api/operations/shifts/${shiftId}/join` &&
        response.request().method() === "POST", { timeout: 120_000 }),
      joinButton.click(),
    ]);
    assert.equal(joinResponse.status(), 201, await joinResponse.text());

    await myShift.getByText("Shift joined", { exact: true }).waitFor();
    await myShift.getByText("Present", { exact: true }).waitFor();

    const attendance = await ref("shift_attendance", `${shiftId}_${uids.technicianA}`).get();
    assert.equal(attendance.exists, true, "Joining must persist an attendance record.");
    assert.equal(attendance.get("clockOut"), null);
    await technicianPage.screenshot({ path: join(evidenceDir, "03-joined.png"), fullPage: true });
    console.log("PASS: technician A started the shift and joined it; attendance is recorded and the dashboard shows it.");

    // -----------------------------------------------------------------------
    // 5b — technician B joins the same active shift.
    // -----------------------------------------------------------------------
    const [partnerLookup] = await Promise.all([
      technicianBPage.waitForResponse(isShiftLookup, { timeout: 120_000 }),
      reloadPage(technicianBPage),
    ]);
    const partnerView = await partnerLookup.json();
    assert.equal(partnerLookup.status(), 200, JSON.stringify(partnerView));
    assert.equal(partnerView.currentShift.id, shiftId);
    assert.equal(partnerView.currentShift.status, "active");
    assert.equal(partnerView.currentShift.attendance, null);

    await partnerShift.getByText("Active", { exact: true }).waitFor();
    const partnerJoinButton = partnerShift.getByRole("button", { name: "Join Shift", exact: true });
    await partnerJoinButton.waitFor();

    const [partnerJoinResponse] = await Promise.all([
      technicianBPage.waitForResponse((response) =>
        new URL(response.url()).pathname === `/api/operations/shifts/${shiftId}/join` &&
        response.request().method() === "POST", { timeout: 120_000 }),
      partnerJoinButton.click(),
    ]);
    assert.equal(partnerJoinResponse.status(), 201, await partnerJoinResponse.text());

    await partnerShift.getByText("Shift joined", { exact: true }).waitFor();
    await partnerShift.getByText("Present", { exact: true }).waitFor();

    const partnerAttendance = await ref("shift_attendance", `${shiftId}_${uids.technicianB}`).get();
    assert.equal(partnerAttendance.exists, true, "Technician B's join must persist an attendance record.");
    assert.equal(partnerAttendance.get("technicianId"), uids.technicianB);
    assert.equal(partnerAttendance.get("clockOut"), null);
    await technicianBPage.screenshot({ path: join(evidenceDir, "04-both-joined.png"), fullPage: true });
    console.log("PASS: technician B joined the same active shift; both teammates now have attendance records.");
    await technicianBPage.close();

    // -----------------------------------------------------------------------
    // 6 — technician pages.
    // -----------------------------------------------------------------------
    const technicianPages = [
      ["/technician", "Technician Overview", ["Morning Shift", "Active", "Shift joined"]],
      ["/technician/operations", "Shift Operations", []],
      ["/technician/sections", "Sections Record", []],
      ["/technician/equipment", "Equipment", []],
      ["/technician/tasks", null, []],
      ["/technician/notifications", "Notifications", []],
      ["/technician/handovers", null, []],
    ];
    await prewarm(technicianPage.request, technicianPages.map(([path]) => path));
    for (const [path, heading, texts] of technicianPages) {
      await checkPage(technicianPage, path, { heading, texts });
    }
    console.log(`PASS: ${technicianPages.length} technician pages render without the shift-control error.`);

    // -----------------------------------------------------------------------
    // 7 — supervisor pages.
    // -----------------------------------------------------------------------
    const supervisorPages = [
      ["/supervisor", "Supervisor Overview", []],
      ["/supervisor/shifts", null, []],
      ["/supervisor/attendance", null, []],
      ["/supervisor/tasks", null, []],
      ["/supervisor/technician-pairs", null, []],
      ["/supervisor/handovers", null, []],
      ["/supervisor/reports", "Reports", []],
    ];
    // The pairing tab has been open since the pairing step; sweep in a clean
    // context so a stale tab state cannot block the loop.
    const supervisorSweepContext = await browser.newContext();
    const supervisorSweep = await supervisorSweepContext.newPage();
    captureErrors(supervisorSweep, "supervisor-pages");
    try {
      await signIn(supervisorSweep, accounts.supervisor);
      await prewarm(supervisorSweep.request, supervisorPages.map(([path]) => path));
      for (const [path, heading, texts] of supervisorPages) {
        await checkPage(supervisorSweep, path, { heading, texts });
      }
    } finally {
      await supervisorSweepContext.close();
    }
    console.log(`PASS: ${supervisorPages.length} supervisor pages render.`);

    // -----------------------------------------------------------------------
    // 8 — administrator pages.
    // -----------------------------------------------------------------------
    await signIn(adminPage, accounts.administrator);
    const adminPages = [
      ["/admin", "Operations dashboard", []],
      ["/admin/users", "User Management", []],
      ["/admin/handovers/review", "Handover Review", []],
      ["/admin/stations", "Stations & Sections", []],
      ["/admin/reports", "Reports", []],
      ["/admin/audit-logs", "Audit Logs", []],
      ["/admin/settings", "Settings", []],
    ];
    await prewarm(adminPage.request, adminPages.map(([path]) => path));
    for (const [path, heading, texts] of adminPages) {
      await checkPage(adminPage, path, { heading, texts });
    }
    console.log(`PASS: ${adminPages.length} administrator pages render.`);

    assert.deepEqual(browserErrors, [], `Browser errors were captured:\n${browserErrors.join("\n")}`);

    console.log(`Evidence screenshots: ${evidenceDir}`);
    console.log("SHIFT DASHBOARD AND PAGE VERIFICATION PASSED");
  } catch (error) {
    console.error("Application log tail:\n" + appLog.join("").slice(-3000));
    console.error("Emulator log tail:\n" + emulatorLog.join("").slice(-3000));
    throw error;
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

try {
  await main();
} finally {
  await killTree(appProcess, "next dev");
  await killTree(emulatorProcess, "firebase emulators");
  await db.terminate().catch(() => undefined);
}
