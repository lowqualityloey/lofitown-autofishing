# Review — Fish inventory smart-sell rules, filter-aware picks, Select visible clarity and filled icons (2026-12-26)

- **Status**: 3.9.133 published 2026-12-26 (tag `v3.9.133` → `fddc14c`; CI `51934026469` green; source/mirror 1,446,097 / `c07fb9e9…`; release.js --check 0; fresh-profile PASS 12.7 s); live ego(lite) check PASS 2026-12-26; base 3.9.132 published 2026-12-26.
- **Task**: `docs/tasks/TASK-2026-12-26-fish-inventory-sell-rules.md`.
- **Publication Plan**: `docs/releases/3.9.133-publication-plan.md` (executed — published 2026-12-26).
- **Specification**: `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` unchanged (52,008 bytes / `0de13d6a…`); owner follow-up deviation disclosed below.

## Findings and root cause

| Report | Root cause | Fix |
| :--- | :--- | :--- |
| "I wanted to sell fish with these filter option selected but I'm worried if Shiny will be included." | Smart-sell picks ignored the current filters/search and applied the old global Fine/Decent quality gate: Common/Uncommon Pristine/Impressive were kept, while Rare Impressive was not sellable. | `analyze()`/`smartSellPlan()` share `qualityKeptFor()`: Common/Uncommon sell any known quality; Rare keeps Pristine and Exquisite; other rarities keep `protectQualities`. Smart-sell picks intersects cached plan picks with current filtered rows. Shiny stays protected by default. |
| "Why does Select visible not work, is this select all visible?" | In the Shiny-only or kept-only screenshot every visible row was protected, and the checkbox had no count or explanation; its label was a bare text node. | Label becomes `Select visible (N)` with N unprotected rows on the rendered page; disabled at 0; title and `aria-label` explain that Shiny and other kept fish stay unselected. Shared `invSelectableVisible()`/`invSyncSelectVisible()` removes duplicated counting logic. |
| "Make it filled icons being used not unfilled." | Inventory sheet used the same outline Lucide icons as the rest of the panel. | `UI_FILLED_ICONS` Material Icons (Apache-2.0) map in `panel.js`; `uiIcon(..., true)` adds `.fill`; `.msi.fill{fill:currentColor;stroke:none}`. Sheet and panel inventory row use filled icons; other panel icons stay outline; attribution added to `THIRD_PARTY_NOTICES.md`. Missing filled names now fall back to outline without a misleading `.fill` class. |
| Rule toggles applied after filter checks | Existing rule checkboxes only changed `invOverrides` and rendered; analyzed rows, plan and Select visible could lag up to 500 ms until the next tick. | `invSetRuleOverride()` applies the toggle, re-runs `invRefreshData()`, prunes selection and renders immediately. When Allow Shiny is on, banners/tooltips warn explicitly; Select visible uses shared `invSelectablePageRows()`. |

## Behavior after the change

| Case | Result |
| :--- | :--- |
| No filters, default rules | Picks Common/Uncommon any known quality and Rare Impressive/Fine/Decent; keeps Rare Pristine/Exquisite, Shiny, Shards, aquarium, sold, Epic+, Legendary+ and best copy per species. |
| Rarity Common/Uncommon/Rare + all six qualities (screenshot 1) | Picks only unprotected Common/Uncommon any quality and Rare Impressive/Fine/Decent; Rare Pristine/Exquisite stay kept; Shiny stays out. Banner counts picks from current filters. |
| Shiny toggle only (screenshot 2) | 0 visible rows are selectable; `Select visible (0)` is disabled with a no-selectable tooltip; Smart-sell picks selects 0 and shows a warning banner that no picks match and Shiny/kept fish stay unselected. |
| Rare + Pristine/Exquisite only | 0 smart-sell picks; warning banner; Select visible (0). |
| Rare + all qualities, including Unknown | Only Rare Impressive/Fine/Decent are picked (3 in the fixture); Pristine, Exquisite, best copy and Shiny stay unselected. |
| Allow Shiny checked in Edit rules, Shiny-only filter (unit fixture) | In the jsdom fixture, rows re-analyze immediately; the two unprotected Shiny rows become selectable (`Select visible (2)`), Smart-sell picks selects them, and the banner warns `Allow Shiny is on; review Shiny fish before selling.` The Rare Exquisite Shiny stays kept. Unchecking Allow Shiny immediately returns to 0 picks and `Select visible (0)`. |
| Keep/Select visible normal view | Label counts unprotected rendered rows; protected rows are skipped; checkbox shows checked/indeterminate based on unprotected page rows. |
| Icon rendering | All sheet SVGs carry `.msi.fill` and a non-empty shape; `data-icon` names unchanged; icons outside the sheet keep outline styling (tested on `.ver svg.msi`). |

## Live ego(lite) evidence (2026-12-26)

- Loaded the exact `dist/autofish.user.js` 3.9.133 into the owner's open lofi.town tab in ego(lite) after unmounting installed 3.9.132 and resetting `__autofishInstalled`; Tampermonkey was unchanged. Candidate 3.9.133 remained mounted until the next reload; sell screen was not opened; no fish were sold or moved; coins stayed 854,034.
- Cached inventory in the sheet: 26,465 records (14,645 fish, 72 aquarium, 50 displayed, 4,647 kept, 9,998 sellable).
- Shiny filter: 25 rows, all Shiny/kept; `Select visible (0)` disabled; title/aria `No selectable fish shown: Shiny and other kept fish stay unselected`; Smart-sell picks selected 0 and warned `No smart-sell picks match the current filters. Shiny fish and kept fish stay unselected.`
- Rare + Pristine/Exquisite: Rarity (1), Quality (2); all rows kept; `Select visible (0)` disabled; Smart-sell picks selected 0 with the warning banner.
- Rare + all six qualities: Smart-sell picks selected 615 fish / 42,166 coins; on the first 80-row page, all 79 unprotected selected rows were Rare Impressive and one unselected Rare Exquisite stayed kept. Rare Fine rows were 2 Shiny + 1 best-copy kept; Rare Decent rows were 2 Shiny kept, so no unprotected Rare Fine/Decent row existed live with Allow Shiny off.
- Allow Shiny on in the Shiny-only view: `Select visible (23)` enabled; tooltip `Select 23 unprotected fish shown on this page. Kept fish stay unselected`; Smart-sell picks selected 23 Shiny / 33,550 coins; banner `Selected 23 smart-sell picks from the current filters. Allow Shiny is on; review Shiny fish before selling.`; 2 Shiny stayed kept (Christmas Exquisite, Epic Impressive). Unchecking Allow Shiny restored the rules line, `Select visible (0)` and 0 picks at once; the 23 checked rows stayed checked until Smart-sell picks/Clear was clicked.
- Icons: all 24 sheet SVGs had `.msi.fill`, non-empty shapes, stable `data-icon`, computed `stroke: none` and solid fill; the panel card's 18 icons kept only the inventory row fish and `chevron_right` filled; the other 16 stayed outline.
- Final page state: version 3.9.133, `running:false`, sheet open, selected 0, banner empty, no filters, sort Value descending, Allow Shiny off, `lastJob:null`. Live-check temp files and generated exports were removed; no project files changed by the live check.

## Tests and evidence

- `node --test tests/game-inventory.test.js tests/inventory-sheet.test.js tests/panel-render.test.js` → 104 tests, 104 passed, 0 failed (2026-12-26).
- `tests/game-inventory.test.js` adds rarity-aware quality gates and a rewritten smart-sell plan test using real module logic with a fixture catalogue that includes Rare Shrimp.
- `tests/panel-render.test.js` uses the real `GameInventory` module and real `Ledger` species catalogue with Common/Uncommon/Rare/Epic/Legendary fixtures; covers exact pick keys, banners, labels/disabled/title state, Allow Shiny on/off immediate refresh, the rule-cache test asserting synchronous re-analysis and no extra plan rebuild on the next tick, and filled icon CSS/class assertions.
- Build: two builds same bytes/hash **1,446,097 / `c07fb9e95ff1a5190bbcfcc742b4f466ea261c83281de6ea797b37cf8c584975`**; `node --check` passes.
- Full suite: `A4_REQUIRE_TAGS=1 node --test` → 1232 tests, 1232 passed, 0 failed, 0 skipped; `npm run typecheck` exit 0; docs tests pass in the full suite; validator `VALID` (published, 3 owners, 3 waivers deferred to 3.9.134); `check-release-manifest.js --mirror` verified; release-commit CI `51934026469` green (test, typecheck, release); `git diff --check` clean; spec unchanged (52,008 bytes / `0de13d6a…`).
- Live ego(lite): PASS 2026-12-26 (cached inventory 26,465 records; Shiny/Rare filters, Allow Shiny, 24 filled sheet icons; sell screen not opened; no sell/move). Publication plan executed — published 2026-12-26: `docs/releases/3.9.133-publication-plan.md`.

## Deviations and limits

- The spec's old global Fine/Decent sellable-quality rule is superseded per the owner's new rules; the spec file is unchanged. Smart-sell picks also now respects current filters/search (plan stays cached; intersection happens on click). Select visible still selects only the rendered page (up to 80 rows per page, 500 cap), now labelled "Select visible (N)" and explained in the tooltip.
- Live check limits: temporary injection of exact dist 3.9.133 into the owner's open lofi.town tab (Tampermonkey unchanged; not an install or fresh-profile check); cached inventory 26,465 records; first 80-row page inspected for Rare + all qualities; sell screen not opened; no fish sold or moved (coins 854,034 unchanged). Rare Fine/Decent rows in that live account were kept by Shiny/best-copy/Shiny protections, so unprotected Rare Fine/Decent rows were covered by unit tests only. No 500-fish batch, sell review, move or 26k timing re-measure ran live in this check.
- No performance regression work was needed: caches and plan keys are unchanged; the new click path does one cached filter lookup and one linear intersection.
