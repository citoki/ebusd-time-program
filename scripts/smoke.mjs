// Browser smoke test: starts its own Vite dev server, drives the dev page (simulated controller,
// test/fake-ebusd.ts) in headless Chromium and checks the main flows end to end.
// Usage: npm run test:e2e   (once: npx playwright install chromium)
import { chromium } from "playwright";
import { createServer } from "vite";

process.env.DEV_ARTIFACTS = "0"; // no README/docs rebuilds (scripts/dev-artifacts.mjs)

const server = await createServer({ configFile: "vite.config.ts", root: "dev", logLevel: "error", server: { port: 0 } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();

let failed = 0;
async function check(name, query, fn) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 1100 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  try {
    await page.goto(`${base}?${query}`, { waitUntil: "networkidle" });
    const card = page.locator("#wide ebusd-time-program-card");
    await card.locator("ha-card").waitFor();
    await fn(card, page);
    if (errors.length) throw new Error(`console errors:\n  ${errors.join("\n  ")}`);
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n    ${String(e.message ?? e).split("\n").join("\n    ")}`);
  } finally {
    await page.close();
  }
}

function expectEqual(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const text = (locator) => locator.innerText();

console.log("smoke test (dev page, simulated controller)");

await check("edit mode: tabs and slots of Z1", "", async (card) => {
  expectEqual(await card.locator(".tab").allInnerTexts(), ["Z1", "HWC", "CC"], "tabs");
  expectEqual(await card.locator(".slot-row").count(), 2, "Z1 slots Mo–Fr");
});

await check("slot sheet: change a temperature and write it to the controller", "delay=0", async (card) => {
  await card.locator(".field.pill").first().click();
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".round-btn").nth(1).click(); // +0.5 °C
  await sheet.locator(".btn.primary").click(); // Done
  expectEqual(await text(card.locator(".field.pill").first()), "21.5 °C", "draft temperature");
  await card.locator(".apply-bar .btn.primary").click(); // Apply to 5 days
  await card.locator(".busy-panel.done").waitFor({ timeout: 15_000 });
});

await check("set-back dialog: save a new value", "delay=0", async (card) => {
  await card.locator(".info-btn").click();
  const dialog = card.locator("dialog[open]");
  expectEqual(await text(dialog.locator(".temp-value")), "17.0 °C", "set-back before");
  await dialog.locator(".round-btn").nth(1).click();
  await dialog.locator(".btn.primary").click(); // Save
  await dialog.waitFor({ state: "detached" });
  const title = await card.locator(".info-btn").getAttribute("title");
  if (!title?.includes("17.5 °C")) throw new Error(`info tooltip should show 17.5 °C: ${title}`);
});

await check("info dialog of hot water: text only, Escape closes", "tab=1", async (card, page) => {
  await card.locator(".info-btn").click();
  const dialog = card.locator("dialog[open]");
  expectEqual(await dialog.locator(".temp-value").count(), 0, "temperature control");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
});

await check("hot water: one temperature above the slots, saved right away (issue #7)", "tab=1&delay=0", async (card) => {
  expectEqual(await card.locator(".slot-row .field.pill").count(), 0, "temperature per slot");
  const pill = card.locator(".shared-temp .field.pill");
  expectEqual(await text(pill), "50.0 °C", "shared temperature before");
  await pill.click();
  const dialog = card.locator("dialog[open]");
  await dialog.locator(".round-btn").nth(1).click(); // +0.5 °C
  await dialog.locator(".btn.primary").click(); // Save
  await dialog.waitFor({ state: "detached" });
  await card.locator(".shared-temp .field.pill", { hasText: "50.5 °C" }).waitFor({ timeout: 5_000 });
  expectEqual(await card.locator(".apply-bar").count(), 0, "no unsaved draft");
});

await check("preview: today and tomorrow, stacked, without label line", "mode=preview&stacked=1&range=today_tomorrow&nolabel=1", async (card) => {
  expectEqual(await card.locator(".week-day").count(), 6, "rows (3 programs × 2 days)");
  expectEqual(await card.locator(".detail").count(), 0, "label lines");
});

await check("German: card title", "lang=de", async (card) => {
  expectEqual(await text(card.locator(".title")), "Wochenprogramm", "title");
});

await check("ebusd offline: program shows the error", "state=offline", async (card) => {
  const status = await card.locator(".status").getAttribute("aria-label");
  if (!status?.includes("not available")) throw new Error(`status should say offline: ${status}`);
});

await check("source vaillant_ebus: read through the action and write a temperature", "source=vaillant_ebus&delay=0", async (card) => {
  await card.locator(".slot-row").first().waitFor();
  expectEqual(await card.locator(".slot-row").count(), 2, "Z1 slots Mo–Fr");
  await card.locator(".field.pill").first().click();
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".round-btn").nth(1).click(); // +0.5 °C
  await sheet.locator(".btn.primary").click(); // Done
  await card.locator(".apply-bar .btn.primary").click(); // Apply to 5 days
  await card.locator(".busy-panel.done").waitFor({ timeout: 15_000 });
  expectEqual(await text(card.locator(".field.pill").first()), "21.5 °C", "temperature after write");
});

await check("source vaillant_ebus: a day the controller ignores stops the write", "source=vaillant_ebus&delay=0&ignore=Z1Timer_Tuesday", async (card) => {
  await card.locator(".slot-row").first().waitFor();
  await card.locator(".field.pill").first().click();
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".round-btn").nth(1).click();
  await sheet.locator(".btn.primary").click();
  await card.locator(".apply-bar .btn.primary").click();
  await card.locator(".busy-panel.failed").waitFor({ timeout: 15_000 });
  const panel = await text(card.locator(".busy-panel"));
  if (!panel.includes("did not store")) throw new Error(`failure should name the reason: ${panel}`);
});

await check("editing after a failed write: Apply sends the new draft, Restore the original (issue #8)", "delay=0&timeout=2&days=monday&ignore=Z1Timer_Monday", async (card, page) => {
  const sent = [];
  page.on("console", (m) => m.text().startsWith("mqtt.publish ebusd/ctlv2/Z1Timer_Monday/set") && sent.push(m.text().split("← ")[1]));
  const bumpFirstTemp = async () => {
    await card.locator(".field.pill").first().click();
    const sheet = card.locator("dialog[open]");
    await sheet.locator(".round-btn").nth(1).click(); // +0.5 °C
    await sheet.locator(".btn.primary").click(); // Done
  };
  await bumpFirstTemp(); // 21.5
  await card.locator(".apply-bar .btn.primary").click();
  await card.locator(".busy-panel.failed").waitFor({ timeout: 15_000 });
  await bumpFirstTemp(); // 22.0, while the error panel is open
  expectEqual(await card.locator(".busy-panel").count(), 0, "failed panel after editing");
  await card.locator(".apply-bar .btn.primary").click();
  await card.locator(".busy-panel.failed").waitFor({ timeout: 15_000 });
  expectEqual(sent.at(-2), "0;2;06:00;08:00;22.0", "second write uses the new draft");
  await card.locator(".busy-panel .btn", { hasText: "Restore previous" }).click();
  // the controller never took the writes, so it still matches the restored values
  await card.locator(".busy-panel.done").waitFor({ timeout: 15_000 });
  expectEqual(sent.at(-2), "0;2;06:00;08:00;21.0", "restore writes the values from before the first attempt");
});

await check("source arotherm_genia_ebusd: read and write circulation through CirculationTimer", "source=arotherm_genia_ebusd&tab=2&delay=0", async (card) => {
  await card.locator(".slot-row").first().waitFor();
  expectEqual(await card.locator(".slot-row").count(), 2, "CC slots Mo–Fr");
  await card.locator(".field.time").nth(1).click(); // end time (06:10)
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".quick .btn").nth(1).click(); // +10 min -> 06:20
  await sheet.locator(".btn.primary").click(); // Done
  await card.locator(".apply-bar .btn.primary").click(); // Apply to 5 days
  await card.locator(".busy-panel.done").waitFor({ timeout: 15_000 });
  expectEqual(await text(card.locator(".field.time").nth(1)), "06:20", "end time after write");
});

await check("source arotherm_genia_ebusd: cooling write the controller ignores shows the cooling switch hint (#29)", "source=arotherm_genia_ebusd&programs=z1,cool1,silent&tab=1&delay=0&coolreport=none&ignore=CoolingTimer_Monday", async (card) => {
  await card.locator(".slot-row").first().waitFor();
  await card.locator(".field.pill").first().click(); // 24.0 °C
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".round-btn").nth(1).click(); // +0.5 °C
  await sheet.locator(".btn.primary").click(); // Done
  await card.locator(".apply-bar .btn.primary").click(); // Apply to 5 days
  await card.locator(".busy-panel.failed").waitFor({ timeout: 15_000 });
  const hint = await text(card.locator(".busy-panel .busy-hint"));
  if (!hint.includes("Circuit 1 Cooling Enabled")) throw new Error(`cooling hint missing: ${hint}`);
});

await check("source arotherm_genia_ebusd: a failed silent mode write has no cooling hint", "source=arotherm_genia_ebusd&programs=z1,cool1,silent&tab=2&delay=0&ignore=SilentTimer_Monday", async (card) => {
  await card.locator(".slot-row").first().waitFor();
  await card.locator(".field.time").nth(1).click(); // end time of the first slot
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".quick .btn").nth(0).click(); // -10 min
  await sheet.locator(".btn.primary").click(); // Done
  await card.locator(".apply-bar .btn.primary").click();
  await card.locator(".busy-panel.failed").waitFor({ timeout: 15_000 });
  expectEqual(await card.locator(".busy-panel .busy-hint").count(), 0, "hint on a silent mode failure");
});

await check("cooling switch off (1.5.1+): warning, Save blocked; switched on + Check again: Save works (#29)", "source=arotherm_genia_ebusd&programs=z1,cool2&tab=1&delay=0&cooling=off", async (card, page) => {
  await card.locator(".slot-row").first().waitFor();
  const warning = await text(card.locator(".banner.cooling-off"));
  if (!warning.includes("Circuit 2 Cooling Enabled")) throw new Error(`cooling-off warning missing: ${warning}`);
  await card.locator(".field.pill").first().click();
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".round-btn").nth(1).click(); // +0.5 °C
  await sheet.locator(".btn.primary").click(); // Done
  expectEqual(await card.locator(".apply-bar .btn.primary").isDisabled(), true, "Save disabled while cooling is off");
  await page.selectOption("#cooling-switch", "on");
  await card.locator(".banner.cooling-off .btn").click(); // Check again
  await card.locator(".banner.cooling-off").waitFor({ state: "detached" });
  await card.locator(".apply-bar .btn.primary").click();
  await card.locator(".busy-panel.done").waitFor({ timeout: 15_000 });
});

await check("cooling switch reported on (1.5.1+): a failed write has no cooling hint", "source=arotherm_genia_ebusd&programs=z1,cool1&tab=1&delay=0&ignore=CoolingTimer_Monday", async (card) => {
  await card.locator(".slot-row").first().waitFor();
  await card.locator(".field.pill").first().click();
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".round-btn").nth(1).click();
  await sheet.locator(".btn.primary").click();
  await card.locator(".apply-bar .btn.primary").click();
  await card.locator(".busy-panel.failed").waitFor({ timeout: 15_000 });
  expectEqual(await card.locator(".busy-panel .busy-hint").count(), 0, "hint although the integration reports cooling on");
});

await check("cooling reported unknown, switch actually off: write fails at the read-back, with the cooling hint", "source=arotherm_genia_ebusd&programs=z1,cool1&tab=1&delay=0&cooling=off&coolreport=unknown", async (card) => {
  await card.locator(".slot-row").first().waitFor();
  expectEqual(await card.locator(".banner.cooling-off").count(), 0, "warning although the state is unknown");
  await card.locator(".field.pill").first().click();
  const sheet = card.locator("dialog[open]");
  await sheet.locator(".round-btn").nth(1).click();
  await sheet.locator(".btn.primary").click();
  await card.locator(".apply-bar .btn.primary").click();
  await card.locator(".busy-panel.failed").waitFor({ timeout: 15_000 });
  const hint = await text(card.locator(".busy-panel .busy-hint"));
  if (!hint.includes("Circuit 1 Cooling Enabled")) throw new Error(`cooling hint missing: ${hint}`);
});

await browser.close();
await server.close();
console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
