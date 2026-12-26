# TASK-2026-12-26 — Fish inventory sheet UX fix and List/Grid view

- **Task ID**: `TASK-2026-12-26-fish-inventory-ux`
- **Ceremony Level**: 2 (Controlled) — owner-directed bug fix and UX follow-up to published 3.9.131; draft PR only (`pk:auto until pr`).
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Mapped `pk:tasks` Status**: in progress — draft PR; candidate 3.9.132 unreleased; three 3.9.131 waivers remain not passed
- **Status**: **IMPLEMENTED — draft PR #42 for review** (candidate 3.9.132, unreleased; code commit `86904f1`; build 1,419,816 / `f4b023b6…`; full 1228/1228; live 3.9.132 checked via temporary injection on the owner's 26k-row tab; no merge, tag, release or publish).
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` (approved, unchanged, 52,008 bytes / `0de13d6a…`); the owner follow-up of 2026-12-26 adds the optional grid view and fixes the sheet overlays.
- **Active Task Pointer**: `TASK-2026-12-26-fish-inventory-ux` (in progress — draft PR)
- **Execution Scope**: `src/inventory-sheet.js`, `tests/inventory-sheet.test.js`, `tests/panel-render.test.js`, `dist/autofish.user.js` (1,419,816), `package.json`, `package-lock.json`, `docs/tasks/TASK-2026-12-26-fish-inventory-ux.md`, `docs/reviews/2026-12-26-fish-inventory-ux.md`, `docs/releases/3.9.132.json`, `docs/releases/3.9.132.md`, `docs/releases/archive/3.9.131.json` (moved unchanged), `docs/releases/3.9.131.md` (status block removed), owner docs (`README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`); no spec, detector, threshold, calibration, reader, bridge, formula or schema change.
- **Execution State**: candidate 3.9.132, unreleased; code commit 86904f1; build 1,419,816 / f4b023b6…; local checks pass (full 1228/1228); live 3.9.132 checked via temporary injection on the owner's 26k-row tab (no move or sell; sell screen closed during swap); draft PR only
- **Next Action**: Review the draft PR; live check done via temporary injection (reload returns to Tampermonkey 3.9.131; sell screen closed during the swap). No merge, tag, release or publish under this task. Do not move tags v3.9.120..v3.9.131.
- **Start Time**: 2026-12-26 03:40 UTC
- **Current Revision**: 3.9.132 candidate 2026-12-26 (code commit 86904f1; build 1,419,816 / f4b023b6…; base 3.9.131 published)
- **Authorization**: owner message 2026-12-26: "followup concerns ... while im opening the fish inventory why it forces everything to dropdown collapse and cant be close down with these sort/filter options like in the photo attached? do full review of behavior of fish inventory feature. also additionally can you add grid view too so therell be option rather than list view only. ensure the ux/ui works and friendly. you can agentic control in browseros neo for testing, viewing etc. pk:auto until pr" = local commits, branch push, draft PR; no merge/tag/release/publish. Three waivers deferred to 3.9.132 by 3.9.131 remain **not passed**.
- **Base**: 3.9.131 published 2026-12-26 (`v3.9.131` → `e788b58`; CI `51888351370`; source `03:10:39Z`, mirror `03:11:12Z`, both 1,415,576 / `5b4698a5…`; manifest archived unchanged at `docs/releases/archive/3.9.131.json`).

## Problem reported

- On v3.9.131 in BrowserOS Neo at Marlin's sell shack, opening **Fish inventory** left Rarity, Quality and Edit rules open at the same time over the rows. They could not be closed. A blank banner bar and the "No fish loaded yet" state (with the Open game inventory button) were also painted over loaded rows (26,386 fish on display; reproduced live with 26,460 rows in the sheet).
- **Root cause**: in `src/inventory-sheet.js`, the module CSS rules for `.inv-banner`, `.inv-empty`, `.inv-menu` and the rules popover (`display:flex` / layout rules) come after the shared single-class `.hide{display:none}` and have equal specificity, so they win. `invCloseMenus()` and the render code added `.hide`, but computed display stayed visible. The overlays sat above the list and intercepted pointer clicks.

## What changed

- `src/inventory-sheet.js`:
  - `.inv-sheet .hide{display:none}` scopes the hidden state so closed Rarity/Quality/Edit rules menus, the banner and the empty state stay hidden.
  - `.inv-list:empty{display:none}` keeps an empty list from drawing padding under the empty-filter state; the empty state offers **Clear filters**.
  - Rules popover opens upward (`bottom: calc(100% + 4px); top: auto`) so it stays inside the sheet near the bottom.
  - `invCloseMenus()` resets `aria-expanded` on Edit rules as well as Rarity and Quality; menus expose matching `aria-controls`/IDs.
  - Escape closes an open menu and returns focus to its trigger; a second Escape closes the sheet.
  - Search clear × is hidden when the search box is empty and shown when it has text.
  - **List/Grid view**: a two-button segmented switch (`List`, `Grid`, `aria-pressed`, 28 px minimum height) sits at the right of the list-head controls. Default stays the existing list. Grid uses `repeat(auto-fill, minmax(168px, 1fr))` cards (sprite 48 px, checkbox top-right, name with `title`, Kept badges, rarity/quality/weight/coins/date metadata); selected card is highlighted. Under 620 px the grid uses `minmax(140px, 1fr)`.
  - Selection, smart-sell picks, filters, search and sort work the same in both layouts; switching layout keeps selection and shows the same rows. Layout choice is kept in panel memory across close/reopen and resets on reload; closing the sheet still clears selection.
- `tests/inventory-sheet.test.js`: CSS assertions for the scoped hidden rule, grid container/cards and pressed view button.
- `tests/panel-render.test.js`: fixture helpers (real `GameInventory` filter/sort and optional sell-open state) plus five tests: closed overlays, menu open/swap, outside click, Escape and focus return, list/grid toggle, selection kept across layout, pressed state and aria-label, search clear visibility, no-results empty state with Clear filters restoring rows in the chosen layout, and layout kept across reopen; Inventory/Aquarium tabs with counts and Aquarium hiding Sell while Move stays; sort select and direction button reordering; Show more paging 80 → 160 → 165 and hiding at the end.
- `dist/autofish.user.js`: rebuilt at 3.9.132 for the candidate (1,419,816 bytes / `f4b023b65d26268de9f2ae538f19ed993c3901e621aa047648ad7a44d359f646`; two builds identical; `node --check` passes).
- Candidate prep 3.9.132: version bumped in `package.json`/`package-lock.json`; 3.9.131 manifest archived unchanged; candidate manifest/release note added; 3.9.131 release note status block removed; owner docs projected.

## Full behavior review (summary; details in review note)

- **Filters and menus**: Rarity and Quality open one at a time; clicking the open trigger or another trigger closes/swaps; outside click closes; Escape closes the menu first (focus to trigger) and the sheet on the next press. Filter button labels show the active count. Shiny/Shards/Kept toggles and tabs still combine with search, sort, direction and paging. Rules summary and Edit popover open inside the panel; ticks apply through the existing rules overrides.
- **Search and empty states**: with no cache the sheet shows the empty state with **Open game inventory** and a hidden list; with rows but no search/filter match it shows "No fish match these filters." and **Clear filters**, with the list hidden; clearing restores the rows and the previous grid/list layout. The clear × appears only with search text.
- **Rows and layout**: first page renders 80 rows, **Show 80 more** pages up to the existing 500-row cap; row click/checkbox and **Select visible** still select; selected count and coins update; Sell is disabled when nothing is selected or when the sell screen is not open; Move is disabled with the hint "Close the sell screen to move fish" when the sell screen is open. List/Grid and smart-sell picks/Clear work in both layouts.
- **Closing**: X, Escape (with no menu open) and backdrop close the sheet, reset selection and restore the inventory row's `aria-expanded=false`; Escape with a menu open only closes the menu.
- **Unchanged**: reader (`fishInventory`), bridge, quality/coin formulas, top-50 set, rule engine, batched move/sell and review/progress dialogs, pause guard, sort comparator and 500-row pagination logic were not changed.

## Verification and evidence

- Focused: `node --test tests/inventory-sheet.test.js tests/panel-render.test.js` → `inventory-sheet.test.js` 3/3, `panel-render.test.js` 84/84 (87/87 combined). New focused tests: Inventory/Aquarium tabs and Sell hidden on Aquarium (Move offered, hint shown, Sell never painted for an aquarium selection); sort select (value → name → weight) with direction button ↓/↑ and titles; Show more 80 → 160 → 165 rows, then hidden.
- Full: `A4_REQUIRE_TAGS=1 node --test` → 1228 tests, 1228 passed, 0 failed, 0 skipped; `npm run typecheck` exit 0; docs tests 7/7; `git diff --check` clean.
- Candidate: manifest check passes; validator `VALID` (candidate, 3 owners, 0 waivers); doctor exit 0 (`docs-drift OK(10/10)`, `state-freshness OK`); spec unchanged (52,008 bytes / `0de13d6a…`).
- Real Chromium (BrowserOS Neo) local harness, `http://127.0.0.1:8799/ux.html` with a mock 140-row sell-shack fixture:
  - 1170×874 viewport: sheet 760×720 at x205 y77; three menus display none, banner/empty none, hint visible "Close the sell screen to move fish"; 80 rows rendered; List/Grid buttons 28 px high.
  - Rarity menu opens display flex (162×226 at x218 y220); ticking Common filters rows 80 → 16 and the button reads "Rarity (1) ▾"; Quality click closes Rarity and opens Quality; outside click closes; Edit rules popover display flex, 185×118 at x767 y696, inside panel bounds (x205..965, y77..797).
  - Grid: 4 columns, cards 177×132, selection works (Sell enabled "Sell 1 selected…", Move disabled with sell screen open), pressed/aria-label correct; card click toggles and selected card highlights.
  - Search "zzzz": list display none, empty state "No fish match these filters." and Clear filters; clear × visible; Clear filters restores 80 rows and grid; X, Escape and backdrop close the sheet and reset row `aria-expanded`.
  - Tabs, sort and paging probe: Aquarium tab shows 9 aquarium rows and hides Sell; sort Value → Name gives "Tuna 7" first, direction ↓ → ↑ (title "Sort direction: ascending") gives "Anchovy 2" first; Show 51 more renders 131 rows and hides the button; Clear filters restores the grid rows.
  - 600×800 viewport: sheet 568×720, grid 3 columns, cards 173×132, `scrollWidth == clientWidth` on document and panel (no horizontal overflow).
- Live injected 3.9.132 (BrowserOS Neo, existing owner lofi.town tab, 2026-12-26, local CORS test server): injected without reload via a temporary open-shadow patch plus `(0,eval)` of the candidate script, then restored the original `attachShadow` (panel shadow root stays open until reload; Tampermonkey 3.9.131 is still what loads on reload). Reported `version 3.9.132`, `mounted:true`, `rows:26460` (26,388 inventory, 72 aquarium, 50 on display, 14,643 kept, 11,745 sellable), `ok:true`. Verified: all three menus display none, banner/empty state display none, 80 list rows with 80/80 sprites; Rarity opens (display flex, 8 options), ticking Common filters rows and reads "Rarity (1) ▾", Escape closes the menu and returns focus; Quality opens while Rarity stays hidden, outside click closes; Edit rules popover opens inside panel bounds (x767 y578, 185×118; panel x205..965 y77..797) and outside click closes; search "zzzz-no-such-fish" shows 0 rows, hidden list and "No fish match these filters." with Clear filters, which clears query and rarity filter and restores 80 rows; Grid has 4 columns (cards 177×132); first page 80 rows with **80/80 real fish sprites loaded, 0 failed, 0 placeholders** (later auto-load 240/240 loaded); selecting one grid card gives `Selected: 1 fish · 11,000 coins`, green card highlight, Sell button text "Sell 1 selected…" disabled, Move button "Move 1 to aquarium" enabled, and selection survives List↔Grid; X, Escape and backdrop close the sheet, reset selection and row state, keep layout grid on reopen. Sell and Move were never clicked. The sell screen closed during the swap (before: `gameOpen:true, sellOpen:true`; after: `gameOpen:false, sellOpen:false`); the game UI was not reopened. Limits: injection is temporary and not persistent after reload; 26k-row timing was not re-measured; no fish was moved or sold.

## Acceptance checklist

- [x] Closed Rarity/Quality menus, Edit rules popover, empty banner and empty state are hidden; menus can be closed by trigger, swap, outside click and Escape.
- [x] Rules popover stays inside the sheet; Edit `aria-expanded` stays in sync.
- [x] Escape closes a menu first with focus return; second Escape/X/backdrop close the sheet and reset selection.
- [x] Search clear shows only with text; no-results state hides the list and Clear filters restores rows.
- [x] Optional List/Grid view with default list, selection kept, layout kept across reopen, pressed state and aria-label; 4 columns at 1170×874, 3 at 600×800, no horizontal overflow.
- [x] Existing sheet actions verified: tabs, sort/direction, Show more and Aquarium Sell hidden in the Chromium probes and new jsdom panel tests; filters, selection, Sell/Move disabled states and hint in the fixture and focused tests; underlying reader/bridge/sell/move logic unchanged.
- [x] Live check of the 3.9.132 candidate on the owner's 26k-row tab via temporary injection: closed items hidden, menus/rules/filters, 80/80 real grid sprites, selection, X/Escape/backdrop close; no move or sell; sell screen closed during swap; injection not persistent after reload; 26k-row timing not re-measured.
- [x] Candidate prep: 3.9.131 manifest archived unchanged, 3.9.132 candidate manifest/release note, version bump, deterministic build, spec unchanged, no tag/release/publish.
- [x] Draft PR #42 opened with the code, tests, candidate and docs (https://github.com/lowqualityloey/lofitown-autofishing/pull/42); CI run `51897767273` green for code+tests (`test`, `typecheck`; `release` skipped on PR, expected for a candidate); live/test/docs follow-up CI verified at handoff after push.
