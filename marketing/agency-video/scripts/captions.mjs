// Builds the caption cues from src/data/script.json, once, so the burned-in
// captions, the .srt and the .vtt all share the same timing.
//
//   node scripts/captions.mjs
//
// Writes src/data/captions.json, out/metervanta-agency-product-video.srt and
// out/metervanta-agency-product-video.vtt.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = JSON.parse(
  readFileSync(join(root, "src/data/script.json"), "utf8"),
);
const fps = script.fps;
const MAX_WORDS = 11;

/** Split a narration line into readable pieces, at a comma where it can. */
function pieces(line) {
  const words = line.split(" ");
  if (words.length <= MAX_WORDS) return [line];
  const mid = words.length / 2;
  let cut = -1;
  words.forEach((w, i) => {
    if (/[,:;]$/.test(w) && i + 1 >= 3 && words.length - i - 1 >= 3) {
      if (cut < 0 || Math.abs(i + 1 - mid) < Math.abs(cut - mid)) cut = i + 1;
    }
  });
  if (cut < 0) cut = Math.ceil(mid);
  return [
    ...pieces(words.slice(0, cut).join(" ")),
    ...pieces(words.slice(cut).join(" ")),
  ];
}

const cues = [];
for (const scene of script.scenes) {
  const parts = scene.narration.flatMap(pieces);
  const start = scene.from + 12;
  const end = scene.to - 12;
  const weights = parts.map((p) => p.split(" ").length + 2);
  const total = weights.reduce((a, b) => a + b, 0);
  let at = start;
  parts.forEach((text, i) => {
    const len = ((end - start) * weights[i]) / total;
    cues.push({ from: Math.round(at), to: Math.round(at + len) - 4, text });
    at += len;
  });
}

const stamp = (frame, sep) => {
  const ms = Math.round((frame / fps) * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, "0");
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, "0");
  return `${h}:${m}:${s}${sep}${String(ms % 1000).padStart(3, "0")}`;
};

const srt = cues
  .map(
    (c, i) =>
      `${i + 1}\n${stamp(c.from, ",")} --> ${stamp(c.to, ",")}\n${c.text}\n`,
  )
  .join("\n");
const vtt =
  "WEBVTT\n\n" +
  cues
    .map((c) => `${stamp(c.from, ".")} --> ${stamp(c.to, ".")}\n${c.text}\n`)
    .join("\n");

writeFileSync(
  join(root, "src/data/captions.json"),
  JSON.stringify(cues, null, 2) + "\n",
);
mkdirSync(join(root, "out"), { recursive: true });
writeFileSync(join(root, "out/metervanta-agency-product-video.srt"), srt);
writeFileSync(join(root, "out/metervanta-agency-product-video.vtt"), vtt);
console.log(
  `${cues.length} cues, longest ${Math.max(...cues.map((c) => c.text.length))} characters`,
);
