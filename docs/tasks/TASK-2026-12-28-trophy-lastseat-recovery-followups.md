# TASK-2026-12-28 — Trophy viewer sizing, cleanRev 3, last-seat routing and recovery follow-ups (L2)

- **Task ID**: `TASK-2026-12-28-trophy-lastseat-recovery-followups`
- **Task Record**: `docs/tasks/TASK-2026-12-28-trophy-lastseat-recovery-followups.md`
- **Status**: **IMPLEMENTED, CHECKS PASS, LIVE-VERIFIED WITH LIMITS — 3.9.136 candidate (unreleased, draft PR #45: https://github.com/lowqualityloey/lofitown-autofishing/pull/45).**
- **Ceremony Level**: 2 (Controlled) — reviewed follow-up fixes across viewer layout, saved-card cleanup, travel routing and stuck-game recovery; tests/contract updates documented.
- **Specification**: `docs/specs/2026-12-28-trophy-lastseat-recovery-followups.md`
- **Work Type**: Code Work
- **TDD Enforcement Mode**: disabled (project convention; pure-module, VM and source-contract tests)
- **Execution Scope**: `panel.js`, `src/timing.js`, `src/travel.js`, `src/diagnostics.js`, `src/loop.js`, `autofish.js`, `tests/{trophy-render,trophy-layout-browser,trophy-ui,timing,panel,panel-render,last-seat,travel,travel-visibility,travel-finish,in-place-recovery,result-missing,secret-trophy-behavior}.test.js`, `dist/autofish.user.js`, `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md`, `docs/{specs,tasks}/2026-12-28-trophy-lastseat-recovery-followups.md`. No detector/timing threshold, reward, release or version change.
- **Execution State**: implemented on `freebuff/trophy-lastseat-recovery-followups` off `origin/main` (`11e32cc`, PR #44 merged); focused 474/474, full 1305 tests (1304 passed, 1 skipped), typecheck 0, docs 4/4, build 1,504,862 / `4568a26a…` twice; draft PR #45 live-verified in ego(lite) 2026-12-28 with limits (see §6); branch pushed, draft PR only.
- **Next Action**: owner review of draft PR #45 (https://github.com/lowqualityloey/lofitown-autofishing/pull/45) with live evidence; no merge/tag/release/publish/version bump.
- **Mapped `pk:tasks` Status**: implemented — draft PR #45 live-verified with limits (3.9.136 candidate follow-up)
- **Active Task Pointer**: `TASK-2026-12-28-trophy-lastseat-recovery-followups` (3.9.136 candidate follow-up, draft PR #45 live-verified with limits)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-28 UTC
- **Current Revision**: base `11e32cc` (+ prior 3.9.136 candidate); code commit `2950b43`, docs commit `fa96c58` + live-verification records; build 1,504,862 / `4568a26a…`; branch `freebuff/trophy-lastseat-recovery-followups`; draft PR #45
- **Owner instruction (2026-12-28)**: "Write the L2 spec and task record for the reviewed follow-ups, then implement all the fixes: restore the 465 px trophy viewer sizing for shiny stars, fix white-particle cleanup with cleanRev 3, harden last-seat any-zone routing, and fix the stuck-game recovery gaps. pk:auto until pr"
- **Authorization Checkpoint `AUTH-2026-12-28-trophy-lastseat-recovery`**: Declared boundary: `--until pr` (draft PR ready for human review). Permitted actions in this run: local commits, feature-branch push, draft-PR creation. Milestone scope: this Task Record (four reviewed follow-up fixes; 3.9.136 candidate unchanged). Human-only: merge, tag, release, publish, deploy, rollback, version bump. Source: owner instruction above, 2026-12-28.
- **Approved plan handoff**: `plan_path: docs/specs/2026-12-28-trophy-lastseat-recovery-followups.md`, `approver: owner (2026-12-28 pk:auto instruction)`, `approval_event: 2026-12-28 owner instruction quoted above`.

## 1. Objective

Implement the four reviewed follow-ups: restore 465 px trophy viewer sizing so shiny stars match the card; clean tiny/tall white particles with `cleanRev 3` and record `whiteSpecks`; harden last-seat any-zone routing (scene-id tile, scene guards, honest unarmed banner, scene key fallback, hidden mid-route); and close the stuck-game recovery gaps (reload failure rollback/block, prompt guard wiring, fresh-run in-place reset, step 3c log skip, reload-cap copy/hint).

## 2. In Scope

1. **Trophy viewer**: `TROPHY_CARD_REF_H` 465 px reference; `trophyCardFit` and `sizeTrophyShot` bounded by stage and reference; keep star overlay mapped from the fitted image. Update stale natural-size tests with documented contract rationale.
2. **White cleanup**: `TROPHY_CLEAN_REV = 3`; scale-aware `src/timing.js` white pass (tiny 3×3 specks, tall ~12×45/15×45 bars, frame-overlap, detached/near-edge; protect interior white art, wide trim, 8×8 flush edge block); `whiteSpecks`/`whitePixels` in stats and capture meta; update all rev-2 pins and Clean/backfill/restore markers; tests.
3. **Last-seat routing**: scene-id tile `#fast-travel-button-<sceneId>` before label; no coordinate fallback for dynamic spots; scene re-checks in `walkSeat`/`sitWait`/`sitRetry`/`verify`/`verifyNudge`; `F.sceneName` key fallback; `spot && !armed` banner in repair and external chains; hidden mid-route visibility handler; tests. Non-map scenes stay same-scene only.
4. **Recovery gaps**: raw storage snapshot/restore on result-missing reload throw + reload-block state + honest banner/note + clear paths; pass `!!castPromptBubble()` to `gameStuckState`; `F.start` clears pending `inPlaceWatch`, nulls it, resets `lastInPlaceUnlock`/busy; skip step 3c log when same attempt already unlocked; reload-cap copy gated on `recovering`; hint "When in-place recovery is on, ..."; tests.
5. **Docs/build/PR**: spec, task, docs index, STATE, AUTOFISH; rebuild dist twice identical; atomic commits; push branch; draft PR only.

## 3. Explicit Non-Goals

- Version bump, merge, tag, release, publish, deploy or rollback.
- Real cross-zone fast-travel, wrong-scene, unarmed-seat and failed-reload fault injection beyond the live checks in §6; those paths stay test-covered.
- Changing guard deadlines, reload grace/backoff, detector, timing thresholds, reward logic or burrow cross-zone navigation.

## 4. Acceptance Criteria

- **AC-01** Trophy viewer uses the 465 px reference height as the upscale target for cards shorter than 465 px (taller cards keep natural height, bounded by the stage); shiny star geometry matches the fitted image; natural-size test assertions replaced with documented 465 px contract.
- **AC-02** `TROPHY_CLEAN_REV = 3`; rev-2 cards offered Clean once; saved/cleaned/backfilled markers rev 3; restore clears; white pass clears tiny 3×3 specks, tall bars, frame-overlap and detached specks; protects interior white art, wide trim and 8×8 flush top-edge detail; scale-aware; capture meta records `whiteSpecks`/`whitePixels`.
- **AC-03** Last-seat map click prefers scene-id tile then label; dynamic spots avoid fixed coordinate fallback; wrong/unreadable scene fails in walk/sit/verify/nudge; `F.sceneName` key fallback; valid-but-unarmed banner distinct in repair and external chains; hidden mid-route handled; non-map same-scene limit kept.
- **AC-04** Failed result-missing reload restores raw gate/live storage and marks/block reload with honest wording, cleared on hold end/Auto-recover off; `gameStuckState` gets prompt boolean; `F.start` resets in-place watch/unlock state; no step 3c refusal after same-attempt success; cap copy gated on `recovering`; hint updated.
- **AC-05** Focused + full tests, typecheck, docs tests, two identical builds, `git diff --check` and doctor pass; commits atomic; branch pushed; draft PR opened; no merge/tag/release/publish.

## 5. Test immobility and contract-change rationale

- Natural-size trophies were introduced in 3.9.124 and explicitly tested. The owner's 2026-12-28 instruction restores the older 465 px viewer view; the tests for natural size/no-upscale are therefore updated to assert the 465 px reference and bounded fit, not weakened.
- `TROPHY_CLEAN_REV = 2` pins in tests/docs are updated to 3 because the cleanup contract changes (tiny/tall particles plus new capture metadata).
- The synthetic 8×8 flush top-edge block assertion is revised: the pass must now catch real 3×3 outside specks; protection is re-expressed as interior white art, wide trim and flush edge detail inside the card core bounding box.
- Recovery hint/cap wording changes are contract copy changes; source-pinned tests are updated to the on-condition wording.

## 6. Evidence & Results

- **Focused**: 12 affected suites (panel, panel-render, trophy-render, trophy-ui, secret-trophy-behavior, timing, last-seat, travel, travel-visibility, travel-finish, in-place-recovery, result-missing) → 474/474 pass, 0 fail.
- **Full**: `A4_REQUIRE_TAGS=1 node --test` → 1305 tests, 1304 passed, 1 skipped (existing browser-gated), 0 failed after updating the simulator's old `already-tried` refusal assertion to the new step-3c-skip contract.
- **Typecheck**: `tsc --noEmit` exit 0.
- **Docs**: `node --test tests/docs.test.js` 4/4; `docs-drift OK(10/10)`; `state-freshness OK` within guard.
- **Build**: `node build-userscript.js` twice → `dist/autofish.user.js` 1,504,862 bytes / `4568a26a6bfc8bea706b7f342852df8553c5968e0240b5280a420750105202c5`; `node --check` pass.
- **Hygiene**: `git diff --check` clean; doctor exit 0. Code/tests/dist committed as `2950b43`; docs follow-up commit cites that revision.
- **Live verification (2026-12-28, ego(lite), PR #45 build `4568a26a…` / 1,504,862 bytes, `window.__afHash` verified):**
  - **Build/run**: panel `AutoFish v3.9.136` `RUNNING`; same run `startedAt 1798411545027` continued (catches 320→351 during checks); draft PR https://github.com/lowqualityloey/lofitown-autofishing/pull/45.
  - **AC-01 sizing (pass with one star limit)**: kept Shiny Anchovy 376×424 fitted to 412×465 (`targetH 465`, scale ≈1.0967); `.trophy-star` overlay rect 65.73×46.05 px inside the fitted image (x 67.55%, y 37.97%, w 15.95%, h 9.90%, opaque background) — the ~60×42 star ratio expected at the 465 px card size. Taller card Shiny Mackerel 376×470 stayed natural 376×470 (`targetH 470`, scale 1); its baked multi-part pink star matched only an 11×9 px fragment (overlay x 68.62%, y 44.26%, w 2.93%, h 1.91%) — **limit/unresolved visual mismatch**: star geometry maps from the fitted image, but the matcher does not cover that card's full printed star cluster.
  - **AC-02 cleanRev 3 (PASS)**: before Clean: 241 saved cards (176 24h + 65 kept), UI offered `clean 238 saved card images; originals are kept for restore`. Double-click armed and ran Clean (`cleaning 197/238…` observed); after: all 241 records at rev 3, 0 needing clean, 160 with `backupBlob` originals, 236 with `cleanStats`; white pass totals `whiteSpecks` 1666, `whitePixels` 69793 across 160 cards with specks (max 19 specks / 2844 px; e.g. Mermaid 19/2844, Octopus 16/1107, Phantom Jellyfish 7/441), `removed` 0; Clean button disabled with help `all saved card images are already clean`, Restore help `restore 160 original card images`.
  - **AC-03 last-seat dynamic route (PASS, same-scene)**: live heartbeat carried `returnSpot: 'last-seat'`, `lastSeat {scene:'winter-cottage',x:363.4,y:609.5,face:'ArrowDown',at:1798426873103}`; stored seat matched. Arming `returnToSpot('last-seat', seat)` on the live build produced `lastTravel {spot:'last-seat',label:'last seat in Winter Cottage',phase:'done',elapsedMs:9499,actions:3,lastAction:'done'}`; run stayed `running` with no pause. **Limit**: cross-zone World Map tile selection (`#fast-travel-button-<sceneId>`), wrong/unreadable scene failures, unarmed-seat banner and hidden mid-route event were not triggered live; test/VM-covered.
  - **AC-04 recovery (PASS in part live)**: live hint text read `When in-place recovery is on, it tries at 8 s; if the catch is still stuck, Auto-recover reloads the game at 60 s and continues the run here.` with Auto-recover and in-place recovery on. External reload continuation was live on the PR45 panel: banner `page reloaded externally · run continued`, `lastExternalReload {navType:'reload',discarded:false,owned:true,resumed:true,reason:'resumed'}`; same run kept. **Limit**: failed-reload rollback/block, reload-cap copy gating, unarmed-seat banner and prompt-guard wiring were not fault-injected live; test-only. A persisted `lastBlindReload` record (`detector-blind`, 216527 ms, retries 1) was read from storage but is not attributed to this PR45 live check.
- **Live build boundary**: browser MCP was unreachable, so live checks used ego(lite) via computer UI + DevTools Console with the exact dist injected inline from a temp `127.0.0.1:8744` server; the temp server was stopped, instrumentation (`Element.prototype.appendChild`) restored, inline script tag removed, and `autofish.prefs.overnightBase` restored to `http://127.0.0.1:8731` (fishserve was not running, so capture needs `node fishserve.js` and a reload/remount to re-arm; DevTools left open). Reloading the tab returns to the installed Tampermonkey script, not PR45.

## 7. Limits

- Live checks ran in ego(lite) on the real game tab; limits are in §6: star overlay fragment on Shiny Mackerel (376×470), cross-zone map tile/scene guards/unarmed banner/hidden mid-route not triggered live, failed-reload and unarmed-seat banners/fault paths test-only. No live failure was observed for the 465 px upscale, cleanRev 3 cleanup, same-scene dynamic seat route, hint or external-reload banner.
- The injected PR45 build does not replace the installed Tampermonkey copy; a page reload restores the installed script (capture `overnightBase` was restored to `http://127.0.0.1:8731`, with fishserve stopped).
- Non-map burrow scenes remain same-scene only by game access; cross-zone last-seat is limited to World Map zones.
- Draft PR only; no merge/tag/release/publish.
