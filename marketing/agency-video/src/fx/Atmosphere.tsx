import { useEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, prog } from "../theme";

/**
 * The world every scene sits in, continuous for the whole film: paper, two
 * slow fields of light, the landing page's field of points (one per
 * request, raised by cost), grain and a vignette. The field's mood follows
 * the story: calm, then agitated and coral while spend runs away, then held
 * green once MeterVanta arrives.
 */

const COLS = 132;
const ROWS = 54;
const CAP = 0.5;

function mood(f: number) {
  // How wild spending is, 0..1, and how firmly it's held at the line.
  const agitation =
    0.25 +
    0.3 * prog(f, 420, 900) +
    0.55 * prog(f, 1100, 1500) -
    1.0 * prog(f, 1660, 1860);
  const hold = prog(f, 1700, 1900);
  const brightness =
    0.55 + 0.35 * prog(f, 1100, 1400) - 0.25 * prog(f, 1900, 2100);
  return {
    agitation: Math.max(0.15, agitation),
    hold,
    brightness: Math.max(0.3, brightness),
  };
}

function PointField({ opacity }: { opacity: number }) {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    const t = frame / 30;
    const { agitation, hold, brightness } = mood(frame);
    const yaw = Math.sin(t * 0.05) * 0.08;
    for (let r = 0; r < ROWS; r++) {
      const z = r / (ROWS - 1);
      for (let c = 0; c < COLS; c++) {
        const x = (c / (COLS - 1)) * 2 - 1;
        let h =
          0.22 +
          0.12 * Math.sin(x * 2.3 + t * 0.45) * Math.cos(z * 3.1 - t * 0.3) +
          0.05 * Math.sin(x * 6.1 - z * 4.7 + t * 0.9);
        for (let i = 0; i < 3; i++) {
          const cx = Math.sin(t * 0.11 + i * 2.1) * 0.75;
          const cz = 0.5 + 0.32 * Math.cos(t * 0.09 + i * 1.7);
          const d = (x - cx) ** 2 + (z - cz) ** 2;
          h += (0.3 + 0.55 * agitation) * Math.exp(-d * 14);
        }
        h *= 0.6 + agitation * 0.8;
        const over = Math.min(1, Math.max(0, (h - CAP) / 0.1));
        const y = h > CAP ? h + (CAP - h) * hold : h;
        // World, a small turn, tip, then the camera.
        let wx = x * 2.4;
        let wy = y;
        let wz = 1.5 - z * 3.2;
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        [wx, wz] = [wx * cy + wz * sy, -wx * sy + wz * cy];
        const cp = Math.cos(0.28);
        const sp = Math.sin(0.28);
        [wy, wz] = [wy * cp - wz * sp, wy * sp + wz * cp];
        wy -= 0.82;
        wz -= 3.0;
        const depth = -wz;
        const sx = W / 2 + ((wx * 2.6) / depth) * (H / 2);
        const syy = H / 2 - ((wy * 2.6) / depth) * (H / 2);
        if (sx < -10 || sx > W + 10 || syy < -10 || syy > H + 10) continue;
        const size = Math.max(1.2, 7.5 / depth);
        const fade =
          (1 - Math.max(0, (z - 0.55) / 0.45) * 0.85) *
          (1 - Math.max(0, (Math.abs(x) - 0.72) / 0.28));
        const lowMix = Math.min(1, h / CAP);
        // Ink on paper: grey-green low points deepen to green as they rise.
        let rr = 0.55 + (0.1 - 0.55) * lowMix;
        let gg = 0.62 + (0.6 - 0.62) * lowMix;
        let bb = 0.58 + (0.32 - 0.58) * lowMix;
        const coral = over * (1 - hold);
        const held = over * hold;
        rr = rr * (1 - coral) + 0.91 * coral;
        gg = gg * (1 - coral) + 0.33 * coral;
        bb = bb * (1 - coral) + 0.16 * coral;
        rr = rr * (1 - held) + 0.09 * held;
        gg = gg * (1 - held) + 0.64 * held;
        bb = bb * (1 - held) + 0.29 * held;
        const a = fade * brightness * 0.75 * (0.5 + 0.5 * Math.max(over, 0.6));
        ctx.fillStyle = `rgba(${(rr * 255) | 0},${(gg * 255) | 0},${(bb * 255) | 0},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, syy, size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [frame]);
  return (
    <canvas
      ref={ref}
      width={1920}
      height={1080}
      style={{ position: "absolute", inset: 0, opacity }}
    />
  );
}

export function Atmosphere({
  fieldOpacity,
}: {
  /** The point field's presence at this frame, 0..1. */
  fieldOpacity: number;
}) {
  const frame = useCurrentFrame();
  const t = frame / 30;
  const { agitation } = mood(frame);
  const warm = Math.max(0, agitation - 0.6) * 1.6;
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: "hidden" }}>
      {/* Two slow fields of light; coral creeps in while spend runs away. */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(60% 55% at ${30 + Math.sin(t * 0.07) * 12}% ${28 + Math.cos(t * 0.05) * 8}%, rgba(22,163,74,${0.12 - warm * 0.06}), transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(50% 50% at ${72 + Math.cos(t * 0.06) * 10}% ${70 + Math.sin(t * 0.04) * 8}%, rgba(${Math.round(20 + warm * 235)},${Math.round(184 - warm * 64)},${Math.round(166 - warm * 95)},${0.08 + warm * 0.08}), transparent 70%)`,
        }}
      />
      <PointField opacity={fieldOpacity} />
      {/* Fine grain, shifted every frame, and a vignette. */}
      <AbsoluteFill
        style={{
          opacity: 0.05,
          mixBlendMode: "overlay",
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
          backgroundPosition: `${(frame * 37) % 220}px ${(frame * 53) % 220}px`,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(120% 90% at 50% 45%, transparent 60%, rgba(70,80,72,0.14) 100%)",
        }}
      />
    </AbsoluteFill>
  );
}
