# 3.9.135 — PR #43 follow-ups: trophy white cleanup, recovery switches, Local capture retry, PiP while not fishing

**Status:** approved for 3.9.135 (release preparation 2026-12-27; publication pending)
**Ceremony:** L2 (Controlled)
**Date:** 2026-12-27 (NZST; 2026-12-27 UTC)
**Owner instruction:** "Go ahead: build and test the 3.9.135 candidate from PR #43, keeping the published 3.9.134 last-seat code and dropping the PR's own last-seat item. Then run the live ego(lite) check, prepare and publish 3.9.135, and close PR #43 as replaced."

## Why

Draft PR #43 (`freebuff/fishing-ui-fixes-and-repair-return-spot`, head `eb66e32`, main commit `50a481d`) carried five owner fixes from 2026-12-26: trophy white-particle cleanup, a grouped Stuck-game recovery UI, a last-seat return, Local capture retry/atomic snapshots and a PiP not-fishing state. Its last-seat item conflicts with the already-published 3.9.134 last-seat feature (per-profile `autofish.lastseat.v1:<profile>`, default `last-seat`, labels from `spotDef`, World Map route and strict arrival rule), and its branch was opened before 3.9.134 shipped.

3.9.135 takes the four non-overlapping items from PR #43 onto the 3.9.134 base (`a34c91e`, 3.9.134 final verification), keeps the published 3.9.134 last-seat code unchanged, and drops PR #43's own last-seat implementation, tests and docs. PR #43 is closed as replaced.

## Decisions

| Decision | Choice |
| :--- | :--- |
| Provenance | PR #43 main commit `50a481d` ("Add five owner fixes: trophy white cleanup, recovery UI, last-seat return, capture retry and PiP focus state") cherry-picked onto `a34c91e` without committing; conflicts resolved by keeping the 3.9.134 last-seat code and the 3.9.134 docs. PR #43's docs-only second commit `eb66e32` was skipped. The work sits on branch `freebuff/3.9.135-pr43-followups` and ships as 3.9.135 on `main`. |
| Kept from PR #43 | Trophy white-particle cleanup (`src/timing.js`, `panel.js`), recovery switches UI (`panel.js`), Local capture retry, atomic unique snapshots and `nextAt` (`scripts/overnight-export.js`, `fishserve.js`, `panel.js`, `types.d.ts`), PiP not-fishing/focus-hold state (`panel.js`), README prose (with the last-seat wording corrected to the 3.9.134 feature), and their tests. |
| Dropped from PR #43 | Its last-seat implementation in `autofish.js` and `src/travel.js`, `tests/travel-seat.test.js`, its `tests/travel.test.js` additions, its `tests/panel.test.js` last-seat harness/tests (`seatSaves`, `saveLastSeat`, `unarmedLastSeat`), its `panel.js` last-seat code (`zoneTitle`, `returnSpotMenuLabel`, `saveLastSeat` calls, PR banner lines), and its docs (`docs/specs`, `docs/tasks`, `docs/reviews` `2026-12-26-ui-recovery-and-return-seat.md`). |
| Kept from 3.9.134 | `autofish.js`, `src/travel.js`, `tests/last-seat.test.js`, `tests/travel.test.js`, the 3.9.134 last-seat docs and panel last-seat code as published: per-profile `autofish.lastseat.v1:<profile>`, default `last-seat`, labels via `spotDef.menuLabel \|\| spotDef.label \|\| spotDef.zoneLabel \|\| id`, banners ending `not travelling; sit manually`. |
| Trophy white cleanup | `src/timing.js` scrub gains a cool-white ambient particle pass: near-white pixels (R,G,B ≥ 236, alpha above `minAlpha`), 4-connected blobs touching transparency with side 10–28 px, area 64–512 px, aspect ≤ 2:1 and fill ≥ 55%, mostly outside the card body rebuilt from the largest eroded non-white core; clear them to transparent and report `whiteSpecks`/`whitePixels` in stats. `panel.js` defines `TROPHY_CLEAN_REV = 2`; `trophyCleanRev(rec)` reads top-level `cleanRev` or `captureClean.cleanRev`; `needsTrophyClean(rec)` returns true for any saved/kept card with a blob whose revision is below 2, so older cards are offered to the two-step **Clean** pass once more; some older-build cleans skip normally; records saved, cleaned or backfilled carry `cleanRev: 2`; backup restore sets `cleanRev: null`. Originals stay in backups. |
| Recovery switches UI | `Session & guards` adds the `Stuck-game recovery` subheading above `Auto-recover a stuck game` and `Recover a stuck catch without reloading`, updates both titles to name the two stages, and adds the hint "In-place recovery tries first at 8 s; if the catch is still stuck, Auto-recover reloads the game at 60 s and continues the run here." (`.row-hint`). The stuck banner names the in-place state using the current latch's evidence only: `trying in-place recovery first`, or `in-place recovery failed (<why>); reload…` with the reload/reload-cap wording. No guard behavior changes. |
| Local capture retry | `scripts/overnight-export.js` adds `state.nextAt` (ISO of the next scheduled post, `null` when stopped), one 20 s retry after a failed non-manual post (failed POST or throwing `exportRun`), then the regular five-minute slot; one in-flight slot shared by interval, retry and manual `now()`; a retry due during a post runs after it unless the post landed or the sampler stopped; a landed post clears the retry and re-arms five minutes; manual `now()` never schedules a retry; `stop()` clears `nextAt` and both timers. |
| Atomic unique snapshots | `fishserve.js` names each snapshot `export-<stamp>.json`, adding `-1`, `-2`… if a file already exists, writes to `.<name>.tmp` and renames it into place, then prunes. `types.d.ts` adds `nextAt: string \| null` to `OvernightStatus`. |
| Local capture panel | The capture line shows `retry in N s` while backing off; returning to the tab retries a down capture at once (`captureRetryNow`); a failed script load reads `no answer at <server> — start "node fishserve.js"; retrying on its own, click to change the address`; turning the capture off or changing the address while the script loads stops the sampler that just installed itself. |
| PiP while not fishing | Fishing is active only while the phase is `running` or `waiting`; otherwise the PiP chip collapses to one status row (`.not-fishing` hides catch count, flow clock, rate and last catch; nodes keep their text). A focus pause shows `Focus session`, disables Pause/Resume with the title `Focus session — fishing resumes when the session ends`, and does not flag the dot warn; the PiP focus reason text reads `Focus session — fishing resumes when the session ends`. |
| Files | `src/timing.js`, `panel.js`, `scripts/overnight-export.js`, `fishserve.js`, `types.d.ts`, `README.md`, tests (`trophy-render`, `trophy-ui`, `timing`, `panel`, `panel-render`, `result-missing`, `secret-trophy-behavior`, `overnight-export`, `fishserve`), version 3.9.135, `dist/autofish.user.js`, docs. |

## Failure modes (FMEA)

| Failure | Detection | Mitigation |
| :--- | :--- | :--- |
| White cleanup removes card art highlights | Shape gate: near-white, small, compact, touching transparency and mostly outside the reconstructed card body | Highlights inside the body or larger/thinner than the gate stay; only matched blobs clear. Existing edge-speck and scrim passes unchanged. |
| Old saved cards never get the new cleanup | `needsTrophyClean` compares `cleanRev` to 2 | Any card with `cleanRev < 2` is offered to Clean; non-targets skip and are stamped 2 so they are not re-scanned again. |
| Duplicate snapshot overwrites another tab's post | Name collision in `data/runs` | Numbered suffix (`-1`, `-2`…) plus temp-write then rename; no torn file on crash. |
| fishserve restart costs a snapshot slot | Failed POST or throwing `exportRun` on a timer post | One 20 s retry (not for manual `now()`), then the five-minute slot; `nextAt` and the panel line show when the next post or retry is due. |
| Retry and interval overlap | `busy` slot | One in-flight post; a retry that comes due during a post runs after it unless the post landed or the sampler stopped. |
| Toggle off/address change during load installs a sampler | Pref or server checked after the script loads | The just-installed sampler is stopped and the state resets to off. |
| PiP looks like active fishing while paused | Phase check (`running`/`waiting`) | `.not-fishing` hides fishing metrics; focus hold disables Resume so it cannot re-pause on the next tick. |
| PR #43 last-seat conflicts with 3.9.134 | Cherry-pick conflicts in `autofish.js`, `src/travel.js`, `panel.js`, tests and docs | Keep the 3.9.134 last-seat implementation and docs; drop PR #43's last-seat code, tests and docs. |

## Acceptance criteria

- **AC-01** White-particle pass clears synthetic near-white edge blobs, leaves card highlights and interior near-white art, reports `whiteSpecks`/`whitePixels`, and existing scrub outputs stay green.
- **AC-02** `cleanRev` 2: new saves and cleans stamp it; legacy cards are offered to Clean; a clean that skips stamps 2; backup restore clears it; the two-step Clean still keeps backups.
- **AC-03** `Session & guards` shows the Stuck-game recovery subheading, both switches, the 8 s/60 s hint and the `Repair return spot` select; the stuck banner names in-place trying/failed states from the current latch's evidence only.
- **AC-04** Overnight sampler: `nextAt` set while armed and null when stopped; one 20 s retry after a failed timer post; no retry for manual `now()`; single in-flight slot; success clears retry and re-arms five minutes.
- **AC-05** fishserve writes unique snapshot names on collision and atomically (`.tmp` then rename); no `.tmp` remains after a successful post.
- **AC-06** Panel capture line shows `retry in N s` while backing off; tab return retries a down capture; load failure text and off/server-changed stop behave as specified.
- **AC-07** PiP chip/card hides fishing metrics when not fishing; focus hold shows `Focus session`, disables Pause/Resume with the focus title, and does not warn the dot.
- **AC-08** 3.9.134 last-seat code and tests stay unchanged and green (labels, default `last-seat`, banners, `tests/last-seat.test.js` 17 tests).
- **AC-09** Focused tests, full suite, typecheck, docs tests, two identical 3.9.135 builds, `git diff --check`, validator, manifest, doctor and the live ego(lite) candidate check pass; 3.9.135 published 2026-12-27; PR #43 closed as replaced.
