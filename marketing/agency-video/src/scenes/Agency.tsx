import { AbsoluteFill, useCurrentFrame } from "remotion";
import { AGENCY, aiCostUsd, contributionUsd, totals } from "../data/agency";
import { C, F, lerp, prog, rand, usd, vis } from "../theme";
import { Count, Headline, Label, Panel, SourceTag, Sweep } from "../ui/kit";

/*
 * Scenes 1 and 2, as one continuous shot: the agency, its three customers
 * and their revenue; then what each costs in AI, Customer C's loss, and the
 * provider bills that don't say who spent what. Ends by handing Customer C
 * forward to scene 3.
 */

const CARD_W = 360;
const CARD_H = 330;
const XS = [560, 960, 1360];
const CARD_Y = 600;
/** Pixels per dollar for the cost bars: $1,000 is 120px. */
const PX = 0.12;

const BY_PROVIDER = (() => {
  const sum: Record<string, number> = { OpenAI: 0, Anthropic: 0, Google: 0 };
  for (const c of AGENCY.customers) {
    for (const [model, n] of Object.entries(c.lastMonthByModel)) {
      const key = model.startsWith("gpt")
        ? "OpenAI"
        : model.startsWith("claude")
          ? "Anthropic"
          : "Google";
      sum[key] += n;
    }
  }
  return sum;
})();

function Card({ index, frame }: { index: number; frame: number }) {
  const c = AGENCY.customers[index];
  const isC = index === 2;
  const enter = prog(frame, 40 + index * 8, 90 + index * 8);
  const costP = prog(frame, 540 + index * 60, 600 + index * 60);
  const showCost = frame >= 520;
  const cost = aiCostUsd(c);
  const barH = cost * PX * costP;
  const over = cost > c.revenueUsd;
  const limitY = c.revenueUsd * PX;
  // Activity: twelve bars, Customer C's growing much faster.
  const growth = prog(frame, 120, 380);
  return (
    <div
      style={{
        position: "absolute",
        left: -CARD_W / 2,
        top: -CARD_H / 2,
        width: CARD_W,
        height: CARD_H,
        opacity: enter,
        transform: `perspective(1600px) translateY(${(1 - enter) * 120}px) rotateX(${(1 - enter) * 45}deg)`,
      }}
    >
      <Panel
        style={{ width: "100%", height: "100%", padding: 30 }}
        glow={isC && frame > 700 ? "rgba(255,120,71,0.35)" : undefined}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              background: isC
                ? "rgba(255,120,71,0.16)"
                : "rgba(74,222,128,0.14)",
              color: isC && frame > 700 ? C.coral : C.green,
              display: "grid",
              placeItems: "center",
              fontFamily: F.sans,
              fontWeight: 600,
              fontSize: 26,
            }}
          >
            {c.name.slice(-1)}
          </div>
          <div>
            <div
              style={{
                fontFamily: F.sans,
                fontWeight: 600,
                fontSize: 32,
                color: C.paper,
              }}
            >
              {c.name}
            </div>
            <div
              style={{ fontFamily: F.sans, fontSize: 22, color: C.paperSoft }}
            >
              {usd(c.revenueUsd)} / month
            </div>
          </div>
        </div>

        {/* Activity, then cost against revenue, in the same place. */}
        <div
          style={{
            position: "absolute",
            left: 30,
            right: 30,
            bottom: 30,
            height: 190,
          }}
        >
          {!showCost &&
            Array.from({ length: 12 }, (_, i) => {
              const base = 0.18 + rand(i + index * 20) * 0.25;
              const scale = isC
                ? 1 + growth * 2.6 * (0.6 + rand(i + 99) * 0.6)
                : 1 + growth * 0.4;
              const live = 0.85 + 0.15 * Math.sin(frame / 7 + i * 1.3 + index);
              const h = Math.min(185, base * 70 * scale * live);
              return (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    bottom: 0,
                    left: `${i * 8.4}%`,
                    width: "6%",
                    height: h * prog(frame, 70 + i * 3, 110 + i * 3),
                    borderRadius: 4,
                    background: isC
                      ? `linear-gradient(to top, ${C.greenDeep}, ${C.green})`
                      : "rgba(74,222,128,0.55)",
                    opacity: 1 - prog(frame, 470, 520),
                  }}
                />
              );
            })}
          {showCost && (
            <>
              {/* The revenue line: what the customer pays. */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: limitY,
                  borderTop: `2px dashed ${C.paperDim}`,
                  opacity: prog(frame, 520, 540),
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    right: 0,
                    top: 6,
                    fontFamily: F.sans,
                    fontSize: 18,
                    color: C.paperSoft,
                  }}
                >
                  pays {usd(c.revenueUsd)}
                </span>
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  width: 120,
                  bottom: 0,
                  height: barH,
                  borderRadius: "8px 8px 3px 3px",
                  background: over
                    ? `linear-gradient(to top, ${C.cost} 0, ${C.cost} ${limitY}px, ${C.coral} ${limitY}px)`
                    : C.cost,
                  boxShadow:
                    over && costP > 0.9
                      ? `0 0 40px rgba(255,120,71,0.5)`
                      : undefined,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 140,
                  bottom: Math.max(0, barH - 34),
                  fontFamily: F.sans,
                  fontSize: 24,
                  fontWeight: 600,
                  color: over ? C.coral : C.paper,
                  opacity: costP,
                  whiteSpace: "nowrap",
                }}
              >
                AI cost {usd(cost * costP)}
              </div>
            </>
          )}
        </div>
        {isC && (
          <div
            style={{
              position: "absolute",
              top: -16,
              right: 22,
              padding: "6px 14px",
              borderRadius: 999,
              background: "#173a25",
              boxShadow: "0 0 0 1.5px rgba(74,222,128,0.5)",
              color: C.green,
              fontFamily: F.sans,
              fontSize: 18,
              fontWeight: 600,
              opacity: vis(frame, 230, 520),
            }}
          >
            Most active
          </div>
        )}
        <Sweep at={60 + index * 10} />
      </Panel>
    </div>
  );
}

export function Agency() {
  const frame = useCurrentFrame();
  if (frame > 1120) return null;

  // Phases: the row centres; at 820 the row moves left for the invoices;
  // at 1040 Customer C comes forward and the rest fall away.
  const shift = prog(frame, 820, 880);
  const handoff = prog(frame, 1030, 1110);
  const dimForHeadline = 0.35 * vis(frame, 300, 470, 20, 20);
  const agencyP = vis(frame, 20, 300, 30, 30);

  return (
    <AbsoluteFill>
      {/* The agency, linked to its customers. */}
      <svg
        width={1920}
        height={1080}
        style={{ position: "absolute", inset: 0, opacity: agencyP }}
      >
        {XS.map((x, i) => {
          const d = `M960 250 C 960 360, ${x} 340, ${x} ${CARD_Y - CARD_H / 2}`;
          const draw = prog(frame, 50 + i * 8, 110 + i * 8);
          // A pulse running down each line, faster for Customer C.
          const speed = i === 2 ? 0.05 : 0.025;
          const t = (frame * speed + i * 0.3) % 1;
          const px = lerp(lerp(960, 960, t), lerp(x, x, t), t);
          const py = lerp(
            lerp(250, 360, t),
            lerp(340, CARD_Y - CARD_H / 2, t),
            t,
          );
          return (
            <g key={x}>
              <path
                d={d}
                stroke="rgba(74,222,128,0.35)"
                strokeWidth={2}
                fill="none"
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={1 - draw}
              />
              {draw > 0.95 && (
                <circle
                  cx={px}
                  cy={py}
                  r={i === 2 ? 7 : 5}
                  fill={C.green}
                  opacity={0.9}
                  style={{ filter: "drop-shadow(0 0 8px #4ade80)" }}
                />
              )}
            </g>
          );
        })}
      </svg>
      <div
        style={{
          position: "absolute",
          left: 960,
          top: 205,
          transform: `translateX(-50%) scale(${0.9 + 0.1 * agencyP})`,
          opacity: agencyP,
          padding: "18px 34px",
          borderRadius: 999,
          background: C.inkRaised,
          boxShadow: `0 0 0 1.5px ${C.inkLine}, 0 0 60px -10px rgba(74,222,128,0.4)`,
          fontFamily: F.sans,
          fontSize: 30,
          fontWeight: 600,
          color: C.paper,
          display: "flex",
          gap: 22,
          alignItems: "center",
        }}
      >
        Your AI agency
        <span style={{ color: C.green }}>
          <Count
            to={totals.revenueUsd}
            a={90}
            b={230}
            format={(n) => `${usd(n)} / month`}
          />
        </span>
      </div>

      {/* The three customers. */}
      {XS.map((x, i) => {
        const isC = i === 2;
        const leftX = lerp(x, 330 + i * 330, shift);
        const scale = lerp(1, 0.86, shift);
        const cx = isC ? lerp(leftX, 960, handoff) : leftX;
        const cy = isC ? lerp(CARD_Y, 540, handoff) : CARD_Y;
        const s = isC ? lerp(scale, 1.5, handoff) : scale;
        const fade = isC ? 1 - prog(frame, 1080, 1115) : 1 - handoff;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: cx,
              top: cy,
              transform: `scale(${s})`,
              opacity: fade * (1 - dimForHeadline),
            }}
          >
            <Card index={i} frame={frame} />
          </div>
        );
      })}

      {/* What each customer leaves after AI cost. */}
      {XS.map((x, i) => {
        const c = AGENCY.customers[i];
        const value = contributionUsd(c);
        const negative = value < 0;
        const p = prog(
          frame,
          720 + (negative ? 15 : i * 6),
          760 + (negative ? 15 : i * 6),
        );
        const leftX = lerp(x, 330 + i * 330, shift);
        return (
          <div
            key={`m${i}`}
            style={{
              position: "absolute",
              left: leftX,
              top:
                CARD_Y + CARD_H / 2 + (negative ? 40 : 34) - (negative ? 0 : 0),
              transform: `translateX(-50%) scale(${(negative ? 1 : 0.9) * lerp(1, 0.86, shift)})`,
              opacity: p * (1 - handoff),
              textAlign: "center",
              fontFamily: F.sans,
              fontWeight: 700,
              letterSpacing: "-0.03em",
              fontSize: negative ? 104 : 54,
              color: negative ? C.coral : C.green,
              textShadow: negative
                ? `0 0 ${30 + 20 * Math.sin(frame / 8)}px rgba(255,120,71,0.55)`
                : undefined,
              whiteSpace: "nowrap",
            }}
          >
            {negative ? "−" : "+"}
            {usd(Math.abs(value))}
            {negative && (
              <div
                style={{
                  fontSize: 24,
                  fontWeight: 500,
                  letterSpacing: 0,
                  color: C.paperSoft,
                  marginTop: 4,
                }}
              >
                a month, before salaries or support
              </div>
            )}
          </div>
        );
      })}

      {/* The provider bills: totals by provider, not by customer. */}
      <div
        style={{
          position: "absolute",
          left: 1290,
          top: 360,
          width: 460,
          opacity: shift * (1 - handoff),
          transform: `translateX(${(1 - shift) * 120}px)`,
        }}
      >
        <Label style={{ marginBottom: 22 }}>Provider bills · November</Label>
        {Object.entries(BY_PROVIDER).map(([name, amount], i) => {
          const p = prog(frame, 850 + i * 12, 890 + i * 12);
          return (
            <div
              key={name}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                padding: "20px 26px",
                marginBottom: 14,
                borderRadius: 18,
                background: "rgba(241,239,232,0.06)",
                boxShadow: `0 0 0 1.5px ${C.inkLine}`,
                fontFamily: F.sans,
                fontSize: 30,
                color: C.paper,
                opacity: p,
                transform: `translateY(${(1 - p) * 30}px) rotate(${(1 - p) * -4}deg)`,
              }}
            >
              <span>{name}</span>
              <span style={{ fontWeight: 600 }}>{usd(amount)}</span>
            </div>
          );
        })}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            padding: "14px 26px",
            fontFamily: F.sans,
            fontSize: 30,
            fontWeight: 700,
            color: C.paper,
            borderTop: `2px solid ${C.paperDim}`,
            opacity: prog(frame, 900, 930),
          }}
        >
          <span>Total</span>
          <span>{usd(totals.aiCostUsd)}</span>
        </div>
        <div
          style={{
            marginTop: 18,
            fontFamily: F.sans,
            fontSize: 26,
            color: C.coral,
            opacity: prog(frame, 940, 970),
          }}
        >
          Which customer spent it?
        </div>
      </div>

      {/* Headlines. */}
      <div style={{ position: "absolute", left: 160, right: 160, top: 130 }}>
        {frame >= 300 && frame < 470 && (
          <Headline
            at={300}
            out={445}
            size={84}
            text="Your most active AI customer might be your *least profitable* one."
            accent={C.coral}
          />
        )}
      </div>
      <div style={{ position: "absolute", left: 160, right: 160, top: 120 }}>
        {frame >= 900 && (
          <Headline
            at={905}
            out={1020}
            size={72}
            text="Revenue is visible. *Hidden losses are not.*"
            accent={C.coral}
          />
        )}
      </div>
      {frame > 60 && frame < 1030 && <SourceTag kind="illustration" />}
    </AbsoluteFill>
  );
}
