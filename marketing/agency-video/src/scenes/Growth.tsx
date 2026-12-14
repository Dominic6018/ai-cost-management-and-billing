import { AbsoluteFill, useCurrentFrame } from "remotion";
import { AGENCY } from "../data/agency";
import { C, F, easeInOut, lerp, prog, usd, vis } from "../theme";
import { Headline, Label, Panel, Screen, SourceTag } from "../ui/kit";

/*
 * Scene 8: Customer C's December spend projected against its $1,500 usage
 * limit (the product's forecast says around Dec 25 at the 7-day pace), the
 * real Customers page saying so, then cost per completed task from the
 * Outcomes page: $0.0967, $0.1885 and $1.6467 over the last 30 days.
 */

const A = 4350;
const B = 5040;
const LIMIT = AGENCY.monthlyUsageLimitUsd;
const C_PER_DAY = AGENCY.customers[2].perDayThisMonth;
const TODAY = 13;
const PER_TASK = [
  { name: "Customer A", usd: 0.0967 },
  { name: "Customer B", usd: 0.1885 },
  { name: "Customer C", usd: 1.6467 },
];

function Projection({ frame }: { frame: number }) {
  const show = vis(frame, 4380, 4545, 20, 25);
  if (show <= 0) return null;
  const W = 1300;
  const H = 520;
  const x = (day: number) => (day / 31) * W;
  const y = (v: number) => H - (v / 1700) * H;
  const actual = prog(frame, 4395, 4440, easeInOut);
  const proj = prog(frame, 4445, 4495, easeInOut);
  const cross = LIMIT / C_PER_DAY;
  const tActual = TODAY * actual;
  const tProj = lerp(TODAY, cross, proj);
  const hit = prog(frame, 4495, 4510);
  return (
    <div style={{ position: "absolute", left: 310, top: 290, opacity: show }}>
      <Label style={{ marginBottom: 22 }}>
        Customer C · AI cost so far in December
      </Label>
      <svg width={W + 300} height={H + 60} style={{ overflow: "visible" }}>
        {[0, 500, 1000, 1500].map((v) => (
          <g key={v}>
            <line
              x1={0}
              x2={W}
              y1={y(v)}
              y2={y(v)}
              stroke="rgba(241,239,232,0.07)"
            />
            <text
              x={-16}
              y={y(v) + 8}
              textAnchor="end"
              fill={C.paperSoft}
              fontFamily={F.sans}
              fontSize={22}
            >
              {usd(v)}
            </text>
          </g>
        ))}
        <line
          x1={0}
          x2={W}
          y1={y(LIMIT)}
          y2={y(LIMIT)}
          stroke={C.coral}
          strokeWidth={2.5}
          strokeDasharray="10 10"
        />
        <text
          x={W + 16}
          y={y(LIMIT) + 8}
          fill={C.coral}
          fontFamily={F.sans}
          fontSize={24}
          fontWeight={600}
        >
          Usage limit {usd(LIMIT)}
        </text>
        <path
          d={`M0 ${y(0)} L${x(tActual)} ${y(tActual * C_PER_DAY)} L${x(tActual)} ${y(0)} Z`}
          fill="rgba(74,222,128,0.12)"
        />
        <line
          x1={0}
          y1={y(0)}
          x2={x(tActual)}
          y2={y(tActual * C_PER_DAY)}
          stroke={C.green}
          strokeWidth={5}
          strokeLinecap="round"
        />
        {proj > 0 && (
          <line
            x1={x(TODAY)}
            y1={y(TODAY * C_PER_DAY)}
            x2={x(tProj)}
            y2={y(tProj * C_PER_DAY)}
            stroke={C.amber}
            strokeWidth={4}
            strokeDasharray="12 10"
            strokeLinecap="round"
          />
        )}
        {actual >= 1 && (
          <circle
            cx={x(TODAY)}
            cy={y(TODAY * C_PER_DAY)}
            r={9}
            fill={C.green}
          />
        )}
        {hit > 0 && (
          <g opacity={hit}>
            <circle
              cx={x(cross)}
              cy={y(LIMIT)}
              r={12 + 30 * prog(frame, 4495, 4530)}
              fill="none"
              stroke={C.coral}
              strokeWidth={3}
              opacity={1 - prog(frame, 4495, 4530)}
            />
            <circle cx={x(cross)} cy={y(LIMIT)} r={11} fill={C.coral} />
          </g>
        )}
        {[1, 8, 15, 22, 29].map((d) => (
          <text
            key={d}
            x={x(d)}
            y={H + 40}
            textAnchor="middle"
            fill={C.paperSoft}
            fontFamily={F.sans}
            fontSize={22}
          >
            Dec {d}
          </text>
        ))}
      </svg>
      <div
        style={{
          position: "absolute",
          left: x(cross) - 330,
          top: 40 + y(LIMIT) - 130,
          padding: "14px 22px",
          borderRadius: 16,
          background: "rgba(255,120,71,0.14)",
          boxShadow: `0 0 0 1.5px ${C.coral}`,
          fontFamily: F.sans,
          fontSize: 26,
          color: C.paper,
          whiteSpace: "nowrap",
          opacity: hit,
          transform: `translateY(${(1 - hit) * 16}px)`,
        }}
      >
        Runs out around <b style={{ color: C.coral }}>Dec 25</b> at this pace
      </div>
    </div>
  );
}

function PerTask({ frame }: { frame: number }) {
  const show = vis(frame, 4665, 4880, 20, 25);
  if (show <= 0) return null;
  const max = 2.3;
  return (
    <div style={{ position: "absolute", inset: 0, opacity: show }}>
      <Panel
        style={{
          position: "absolute",
          left: 260,
          right: 260,
          top: 300,
          padding: "40px 56px",
        }}
      >
        <Label style={{ marginBottom: 30 }}>
          AI cost per completed task · last 30 days
        </Label>
        {PER_TASK.map((r, i) => {
          const p = prog(frame, 4690 + i * 18, 4740 + i * 18, easeInOut);
          const bad = i === 2;
          return (
            <div
              key={r.name}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 30,
                marginBottom: i < 2 ? 30 : 0,
              }}
            >
              <div
                style={{
                  width: 220,
                  fontFamily: F.sans,
                  fontSize: 30,
                  color: C.paper,
                }}
              >
                {r.name}
              </div>
              <div style={{ flex: 1, height: 54, position: "relative" }}>
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: `${(r.usd / max) * 100 * p}%`,
                    minWidth: 6,
                    borderRadius: 12,
                    background: bad
                      ? "linear-gradient(90deg, rgba(255,120,71,0.5), #ff7847)"
                      : "linear-gradient(90deg, rgba(74,222,128,0.4), #4ade80)",
                    boxShadow: bad
                      ? "0 0 40px rgba(255,120,71,0.35)"
                      : undefined,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: `calc(${(r.usd / max) * 100 * p}% + 20px)`,
                    top: 4,
                    fontFamily: F.sans,
                    fontSize: 38,
                    fontWeight: 700,
                    color: bad ? C.coral : C.paper,
                    opacity: p,
                    whiteSpace: "nowrap",
                  }}
                >
                  {usd(r.usd * p, 2)}
                </div>
              </div>
            </div>
          );
        })}
      </Panel>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 690,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 34,
          color: C.paper,
          opacity: prog(frame, 4790, 4815),
        }}
      >
        Spending more on AI doesn't mean{" "}
        <span
          style={{
            fontFamily: F.serif,
            fontStyle: "italic",
            color: C.coral,
            fontSize: "1.12em",
          }}
        >
          delivering more.
        </span>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 790,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 28,
          color: C.paperSoft,
          letterSpacing: "0.02em",
          opacity: prog(frame, 4815, 4840),
        }}
      >
        Forecast costs. Measure outcomes.
      </div>
    </div>
  );
}

export function Growth() {
  const frame = useCurrentFrame();
  if (frame < A || frame > B + 10) return null;
  const out = prog(frame, B - 30, B, easeInOut);
  const screen = vis(frame, 4530, 4675, 25, 25);
  const outcome = vis(frame, 4868, B, 22, 30);
  return (
    <AbsoluteFill style={{ opacity: 1 - out }}>
      <div style={{ position: "absolute", left: 120, right: 120, top: 80 }}>
        <Headline
          at={A + 10}
          size={70}
          text="Make every AI dollar *accountable.*"
        />
      </div>
      <Projection frame={frame} />
      {screen > 0 && (
        <Screen
          name="customers"
          imageHeight={1946}
          width={1280}
          focus={[600, 1420, 2200, 470]}
          zoom={prog(frame, 4545, 4600, easeInOut)}
          rotateY={lerp(16, 2, prog(frame, 4530, 4570))}
          marks={[
            {
              rect: [612, 1515, 2170, 122],
              at: 4600,
              label: "Customer C · limit runs out around Dec 25",
            },
          ]}
          style={{ position: "absolute", left: 320, top: 250, opacity: screen }}
        />
      )}
      <PerTask frame={frame} />
      {outcome > 0 && (
        <Screen
          name="outcome"
          width={1280}
          focus={[600, 290, 2200, 420]}
          zoom={prog(frame, 4880, 4930, easeInOut)}
          rotateY={lerp(-16, -2, prog(frame, 4870, 4910))}
          marks={[
            {
              rect: [612, 470, 2170, 74],
              at: 4935,
              label: "Customer C · $1.6467 per completed task",
            },
          ]}
          style={{
            position: "absolute",
            left: 320,
            top: 250,
            opacity: outcome,
          }}
        />
      )}
      {frame < B - 30 && (
        <SourceTag
          kind={screen > 0.5 || outcome > 0.5 ? "product" : "illustration"}
        />
      )}
    </AbsoluteFill>
  );
}
