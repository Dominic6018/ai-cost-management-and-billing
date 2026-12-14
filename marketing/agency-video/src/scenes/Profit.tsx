import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, F, easeInOut, lerp, prog, vis } from "../theme";
import { Headline, Screen, SourceTag } from "../ui/kit";

/*
 * Scene 5: the real revenue report for the demo agency, the camera moving
 * onto Customer C's row, then the cost by feature: the agent behind it.
 * Rectangles are in the captures' own pixels (2880 wide).
 */

const A = 1950;
const B = 2760;
const WIDTH = 1280;

export function Profit() {
  const frame = useCurrentFrame();
  if (frame < A || frame > B + 10) return null;
  const enter = prog(frame, A, A + 70);
  const zoom = prog(frame, 2150, 2240, easeInOut);
  const swap = prog(frame, 2420, 2490, easeInOut);
  const zoom2 = prog(frame, 2500, 2580, easeInOut);
  const out = prog(frame, B - 30, B, easeInOut);

  return (
    <AbsoluteFill style={{ opacity: 1 - out }}>
      <div style={{ position: "absolute", left: 120, right: 120, top: 56 }}>
        <Headline
          at={A + 20}
          size={64}
          text="Know which customers are *profitable.*"
        />
        <div
          style={{
            textAlign: "center",
            marginTop: 14,
            fontFamily: F.sans,
            fontSize: 30,
            color: C.paperSoft,
            opacity: prog(frame, 2520, 2560),
          }}
        >
          Every customer. Every agent. Every attributable dollar.
        </div>
      </div>

      {/* The revenue report: revenue against AI cost, per customer. */}
      <Screen
        name="revenue"
        width={WIDTH}
        focus={[600, 640, 2200, 470]}
        zoom={zoom}
        rotateY={lerp(-24, -3, enter) + swap * 30}
        rotateX={lerp(12, 2, enter)}
        marks={[
          {
            rect: [612, 732, 2170, 96],
            at: 2235,
            label: "Customer C · −$350 in November",
          },
        ]}
        style={{
          position: "absolute",
          left: (1920 - WIDTH) / 2,
          top: 232,
          opacity: enter * (1 - swap),
          transform: `translateZ(0) translateX(${swap * -300}px) scale(${lerp(0.9, 1, enter)})`,
        }}
      />

      {/* Cost by feature: which agent the money went to. */}
      <Screen
        name="feature"
        width={WIDTH}
        focus={[600, 380, 2200, 320]}
        zoom={zoom2}
        rotateY={lerp(-30, -3, swap)}
        rotateX={2}
        marks={[
          {
            rect: [612, 468, 2170, 78],
            at: 2590,
            label: "Customer C's agent",
            labelBelow: true,
          },
        ]}
        style={{
          position: "absolute",
          left: (1920 - WIDTH) / 2,
          top: 262,
          opacity: swap,
          transform: `translateX(${(1 - swap) * 300}px)`,
        }}
      />
      {frame < B - 30 && <SourceTag kind="product" />}
    </AbsoluteFill>
  );
}
