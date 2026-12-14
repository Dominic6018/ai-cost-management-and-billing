# MeterVanta design

A clean, light SaaS look: white cards on a soft background, green as the
colour of money earned, grey for AI cost, and amber or red only for
warnings. The dark theme follows the same roles. The reference image
(`reference.png`, kept out of the repository) is the visual target.

Every colour is a token. Tokens are CSS variables in
[`src/app/globals.css`](../../src/app/globals.css), mapped to Tailwind
names in its `@theme inline` block (`bg-card`, `text-secondary`,
`border-line`, …). Components use those names or the component classes
below, never a hex value or a Tailwind palette colour.

## Colour tokens

| Role                          | Variable                                               | Tailwind                                                 | Light                             | Dark                                            |
| ----------------------------- | ------------------------------------------------------ | -------------------------------------------------------- | --------------------------------- | ----------------------------------------------- |
| Page background               | `--page`                                               | `bg-page`                                                | `#F6F8F7`                         | `#0B1210`                                       |
| Card                          | `--card`                                               | `bg-card`                                                | `#FFFFFF`                         | `#111A17`                                       |
| Card border, dividers         | `--line`                                               | `border-line`                                            | `#E6EAE8`                         | `#1F2B27`                                       |
| Input border, baselines       | `--line-strong`                                        | `border-line-strong`                                     | `#CFD8D4`                         | `#2F403A`                                       |
| Table header, hover           | `--subtle`                                             | `bg-subtle`                                              | `#F1F4F3`                         | `#16211D`                                       |
| Primary text                  | `--text`                                               | `text-foreground`                                        | `#0F172A`                         | `#E6EDEA`                                       |
| Secondary text                | `--text-secondary`                                     | `text-secondary`                                         | `#475569`                         | `#A3B3AD`                                       |
| Muted, decorative only        | `--muted`                                              | `text-decor`                                             | `#94A3B8`                         | `#6B7C76`                                       |
| Muted text (meta)             | `--text-muted`                                         | `text-muted`                                             | `#5B6678`                         | `#8C9C96`                                       |
| Accent                        | `--accent`                                             | `bg-accent`                                              | `#16A34A`                         | `#22C55E`                                       |
| Accent, strong (green text)   | `--accent-strong`                                      | `text-accent-strong`                                     | `#15803D`                         | `#4ADE80`                                       |
| Accent, deep (primary button) | `--accent-deep`                                        | `bg-accent-deep`                                         | `#14532D`                         | `#22C55E`                                       |
| Text on accent-deep           | `--on-accent-deep`                                     | `text-on-accent-deep`                                    | `#FFFFFF`                         | `#052E16`                                       |
| Accent, soft (tiles, badges)  | `--accent-soft`                                        | `bg-accent-soft`                                         | `#DCFCE7`                         | `rgba(34,197,94,0.14)`                          |
| Navigation, active            | `--nav-active-bg` / `--nav-active-text`                | `bg-nav-active` / `text-nav-active-text`                 | `#DCFCE7` / `#166534`             | `rgba(34,197,94,0.14)` / `#86EFAC`              |
| AI cost                       | `--cost`                                               | `bg-cost`                                                | `#94A3B8`                         | `#7C8A94`                                       |
| AI cost, light fill           | `--cost-soft`                                          | `bg-cost-soft`                                           | `#CBD5E1`                         | `#2A3640`                                       |
| Warning                       | `--warning-soft` / `--warning-text` / `--warning-icon` | `bg-warning-soft` / `text-warning` / `text-warning-icon` | `#FEF3C7` / `#92400E` / `#F59E0B` | `rgba(245,158,11,0.14)` / `#FCD34D` / `#FBBF24` |
| Danger                        | `--danger-soft` / `--danger-text` / `--danger-icon`    | `bg-danger-soft` / `text-danger` / `text-danger-icon`    | `#FEE2E2` / `#B91C1C` / `#DC2626` | `rgba(220,38,38,0.16)` / `#FCA5A5` / `#F87171`  |
| Info badge                    | `--info-soft` / `--info-text`                          | `bg-info-soft` / `text-info`                             | `#EDE9FE` / `#6D28D9`             | `rgba(139,92,246,0.18)` / `#C4B5FD`             |
| Glyph on a status icon        | `--on-warning-icon` / `--on-danger-icon`               |                                                          | `#422006` / `#FFFFFF`             | `#422006` / `#450A0A`                           |
| Logo mark only                | `--brand`                                              | `fill-brand`                                             | `#1677FF`                         | `#1677FF`                                       |
| Chart gridlines               | `--grid`                                               |                                                          | `#EEF2F0`                         | `#1F2B27`                                       |

### Where the tokens differ from the brief, and why

- **Muted text.** `#94A3B8` on white is 2.6:1, under AA. It stays as
  `--muted` for decoration only (icons, rules). Small meta text uses
  `--text-muted`, `#5B6678`, which reaches 4.5:1 on the card, the page
  and the table header.
- **Green text.** `#16A34A` on white is 3.3:1, fine for bars and meters
  but not for text. Green figures and links use `--accent-strong`,
  `#15803D` (5.0:1).
- **Dark primary button.** In the dark theme the primary button is the
  bright accent with near-black text (`#052E16`, 6.5:1), since a deep
  green fill would disappear on the dark card.

### Colour roles

- Green means money earned or a healthy state: revenue, margin, budgets
  within limits, the active navigation item, primary actions.
- Grey means AI cost. The daily spend chart plots AI cost, so its bars
  are grey.
- Amber and red are only for warnings: a budget at 80% or more, over
  budget, unpriced usage, errors. They are never a chart series.
- Status never relies on colour alone: every warning has an icon and a
  label.

## Typography

Inter (via `next/font`), with Geist Mono for model names, IDs and code.
Figures use tabular numerals throughout (`table` sets them by default).

| Use                   | Class                | Size / line / weight             |
| --------------------- | -------------------- | -------------------------------- |
| Page title            | `page-title`         | 24 / 32 / 600                    |
| Card or section title | `section-title`      | 16 / 24 / 600                    |
| KPI value             | `kpi-value`          | 28 / 36 / 600, tabular           |
| KPI label             | `kpi-label`          | 13 / 20 / 500, secondary         |
| Table                 | `table`              | 13px; header 12 / 500, secondary |
| Meta                  | `text-xs text-muted` | 12px                             |

## Spacing and shape

- An 8px grid. Cards have 20px padding (`p-5`), 16px between cards
  (`gap-4`), 24px between page sections (`gap-6`).
- Cards: `card`, 14px radius, a 1px `--line` border, and the shadow
  `0 1px 2px rgba(16,24,40,0.04), 0 6px 16px rgba(16,24,40,0.04)`.
- Buttons and inputs have an 8px radius; badges are full pills.
- Sidebar: white (the card colour in dark), 18px line icons, the active
  item a soft green pill.

## Components

| Class                                                        | Use                                                                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `card`                                                       | Every panel and table container.                                                                                                      |
| `empty-state`                                                | "Nothing here yet": a card with a dashed edge.                                                                                        |
| `icon-tile`                                                  | A KPI's icon in a 36px soft green tile. `KpiCard` and `IconTile` in [`src/app/kpi-card.tsx`](../../src/app/kpi-card.tsx) build on it. |
| `btn btn-primary`                                            | Main action: deep green, filled.                                                                                                      |
| `btn btn-secondary`                                          | Other actions: card colour with a border.                                                                                             |
| `btn btn-danger`                                             | Destructive actions: bordered, red text.                                                                                              |
| `input`                                                      | Text fields and selects; green focus ring.                                                                                            |
| `badge badge-accent / -neutral / -warning / -danger / -info` | Soft pills for states such as Current, Scheduled, Recheck, Over budget.                                                               |
| `banner-warning / -danger / -success`                        | Soft tinted rows for budget alerts, unpriced usage, errors and confirmations, with an icon.                                           |
| `segmented`                                                  | A segmented control; the chosen option is a green pill.                                                                               |

- **KPI cards:** an icon tile, the label, the value, and a line of
  context beneath (the period it covers, or the forecast range).
- **Budget meter:** a 6px bar in the accent; amber at 80% or more, red at
  100% or more, with a badge naming the state.
- **Tables:** no vertical lines, light horizontal dividers, a subtle
  header row, numbers right-aligned.
- **Errors:** `src/app/error.tsx`, a card with a retry button. There are
  no route-level loading skeletons: a `loading.tsx` makes Next stream a
  200 before the page's sign-in check, so signed-out visitors would get
  a client-side redirect instead of a 307.

## Charts

The charts are hand-written SVG; their colours come from the `.viz`
variables in `globals.css`.

- Bars: thin (at most 14px), with 3px rounded tops. AI cost is grey
  (`--viz-cost`), darker on hover; a revenue series would use the accent
  (`--viz-series-1`).
- Lines and areas, if one is added: 2px lines with a 12% gradient fill.
  The app has no line chart today.
- Gridlines `--grid`, dashed; a solid baseline; no chart border; 12px
  muted axis labels; tooltips styled as cards.

## Contrast

`node scripts/check-contrast.mjs` checks every text pair above in both
themes against 4.5:1 and fails if one falls short. All pass. It also
reports graphics against 3:1 for information: the grey cost bars
(2.6:1, light), the amber meter (2.2:1, light) and input borders sit
below it. Each always appears with text giving the same figure or state,
and the brief fixes those colours.

## Landing and account pages

The home page and the account pages (sign in, sign up, passwords,
invitations) are the marketing face: dark "stages" with a slow green
aurora and faint grid lines, a two-tone display headline, and the
product shown live. Their styles are in
[`src/app/landing/landing.css`](../../src/app/landing/landing.css); the
account pages share [`src/app/auth-shell.tsx`](../../src/app/auth-shell.tsx).
A `theme-dark` element uses the dark tokens on any page, so the same
components work on a dark stage.

Motion has a budget, so the page stays light on slower machines:

- Only `transform` and `opacity` animate. Nothing animates a blur, and
  the aurora is plain radial gradients, not filters.
- Every looping animation sits in a `data-motion` section and pauses
  while it's off screen; the live feed stops when it isn't visible or
  the tab is hidden.
- No WebGL, video, images or animation libraries. Graphics are inline
  SVG and CSS.
- `prefers-reduced-motion` turns all of it off, and the page is complete
  without JavaScript: content is only hidden for a scroll reveal once
  the script runs.
- Product figures on the landing page are illustrative and labelled so.
