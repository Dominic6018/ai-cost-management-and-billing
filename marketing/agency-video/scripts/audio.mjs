// The film's score and sound effects, synthesised here from nothing, so
// every sound in the video is original and free of third-party licences.
//
//   node scripts/audio.mjs
//
// Writes public/audio/score.wav (48 kHz stereo), normalised to -15 LUFS with
// a -1.5 dBTP ceiling by Remotion's bundled ffmpeg (two-pass loudnorm).
//
// The score follows the story: an uneasy minor pad with a pulse that grows
// while Customer C's costs run away (0-55 s), a swell into a major chord for
// the reveal, a brighter progression with soft plucks under the solution, a
// resolve at the end. Effects sit on the cues in src/data/script.json.

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = JSON.parse(
  readFileSync(join(root, "src/data/script.json"), "utf8"),
);
const SR = 48000;
const DUR = script.durationInFrames / script.fps;
const N = Math.round(DUR * SR);
const L = new Float32Array(N);
const R = new Float32Array(N);
const send = new Float32Array(N); // into the reverb

let seed = 7;
const noise = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
};
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
const TAU = Math.PI * 2;

function add(i, l, r, rev = 0.3) {
  if (i < 0 || i >= N) return;
  L[i] += l;
  R[i] += r;
  send[i] += (l + r) * 0.5 * rev;
}

/** A soft pad voice: a few detuned partials through a slow envelope. */
function pad(t0, dur, note, gain, pan = 0, attack = 1.5, release = 2) {
  const f = midi(note);
  const s0 = Math.round(t0 * SR);
  const len = Math.round((dur + release) * SR);
  let lp = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const env =
      Math.min(1, t / attack) *
      (t > dur ? Math.max(0, 1 - (t - dur) / release) : 1);
    if (env <= 0) continue;
    let v = 0;
    for (const [h, a, d] of [
      [1, 1, 0],
      [1, 0.6, 0.12],
      [2, 0.28, -0.07],
      [3, 0.1, 0.05],
    ]) {
      v += a * Math.sin(TAU * f * h * t * (1 + d / 100) + h);
    }
    lp += (v - lp) * 0.15; // keep it soft
    const out = lp * env * gain;
    add(s0 + k, out * (1 - pan) * 0.5, out * (1 + pan) * 0.5, 0.45);
  }
}

/** A plucked note: a quick attack, a bell-like decay. */
function pluck(t0, note, gain, pan = 0) {
  const f = midi(note);
  const s0 = Math.round(t0 * SR);
  const len = Math.round(1.6 * SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 3.2);
    const v =
      Math.sin(TAU * f * t) +
      0.35 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 6) +
      0.12 * Math.sin(TAU * f * 3.01 * t) * Math.exp(-t * 9);
    const out = v * env * gain;
    add(s0 + k, out * (1 - pan) * 0.5, out * (1 + pan) * 0.5, 0.5);
  }
}

/** A low pulse, like a slow heartbeat. */
function pulse(t0, gain) {
  const s0 = Math.round(t0 * SR);
  const len = Math.round(0.5 * SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const f = 52 + 30 * Math.exp(-t * 20);
    const v = Math.sin(TAU * f * t) * Math.exp(-t * 9) * Math.min(1, t / 0.006);
    add(s0 + k, v * gain, v * gain, 0.1);
  }
}

// ---- Effects -------------------------------------------------------------

function tone(t0, f, dur, gain, decay, pan = 0, rev = 0.35) {
  const s0 = Math.round(t0 * SR);
  for (let k = 0; k < dur * SR; k++) {
    const t = k / SR;
    const v =
      Math.sin(TAU * f * t) *
      Math.exp(-t * decay) *
      Math.min(1, t / 0.003) *
      gain;
    add(s0 + k, v * (1 - pan) * 0.5, v * (1 + pan) * 0.5, rev);
  }
}

function noiseSweep(t0, dur, gain, fromHz, toHz, shape) {
  const s0 = Math.round(t0 * SR);
  let a = 0;
  let b = 0;
  for (let k = 0; k < dur * SR; k++) {
    const p = k / (dur * SR);
    const f = fromHz * (toHz / fromHz) ** p;
    const c = Math.min(0.99, (TAU * f) / SR);
    a += (noise() - a) * c; // low-pass
    b += (a - b) * c * 0.5;
    const v = (a - b) * shape(p) * gain;
    add(
      s0 + k,
      v * (0.8 + 0.2 * Math.sin(p * 9)),
      v * (0.8 - 0.2 * Math.sin(p * 9)),
      0.5,
    );
  }
}

const FX = {
  rise: (t) => noiseSweep(t, 3.5, 0.5, 200, 3000, (p) => p ** 2 * (1 - p ** 8)),
  tick: (t) => tone(t, 2300, 0.05, 0.16, 90, 0.2, 0.15),
  thud: (t) => {
    pulse(t, 0.7);
    noiseSweep(t, 0.25, 0.2, 400, 120, (p) => 1 - p);
  },
  whoosh: (t) =>
    noiseSweep(t, 1.1, 0.55, 300, 2600, (p) => Math.sin(Math.PI * p) ** 2),
  alert: (t) => {
    tone(t, 880, 0.35, 0.16, 8, -0.2);
    tone(t + 0.18, 659.25, 0.5, 0.16, 6, 0.2);
  },
  swell: (t) =>
    noiseSweep(
      t,
      3,
      0.45,
      150,
      5000,
      (p) => p ** 3 * (p < 0.97 ? 1 : (1 - p) / 0.03),
    ),
  impact: (t) => {
    pulse(t, 0.9);
    noiseSweep(t, 1.4, 0.5, 5000, 200, (p) => (1 - p) ** 3);
    for (const n of [48, 55, 60, 64])
      tone(t, midi(n + 12), 2.5, 0.06, 1.6, 0, 0.8);
  },
  ping: (t) => {
    tone(t, 1760, 0.9, 0.12, 5, 0.25, 0.6);
    tone(t, 2637, 0.6, 0.04, 8, 0.25, 0.6);
  },
  chime: (t) => {
    tone(t, 1318.5, 0.8, 0.1, 6, -0.3, 0.5);
    tone(t, 1975.5, 0.6, 0.05, 9, -0.3, 0.5);
  },
  reject: (t) => {
    for (const d of [0, 0.12]) {
      const s0 = Math.round((t + d) * SR);
      for (let k = 0; k < 0.1 * SR; k++) {
        const x = k / SR;
        const v =
          Math.tanh(3 * Math.sin(TAU * 170 * x)) * Math.exp(-x * 25) * 0.09;
        add(s0 + k, v, v, 0.2);
      }
    }
  },
  breaker: (t) => {
    tone(t, 3200, 0.04, 0.2, 120, 0, 0.1);
    pulse(t + 0.03, 0.6);
    noiseSweep(t, 0.3, 0.35, 3000, 300, (p) => (1 - p) ** 2);
  },
  resolve: (t) => {
    for (const [i, n] of [72, 76, 79, 84].entries())
      tone(t + i * 0.09, midi(n), 3, 0.07, 1.3, (i - 1.5) / 3, 0.8);
  },
};

// ---- Score ---------------------------------------------------------------

// 0-55 s: A minor, uneasy. 100 bpm pulse, louder as costs run away.
const tense = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [50, 53, 57], // Dm
  [52, 56, 59], // E
];
for (let bar = 0; bar < 14; bar++) {
  const t = 1 + bar * 4;
  const ch = tense[bar % 4];
  const g = 0.05 + 0.03 * Math.min(1, bar / 12);
  ch.forEach((n, i) => pad(t, 4.2, n, g, (i - 1) * 0.5));
  pad(t, 4.2, ch[0] - 12, g * 0.8, 0);
}
for (let t = 15; t < 54.5; t += 0.6) {
  const intensity = Math.min(1, (t - 15) / 38);
  pulse(t, 0.12 + 0.28 * intensity);
}
// High, thin unease over the runaway (35-55 s).
pad(35, 19, 81, 0.018, 0.6, 6, 1.5);

// 55-65 s: the reveal opens into C major.
[48, 55, 60, 64, 67, 72].forEach((n, i) =>
  pad(56, 8, n, 0.055, (i - 2.5) / 3, 3, 3),
);

// 65-168 s: the solution. C - G - Am - F, 4 s a chord, plucks in eighths.
const bright = [
  [48, 55, 60, 64, 67],
  [43, 55, 59, 62, 67],
  [45, 57, 60, 64, 69],
  [41, 53, 57, 60, 65],
];
const arps = [
  [72, 76, 79, 76, 84, 79, 76, 79],
  [71, 74, 79, 74, 83, 79, 74, 79],
  [72, 76, 81, 76, 84, 81, 76, 81],
  [69, 72, 77, 72, 81, 77, 72, 77],
];
for (let bar = 0; bar < 26; bar++) {
  const t = 65 + bar * 4;
  const ch = bright[bar % 4];
  ch.forEach((n, i) => pad(t, 4.1, n, 0.04, (i - 2) / 3, 1.2, 1.8));
  const pl = bar < 2 ? 0 : 0.05;
  if (pl > 0) {
    arps[bar % 4].forEach((n, i) =>
      pluck(t + i * 0.5, n, pl, i % 2 ? 0.35 : -0.35),
    );
  }
  if (bar >= 4) for (let b = 0; b < 4; b++) pulse(t + b, 0.12);
}

// 168-180 s: resolve on C and let it ring.
[36, 48, 55, 60, 64, 67, 72, 76].forEach((n, i) =>
  pad(169, 7, n, 0.045, (i - 3.5) / 4, 2.5, 4),
);

// ---- Effects on the script's cues ----------------------------------------

for (const cue of script.cues) {
  const fx = FX[cue.sfx];
  if (!fx) throw new Error(`Unknown sound "${cue.sfx}"`);
  fx(cue.at / script.fps);
}

// ---- A small Schroeder reverb on the send --------------------------------

function comb(input, delay, fb) {
  const out = new Float32Array(input.length);
  const buf = new Float32Array(delay);
  let i = 0;
  let lp = 0;
  for (let k = 0; k < input.length; k++) {
    const y = buf[i];
    lp = y * 0.7 + lp * 0.3;
    buf[i] = input[k] + lp * fb;
    out[k] = y;
    i = (i + 1) % delay;
  }
  return out;
}
function allpass(input, delay, g) {
  const out = new Float32Array(input.length);
  const buf = new Float32Array(delay);
  let i = 0;
  for (let k = 0; k < input.length; k++) {
    const b = buf[i];
    const y = -input[k] * g + b;
    buf[i] = input[k] + b * g;
    out[k] = y;
    i = (i + 1) % delay;
  }
  return out;
}
const wet = (delays) => {
  const sum = new Float32Array(N);
  for (const d of delays) {
    const c = comb(send, d, 0.82);
    for (let k = 0; k < N; k++) sum[k] += c[k] / delays.length;
  }
  return allpass(allpass(sum, 556, 0.5), 225, 0.5);
};
const wl = wet([1557, 1617, 1491, 1422]);
const wr = wet([1277, 1356, 1188, 1116]);
for (let k = 0; k < N; k++) {
  L[k] += wl[k] * 0.9;
  R[k] += wr[k] * 0.9;
}

// ---- Fade, limit gently, write -------------------------------------------

const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + N * 4, 4);
buf.write("WAVEfmt ", 8);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(N * 4, 40);
let peak = 0;
for (let k = 0; k < N; k++)
  peak = Math.max(peak, Math.abs(L[k]), Math.abs(R[k]));
const pre = 0.9 / peak;
for (let k = 0; k < N; k++) {
  const t = k / SR;
  const fade = Math.min(1, t / 0.5, (DUR - t) / 2.5);
  const l = Math.tanh(L[k] * pre * 1.2) * fade;
  const r = Math.tanh(R[k] * pre * 1.2) * fade;
  buf.writeInt16LE(
    Math.round(Math.max(-1, Math.min(1, l)) * 32767),
    44 + k * 4,
  );
  buf.writeInt16LE(
    Math.round(Math.max(-1, Math.min(1, r)) * 32767),
    46 + k * 4,
  );
}

mkdirSync(join(root, "public/audio"), { recursive: true });
const raw = join(root, "out/score-raw.wav");
mkdirSync(join(root, "out"), { recursive: true });
writeFileSync(raw, buf);

// Two-pass loudness normalisation with Remotion's bundled ffmpeg, which
// prints its analysis on stderr.
const ffmpeg = (args) => {
  const r = spawnSync(
    "npx",
    ["remotion", "ffmpeg", "-hide_banner", "-nostats", ...args],
    {
      cwd: root,
      encoding: "utf8",
      shell: process.platform === "win32",
    },
  );
  if (r.status !== 0) throw new Error(r.stderr || "ffmpeg failed");
  return r.stderr + r.stdout;
};
const TARGET = "I=-15:TP=-1.5:LRA=11";
const report = ffmpeg([
  "-i",
  "out/score-raw.wav",
  "-af",
  `loudnorm=${TARGET}:print_format=json`,
  "-f",
  "null",
  "-",
]);
const m = JSON.parse(
  report.slice(report.lastIndexOf("{"), report.lastIndexOf("}") + 1),
);
const out = join(root, "public/audio/score.wav");
ffmpeg([
  "-y",
  "-i",
  "out/score-raw.wav",
  "-af",
  `loudnorm=${TARGET}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
  "-ar",
  "48000",
  "-c:a",
  "pcm_s16le",
  "public/audio/score.wav",
]);
rmSync(raw);
console.log(
  `Measured ${m.input_i} LUFS, ${m.input_tp} dBTP before normalising; wrote ${out}`,
);
