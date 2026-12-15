import { createContext, useContext } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Img, staticFile, useCurrentFrame } from "remotion";
import { C, F, ease, lerp, prog } from "../theme";

/**
 * A headline whose words rise out of a soft blur, one after another.
 * Words wrapped in *asterisks* are set in the serif italic, in `accent`.
 */
export function Headline({
  text,
  at,
  out,
  size = 76,
  accent = C.green,
  align = "center",
  style,
  stagger = 3,
}: {
  text: string;
  at: number;
  out?: number;
  size?: number;
  accent?: string;
  align?: "center" | "left";
  style?: CSSProperties;
  stagger?: number;
}) {
  const frame = useCurrentFrame();
  const words = text.split(" ");
  const leave = out === undefined ? 0 : prog(frame, out, out + 16);
  let serifOn = false;
  return (
    <div
      style={{
        fontFamily: F.sans,
        fontSize: size,
        fontWeight: 600,
        letterSpacing: "-0.035em",
        lineHeight: 1.04,
        color: C.text,
        textAlign: align,
        textWrap: "balance",
        opacity: 1 - leave,
        transform: `translateY(${-leave * 24}px)`,
        filter: leave > 0 ? `blur(${leave * 10}px)` : undefined,
        ...style,
      }}
    >
      {words.map((raw, i) => {
        const starts = raw.startsWith("*");
        const ends =
          raw.endsWith("*") || raw.endsWith("*.") || raw.endsWith("*?");
        if (starts) serifOn = true;
        const isSerif = serifOn;
        if (ends) serifOn = false;
        const word = raw.replace(/\*/g, "");
        const p = prog(frame, at + i * stagger, at + i * stagger + 22);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              marginRight: "0.24em",
              opacity: p,
              transform: `translateY(${(1 - p) * 0.4}em)`,
              filter: p < 1 ? `blur(${(1 - p) * 12}px)` : undefined,
              ...(isSerif && {
                fontFamily: F.serif,
                fontStyle: "italic",
                fontWeight: 400,
                letterSpacing: "-0.01em",
                color: accent,
                fontSize: "1.08em",
              }),
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
}

/** Small uppercase label, the landing page's eyebrow. */
export function Label({
  children,
  color = C.textSoft,
  style,
}: {
  children: ReactNode;
  color?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        fontFamily: F.sans,
        fontSize: 22,
        fontWeight: 500,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        color,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** A counter that eases from `from` to `to` over [a, b]. */
export function Count({
  from = 0,
  to,
  a,
  b,
  format,
}: {
  from?: number;
  to: number;
  a: number;
  b: number;
  format: (n: number) => string;
}) {
  const frame = useCurrentFrame();
  return <>{format(lerp(from, to, prog(frame, a, b)))}</>;
}

/** A diagonal band of light that crosses its parent once, from `at`. */
export function Sweep({ at, dur = 40 }: { at: number; dur?: number }) {
  const frame = useCurrentFrame();
  const p = prog(frame, at, at + dur, ease);
  if (p <= 0 || p >= 1) return null;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        borderRadius: "inherit",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: "-50%",
          bottom: "-50%",
          width: "28%",
          left: `${-40 + p * 150}%`,
          transform: "rotate(18deg)",
          background:
            "linear-gradient(90deg, transparent, rgba(255,255,255,0.6), transparent)",
        }}
      />
    </div>
  );
}

/** A card: white, a hairline and a soft shadow. */
export function Panel({
  children,
  style,
  glow,
}: {
  children: ReactNode;
  style?: CSSProperties;
  glow?: string;
}) {
  return (
    <div
      style={{
        position: "relative",
        borderRadius: 28,
        background:
          "linear-gradient(180deg, rgba(255,255,255,0.97), rgba(250,249,245,0.97))",
        boxShadow: `0 0 0 1.5px ${C.line}, 0 30px 70px -30px rgba(20,35,28,0.28)${glow ? `, 0 0 80px -10px ${glow}` : ""}`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** MeterVanta's mark: the blue tile with its gauge. */
export function Mark({
  size = 96,
  draw = 1,
}: {
  size?: number;
  draw?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28">
      <rect width="28" height="28" rx="7" fill={C.brand} />
      <path
        d="M7.5 18.5a6.5 6.5 0 0 1 13 0"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - draw}
      />
      <path
        d="M14 18.5l3.5-4"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        opacity={draw}
        transform={`rotate(${(1 - draw) * -80} 14 18.5)`}
      />
    </svg>
  );
}

/**
 * A real product screen, captured from the app (public/screens), in a
 * window floating in perspective. `focus` zooms the camera onto a region
 * of the 2880x1800 capture: [x, y, w, h] in its pixels.
 */
export function Screen({
  name,
  width = 1500,
  focus,
  zoom = 0,
  rotateY = 0,
  rotateX = 0,
  style,
  children,
  imageHeight = 1800,
  marks = [],
}: {
  name: string;
  imageHeight?: number;
  marks?: ScreenMark[];
  width?: number;
  focus?: [number, number, number, number];
  /** 0 shows the whole screen; 1 fills the window with `focus`. */
  zoom?: number;
  rotateY?: number;
  rotateX?: number;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const frame = useCurrentFrame();
  const W = 2880;
  const H = imageHeight;
  const height = (width * 10) / 16;
  const base = width / W;
  let scale = base;
  let tx = 0;
  let ty = 0;
  if (focus) {
    const [fx, fy, fw, fh] = focus;
    const fit = Math.min(width / fw, height / fh) * 0.92;
    scale = lerp(base, fit, zoom);
    const cx = lerp(W / 2, fx + fw / 2, zoom);
    const cy = lerp(H / 2, fy + fh / 2, zoom);
    tx = width / 2 - cx * scale;
    ty = height / 2 - cy * scale;
  }
  return (
    <div style={{ perspective: 2400, ...style }}>
      <div
        style={{
          width,
          height,
          borderRadius: 22,
          overflow: "hidden",
          position: "relative",
          background: "#0b1210",
          transform: `rotateY(${rotateY}deg) rotateX(${rotateX}deg)`,
          boxShadow: `0 0 0 1.5px rgba(15,20,18,0.14), 0 50px 110px -40px rgba(20,35,28,0.45), 0 0 120px -30px rgba(22,163,74,0.25)`,
        }}
      >
        <Img
          src={staticFile(`screens/${name}.png`)}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: W,
            height: H,
            maxWidth: "none",
            maxHeight: "none",
            transformOrigin: "0 0",
            transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
          }}
        />
        {marks.map((m, i) => {
          const p = prog(frame, m.at, m.at + 16);
          if (p <= 0) return null;
          const [x, y, w, h] = m.rect;
          const color = m.color ?? C.coral;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: tx + x * scale,
                top: ty + y * scale,
                width: w * scale,
                height: h * scale,
                borderRadius: 14,
                border: `3px solid ${color}`,
                boxShadow: `0 0 40px ${color}66, inset 0 0 30px ${color}22`,
                opacity: p,
                transform: `scale(${1.06 - 0.06 * p})`,
              }}
            >
              {m.label && (
                <div
                  style={{
                    position: "absolute",
                    [m.labelBelow ? "top" : "bottom"]: "calc(100% + 14px)",
                    right: 0,
                    padding: "10px 18px",
                    borderRadius: 999,
                    background: color,
                    color: C.onAccent,
                    fontFamily: F.sans,
                    fontSize: 26,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  {m.label}
                </div>
              )}
            </div>
          );
        })}
        {children}
      </div>
    </div>
  );
}

/** A highlight drawn over a screen, in the capture's pixels. */
export interface ScreenMark {
  rect: [number, number, number, number];
  at: number;
  color?: string;
  label?: string;
  labelBelow?: boolean;
}

/** "Product screen" / "Illustration" tag, so overlays aren't mistaken. */
/** True in the captioned cut: the caption bar takes the bottom edge. */
export const CaptionsOn = createContext(false);

export function SourceTag({ kind }: { kind: "product" | "illustration" }) {
  const captions = useContext(CaptionsOn);
  return (
    <div
      style={{
        position: "absolute",
        right: 56,
        ...(captions ? { top: 36 } : { bottom: 40 }),
        zIndex: 20,
        padding: "8px 16px",
        borderRadius: 999,
        background: "rgba(246,244,238,0.9)",
        boxShadow: "0 0 0 1px rgba(15,20,18,0.08)",
        fontFamily: F.sans,
        fontSize: 18,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        color: "rgba(15,20,18,0.62)",
        display: "flex",
        alignItems: "center",
        gap: 10,
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          background: kind === "product" ? C.green : C.textSoft,
        }}
      />
      {kind === "product"
        ? "MeterVanta product screen · demo data"
        : "Illustrative demo data"}
    </div>
  );
}
