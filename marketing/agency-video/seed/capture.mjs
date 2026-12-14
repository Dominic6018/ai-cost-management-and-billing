// Captures the product screens the video shows, from a running app holding
// the demo agency (seed/agency.ts), signed in as its local admin. Full-page
// PNGs at 2x, in dark and light, into public/screens/<theme>/<name>.png.
//
// Usage: node capture.mjs <base URL> <email> <password file> <out dir> [name=path ...]
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const [base, email, passwordFile, outDir, ...pairs] = process.argv.slice(2);
const password = readFileSync(passwordFile, "utf8").trim();
const pages = pairs.map((pair) => pair.split(/=(.*)/s).slice(0, 2));
const port = 9400 + Math.floor(Math.random() * 300);
const chrome = spawn(
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${path.join(tmpdir(), `mv-capture-${port}`)}`,
    "--hide-scrollbars",
    "--window-size=1440,900",
    "about:blank",
  ],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets = [];
for (let i = 0; i < 60 && !targets.some((t) => t.type === "page"); i++) {
  await sleep(250);
  targets = await fetch(`http://127.0.0.1:${port}/json`)
    .then((r) => r.json())
    .catch(() => []);
}
const ws = new WebSocket(
  targets.find((t) => t.type === "page").webSocketDebuggerUrl,
);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const n = ++id;
    pending.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const evaluate = async (expression) =>
  (
    await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
  ).result?.result?.value;
const go = async (url) => {
  await send("Page.navigate", { url });
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    if ((await evaluate("document.readyState")) === "complete") break;
  }
  await sleep(1500);
};

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 900,
  deviceScaleFactor: 2,
  mobile: false,
});

await go(`${base}/login`);
await evaluate(`(() => {
  const set = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value"); d.set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  set(document.querySelector('input[name="email"]'), ${JSON.stringify(email)});
  set(document.querySelector('input[name="password"]'), ${JSON.stringify(password)});
  document.querySelector('form button[type="submit"], form button').click();
})()`);
await sleep(4000);
const where = await evaluate("location.pathname");
if (where.startsWith("/login")) throw new Error("Sign-in failed");

const report = [];
for (const theme of ["dark", "light"]) {
  await send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: theme },
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  });
  const dir = path.join(outDir, theme);
  mkdirSync(dir, { recursive: true });
  for (const [name, pagePath] of pages) {
    await go(`${base}${pagePath}`);
    const size = await evaluate(
      "({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, title: document.title })",
    );
    const shot = await send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: {
        x: 0,
        y: 0,
        width: 1440,
        height: Math.min(size.h, 4000),
        scale: 1,
      },
    });
    writeFileSync(
      path.join(dir, `${name}.png`),
      Buffer.from(shot.result.data, "base64"),
    );
    report.push(`${theme}/${name}: ${pagePath} -> ${size.title} (${size.h}px)`);
  }
}
console.log(report.join("\n"));
ws.close();
chrome.kill();
process.exit(0);
