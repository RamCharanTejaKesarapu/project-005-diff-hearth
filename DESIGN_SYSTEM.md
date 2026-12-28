# Design System — DiffHearth (`P365-005-2026-12-30`)

## 1. Visual Direction & Identity
- **Product Name**: DiffHearth
- **Industry**: Developer Tools (Backend & API Engineers)
- **Visual Grammar**: `technical_blueprint_telemetry` (`dark` — deep drafting-table Prussian blueprint, distinct from Day 1 dark SaaS, Day 2 crisp Swiss white, Day 3 dark lime/slate high-voltage studio, and Day 4 warm linen bakery).
- **Aesthetic Inspiration**: Engineering drafting blueprints, Linear issue triage density, Stripe API changelog clarity, and crisp Git diff ergonomics. Subtle drafting crosshairs (`1px` linework) and strict hairline rules — zero neon purple, zero glassmorphism blobs, zero oversized empty hero.

## 2. Semantic Color Palette (Verified Contrast >= 4.5:1)
| Token | Hex | Usage | Contrast |
| :--- | :--- | :--- | :--- |
| `--bg-blueprint` | `#07111F` | Deep drafting canvas with faint `40px` engineering grid | `#E8F1FA` = **16.4:1** (AAA) |
| `--bg-plate` | `#0C1B2E` | Primary telemetry plate, diff rows, drawers | `#E8F1FA` = **14.3:1** (AAA) |
| `--bg-inset` | `#081423` | Code editors, before/after diff wells, table headers | `#CFE0F3` = **13.1:1** (AAA) |
| `--border-grid` | `#1C3450` | Architectural `1px` rules | Structural |
| `--border-active` | `#35608D` | Hover borders, active drafting frame | Structural |
| `--ink-primary` | `#E8F1FA` | Primary headings, paths, body copy | — |
| `--ink-secondary` | `#B2C7DF` | Descriptions, metadata, secondary copy | vs `#0C1B2E` = **9.5:1** (AAA) |
| `--ink-muted` | `#8DA7C4` | Eyebrows, subtle labels, timestamps | vs `#0C1B2E` = **6.8:1** (AA+) |
| `--accent-cyan` | `#56C2FF` | Primary drafting accent, active tab underline, focus ring | vs `#0C1B2E` = **8.3:1** (AAA) |
| `--sig-breaking` | `#FF7A88` | Breaking contract change (`MAJOR`) | vs `#2A1219` = **6.9:1** |
| `--sig-breaking-bg` | `#2A1219` | Breaking pill/row tint | Structural |
| `--sig-warning` | `#F7C66A` | Deprecation / caution / security regression | vs `#271E0D` = **10.1:1** |
| `--sig-warning-bg` | `#271E0D` | Warning pill tint | Structural |
| `--sig-additive` | `#3ED598` | Safe additive contract update (`MINOR`) | vs `#0A241E` = **9.5:1** |
| `--sig-additive-bg` | `#0A241E` | Additive pill tint | Structural |

## 3. Typography Pairing (Zero External CDNs / Zero Trackers)
- **Display & UI Sans**: `-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif` — tight tracking (`-0.025em`) on titles, clean optical spacing in triage rows.
- **Technical Mono**: `ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, Monaco, Consolas, monospace` — used across HTTP verbs, API routes, JSON paths, SemVer tags, schemas, and `tabular-nums` counters.

## 4. Layout & Spacing
- `4px` spacing grid; centered `1320px` max container (`24px` desktop / `14px` mobile gutter).
- Sharp architectural radii (`2px` badges/tags, `4px` buttons/inputs/panels, `6px` drawers/modals).
- Top sticky header (`Brand + 4 Views + SemVer Pill + Run Diff CTA`) + compact blueprint telemetry strip (zero bloated landing hero — engineers land directly inside the live Diff Inspector!).

## 5. Key States & Accessibility
- All interactive controls implement `default`, `hover`, `focus-visible` (`2px` `#56C2FF` offset outline), `active`, `disabled`, `empty`, `error` (exact JSON parse message), and `success` (copied/saved/exported toasts).
- Full keyboard support (`/` search, `j`/`k` step diff items, `Esc` close drawer, `1–4` switch views, `?` shortcuts, `Ctrl/Cmd+Enter` re-diff inside workbench).
- Full `@media (prefers-reduced-motion: reduce)` override and `@media print` clean audit report stylesheet.
