import type { ReactNode } from "react";

/** Line icons for KPI tiles, drawn on a 24-unit grid. */
const KPI_ICONS = {
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="12" cy="6.5" rx="7" ry="3" />
      <path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
    </>
  ),
  trend: <path d="M3.5 17.5 9 12l4 4 7.5-8.5M15 7.5h5.5V13" />,
  wallet: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3.5" />
      <rect x="4" y="7.5" width="16.5" height="12" rx="2.5" />
      <circle cx="16" cy="13.5" r="1.2" />
    </>
  ),
  layers: (
    <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8zM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" />
  ),
  gift: (
    <>
      <rect x="3.5" y="8.5" width="17" height="4" rx="1" />
      <path d="M5 12.5v8h14v-8M12 8.5v12M12 8.5S10.5 4 8 4.5 7 8.5 12 8.5zm0 0s1.5-4.5 4-4 1 4-4 4z" />
    </>
  ),
} as const;

export type KpiIcon = keyof typeof KPI_ICONS;

/** The icon in a soft rounded tile; `tone` matches the figure's meaning. */
export function IconTile({
  icon,
  tone = "accent",
  className = "",
}: {
  icon: KpiIcon;
  tone?: "accent" | "neutral";
  className?: string;
}) {
  return (
    <span
      className={`icon-tile ${tone === "neutral" ? "bg-subtle text-secondary" : ""} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-[18px]"
      >
        {KPI_ICONS[icon]}
      </svg>
    </span>
  );
}

/**
 * A headline figure: an icon tile, a label, the value, then a line of
 * context beneath it. Presentation only; callers pass the figures.
 */
export function KpiCard({
  icon,
  tone,
  label,
  children,
  className = "",
}: {
  icon: KpiIcon;
  tone?: "accent" | "neutral";
  label: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`card flex gap-3.5 p-5 ${className}`}>
      <IconTile icon={icon} tone={tone} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="kpi-label">{label}</p>
        {children}
      </div>
    </div>
  );
}
