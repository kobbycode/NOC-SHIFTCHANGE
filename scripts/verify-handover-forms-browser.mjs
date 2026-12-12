/**
 * Equal-technician handover (v2) form walkthrough.
 *
 * Run via: tests/run-handover-forms-browser.ps1
 *
 * What this proves, through the real login, the real v2 API routes and a fresh
 * synthetic Auth + Firestore emulator:
 *   1. an eligible outgoing technician discovers the shift on
 *      /technician/handovers and opens its initiation page;
 *   2. the begin form is submitted through the UI (the server's mandatory
 *      evidence preflight passes);
 *   3. Section A lists the shift identity and Section B derives each outgoing
 *      technician's attendance row (reported, shift start, lateness against the
 *      15-minute grace); the late technician records their own reason, which the
 *      server re-validates and stores as handover form data;
 *   4. Section C lists the four dictated brands with the latest recorded on-air
 *      status and remark for each, and accepts no input;
 *   5. Section D lists every recorded fault/activity at its latest revision —
 *      detection time, current action taken and status — and accepts no input;
 *   6. Section E lists every outside broadcast at its latest revision — running
 *      state, location and any issues — and accepts no input;
 *   7. Section F lists every unfinished task under its own item title with its
 *      description and the technicians currently responsible, and accepts no
 *      input;
 *   8. Section G is the signature record: both outgoing and both incoming
 *      participants with Signature Pending until each technician confirms the
 *      frozen report with their own password, and accepts no input;
 *   9. the reservation form is submitted through the UI;
 *  10. the consolidated report is prepared and then frozen through the forms;
 *  11. every form BEFORE the password gate (begin, Section B reason, reserve,
 *      prepare, absence, freeze) renders without a password field;
 *  12. the password gate only appears afterwards: "Your confirmation" requires
 *      the technician's own current password, and "Commit for incoming
 *      acceptance" carries a disabled password form until that confirmation
 *      exists.
 *
 * The walkthrough deliberately STOPS at the password gate: no credential is
 * typed, submitted, logged or written to the evidence directory.
 *
 * Safety: refuses to run outside the synthetic "demo-shiftchange-v2" emulator
 * project, refuses a busy port, refuses existing emulator data and never logs
 * a password.
 */
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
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
const port = Number(process.env.HHF_BROWSER_PORT ?? 3103);
// The v2 routes compare the Origin header with APP_ORIGIN (or, for the start
// route, with Next's own "localhost" nextUrl.origin). Serving the browser from
// localhost keeps every comparison identical.
const origin = `http://localhost:${port}`;
const browserChannel = process.env.HHF_BROWSER_CHANNEL ?? "msedge";
const firebaseCli = process.env.HHF_FIREBASE_CLI
  ? resolve(process.env.HHF_FIREBASE_CLI)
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
// The v2 handover report UI and its routes are gated behind this development
// flag; it is enabled only for this isolated emulator run.
assert.equal(process.env.HANDOVER_V2_DEV, "true", "This walkthrough needs the v2 handover gate.");

for (const path of [join(repoRoot, "firebase.presentation.json"), join(repoRoot, "node_modules", "next", "dist", "bin", "next")]) {
  assert.ok(existsSync(path), `Missing required local file: ${path}`);
}
assert.ok(firebaseCli, "firebase-tools was not found; set HHF_FIREBASE_CLI.");

const evidenceDir = join(repoRoot, ".demo", `handover-forms-${new Date().toISOString().replace(/[:.]/g, "-")}`);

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
const { recordShiftOperation } = await import("../src/lib/operations/shift-operations.ts");
const {
  createPendingOperationalShiftControl,
  consumeOperationalShiftSlot,
  transitionOperationalShiftControl,
} = await import("../src/lib/operations/operational-shift-control-state.ts");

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
    browserErrors.push(`${label} console: ${text}`);
  });
}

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
  return navigate(page, () => page.goto(url, { waitUntil, timeout: 240_000 }));
}

function password() {
  return `Hhf-${randomBytes(18).toString("base64url")}!`;
}

// ---------------------------------------------------------------------------
// Fixture: four synthetic technicians, two permanent pairs, one active outgoing
// shift with attendance, and complete operational evidence. The handover itself
// is NOT started here — the browser walks begin → reserve → prepare → freeze.
// ---------------------------------------------------------------------------
async function seed({ includeEvidence }) {
  const prefix = `hhf${randomBytes(3).toString("hex")}`;
  const definitions = [
    { key: "outA", uid: `${prefix}-out-a`, side: "outgoing", name: "Walkthrough Outgoing Alpha" },
    { key: "outB", uid: `${prefix}-out-b`, side: "outgoing", name: "Walkthrough Outgoing Beta" },
    { key: "inA", uid: `${prefix}-in-a`, side: "incoming", name: "Walkthrough Incoming Alpha" },
    { key: "inB", uid: `${prefix}-in-b`, side: "incoming", name: "Walkthrough Incoming Beta" },
  ];
  const accounts = {};
  const uids = {};
  for (const definition of definitions) {
    const secret = password();
    const email = `${definition.uid}@handover-forms.invalid`;
    await auth.createUser({ uid: definition.uid, email, password: secret, displayName: definition.name });
    await auth.setCustomUserClaims(definition.uid, { role: "technician" });
    accounts[definition.key] = { email, password: secret };
    uids[definition.key] = definition.uid;
  }

  const outPairId = `${prefix}-outgoing-pair`;
  const inPairId = `${prefix}-incoming-pair`;
  const shiftId = `${prefix}-outgoing-shift`;
  const slotToken = randomUUID();
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const outStart = iso(now - 8 * 3_600_000);
  const outEnd = iso(now + 15 * 60_000);

  const batch = db.batch();
  for (const definition of definitions) {
    batch.set(ref("users", definition.uid), {
      uid: definition.uid,
      fullName: definition.name,
      email: `${definition.uid}@handover-forms.invalid`,
      role: "technician",
      engineeringLocation: "Accra Engineering Suite",
      status: "active",
      statusOperation: null,
      mustChangePassword: false,
      createdBy: "isolated-handover-forms-verification",
      createdAt: historical,
      updatedAt: iso(now),
    });
  }
  for (const [pairId, ids] of [[outPairId, [uids.outA, uids.outB]], [inPairId, [uids.inA, uids.inB]]]) {
    batch.set(ref("technician_pairs", pairId), {
      id: pairId, technicianIds: ids, status: "active", createdBy: uids.outA,
      createdAt: historical, updatedAt: historical, deactivatedAt: null, deactivatedBy: null,
    });
    for (const uid of ids) {
      batch.set(ref("technician_pair_memberships", uid), {
        technicianUid: uid, pairId, createdAt: historical, updatedAt: historical,
      });
    }
  }
  batch.set(ref("shifts", shiftId), {
    id: shiftId, status: "active", permanentPairId: outPairId, primaryTechnicianIds: [uids.outA, uids.outB],
    operationalSlotToken: slotToken, shiftType: "morning", scheduledStart: outStart, scheduledEnd: outEnd,
    actualStart: outStart, actualEnd: null, engineeringLocation: "Accra Engineering Suite",
    createdBy: uids.outA, createdAt: outStart, updatedAt: outStart,
  });
  let control = consumeOperationalShiftSlot(createPendingOperationalShiftControl(slotToken, 1, outStart), shiftId, outStart);
  control = transitionOperationalShiftControl(control, shiftId, "scheduled", "active", outStart);
  batch.set(ref("operational_shift_control", "global"), control);
  for (const uid of [uids.outA, uids.outB]) {
    const memberId = `${shiftId}_${uid}`;
    // outA reports for duty 22 minutes after the scheduled start (late beyond
    // the 15-minute grace); outB reports on time. Section B must show both.
    const reportedAt = uid === uids.outA ? iso(Date.parse(outStart) + 22 * 60_000) : outStart;
    batch.set(ref("shift_members", memberId), { id: memberId, shiftId, technicianId: uid, role: "primary", joinedAt: outStart, leftAt: null });
    batch.set(ref("shift_attendance", memberId), {
      id: memberId, shiftId, technicianId: uid, status: "present", participationAuthority: "primary",
      authorizationId: null, clockIn: reportedAt, clockOut: null, isProvisional: false,
      recordedAt: reportedAt, updatedAt: reportedAt,
    });
    batch.set(ref("technician_schedules", uid), {
      technicianUid: uid, entries: [{ shiftId, scheduledStart: outStart, scheduledEnd: outEnd, status: "active" }], updatedAt: outStart,
    });
  }
  for (const uid of [uids.inA, uids.inB]) {
    batch.set(ref("technician_schedules", uid), {
      technicianUid: uid,
      entries: [{ shiftId: `${prefix}-unrelated`, scheduledStart: "2030-01-03T06:00:00.000Z", scheduledEnd: "2030-01-03T14:00:00.000Z", status: "scheduled" }],
      updatedAt: outStart,
    });
  }
  await batch.commit();

  if (includeEvidence) {
    const at = (hours) => iso(Date.parse(outStart) + hours * 3_600_000);
    const actor = { uid: uids.outA, role: "technician" };
    // A verified observation for every station plus an outside-broadcast record:
    // exactly the mandatory evidence the begin preflight requires. The statuses
    // and remarks are distinct per brand so Section C can prove each cell.
    const broadcasts = [
      ["joy-fm", "on_air", "Stable through the morning bulletin"],
      ["adom-fm", "off_air", "Transmitter maintenance window, 07:00–07:20"],
      ["asempa-fm", "on_air", ""],
      ["hitz-fm", "degraded", "Backup feed dropouts during drive-time show"],
    ];
    for (const [index, [stationId, status, remarks]] of broadcasts.entries()) {
      await recordShiftOperation(actor, shiftId, {
        details: { kind: "broadcast", occurredAt: at(1 + index), stationId, status, remarks },
      });
    }
    // Two outside broadcasts for Section E. The first is revised, so the page
    // must show the current running state and issues, not the original report.
    const outsideBroadcast = await recordShiftOperation(actor, shiftId, { details: {
      kind: "outside_broadcast", occurredAt: at(5), title: "Outside van feed", eventName: "Community outreach", location: "Accra mall",
      runningStatus: "running", technicalIssues: "Intermittent packet loss on the return feed.",
      remarks: "",
    } });
    await recordShiftOperation(actor, shiftId, {
      recordId: outsideBroadcast.recordId, expectedRevision: outsideBroadcast.revision,
      details: {
        kind: "outside_broadcast", occurredAt: at(5), title: "Outside van feed", eventName: "Community outreach", location: "Accra mall",
        runningStatus: "ended", technicalIssues: "Packet loss cleared after swapping the return encoder.",
        remarks: "",
      },
    });
    await recordShiftOperation(actor, shiftId, { details: {
      kind: "outside_broadcast", occurredAt: at(8), title: "Remote breakfast link", eventName: "Breakfast remote", location: "Adom FM car park",
      runningStatus: "running", technicalIssues: "",
      remarks: "",
    } });
    // Two recorded faults/activities for Section D. The first is revised, so the
    // page must show the current action and status — never the original report.
    const fault = await recordShiftOperation(actor, shiftId, { details: {
      kind: "incident", occurredAt: at(6), category: "fault", title: "Studio link dropouts",
      description: "Joy FM studio link dropped three times during the breakfast show.",
      location: "Joy FM master control", actionTaken: "Acknowledged the alert and escalated to transmission.",
      status: "open", severity: "high", linkedTaskId: null,
    } });
    await recordShiftOperation(actor, shiftId, {
      recordId: fault.recordId, expectedRevision: fault.revision,
      details: {
        kind: "incident", occurredAt: at(6), category: "fault", title: "Studio link dropouts",
        description: "Joy FM studio link dropped three times during the breakfast show.",
        location: "Joy FM master control",
        actionTaken: "Switched the studio to the backup link; audio confirmed clean on all four brands.",
        status: "resolved", severity: "high", linkedTaskId: null,
      },
    });
    await recordShiftOperation(actor, shiftId, { details: {
      kind: "incident", occurredAt: at(7), category: "technical_activity", title: "Generator load test",
      description: "Planned generator load test while the electricians finish the panel work.",
      location: "Transmitter room", actionTaken: "Monitoring load readings every 30 minutes.",
      status: "open", severity: "low", linkedTaskId: null,
    } });
    // One unfinished task for Section F. The task stays open through the form
    // walkthrough and is completed before prepare/freeze: v2 records no
    // supervisor dispositions, and an unclassified pending task blocks the
    // consolidated report, so closing it is the same resolution the v2 report
    // suite uses.
    const taskAt = at(2);
    const taskId = `${prefix}-pending-task`;
    const pendingTask = {
      id: taskId, shiftId, title: "Replace the standby transmitter valve",
      description: "Source a replacement valve for the standby transmitter and fit it before the next shift inspection.",
      priority: "high", status: "open", sectionId: null, createdBy: uids.outA,
      createdAt: taskAt, updatedAt: taskAt,
    };
    const pendingAssignments = [
      { id: `${taskId}_${uids.outA}`, taskId, technicianId: uids.outA, responsibility: "lead",
        acceptanceStatus: "accepted", acceptedAt: taskAt, rejectedAt: null, rejectionReason: null,
        assignedAt: taskAt, responsibilityStatus: "active", releasedAt: null, releasedBy: null,
        transferredTo: null },
      { id: `${taskId}_${uids.outB}`, taskId, technicianId: uids.outB, responsibility: "support",
        acceptanceStatus: "pending", acceptedAt: null, rejectedAt: null, rejectionReason: null,
        assignedAt: taskAt, responsibilityStatus: "active", releasedAt: null, releasedBy: null,
        transferredTo: null },
    ];
    await ref("tasks", taskId).set(pendingTask);
    for (const assignment of pendingAssignments) {
      await ref("task_assignments", assignment.id).set(assignment);
    }
  }

  return {
    shiftId,
    taskId: `${prefix}-pending-task`,
    outPairId,
    inPairId,
    uids,
    accounts,
    names: Object.fromEntries(definitions.map((definition) => [definition.key, definition.name])),
  };
}

async function signIn(page, account) {
  await openPage(page, `${origin}/login`);
  await page.locator("#email").fill(account.email);
  await page.locator("#password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/^.*\/technician(\/|$)/, { timeout: 180_000 });
}

async function waitEnabled(locator, label) {
  await locator.waitFor({ state: "visible", timeout: 90_000 });
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (await locator.isEnabled()) return;
    await sleep(400);
  }
  throw new Error(`${label} never became enabled.`);
}

async function waitForWorkflow(page, shiftId) {
  const heading = page.getByRole("heading", { name: "Equal-technician handover report (v2)", exact: true });
  try {
    await heading.waitFor({ timeout: 120_000 });
  } catch {
    // A dev-mode refresh can land late; re-read the page from the server once.
    await openPage(page, `${origin}/technician/handovers/v2/${encodeURIComponent(shiftId)}`);
    await heading.waitFor({ timeout: 120_000 });
  }
}

async function main() {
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
  }, 480_000, emulatorProcess);

  appProcess = spawn(process.execPath, [
    join(repoRoot, "node_modules", "next", "dist", "bin", "next"),
    "dev", "--webpack", "-H", "127.0.0.1", "-p", String(port),
  ], {
    cwd: repoRoot,
    env: (() => {
      const env = { ...process.env, HANDOVER_V2_DEV: "true" };
      delete env.NODE_OPTIONS;
      return env;
    })(),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  appProcess.stdout.on("data", (chunk) => appLog.push(chunk.toString()));
  appProcess.stderr.on("data", (chunk) => appLog.push(chunk.toString()));
  await waitFor("Next dev server", async () => (await fetch(`${origin}/login`)).ok, 300_000, appProcess);

  await mkdir(evidenceDir, { recursive: true });

  const [existingPairs, existingShifts, existingControl] = await Promise.all([
    db.collection("technician_pairs").limit(1).get(),
    db.collection("shifts").limit(1).get(),
    ref("operational_shift_control", "global").get(),
  ]);
  assert.ok(existingPairs.empty && existingShifts.empty && !existingControl.exists,
    "This walkthrough requires a fresh emulator database (no pair, shift or global control record).");

  const seeded = await seed({ includeEvidence: true });
  const { shiftId, taskId, inPairId, uids, accounts, names } = seeded;

  browser = await chromium.launch({ channel: browserChannel, headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1600 } });
  const page = await context.newPage();
  captureErrors(page, "handover");

  const forms = {};
  const lateReasonText = "Traffic on the ring road after the 05:00 handover briefing";
  const mainRegion = () => page.locator("main").last();

  try {
    await signIn(page, accounts.outA);

    // The active-shift card is the entry point: Hand Over Shift links straight
    // to this shift's handover form.
    const handOverLink = page.getByRole("link", { name: "Hand Over Shift", exact: true });
    await handOverLink.waitFor({ timeout: 120_000 });
    assert.equal(await handOverLink.getAttribute("href"), `/technician/handovers/v2/${shiftId}`);
    await page.screenshot({ path: join(evidenceDir, "00-hand-over-entry.png"), fullPage: true });

    // Compile both handover routes before interacting: a dev-mode first visit
    // can push an HMR update that reloads the tab mid-navigation.
    for (const path of ["/technician/handovers", `/technician/handovers/v2/${shiftId}`]) {
      const response = await page.request.get(`${origin}${path}`, { timeout: 240_000 });
      assert.equal(response.status(), 200, `Prewarm ${path} returned ${response.status()}.`);
    }

    // -----------------------------------------------------------------------
    // 1 — discovery: the outgoing technician finds the eligible shift.
    // -----------------------------------------------------------------------
    await openPage(page, `${origin}/technician/handovers`);
    const entries = page.locator('section[aria-labelledby="v2-initiation-entries"]');
    await entries.waitFor({ state: "visible", timeout: 90_000 });
    forms.initiationList = (await entries.innerText()).trim();
    const selector = entries.locator("select");
    await selector.waitFor();
    assert.ok((await selector.innerText()).includes("begin the handover"), "The eligible shift must offer the begin step.");

    const [navigation] = await Promise.all([
      page.waitForURL(new RegExp(`/technician/handovers/v2/${shiftId}$`), { timeout: 120_000 }),
      selector.selectOption(shiftId),
    ]);
    void navigation;
    const beginSection = page.locator('section[aria-labelledby="v2-begin-heading"]');
    await beginSection.waitFor({ state: "visible", timeout: 90_000 });
    forms.beginForm = (await beginSection.innerText()).trim();
    forms.beginHeader = (await mainRegion().locator("header").first().innerText()).trim();
    assert.equal(await beginSection.locator('input[type="password"]').count(), 0,
      "The begin form must not ask for a password.");

    const sectionA = page.locator('section[aria-labelledby="handover-section-a"]');
    assert.equal(await sectionA.count(), 0,
      "The sections must not appear before the handover has begun.");
    await page.screenshot({ path: join(evidenceDir, "01-begin-form.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 2 — Begin handover opens the sections.
    // -----------------------------------------------------------------------
    const isPost = (suffix) => (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === `/api/operations/shifts/${shiftId}/handover/v2${suffix}`;

    // Dev mode can briefly answer an API route with the app-router 404 page
    // while its first route scan is still settling. Only that exact HTML-404
    // shape is retried after a reload; a JSON 404 (the gate's refusal) is
    // returned to the assertions unchanged.
    const submitWithRetry = async (responseMatcher, click, recover) => {
      for (let attempt = 1; ; attempt += 1) {
        const [response] = await Promise.all([
          page.waitForResponse(responseMatcher, { timeout: 180_000 }),
          click(),
        ]);
        const contentType = response.headers()["content-type"] ?? "";
        if (response.status() !== 404 || !contentType.includes("text/html") || attempt >= 3) return response;
        await page.reload({ waitUntil: "commit" });
        await recover();
      }
    };

    const beginResponse = await submitWithRetry(
      isPost("/begin"),
      () => page.getByRole("button", { name: "Begin handover", exact: true }).click(),
      () => beginSection.waitFor({ state: "visible", timeout: 120_000 }),
    );
    assert.equal(beginResponse.status(), 200, await beginResponse.text());
    await page.getByText("Handover begun. The outgoing shift is now awaiting the incoming pair reservation.", { exact: true })
      .waitFor({ timeout: 120_000 });

    const reserveSection = page.locator('section[aria-labelledby="v2-reserve-heading"]');
    await reserveSection.waitFor({ state: "visible", timeout: 120_000 });
    await sectionA.waitFor({ state: "visible", timeout: 90_000 });
    forms.sectionAAfterBegin = (await sectionA.innerText()).trim();
    const sectionAHeaders = (await sectionA.locator("thead th").allInnerTexts()).map((text) => text.trim());
    assert.deepEqual(sectionAHeaders, ["Item", "Details"],
      "Section A must have Item and Details column headings.");
    for (const item of ["Date", "Shift", "Handover Time", "Outgoing Staff Name", "Incoming Staff Name", "Location Of the Shift"]) {
      assert.ok(forms.sectionAAfterBegin.includes(item), `Section A must list ${item}.`);
    }
    assert.ok(forms.sectionAAfterBegin.includes(names.outA));
    assert.ok(forms.sectionAAfterBegin.includes(names.outB));
    assert.ok(forms.sectionAAfterBegin.includes("Not yet reserved"));
    assert.ok(!forms.sectionAAfterBegin.includes("Not yet begun"), "Section A must show the handover start time once begun.");
    assert.equal(await sectionA.locator('input[type="password"]').count(), 0,
      "Section A must not ask for a password.");
    const pairSelect = sectionA.locator('select[name="pairId"]');
    assert.equal(await pairSelect.count(), 1,
      "Section A must let the outgoing technician choose the incoming pair from the created pairs.");
    assert.ok((await pairSelect.innerText()).includes(names.inA), "The pair choice must list the created incoming pair.");
    await page.screenshot({ path: join(evidenceDir, "02-section-a.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 2b — Section B: attendance / reporting for the outgoing technicians.
    // -----------------------------------------------------------------------
    await pairSelect.selectOption(inPairId);
    const sectionAWithPair = (await sectionA.innerText()).trim();
    assert.ok(sectionAWithPair.includes(names.inA) && sectionAWithPair.includes(names.inB),
      "Choosing the pair must show both incoming technicians in Section A.");

    await page.getByRole("button", { name: "Next", exact: true }).click();
    const sectionB = page.locator('section[aria-labelledby="handover-section-b"]');
    await sectionB.waitFor({ state: "visible", timeout: 60_000 });
    forms.sectionB = (await sectionB.innerText()).trim();
    assert.ok(forms.sectionB.includes("Attendance / Reporting (Outgoing Technician)"),
      "Section B must carry the dictated attendance title.");
    assert.deepEqual((await sectionB.locator("thead th").allInnerTexts()).map((text) => text.trim()),
      ["Item", "Details", "Item", "Details"],
      "Section B must give each outgoing technician an Item/Details table.");
    for (const item of ["Time Reported For Duty", "Time Shift Started", "Time Leaving Duty",
      "Total Hours Worked", "Any Late Reporting", "Reason For Late Reporting"]) {
      assert.equal(await sectionB.getByText(item, { exact: true }).count(), 2,
        `Section B must list ${item} for both outgoing technicians.`);
    }
    assert.ok(forms.sectionB.includes(names.outA) && forms.sectionB.includes(names.outB),
      "Section B must name both outgoing technicians.");
    assert.ok(forms.sectionB.includes("No — within the 15-minute grace"),
      "The on-time technician must be reported as within the grace window.");
    assert.ok(forms.sectionB.includes("Yes — 22 minutes after scheduled start"),
      "The late technician must be reported late by the derived minutes.");
    assert.ok(forms.sectionB.includes("Not yet recorded"),
      "The late reason must stay visibly outstanding until it is entered.");
    assert.equal((forms.sectionB.match(/Recorded when you personally confirm/g) ?? []).length, 4,
      "Leaving duty and total hours are pending for both technicians until personal confirmation.");
    assert.equal(await sectionB.locator('input[type="password"]').count(), 0,
      "Section B must not ask for a password.");
    const lateReasonField = sectionB.locator("#late-reason");
    assert.equal(await lateReasonField.count(), 1,
      "Only the technician who reported late may enter a reason.");
    assert.equal(await lateReasonField.getAttribute("maxlength"), "1000");
    assert.equal(await lateReasonField.getAttribute("name"), "lateReason");

    const reserveButton = reserveSection.getByRole("button", { name: "Reserve incoming pair", exact: true });
    const reserveHint = reserveSection.getByText(
      "Record your reason for reporting late in Section B before reserving.", { exact: true });
    await reserveHint.waitFor({ timeout: 30_000 });
    assert.equal(await reserveButton.isDisabled(), true,
      "Reserving must stay blocked while the late technician's reason is outstanding.");

    await page.screenshot({ path: join(evidenceDir, "02b-section-b.png"), fullPage: true });

    await lateReasonField.fill(lateReasonText);
    const lateReasonResponse = await submitWithRetry(
      isPost("/form/section-b"),
      () => sectionB.getByRole("button", { name: "Save late reason", exact: true }).click(),
      () => sectionB.waitFor({ state: "visible", timeout: 120_000 }),
    );
    assert.equal(lateReasonResponse.status(), 200, await lateReasonResponse.text());
    await page.getByText("Your late reason has been recorded.", { exact: true }).waitFor({ timeout: 120_000 });

    // The refresh may keep Section B or re-mount the flow at Section A.
    await reserveHint.waitFor({ state: "detached", timeout: 120_000 });
    if ((await sectionB.count()) === 0) {
      await pairSelect.selectOption(inPairId);
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await sectionB.waitFor({ state: "visible", timeout: 60_000 });
    }
    const readDeadline = Date.now() + 120_000;
    while (Date.now() < readDeadline && !(await sectionB.innerText()).includes(lateReasonText)) {
      await sleep(500);
    }
    assert.ok((await sectionB.innerText()).includes(lateReasonText),
      "Section B must re-read the recorded reason from the server.");
    forms.sectionBAfterReason = (await sectionB.innerText()).trim();
    assert.ok(forms.sectionBAfterReason.includes("Not applicable"),
      "The on-time technician must keep a non-applicable late reason.");
    assert.ok(!forms.sectionBAfterReason.includes("Not yet recorded"),
      "Recording the reason must clear the outstanding state.");
    await waitEnabled(reserveButton, "Reserve incoming pair");
    await page.screenshot({ path: join(evidenceDir, "02c-section-b-late-reason.png"), fullPage: true });

    // Back returns to Section A; the reason survives a fresh server read.
    if ((await sectionB.count()) > 0) {
      await page.getByRole("button", { name: "Back", exact: true }).click();
    }
    await sectionA.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await sectionB.count(), 0, "Back must return to Section A.");
    await pairSelect.selectOption(inPairId);

    await page.getByRole("button", { name: "Next", exact: true }).click();
    await sectionB.waitFor({ state: "visible", timeout: 60_000 });
    const sectionBReloaded = await sectionB.innerText();
    assert.ok(sectionBReloaded.includes(lateReasonText),
      "The recorded reason must be re-read from the server when Section B reopens.");
    assert.equal(await sectionB.locator("#late-reason").inputValue(), lateReasonText);
    forms.sectionBAfterReload = sectionBReloaded.trim();
    await page.screenshot({ path: join(evidenceDir, "02d-section-b-after-reload.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 2c — Section C: broadcast status derived from the shift's own observations.
    // -----------------------------------------------------------------------
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const sectionC = page.locator('section[aria-labelledby="handover-section-c"]');
    await sectionC.waitFor({ state: "visible", timeout: 60_000 });
    forms.sectionC = (await sectionC.innerText()).trim();
    assert.ok(forms.sectionC.includes("Broadcast Status (Outgoing Technician)"),
      "Section C must carry the dictated broadcast title.");
    assert.deepEqual((await sectionC.locator("thead th").allInnerTexts()).map((text) => text.trim()),
      ["Brand", "On-Air Status", "Remark"],
      "Section C must have Brand, On-Air Status and Remark columns.");
    assert.deepEqual((await sectionC.locator("tbody th").allInnerTexts()).map((text) => text.trim()),
      ["Joy FM", "Adom FM", "Asempa FM", "Hitz FM"],
      "Section C must list the four dictated brands in order.");
    for (const status of ["On Air", "Off Air", "Degraded"]) {
      assert.ok(forms.sectionC.includes(status), `Section C must show the recorded ${status} status.`);
    }
    assert.ok(forms.sectionC.includes("Transmitter maintenance window, 07:00–07:20"));
    assert.ok(forms.sectionC.includes("Backup feed dropouts during drive-time show"));
    assert.equal(await sectionC.locator("input, textarea, select").count(), 0,
      "Section C is derived from recorded observations, not typed.");
    await page.screenshot({ path: join(evidenceDir, "02e-section-c.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 2d — Section D: each recorded fault/activity at its latest revision.
    // -----------------------------------------------------------------------
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const sectionD = page.locator('section[aria-labelledby="handover-section-d"]');
    await sectionD.waitFor({ state: "visible", timeout: 60_000 });
    forms.sectionD = (await sectionD.innerText()).trim();
    assert.ok(forms.sectionD.includes("Active Fault/Activity (Outgoing Technician)"),
      "Section D must carry the dictated fault/activity title.");
    assert.deepEqual((await sectionD.locator("h3").allInnerTexts()).map((text) => text.trim()),
      ["Studio link dropouts", "Generator load test"],
      "Section D must list every recorded fault/activity in detection order.");
    const sectionDHeaders = (await sectionD.locator("thead th").allInnerTexts()).map((text) => text.trim());
    assert.equal(sectionDHeaders.length, 4, "Section D must render one item/details table per record.");
    assert.ok(sectionDHeaders.every((text) => text === "Item" || text === "Details"),
      "Section D must have Item and Details columns.");
    assert.deepEqual((await sectionD.locator("tbody th").allInnerTexts()).map((text) => text.trim()), [
      "Describe Fault", "Time Detected/Reported To You", "Action Taken", "Status",
      "Describe Fault", "Time Detected/Reported To You", "Action Taken", "Status",
    ], "Section D must carry all four dictated items per record.");
    assert.ok(forms.sectionD.includes("Joy FM studio link dropped three times during the breakfast show."));
    assert.ok(forms.sectionD.includes("Planned generator load test while the electricians finish the panel work."));
    assert.ok(forms.sectionD.includes("(Africa/Accra)"), "Section D must show detection time in Accra time.");
    assert.ok(forms.sectionD.includes("Switched the studio to the backup link; audio confirmed clean on all four brands."),
      "Section D must show the stored action taken.");
    assert.ok(!forms.sectionD.includes("Acknowledged the alert and escalated to transmission."),
      "Section D must show the latest revision, not the superseded report.");
    assert.ok(forms.sectionD.includes("Resolved"), "The revised fault must show its resolved status.");
    assert.ok(forms.sectionD.includes("Open"), "The unresolved activity must show its open status.");
    assert.equal(await sectionD.locator("input, textarea, select").count(), 0,
      "Section D is derived from recorded operations, not typed.");
    await page.screenshot({ path: join(evidenceDir, "02f-section-d.png"), fullPage: true });

    // Back returns to Section C; Next returns to Section D unchanged.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionC.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await sectionC.innerText(), forms.sectionC,
      "Section C must be unchanged after visiting Section D.");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await sectionD.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await sectionD.innerText(), forms.sectionD,
      "Section D must be stable across navigation.");

    // -----------------------------------------------------------------------
    // 2e — Section E: every outside broadcast at its latest revision.
    // -----------------------------------------------------------------------
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const sectionE = page.locator('section[aria-labelledby="handover-section-e"]');
    await sectionE.waitFor({ state: "visible", timeout: 60_000 });
    forms.sectionE = (await sectionE.innerText()).trim();
    assert.ok(forms.sectionE.includes("Outside Broadcast (Outgoing Technician)"),
      "Section E must carry the dictated outside-broadcast title.");
    assert.deepEqual((await sectionE.locator("h3").allInnerTexts()).map((text) => text.trim()),
      ["Outside van feed", "Remote breakfast link"],
      "Section E must list every outside broadcast in report order.");
    const sectionEHeaders = (await sectionE.locator("thead th").allInnerTexts()).map((text) => text.trim());
    assert.equal(sectionEHeaders.length, 4, "Section E must render one item/details table per record.");
    assert.ok(sectionEHeaders.every((text) => text === "Item" || text === "Details"),
      "Section E must have Item and Details columns.");
    assert.deepEqual((await sectionE.locator("tbody th").allInnerTexts()).map((text) => text.trim()), [
      "Start time", "Radio Station", "OB Running?", "Any Issues?", "Remarks",
      "Start time", "Radio Station", "OB Running?", "Any Issues?", "Remarks",
    ], "Section E must carry every remaining outside-broadcast item per record.");
    const sectionEValues = (await sectionE.locator("tbody td").allInnerTexts()).map((text) => text.trim());
    const accraPattern = /^\d{2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/;
    assert.equal(sectionEValues.length, 10, "Section E must render five details per record.");
    assert.ok(accraPattern.test(sectionEValues[0]) && accraPattern.test(sectionEValues[5]),
      "Section E must print each outside broadcast's start time.");
    assert.deepEqual(sectionEValues.slice(1, 5), [
      "Accra mall", "Ended", "Packet loss cleared after swapping the return encoder.", "-",
    ], "Section E must show each outside broadcast's latest recorded values.");
    assert.deepEqual(sectionEValues.slice(6, 9), [
      "Adom FM car park", "Running", "-",
    ], "Section E must show the second outside broadcast's latest recorded values.");
    assert.match(sectionEValues[9], /^[—–-]$/u,
      "Section E must render a dash when no issues were recorded.");
    assert.ok(!forms.sectionE.includes("Intermittent packet loss on the return feed."),
      "Section E must show the latest revision, not the superseded report.");
    assert.equal(await sectionE.locator("input, textarea, select").count(), 0,
      "Section E is derived from recorded operations, not typed.");
    await page.screenshot({ path: join(evidenceDir, "02g-section-e.png"), fullPage: true });

    // Back returns to Section D; Next returns to Section E unchanged.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionD.waitFor({ state: "visible", timeout: 60_000 });
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await sectionE.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await sectionE.innerText(), forms.sectionE,
      "Section E must be stable across navigation.");

    // -----------------------------------------------------------------------
    // 2f — Section F: unfinished tasks under their own item title.
    // -----------------------------------------------------------------------
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const sectionF = page.locator('section[aria-labelledby="handover-section-f"]');
    await sectionF.waitFor({ state: "visible", timeout: 60_000 });
    forms.sectionF = (await sectionF.innerText()).trim();
    assert.ok(forms.sectionF.includes("Pending Task (Outgoing Technician)"),
      "Section F must carry the dictated pending-task title.");
    assert.deepEqual((await sectionF.locator("h3").allInnerTexts()).map((text) => text.trim()),
      ["Replace the standby transmitter valve"],
      "Section F must list each unfinished task under its own item title.");
    assert.deepEqual((await sectionF.locator("thead th").allInnerTexts()).map((text) => text.trim()),
      ["Item", "Details"],
      "Section F must have Item and Details columns.");
    assert.deepEqual((await sectionF.locator("tbody th").allInnerTexts()).map((text) => text.trim()),
      ["Task", "Assigned To"],
      "Section F must carry Task and Assigned To beneath the item.");
    assert.deepEqual((await sectionF.locator("tbody td").allInnerTexts()).map((text) => text.trim()), [
      "Source a replacement valve for the standby transmitter and fit it before the next shift inspection.",
      "Walkthrough Outgoing Alpha, Walkthrough Outgoing Beta",
    ], "Section F must show the task description and its responsible technicians.");
    assert.equal(await sectionF.locator("input, textarea, select").count(), 0,
      "Section F is derived from recorded tasks, not typed.");
    await page.screenshot({ path: join(evidenceDir, "02h-section-f.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 2g — Section G: the signature record for both pairs.
    // -----------------------------------------------------------------------
    await page.getByRole("button", { name: "Next", exact: true }).click();
    const sectionG = page.locator('section[aria-labelledby="handover-section-g"]');
    await sectionG.waitFor({ state: "visible", timeout: 60_000 });
    forms.sectionG = (await sectionG.innerText()).trim();
    assert.ok(forms.sectionG.includes("Signature / Acknowledgement"),
      "Section G must carry the dictated signature title.");
    assert.deepEqual((await sectionG.locator("thead th").allInnerTexts()).map((text) => text.trim()),
      ["Participant", "Name", "Signature", "Date & Time"],
      "Section G must have Participant, Name, Signature and Date & Time columns.");
    assert.deepEqual((await sectionG.locator("tbody th").allInnerTexts()).map((text) => text.trim()), [
      "Outgoing technician", "Outgoing technician", "Incoming technician", "Incoming technician",
    ], "Section G must name both outgoing and both incoming participants.");
    assert.deepEqual((await sectionG.locator("tbody td").allInnerTexts()).map((text) => text.trim()), [
      names.outA, "Pending", "—",
      names.outB, "Pending", "—",
      names.inA, "Pending", "—",
      names.inB, "Pending", "—",
    ], "Every signature must read Pending until that technician confirms.");
    assert.equal(await sectionG.locator("input, textarea, select").count(), 0,
      "Section G is the signature record, not typed evidence.");
    assert.equal(await page.getByRole("button", { name: "Next", exact: true }).count(), 0,
      "Section G is the last section before the reservation form.");
    await page.screenshot({ path: join(evidenceDir, "02i-section-g.png"), fullPage: true });

    // Back returns to Section F; F is unchanged after visiting Section G.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionF.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await sectionF.innerText(), forms.sectionF,
      "Section F must be stable across navigation.");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await sectionG.waitFor({ state: "visible", timeout: 60_000 });
    assert.equal(await sectionG.innerText(), forms.sectionG,
      "Section G must be stable across navigation.");

    // Section F is verified. Close the task so the consolidated report is not
    // blocked by unclassified pending work (v2 has no supervisor disposition
    // path); the report then carries it as terminal task evidence.
    await ref("tasks", taskId).update({ status: "completed", updatedAt: new Date().toISOString() });

    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionF.waitFor({ state: "visible", timeout: 60_000 });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionE.waitFor({ state: "visible", timeout: 60_000 });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionD.waitFor({ state: "visible", timeout: 60_000 });

    // Section C's own Back/Next path still leads to Section B and back.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionC.waitFor({ state: "visible", timeout: 60_000 });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await sectionB.waitFor({ state: "visible", timeout: 60_000 });
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await sectionC.waitFor({ state: "visible", timeout: 60_000 });

    forms.reserveForm = (await reserveSection.innerText()).trim();
    assert.equal(await reserveSection.locator('input[type="password"]').count(), 0,
      "The reservation form must not ask for a password.");
    assert.equal(await reserveSection.locator('select[name="pairId"]').count(), 0,
      "The pair must be chosen in Section A, not in the reservation form.");
    assert.equal(await reserveSection.locator('input[name="start"]').count(), 1);
    assert.equal(await reserveSection.locator('input[name="end"]').count(), 1);
    await page.screenshot({ path: join(evidenceDir, "03-reserve-form.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 3 — reserve the incoming pair through the form.
    // -----------------------------------------------------------------------
    const reserveResponse = await submitWithRetry(
      isPost("/reservation"),
      () => reserveSection.getByRole("button", { name: "Reserve incoming pair", exact: true }).click(),
      async () => {
        await sectionA.waitFor({ state: "visible", timeout: 120_000 });
        await sectionA.locator('select[name="pairId"]').selectOption(inPairId);
      },
    );
    assert.equal(reserveResponse.status(), 201, await reserveResponse.text());
    await waitForWorkflow(page, shiftId);
    assert.equal(new URL(page.url()).pathname, `/technician/handovers/v2/${shiftId}`);

    // -----------------------------------------------------------------------
    // 4 — the workflow, BEFORE any password is involved.
    // -----------------------------------------------------------------------
    const workflowText = await mainRegion().innerText();
    assert.match(workflowText, /collecting confirmations/);
    assert.ok(workflowText.includes("No preparation exists yet. Prepare the consolidated report to begin the review."));

    await sectionA.waitFor({ state: "visible", timeout: 60_000 });
    forms.sectionA = (await sectionA.innerText()).trim();
    assert.ok(forms.sectionA.includes(names.inA) && forms.sectionA.includes(names.inB),
      "Section A must name both reserved incoming technicians.");
    assert.ok(!forms.sectionA.includes("Not yet reserved"), "Section A must reflect the reserved incoming pair.");
    assert.ok(!forms.sectionA.includes("Not yet begun"), "Section A must show the handover start time once begun.");
    assert.equal(await sectionA.locator('input[type="password"]').count(), 0,
      "Section A must not ask for a password.");

    const nextStep = page.locator('section[aria-labelledby="handover-next-step"]');
    const readiness = page.locator('section[aria-label="Handover readiness"]');
    const participants = page.locator('section[aria-label="Participant confirmations"]');
    const confirmation = page.locator("#handover-confirmation");
    const actions = page.locator("#handover-preparation");
    const commit = page.locator("#handover-commit");

    forms.workflowHeader = (await mainRegion().locator("header").first().innerText()).trim();
    forms.nextStepBeforeFreeze = (await nextStep.innerText()).trim();
    forms.readiness = (await readiness.innerText()).trim();
    forms.participantConfirmations = (await participants.innerText()).trim();
    forms.yourConfirmationBeforeFreeze = (await confirmation.innerText()).trim();
    forms.outgoingActions = (await actions.innerText()).trim();
    forms.commitBeforeConfirmation = (await commit.innerText()).trim();

    assert.ok(forms.yourConfirmationBeforeFreeze.includes("Confirmation is available only after the consolidated report is frozen."));
    assert.equal(await confirmation.locator('input[type="password"]').count(), 0,
      "No confirmation password field may exist before the report is frozen.");
    assert.equal(await actions.locator('input[type="password"]').count(), 0,
      "Prepare, absence and freeze forms must not ask for a password.");
    assert.equal(await commit.locator('input[type="password"]').count(), 1,
      "The commit section carries the password form it will need after confirmation.");
    assert.equal(await commit.getByRole("button", { name: /Commit handover/ }).isDisabled(), true,
      "Committing must stay unavailable until the technician has personally confirmed.");

    const actionForms = actions.locator("form");
    assert.equal(await actionForms.count(), 3, "Prepare, absence and freeze are three distinct forms.");
    forms.prepareForm = (await actionForms.nth(0).innerText()).trim();
    forms.absenceForm = (await actionForms.nth(1).innerText()).trim();
    forms.freezeForm = (await actionForms.nth(2).innerText()).trim();
    await page.screenshot({ path: join(evidenceDir, "03-report-actions.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 5 — prepare the consolidated report.
    // -----------------------------------------------------------------------
    await actionForms.nth(0).locator('input[name="reason"]').fill("Walkthrough: outgoing evidence reviewed");
    const [prepareResponse] = await Promise.all([
      page.waitForResponse(isPost("/report"), { timeout: 180_000 }),
      actionForms.nth(0).getByRole("button", { name: /Prepare consolidated report|Re-prepare identical report/ }).click(),
    ]);
    assert.ok([200, 201].includes(prepareResponse.status()), await prepareResponse.text());
    await page.getByText("Consolidated report prepared for review.", { exact: true }).waitFor({ timeout: 120_000 });
    await page.getByText("Prepared report (awaiting review)", { exact: true }).waitFor({ timeout: 120_000 });
    await page.getByText("Preparation revision 1", { exact: true }).waitFor({ timeout: 120_000 });
    forms.afterPrepareNextStep = (await nextStep.innerText()).trim();
    forms.afterPrepareFreezeForm = (await actions.locator("form").nth(2).innerText()).trim();
    assert.equal(await confirmation.locator('input[type="password"]').count(), 0,
      "Preparing alone must not open the confirmation password gate.");
    await page.screenshot({ path: join(evidenceDir, "04-prepared.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 6 — freeze the report; only now does the password gate open.
    // -----------------------------------------------------------------------
    const freezeForm = actions.locator("form").nth(2);
    await freezeForm.locator('input[name="reason"]').fill("Both outgoing technicians reviewed the consolidated evidence");
    await waitEnabled(freezeForm.getByRole("button", { name: /Review complete/ }), "Freeze report button");
    const [freezeResponse] = await Promise.all([
      page.waitForResponse(isPost("/report/freeze"), { timeout: 180_000 }),
      freezeForm.getByRole("button", { name: /Review complete/ }).click(),
    ]);
    assert.ok([200, 201].includes(freezeResponse.status()), await freezeResponse.text());
    await page.getByText("Report frozen. It is now immutable.", { exact: true }).waitFor({ timeout: 120_000 });
    await page.getByRole("heading", { name: "Frozen report content (immutable)", exact: true }).waitFor({ timeout: 120_000 });
    await page.getByRole("heading", { name: "Freeze binding", exact: true }).waitFor({ timeout: 60_000 });

    forms.afterFreezeNextStep = (await nextStep.innerText()).trim();
    forms.yourConfirmationAfterFreeze = (await confirmation.innerText()).trim();
    forms.commitAfterFreeze = (await commit.innerText()).trim();
    const confirmPassword = confirmation.locator('input[type="password"]');
    assert.equal(await confirmPassword.count(), 1,
      "Freezing the report must open exactly one confirmation password gate.");
    assert.equal(await confirmPassword.getAttribute("autocomplete"), "current-password");
    await waitEnabled(confirmation.getByRole("button", { name: "Confirm this handover for myself", exact: true }), "Confirm button");
    assert.ok(forms.yourConfirmationAfterFreeze.includes("Your current password"));
    assert.ok(forms.yourConfirmationAfterFreeze.includes("Confirm this handover for myself"));
    assert.equal(await commit.getByRole("button", { name: /Commit handover/ }).isDisabled(), true,
      "Commit must remain disabled until the confirmation is recorded.");
    await page.screenshot({ path: join(evidenceDir, "05-frozen-password-gate.png"), fullPage: true });

    // -----------------------------------------------------------------------
    // 7 — the persisted state confirms the walkthrough stopped at the gate.
    // -----------------------------------------------------------------------
    const report = await page.request.get(`${origin}/api/operations/shifts/${shiftId}/handover/v2/report`, {
      headers: { Accept: "application/json" },
    });
    assert.equal(report.status(), 200);
    const reportBody = await report.json();
    const aggregate = reportBody.report.aggregate;
    assert.equal(aggregate.lifecycleStatus, "collecting_confirmations");
    assert.ok(aggregate.reportBinding, "The frozen report must be bound to the aggregate.");
    assert.deepEqual(aggregate.confirmations, [], "No confirmation may be recorded by the walkthrough.");
    assert.deepEqual(aggregate.absences, [], "No absence may be declared by the walkthrough.");
    const shifts = await db.collection("shifts").get();
    assert.equal(shifts.size, 1, "No incoming shift may exist before the passworded acceptance.");
    const attendance = await ref("shift_attendance", `${shiftId}_${uids.outA}`).get();
    assert.equal(attendance.get("clockOut"), null);
    const reports = await db.collection("handover_reports_v2").get();
    assert.ok(reports.size >= 1, "The freeze must persist an immutable report version.");

    // The late reason is form data, not attendance evidence.
    const formDoc = await ref("handover_forms_v2", `form_v2_${shiftId}`).get();
    assert.equal(formDoc.exists, true, "The recorded late reason must persist as handover form data.");
    const storedReasons = formDoc.get("sectionB.lateReasons");
    assert.deepEqual(Object.keys(storedReasons ?? {}), [uids.outA],
      "Only the late technician's own entry may be stored.");
    assert.equal(storedReasons[uids.outA].reason, lateReasonText);
    assert.equal(storedReasons[uids.outA].recordedBy, uids.outA);
    assert.ok(Number.isFinite(Date.parse(storedReasons[uids.outA].recordedAt)));
    forms.storedLateReason = storedReasons[uids.outA];
    assert.equal(attendance.get("lateReason"), undefined,
      "The late reason must never be written into the attendance record.");
    const formAudits = await db.collection("audit_logs")
      .where("action", "==", "EQUAL_SHIFT_HANDOVER_FORM_LATE_REASON_RECORDED_V2").get();
    assert.equal(formAudits.size, 1, "Recording a late reason must write exactly one audit entry.");
    assert.equal(formAudits.docs[0].get("actorUid"), uids.outA);
    assert.equal(formAudits.docs[0].get("outgoingShiftId"), shiftId);
    forms.lateReasonAudit = formAudits.docs[0].data();

    assert.deepEqual(browserErrors, [], `Browser errors were captured:\n${browserErrors.join("\n")}`);

    forms.outgoingTechnician = names.outA;
    forms.shiftStatus = "collecting confirmations";
    forms.completedSteps = ["begin", "section A", "section B late reason", "section C", "section D", "section E", "section F", "section G", "reserve", "prepare", "freeze", "password gate reached"];
    forms.passwordGate = {
      section: "Your confirmation",
      label: "Your current password",
      button: "Confirm this handover for myself",
      note: "Not submitted: the walkthrough stops here.",
    };
    await writeFile(join(evidenceDir, "forms.json"), JSON.stringify(forms, null, 2), "utf8");
    console.log(`Evidence directory: ${evidenceDir}`);
    console.log(JSON.stringify({
      passed: true,
      shiftId,
      steps: forms.completedSteps,
      passwordGate: forms.passwordGate,
      formsCaptured: Object.keys(forms).length,
    }, null, 2));
    console.log("HANDOVER FORM WALKTHROUGH PASSED — every form before the password gate rendered without a password field.");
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
