// Screenshots for the README and the documentation, from the dev pages (needs `npm run dev` on port 5199 and
// `cwebp`). Element screenshots at 2x, saved as docs/assets/<name>.webp.
// Usage: node scripts/doc-shots.mjs [name …]   (default: all)
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const BASE = "http://localhost:5199";

/** name -> page, element and optional preparation */
const SHOTS = {
  "edit-wide": { url: "/", target: "#wide ebusd-time-program-card" },
  "edit-narrow": { url: "/", target: "#narrow ebusd-time-program-card" },
  "theme-saunier-duval": { url: "/?theme=saunier-duval", target: "#wide ebusd-time-program-card" },
  "theme-default": { url: "/?theme=default&ha=light", target: "#wide ebusd-time-program-card" },
  "visual-editor": {
    url: "/editor.html",
    prepare: (page) => page.locator("main").evaluate((m) => (m.style.width = "fit-content")),
    target: "main",
  },
  "visual-editor-source": {
    url: "/editor.html",
    prepare: (page) => page.getByRole("button", { name: /^Data source/ }).click(),
    target: (page) => page.getByRole("button", { name: /^Data source/ }).locator("xpath=.."),
  },
};

const names = process.argv.slice(2);
const unknown = names.filter((n) => !(n in SHOTS));
if (unknown.length) {
  console.error(`unknown: ${unknown.join(", ")} (known: ${Object.keys(SHOTS).join(", ")})`);
  process.exit(1);
}

const tmp = mkdtempSync(join(tmpdir(), "doc-shots-"));
const browser = await chromium.launch();
const errors = [];
try {
  for (const name of names.length ? names : Object.keys(SHOTS)) {
    const shot = SHOTS[name];
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
    page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
    await page.goto(BASE + shot.url, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500); // the fake controller answers the first reads with a delay
    if (shot.prepare) {
      await shot.prepare(page);
      await page.waitForTimeout(300);
    }
    const target = typeof shot.target === "string" ? page.locator(shot.target).first() : shot.target(page);
    const png = join(tmp, `${name}.png`);
    await target.screenshot({ path: png });
    execFileSync("cwebp", ["-quiet", "-q", "85", png, "-o", `docs/assets/${name}.webp`]);
    console.log(`saved docs/assets/${name}.webp`);
    await page.close();
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
