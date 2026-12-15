import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";
import { Easing, interpolate } from "remotion";

/**
 * A light palette: warm paper, near-black ink for text, and the accents
 * deepened so they hold contrast on a light ground.
 */
export const C = {
  bg: "#f6f4ee",
  surface: "#ffffff",
  line: "rgba(15,20,18,0.12)",
  text: "#121715",
  textSoft: "#505b56",
  textDim: "rgba(18,23,21,0.5)",
  onAccent: "#ffffff",
  green: "#16a34a",
  greenDeep: "#15803d",
  coral: "#e8552a",
  amber: "#d97706",
  brand: "#1677ff",
  cost: "#7b8580",
} as const;

const inter = loadInter("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});
const serif = loadSerif("italic", { weights: ["400"], subsets: ["latin"] });
loadSerif("normal", { weights: ["400"], subsets: ["latin"] });

export const F = {
  sans: inter.fontFamily,
  serif: serif.fontFamily,
} as const;

export const ease = Easing.bezier(0.22, 1, 0.36, 1);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);

/** 0→1 over [a, b] frames, eased and clamped. */
export function prog(frame: number, a: number, b: number, e = ease) {
  return interpolate(frame, [a, b], [0, 1], {
    easing: e,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

/** In over [a, a+inDur], out over [b-outDur, b]: a window's visibility. */
export function vis(
  frame: number,
  a: number,
  b: number,
  inDur = 18,
  outDur = 18,
) {
  return Math.min(prog(frame, a, a + inDur), 1 - prog(frame, b - outDur, b));
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const usd = (n: number, digits = 0) =>
  `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;

/** A deterministic pseudo-random number for index i. */
export function rand(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
