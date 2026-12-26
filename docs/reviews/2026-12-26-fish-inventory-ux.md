# Review — fish inventory sheet UX fix and List/Grid view (2026-12-26)

- **Task**: `TASK-2026-12-26-fish-inventory-ux` (L2 follow-up, `pk:auto until pr`; draft PR only)
- **Spec**: `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` (approved, unchanged, 52,008 bytes / `0de13d6a…`); owner follow-up request of 2026-12-26 adds the optional grid view.
- **Branch / PR**: `freebuff/fish-inventory-ux-grid` → draft PR #42 (https://github.com/lowqualityloey/lofitown-autofishing/pull/42); CI run `51895715255` green (`test`, `typecheck`; `release` skipped on PR, expected for a candidate); closure follow-up CI verified at handoff.
- **Version**: 3.9.132 candidate, unreleased; base 3.9.131 published 2026-12-26 (`v3.9.131` → `e788b58`; CI `51888351370`).
- **Code commit**: `86904f10d2a73541c91fa64b628bae64bd1ab7ed`; build 1,419,816 bytes / `f4b023b65d26268de9f2ae538f19ed993c3901e621aa047648ad7a44d359f646` (two builds identical; `node --check` passes).

## What was wrong

On v3.9.131, opening Fish inventory in BrowserOS Neo at Marlin's sell shack showed Rarity, Quality and Edit rules all open over the list, a blank banner bar, and the "No fish loaded yet" empty state under the loaded rows. The menus could not be dismissed. In `src/inventory-sheet.js` the module CSS rules for `.inv-banner`, `.inv-empty`, `.inv-menu` and the rules popover set display/layout after the shared `.hide{display:none}` with the same specificity, so `.hide` lost. Adding `.hide` in JS did nothing visually, and the overlays covered the rows and caught clicks.

## Behavior review before and after

| Control / behavior | Before (v3.9.131) | After (candidate 3.9.132) | Evidence |
| :--- | :--- | :--- | :--- |
| Rarity menu | Painted open over rows at all times; could not close | Hidden until click; opens with checkbox list; count shown in trigger ("Rarity (1) ▾"); closes on trigger, outside click or Escape | Chromium fixture, jsdom test |
| Quality menu | Painted open together with Rarity | Only one menu open at a time; clicking Quality closes Rarity and opens Quality | Chromium fixture, jsdom test |
| Edit rules popover | Always open; lower-right popover overflowed the sheet | Hidden until Edit; opens upward inside panel bounds (185×118 at x767 y696; panel x205..965 y77..797); `aria-expanded` follows state | Chromium fixture, jsdom test, CSS test |
| Empty banner | Blank bar always shown under header | Hidden when banner text is empty | Chromium fixture, jsdom test |
| Empty state | "No fish loaded yet" + Open game inventory shown while rows were loaded | Hidden when the view has rows; shown with Open game inventory only when there is no cache; no-match search shows "No fish match these filters." and Clear filters with the list hidden | Chromium fixture, jsdom test |
| Search clear × | Kept its slot/behavior regardless of query | Hidden when query is empty; shown with text; clears search | Chromium fixture, jsdom test |
| Escape / focus | Escape closed the sheet even with a menu open; rules trigger lost expanded state | First Escape closes the open menu and returns focus to its trigger; second Escape closes the sheet; X/backdrop close and restore the inventory row `aria-expanded=false` | Chromium fixture, jsdom test |
| Layout | List only | List/Grid switch (28 px buttons, `aria-pressed`, `title`); default list stays; grid 4 columns at 1170×874 (177×132 cards), 3 at 600×800 (173×132), no horizontal overflow; fish sprite area 48 px, checkbox top-right, name + Kept badges with `title`, meta 11 px; selected card highlighted | Chromium fixture at both sizes, jsdom test, CSS test |
| Selection and actions | Select via row/checkbox, Select visible, smart-sell picks, Sell/Move gating | Same in both layouts; selection kept across List/Grid switch; layout kept for the panel lifetime and reset on reload; sheet close clears selection; Sell disabled with 0 selected or sell screen closed; Move disabled with "Close the sell screen to move fish" while the sell screen is open | Chromium fixture, jsdom test |
| Filters, tabs, sort, paging | Active but visually buried under overlays | Search, Inventory/Aquarium tabs, Shiny/Shards/Kept, sort + direction, page size 80 with Show 80 more to the 500-row cap, and filters combine as before | Chromium fixture, jsdom test, existing logic tests |
| Reader / bridge / formulas / batched move-sell | Unchanged | Unchanged in this follow-up: `src/game-inventory.js`, `src/game-inventory-bridge.js`, formula, rule engine, review/progress dialogs and pause guard untouched | `git diff` scope |

## Verification

- Focused: `node --test tests/inventory-sheet.test.js tests/panel-render.test.js` → 3/3 and 81/81 (84/84 combined); the second panel test asserts the no-results empty state, hidden list, Clear filters button and restored rows/layout.
- Full: `A4_REQUIRE_TAGS=1 node --test` → 1225 tests, 1225 passed, 0 failed, 0 skipped; typecheck exit 0; docs tests 7/7; `git diff --check` clean.
- Candidate: manifest check passes; validator `VALID` (candidate, 3 owners, 0 waivers); doctor exit 0 (`docs-drift OK(10/10)`, `state-freshness OK`); spec unchanged (52,008 bytes / `0de13d6a…`).
- Real Chromium via BrowserOS Neo, local harness with a 140-row sell-shack fixture at 1170×874: sheet 760×720; 80 rows rendered; Common filter → 16 rows; quality swap; outside click; rules popover inside bounds; grid 4 columns 177×132; select one row → Sell "Sell 1 selected…", Move disabled; search nonsense hides list and shows Clear filters; Clear filters restores 80 rows; X, Escape, backdrop close. At 600×800: 568×720 sheet, 3 grid columns, no document or panel horizontal overflow. Additional Chromium probe: Aquarium tab (9 rows, Sell disabled); sort Value → Name desc first row "Tuna 7", direction ↑ first row "Anchovy 2" (title "Sort direction: ascending"); Show 51 more rendered 131 rows and hid the button; a second audit probe also exercised inside-label menu clicks and confirmed the tab, sort, paging and Clear filters flows.
- Live tab: reproduced the old overlays on the owner's 3.9.131 tab in BrowserOS Neo before the fix. The tab was reloaded during testing to recover a hung injection, later reconnected on the old 3.9.131 sheet (26,460 rows, sell screen open), and the new build was not injected, so it was **not** clicked on live 26k-row data. No move or sell ran.

## Deviations and limits (disclosed)

1. **Grid view is new scope**: the approved 3.9.131 spec describes hybrid list rows only. The owner requested an optional grid view on 2026-12-26; it is added as a non-default layout without editing the approved spec. List stays the default.
2. **Layout preference is in memory only**: List/Grid survives closing and reopening the sheet, not a page reload; no setting/storage schema was added.
3. **Escape layering**: the first Escape now closes an open menu instead of the whole sheet; documented in the task as a UX refinement.
4. **Live click test not run**: the owner's game tab lost its server connection during BrowserOS testing. The fixed build was verified in a real Chromium render with a mock fixture and in jsdom, not on the live 26,460-row sheet. 26k-row rendering performance was not re-measured; the 80-row pagination and caches are unchanged.
5. **Moves and sells not run** in this follow-up; those code paths are unchanged.
6. **Old feature records**: the 2026-12-25 task/review notes said the sheet UI had no automated panel test. `tests/panel-render.test.js` now covers sheet open, row render, closed overlays, menus, search clear, no-results empty state with Clear filters, and List/Grid selection. The old live-manual limits (500-fish batch, full sale, hand clicks) still stand.

## Scorecard

| Area | Result |
| :--- | :--- |
| Root cause fixed (closed overlays stay hidden) | pass — CSS scope + jsdom + Chromium |
| Menu open/swap/outside/Escape/focus + aria-expanded | pass — Chromium + jsdom |
| Rules popover inside sheet | pass — measured within panel bounds |
| Search clear + no-results empty state + Clear filters | pass — Chromium + jsdom |
| List/Grid view, selection, layout persistence, responsive card counts | pass — Chromium 1170×874 and 600×800, jsdom |
| Sheet close paths reset state | pass — Chromium fixture |
| Existing reader/bridge/sell/move behavior | unchanged, not rerun live |
| Full checks | 1225/1225 tests, typecheck 0, docs 7/7, validator candidate VALID, manifest check, doctor 0, diff check clean |
| PR #42 CI | run `51895715255` green (`test`, `typecheck`; `release` skipped on PR, expected for candidate); closure follow-up commit CI verified at handoff |
| Live candidate on owner's 26k-row account | not run — live tab reconnected on old 3.9.131 sheet; new build not injected |
| Review state | draft PR only; no merge, tag, release or publish |
