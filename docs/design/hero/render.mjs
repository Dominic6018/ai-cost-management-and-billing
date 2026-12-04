// Renders index.html in this folder to docs/images/hero.png (1600x900).
//
// Playwright isn't a project dependency; install it for the run:
//   npm install --no-save playwright-core
//   node docs/design/hero/render.mjs
// CHROME_PATH picks the browser (default: Playwright's "chrome" channel).

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../../images/hero.png");

const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1,
  });
  await page.goto(pathToFileURL(path.join(here, "index.html")).href, {
    waitUntil: "networkidle",
  });
  await page.evaluate(() => document.fonts.ready);
  await mkdir(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  console.log(`- ${path.relative(process.cwd(), out)}`);
} finally {
  await browser.close();
}
