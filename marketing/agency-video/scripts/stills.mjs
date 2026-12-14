// Renders single frames for review, from one bundle.
//
//   node scripts/stills.mjs 380 760 950 ...   (frames; writes out/stills/)
//   node scripts/stills.mjs --captioned 380    (the captioned composition)

import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const id = args.includes("--captioned")
  ? "AgencyVideoCaptioned"
  : "AgencyVideo";
const frames = args.filter((a) => /^\d+$/.test(a)).map(Number);
const serveUrl = await bundle({
  entryPoint: join(root, "src/index.ts"),
  publicDir: join(root, "public"),
});
const composition = await selectComposition({ serveUrl, id });
mkdirSync(join(root, "out/stills"), { recursive: true });
for (const frame of frames) {
  const output = join(
    root,
    "out/stills",
    `${String(frame).padStart(4, "0")}.png`,
  );
  await renderStill({ serveUrl, composition, frame, output, scale: 0.5 });
  console.log(output);
}
