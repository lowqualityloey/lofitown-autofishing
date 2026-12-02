# TASK-2026-12-01 — 3.9.87: when the cast never lands, say why and keep watching

- **Task ID**: `TASK-2026-12-01-stall-watch-and-recovery`
- **Ceremony Level**: `3`
- **Owner / Current Actor**: Buffy (Freebuff session); owner approved the plan in-thread
- **Status**: `Review` — local build, not published
- **Task Record**: this file
- **Release Notes**: `docs/releases/3.9.87.md`

## Context

A second live 3.9.85 report showed the panel paused on `cast-stall`, banner
`cast stalled — retrying, check for a profile popup`, a large `REEL!` prompt visible at the right of
the game UI, 11 catches, 61 presses (50 of 50 landed), 4 of 4 rare dials, ~100 fps, and then the run
stopped by itself. Two rods and two characters were on the pier, so the screenshot alone cannot prove
whose prompt was visible.

The code path in the shipped 3.9.85 build was unambiguous (each point is what 3.9.87 changed):

- `session.js` paused with `cast-stall` after 90 s without a prompt or dial and called `pauseCore`, so
  the core stopped scanning for 60 s of every retry cycle.
- The retry was bounded (60 s × 3) and then `stopSession(s, at, 'cast-stall')` ended the run.
- Nothing was recorded at the stall, so the banner guessed at a profile popup the panel already detects
  itself, and the stop line printed the raw id: `last stop: cast-stall`.
- A reload was the only repair, and a manual reload of a Flow run ended it unless `Resume after reload`
  was on.

## Specification

The owner-approved 3.9.87 plan (2026-12-01), in full:

1. `'cast-stall'` joins the hold family (`holdCasts: true`, dated `stallSince`, no `pauseCore`); the
   clock stays stopped and the core keeps scanning with no casts. Keep the 60 s retry and 3-retry
   budget; a fresh prompt or dial during the hold resumes immediately; `deliberatePause` stays false;
   `stallSince`/`retries` reset on a catch, a start or a retry.
2. Record `lastStall` on the first tick of each incident (`sinceBubbleMs`, `sinceDialMs`, `retries`,
   presses, presses landed, dials, `lastBubbleCause`, `lastDialCause`, `needsSeat`, `seatState()`,
   `profileOpen`, `playerBlocked`, `typing`, `visible`, the last attempt's `why`, `parseWhy`, `at`);
   expose `__panel.lastStall`, keep it after a stop, include it in the diagnostics export, and print
   one Diagnostics line.
3. Retry exhaustion emits one `stallExhausted` action and stays paused. With **Auto-recover a stuck
   game** on and the 2/hour `reloadGate` free, the panel writes the `autoReload` heartbeat and
   reloads, and the reloaded page continues the same run in both modes with
   `game reloaded after a stuck cast · run continued` and no interrupted row. Guard off or at the cap:
   stop with `cast stalled — 3 retries and still no prompt; reload the game tab` and a worded
   last-stop line.
4. Banner `cast stalled — no prompt or dial for 90 s; retrying 1 of 3` (live count, no profile guess);
   every known stop reason renders in words, never as a raw id.
5. Tests, checks, docs; **no tag, push, PR or publish**.

Explicitly out of scope: prompt-box geometry, colour gate, press/timing and detection heuristics;
walking or spot changes; trophies, missions, capture and the ledger.

## Execution Scope

`session.js`, `types.d.ts`, `panel.js`, `tests/session.test.js`, `tests/result-missing.test.js`,
`tests/panel.test.js`, `tests/simulator.test.js`, `tests/player-block.test.js`, `package.json`,
`package-lock.json`, `dist/autofish.user.js`, `docs/releases/3.9.87.md`, this record,
`docs/STATE.md`, `docs/README.md`, `AUTOFISH.md`, `README.md`.

## Acceptance Criteria

1. A cast-stall pause emits `holdCasts: true` (never `pauseCore`), dates `stallSince`, and is not a
   deliberate pause, so it still counts toward the blind clock.
2. A prompt or dial no older than 3 s resumes the hold at once and frees the casts; an older sighting
   does not.
3. Three retries are counted once each; the fourth stall emits exactly one `stallExhausted` and the
   session stays paused. A second tick emits nothing.
4. A catch resets the retry budget and the hand-off; window and cap stops preempt the hold in Timed
   mode, and Flow ignores both.
5. The panel records one `lastStall` per incident, exposes it, exports it and renders one line.
6. With the guard on and the gate free, the hand-off writes one `cast-stall` auto-reload heartbeat
   (no row) and the reloaded page continues the run with the cast copy; with the guard off or the
   cap reached, it stops with the honest banner and exactly one session row. The same tick's plain
   heartbeat cannot overwrite the repair heartbeat (`autoReloadAt` owns the next 5 s).
7. No raw stop id is ever rendered; a denied repair banner states the measured silence.
8. The evidence quotes `lastBubbleCause`, and `F.status()` actually exposes it.
9. A prompt seen on the tick a Timed window closes does not resume the hold into the stop.
10. Local gates pass; nothing is tagged, pushed or published.

## Evidence

- `npm run typecheck` — exit 0.
- `node --test` — **641/641**.
- `node build-userscript.js` — exit 0; `@version`/`F.version` 3.9.87; **692,120 bytes**; SHA-256
  `63e88762552567af7671ae9eff111aa372663bc2201815e5273f0d45991367c3`.
- `git diff --check` — clean.
- `node scripts/release.js --check` — exit 1 at `no local tag v3.9.87` (expected; nothing published).

## Audit Passes

- **Audit 1** (freebuff-auditor, fresh) found: (a) the stall repair's `autoReload` heartbeat could be
  overwritten by the same tick's periodic/persist heartbeat, ending the run after a reload; (b)
  `lastBubbleCause` was read from `status()` but never exposed there; (c) the worded last-stop line
  was hidden behind the stop banner; (d) the fresh-signal resume ran before the Timed boundary
  preempt. All four were fixed and covered: `writeHeartbeat` refuses to overwrite a repair heartbeat
  for 5 s and both repair paths stamp `autoReloadAt`/`heartbeatAt`; `F.status()` exposes
  `lastBubbleCause`; the stop banner states the measured silence; the window/cap check now precedes
  `signalReturned`. The auditor's structural notes (one repair helper, a smaller panel, one accessor)
  were not taken: this release keeps the 3.9.86 shape that the plan asked to match, and the race is
  fixed at the writer that could lose it.
- **Audit 3** found the exemption was too narrow: a Timed stop lands in `cooldown`, not `idle`, so a
  refused reload in Timed still left a resumable repair heartbeat and could post a second row. The
  suppression now sits inside the live-phase branch (running/paused/waiting write, every other phase
  clears), and a Timed refused-reload case proves one row and no live key from `cooldown`. The
  release note's Timed sentence was corrected to what actually happens: one interrupted row, then
  wait for the window or the cooldown. The plan's "worded last-stop line" is carried by the banner
  (the visible message) and by the `last stop:` line once the banner clears; both say the same fact.
- **Audit 2** found one regression introduced by the 5 s heartbeat guard: a refused reload left the
  `autoReload` heartbeat stored while the panel stopped, so a refresh could resume a stopped run and
  post a second row. `writeHeartbeat()` now exempts idle writes (a stop always owns the clear), and a
  harness case with a throwing `location.reload` asserts the stop posts one row and leaves no live
  heartbeat. It also flagged that a Timed repair landing outside the clock window posts its normal
  row instead of continuing; the release note now says so rather than claiming both modes always
  continue. The structural duplication of the two repair paths remains, deliberately, matching the
  3.9.86 shape the plan asked to mirror.

## Open

- The live BrowserOS check of the hold, the late-prompt resume and the stall reload ran in the
  owner's game tab on 2026-12-01: the stall held the casts with the core scanning and the clock
  stopped, a real prompt resumed the run, the guard-on reload continued the same run, and the
  guard-off stop ended on the worded banner. The temporary continuation banner text and the mounted
  `last stop:` line were not captured (the stop banner outranks it), so both strings stay code-pinned.
- The game-side cause of the friend's stall is still unknown. `__panel.lastStall` (and `stall` in
  `__fish.exportDiag()`) now names the silence, the chair, the profile, the player block, the typing,
  the presses and the card parser's verdict, which is what the next report needs. If the prompt was
  another player's, the evidence will show it through `lastBubbleCause` and the tap verdict; the
  detection geometry was deliberately not changed on a screenshot that cannot prove ownership.
