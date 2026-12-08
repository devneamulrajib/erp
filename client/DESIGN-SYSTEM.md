# Trikon ERP design system — "Petrol & Saffron" (Dec 2026)

One visual identity for admin, role workspaces and the employee / supplier / investor portals.
All tokens live in `src/index.css` (`@theme`). Light theme only.

## Colour
| Role | Token | Hex |
|---|---|---|
| Page background | graphite-50 | #F6F7F9 |
| Surface / cards | white + graphite-200 border | #FFFFFF / #E2E5EA |
| Body text | graphite-900 | #151A22 |
| Secondary text | graphite-500 | #5F6979 |
| Muted / icons | graphite-400 | #838C9A |
| Primary (buttons, active nav, focus) | petrol-600 / hover petrol-700 | #0F6E7C / #0D5965 |
| Primary tint (selected rows, chips) | petrol-50 / petrol-100 | #EDF7F8 / #D3ECEF |
| Accent (logo amber, highlights) | saffron-400 / saffron-100 | #F9AF2E / #FEEDC8 |
| Success | emerald (mint) 600 | #0C855D |
| Danger | rose-600 | #E11D48 |
| Warning | amber-600 | #D97706 |

Legacy class names are remapped so old pages follow the new identity:
slate/gray/zinc/neutral/stone → graphite; indigo/violet/purple/blue/cyan/teal/forest/cobalt → petrol;
lime/gold/yellow → saffron; navy → graphite-900; cream → graphite-50.

## Type
- UI: **Geist** (Hind Siliguri fallback for Bangla), figures: **Geist Mono**; tables and number inputs use tabular numbers.
- Root size 16px. Page title 24px/650, section 15–16px/600, body 14px, labels 12–13px, table head 11.5px caps.
- Micro text below 11px is bumped up for readability.

## Shape and elevation
- Radius: inputs/buttons 8px, cards 12px, large panels 16px.
- Cards: white, 1px graphite-200 border, `shadow-xs`. Popovers/menus `shadow-xl`, modals `shadow-2xl` over a graphite-950/40 blurred scrim.

## Layout
- Shell: white top bar (search, support, notifications, profile) with the module tab row under it — this is the main navigation (Rajib, Dec 2026: no sidebar for admins). Role users keep their existing left sidebar (dark graphite). Mobile: the module menu opens as a drawer from the hamburger.
- Page header: title (22px/600) + one-line description on the left, actions on the right, thin divider under it (`border-b pb-5 mb-5`). Then one toolbar card (search/filters/bulk actions), then the table card.
- Long forms: sections as two-column step cards (label + hint left, fields right) and a floating sticky save bar at the bottom (Cancel + primary).
- Dashboard: dark petrol hero card for net position (in/out ratio bar, all-time), one segmented card for receipts / expenses / treasury / office budget, then operations strip, cash flow + approvals, projects / inventory / expense mix.
- Lists: title + one-line description + primary action; a single toolbar card (search, filters, rows, bulk actions) wrapping the table; compact summary strips instead of oversized cards; desktop tables scroll inside their frame with a sticky header and row hover.
- KPI cards: white with tinted icon chip (no rainbow gradients). One primary button per view (petrol); other actions are white secondary buttons; destructive actions use rose outline.
- Table heads: graphite-50 band, graphite-500 caps labels (no coloured header bars).
