import { chromium } from "playwright";

const base = "http://127.0.0.1:3100";
const expected = ["Tech One", "Tech Two", "Tech Three", "Tech Four"];

const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext();
const page = await context.newPage();

const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
const failedRequests = [];
page.on("response", (res) => {
  if (res.url().includes("/api/operations/standing-additional") && !res.ok()) {
    failedRequests.push(`${res.status()} ${res.url()}`);
  }
});

await page.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForSelector("#email", { timeout: 60000 });
await page.waitForTimeout(5000);
await page.fill("#email", "supervisor@shiftchange.test");
await page.fill("#password", "SuperShift#2026");
await page.click('button[type="submit"]');
await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60000 });
console.log("Signed in, landed on:", page.url());

await page.goto(`${base}/supervisor/technician-pairs`, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(5000);
await page.getByText("Additional Morning Technicians", { exact: true }).first().waitFor({ timeout: 30000 });

const sections = await page.locator("section", { hasText: "Additional Morning Technicians" }).all();
console.log("Standing roster sections:", sections.length);

let ok = sections.length >= 2;
for (let i = 0; i < sections.length; i += 1) {
  const section = sections[i];
  await section.locator("select").first().waitFor({ timeout: 15000 });
  const options = await section.locator("select option").allInnerTexts();
  const trimmed = options.map((o) => o.trim());
  const missing = expected.filter((name) => !trimmed.includes(name));
  const pairHeading = await section
    .locator("xpath=ancestor::article[1]")
    .locator("h2, h3")
    .first()
    .innerText()
    .catch(() => "(unknown pair)");
  console.log(`Section ${i + 1} [${pairHeading.replace(/\s+/g, " ").trim()}] selectable:`, trimmed);
  if (missing.length) {
    ok = false;
    console.log("  MISSING:", missing);
  }
}

console.log("Failed standing-additional API responses:", failedRequests);
console.log("Console errors:", consoleErrors.slice(0, 5));
await browser.close();

if (!ok) {
  console.error("UI verification FAILED");
  process.exit(1);
}
if (failedRequests.length) {
  console.error("API verification FAILED");
  process.exit(1);
}
console.log("UI verification PASSED: all four seeded technicians appear in every pair selector.");
