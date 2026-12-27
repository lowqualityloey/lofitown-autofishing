# TASK-2026-12-27 — PR #43 follow-ups for 3.9.135 (L2)

- **Task ID**: `TASK-2026-12-27-pr43-followups`
- **Task Record**: `docs/tasks/TASK-2026-12-27-pr43-followups.md`
- **Status**: **IMPLEMENTED — 3.9.135 published 2026-12-27.**
- **Ceremony Level**: 2 (Controlled) — PR #43 follow-ups (trophy white cleanup, recovery switches, Local capture retry and atomic snapshots, PiP while not fishing) on top of published 3.9.134
- **Specification**: `docs/specs/2026-12-27-pr43-followups.md`
- **Execution Scope**: `src/timing.js`, `panel.js`, `scripts/overnight-export.js`, `fishserve.js`, `types.d.ts`, `README.md`, `tests/trophy-render.test.js`, `tests/trophy-ui.test.js`, `tests/timing.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/result-missing.test.js`, `tests/secret-trophy-behavior.test.js`, `tests/overnight-export.test.js`, `tests/fishserve.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js` (1,474,263), `AUTOFISH.md`, `docs/specs/2026-12-27-pr43-followups.md`, `docs/tasks/TASK-2026-12-27-pr43-followups.md`, `docs/releases/3.9.135.md`, `docs/README.md`, `docs/STATE.md`; release records and publication under `TASK-2026-12-27-3.9.135-release`; 3.9.134 last-seat code unchanged; no detector/threshold/gate change.
- **Execution State**: 3.9.135 published 2026-12-27: PR #43 follow-ups on base 3.9.134 (PR #43 last-seat dropped, 3.9.134 last-seat kept); live ego(lite) 3.9.135 PASS 2026-12-27 (last-seat return 14,125 ms, capture re-armed, recovery UI seen); focused 469/469, full 1262/1262, typecheck 0, docs 7/7, builds 1,474,263 / b022b7ab…; release commit a96291b, tag v3.9.135, CI 52060927107 green, source 05:11:35Z id 499201421, mirror 05:11:54Z id 499201633, stable URL HTTP 200 same bytes/hash, release.js --check 0, fresh-profile PASS 13.5 s, validator/manifest/doctor --release passed; PR #43 closed as replaced
- **Next Action**: None for 3.9.135; published and recorded, PR #43 closed as replaced. Keep tags v3.9.120..v3.9.135 fixed; keep the three waivers waived, not passed, deferred to 3.9.136.
- **Mapped `pk:tasks` Status**: published 2026-12-27 (3.9.135)
- **Active Task Pointer**: `TASK-2026-12-27-pr43-followups` (3.9.135 published 2026-12-27)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-27 04:20 UTC
- **Current Revision**: 3.9.135 published 2026-12-27 (release commit `a96291b`, tag `v3.9.135`; build 1,474,263 / `b022b7ab…`; full 1262/1262; typecheck 0; validator/manifest/doctor `--release` passed)
- **Owner instruction (2026-12-27)**: "Go ahead: build and test the 3.9.135 candidate from PR #43, keeping the published 3.9.134 last-seat code and dropping the PR's own last-seat item. Then run the live ego(lite) check, prepare and publish 3.9.135, and close PR #43 as replaced." Release execution is recorded in `TASK-2026-12-27-3.9.135-release.md`.

## 1. Scope

1. **Port PR #43 non-last-seat fixes**: cherry-pick `50a481d` onto `a34c91e`; resolve conflicts by keeping the 3.9.134 last-seat code and docs; drop PR #43's own last-seat implementation (`autofish.js`, `src/travel.js`, `tests/travel-seat.test.js`, `tests/travel.test.js` additions, its panel/test last-seat code and tests, its docs). Skip PR #43's docs-only second commit `eb66e32`.
2. **Trophy white cleanup** (`src/timing.js`, `panel.js`): white-particle pass with `whiteSpecks`/`whitePixels`; `TROPHY_CLEAN_REV = 2`, `trophyCleanRev`, `needsTrophyClean`, `cleanRev` stamped on save/clean/backfill and cleared on restore.
3. **Recovery switches UI** (`panel.js`): `Stuck-game recovery` subheading, updated titles, 8 s/60 s hint, in-place state in the stuck banner from the current latch's evidence only.
4. **Local capture retry and atomic snapshots** (`scripts/overnight-export.js`, `fishserve.js`, `panel.js`, `types.d.ts`): `nextAt`, one 20 s retry for failed timer posts, single in-flight slot, unique atomic snapshot files, panel retry countdown, tab-return retry, load-failure/off-during-load handling.
5. **PiP while not fishing** (`panel.js`): `.not-fishing` one-row chip/card, focus-hold label and disabled Pause/Resume, updated focus reason text.
6. **Tests, build, docs and release**: tests for all four items, README prose, fresh 3.9.135 docs (release note, release task, publication plan, manifest, archiving 3.9.134 manifest), version 3.9.135, two identical builds, live ego(lite) check, publication, and closing PR #43 as replaced.

## 2. Acceptance criteria

- **AC-01** White-particle scrub and `cleanRev` 2 cleanup pass their tests; old cards are offered to Clean once more; backups stay.
- **AC-02** Recovery group, hint, titles and stuck-banner in-place text pass panel tests; panel screenshot shows the group and `Last seat (automatic)`.
- **AC-03** Overnight retry/`nextAt`/single-flight and the server's unique atomic snapshots pass their tests; live re-arm posts a snapshot with no `.tmp` left.
- **AC-04** PiP not-fishing and focus-hold behavior pass panel tests.
- **AC-05** 3.9.134 last-seat code and tests are unchanged and green (`tests/last-seat.test.js` 17 tests, `tests/travel.test.js` 25 tests).
- **AC-06** Focused, full suite, typecheck, docs, two builds, `git diff --check`, doctor, validator, manifest and live ego(lite) check pass; 3.9.135 published; PR #43 closed as replaced.

## 3. Verification plan and evidence

- Focused: `node --test tests/panel.test.js tests/panel-render.test.js tests/timing.test.js tests/trophy-render.test.js tests/trophy-ui.test.js tests/result-missing.test.js tests/overnight-export.test.js tests/fishserve.test.js tests/secret-trophy-behavior.test.js tests/last-seat.test.js tests/travel.test.js` → 469 tests, 469 passed, 0 failed.
- `npm run typecheck` → exit 0.
- `node build-userscript.js` twice → 1,474,263 bytes / `b022b7abcd7d38d8920f37527eb62dfdd3f724f7b97cfb203786e8a72deae1e5` both times; `node --check` passes on `dist/autofish.user.js`.
- Full: `A4_REQUIRE_TAGS=1 node --test` → 1262 tests, 1262 passed, 0 failed, 0 skipped; docs tests 7/7; `git diff --check` clean.
- Doctor: exit 0; `docs-drift OK(10/10)`, `state-freshness OK`.
- Live (ego(lite), 2026-12-27) — PASS: candidate 3.9.135 dist hot-swapped in the lofi.town p1 tab of task space 12 with a `Page.addScriptToEvaluateOnNewDocument` guard that blocked the installed Tampermonkey 3.9.134 on reload, then `__autofishInstalled = false; eval(dist)` in the page. At +1.9 s after reload the panel mounted with `__fish.version` 3.9.135, phase running, external resume `{resumed:true, reason:"resumed", owned:true, navType:"reload"}` and travel boot labeled "last seat in Winter Cottage"; the saved record `autofish.lastseat.v1:default` = winter-cottage (376.3, 606.3) ArrowDown was kept. Local capture re-armed on the new build: `__overnight.status()` was `{stopped:false, posts:0, nextAt:"2026-12-27T04:50:02.743Z"}` at +1.9 s; the first post landed at +5.9 s (`reason:"start"`, `file:"export-2026-12-27T04-45-02-759Z.json"`, `nextAt` moved to `2026-12-27T04:50:06.712Z`, `lastError:null`) and wrote 68,106 bytes to repo `data/runs` with `"version":"3.9.135"` and no `.tmp` left. The route clicked Play at +7.1 s, restored winter-cottage at (350, 580) at +9.0 s, walked x to 376.3 at +10.3 s and y to 606.9 at +11.2 s, clicked sit at +11.9 s (`portable-down`, `sit_down`, seated true), CAST prompt true at +14.0 s, and finished `done` at 14,125 ms (5 actions: clickPlay, hold, hold, sit, done); final pos (376.3, 606.9), phase running, saved seat refreshed to (376.3, 606.9) ArrowDown. Screenshots: panel header "AutoFish v3.9.135 RUNNING", banner "back at the last seat in Winter Cottage · fishing", capture line "capture armed · 1 post · last 5:45 pm"; expanded Session & guards showed the Stuck-game recovery subheading, `Auto-recover a stuck game` on, `Recover a stuck catch without reloading` on, the 8 s/60 s hint and `Repair return spot` = Last seat (automatic). Limits: trophy white-particle Clean pass, PiP not-fishing/focus hold, Local capture retry-on-failure and stuck-game recovery reload were not exercised live (unit/test coverage only). The temporary guard was session-scoped and dropped with its CDP session; a later reload loaded the installed Tampermonkey 3.9.134 again.

## 4. What changed

- `src/timing.js`: white ambient particle pass (near-white ≥ 236, 10–28 px sides, 64–512 px area, aspect ≤ 2, fill ≥ 55%, touches transparency, mostly outside the reconstructed card body; clears to transparent); stats `whiteSpecks`, `whitePixels`.
- `panel.js`: `TROPHY_CLEAN_REV = 2`, `trophyCleanRev`, `needsTrophyClean` revision check, `whiteSpecks`/`cleanRev` in save/clean/backfill, restore clears `cleanRev`; `Stuck-game recovery` subhead, titles, hint, `.row-hint` style, stuck-banner in-place text; capture load-failure text, off/server-changed stop after load, `captureRetryNow` on visibility, `retry in N s` line; PiP `.not-fishing`/`.focus-hold` CSS and logic, focus reason text, disabled Pause/Resume on focus hold.
- `scripts/overnight-export.js`: `nextAt`, `RETRY_MS` 20 s one retry, `busy` single-flight slot, deferred retry, retry clear on success, manual no-retry, `stop()` clears `nextAt`.
- `fishserve.js`: numbered unique snapshot names, temp-write then rename.
- `types.d.ts`: `OvernightStatus.nextAt`.
- Kept from 3.9.134: `autofish.js`, `src/travel.js`, `tests/last-seat.test.js`, `tests/travel.test.js`, last-seat docs, and the panel's last-seat code/labels/banners.
- Tests: `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/trophy-ui.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/result-missing.test.js`, `tests/secret-trophy-behavior.test.js`, `tests/overnight-export.test.js`, `tests/fishserve.test.js` updated from PR #43 (last-seat additions from PR #43 removed).
- Docs/build: `package.json`/`package-lock.json` 3.9.135; `dist/autofish.user.js` rebuilt; fresh 3.9.135 spec/task/release note/release task/plan/manifest; `docs/README.md`, `README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/releases/CHECKLIST.md`; 3.9.134 manifest archived unchanged at `docs/releases/archive/3.9.134.json`.

## 5. Limits

- Live verification covered the hot-swapped 3.9.135 candidate on lofi.town: mount, external resume, last-seat return in winter-cottage, Local capture re-arm/start post, and the visible Stuck-game recovery settings group. Trophy white-particle Clean, PiP while not fishing/focus hold, capture retry-on-failure and stuck-game recovery reload have unit/test coverage only.
- PR #43 was cherry-picked, not merged, so GitHub closes it as replaced rather than merged. Its last-seat implementation, tests and docs are not in 3.9.135.
- Release records and publication are tracked in `TASK-2026-12-27-3.9.135-release.md`.
