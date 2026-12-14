import { AbsoluteFill, useCurrentFrame } from "remotion";
import { AGENCY, contributionUsd } from "../data/agency";
import { C, F, easeInOut, prog, usd } from "../theme";
import { Headline, Mark, Panel, Sweep } from "../ui/kit";

/*
 * Scene 9: the three customers come back, each with what MeterVanta now
 * shows and does for it; then the end card, on screen for over four seconds.
 */

const A = 5040;
const B = 5400;
const CHIPS = [
  ["Margin visible", "Usage within plan"],
  ["Margin visible", "Usage within plan"],
  ["Loss flagged", "Run budget + breaker", "Limit forecast"],
];

export function Close() {
  const frame = useCurrentFrame();
  if (frame < A) return null;
  const cardsOut = prog(frame, 5195, 5225, easeInOut);
  const end = prog(frame, 5215, 5260);
  const fadeOut = prog(frame, 5385, B);
  return (
    <AbsoluteFill style={{ opacity: 1 - fadeOut }}>
      {cardsOut < 1 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 330,
            display: "flex",
            justifyContent: "center",
            gap: 40,
            opacity: 1 - cardsOut,
            filter: cardsOut > 0 ? `blur(${cardsOut * 10}px)` : undefined,
            transform: `scale(${1 - cardsOut * 0.06})`,
          }}
        >
          {AGENCY.customers.map((c, i) => {
            const p = prog(frame, 5050 + i * 10, 5080 + i * 10);
            const n = contributionUsd(c);
            const loss = n < 0;
            return (
              <Panel
                key={c.id}
                glow={loss ? "rgba(255,120,71,0.3)" : "rgba(74,222,128,0.18)"}
                style={{
                  width: 400,
                  padding: "30px 34px",
                  opacity: p,
                  transform: `translateY(${(1 - p) * 50}px)`,
                }}
              >
                <div
                  style={{
                    fontFamily: F.sans,
                    fontSize: 32,
                    fontWeight: 600,
                    color: C.paper,
                  }}
                >
                  {c.name}
                </div>
                <div
                  style={{
                    fontFamily: F.sans,
                    fontSize: 80,
                    fontWeight: 700,
                    letterSpacing: "-0.04em",
                    color: loss ? C.coral : C.green,
                    marginTop: 6,
                  }}
                >
                  {n > 0 ? "+" : ""}
                  {usd(n)}
                </div>
                <div
                  style={{
                    fontFamily: F.sans,
                    fontSize: 20,
                    color: C.paperSoft,
                    marginBottom: 20,
                  }}
                >
                  revenue minus AI API cost
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {CHIPS[i].map((chip, k) => {
                    const q = prog(
                      frame,
                      5100 + i * 12 + k * 8,
                      5115 + i * 12 + k * 8,
                    );
                    return (
                      <div
                        key={chip}
                        style={{
                          padding: "8px 16px",
                          borderRadius: 999,
                          fontFamily: F.sans,
                          fontSize: 20,
                          fontWeight: 600,
                          color: C.green,
                          background: "rgba(74,222,128,0.12)",
                          boxShadow: "0 0 0 1.5px rgba(74,222,128,0.4)",
                          opacity: q,
                          transform: `scale(${0.9 + 0.1 * q})`,
                        }}
                      >
                        ✓ {chip}
                      </div>
                    );
                  })}
                </div>
                <Sweep at={5130 + i * 8} />
              </Panel>
            );
          })}
        </div>
      )}
      {end > 0 && (
        <div style={{ position: "absolute", inset: 0, opacity: end }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 170,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 26,
            }}
          >
            <Mark size={84} draw={prog(frame, 5220, 5260)} />
            <div
              style={{
                fontFamily: F.sans,
                fontSize: 64,
                fontWeight: 700,
                letterSpacing: "-0.03em",
                color: C.paper,
              }}
            >
              MeterVanta
            </div>
          </div>
          <div
            style={{ position: "absolute", left: 140, right: 140, top: 330 }}
          >
            <Headline
              at={5235}
              size={92}
              text="Grow your AI business. *Not your unexpected costs.*"
            />
          </div>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 590,
              textAlign: "center",
              fontFamily: F.sans,
              fontSize: 34,
              color: C.paper,
              opacity: prog(frame, 5265, 5290),
            }}
          >
            Know your costs. Control your spending. Protect your margins.
          </div>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 650,
              textAlign: "center",
              fontFamily: F.sans,
              fontSize: 22,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: C.paperSoft,
              opacity: prog(frame, 5275, 5300),
            }}
          >
            AI Cost Control &amp; Profitability Infrastructure
          </div>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 760,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 20,
              opacity: prog(frame, 5285, 5310),
            }}
          >
            <div
              style={{
                padding: "20px 44px",
                borderRadius: 999,
                background: C.green,
                color: C.ink,
                fontFamily: F.sans,
                fontSize: 32,
                fontWeight: 700,
                boxShadow: "0 0 60px rgba(74,222,128,0.35)",
              }}
            >
              Explore MeterVanta →
            </div>
            <div
              style={{ fontFamily: F.sans, fontSize: 26, color: C.paperSoft }}
            >
              ai-cost-management-and-billing.vercel.app
            </div>
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}
