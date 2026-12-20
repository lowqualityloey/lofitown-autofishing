# SPEC-2026-12-20 — save Billy Bass cards and fall back at the settle cap (L2)

- **Status**: IMPLEMENTED in commit `ae40889` (2026-12-20); published in 3.9.127 (tag `v3.9.127` → `7041b54`; CI `50637552044`; source/mirror 1,205,676 / `c33d0548…`; fresh-profile PASS 12.8 s) with the 250-card cap in `fa91133`. Base published 3.9.126 (tag `v3.9.126` → `343eb85`).
- **Ceremony**: L2 (Controlled). Capture behavior, saved trophy-card data and tests. A release is L3 and needs separate owner approval.
- **Task record**: `docs/tasks/TASK-2026-12-20-billy-bass-animated-card-capture.md`
- **Owner request**: 2026-12-20: "Fix the Billy Bass Secret card capture so it saves a PNG: skip the 180 ms steady-card wait for the only animated fish card (or otherwise handle animated card art), and allow the flagged fallback when the settle cap runs out. Add tests and rebuild the userscript; do not release unless I ask."
- **Evidence**: live IndexedDB has two Billy Bass Secret records (`1.86 kg $2376 Decent`, `1.4 kg $2175 Decent`) with `blob: null` and `captureError: "inner-not-settled"`. The game bundle gives Billy Bass the only animated card art (29 frames, 50×28, about 6 fps, looping). Two old saved Billy Bass PNGs pass the settle gates at gate fractions 0.6 and 0.78 (opaque 0.99–1.0, white 0.008–0.039, cream 0.258–0.319, dark 0.131–0.153), so the animation timing is the trigger, not the colours.

## 1. Problem

`recordCatch` waits for the catch card to settle before it captures a trophy card. It does two things:

1. `cardFrameSteady` needs two inner-card samples at least 180 ms apart that are nearly identical.
2. At the 2500 ms settle cap it runs the first `captureCardBlob` attempt with `allowFallback: false, gateFrac: 0.6`.

Billy Bass card art loops at about 6 fps (a new frame about every 167 ms), so two frames 180 ms apart never match. The steady wait always runs to the 2500 ms cap. At the cap, if the settle gate misses, the first attempt rejects with `inner-not-settled`; the 180 ms retry reads another animation frame and can reject again. The result is a stored record with no PNG.

## 2. Goals

- **G1 — Skip the steady hold for Billy Bass.** Only Billy Bass has animated card art. Skip the 180 ms steady hold for that species. Keep the 450 ms reveal wait and the 2500 ms settle cap.
- **G2 — Allow the flagged fallback at the settle cap.** When the 2500 ms cap ends the wait, the first capture attempt uses the grown gate sample (`gateFrac: 0.78`) and `allowFallback: true`. If the settle gate missed at the cap, pass the current card surface (`uiCanvas || gameCanvas`) so the fallback can still read the frame.
- **G3 — Keep the old paths.** Static cards keep the steady hold; on-time captures keep the strict first attempt and the one 180 ms retry; a transparent hole or white flash still stores no PNG.

## 3. Non-goals

- No live game test, no release, tag, push or version bump.
- No change to the 250-card cap candidate, the trophy UI, the viewer, or IndexedDB.
- No change to `captureCardBlob`, `cardFrameSteady`, gate thresholds or the retry count.

## 4. Design

- `autofish.js` gets `hasAnimatedCardArt(species)`, true only for trimmed `"Billy Bass"`.
- `recordCatch` skips `cardFrameSteady` when `hasAnimatedCardArt(rec.species)` is true. It uses `{ state: null, ready: true }`, so the reveal wait (`trophyAnimMs`, 450 ms) and the settle cap still gate the capture.
- `recordCatch` records `settleTimedOut = true` when the settle cap ends the wait. In the gate-miss branch at the cap it also sets `cardSurface = ref` so the current surface is read.
- `runCapture` uses `lateFallback = settleTimedOut || attempt > 0` and passes `allowFallback: lateFallback, gateFrac: lateFallback ? 0.78 : 0.6`. A plausible cap frame stores a PNG with `meta.fallback: "inner-not-settled"` and `meta.settled: false`; no retry is needed when that PNG is saved.

## 5. Acceptance criteria

- **AC-01** `hasAnimatedCardArt` is true only for `"Billy Bass"` (trimmed) and false for other species and empty input.
- **AC-02** Billy Bass logs after the 450 ms reveal wait with changing frames, before the 2500 ms cap; static cards still need two matching frames 180 ms apart.
- **AC-03** When the settle cap runs out (never-steady settled frames, or a gate miss), the first capture attempt gets `allowFallback: true` and `gateFrac: 0.78`; a plausible frame stores a flagged PNG on that first attempt, and a gate miss at the cap passes the current surface.
- **AC-04** An on-time steady capture keeps `allowFallback: false` and `gateFrac: 0.6`; the one bounded retry and the hole/flash rejection are unchanged.
- **AC-05** Focused timing, trophy-render and docs tests pass; `npm run typecheck`, the rebuild, `git diff --check` and the doctor check pass.

## 6. Verification commands

- `node --test tests/timing.test.js tests/trophy-render.test.js tests/docs.test.js`
- `npm run typecheck`
- `node build-userscript.js`
- `bash .promptkit/scripts/check-doctor.sh`
- `git diff --check`
