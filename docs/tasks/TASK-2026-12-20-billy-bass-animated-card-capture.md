# TASK-2026-12-20 — save Billy Bass cards and fall back at the settle cap

- **Task ID**: `TASK-2026-12-20-billy-bass-animated-card-capture`
- **Ceremony Level**: 2 (Controlled) for capture behavior, saved trophy data and tests; a release is L3 and needs separate owner approval.
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Status**: **IMPLEMENTED in commit `ae40889` (2026-12-20); PUBLISHED in 3.9.127 (tag `v3.9.127` → `7041b54`; CI `50637552044`; source/mirror 1,205,676 / `c33d0548…`; fresh-profile PASS 12.8 s)** with the 250-card cap in `fa91133`; base is published 3.9.126 (`v3.9.126` → `343eb85`).
- **Task Record**: this file
- **Specification**: `docs/specs/2026-12-20-billy-bass-animated-card-capture.md`
- **Execution Scope**: `autofish.js`, `tests/timing.test.js`, rebuilt `dist/autofish.user.js`, `docs/specs/2026-12-20-billy-bass-animated-card-capture.md`, this file, `docs/README.md`.
- **Execution State**: committed in `ae40889`; verification results below; full suite passed on the 3.9.127 release set.
- **Next Action**: published in 3.9.127; no further action.

## What changed

1. **`autofish.js`:** `hasAnimatedCardArt(species)` returns true only for trimmed `"Billy Bass"`. In `recordCatch`, Billy Bass skips `cardFrameSteady` (the 180 ms two-frame steady hold) while keeping the 450 ms reveal wait and the 2500 ms settle cap.
2. **`autofish.js`:** `recordCatch` marks `settleTimedOut` when the settle cap ends the wait and passes the current surface (`uiCanvas || gameCanvas`) when the settle gate missed at the cap. `runCapture` uses `lateFallback = settleTimedOut || attempt > 0` with `allowFallback: lateFallback, gateFrac: lateFallback ? 0.78 : 0.6`. On-time steady captures stay strict; the one bounded 180 ms retry stays unchanged.
3. **Tests:** `tests/timing.test.js` adds the animated-species helper test and a `recordCatch` behavior test for Billy Bass, static-card steady hold, the settle-cap fallback option, and a gate-miss cap that stores a flagged PNG on the first attempt without a retry. Existing source guards and the timeout retry test check the new options.
4. **Build and docs:** this spec/task pair is listed in `docs/README.md`; `dist/autofish.user.js` is rebuilt at 3.9.126 with this fix and the 250-card cap candidate. Release history is unchanged.

## Acceptance checklist

- [x] AC-01 `hasAnimatedCardArt` is true only for trimmed `"Billy Bass"` and false for other species and empty input.
- [x] AC-02 Billy Bass logs after the 450 ms reveal wait with changing frames, before the 2500 ms cap; static cards still need two matching frames 180 ms apart.
- [x] AC-03 A settle-cap capture gets `allowFallback: true` and `gateFrac: 0.78`; a gate miss at the cap passes the current surface; a plausible frame stores a flagged PNG on the first attempt.
- [x] AC-04 On-time steady captures keep `allowFallback: false` and `gateFrac: 0.6`; the one bounded retry and hole/flash rejection are unchanged.
- [x] AC-05 Focused tests, typecheck, rebuild, docs test, `git diff --check` and doctor check pass.

## Verification commands

- `node --test tests/timing.test.js tests/trophy-render.test.js tests/docs.test.js`
- `npm run typecheck`
- `node build-userscript.js`
- `bash .promptkit/scripts/check-doctor.sh`
- `git diff --check`

## Verification result (2026-12-20)

- Focused tests: **101/101 pass** (`tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/docs.test.js`; run on an LF copy because this WSL checkout has CRLF from `core.autocrlf=true`). New tests: the animated-species helper guard, Billy Bass skipping the 180 ms hold after the 450 ms reveal wait, static cards keeping the hold, and the settle-cap first attempt allowing the flagged fallback (including a gate miss at the cap storing a flagged PNG without a retry).
- `npm run typecheck`: exit 0.
- Rebuild: `dist/autofish.user.js` **1,197,898 bytes** (3.9.126 with this fix and the 250-card cap candidate).
- `bash .promptkit/scripts/check-doctor.sh`: exit 0 (advisory state-freshness WARN only).
- `git diff --check`: clean.
- 3.9.127 release gate: full suite 1137 tests (1136 pass, 1 skipped); no live check.
