// The film's score and sound effects, synthesised here from nothing, so
// every sound in the video is original and free of third-party licences.
//
//   node scripts/audio.mjs
//
// Writes public/audio/score.wav (48 kHz stereo), normalised to -15 LUFS with
// a -1.5 dBTP ceiling by Remotion's bundled ffmpeg (two-pass loudnorm).
//
// The score is an upbeat 120 bpm groove that follows the story: a driving
// A-minor build while Customer C's costs run away (0-52 s), a break and a
// riser into the reveal, which lands as the drop into a bright C-major
// four-on-the-floor groove under the solution, and a resolve at the end.
// Effects sit on the cues in src/data/script.json.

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
const ML = new Float32Array(N); // music bus, ducked by the kick
const MR = new Float32Array(N);
const duck = new Float32Array(N).fill(1);
let toMusic = false;

let seed = 7;
const noise = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
};
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
const TAU = Math.PI * 2;

function add(i, l, r, rev = 0.3) {
  if (i < 0 || i >= N) return;
  if (toMusic) {
    ML[i] += l;
    MR[i] += r;
  } else {
    L[i] += l;
    R[i] += r;
  }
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
function pluck(t0, note, gain, pan = 0, decay = 3.2) {
  const f = midi(note);
  const s0 = Math.round(t0 * SR);
  const len = Math.round(1.6 * SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * decay);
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

// 120 bpm: a beat is 0.5 s, a bar 2 s. The grid is set so the reveal's
// impact (frame 1790, 59.67 s) lands on a downbeat: the drop.
const BEAT = 0.5;
const BAR = 2;
const DROP = 1790 / script.fps;
const GRID = DROP - BAR * Math.floor(DROP / BAR);
const barAt = (n) => GRID + n * BAR;
const DROP_BAR = Math.round((DROP - GRID) / BAR);

/** A kick: a sine falling from 130 to 45 Hz, with a click. Ducks music. */
function kick(t0, gain, depth = 0.55) {
  const s0 = Math.round(t0 * SR);
  const len = Math.round(0.45 * SR);
  let ph = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const f = 45 + 85 * Math.exp(-t * 28);
    ph += (TAU * f) / SR;
    const v =
      (Math.sin(ph) * Math.exp(-t * 7) + 0.25 * noise() * Math.exp(-t * 400)) *
      Math.min(1, t / 0.002) *
      gain;
    add(s0 + k, v, v, 0.02);
    const i = s0 + k;
    if (i < N) duck[i] = Math.min(duck[i], 1 - depth * Math.exp(-t * 9));
  }
}

/** A clap: three quick bursts of band-limited noise, then a tail. */
function clap(t0, gain) {
  const s0 = Math.round(t0 * SR);
  const len = Math.round(0.3 * SR);
  let lp1 = 0;
  let lp2 = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const n = noise();
    lp1 += (n - lp1) * 0.45;
    lp2 += (lp1 - lp2) * 0.08;
    const band = lp1 - lp2;
    const bursts =
      t < 0.03 ? Math.exp(-((t % 0.01) * 300)) : Math.exp(-(t - 0.03) * 16);
    const v = band * bursts * gain;
    add(s0 + k, v * 0.9, v * 1.1, 0.35);
  }
}

/** A hi-hat: high-passed noise, short when closed, longer when open. */
function hat(t0, gain, open = false, pan = 0.25) {
  const s0 = Math.round(t0 * SR);
  const decay = open ? 11 : 55;
  const len = Math.round((open ? 0.35 : 0.08) * SR);
  let lp = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    const n = noise();
    lp += (n - lp) * 0.35;
    const v = (n - lp) * Math.exp(-t * decay) * gain;
    add(s0 + k, v * (1 - pan) * 0.5, v * (1 + pan) * 0.5, 0.08);
  }
}

/** A bass note: a soft saw through a low-pass, plucky envelope. */
function bass(t0, note, dur, gain) {
  const f = midi(note);
  const s0 = Math.round(t0 * SR);
  const len = Math.round((dur + 0.05) * SR);
  let lp = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SR;
    let v = 0;
    for (let h = 1; h <= 6; h++) v += Math.sin(TAU * f * h * t) / h;
    const cut = 0.04 + 0.12 * Math.exp(-t * 14);
    lp += (v - lp) * cut;
    const env =
      Math.min(1, t / 0.004) *
      (t > dur ? Math.max(0, 1 - (t - dur) / 0.05) : 1);
    const out = lp * env * gain;
    add(s0 + k, out * 0.5, out * 0.5, 0.03);
  }
}

/** A chord stab: the pad voice with a fast attack and short release. */
function stab(t0, notes, gain, dur = 0.32) {
  notes.forEach((n, i) =>
    pad(t0, dur, n, gain, (i - (notes.length - 1) / 2) / 3, 0.008, 0.22),
  );
}

// Chords. The build is A minor, the solution C major.
const minor = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [50, 53, 57], // Dm
  [52, 56, 59], // E
];
const minorArp = [
  [69, 72, 76, 72],
  [65, 69, 72, 69],
  [62, 65, 69, 65],
  [64, 68, 71, 68],
];
const major = [
  [60, 64, 67, 72], // C
  [59, 62, 67, 71], // G
  [60, 64, 69, 72], // Am
  [60, 65, 69, 72], // F
];
const majorBass = [36, 43, 33, 41];
const majorArp = [
  [72, 76, 79, 84, 79, 76, 79, 84],
  [71, 74, 79, 83, 79, 74, 79, 83],
  [72, 76, 81, 84, 81, 76, 81, 84],
  [72, 77, 81, 84, 81, 77, 81, 84],
];

toMusic = true;
const lastGrooveBar = Math.floor((173.6 - GRID) / BAR) - 1;
for (let n = 0; barAt(n) < 174; n++) {
  const t = barAt(n);
  if (t < 0.8) continue;
  if (n < DROP_BAR) {
    // ---- The build: A minor, two bars a chord, energy rising ----
    const i = Math.floor(n / 2) % 4;
    const build = Math.min(1, t / 50);
    const inBreak = n >= DROP_BAR - 4; // eight seconds before the drop
    if (n % 2 === 0) {
      minor[i].forEach((m, j) => pad(t, 3.9, m, 0.035, (j - 1) * 0.5, 0.4, 1));
      pad(t, 3.9, minor[i][0] - 12, 0.028, 0, 0.4, 1);
    }
    if (inBreak) continue;
    toMusic = false;
    for (let b = 0; b < 4; b++) {
      const tb = t + b * BEAT;
      if (t > 12 || b === 0) kick(tb, 0.5 + 0.25 * build, 0.35 + 0.2 * build);
      if (t > 22 && (b === 1 || b === 3)) clap(tb, 0.22 + 0.12 * build);
      hat(tb + BEAT / 2, 0.06 + 0.06 * build, t > 30, -0.2);
      if (t > 34) {
        hat(tb + BEAT / 4, 0.035 + 0.03 * build);
        hat(tb + (3 * BEAT) / 4, 0.035 + 0.03 * build);
      }
    }
    toMusic = true;
    const root = minor[i][0] - 24;
    for (let e = 0; e < 8; e++) {
      if (t > 8) bass(t + e * 0.25, root + (e === 7 ? 12 : 0), 0.2, 0.09);
    }
    if (t > 26) {
      for (let s = 0; s < 8; s++)
        pluck(
          t + s * 0.25,
          minorArp[i][s % 4],
          0.03 + 0.025 * build,
          s % 2 ? 0.4 : -0.4,
          9,
        );
    }
  } else if (n <= lastGrooveBar) {
    // ---- The solution: C - G - Am - F, a chord a bar ----
    const k = n - DROP_BAR;
    const i = k % 4;
    const full = k >= 4; // let the drop breathe for eight seconds
    // A two-bar breakdown at the ledger scene, for shape.
    const breakdown = t >= 119.5 && t < 123.5;
    pad(t, 1.95, major[i][0] - 12, 0.03, 0, 0.05, 0.6);
    major[i].forEach((m, j) => pad(t, 1.9, m, 0.022, (j - 1.5) / 3, 0.05, 0.5));
    for (let b = 0; b < 4; b++) {
      const tb = t + b * BEAT;
      stab(tb + BEAT / 2, major[i], breakdown ? 0.012 : 0.02);
    }
    if (!breakdown) {
      toMusic = false;
      for (let b = 0; b < 4; b++) {
        const tb = t + b * BEAT;
        kick(tb, 0.85, 0.6);
        if (b === 1 || b === 3) clap(tb, 0.34);
        hat(tb + BEAT / 2, 0.11, true, -0.25);
        for (const q of [0, 0.25, 0.75])
          hat(tb + q * BEAT, q === 0 ? 0.05 : 0.08);
      }
      toMusic = true;
      for (let e = 0; e < 8; e++) {
        const note = majorBass[i] + (e % 2 ? 12 : 0);
        bass(t + e * 0.25 + 0.0, note, 0.18, e % 2 ? 0.08 : 0.11);
      }
    }
    if (full) {
      for (let s = 0; s < 16; s++)
        pluck(
          t + s * 0.125,
          majorArp[i][s % 8],
          breakdown ? 0.05 : 0.04,
          s % 2 ? 0.45 : -0.45,
          10,
        );
    }
  }
}

// The end: a last hit on the downbeat, then C major rings out.
toMusic = false;
const endT = barAt(lastGrooveBar + 1);
kick(endT, 0.85, 0);
hat(endT, 0.1, true);
toMusic = true;
[36, 48, 55, 60, 64, 67, 72, 76].forEach((n, i) =>
  pad(endT, 4.5, n, 0.045, (i - 3.5) / 4, 0.05, 2.5),
);
toMusic = false;

// ---- Effects on the script's cues ----------------------------------------

for (const cue of script.cues) {
  const fx = FX[cue.sfx];
  if (!fx) throw new Error(`Unknown sound "${cue.sfx}"`);
  fx(cue.at / script.fps);
}

// Mix the music bus in under the kick's duck.
for (let k = 0; k < N; k++) {
  L[k] += ML[k] * duck[k];
  R[k] += MR[k] * duck[k];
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
