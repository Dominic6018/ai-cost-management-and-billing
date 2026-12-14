const SOURCES = ["OpenAI", "Anthropic", "Google Gemini"];
const OUTCOMES = [
  "Budgets and alerts",
  "Customer invoices",
  "Margins by customer",
];

const ROWS = [70, 190, 310];
const CENTER = { x: 500, y: 190 };

/**
 * Spend flows in from the providers, through the meter, and out as
 * budgets, invoices and margins. Plain SVG; the dashes and the needle are
 * CSS animations, paused off screen by the section around it.
 */
export function FlowDiagram() {
  return (
    <>
      <svg
        viewBox="0 0 1000 380"
        role="img"
        aria-label="Usage from OpenAI, Anthropic and Google Gemini flows through MeterVanta into budgets and alerts, customer invoices, and margins by customer."
        className="hidden w-full sm:block"
      >
        <defs>
          <linearGradient
            id="flow-in"
            gradientUnits="userSpaceOnUse"
            x1="224"
            x2="404"
            y1="0"
            y2="0"
          >
            <stop offset="0" stopColor="var(--cost)" />
            <stop offset="1" stopColor="var(--accent)" />
          </linearGradient>
        </defs>

        {ROWS.map((y) => (
          <g key={`in-${y}`} fill="none" strokeWidth="2">
            <path
              d={`M224 ${y} C 340 ${y}, 330 ${CENTER.y}, 404 ${CENTER.y}`}
              stroke="var(--line-strong)"
            />
            <path
              className="lp-flow-path"
              d={`M224 ${y} C 340 ${y}, 330 ${CENTER.y}, 404 ${CENTER.y}`}
              stroke="url(#flow-in)"
            />
          </g>
        ))}
        {ROWS.map((y) => (
          <g key={`out-${y}`} fill="none" strokeWidth="2">
            <path
              d={`M596 ${CENTER.y} C 670 ${CENTER.y}, 660 ${y}, 776 ${y}`}
              stroke="var(--line-strong)"
            />
            <path
              className="lp-flow-path"
              data-dir="out"
              d={`M596 ${CENTER.y} C 670 ${CENTER.y}, 660 ${y}, 776 ${y}`}
              stroke="var(--accent)"
            />
          </g>
        ))}

        {SOURCES.map((name, i) => (
          <g key={name} transform={`translate(24 ${ROWS[i] - 26})`}>
            <rect
              width="200"
              height="52"
              rx="14"
              fill="var(--card)"
              stroke="var(--line)"
            />
            <circle cx="28" cy="26" r="6" fill="var(--cost)" />
            <text
              x="46"
              y="31"
              fontSize="15"
              fontWeight="500"
              fill="var(--text)"
            >
              {name}
            </text>
          </g>
        ))}

        {OUTCOMES.map((name, i) => (
          <g key={name} transform={`translate(776 ${ROWS[i] - 26})`}>
            <rect
              width="200"
              height="52"
              rx="14"
              fill="var(--card)"
              stroke="var(--line)"
            />
            <circle cx="28" cy="26" r="6" fill="var(--accent)" />
            <text
              x="46"
              y="31"
              fontSize="15"
              fontWeight="500"
              fill="var(--text)"
            >
              {name}
            </text>
          </g>
        ))}

        {/* The meter. */}
        <g transform={`translate(${CENTER.x} ${CENTER.y})`}>
          <circle
            r="96"
            fill="var(--card)"
            stroke="var(--line)"
            style={{ filter: "drop-shadow(0 12px 28px rgb(16 24 40 / 0.12))" }}
          />
          <circle
            r="96"
            fill="none"
            stroke="var(--accent)"
            strokeOpacity="0.35"
            strokeWidth="2"
          />
          <path
            d="M-58 20 A 62 62 0 1 1 58 20"
            fill="none"
            stroke="var(--subtle)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M-58 20 A 62 62 0 1 1 58 20"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray="190 400"
          />
          <g transform="translate(0 6)">
            <line
              className="lp-needle"
              x1="0"
              y1="0"
              x2="0"
              y2="-50"
              stroke="var(--text)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
          <circle cy="6" r="6" fill="var(--text)" />
          <text
            y="52"
            textAnchor="middle"
            fontSize="15"
            fontWeight="600"
            fill="var(--text)"
          >
            MeterVanta
          </text>
          <text
            y="71"
            textAnchor="middle"
            fontSize="11"
            fill="var(--text-muted)"
          >
            every request, priced
          </text>
        </g>
      </svg>

      {/* Small screens: the same story, stacked. */}
      <ol className="flex flex-col items-center gap-3 sm:hidden">
        <li className="flex flex-wrap justify-center gap-2">
          {SOURCES.map((name) => (
            <span key={name} className="badge badge-neutral px-3 py-1">
              {name}
            </span>
          ))}
        </li>
        <li aria-hidden="true" className="h-8 w-px bg-accent" />
        <li className="card px-5 py-3 text-center">
          <p className="font-semibold">MeterVanta</p>
          <p className="text-xs text-muted">every request, priced</p>
        </li>
        <li aria-hidden="true" className="h-8 w-px bg-accent" />
        <li className="flex flex-wrap justify-center gap-2">
          {OUTCOMES.map((name) => (
            <span key={name} className="badge badge-accent px-3 py-1">
              {name}
            </span>
          ))}
        </li>
      </ol>
    </>
  );
}
