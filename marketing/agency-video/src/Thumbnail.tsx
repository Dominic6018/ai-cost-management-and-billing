import { AbsoluteFill } from "remotion";
import { Atmosphere } from "./fx/Atmosphere";
import { C, F } from "./theme";
import { Mark, Panel } from "./ui/kit";

/** The video's thumbnail: the busiest customer, and the loss it carries. */
export function Thumbnail() {
  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <Atmosphere fieldOpacity={0.85} />
      <div
        style={{
          position: "absolute",
          left: 120,
          top: 120,
          display: "flex",
          alignItems: "center",
          gap: 18,
        }}
      >
        <Mark size={58} />
        <div
          style={{
            fontFamily: F.sans,
            fontSize: 40,
            fontWeight: 700,
            color: C.paper,
            letterSpacing: "-0.02em",
          }}
        >
          MeterVanta
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 120,
          top: 280,
          width: 1000,
          fontFamily: F.sans,
          fontSize: 112,
          fontWeight: 700,
          letterSpacing: "-0.045em",
          lineHeight: 1,
          color: C.paper,
        }}
      >
        Your busiest customer could be{" "}
        <span
          style={{
            fontFamily: F.serif,
            fontStyle: "italic",
            fontWeight: 400,
            color: C.coral,
            letterSpacing: "-0.01em",
          }}
        >
          your biggest loss.
        </span>
      </div>
      <Panel
        glow="rgba(255,120,71,0.35)"
        style={{
          position: "absolute",
          right: 140,
          top: 320,
          width: 520,
          padding: "40px 44px",
        }}
      >
        <div
          style={{
            fontFamily: F.sans,
            fontSize: 34,
            fontWeight: 600,
            color: C.paper,
          }}
        >
          Customer C
        </div>
        <div
          style={{
            fontFamily: F.sans,
            fontSize: 24,
            color: C.paperSoft,
            marginTop: 4,
          }}
        >
          Most active · pays $1,000 a month
        </div>
        <div
          style={{
            fontFamily: F.sans,
            fontSize: 132,
            fontWeight: 700,
            letterSpacing: "-0.05em",
            color: C.coral,
            marginTop: 24,
          }}
        >
          −$350
        </div>
        <div style={{ fontFamily: F.sans, fontSize: 22, color: C.paperSoft }}>
          revenue minus AI API cost
        </div>
      </Panel>
    </AbsoluteFill>
  );
}
