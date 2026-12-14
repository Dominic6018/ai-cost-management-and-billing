import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, F, lerp, prog, usd, vis } from "../theme";
import { Headline, Label, Panel, SourceTag } from "../ui/kit";

/*
 * Scene 3: Customer C's agent stuck in a retry loop. Every lap is another
 * paid call; the outcome count never moves; the spending alert lands after
 * the money has gone. Its particles then pour into the centre for scene 4.
 */

const A = 1050;
const B = 1650;
const CX = 700;
const CY = 590;
const R = 230;
const NODES = [
  { label: "Request", angle: -90 },
  { label: "AI model", angle: 0 },
  { label: "Tool fails", angle: 90, bad: true },
  { label: "Retry", angle: 180 },
];

/** Laps of the loop so far: it speeds up as the agent flails. */
function phase(f: number) {
  const t = Math.max(0, f - (A + 60));
  return 0.012 * t + 0.000045 * t * t;
}

export function Runaway() {
  const frame = useCurrentFrame();
  if (frame < A - 10 || frame > B + 40) return null;
  const show = vis(frame, A + 20, B + 30, 30, 50);
  const freeze = Math.min(frame, 1520);
  const laps = phase(freeze);
  const turns = laps / (Math.PI * 2);
  const requests = 1204 + Math.floor(turns * 3);
  const spend = 1168 + turns * 3 * 0.97;
  const converge = prog(frame, B - 30, B + 30);

  const angle = -Math.PI / 2 + laps;
  const tx = CX + Math.cos(angle) * R;
  const ty = CY + Math.sin(angle) * R;
  // Flash the failing tool as the token passes it.
  const nearTool = Math.cos(angle - Math.PI / 2);
  const toolFlash = Math.max(0, (nearTool - 0.9) * 10);

  return (
    <AbsoluteFill style={{ opacity: show }}>
      <div style={{ position: "absolute", left: 120, top: 96 }}>
        <Label color={C.coral}>Customer C</Label>
        <div
          style={{
            fontFamily: F.sans,
            fontSize: 44,
            fontWeight: 600,
            color: C.paper,
            marginTop: 10,
          }}
        >
          inbox-triage-agent
        </div>
      </div>

      {/* The loop. */}
      <svg
        width={1920}
        height={1080}
        style={{
          position: "absolute",
          inset: 0,
          transform: `scale(${1 - converge * 0.5})`,
          transformOrigin: `${CX}px ${CY}px`,
          opacity: 1 - converge,
        }}
      >
        <defs>
          <linearGradient id="ring" x1="0" x2="1">
            <stop offset="0" stopColor="rgba(255,120,71,0.6)" />
            <stop offset="1" stopColor="rgba(74,222,128,0.4)" />
          </linearGradient>
        </defs>
        <circle
          cx={CX}
          cy={CY}
          r={R}
          fill="none"
          stroke="url(#ring)"
          strokeWidth={3}
          strokeDasharray="6 12"
          strokeDashoffset={-frame * 2}
        />
        {/* A comet tail behind the token. */}
        {Array.from({ length: 14 }, (_, i) => {
          const a = angle - i * 0.06;
          return (
            <circle
              key={i}
              cx={CX + Math.cos(a) * R}
              cy={CY + Math.sin(a) * R}
              r={12 - i * 0.7}
              fill={C.coral}
              opacity={(1 - i / 14) * 0.7}
            />
          );
        })}
        <circle
          cx={tx}
          cy={ty}
          r={14}
          fill="#ffd2bf"
          style={{ filter: "drop-shadow(0 0 18px #ff7847)" }}
        />
      </svg>
      {NODES.map((n) => {
        const a = (n.angle * Math.PI) / 180;
        const x = CX + Math.cos(a) * (R + 0);
        const y = CY + Math.sin(a) * (R + 0);
        const flash = n.bad ? toolFlash : 0;
        return (
          <div
            key={n.label}
            style={{
              position: "absolute",
              left: x,
              top: y,
              transform: `translate(-50%, -50%) scale(${(1 + flash * 0.12) * (1 - converge * 0.5)})`,
              opacity: (1 - converge) * prog(frame, A + 40, A + 70),
              padding: "16px 26px",
              borderRadius: 18,
              background: n.bad
                ? `rgba(255,120,71,${0.16 + flash * 0.3})`
                : C.inkRaised,
              boxShadow: `0 0 0 1.5px ${n.bad ? C.coral : C.inkLine}`,
              fontFamily: F.sans,
              fontSize: 28,
              fontWeight: 600,
              color: n.bad ? C.coral : C.paper,
              whiteSpace: "nowrap",
            }}
          >
            {n.bad ? "✕ " : ""}
            {n.label}
          </div>
        );
      })}

      {/* What it adds up to. */}
      <div
        style={{
          position: "absolute",
          left: 1170,
          top: 300,
          width: 620,
          display: "flex",
          flexDirection: "column",
          gap: 22,
          opacity: prog(frame, A + 70, A + 110) * (1 - converge),
        }}
      >
        {[
          {
            label: "AI requests this month",
            value: requests.toLocaleString("en-US"),
            color: C.paper,
          },
          {
            label: "AI spend this month",
            value: usd(spend, 2),
            color: C.coral,
          },
          {
            label: "Successful outcomes from these retries",
            value: "0",
            color: C.paper,
          },
        ].map((m) => (
          <Panel key={m.label} style={{ padding: "24px 32px" }}>
            <div
              style={{ fontFamily: F.sans, fontSize: 24, color: C.paperSoft }}
            >
              {m.label}
            </div>
            <div
              style={{
                fontFamily: F.sans,
                fontSize: 64,
                fontWeight: 700,
                letterSpacing: "-0.03em",
                color: m.color,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {m.value}
            </div>
          </Panel>
        ))}
      </div>

      {/* The alert, after the fact. */}
      {(() => {
        const p = prog(frame, 1430, 1455);
        return (
          <div
            style={{
              position: "absolute",
              right: 130,
              top: 96,
              width: 620,
              opacity: p * (1 - converge),
              transform: `translateY(${(1 - p) * -40}px)`,
            }}
          >
            <Panel
              style={{
                padding: "22px 28px",
                display: "flex",
                gap: 18,
                alignItems: "center",
              }}
              glow="rgba(251,191,36,0.3)"
            >
              <div
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  background: "rgba(251,191,36,0.18)",
                  color: C.amber,
                  display: "grid",
                  placeItems: "center",
                  fontSize: 28,
                  fontFamily: F.sans,
                  fontWeight: 700,
                }}
              >
                !
              </div>
              <div style={{ fontFamily: F.sans }}>
                <div style={{ fontSize: 26, fontWeight: 600, color: C.paper }}>
                  Spending alert
                </div>
                <div style={{ fontSize: 22, color: C.paperSoft }}>
                  Customer C passed 80% of its budget
                </div>
              </div>
            </Panel>
          </div>
        );
      })()}

      {/* One verified fact, then the line to remember. */}
      <div
        style={{
          position: "absolute",
          left: 120,
          right: 120,
          bottom: 120,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 30,
          color: C.paperSoft,
          opacity: vis(frame, 1250, 1440, 20, 20),
        }}
      >
        “Agents typically use about 4× more tokens than chat interactions.”
        <div
          style={{
            fontSize: 20,
            marginTop: 10,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "rgba(241,239,232,0.45)",
          }}
        >
          Anthropic Engineering · How we built our multi-agent research system ·
          June 2025
        </div>
      </div>
      <div style={{ position: "absolute", left: 140, right: 140, bottom: 110 }}>
        {frame >= 1460 && (
          <Headline
            at={1460}
            out={B - 30}
            size={72}
            text="An alert cannot recover *money already spent.*"
            accent={C.coral}
          />
        )}
      </div>
      {frame < B - 20 && <SourceTag kind="illustration" />}
      {/* Particles pouring to the centre: scene 4's opening. */}
      <svg
        width={1920}
        height={1080}
        style={{ position: "absolute", inset: 0 }}
      >
        {Array.from({ length: 40 }, (_, i) => {
          const p = prog(frame, B - 40 + (i % 10) * 3, B + 25 + (i % 10) * 3);
          if (p <= 0 || p >= 1) return null;
          const a = (i / 40) * Math.PI * 2;
          const r0 = 900;
          const r = lerp(r0, 0, p);
          const x = 960 + Math.cos(a) * r;
          const y = 540 + Math.sin(a) * r * 0.6;
          const x2 = 960 + Math.cos(a) * (r + 140 * (1 - p));
          const y2 = 540 + Math.sin(a) * (r + 140 * (1 - p)) * 0.6;
          return (
            <line
              key={i}
              x1={x}
              y1={y}
              x2={x2}
              y2={y2}
              stroke={i % 3 ? C.green : "#ffffff"}
              strokeWidth={3}
              strokeLinecap="round"
              opacity={0.8}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
}
