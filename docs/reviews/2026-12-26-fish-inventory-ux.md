# Review — fish inventory sheet UX fix, grid overlap fix and List/Grid view (2026-12-26)

- **Task**: `TASK-2026-12-26-fish-inventory-ux` (L2 follow-up, `pk:auto until pr`; draft PR only)
- **Spec**: `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` (approved, unchanged, 52,008 bytes / `0de13d6a…`); owner follow-up request of 2026-12-26 adds the optional grid view and asks for the UX/UI review and Lucide icons.
- **Branch / PR**: `freebuff/fish-inventory-ux-grid` → draft PR #42 (https://github.com/lowqualityloey/lofitown-autofishing/pull/42); code+tests CI run `51908019771` green (`test`, `typecheck`; `release` skipped on PR, expected for a candidate); closure docs commit CI verified at handoff.
- **Version**: 3.9.132 candidate, unreleased; base 3.9.131 published 2026-12-26 (`v3.9.131` → `e788b58`; CI `51888351370`).
- **Code commits**: `86904f10d2a73541c91fa64b628bae64bd1ab7ed` (overlay fix + List/Grid + focused tests), `04a8ef66dc313a543fcbd174cedf71604c0e0e35` (grid overlap fix + UX/UI polish + Lucide icons + tests); build 1,434,968 bytes / `c643c97662bb38f3d25b014d6d25369f9dfbe019f356a92d45a77ffd654998f3` (two builds identical; `node --check` passes; built from `04a8ef6`).

## What was wrong

1. **Stuck overlays on v3.9.131**: opening Fish inventory in BrowserOS Neo at Marlin's sell shack showed Rarity, Quality and Edit rules all open over the list, a blank banner bar and the "No fish loaded yet" empty state under loaded rows; the menus could not be dismissed. In `src/inventory-sheet.js` the module CSS rules for `.inv-banner`, `.inv-empty`, `.inv-menu` and the rules popover set display/layout after the shared `.hide{display:none}` with the same specificity, so `.hide` lost.
2. **Grid card overlap (follow-up)**: the owner marked cards where the coins/date line crossed the card border into the next row on cards with wrapped Shiny + Kept badges (The Largest Mouth Bass, Ribbon Moray, Thats A Huge Mouth Bass, Coelacanth). `.inv-list.inv-grid` auto row tracks resolved to `.inv-grid .inv-row` `min-height:132px`; wrapped badges plus two-line meta need ~144px, so content bottom overflowed its border by ~8–15px (`align-self:start` alone did not change the track).

## Behavior review (first round + follow-up)

| Control / behavior | Before (v3.9.131) | After (candidate 3.9.132) | Evidence |
| :--- | :--- | :--- | :--- |
| Rarity / Quality menus | Painted open at all times; could not close | Hidden until click; checkbox list with 27px items; count stays in trigger label ("Rarity (1)") with Lucide chevron carets that rotate while open; closes on trigger, outside click or Escape; all 8 rarities fit at desktop without scrollbar | Chromium fixture, jsdom, earlier live check |
| Edit rules popover | Always open; overflowed the sheet | Hidden until Edit; opens upward inside panel bounds; `aria-expanded` follows state; pencil icon + "Edit" | Chromium fixture, jsdom, earlier live |
| Empty banner / empty state | Blank bar and "No fish loaded yet" shown over loaded rows | Hidden when empty/rows present; no-match search shows fish icon tile, "No fish match these filters." and Clear filters with eraser icon, list hidden; Open game inventory uses external-link icon | Chromium fixture, jsdom, earlier live |
| Search clear | Floating text glyph kept its slot | Inside `.inv-search-field` wrapper with leading search icon; in-field X button hidden when empty, shown with text; search input unchanged | Chromium fixture, jsdom, earlier live |
| Escape / focus | Escape closed sheet even with menu open | First Escape closes open menu and returns focus to trigger; second Escape closes sheet; X/backdrop close and restore inventory row `aria-expanded=false` | Chromium fixture, jsdom, earlier live |
| Grid layout | 4 columns, 177×132 cards; coins/date line overflowed cards with Shiny+Kept badges | `grid-auto-rows:max-content`; cards 143.86px high at 1170×874 (4 cols), 3 cols at 600×800, 2 cols at 420×760; badges in own `.inv-badges` row; name full-width ellipsis; grid meta 3-column/2-row `auto minmax(0,1fr) auto` (quality flexible, weight/date intrinsic) with 160px narrow minimum; 0 overlaps, 0 clipped meta, 0 name/meta/badge overflow, 8px content inset across a 380–1170px sweep | Chromium measurements 1170/600/420, jsdom, CSS test |
| Controls density | Four stacked control rows; sort/direction at far right; sort direction read `↓`/`↑` | Search + tabs one row; toolbar one row; Smart-sell picks/Clear/Selected + Select visible/List-Grid merged in `.inv-controls-row`; sort select + icon-only direction in `.inv-toolbar-end`; direction uses `arrow_down_narrow_wide`/`arrow_up_narrow_wide` with `aria-label`/`title`/`data-dir` | Chromium 1170/600/420, jsdom |
| Card hierarchy | Name + badges inline in one wrapping line; meta one wrapping flex row | Sprite band → name (full width, ellipsis + `title`) → badges row (Shiny, shards, On display/Not on display, Kept with reasons title) → tidy meta: rarity, quality, weight / coins, date; selected card green border/background; selected text mint bold | Chromium screenshots/measurements, jsdom |
| Native controls / states | Native checkbox and select followed OS light styling | `color-scheme:dark` on `.inv-sheet`; green `accent-color:#5ad18b`; explicit `:focus-visible` cyan ring; hover/active/disabled states; menu items focus-within highlight | Chromium computed style, CSS test |
| Icons | Text glyphs `▾`, `↓`, `↑`, `×`/labels only | Inline Lucide static paths (lucide-static v1.96.0, ISC) in `panel.js` `UI_ICONS`; 24×24 viewBox, `aria-hidden="true"`, `data-icon`; labels stay as text | jsdom icon test, Chromium screenshots |
| Selection, tabs, sort, paging | Active but visually buried | Unchanged behavior: select via row/checkbox/Select visible/Smart-sell picks; selection kept across List↔Grid and dropped on close/tab switch; Sort value/name/weight + direction; Show 80 more to 500-row cap; Show more chevron icon; Aquarium tab hides Sell while Move stays | Chromium fixture, jsdom tests, earlier live |
| Reader / bridge / formulas / batched move-sell | Unchanged | Unchanged: `src/game-inventory.js`, `src/game-inventory-bridge.js`, formula, rule engine, review/progress dialogs and pause guard untouched | `git diff` scope |

## UX/UI review (ten heuristics)

| Heuristic | Finding | Fix / result |
| :--- | :--- | :--- |
| 1. Visibility of system status | Selected count was muted grey; sort direction was a bare glyph; active filters were easy to miss | Selected text turns mint bold when >0; direction button gets up/down Lucide icon plus `aria-label`, `title`, `data-dir`; filter label keeps count and open menu gets cyan border + rotated caret; selected card keeps green border/background |
| 2. Match between system and real world | `▾`, `↓`, `↑` glyphs depend on font and read like text noise | Lucide icons beside real labels; coins and date grouped on their own line; meta columns mirror card facts |
| 3. User control and freedom | Overlays previously blocked clicks; search clear was a floating glyph | Scoped `.inv-sheet .hide`; Escape closes menu first then sheet; clear button inside the search field; empty action swaps Clear filters (eraser) / Check again (refresh) |
| 4. Consistency and standards | Mixed control heights/radii; native dropdown and checkbox contrast | Shared inline-flex buttons (28px secondary, 32px primary), 8–10px radii, 9px search box; `color-scheme:dark`; green accent `#5ad18b`; 2px cyan focus-visible outline; 24px Lucide viewBox |
| 5. Error prevention | Grid card content spilled into the next row on wrapped-badge cards | `grid-auto-rows:max-content`; badges in own row; name full width ellipsis; quality ellipsis; flex-wrap meta under 480px; regression assertions in CSS and panel tests |
| 6. Recognition rather than recall | Icons without labels or unexplained icon-only targets | Every control keeps visible text; tooltips on filters, toggles, Smart-sell picks, Clear, List/Grid, clear search, rules Edit, sort direction; info icon on hint |
| 7. Flexibility and efficiency | Four stacked control rows; rarity menu needed internal scroll to reach Christmas | Selection + layout merged into one row; wider search field; 4/3/2-column grids at 1170/600/420px; Rarity menu 180×290 with all 8 items and no internal scrollbar at desktop |
| 8. Aesthetic and minimalist design | Card content crowded; footer crowded actions | Separate sprite band, badges row, meta grid; 8px grid gaps; 10px card radius; footer divider; rules line ellipsis with full `title`; only short caret/background transitions |
| 9. Help users recognize, diagnose, recover from errors | Empty state was plain text and two plain buttons | Fish icon tile (40×40), copy unchanged, Clear filters with eraser, Check again with refresh, Open game inventory with external-link |
| 10. Help and documentation | Icon-only controls and icon provenance were undocumented | Inline Lucide paths labelled ISC in `panel.js`; task/review/release list every icon; `data-icon` names for tests and audits |

- **Accessibility**: decorative SVGs `aria-hidden="true"`; icon-only sort direction, clear search and close buttons have `aria-label`; native checkboxes stay real inputs with `accent-color`; focus-visible rule covers buttons, inputs and selects; targets are 28–32px high; palette keeps the existing 12px panel system (contrast values not independently re-measured; automated axe and screen-reader passes not run).
- **Icon inventory**: `search` (search field, leading); `chevron_down` (Rarity/Quality carets, Show more, rules caret; rotates on open); `arrow_down_narrow_wide` / `arrow_up_narrow_wide` (sort direction desc/asc); `package` / `waves` (Inventory/Aquarium tabs); `sparkles` (Shiny toggle, Smart-sell picks); `gem` (Shards toggle); `bookmark` (Kept toggle); `list` / `layout_grid` (List/Grid view); `eraser` (Clear, Clear filters); `pencil` (Edit rules); `arrow_right_left` (Move); `coins` (Sell); `info` (sell-screen hint); `fish` (empty-state tile); `refresh_cw` (Check again); `external_link` (Open game inventory); existing `close` (sheet/banner/search clear). Source: lucide-static v1.96.0 paths copied into `UI_ICONS`; no CDN, font, runtime package or external image.

## Verification

- Focused: `node --test tests/inventory-sheet.test.js tests/panel-render.test.js` → 4/4 and 85/85 (89/89 combined). New tests cover CSS grid auto-row max-content/focus ring/dark scheme/native accent/controls row, and Lucide icon names, card `.inv-badges` separation, filter label count, sort direction icon-only state and no external icon images.
- Full: `A4_REQUIRE_TAGS=1 node --test` → 1230 tests, 1230 passed, 0 failed, 0 skipped; typecheck exit 0; docs tests 7/7; `git diff --check` clean; build twice → 1,434,968 bytes / `c643c976…`.
- Candidate: manifest check passes; validator `VALID` (candidate, 3 owners, 0 waivers); doctor exit 0 (`docs-drift OK(10/10)`, `state-freshness OK`); spec unchanged (52,008 bytes / `0de13d6a…`).
- Real Chromium via BrowserOS Neo, local harness with a 140-row fixture:
  - Baseline before fix: grid tracks 132px; Clownfish-like card height 132, content bottom 14.8px below border; probe with `gridAutoRows='max-content'` gave 147.75px rows.
  - 1170×874 final: panel 760×760; grid 4 columns; 80 cards; height 143.86px; card-to-card overlaps 0; content inset 8px; overflow counters 0; Rarity menu 180×290 with scrollHeight 288 = clientHeight 288 (no scrollbar) inside panel; selected card checked box `rgb(90, 209, 139)`, background `rgba(90, 209, 139, 0.12)`, selected text mint 600; empty state fish tile 40×40, Clear filters eraser icon, list head and Show more hidden; filter label `Rarity (1)`, caret rotates while open.
  - 600×800: panel 568×720; 3 columns (173px); 143.86px cards; 0 overlaps; single-row search/tabs, toolbar, controls; list rows 40px; no horizontal overflow.
  - 420×760: panel 388×684; 2 columns (172px); 0 overlaps; 0 meta overflow; toolbar/controls 2 rows; list rows 40px; no horizontal overflow.
  - Post-audit sweep at 380, 420, 480, 500, 520, 540, 560, 600, 620, 640, 760 and 1170px (760px tall): all widths 0 card overlaps, 0 clipped meta fields, 0 meta overflow, 0 card internal horizontal overflow, no horizontal scroll; 520–560px 2 columns (222/232/242px); 380px 2 columns (160.4px). The fix: `.inv-grid .inv-meta` tracks `auto minmax(0,1fr) auto` and ≤620px grid minimum 160px; tests assert the track order and every Lucide SVG has at least one shape.
- Live (earlier 3.9.132 build `f4b023b6…`, commit `86904f1`): temporary injection into the owner's lofi.town tab without reload (local CORS server; open-shadow patch restored; Tampermonkey 3.9.131 loads on reload) on 26,460 rows (26,388 inventory / 72 aquarium / 50 on display / 14,643 kept / 11,745 sellable): closed overlays hidden; Rarity/Quality/rules menus and filters work; search/Clear filters restore 80 rows; Grid 4 columns with 80/80 real fish sprites loaded (later 240/240); selection, Sell disabled/Move enabled gating checked without clicking Sell or Move; X/Escape/backdrop close reset state. The game sell screen closed during that swap (before: gameOpen:true, sellOpen:true; after: gameOpen:false, sellOpen:false) and the game UI was not reopened or clicked.
- Limits: the follow-up layout/icons build (`c643c976…`) was verified in local Chromium + jsdom, not re-captured on live 26k rows; temporary injection is not persistent across reload; 26k-row timing was not re-measured; moves and sells were not run and their code paths are unchanged.

## Deviations and limits (disclosed)

1. **Grid view is new scope**: the approved 3.9.131 spec describes hybrid list rows only. The owner requested an optional grid view on 2026-12-26; it is added as a non-default layout without editing the approved spec. List stays the default.
2. **Layout preference is in memory only**: List/Grid survives closing and reopening the sheet, not a page reload; no setting/storage schema was added.
3. **Escape layering**: the first Escape closes an open menu instead of the whole sheet; documented in the task as a UX refinement.
4. **Live check limits**: the earlier live check used build `f4b023b6`; the rebuilt follow-up dist was checked locally and in jsdom. The owner's tab is left with Tampermonkey 3.9.131 on reload; the earlier injection closed the game sell screen during the swap and the game UI was not reopened; Sell and Move were never clicked; no fish was moved or sold; 26k-row rendering performance was not re-measured.
5. **Moves and sells not run** in this follow-up; those code paths are unchanged.
6. **Old feature records**: the 2026-12-25 task/review notes said the sheet UI had no automated panel test. `tests/panel-render.test.js` now covers sheet open, row render, closed overlays, menus, search clear, no-results empty state with Clear filters, List/Grid selection, tabs, sort/direction, Show more paging, Aquarium Sell hidden and inline Lucide icons. The old live-manual limits (500-fish batch, full sale, hand clicks) still stand.

## Scorecard

| Area | Result |
| :--- | :--- |
| Stuck overlays fixed (closed overlays stay hidden) | pass — CSS scope + jsdom + Chromium + earlier live |
| Grid card overlap fixed (`grid-auto-rows:max-content`, badges row, meta `auto minmax(0,1fr) auto`) | pass — Chromium 1170/600/420 measurements plus 380–1170px post-audit sweep (0 overlaps, 0 clipped meta, 0 overflow) + jsdom + CSS test |
| UX/UI polish (controls row, search wrapper, dark scheme, focus rings, hover/active/disabled, footer, empty state) | pass — Chromium screenshots/computed styles + jsdom |
| Lucide icons inline, labelled/labelled-or-tooltipped, no external assets | pass — jsdom icon inventory (20+ SVGs, 24px viewBox, aria-hidden, data-icon) + Chromium |
| Menu open/swap/outside/Escape/focus + aria-expanded | pass — Chromium + jsdom + earlier live |
| Rules popover inside sheet; search clear; Clear filters | pass — Chromium + jsdom + earlier live |
| List/Grid view, selection, layout persistence, responsive card counts | pass — Chromium 1170×874, 600×800, 420×760 + jsdom |
| Sheet close paths reset state | pass — Chromium fixture |
| Existing reader/bridge/sell/move behavior | unchanged, not rerun live (Sell/Move not clicked) |
| Full checks | 1230/1230 tests, focused 89/89, typecheck 0, docs 7/7, validator candidate VALID, manifest check, doctor 0, diff check clean, build twice identical |
| PR #42 CI | run `51908019771` green for code+tests (`test`, `typecheck`; `release` skipped on PR, expected for candidate); closure docs commit CI verified at handoff |
| Live candidate on owner's 26k-row account | earlier build `f4b023b6` (commit `86904f1`) passed via temporary injection — 26,460 rows, menus/rules/filters, 80/80 real sprites, selection, close; no move or sell; follow-up build verified locally, not re-captured live; not persistent after reload; 26k timing not re-measured |
| Review state | draft PR only; no merge, tag, release or publish |
