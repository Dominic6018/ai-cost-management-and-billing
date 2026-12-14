import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, F, easeInOut, prog, vis } from "../theme";
import { Mark, Sweep } from "../ui/kit";

/*
 * Scene 4: everything that ran away pours into one point, and MeterVanta
 * resolves out of it: the tile spins in out of focus, a ring of light
 * breaks, the gauge draws and the name slides out from behind it.
 */

const A = 1650;
const B = 1950;

export function Reveal() {
  const frame = useCurrentFrame();
  if (frame < A || frame > B + 10) return null;
  const spin = prog(frame, 1700, 1790);
  const draw = prog(frame, 1790, 1835);
  const word = prog(frame, 1800, 1850);
  const line = prog(frame, 1840, 1875);
  const out = prog(frame, 1915, B, easeInOut);
  const ring = prog(frame, 1788, 1850);

  return (
    <AbsoluteFill
      style={{
        opacity: 1 - out,
        transform: `scale(${1 - out * 0.08})`,
        filter: out > 0 ? `blur(${out * 12}px)` : undefined,
      }}
    >
      {/* A bloom where the particles land. */}
      <div
        style={{
          position: "absolute",
          left: 960 - 500,
          top: 540 - 500,
          width: 1000,
          height: 1000,
          borderRadius: "50%",
          background:
            "radial-gradient(closest-side, rgba(22,119,255,0.35), rgba(74,222,128,0.12) 50%, transparent)",
          opacity: vis(frame, 1690, B, 40, 40),
        }}
      />
      {ring > 0 && ring < 1 && (
        <div
          style={{
            position: "absolute",
            left: 960,
            top: 470,
            width: 40 + ring * 900,
            height: 40 + ring * 900,
            transform: "translate(-50%, -50%)",
            borderRadius: "50%",
            border: `${3 * (1 - ring) + 1}px solid rgba(255,255,255,${0.6 * (1 - ring)})`,
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          left: 960,
          top: 470,
          display: "flex",
          alignItems: "center",
          gap: 40 * word,
          transform: `translate(-50%, -50%)`,
        }}
      >
        <div
          style={{
            transform: `perspective(900px) rotateY(${(1 - spin) * 540}deg) scale(${0.4 + 0.6 * spin})`,
            filter: spin < 1 ? `blur(${(1 - spin) * 14}px)` : undefined,
            opacity: prog(frame, 1700, 1730),
            borderRadius: 34,
            boxShadow: `0 0 ${80 * spin}px rgba(22,119,255,0.6)`,
            position: "relative",
          }}
        >
          <Mark size={150} draw={draw} />
          <Sweep at={1830} dur={36} />
        </div>
        <div style={{ overflow: "hidden", width: word * 680 }}>
          <div
            style={{
              fontFamily: F.sans,
              fontSize: 128,
              fontWeight: 600,
              letterSpacing: "-0.045em",
              color: C.paper,
              whiteSpace: "nowrap",
              transform: `translateX(${(1 - word) * -120}px)`,
            }}
          >
            MeterVanta
          </div>
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 640,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 40,
          color: C.paperSoft,
          letterSpacing: "-0.01em",
          opacity: line,
          transform: `translateY(${(1 - line) * 20}px)`,
        }}
      >
        AI Cost Control &{" "}
        <span
          style={{
            fontFamily: F.serif,
            fontStyle: "italic",
            color: C.green,
            fontSize: "1.12em",
          }}
        >
          Profitability
        </span>{" "}
        Infrastructure
      </div>
    </AbsoluteFill>
  );
}
