import { AbsoluteFill, useCurrentFrame } from "remotion";
import { AGENCY, aiCostUsd } from "../data/agency";
import { C, F, easeInOut, lerp, prog, usd, vis } from "../theme";
import { Headline, Label, Panel, Screen, SourceTag } from "../ui/kit";

/*
 * Scene 7: usage from three providers lands in one record; a report sent
 * twice is counted once (the API replays the first record, as measured);
 * the provider bill disagrees by $7 on one day (the stored reconciliation,
 * real screen); and month end charges each customer from the same records.
 */

const A = 3600;
const B = 4350;
const PROVIDERS = [
  { name: "OpenAI", y: 440 },
  { name: "Anthropic", y: 580 },
  { name: "Google", y: 720 },
];
const ROWS = [
  ["gpt-4.1", "customer-a", "$1.00"],
  ["claude-sonnet-5-5", "customer-c", "$1.00"],
  ["gemini-2.5-pro", "customer-b", "$1.00"],
  ["gpt-4.1", "customer-c", "$1.00"],
  ["claude-sonnet-5-5", "customer-c", "$1.00"],
];

function Records({ frame }: { frame: number }) {
  const show = vis(frame, 3620, 3870, 20, 30);
  if (show <= 0) return null;
  const dup = prog(frame, 3690, 3720, easeInOut);
  const merged = prog(frame, 3722, 3740);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: show }}>
      {PROVIDERS.map((p, i) => (
        <div key={p.name}>
          <div
            style={{
              position: "absolute",
              left: 150,
              top: p.y - 32,
              width: 250,
              padding: "16px 0",
              textAlign: "center",
              borderRadius: 999,
              background: C.inkRaised,
              boxShadow: `0 0 0 1.5px ${C.inkLine}`,
              fontFamily: F.sans,
              fontSize: 28,
              fontWeight: 600,
              color: C.paper,
            }}
          >
            {p.name}
          </div>
          {/* Streaks of usage flowing into the record. */}
          {Array.from({ length: 6 }, (_, k) => {
            const t = (frame * 0.018 + k / 6 + i * 0.13) % 1;
            const x = lerp(420, 860, t);
            const y = lerp(p.y, 590, t * t);
            return (
              <div
                key={k}
                style={{
                  position: "absolute",
                  left: x,
                  top: y - 2,
                  width: 46,
                  height: 4,
                  borderRadius: 2,
                  background: `linear-gradient(90deg, transparent, ${C.green})`,
                  opacity: Math.sin(t * Math.PI),
                }}
              />
            );
          })}
        </div>
      ))}
      <Panel
        style={{
          position: "absolute",
          left: 900,
          top: 330,
          width: 860,
          padding: "28px 34px",
        }}
      >
        <Label style={{ marginBottom: 14 }}>One usage record</Label>
        {ROWS.map((r, i) => {
          const p = prog(frame, 3630 + i * 10, 3650 + i * 10);
          return (
            <div
              key={i}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "14px 0",
                borderTop: `1px solid ${C.inkLine}`,
                fontFamily: F.sans,
                fontSize: 26,
                color: C.paper,
                opacity: p,
                transform: `translateX(${(1 - p) * 30}px)`,
                position: "relative",
              }}
            >
              <span style={{ width: 300 }}>{r[0]}</span>
              <span style={{ width: 200, color: C.paperSoft }}>{r[1]}</span>
              <span style={{ fontWeight: 600 }}>{r[2]}</span>
              {i === 3 && dup > 0 && (
                <div
                  style={{
                    position: "absolute",
                    inset: "4px -12px",
                    borderRadius: 12,
                    border: `2px solid ${merged > 0 ? C.green : C.amber}`,
                    background:
                      merged > 0
                        ? "rgba(74,222,128,0.1)"
                        : "rgba(251,191,36,0.1)",
                  }}
                />
              )}
            </div>
          );
        })}
        {/* The same report again: it lands on the first and goes no further. */}
        {dup < 1 && frame > 3680 && (
          <div
            style={{
              position: "absolute",
              left: lerp(-420, 34, dup),
              top: 72 + 3 * 57 + lerp(-60, 14, dup),
              padding: "10px 18px",
              borderRadius: 12,
              background: "rgba(251,191,36,0.16)",
              boxShadow: `0 0 0 2px ${C.amber}`,
              fontFamily: F.sans,
              fontSize: 22,
              color: C.amber,
              whiteSpace: "nowrap",
            }}
          >
            Same report, sent again
          </div>
        )}
        <div
          style={{
            marginTop: 18,
            fontFamily: F.sans,
            fontSize: 28,
            fontWeight: 600,
            color: C.green,
            opacity: merged,
          }}
        >
          ✓ Counted once, not twice
        </div>
      </Panel>
    </div>
  );
}

function Reconcile({ frame }: { frame: number }) {
  const show = vis(frame, 3855, 4120, 20, 30);
  if (show <= 0) return null;
  const { internalUsd, providerUsd } = AGENCY.reconciliation;
  const nums = prog(frame, 3865, 3895);
  const gap = prog(frame, 3900, 3925);
  const screen = prog(frame, 3940, 3980, easeInOut);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: show }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 390,
          display: "flex",
          justifyContent: "center",
          gap: 70,
          alignItems: "flex-end",
          opacity: 1 - screen,
          transform: `translateY(${-screen * 60}px)`,
        }}
      >
        {[
          {
            label: "Recorded in MeterVanta",
            value: usd(internalUsd),
            color: C.paper,
          },
          {
            label: "Anthropic's bill",
            value: usd(providerUsd),
            color: C.paper,
          },
          {
            label: "Difference to investigate",
            value: usd(internalUsd - providerUsd),
            color: C.coral,
          },
        ].map((n, i) => (
          <div
            key={n.label}
            style={{
              textAlign: "center",
              opacity: i === 2 ? gap : nums,
              transform: `translateY(${(1 - (i === 2 ? gap : nums)) * 30}px)`,
            }}
          >
            <div
              style={{
                fontFamily: F.sans,
                fontSize: 130,
                fontWeight: 700,
                letterSpacing: "-0.04em",
                color: n.color,
                textShadow:
                  i === 2 ? "0 0 40px rgba(255,120,71,0.45)" : undefined,
              }}
            >
              {n.value}
            </div>
            <div
              style={{ fontFamily: F.sans, fontSize: 28, color: C.paperSoft }}
            >
              {n.label}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 650,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 28,
          color: C.paperSoft,
          opacity: gap * (1 - screen),
        }}
      >
        One day, one model · 12 November
      </div>
      {screen > 0 && (
        <Screen
          name="recon"
          width={1280}
          focus={[600, 370, 2200, 620]}
          zoom={prog(frame, 3955, 4005, easeInOut)}
          rotateY={lerp(18, 2, screen)}
          marks={[
            {
              rect: [612, 878, 2170, 96],
              at: 4010,
              label: "Flagged: $7 to investigate",
            },
          ]}
          style={{ position: "absolute", left: 320, top: 250, opacity: screen }}
        />
      )}
    </div>
  );
}

function Billing({ frame }: { frame: number }) {
  const show = vis(frame, 4110, B, 20, 30);
  if (show <= 0) return null;
  const screen = vis(frame, 4110, 4230, 20, 25);
  const cards = prog(frame, 4222, 4255);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: show }}>
      {screen > 0 && (
        <Screen
          name="monthend"
          width={1280}
          focus={[600, 300, 2200, 1230]}
          zoom={prog(frame, 4120, 4170, easeInOut)}
          rotateY={lerp(-16, -2, prog(frame, 4110, 4150))}
          marks={[
            {
              rect: [612, 320, 2170, 430],
              at: 4160,
              color: C.green,
              label: "Charge the month",
              labelBelow: true,
            },
            {
              rect: [612, 1180, 2170, 330],
              at: 4180,
              color: C.green,
              label: "Draft invoices in Stripe, to review and send",
            },
          ]}
          style={{ position: "absolute", left: 320, top: 250, opacity: screen }}
        />
      )}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 330,
          display: "flex",
          justifyContent: "center",
          gap: 36,
          opacity: cards,
        }}
      >
        {AGENCY.customers.map((c, i) => (
          <Panel
            key={c.id}
            style={{
              width: 420,
              padding: "30px 34px",
              transform: `translateY(${(1 - cards) * 40 + Math.sin(frame / 30 + i) * 4}px)`,
            }}
          >
            <Label>November invoice</Label>
            <div
              style={{
                fontFamily: F.sans,
                fontSize: 36,
                fontWeight: 600,
                color: C.paper,
                marginTop: 14,
              }}
            >
              {c.name}
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontFamily: F.sans,
                fontSize: 26,
                color: C.paperSoft,
                marginTop: 24,
                paddingTop: 16,
                borderTop: `1px solid ${C.inkLine}`,
              }}
            >
              <span>Retainer</span>
              <span style={{ color: C.paper, fontWeight: 600 }}>
                {usd(c.revenueUsd, 2)}
              </span>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontFamily: F.sans,
                fontSize: 22,
                color: C.paperSoft,
                marginTop: 14,
              }}
            >
              <span>AI cost to serve</span>
              <span
                style={{
                  color: c.revenueUsd < aiCostUsd(c) ? C.coral : C.paperSoft,
                }}
              >
                {usd(aiCostUsd(c), 2)}
              </span>
            </div>
          </Panel>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 690,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 30,
          color: C.paperSoft,
          opacity: prog(frame, 4255, 4280),
        }}
      >
        Billed isn't collected: paid and outstanding are tracked apart.
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 790,
          textAlign: "center",
          fontFamily: F.sans,
          fontSize: 40,
          fontWeight: 600,
          color: C.paper,
          opacity: prog(frame, 4270, 4300),
        }}
      >
        Track accurately. Reconcile confidently.{" "}
        <span
          style={{
            fontFamily: F.serif,
            fontStyle: "italic",
            fontWeight: 400,
            color: C.green,
            fontSize: "1.1em",
          }}
        >
          Bill correctly.
        </span>
      </div>
    </div>
  );
}

export function Ledger() {
  const frame = useCurrentFrame();
  if (frame < A || frame > B + 10) return null;
  const out = prog(frame, B - 30, B, easeInOut);
  const screenNow =
    (frame >= 3945 && frame < 4110) || (frame >= 4110 && frame < 4230);
  return (
    <AbsoluteFill style={{ opacity: 1 - out }}>
      <div style={{ position: "absolute", left: 120, right: 120, top: 80 }}>
        <Headline
          at={A + 10}
          size={70}
          text="Stop losing money between *usage and billing.*"
        />
      </div>
      <Records frame={frame} />
      <Reconcile frame={frame} />
      <Billing frame={frame} />
      {frame < B - 30 && (
        <SourceTag kind={screenNow ? "product" : "illustration"} />
      )}
    </AbsoluteFill>
  );
}
