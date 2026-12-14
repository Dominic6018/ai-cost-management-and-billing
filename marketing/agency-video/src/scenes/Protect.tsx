import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, F, easeInOut, lerp, prog, rand, vis } from "../theme";
import { Headline, Label, Panel, Screen, SourceTag } from "../ui/kit";

/*
 * Scene 6, from results measured on the running product (see
 * claims-and-sources.md): ten $2 holds at once against a $10 run budget,
 * five allowed and five refused; then a retry loop whose 13th hold is
 * refused by the circuit breaker while Customers A and B carry on; then the
 * real Budgets page showing that breaker open.
 */

const A = 2760;
const B = 3600;
const STEPS = ["Check budget", "Reserve", "Run the step", "Settle"];

function Flow({ frame }: { frame: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 250,
        display: "flex",
        justifyContent: "center",
        gap: 18,
        alignItems: "center",
      }}
    >
      {STEPS.map((s, i) => {
        const on = prog(frame, 2800 + i * 22, 2820 + i * 22);
        return (
          <div
            key={s}
            style={{ display: "flex", alignItems: "center", gap: 18 }}
          >
            <div
              style={{
                padding: "14px 28px",
                borderRadius: 999,
                fontFamily: F.sans,
                fontSize: 28,
                fontWeight: 600,
                color: lerp(0, 1, on) > 0.5 ? C.ink : C.paperSoft,
                background: on > 0.5 ? C.green : "rgba(241,239,232,0.06)",
                boxShadow: `0 0 0 1.5px ${C.inkLine}, 0 0 ${40 * on}px rgba(74,222,128,0.35)`,
                transform: `scale(${0.92 + 0.08 * on})`,
              }}
            >
              {s}
            </div>
            {i < STEPS.length - 1 && (
              <div
                style={{
                  width: 50,
                  height: 2,
                  background: on > 0.5 ? C.green : C.inkLine,
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function Burst({ frame }: { frame: number }) {
  const show = vis(frame, 2870, 3075, 20, 25);
  if (show <= 0) return null;
  const fly = prog(frame, 2915, 2965, easeInOut);
  const bounce = prog(frame, 2968, 3010);
  const SLOT_X = 1060;
  return (
    <div style={{ position: "absolute", inset: 0, opacity: show }}>
      {/* The run budget: five $2 slots. */}
      <div style={{ position: "absolute", left: SLOT_X, top: 400 }}>
        <Label style={{ marginBottom: 16 }}>Run budget · $10.00 left</Label>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {Array.from({ length: 5 }, (_, i) => {
            const filled = frame >= 2930 + i * 8;
            return (
              <div
                key={i}
                style={{
                  width: 560,
                  height: 62,
                  borderRadius: 16,
                  border: `2px ${filled ? "solid" : "dashed"} ${filled ? C.green : C.inkLine}`,
                  background: filled ? "rgba(74,222,128,0.14)" : "transparent",
                  display: "flex",
                  alignItems: "center",
                  padding: "0 22px",
                  justifyContent: "space-between",
                  fontFamily: F.sans,
                  fontSize: 26,
                  color: filled ? C.green : C.paperSoft,
                }}
              >
                <span>
                  {filled ? `Request ${i + 1} · $2.00 held` : "$2.00"}
                </span>
                <span>{filled ? "✓ allowed" : ""}</span>
              </div>
            );
          })}
        </div>
      </div>
      {/* Ten requests at once. */}
      {Array.from({ length: 10 }, (_, i) => {
        const allowed = i < 5;
        const startX = 230;
        const startY = 400 + i * 52;
        const endX = allowed ? SLOT_X + 10 : SLOT_X - 230;
        const endY = allowed ? 448 + i * 74 : startY;
        let x = lerp(startX, endX, fly);
        const y = lerp(startY, endY, fly);
        if (!allowed) x -= Math.sin(bounce * Math.PI) * 0 + bounce * 120;
        const op = allowed ? 1 - prog(frame, 2930 + i * 8, 2940 + i * 8) : 1;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              opacity: op,
              padding: "10px 20px",
              borderRadius: 999,
              fontFamily: F.sans,
              fontSize: 22,
              fontWeight: 600,
              background:
                !allowed && bounce > 0 ? "rgba(255,120,71,0.18)" : C.inkRaised,
              color: !allowed && bounce > 0 ? C.coral : C.paper,
              boxShadow: `0 0 0 1.5px ${!allowed && bounce > 0 ? C.coral : C.inkLine}`,
              whiteSpace: "nowrap",
              transform: `rotate(${!allowed ? bounce * (rand(i) - 0.5) * 8 : 0}deg)`,
            }}
          >
            {!allowed && bounce > 0.3
              ? "✕ refused · run budget"
              : `Request ${i + 1} · $2.00`}
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 860,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 34,
          fontWeight: 600,
          color: C.paper,
          opacity: prog(frame, 3010, 3040),
        }}
      >
        <span style={{ color: C.green }}>5 allowed</span> ·{" "}
        <span style={{ color: C.coral }}>5 refused</span> · never more than the
        budget
      </div>
    </div>
  );
}

function Breaker({ frame }: { frame: number }) {
  const show = vis(frame, 3190, 3460, 20, 30);
  if (show <= 0) return null;
  const attempts = Math.min(
    13,
    Math.floor(prog(frame, 3200, 3330, (t) => t) * 13) + 1,
  );
  const open = prog(frame, 3333, 3350);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: show }}>
      <div style={{ position: "absolute", left: 160, top: 380, width: 720 }}>
        <Label color={C.coral} style={{ marginBottom: 16 }}>
          Customer C · the same step, retried
        </Label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {Array.from({ length: attempts }, (_, i) => {
            const last = i === 12;
            return (
              <div
                key={i}
                style={{
                  width: 104,
                  height: 64,
                  borderRadius: 14,
                  display: "grid",
                  placeItems: "center",
                  fontFamily: F.sans,
                  fontSize: 22,
                  fontWeight: 600,
                  color: last && open > 0 ? C.coral : C.paperSoft,
                  background:
                    last && open > 0
                      ? "rgba(255,120,71,0.18)"
                      : "rgba(241,239,232,0.06)",
                  boxShadow: `0 0 0 1.5px ${last && open > 0 ? C.coral : C.inkLine}`,
                }}
              >
                {last && open > 0 ? "✕ #13" : `#${i + 1}`}
              </div>
            );
          })}
        </div>
        {/* The breaker itself. */}
        <Panel
          style={{
            marginTop: 34,
            padding: "26px 30px",
            display: "flex",
            alignItems: "center",
            gap: 26,
            opacity: prog(frame, 3300, 3330),
          }}
          glow={open > 0 ? "rgba(255,120,71,0.35)" : undefined}
        >
          <svg width={90} height={50} viewBox="0 0 90 50">
            <circle cx={12} cy={34} r={7} fill={C.paper} />
            <circle cx={78} cy={34} r={7} fill={C.paper} />
            <line
              x1={12}
              y1={34}
              x2={12 + 66 * Math.cos((-open * 35 * Math.PI) / 180)}
              y2={34 + 66 * Math.sin((-open * 35 * Math.PI) / 180)}
              stroke={open > 0 ? C.coral : C.green}
              strokeWidth={6}
              strokeLinecap="round"
            />
          </svg>
          <div style={{ fontFamily: F.sans }}>
            <div
              style={{
                fontSize: 34,
                fontWeight: 700,
                color: open > 0 ? C.coral : C.green,
              }}
            >
              {open > 0 ? "Circuit open" : "Circuit closed"}
            </div>
            <div style={{ fontSize: 22, color: C.paperSoft }}>
              {open > 0
                ? "New requests from this run are refused"
                : "Watching how fast this run spends"}
            </div>
          </div>
        </Panel>
      </div>
      {/* Everyone else keeps working. */}
      <div
        style={{
          position: "absolute",
          left: 1040,
          top: 420,
          width: 720,
          display: "flex",
          flexDirection: "column",
          gap: 40,
        }}
      >
        {["Customer A", "Customer B"].map((name, row) => (
          <div key={name}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontFamily: F.sans,
                fontSize: 28,
                color: C.paper,
                marginBottom: 14,
              }}
            >
              <span>{name}</span>
              <span style={{ color: C.green }}>✓ allowed</span>
            </div>
            <div
              style={{
                position: "relative",
                height: 16,
                borderRadius: 8,
                background: "rgba(241,239,232,0.06)",
                overflow: "hidden",
              }}
            >
              {Array.from({ length: 8 }, (_, i) => {
                const x = ((frame * (2.4 + row) + i * 95) % 760) - 40;
                return (
                  <div
                    key={i}
                    style={{
                      position: "absolute",
                      left: x,
                      top: 2,
                      width: 30,
                      height: 12,
                      borderRadius: 6,
                      background: C.green,
                      boxShadow: "0 0 12px #4ade80",
                    }}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Protect() {
  const frame = useCurrentFrame();
  if (frame < A || frame > B + 10) return null;
  const out = prog(frame, B - 30, B, easeInOut);
  const screen = prog(frame, 3460, 3510, easeInOut);
  const settings = vis(frame, 3060, 3200, 20, 20);
  const flowOut = prog(frame, 3440, 3470);
  return (
    <AbsoluteFill style={{ opacity: 1 - out }}>
      <div style={{ position: "absolute", left: 120, right: 120, top: 80 }}>
        <Headline
          at={A + 10}
          size={70}
          text="Prevent *overspending.* Don't just report it."
        />
      </div>
      <div style={{ opacity: (1 - flowOut) * (1 - settings) }}>
        <Flow frame={frame} />
      </div>
      <Burst frame={frame} />
      {settings > 0 && (
        <Screen
          name="edit"
          imageHeight={3528}
          width={1280}
          focus={[560, 740, 1250, 560]}
          zoom={prog(frame, 3060, 3110, easeInOut)}
          rotateY={lerp(16, 3, prog(frame, 3060, 3100))}
          marks={[
            {
              rect: [600, 806, 1044, 224],
              at: 3110,
              color: C.green,
              label: "Run budget · $10.00 an agent run",
            },
          ]}
          style={{
            position: "absolute",
            left: 320,
            top: 250,
            opacity: settings,
          }}
        />
      )}
      <Breaker frame={frame} />
      {screen > 0 && (
        <Screen
          name="projects"
          width={1280}
          focus={[600, 450, 2200, 520]}
          zoom={prog(frame, 3480, 3540, easeInOut)}
          rotateY={lerp(-20, -2, screen)}
          marks={[
            {
              rect: [612, 760, 2170, 188],
              at: 3545,
              label: "Customer C's retry loop · breaker open",
            },
          ]}
          style={{ position: "absolute", left: 320, top: 240, opacity: screen }}
        />
      )}
      {frame < B - 30 && (
        <SourceTag
          kind={screen > 0.5 || settings > 0.5 ? "product" : "illustration"}
        />
      )}
    </AbsoluteFill>
  );
}
