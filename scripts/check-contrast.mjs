// Checks the colour tokens in src/app/globals.css against WCAG 2.x
// contrast ratios, in the light and dark themes. Text pairs must reach
// 4.5:1 (AA, normal text) and fail the run otherwise; graphics (bars,
// meters, borders) are reported against 3:1 for information only, since
// every one of them is paired with text that carries the same figure.
//
// Usage: node scripts/check-contrast.mjs [path to globals.css]

import { readFileSync } from "node:fs";

const css = readFileSync(process.argv[2] ?? "src/app/globals.css", "utf8");

/** The declarations inside the first rule whose selector starts with `selector`. */
function block(selector) {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error(`unclosed rule ${selector}`);
}

function variables(body) {
  const out = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g))
    out[m[1]] = m[2].trim();
  return out;
}

const light = variables(block(":root {"));
const dark = { ...light, ...variables(block(':root[data-theme="dark"]')) };

function parse(value) {
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(1);
  }
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`not a colour: ${value}`);
  const [r, g, b, a = 1] = m[1].split(",").map(Number);
  return [r, g, b, a];
}

/** A translucent colour as it shows over an opaque one. */
const over = (fg, bg) =>
  [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);

function luminance([r, g, b]) {
  const f = (x) => {
    x /= 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground token, background token, where it's used]
const TEXT = [
  ["text", "card", "body text"],
  ["text", "page", "page title"],
  ["text", "subtle", "table header row"],
  ["text-secondary", "card", "labels, descriptions"],
  ["text-secondary", "page", "page descriptions"],
  ["text-secondary", "subtle", "table header text"],
  ["text-muted", "card", "meta text"],
  ["text-muted", "page", "footnotes"],
  ["text-muted", "subtle", "meta text in a header"],
  ["accent-strong", "card", "green figures, margin"],
  ["accent-strong", "accent-soft", "badge-accent, success banner, icon tile"],
  ["nav-active-text", "nav-active-bg", "active navigation item"],
  ["on-accent-deep", "accent-deep", "primary button"],
  ["warning-text", "warning-soft", "warning banner and badge"],
  ["danger-text", "danger-soft", "danger banner and badge"],
  ["danger-text", "card", "error text"],
  ["info-text", "info-soft", "info badge"],
];
const GRAPHICS = [
  ["on-warning-icon", "warning-icon", "glyph in the warning icon"],
  ["on-danger-icon", "danger-icon", "glyph in the danger icon"],
  ["accent", "card", "revenue bars, budget meter"],
  ["cost", "card", "AI cost bars"],
  ["warning-icon", "card", "budget meter at 80% or more"],
  ["danger-icon", "card", "budget meter at 100% or more"],
  ["line-strong", "card", "input borders"],
];

let failures = 0;
for (const [name, theme] of [
  ["light", light],
  ["dark", dark],
]) {
  console.log(`\n${name} theme`);
  for (const [pairs, min, isText] of [
    [TEXT, 4.5, true],
    [GRAPHICS, 3, false],
  ]) {
    for (const [fg, bg, use] of pairs) {
      const under = bg === "page" ? parse(theme.page) : parse(theme.card);
      const back = over(parse(theme[bg]), under);
      const r = ratio(over(parse(theme[fg]), back), back);
      const ok = r >= min;
      if (!ok && isText) failures++;
      const mark = ok ? "pass" : isText ? "FAIL" : "note";
      console.log(
        `${mark}  ${r.toFixed(2).padStart(5)}:1  ${fg} on ${bg} (${use})`,
      );
    }
  }
}
console.log(
  failures
    ? `\n${failures} text pair(s) below 4.5:1`
    : "\nEvery text pair reaches 4.5:1.",
);
process.exitCode = failures ? 1 : 0;
