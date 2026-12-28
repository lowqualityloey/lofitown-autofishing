# 2026-12-28 — Trophy viewer sizing, white cleanup rev 3, last-seat routing and stuck-game recovery follow-ups

**Status:** implemented, checks pass and live-verified with limits (L2; 3.9.136 candidate, unreleased, draft PR #45: https://github.com/lowqualityloey/lofitown-autofishing/pull/45; live 2026-12-28)
**Ceremony:** L2 (Controlled)
**Date:** 2026-12-28
**Owner instruction:** "Write the L2 spec and task record for the reviewed follow-ups, then implement all the fixes: restore the 465 px trophy viewer sizing for shiny stars, fix white-particle cleanup with cleanRev 3, harden last-seat any-zone routing, and fix the stuck-game recovery gaps. pk:auto until pr"

## Why

Four reviewed follow-ups remain after 3.9.135/3.9.136 candidate work:

1. The trophy viewer's 3.9.124 natural-size fit shrank the card and its animated shiny star overlay (380×405 card, ~60×42 star instead of the old ~436×465 card, ~69×48 star). The star overlay must match the saved card's star area.
2. The 3.9.135 white-particle pass misses small 3×3 specks (Shiny Mackerel, Manta Ray) and tall edge bars (White Lobster, up to 15×45) and keeps a fragile "touches transparency only" assumption. Saved cards need a new `cleanRev` pass.
3. Last-seat return can miss a World Map zone whose label differs from the hotspot tile id (`#fast-travel-button-<sceneId>`), can act on the wrong or unreadable scene, and shows "no saved last seat yet" when a valid seat was found but arming failed. Hidden-tab mid-route handling also has a narrow gap.
4. Stuck-game recovery has gaps: a failed result-missing reload leaves written gate/heartbeat state; the cast-prompt guard in `gameStuckState` is never wired; `F.start()` can inherit an old in-place watch/unlock result; step 3c logs a spurious refusal after a successful in-place call; the reload-cap banner can be stale with Auto-recover off; the hint says in-place recovery "tries first" even when it is off.

## Scope and decisions

### 1. Trophy viewer sizing (restore 465 px reference)

- Restore the old 465 px viewer height as `TROPHY_CARD_REF_H` reference: `sizeTrophyShot` uses `Math.max(TROPHY_CARD_REF_H, Math.min(nh, availH))` as the target height (still bounded by available stage height), and `trophyCardFit` applies `Math.min(stageW / nw, stageH / nh, refH / nh)`: shorter cards scale up to the 465 px reference, cards taller than 465 px keep natural height when they fit the stage, and any card is bounded by the stage.
- Apply to every trophy card (not star-only), because the star overlay is positioned from the saved card's fitted pixel box and must match the card's own star area.
- Update stale natural-size assertions in `tests/trophy-render.test.js` and `tests/trophy-layout-browser.test.js` to the 465 px contract; keep/verify the star geometry mapping test. Document this contract change in the task record and commit message.

### 2. White-particle cleanup with cleanRev 3

- Bump `TROPHY_CLEAN_REV` from 2 to 3, update `trophyCleanRev`/`needsTrophyClean` pins, backfill/save/clean/restore markers, and tests/docs that pin rev 2.
- Rework the pure-white pass in `src/timing.js` to be scale-aware (`q = max(1, min(w, h) / 380)`): detect tiny near-white specks (3×3 scale, min side/area down to ~2-3 px / ~4-9 px²), tall thin edge bars (up to ~48q high, aspect ~4.2, area ~1024q²) and detached/near-edge particles, while protecting:
  - interior white art (must be near an edge band or outside the rebuilt card body/silhouette, not inside the card interior);
  - wide card trim (span fraction must stay below a small fraction of the card width/height, so a 30px trim on a 50px card survives);
  - tiny white detail inside the card body (require tiny specks to lie mostly outside the non-white card core bounding box / silhouette, so the synthetic 8×8 flush top-edge block stays protected while real outside specks clear).
- Replace the `touches transparency only` gate with an edge-proximity/outside-body test, and keep the "mostly outside the rebuilt body" protection. Report `whiteSpecks` and `whitePixels`.
- `autofish.js` capture metadata carries `whiteSpecks` (and `whitePixels` when available) so capture diagnostics show the pass result.
- Revise the synthetic top-edge 8×8 "edge white art" assertion in `tests/timing.test.js` with rationale: the new pass must catch tiny real outside specks; protect interior white art and wide trim instead, and keep the 8×8 flush top-edge block protected as inside-card white detail.
- Add tests for tiny 3×3 specks, tall bars (12×45 / 15×45), frame-overlap particles, interior umbrella dots, wide trim and scale awareness.

### 3. Last-seat any-zone routing hardening

- World Map tile lookup prefers `#fast-travel-button-<sceneId>` (exact scene id) before the existing visible-label match; keep visible-label fallback. Do not use the Vivid-Swamp-calibrated coordinate fallback for dynamic `last-seat` spots (fixed Vivid Swamp route keeps its coordinates).
- Re-check `o.scene === spot.scene` in `walkSeat`, `sitWait`, `sitRetry`, `verify` and `verifyNudge`; fail with named wrong-scene/unreadable-scene reasons instead of walking or sitting in the wrong scene. Keep the existing `zoneWait` guard.
- `F.sceneName()` falls back to `currentScene.key`, then `currentScene.sys.settings.key`, before returning empty.
- Add a distinct return banner branch for `spot && !armed` before the no-saved-seat/unknown-id branches in both repair and external continuation chains, so a valid seat that failed to arm is reported honestly.
- Preserve the game-access limit: six map zones cross-zone; non-map scenes (burrows) stay same-scene only. Do not invent burrow navigation.
- Close the narrow hidden-mid-route gap where a route started visible can pass into a hidden tab without a tick: add a visibility-event hidden-start/re-check path consistent with the hidden-return shift, and tests.

### 4. Stuck-game recovery gaps

- **Result-missing reload failure rollback**: snapshot raw `RELOAD_GUARD_KEY` and `LIVE_KEY` before writing; if `location.reload()` throws, restore both raw values, record the failed reload (do not consume a gate slot or leave a false continuation heartbeat), set a reload-blocked/failed state to prevent immediate retry, and show an honest banner/note. Clear the block when the hold clears or Auto-recover is off.
- **Prompt guard wiring**: pass `!!castPromptBubble()` as the second argument to `gameStuckState(...)` in the `autofish.js` loop adapter, and test the wiring.
- **Fresh run reset**: `F.start()` clears any pending `inPlaceWatch` timer, nulls `inPlaceWatch`, resets `lastInPlaceUnlock = null` and `inPlaceUnlockBusy = false`; test a new run after a previous successful in-place unlock.
- **No spurious step 3c refusal log**: skip the in-place step 3c check/log when `F.inPlaceUnlockAttempt.n === F.attempt.n` (the same attempt already succeeded); keep the pure guard order unchanged; test the log.
- **Reload-cap copy and hint**: clear reload-failure/block state when Auto-recover is off and on toggle; gate the reload-cap banner copy on `recovering`; change the hint to "When in-place recovery is on, ..." and pin it in tests/spec.
- No guard threshold, timing, detector or reward logic changes.

## Explicit non-goals

- Version bump/tag/release/publish/deploy/merge; live fault injection for cross-zone map tile, wrong-scene, unarmed-seat, failed-reload and hidden-mid-route paths beyond the 2026-12-28 ego(lite) checks recorded below and in the task record.
- Tuning in-place unlock deadlines, reload grace/backoff, or fishing accuracy.
- Cross-zone burrow navigation or new travel spots.
- Removing existing backups or saved cards; Clean still keeps originals.

## Failure modes (FMEA)

| Failure | Detection | Mitigation |
| :--- | :--- | :--- |
| Sizing fix enlarges tiny cards beyond stage or star mismatch | `trophyCardFit` min of stage/reference; star reads fitted `img.getBoundingClientRect` | 465 px reference bounded by stage; star geometry test; update stale natural-size tests with rationale. |
| White pass eats card art/trim | Edge band + outside-core bbox + span-fraction + shape gates; tests for umbrella dots, trim, 8×8 edge art | Only candidate components that pass all gates clear; restored-body outside test; wide trim protected. |
| White pass misses 3×3 specks or tall bars | Lower min side/area; max side 48q; aspect 4.2; area 1024q²; whiteSpecks/whitePixels in capture meta and stats | Synthetic tiny/tall/overlap tests plus screenshot-measured dimensions; cleanRev 3 offers old cards one new pass. |
| Last-seat clicks wrong zone/tile | Prefer scene-id tile; visible-label fallback; reject missing tile; guard scene in every walk/sit/verify step | Named failures; tests for tile id without label, wrong scene, unreadable scene. |
| Unarmed valid seat misreported | `spot && !armed` banner branch before no-saved-seat/unknown-id | Panel tests for both repair and external chains. |
| Reload throw leaves gate/heartbeat written | Snapshot raw values; restore in catch; reload-failed state; no immediate retry | Tests with throwing reload verifying raw storage restored, receipt rollback and banner; clear on hold end/off. |
| Prompt guard not wired / stale in-place verdict | Loop adapter passes `!!castPromptBubble()`; `F.start` resets watch/unlock state; skip step 3c on same attempt | Wiring, new-run reset and refusal-log tests. |
| Stale reload-cap copy with Auto-recover off | Gate cap wording on `recovering`; clear block on off/toggle; hint names the on condition | Source/VM tests and task record. |

## Acceptance criteria

- **AC-01** Trophy viewer uses the 465 px reference height as the upscale target for cards shorter than 465 px (taller cards keep natural height, bounded by the stage); shiny star overlay maps from the fitted image with matching geometry; stale natural-size tests updated and documented.
- **AC-02** `TROPHY_CLEAN_REV = 3`; saved/cleaned/backfilled markers and restore clear behavior updated; old rev-2 cards are offered Clean once. White pass clears 3×3 specks, tall edge bars (12×45/15×45) and frame-overlap particles; preserves interior white art, the 8×8 flush top-edge block and wide trim; scale-aware thresholds; `whiteSpecks`/`whitePixels` reported and saved in capture meta.
- **AC-03** Last-seat World Map click prefers `#fast-travel-button-<sceneId>` before label; dynamic seats never use the fixed coordinate fallback; wrong/unreadable scene fails in walk/sit/verify/nudge; `F.sceneName` key fallback; valid-but-unarmed banner honest in repair and external chains; hidden mid-route event handled; same-scene-only non-map limit documented.
- **AC-04** Failed result-missing reload restores raw gate/live storage, marks reload failed, blocks immediate retry and shows honest wording; clears when hold ends or Auto-recover is off. `gameStuckState` receives `!!castPromptBubble()`. `F.start` clears stale in-place watch/unlock state. No spurious step 3c refusal after same-attempt success. Reload-cap copy gated on recovering; hint reads "When in-place recovery is on, ...".
- **AC-05** Focused tests, typecheck, full `A4_REQUIRE_TAGS=1 node --test`, docs tests, two identical builds, `git diff --check` and doctor pass; upstream docs/tests updated; atomic commits, branch push and draft PR only. Live verification was done 2026-12-28 in ego(lite) on the PR #45 build; results and limits are recorded below and in the task record.

## Live verification (2026-12-28, PR #45)

Manual ego(lite) check of the exact build (`dist/autofish.user.js` 1,504,862 bytes / `4568a26a…`, `window.__afHash` verified) on the game tab; PR #45: https://github.com/lowqualityloey/lofitown-autofishing/pull/45. Same run `startedAt 1798411545027` stayed `RUNNING`.

- **AC-01 sizing — pass with one star limit:** Shiny Anchovy 376×424 fitted to 412×465 (`targetH 465`, scale ≈1.0967); overlay 65.73×46.05 px at x 67.55%, y 37.97%, w 15.95%, h 9.90% of the fitted image. Shiny Mackerel 376×470 stayed natural 376×470 (`targetH 470`, scale 1); its multi-part baked star matched only an 11×9 px fragment (overlay 2.93% × 1.91% wide/high) — the matcher leaves the rest of that printed cluster uncovered.
- **AC-02 cleanRev 3 — pass:** 241 cards (176 24h + 65 kept); 238 offered for Clean; after the live double-click Clean all 241 are rev 3, 0 need cleaning, 160 keep `backupBlob`, 236 have `cleanStats` with `whiteSpecks` 1666, `whitePixels` 69793, 160 cards with specks (max 19 specks / 2844 px), `removed` 0; Clean disabled (`all saved card images are already clean`), Restore enabled (`restore 160 original card images`).
- **AC-03 same-scene dynamic last seat — pass:** heartbeat/stored seat `winter-cottage` x 363.4 y 609.5 face `ArrowDown`; live `returnToSpot('last-seat', seat)` ended `phase:'done'`, 9,499 ms, 3 actions, `lastAction:'done'`; run stayed running. Cross-zone map tile, wrong/unreadable scene, unarmed banner and hidden mid-route event were not triggered live (test-covered).
- **AC-04 recovery — pass in part live:** hint text confirmed (`When in-place recovery is on, ...`), Auto-recover and in-place on; external reload continued the same run with banner `page reloaded externally · run continued` and `lastExternalReload {navType:'reload',owned:true,resumed:true,reason:'resumed'}`. Failed-reload rollback/block, reload-cap gating, unarmed-seat banner and prompt-guard wiring were not fault-injected live (test-covered).

Limit: browser MCP was unreachable; the check used ego(lite) UI + DevTools Console with the exact dist injected inline from a temp local server (stopped after), then instrumentation and prefs (`overnightBase` `http://127.0.0.1:8731`) were restored. Reloading returns to the installed Tampermonkey script.
