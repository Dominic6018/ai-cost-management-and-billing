import { useCurrentFrame } from "remotion";
import cues from "./data/captions.json";
import { C, F, prog } from "./theme";

/** Burned-in captions: the same cues as the .srt (scripts/captions.mjs). */
export function Captions() {
  const frame = useCurrentFrame();
  const cue = cues.find((c) => frame >= c.from && frame < c.to);
  if (!cue) return null;
  const p = Math.min(
    prog(frame, cue.from, cue.from + 6),
    1 - prog(frame, cue.to - 5, cue.to),
  );
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 26,
        display: "flex",
        justifyContent: "center",
        opacity: p,
      }}
    >
      <div
        style={{
          maxWidth: 1600,
          padding: "12px 26px",
          borderRadius: 12,
          background: "rgba(8,10,9,0.78)",
          fontFamily: F.sans,
          fontSize: 38,
          fontWeight: 500,
          lineHeight: 1.3,
          color: "#f6f4ee",
          textAlign: "center",
        }}
      >
        {cue.text}
      </div>
    </div>
  );
}
