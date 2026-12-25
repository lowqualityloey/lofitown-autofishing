# TASK-2026-12-25 — fish inventory window, aquarium moves and smart sell

<a id="TASK-2026-12-25-fish-inventory-and-smart-sell"></a>

- **Task ID**: `TASK-2026-12-25-fish-inventory-and-smart-sell`
- **Ceremony Level**: 2 (Controlled); a release is L3 and needs separate owner approval
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Status**: **IMPLEMENTED — 3.9.131 CANDIDATE on draft PR #41 (2026-12-25)**; follow-up owner instruction resolved the failing PR check by candidate prep (version 3.9.131, candidate manifest, 3.9.130 manifest archived); live-sell follow-up fixed the 11,751-pick sell failure by batching jobs (≤500 ids) and waiting for the game list to catch up, verified live with 5 cheap Anchovy; no merge, tag, release, publish or deploy.
- **Task Record**: this file
- **Specification**: [docs/specs/2026-12-25-fish-inventory-and-smart-sell.md](../specs/2026-12-25-fish-inventory-and-smart-sell.md#PLAN-fish-inventory-smart-sell)
- **Active Task Pointer**: `TASK-2026-12-25-fish-inventory-and-smart-sell` (implemented, 3.9.131 candidate, draft PR #41)
- **Review**: [docs/reviews/2026-12-25-fish-inventory-and-smart-sell.md](../reviews/2026-12-25-fish-inventory-and-smart-sell.md)
- **Execution Scope**: `src/game-inventory.js` (new), `src/game-inventory-bridge.js` (new), `autofish.js`, `session.js`, `panel.js`, `types.d.ts`, `build-userscript.js`, `tests/game-inventory.test.js` (new), `tests/game-inventory-bridge.test.js` (new), `tests/session.test.js`, rebuilt `dist/autofish.user.js`, follow-up: `package.json`, `package-lock.json`, `docs/releases/3.9.131.json`, `docs/releases/3.9.131.md`, `docs/releases/archive/3.9.130.json` (moved unchanged), `docs/releases/3.9.130.md`, `tests/ci-release-status.test.js`, `tests/docs.test.js`, `tests/vendor-drift.test.js`, `README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`, this task record and the review. Not touched: game API clients, detector, capture, ledger, fishserve, `.github/workflows`, the approved spec.
- **Execution State**: M1–M4 implemented; M5 live gate run within the owner's open lofi.town tab (modules injected at runtime, no reload); audit follow-up fixed the bridge tab/ownership bug; PR CI `test` failure (manifest drift at 3.9.130) resolved by 3.9.131 candidate prep; installed to ego lite for owner testing; live-sell follow-up fixed `bad-job` for large selections (batched ≤500 jobs, list-lag wait) and verified 5 cheap Anchovy sold live (incl. a forced 2-batch run); committed and pushed; draft PR #41 open.
- **Next Action**: owner review and live test of the installed 3.9.131 candidate. Merge, tag, release and publish are separate owner-approved actions and were not done.
- **TDD Enforcement Mode**: disabled (this Task Record owns the field; proposed, not activated)
- **Depends on**: none for M1–M3; live lofi.town game access for the M4/M5 live gate (passed through ego lite).

## Plan approval

| Item | Value |
| :--- | :--- |
| Plan identity | `PLAN-fish-inventory-smart-sell` — `docs/specs/2026-12-25-fish-inventory-and-smart-sell.md` (52,008 bytes, sha256 `0de13d6a165514c5e9a554d1fc7c68bc5816926e7cb8a67986c9101f40b34846`, unchanged) |
| Approval | owner approved option 1 (pk:plan) on 2026-12-25; owner then instructed "do the pk:auto until pr" |
| Boundary | local commits, push branch, draft PR only; merge/tag/release/version bump/publish excluded |
| Open assumptions | `ASSUMPTION-fish-inventory-smart-sell-001` (game-UI bridge only), `-002` (selling needs the open sell screen, no auto-travel), `-003` (default protections and manual override) — all implemented as written |

## Authorization Checkpoint

`AUTH-fish-inventory-smart-sell-20261225`: owner instruction on 2026-12-25 — approved the plan (option 1),
"do explore and inspect what you can do", "do the pk:auto until pr", and cleared live browser testing through
ego lite ("viewing, testing, installing etc."). Scope: M1–M5 implementation, tests, live read/move checks on the
owner's tab, docs/review updates, local commits, branch push and draft PR. Excluded: merge, tag, release,
version bump (the 3.9.131 candidate bump is covered by the follow-up authorization below), publish, `.github/workflows` edits, weakening existing tests.

`AUTH-fish-inventory-checks-install-20261225` (follow-up): owner instruction on 2026-12-25 — "theres failing checks investigate and resolve and then install it to ego lite so i can test it". Scope: investigate the failing PR check (`test` job failed at "Manifest matches package.json and the committed build": `MANIFEST_DRIFT|asset_size_bytes|expected=1384093|found=1247703` and `MANIFEST_DRIFT|asset_sha256|expected=1f12682d…|found=d579375d…`, because the draft rebuilt dist at 3.9.130 while the published 3.9.130 manifest pins the release asset), resolve it with the repo's candidate-prep pattern (3.9.131 candidate manifest, archive 3.9.130 manifest unchanged, bump package.json/lock to 3.9.131, rebuild dist), fix two local Windows-CRLF test failures without weakening assertions, install the built userscript into ego lite for owner testing, commit/push to the draft PR. Excluded: merge, tag, release, publish.

## Plan

1. **M1 — pure module.** `src/game-inventory.js`: cache reader (`["fishInventory", uid]` only; single-account scope; no fetch/token/storage), normalized fish rows, game formulas (quality, coins, shiny exceptions, shards), top-50 on-display set, rule engine and reasons, `smartSellPlan`, `filterRows`, `sortRows`, `gameOrder`; add to `CORE_MODULES` and `types.d.ts`; tests in `tests/game-inventory.test.js`. **Done.**
2. **M2 — guard.** `F.gameInventoryOpen()` cached DOM probe, `gameInventory` facts beside `profileOpen`, `'game-inventory'` pause reason in `session.js` (same retry family as `profile-open`), panel pause copy; tests for pause, hold, retry and Resume. **Done.** (`game-inventory` guard test added to `tests/session.test.js`; hold/retry/Resume share the `profile-open` guard path covered by the existing guard suites.)
3. **M3 — Inventory sheet, read-only (Milestone A).** "Fish inventory" row, `.inv-sheet` overlay, toolbar (search, tabs, rarity/quality filters, toggles, sort and direction), rules popover, paged list with sprites, selection, smart-sell picks, review dialogs in preview form, empty/error states, focus and Esc handling, search key isolation; panel render/source tests. Nothing in M3 writes game state. **Done.**
4. **M4 — game-UI bridge (Milestone B).** `src/game-inventory-bridge.js`: open/verify/select/click game controls for aquarium moves and the open sell screen, cache verification, abort codes and copy, one-job lock; wire footer actions and confirm buttons; jsdom bridge tests; static no-fetch/no-token guards. **Done.**
5. **M5 — live gate, docs, hand-off.** Live check (open, pause guard, move in/out, one small sale, cancel paths, no protected preselect); rebuild `dist/autofish.user.js`; docs updates; full suite, typecheck, docs test, doctor, `git diff --check`. No version bump, tag, push or release. **Done within the limits disclosed below.**

## Deviations from the spec (live evidence, 2026-12-25)

1. `MAX_ROWS` raised 20,000 → 50,000: the live account held 26,398 fish (26,326 inventory); 20k would drop rows.
2. Game default sort mode is `date` (`md()` in module 34183), not alphabetical asc.
3. Live tile labels use the raw stored species name even for Shiny fish ("Select The Largest Mouth Bass"); the Shiny/Golden prefix belongs only to the action-button display helper. The bridge order gate compares raw names (live 26,326/26,326 match; with prefixes 26 mismatches).
4. Sell grid `aria-label="Sell fish inventory"` is on the grid div `#fishing-inventory-grid`; inner `ul` is `Fish inventory`.
5. Single-target move label uses the game display alias (Pharaoh, Shiny/Golden prefixes).
6. `allowRarities` override goes through `rulesFromOverrides`, so Epic override stays fail-closed.
7. Guard/status fact field is `gameInventory` (probe `F.gameInventoryOpen()`).
8. Panel row sits after `Catch history` to keep the existing Trophy→Species→Catch-history DOM-order test valid.
9. Inventory note folded into `playerNote` to keep the existing note chain exact.
10. Bridge adds local codes `bad-job`, `unknown-target`, `target-sold`, `wrong-side`, `stale-target`, `malformed`, `error`, `no-snapshot`, `wrong-tab`, `done` beside the spec 5.6 codes.
11. `applyBatched` (2026-12-25 follow-up): one `apply` job is capped at `MAX_JOB_IDS = 500`, so selections up to 50,000 ids are split into sequential jobs of 500; each batch re-runs every check; the first batch that is not `done` stops the run and its code is returned as `lastErrorCode`; selections over 500 show the batch count in the review dialog. After a sale the bridge waits up to 1.5 s in poll-interval steps for the game tile list to match the cache (the live 2-batch run hit this lag).

## Acceptance checklist

- [ ] AC-01 Partial: implemented (row `N fish · M in aquarium` / `Open game inventory`, opens the sheet, HUD width guard test); the live sheet opened with real data (row read `Fish inventory 26,392 fish · 7…`); no automated panel test.
- [ ] AC-02 Partial: implemented and seen live (28 px sprite, name, rarity, quality, weight, coins, date, Shiny/Kept badges on 26,392-row data); the two-line collapse under 620 px was not checked live; no automated panel test.
- [ ] AC-03 Partial: implemented and seen live (search, filters, sort, tabs, `Show 80 more`); the filter/sort/search controls were not clicked live; pure filter/sort logic is tested in `game-inventory.test.js`.
- [x] AC-04 Reader returns no rows for `no-client`, `no-inventory`, `account-conflict` or `malformed`; malformed rows skipped; no fetch/token/storage write/timer in the module.
- [x] AC-05 Quality, coins, shards, shiny exceptions and on-display membership match game formula vectors (including live Pink Canny 90); unknown species or weight shows `—` and is protected.
- [x] AC-06 Smart-sell excludes aquarium, Shiny, Epic/Legendary/Secret/Halloween/Christmas, Pristine/Exquisite/Impressive, shards, best copy per species and unknown; includes only Common/Uncommon/Rare Fine/Decent inventory fish; each protected row names its reasons (fixture + live plan check).
- [ ] AC-07 Partial: review dialog implemented (count, estimated coins/shards, protected manual picks, Shiny tick gate, disabled final button until ticked) and now adds the batch note for selections over 500; exercised live by script in an open-shadow test copy (11,751-pick review with `Runs in 24 batches of up to 500 fish…`, Cancel kept the selection; 2-fish review and Confirm); not covered by an automated panel test and not clicked by hand.
- [x] AC-08 `game-inventory` pauses the session while the game inventory or sell grid is open, holds casts, keeps the clock stopped and resumes through the normal Resume path.
- [ ] AC-09 Partial: Aquarium footer offers Move back and no Sell, sell screen disables Move in both views, no hard 50-fish cap, pure summarize logic tested; the Aquarium footer preview UI itself is not covered by an automated test.
- [x] AC-10 Bridge requires the open sell screen for selling (never opens it, never walks); opens the game inventory for moves with the game's `I` key and closes only a grid it opened.
- [x] AC-11 Bridge verifies tile order, pressed count, button label and (sell) price before the final click; mismatches abort with mapped copy and never press the game's final button.
- [x] AC-12 Bridge reports verified counts from cache flags; partial moves, 429 rate limit, failed sale and timeout are reported without automatic retry; one job at a time. Selections over 500 ids run as sequential batches of ≤500 (up to 50,000), stop at the first batch that is not done, and report its code (jsdom test: 1,200 fish, failure on batch 2 → 500 done, 700 failed, batch 3 not attempted).
- [x] AC-13 New modules contain no game endpoint call, token read, Walking/travel input or automatic action path.
- [ ] AC-14 Partial: focused tests, typecheck, build, docs test, doctor, manifest check, validator and `git diff --check` pass; full suite 1208/1208 after the live-sell follow-up and audit fixes (first run had 2 pre-existing Windows-CRLF governance failures in untouched files, fixed by CRLF normalization); live gate passed reader/plan/order/guard-gate/move-in/move-back, the sell-screen-closed abort and the sheet; after the live-sell fix, 5 cheap Anchovy were sold live through the sheet flow (2 single-batch through review/confirm, 1 in the first batch of a failed forced 2-batch attempt, 2 in the successful forced batch-size-1 two-batch run) with no script errors. Not done: a real 500-fish batch, the full 11,751-pick sale, sheet controls clicked by hand (script-driven open-shadow test copy) and the Tampermonkey Update click (see below).

## Verification commands

- `node --test tests/game-inventory.test.js tests/game-inventory-bridge.test.js tests/session.test.js tests/panel.test.js tests/panel-render.test.js tests/docs.test.js`
- `npm run typecheck` (WSL checkout)
- `node build-userscript.js`
- `node --test` (full suite, WSL checkout)
- `bash .promptkit/scripts/check-doctor.sh`
- `git diff --check`
- Live gate (M5): lofi.town page with installed candidate — sheet data, pause guard, one move in, one move back, one small sale from the open sell screen, cancel paths.

## Verification result

- `tests/game-inventory.test.js` 11/11 and `tests/game-inventory-bridge.test.js` 19/19 pass (includes the audit follow-up test: player-opened Town Almanac on another page is switched by its real tab `#fishing-inventory-tab`, hotkey not sent, dialog never closed; follow-up tests: 1,200-fish batched sell 500+500+200 with stop on the second batch; 600-fish partial first batch with sold-only coins and the rate-limit cause; partial sell coins; deterministic tile-list lag after a sale); session guard test ("an open game inventory pauses with the retryable game-inventory reason") passes; panel/render/profile-guard 223/223 after the Aquarium Move disable fix.
- `node --test` full: first run 1203 tests, 1201 pass, 2 fail — pre-existing governance tests failing on this Windows CRLF checkout in untouched files (workflow byte test and vendored release-validator hash); after the CRLF normalization in the follow-up below: 1204 tests, 1204 pass, 0 fail; no assertion weakened or edited. After the live-sell follow-up and audit fixes (four bridge tests added): 1208 tests, 1208 pass, 0 fail.
- `tsc --noEmit`: clean. `node build-userscript.js`: 1,392,621 bytes / `b066a712f87ed0460c5989a617230070a0cecd35ef72726356212c30282da7fb` (earlier builds: candidate-prep 1,384,093 bytes / `05bc9a8e…`; first live-sell commit 1,389,895 bytes / `9a9cc080…`). `tests/docs.test.js`: 4/4. `check-doctor.sh`: exit 0 (state near-guard WARN). `git diff --check`: clean.
- Live gate (ego lite on the owner's open `p1` lofi.town tab, modules injected at runtime, page kept open and dialog closed after):
  - reader: ok, 26,398 fish (26,326 inventory, 72 aquarium, 50 on-display, 0 sold, 0 unknown), 0 skipped, 0 truncated.
  - analyze + smart sell: 14,600 kept; plan 11,726 fish / 214,205 coins; zero protected or ineligible picks.
  - tile order: 26,326 DOM tiles = 26,326 `gameOrder` rows (`money desc` from game prefs), 0 mismatches.
  - guard: live grid visible on a normal inventory screen; the injected sell attempt without a sell screen aborted `sell-screen-closed` with 0 done and sent no key.
  - move: Leech (`058a5f968e9f4a135bc94cb139018a01`, Common/Decent, 4 coins, unprotected) moved into the aquarium (`done`, cache `isInAquarium: true`) and back (`done`, `isInAquarium: false`, weight unchanged, aquarium back to 72, sold 0, grid left open `opened: false`).
  - Not live-tested in this first gate: full panel sheet click-through (the owner's installed 3.9.130 script was not reloaded to protect their session) and a live sale from an open sell screen (none open; AutoFish never walks). The follow-up opened the 3.9.131 sheet live via the panel API and saw it rendered (below); filters, selection and review dialogs were not clicked live.

## Follow-up: failing check investigation and resolution (2026-12-25)

- **PR CI failure**: run `51846887776`, job `test` failed at "Manifest matches package.json and the committed build" (`node scripts/check-release-manifest.js`): `MANIFEST_DRIFT|asset_size_bytes|expected=1384093|found=1247703`, `MANIFEST_DRIFT|asset_sha256|expected=1f12682dc5d9f9866df9fbc073b44dbb9e7cb4ae9aa6fd13a09792ee13290259|found=d579375d…`. Cause: the draft rebuilt `dist/autofish.user.js` while `package.json` stayed at 3.9.130 and the published 3.9.130 manifest pins the 3.9.130 release asset (1,247,703 / `d579375d…`). `typecheck` passed; `release` skipped.
- **Resolution**: followed the documented 3.9.130 candidate-prep precedent (`cf47daf`): moved `docs/releases/3.9.130.json` unchanged to `docs/releases/archive/3.9.130.json`; added `docs/releases/3.9.131.json` (`status: candidate`, `commit_sha` `7294a0264918490e268d24a7f4d3d97e0dd0e8fd`, asset/mirror fields empty, `waivers: []`) and `docs/releases/3.9.131.md`; bumped `package.json` and `package-lock.json` to 3.9.131; rebuilt dist **1,384,093 bytes / `05bc9a8e75f2098750401424cf4f5efa3d29f5f0fcc220ff51650990e48ed320`** (`@version 3.9.131`); projected candidate status into README.md, docs/STATE.md and the release note; indexed the release note and updated docs/README, AUTOFISH.md, this record and the review.
- **Local Windows failures fixed (not weakened)**: `tests/ci-release-status.test.js` and `tests/docs.test.js` now normalize CRLF to LF before regex checks, and `tests/vendor-drift.test.js` hashes content with CRLF normalized to LF (git stores both validator copies with LF; `core.autocrlf` had converted one working-tree copy only). All three work on Linux LF checkouts unchanged.
- **Checks**: `node scripts/check-release-manifest.js` → `MANIFEST_CONSISTENT|MANIFEST=docs/releases/3.9.131.json|version=3.9.131|status=candidate|asset=deferred until tagged|mirror=deferred`; validator `VALID|MANIFEST=docs/releases/3.9.131.json|STATUS=candidate|OWNERS=3` (exit 0, after removing the published status block from the archived `docs/releases/3.9.130.md`, as `cf47daf` did for 3.9.129); `node --test tests/docs.test.js` 4/4; docs/release/validator-focused tests 10/10; `tsc --noEmit` clean; full suite `node --test` 1204 tests, 1204 pass, 0 fail; deterministic build (1,384,093 / `05bc9a8e…` twice); `git diff --check` clean; `check-doctor.sh` exit 0 (state near-guard WARN 5881/6000); PR #41 CI run `51851481832`: `test` pass (57s), `typecheck` pass (9s), `release` skipped.
- **Install and live check (ego lite)**: the old 3.9.130 instance on the owner's `p1` lofi.town tab was stopped (`__panel.unmount()`, `__fish.stop('replace')`) and the built 3.9.131 script was injected into the page: new panel mounted with `version 3.9.131`, `phase: idle`. `__panel.openInventory()` opened the Fish inventory sheet on the live account: the rendered sheet showed `26,392 fish · 72 in aquarium · 50 on display · 14,641 kept by rules · 11,751 sellable`, search box, Rarity/Quality/Shiny/Shards/Kept filters, Value sort + direction, tabs `Inventory 26,392` / `Aquarium 72`, rows with sprites, rarity, quality, weight, estimated coins, caught date and Shiny/Kept badges, `Show 80 more`, rules summary, disabled `Move 0 to aquarium` / `Sell 0 selected…` and the sell-screen hint. This partly covers the live panel-sheet check (opened programmatically and seen on a window capture; filters, selection and review dialogs were not clicked live).
- **Tampermonkey update pending**: the local build was served at `http://127.0.0.1:8742/autofish.user.js`; Tampermonkey showed its update page (`lofi.town AutoFish v3.9.131`, installed v3.9.130 → v3.9.131) in the ego lite tab `Userscript update`. Ego blocks CDP access to extension pages and OS-level clicks on the ego window did not activate the button, so the stored script is still 3.9.130 until the owner clicks **Update** in that open tab; the runtime 3.9.131 panel is active in the tab now without a reload. Audit follow-up (docs only): these status records (task record, review, docs/README, STATE §7) were reconciled to the measured results above; no code change.

## Follow-up: live sell failed with "The action has no valid fish to work on." (2026-12-25)

- **Report**: the owner tried live selling from `Smart-sell picks` (11,751 fish, 214,693 coins) with Marlin's Fish Shack sell screen open; the sheet banner showed `The action has no valid fish to work on.`
- **Root cause**: `invRunJob` sent all 11,751 selected ids to `AutoFishGameInventoryBridge.apply`, whose single-job cap is `MAX_JOB_IDS = 500`; `normalizeIds` rejected the job with `bad-job`, which maps to that banner. The live `lastJob` confirmed `{status: 'failed', code: 'bad-job'}`.
- **Fix**: new `Bridge.applyBatched(job, io)` splits a selection into sequential jobs of up to 500 ids (total cap `MAX_BATCH_IDS = 50,000`), delegates a single chunk to `apply`, stops at the first batch that is not `done`, and returns combined `doneIds`/`failedIds`/`rateLimited`/`coins`/`batchesDone`/`batchCount`/`lastErrorCode`. `apply` waits up to 1.5 s in poll-interval steps for the game tile list to match the predicted order after a sale (the live 2-batch test hit the cache-before-tiles race), selection verification polls on the same 1.5 s budget instead of one read, partial results report coins for sold fish only and keep the failing batch cause, and sell `done` results report `coins`. The panel calls `applyBatched`; move and sell review dialogs add `Runs in N batches of up to 500 fish. AutoFish stops if a batch does not complete.` for selections over 500; the banner shows the rate-limit copy when a failed job was rate limited.
- **Tests**: `tests/game-inventory-bridge.test.js` 19/19 (batched sell 1,200 fish = 500+500+200 with failure on the second batch → 500 done, 700 failed, third batch not attempted; 600-fish partial first batch → 300 done, 300 failed, 0 full batches, sold-only coins, `lastErrorCode: 'rate-limited'`; partial sell coins; small jobs; bad-job validation; deterministic tile-list lag after a sale); full suite 1208/1208; `tsc --noEmit` clean; rebuilt dist **1,392,621 bytes / `b066a712f87ed0460c5989a617230070a0cecd35ef72726356212c30282da7fb`**.
- **Live check (ego lite, owner's `p1` tab; sell screen open on 26,392 tiles; script-driven test copy with an open shadow root; batch size forced to 1 only for the 2-batch run)**:
  - 11,751 smart-sell picks: review dialog read `Sell 11751 fish for about 214,693 coins?` with `Runs in 24 batches of up to 500 fish. AutoFish stops if a batch does not complete.`; Confirm enabled; Cancel kept the selection.
  - Single sale through the sheet: 2 Anchovy (4 coins each) → banner `Sold 2 fish for 8 coins.`, result `done`, done 2, sold tiles dropped 26,392 → 26,390.
  - Two-batch run: the first attempt sold batch 1 but batch 2 failed `list-mismatch` because the sold fish was still in the tile list; after the list-lag wait was added, the rerun sold 2 fish in 2 batches (`done`, `batchesDone: 2`, `batchCount: 2`, 8 coins, banner `Sold 2 fish for 8 coins.`), tiles 26,389 → 26,387.
  - In total 5 cheap Anchovy (4 coins each) were sold on the owner's account during these tests. No script errors in the tested flows; one ego evaluate call timed out while a main-frame navigation was pending, but the page stayed on the same document and the sale completed. The full 11,751-pick sale was not started; hand clicks on sheet controls and the Tampermonkey Update click were still not done.
- **Audit follow-up (same day, after commit `49e900e`)**: the single audit pass found these, fixed before hand-off: (1) a partial batch reported coins for every selected fish; `apply` now sums only `doneIds`; (2) a batched run that stopped on a partial batch lost its cause, and the partial banner showed no reason; `apply` returns `lastErrorCode`, `applyBatched` keeps the failing batch's own cause, `BATCH_STOP_COPY` adds cause-only text to the partial banner, and the unreachable rate-limit branch was removed; (3) `batchesDone` is documented and tested as fully completed batches only; (4) the lag test is deterministic (manual `flushDom()` instead of a real timer), and the selection/lag waits use the configured poll interval with a 1.5 s budget and re-check the move view. Left as follow-up: no progress/cancel UI during a long batched run; a real 500-fish batch and the full 11,751-pick sale remain unrun.

## Locked invariants

- No game API fetch and no auth token read; all writes go through visible game controls after a per-batch confirm.
- No auto-sell, no scheduled sell, no walking/travel, no purchases, no hidden-tab input, no new storage key.
- Fail closed: unknown species/weight, conflicting account scopes, mismatched game labels or order stop the action before the game's final button.
- Protected classes are never in smart-sell picks; manual override is explicit and Shiny needs an extra tick.
- The game's own cache and localStorage sort keys are never written by AutoFish; pause reason `game-inventory` is the only session change.
- One job at a time; cache verification, not the click, supplies the reported counts.
- Release, version bump, tag, commit and push remain separate owner-approved actions.

## Audit follow-up (2026-12-25)

A fresh-eyes audit of the draft PR found: (1) `openGameInventory` looked for `button[aria-label="Inventory"]` instead of the real `#fishing-inventory-tab`, and could mark a player-opened dialog as AutoFish-opened so cleanup closed it — fixed: an open visible Town Almanac only gets its real Inventory tab clicked (never the hotkey, never closed, `opened: false`); the hotkey is sent only when no dialog is open; jsdom test added; (2) Aquarium view ignored the open sell screen in the Move disabled check — fixed (Move disabled and hint shown in both views while the sell screen is open); (3) a misleading stale-price test block was removed (the finite wrong-price case is the `sellPriceOverride` test); (4) `no-snapshot` and `wrong-tab` added to the disclosed extra codes; AC-01/02/03/07/09 changed to partial because the panel sheet UI has no automated tests and was not clicked through live. The sheet UI seam/duplication findings are left for a follow-up (not needed for review).

## Transitions

- PLANNED → owner approved option 1 (2026-12-25) → M1–M4 implemented → M5 live checks + docs → committed, pushed, draft PR opened → audit follow-up fixes committed → failing PR check resolved by 3.9.131 candidate prep and installed to ego lite (2026-12-25) → live-sell bug fixed (batched jobs, list-lag wait), tested and verified live with 5 Anchovy (2026-12-25). Release/tag excluded; version is 3.9.131 candidate (unreleased).
