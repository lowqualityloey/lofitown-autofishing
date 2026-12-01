# TASK-2026-12-01 — 3.9.86: a stuck catch can no longer freeze a run

- **Task ID**: `TASK-2026-12-01-stuck-catch-recovery`
- **Ceremony Level**: `3`
- **Owner / Current Actor**: Buffy (Freebuff session); owner approved the plan in-thread
- **Status**: `Review` — local build, not published
- **Task Record**: this file
- **Release Notes**: `docs/releases/3.9.86.md`

## Context

A live 3.9.85 panel was reported frozen for **50 minutes**: chip `RESULT-MISSING`, banner
"no fishing result — the game is input-locked; reload the game tab, then start again", `Timer 50 min
paused`, `catches 74`, `presses 394`. The latch itself is correct — a winning attempt can be
accepted and its result never delivered — but the response was not: `pauseCore` stopped the one
thing that could see a late result, `resume` was refused, and the only exit was a reload that ended
the run's remaining time. `Resume after reload` was off by default, so nothing recovered.

The open question the release had to answer: is this a game that never sends the result, or a card
the bot cannot read? 3.9.85 recorded only attempts/presses/dials, which cannot tell those apart.

## Specification

The owner-approved 3.9.86 plan (2026-12-01), in full:

1. The latch becomes a hold (`holdCasts: true`, dated `resultSince`), the clock stays stopped, the
   core keeps scanning with no presses; `resume` is still refused.
2. `tickPaused` resumes the run when the latch fact clears; window/cap stops stay; a latch older
   than 10 minutes stops the session with `stopReason: 'result-missing'`.
3. The auto-reload grace goes 15 s → 60 s; an auto-reload continues the same run in both modes
   (`mode`, `fishingMs`, `catchCount`, `startedAt`), posts no interrupted row and banners
   `game reloaded after a stuck catch · run continued`; the 2-per-hour reload gate stays.
4. A new Safety guard, **Auto-recover a stuck game** (default on), can turn the navigation off.
5. The heartbeat carries `todayMs`, so a continued Timed run spends the same daily budget.
6. `F.resultMissingAttempt` carries `parseWhy`, `shapeWhy`, `cardFrac`, `sinceCardMs`,
   `sincePromptMs`; the `result missing` log line and `__fish.exportRun()` carry them, and one
   Diagnostics line renders the last hold (kept as `lastResultMissing` after recovery).
7. Honest copy: `no result for N s — the game has not answered the last catch; the clock is held`
   (+ `— reloading to recover` / `— reload the game to recover`), chip `NO RESULT`, `Reload game`
   stays primary; "input-locked" is removed because it was never measured.
8. Tests, checks and docs; **no tag, push or publish**.

Explicitly out of scope: dial/press/timing changes, new card-detection heuristics, trophies,
missions, capture and the ledger.

## Execution Scope

`session.js`, `types.d.ts`, `src/diagnostics.js`, `autofish.js`, `panel.js`, `tests/session.test.js`,
`tests/result-missing.test.js`, `tests/panel.test.js`, `tests/simulator.test.js`,
`tests/watchdog.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`,
`docs/releases/3.9.86.md`, this record, `docs/STATE.md`, `docs/README.md`, `AUTOFISH.md`,
`README.md`.

## Acceptance Criteria

1. A latched tick emits `holdCasts: true` (never `pauseCore`), leaves the clock where it was, and
   records `resultSince`.
2. While held, further ticks add no fishing time and lift nothing; `resume` is refused.
3. The tick where the latch fact clears resumes the run and frees the casts.
4. A latch older than 10 minutes stops the session with `stopReason: 'result-missing'`.
5. Window and daily-cap stops still preempt the hold.
6. A Flow and a Timed auto-reload both restore the same run with no prompt and no row, and the
   timed run still records one honest row when it is stopped later.
7. A manual reload keeps the old Continue Flow / Start fresh behaviour.
8. The 60 s grace and the 2/hour cap bound the reload; the new guard's default is on.
9. The latch evidence distinguishes `parseWhy: 'empty'` (no card at all) from other parse failures,
   and the evidence survives the clear.
10. A card landing ~12 s after the dial is dismissed once and the run continues.

## Evidence

| Check | Result |
| :--- | :--- |
| `npm run typecheck` | exit 0 (`tsc --noEmit`) |
| `node --test` | 616/616 passing |
| `node build-userscript.js` | exit 0; `@version`/`F.version` 3.9.86; **679,318 bytes** |
| SHA-256 | `ada29906a6da47f2a5996734671c802b1f9d065d42a2f2e5c7a8b7924f0e3d53` |
| `git diff --check` | clean |
| `node scripts/release.js --check` | exit 1 — `no local tag v3.9.86` (expected; nothing published) |
| Live BrowserOS neo check | **owed**: the hold→resume and the 60 s reload path need a real game session, which is the owner's step |

## Files

| File | Change |
| :--- | :--- |
| `session.js` | `resultSince`; `RESULT_STOP_MS`; `result-missing` joins the seat/gift hold family; `runningAgain` frees the hold; `tickPaused` resumes on the clearing fact and stops after 10 min |
| `types.d.ts` | `resultSince`; `ResultMissingEvidence`; `resultMissingAttempt` / `lastResultMissing` |
| `src/diagnostics.js` | evidence fields at `mark()`; `lastResultMissing` survives `clear()`; one log line |
| `autofish.js` | `cardLookAt`, `cardFrac`, `shapeWhy` tracked for the latch; `status().lastResultMissing` |
| `panel.js` | 60 s grace; auto-continue in `checkInterrupted`; `todayMs` in the heartbeat; guard toggle and pref; last-hold Diagnostics line; `NO RESULT` chip; honest copy |
| tests | session hold/resume/stop; simulator late card; result-missing evidence and copy; panel auto-continue both modes plus the manual path; chip pin |
| `dist/autofish.user.js` | rebuilt at 3.9.86, 679,318 bytes |

## Audit Passes

Three reviewer passes ran on the candidate. The first found two real defects and both are fixed with
tests: the hold copy was keyed to the raw core latch, so an idle, seat-paused or stopped run could
show `no result … the clock is held` (and a latched core behind a seat pause hid the chair warning);
and the hold's daily-cap check compared the pre-session base alone, so it could never fire. The
fixes: one `resultMissingNow()` hold predicate drives the chip, banner, primary action and dataset;
the grace reads `status.resultMissingAt` (no second timer); the hold's cap check now adds the
session's own fishing, with behavioural window and cap tests; `live.mode` is restored from the
heartbeat; and one `autoRecoverOn()` accessor owns the default-on rule. The second pass reproduced
the table of states in a real panel mount and found no defect; the third pass reviewed the accessor
refactor. The live BrowserOS leg remains the owner's step.

## Risks & Open Questions

- The latch's evidence now separates a silent game from an unreadable card, but only a live
  occurrence will say which one the friend's tab hit. The next report should quote the Diagnostics
  line.
- The 10-minute hard stop is a design bound, not a measurement; if a real card can take longer than
  that, the stop reason will say so.
- The auto-reload navigates the page; the guard exists because that is a real side effect, and the
  2/hour cap exists so a broken page cannot loop.
