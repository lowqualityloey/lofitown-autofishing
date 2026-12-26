# Review — fish inventory window, aquarium moves and smart sell (2026-12-25)

- **Task**: `TASK-2026-12-25-fish-inventory-and-smart-sell` (L2, `pk:auto --until pr`)
- **Spec**: `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` (approved, unchanged)
- **Branch / PR**: `freebuff/pull-main-and-upgrade-prompkit-os` → PR #41 merged into `main` as `3e5ae24` (2026-12-26)
- **Version**: 3.9.131, published 2026-12-26 (tag `v3.9.131` → `e788b58`; CI `51888351370`).

## What was built

- **M1** `src/game-inventory.js`: read-only cache reader (`["fishInventory", uid]` only, single-account scope,
  `MAX_ROWS = 50000`), normalization, quality/coin/shard formulas, top-50 on-display set, rule engine and
  protected reasons, `smartSellPlan`, filters, sorts and the `gameOrder` comparator. No fetch, token or storage.
- **M2** Guard: `F.gameInventoryOpen()` probe, `gameInventory` status fact in all six builders, `'game-inventory'`
  retryable pause reason in `session.js`, panel copy and hold handling.
- **M3** Panel: `Fish inventory` row after `Catch history`, `.inv-sheet` overlay (search, tabs, rarity/quality
  filters, Shiny/Shards/Kept toggles, sort and direction, rules popover, paged 500-cap list, selection,
  smart-sell picks, move/sell review dialogs with the required Shiny tick, Esc/focus trap).
- **M4** `src/game-inventory-bridge.js`: open with `I`, tab switch, sort/filter restore, order/label/price/precheck
  gates, single tile+action click per fish, cache polling, 429/timeout/partial reporting, close only a grid it
  opened; wired to the footer actions.
- **Batch progress + Cancel (2026-12-25 follow-up)**: `applyBatched` takes `io.onProgress` and
  `io.shouldCancel`; batched runs keep the sheet open with a `.inv-progress-card` (title, batch line, bar, note,
  Cancel). Cancel stops between batches only (the running batch finishes and is verified); pre-first-batch
  cancel aborts `cancelled`; partial results keep `lastErrorCode: 'cancelled'` and add `You cancelled the rest.`

## Deviations from the spec (disclosed)

1. `MAX_ROWS` raised from 20,000 to 50,000: the live account held 26,398 fish (26,326 inventory), so the 20k cap
   would drop rows on the owner's real account.
2. Default sort mode is `date` (game `md()`), not alphabetical asc.
3. Live tile labels carry the raw stored species name even for Shiny fish (`Select The Largest Mouth Bass`);
   the Shiny/Golden prefix is applied only by the action-button display-name helper. The bridge order check
   compares tile labels to raw names (live 26,326/26,326 match; with prefixes 26 mismatches).
4. The sell grid label `aria-label="Sell fish inventory"` sits on the grid div `#fishing-inventory-grid`; the
   inner `ul` is `Fish inventory`.
5. Single-target move label uses the game display alias (Pharaoh, Shiny/Golden prefixes).
6. `allowRarities` override is wired through `rulesFromOverrides` so the Epic override stays fail-closed.
7. Guard/status fact field is `gameInventory`; probe `F.gameInventoryOpen()`.
8. Panel row sits after `Catch history` so the existing Trophy→Species→Catch-history DOM-order test stays valid.
9. The inventory note is folded into `playerNote` to keep the existing note chain exact.
10. Bridge has extra local codes `bad-job`, `unknown-target`, `target-sold`, `wrong-side`, `stale-target`,
    `malformed`, `error`, `no-snapshot`, `wrong-tab` beside the spec 5.6 codes.
11. `applyBatched` (2026-12-25 follow-up): selections over 500 ids are split into sequential jobs of up to
    500 (total cap 50,000); the run stops at the first batch that is not `done`; the review dialog shows the
    batch count; after a sale the bridge waits up to 1.5 s (poll-interval steps) for the game tile list to match the cache.
12. Batch progress and Cancel (2026-12-25 follow-up): batched runs show a progress card with `onProgress`
    events before batch 1 and after each batch, and a Cancel button checked before each batch; Cancel stops
    after the running batch, which finishes and is verified. Cancel before batch 1 is a bridge-API-only path
    (the panel enters batch 1 synchronously). A Cancel click moves focus to the progress card; Esc is blocked
    while it is open; unmounting cancels before the next batch. The review batch note adds `You can watch
    progress and cancel between batches.` Single-batch jobs keep the hide-sheet flow.

## Evidence

- New tests: `tests/game-inventory.test.js` 11/11, `tests/game-inventory-bridge.test.js` 15/15; session guard
  test added in `tests/session.test.js` (game inventory pauses with retryable `game-inventory`).
- Focused suites earlier in the work: `panel`, `panel-render`, `profile-guard`, `session` 298/298.
- `node --test` full: first run 1203 tests, 1201 pass, 2 fail. Both failures were pre-existing governance
  checks on untouched files (workflow/validator CRLF drift in this Windows checkout); after the CRLF
  normalization in the candidate prep below: 1204 tests, 1204 pass, 0 fail.
- `tsc --noEmit` clean; `node build-userscript.js` 1,384,093 bytes; `tests/docs.test.js` 4/4;
  `check-doctor.sh` exit 0 (state near-guard WARN); `git diff --check` clean.
- Live gate (ego lite, owner's lofi.town tab, runtime-injected modules, no reload, page left open):
  - reader: ok, 26,398 fish (26,326 inventory, 72 aquarium, 50 on-display, 0 sold/unknown), 0 skipped.
  - analyze + smart sell: 14,600 kept; plan 11,726 fish / 214,205 coins; no protected or ineligible picks.
  - game order: 26,326 tiles = 26,326 predicted, 0 mismatches (`money desc` prefs read from the game).
  - sell gate with no sell screen: aborted `sell-screen-closed`, 0 done, no input sent.
  - move: Leech (Common/Decent, 4 coins, unprotected) moved in (`done`, cache `isInAquarium: true`), then
    moved back (`done`, `isInAquarium: false`, aquarium count 72, sold 0, weight unchanged); the player's open
    grid stayed open (`opened: false`).
  - Cleanup: injected globals removed; Town Almanac modal closed; owner Page left open.
- Not live-tested: the panel sheet UI (row, overlay, filters, review dialogs, Shiny tick) was not clicked
  through on the owner's live tab (the installed 3.9.130 script was not reloaded, to keep their session), and
  a live sale from an open sell screen was not run (none open; AutoFish never walks). The sheet UI has no
  automated test; the bridge and pure-module paths are covered by the jsdom/unit tests.

## Audit follow-up (2026-12-25)

A fresh-eyes audit found three must-fix items and one honesty gap, all fixed before hand-off:

1. `openGameInventory` used `button[aria-label="Inventory"]` and could record a player-opened Town Almanac
   dialog as AutoFish-opened, so cleanup closed it. Now an open visible dialog gets its real
   `#fishing-inventory-tab` clicked (never the hotkey, never closed, `opened: false`); the hotkey is sent only
   when no dialog is open. New jsdom test covers overview page → move-in.
2. Aquarium view ignored the open sell screen when disabling Move; Move is now disabled (and the hint shown)
   in both views while the sell screen is open.
3. The misleading stale-price test block was removed; the finite wrong-price case is the `sellPriceOverride`
   test.
4. AC-01/02/03/07/09 in the Task Record are marked partial: the panel sheet UI has no automated test and was
   not clicked live. `no-snapshot` and `wrong-tab` were added to the extra-codes disclosure.

Left as follow-up (not blocking review): pull the sheet state/render out of `panel.js` into a UMD module and
remove duplicated helper code across the two new modules.

## Candidate prep after the failing PR check (2026-12-25)

PR #41 CI run `51846887776` failed the `test` job at "Manifest matches package.json and the committed build":
the draft rebuilt dist while package.json stayed at 3.9.130, and the published 3.9.130 manifest pins the
1,247,703 / `d579375d…` release asset. Resolved with the repo's candidate-prep pattern: 3.9.130 manifest
archived unchanged, new `docs/releases/3.9.131.json` (`status: candidate`) and `3.9.131.md`, version bumped
to 3.9.131, dist rebuilt **1,384,093 bytes / `05bc9a8e…`**. Local Windows-CRLF failures in
`tests/ci-release-status.test.js`, `tests/docs.test.js` and `tests/vendor-drift.test.js` were fixed by
normalizing CRLF before matching/hashing (no assertion weakened). No merge, tag, release or publish.

**Live sheet check after candidate prep (ego lite, owner's `p1` tab):** the 3.9.131 build was injected
into the live tab (old 3.9.130 stopped with `unmount`/`stop`); the new panel mounted (`version 3.9.131`,
idle) and `__panel.openInventory()` opened the sheet on real data: `26,392 fish · 72 in aquarium ·
50 on display · 14,641 kept by rules · 11,751 sellable`, rows with sprites/rarity/quality/weight/coins/
date and Shiny/Kept badges, `Show 80 more`, disabled Move/Sell at 0 selected and the sell-screen hint.
Filters, selection, review dialogs and a sale were not clicked live. Tampermonkey's update page
(`v3.9.130 → v3.9.131`) is open in ego lite; its **Update** button needs one owner click to persist
the script across reloads (the runtime panel is active now). An audit of these status records found stale lines
(full-suite failures, "version stays 3.9.130", sheet never seen live); they were reconciled in the task record,
this review, docs/README and STATE §7 with no code change.

## Live-sell follow-up (2026-12-25)

The owner reported `The action has no valid fish to work on.` when selling 11,751 smart-sell picks with the
sell screen open. Live `lastJob` showed `bad-job`: `invRunJob` sent all 11,751 ids to `Bridge.apply`, whose
single-job cap is `MAX_JOB_IDS = 500`. Fix: `Bridge.applyBatched` runs selections up to 50,000 ids as
sequential verified jobs of ≤500 and stops at the first batch that is not `done` (reporting its code as
`lastErrorCode`); `apply` waits up to 1.5 s in poll-interval steps for the game tile list to catch up with the
cache after a sale; selection verification uses the same 1.5 s budget; partial results report coins for sold
fish only and keep the failing batch cause; sell `done` reports `coins`; the review dialogs show the batch
count for selections over 500. Tests: bridge 19/19 (1,200-fish 500+500+200 run that stops on a failed
second batch; 600-fish partial first batch with sold-only coins and the rate-limit cause; partial sell coins;
deterministic tile-list lag); full suite 1208/1208; build **1,392,621 bytes / `b066a712…`**.

Live check in ego lite on the owner's `p1` tab (sell screen open, 26,392 tiles), using a script-driven test
copy with an open shadow root: the 11,751-pick review read `Sell 11751 fish for about 214,693 coins?` with
`Runs in 24 batches of up to 500 fish. AutoFish stops if a batch does not complete.` and Cancel kept the
selection. A 2-Anchovy sale through review and Confirm finished `done` with banner `Sold 2 fish for 8 coins.`
(26,392 → 26,390 tiles). With batch size forced to 1 for the test copy, the first 2-batch run sold batch 1
then failed batch 2 with `list-mismatch` because the sold tile was still listed; after the list-lag wait was
added, the rerun sold 2 fish in 2 batches (`batchesDone: 2`, 8 coins, 26,389 → 26,387 tiles). In total 5
cheap Anchovy (4 coins each) were sold on the owner's account. No script errors in the tested flows; one ego
evaluate call timed out while a main-frame navigation was pending, but the page stayed on the same document
and the sale completed. Not done: the full 11,751-pick sale, hand clicks on sheet controls, and the
Tampermonkey Update click. AC-07 and AC-14 stay partial; the sheet UI still has no automated panel test.

**Audit follow-up (same day, after commit `49e900e`):** the single audit pass found and these were fixed: a
partial batch reported coins for all selected fish (now only `doneIds`); a batched run stopping on a partial
batch lost the cause and the partial banner gave no reason (`lastErrorCode` plus `BATCH_STOP_COPY` cause-only
text; unreachable rate-limit branch removed); `batchesDone` is documented and tested as fully completed
batches only; the lag test is deterministic and the waits use the configured poll interval. Left open: no
progress/cancel UI for long batched runs; a real 500-fish batch and the full 11,751-pick sale were not run.

**Batch progress + Cancel follow-up (2026-12-25, after commit `628888d`):** `applyBatched` now emits
`onProgress` before batch 1 and after each batch and checks `shouldCancel` before each batch; batched runs
show a `.inv-progress-card` in the sheet with Cancel, which stops after the running batch (partial result
keeps `lastErrorCode: 'cancelled'` and the banner adds `You cancelled the rest.`; pre-first-batch cancel is
`aborted`/`cancelled` on the bridge API only). Review batch note adds `You can watch progress and cancel between batches.`
Evidence: `tests/game-inventory-bridge.test.js` 21/21 (two new progress/cancel tests + move-in cancel);
`tests/panel-render.test.js` 74/74 incl. three new progress/Cancel tests (batched sell, batched move with
focus + unmount, single-batch no card; focused panel-render + bridge 95/95); full `node --test` **1213/1213**;
`tsc --noEmit` clean; deterministic build **1,400,403 bytes / `54276de8…`**; docs 7/7; doctor exit 0 (state
6000 guard); manifest consistent; `git diff --check` clean. Live (ego lite, owner's `p1` sell screen, script-driven open-shadow test
copy with `MAX_JOB_IDS` forced to 1): 3 Anchovy review `Sell 3 fish for about 12 coins?` with `Runs in 3
batches of up to 1 fish…`; Confirm showed `Selling fish…` / `Starting batch 1 of 3 · 0 of 3 fish`; Cancel
showed `Cancelling after this batch…`, `cancelling: true`; batch 1 sold 1 Anchovy (4 coins), then stopped:
`Sold 1 of 3 fish · 1 of 3 batches done · 4 coins`, banner `Sold 1 of 3 fish. 2 did not sell. You cancelled
the rest.`, `lastJob` partial / `done: 1` / `failed: 2` / `batchesDone: 1` / `batchCount: 3` /
`lastErrorCode: 'cancelled'`, card removed and sheet visible. 6 cheap Anchovy sold in total. An earlier
forced attempt hit a frozen game UI (`selection-failed`, 0 sold) and was rerun after reopening the game.
Still not done: a real 500-fish batch, the full 11,751-pick sale and hand-clicked controls.

**Audit follow-up (same day, after commit `2a33b41`):** the single audit pass found two real fixes and doc
gaps, all fixed: a disabled Cancel button lost keyboard focus to the page body (now `invCancelJob` focuses the
progress card, tested); `unmount` cleared the cancel flag and let the job continue (now it sets the flag so
the job stops before the next batch, tested); the always-0/false `failed`/`cancelled` progress fields were
dropped; docs were corrected (pre-first-batch cancel is a bridge-API-only path; focus/keyboard claim matches
the tested behavior); two panel tests were added for a batched move and a single-batch sell.

## Wave 1 follow-up: module split and 26,000-row performance (2026-12-25)

The fish inventory sheet, review/progress overlays, 500 ms timer and keyboard handling moved from `panel.js` into the UMD module `src/inventory-sheet.js` (`AutoFishInventorySheet`), loaded by the userscript build and served in the assembled core so the bookmarklet loader gets it too. The panel keeps only its row insertion point, appends the module's sheet, forwards the guard-close hook and disposes the instance on unmount; if the module is absent (an older core already on the page) the panel still mounts and omits the inventory row/sheet instead of throwing. DOM classes/text and `window.__panel` inventory APIs are unchanged. The 26,000-row list now caches view rows, the filtered/sorted list, selected rows and the smart-sell plan by data version, filter/sort state, selection version and rules key; summary counts are computed during refresh and reused. Unchanged 500 ms ticks still read/analyze the game snapshot but skip filter/sort/plan, summary scans and selected-row scans; a changed snapshot (including same-counts field changes detected by `invSameRows`), rule override, filter, sort or selection invalidates the affected cache. Evidence: panel-render 79/79 incl. a 26,000-row call-count test, rule/filter invalidation, same-counts snapshot change with selection prune, select-visible/clear/close flow, and missing-module mount; new `tests/inventory-sheet.test.js` 3/3; full `node --test` **1221/1221**; `tsc --noEmit` clean; deterministic build **1,410,370 bytes / `c2b0d318…`** twice; docs 7/7; manifest consistent; doctor 0; validator VALID. Node data-path benchmark (real `GameInventory` + `Ledger`, 26,000 synthetic fish, median of 5–9 runs): unchanged-tick data work 35.6 → 15.0 ms (old chrome 22.0 ms → `invSameRows` 1.4 ms; analyze 13.4 ms unchanged), search 52.1 → 30.1 ms, select-visible/row-toggle data work 52.1 ms → cached reuse (~0 ms; DOM work unchanged). Live (ego lite, `p1`): final real build injected, sheet open on 26,459 real rows, `openInventory()` 205.3 ms, 80 rows rendered, still open/ok after ticks; controls not clicked. No spec, storage key or behavior change.

**Wave 1 audit follow-up (after commit `f8b53dc`):** fixed the same-counts stale-cache case with `invSameRows` field equality; added tests for same-counts snapshot changes, select-visible/clear/close selection flows and mounting without the module; made a missing `AutoFishInventorySheet` non-fatal in `panel.js`; consolidated selection bumps behind `invTouchSelection`, added an empty-selection fast path and shared `PAGE`/`CAP` constants, removed unused module exports/vars (`Inv` in `invRenderRows`, unused `viewRows`, `invBanner = invBanner`), and recorded the benchmark above.

**Stateless readCache normalization follow-up (2026-12-26):** live profiling on `p1` (26,459 rows) found `readCache` 12.1 ms and normalize 11.5–14.2 ms; ISO `Date.parse` alone was 7.1 ms. `src/game-inventory.js` now parses canonical `YYYY-MM-DDTHH:mm:ss.sssZ` timestamps with a stateless strict fast path (civil-date arithmetic matching `Date.parse`; any other string falls back to `Date.parse`), reuses one query-cache scan for scopes and inventory (`collectScopesFromQueries`), skips name slicing under 80 chars and uses `Number.isFinite` (numeric createdAt included). No cache or state was added; the reader still reads and normalizes fresh every tick. Evidence: `tests/game-inventory.test.js` 13/13 with a createdAt fast-parse/fallback test plus a 360-case year/month/day sweep, full `node --test` **1223/1223**, typecheck clean, deterministic build **1,415,576 bytes / `5b4698a5…`** twice; live final build (2 runs) normalize 6.3–6.8 ms (6.1–9.7), readCache 6.5 ms (6.1–9.1), full path 7.6–8.5 ms (was 12.7 ms), cached analyze 0.8–1.3 ms; instrumented ticks read 6.2–7.1 ms and analyze 1.1–2.3 ms; `openInventory()` 80.1 ms (was 117.8 ms); sheet open/ok on 26,459 rows.

**Analyze memo follow-up (2026-12-26):** live profiling on `p1` (26,459 real rows) split the unchanged 500 ms tick into `readCache` 12.1 ms (normalize 11.5 ms) and `analyze` 14.1 ms, full read+analyze data path 28.8 ms. `analyze` now accepts an optional caller-owned `memo` object owned by the sheet instance (cleared on dispose; no module-global cache) and reuses its last rows only when all fish fields compared against those rows, normalized rules and ledger identity are equal (exact, NaN-safe; in-place mutations, rule changes and new ledger objects rebuild). Without `memo`, every call returns fresh mutable rows as before, so a mutated custom catalogue is read fresh; custom catalogues with a memo must be replaced if their species data changes. The row build also caches species name keys, uses protected-set maps and caches rarity/quality reason text. The reader stays stateless and fresh every tick; no snapshot cache or storage. Evidence: `tests/game-inventory.test.js` 12/12 with a memo/no-memo contract test, full `node --test` **1222/1222**, typecheck clean, deterministic build **1,413,098 bytes / `d0973dd5…`** twice; live final-build instrumented ticks read 10.8–13.7 ms and analyze 1.9–2.5 ms steady, data path median 12.7 ms (was 28.8 ms), cached analyze 0.7–1.7 ms, changed-snapshot analyze median 11.5 ms (10 samples, 10.2–28.5 ms incl. one GC outlier; old build 14.1 ms); fresh final build `openInventory()` 117.8 ms, sheet open/ok on 26,459 rows.

## Scorecard

| Area | Result |
| :--- | :--- |
| Spec coverage AC-01..AC-13 | AC-04..06, 08, 10..13 pass in tests/live; AC-01/02/03 partial (sheet UI has no automated test; sheet opened live with real data and driven by script in a test copy; controls not clicked by hand); AC-07/09 partial (review dialog exercised live by script: 11,751-pick batch note, Cancel and Confirm; Aquarium preview UI not clicked) |
| AC-14 (checks + live gate) | partial: checks pass on this tree (1223/1223, docs 7/7, typecheck clean, deterministic build, validator valid); wave-2 follow-up committed and pushed to PR #41 (CI green on `0b000af`); wave-3 stateless-reader follow-up committed and pushed to PR #41 as `f2163c0`; CI green on `f2163c0` (run `51881407268`: test/typecheck pass, release skipped); live gate covers reader/plan/order/move/sell-gate, the live sheet, live sales after the batching fix (6 cheap Anchovy via script-driven test copy, 2-batch run forced), and the progress card + Cancel (1 sold then stopped after batch 1); a real 500-fish batch, the full 11,751-pick sale and hand-clicked controls were not run |
| Audit follow-up | bridge tab/ownership bug fixed with test; Move disable fixed; misleading test removed; AC ticks corrected; live-sell follow-up added `applyBatched`, list-lag wait and tests; audit pass fixed partial coins/cause reporting and made the lag test deterministic; batch progress/cancel follow-up added `onProgress`/`shouldCancel`, the progress card and Cancel, with bridge and panel-render tests and a live cancel run |
| Protected classes never preselected | pass (fixture + live plan) |
| No fetch/token/storage in new modules | pass (source guard + tests) |
| Fail-closed bridge gates | pass (fixture + live order/sell gate) |
| Review state | PR #41 merged into `main` as `3e5ae24`; published as 3.9.131 on 2026-12-26 (tag `v3.9.131` → `e788b58`; CI `51888351370`; fresh-profile PASS 12.7 s); owner live limits disclosed above (AC-07/AC-14 partial; real 500-fish batch, full 11,751-pick sale and hand clicks not run). |
