# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project Name**: lofitown-autofishing (autofish 3.9.91 - trophy capture phase 1)
- **Current Milestone**: M2 active; M1/M3 closed.
- **Overall Status**: ACTIVE - **3.9.91 is owner-approved and publication-approved (2026-12-05: Gate 0 passed, Gate 1 executing)**: Phase 1 trophy capture - a settle-gate miss stores the full card PNG as a flagged late fallback instead of a permanent `inner-not-settled` loss, every rarity retries once with a 78% gate sample, the settle floors are recalibrated to 0.045 dark / 0.11 cream against the recorded Garden Eel/Walrus boundary, and the lightbox is one position-stable 4:5 stage with a 220 px pixelated sprite minimum and 4:5 capture padding (legacy PNGs letterbox); local gates green and live-verified in Ego Lite at 1330x918 (stage 520x650 at the same x/y for single first-open and multi, 430x703 card contained to 397.6x650, 220 px pixelated sprite, guard 0 tick errors). **3.9.90 is published 2026-12-05** (tag `v3.9.90` → `6fb924c`; `main` CI `47446240329`; source `2026-12-04T23:23:26Z`, mirror `23:23:37Z`; both 771,674 bytes / `5170dd17…`; `release.js --check` 0; fresh-profile PASS): a blocked gift hold now has a deadline — it replans an in-budget dialog action every 2.5 s, grants one retry at 30 s, and at 180 s records the reason plus the dialog's controls, stops the session with `gift-blocked` and leaves the dialog untouched instead of parking the loop forever; dialog controls match on whole words (case, spacing, punctuation, aria-label) instead of exact strings; and a gift-shaped prompt whose art band cannot be read is probed for 2.5 s instead of being cast through, so it is never tapped as a CAST; Skip and Town-Key claim semantics are unchanged; local gates green (679/679 tests, typecheck 0). Prior: **3.9.89 published 2026-12-05**: the result-missing hold now ages on wall time instead of comparing the bot loop's `performance.now()` with `Date.now()` (the 3.9.88 grace was vacuous: ~8 s reload and a ~1.8e9 s copy), and a blocked gift reports its raw reason, dialog text and controls in Diagnostics and `__fish.exportRun()` without changing gift behaviour; local gates: `node --test` green, `tsc --noEmit` clean, `dist/autofish.user.js` rebuilt from source, tagged `v3.9.89` and published; both releases match the tagged build and the automated fresh-profile install/panel check passed. Prior: **3.9.88 published 2026-12-03** (tag `v3.9.88` → `0796a81`; source `00:37:01Z`, mirror `00:38:36Z`; both 755,490 bytes / `2b09c37f…`; `release.js --check` exit 0; fresh-profile PASS; live in-game gift box unverified); 3.9.87 published 2026-12-02 (tag `v3.9.87` → `d8246f2`; main CI `46803715932`; source `03:36:54Z`, mirror `03:37:31Z`; both 692,120 bytes / `63e88762…`; `release.js --check` exit 0; fresh-profile stable install/panel PASS; Firefox remains owner-deferred and unverified). Local gates: 641/641 tests, typecheck 0; the 3.9.87 live hold/resume/reload check passed 2026-12-01. The fresh Chromium 2026-12-02 pass covers every reachable fixed/panel state at both viewports in 3x20 s, including the actual focus mask and 40-card drawer; the original fresh Chromium matrix reported the 1459 40-card drawer at 99.6 / 21.0 / 118.4 and the 1459 expanded/Diagnostics worst at 55.8/83.5, but the stopped-bot alternating A/B did not reproduce the drawer drop: 1459 drawer **142.9 / 7.1**, 1179 drawer **143.4 / 7.1** (expanded **143.2 / 7.1** at both). Classification: **game/temporal variance, not panel/drawer-owned**. Firefox is **owner-deferred to the next version** and remains unverified. Fresh Chromium medians: stopped 143.6 / 7 / 7.1 / 13.9; running idle 135.3 / 7 / 7.2 / 42.0; running Diagnostics 140.0 / 7 / 7.1 / 27.8; collapsed 130.7 / 7 / 13.9 / 90.5; expanded 135.3 / 7 / 7.4 / 41.8; Diagnostics 135.1 / 7 / 7.2 / 174.1; 40-card drawer 129.9 / 7 / 13.8 / 208.7; viewer 140.1 / 7 / 7.1 / 21.0; actual focus mask 134.3 / 7 / 13.8 / 34.9 (`on:true`, `hidden:true`, clears 8,544->13,951); 1459x954 expanded 126.2 / 7 / 13.9 / 55.8; 1459x954 Diagnostics 119.2 / 7 / 14.1 / 83.5; 1459x954 40-card drawer 99.6 / 7 / 21.0 / 118.4 (the prior 1459 running 126.7 / 7 / 14.0 / 132.4 is retained for comparison). The original matrix's strict worst ≤50 fails collapsed/Diagnostics/drawer and all three 1459 states; its 1459 drawer fps/p95 misses are not reproduced by the A/B above. p50 7 ms PASS; lockDial 4.25–4.56 ms/2.1–3.1% PASS; readback canvas2d 0 and alloc 0.00 MB/s PASS; tick errors 0 PASS; panel tick p95 remains 10.57 ms >4; same-build soak 138.6 fps / p95 13.4 / worst 45.5, heap +5.1 MB, 0 tick errors, 6/26 detector-blind and 2/26 p95 misses. Current-session dial locked 1.1 s and catch cards observed for 0.84 s (dismissed 8 ms after the catch record), so the 3x20 s transient states are **unreachable**, not omitted; all observed LoAF long tasks are game-chunk. Live Firefox remains **unverified in this Chromium-only environment**; its owner-gated historical real signed-in Developer Edition matrix and 30-minute soak remain recorded (stopped 143.2/7/7/13.9; running 96.9/7/20.9/104.4; focus preference 62.2/13.9/27.9/55.7 with Firefox mask not armed; 1459x954 83.1/7/27.9/139.3; soak 87.5 median, p95 30/186, worst 452, 6 high-severity detector-blind), were not rerun in this Chromium-only pass. A temp-path build from current source is **byte-identical** to `dist/autofish.user.js` (692,120 bytes / `63e88762…`, full content identical); only writing the tracked dist remains blocked by Windows EPERM. No synthetic hold, no source change; 3.9.87 was published 2026-12-02.
- **Current Working Branch**: `main` (3.9.88 published from tag `v3.9.88` → `0796a81`; 3.9.89 is published from tag `v3.9.89` → `a5362c2`; 3.9.90 is published from tag `v3.9.90` → `6fb924c`).
- **Git Client**: native Git per checkout: WSL Git in the primary, Windows Git in this worktree (`core.autocrlf=true`).
- **Last Updated**: 2026-12-05
- **Engine Version**: v2.10.1 @ unknown
- **Runtime**: Node v26.13.1 (WSL)

---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/releases/CHECKLIST.md` is the release gate; prior 3.9.78/3.9.79 specs shipped.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-05-3.9.91-trophy-capture.md` (owner-approved local build 2026-12-05; publication approved 2026-12-05, Gate 0 passed, Gate 1 executing; plan in `docs/releases/3.9.91-publication-plan.md`). Prior: `docs/tasks/TASK-2026-12-05-3.9.90-gift-escape.md` (3.9.90 published 2026-12-05: bounded gift holds — 2.5 s replan, one 30 s retry, a 180 s escape that records its evidence and stops the session; whole-word control matching; a bounded probe for a gift-shaped prompt whose art band cannot be read; Skip and Town-Key claim semantics unchanged; no Phase 1+ work). Prior: `docs/tasks/TASK-2026-12-05-3.9.89-hotfixes.md` (3.9.89 local build 2026-12-05: the result-missing reload grace on wall time plus a behavioural regression test, and gift blocked-reason/dialog-text diagnostics with no gift behaviour change). Prior: `docs/tasks/TASK-2026-12-01-stall-watch-and-recovery.md` (3.9.87 published 2026-12-02; cast-stall watching hold + immediate late-prompt resume, stall evidence and copy, one `stallExhausted` hand-off to a bounded reload that continues the run). Prior: `docs/tasks/TASK-2026-12-01-stuck-catch-recovery.md` (3.9.86 built locally 2026-12-01; `result-missing` hold + self-resume, bounded 60 s auto-reload, latch evidence).
- **Key Source Files (released)**: `session.js`, `panel.js`, `types.d.ts`, `tests/panel.test.js`, `tests/session.test.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `install.html`, `docs/releases/3.9.79.md`, `docs/releases/CHECKLIST.md`, `docs/reviews/2026-11-29-3.9.79-impeccable-audit.md`, `docs/tasks/TASK-2026-11-29-release-3.9.79.md`, `docs/*`.
- **Release Files (3.9.90, published)**: `src/gift.js`, `autofish.js`, `panel.js`, `session.js`, `types.d.ts`, `tests/gift.test.js`, `tests/session.test.js`, `tests/status.test.js`, `package.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.90-gift-escape.md`, `docs/tasks/TASK-2026-12-05-3.9.90-gift-escape.md`, `docs/releases/3.9.90.md`, `README.md`, `AUTOFISH.md`, this file and `docs/README.md`; tag `v3.9.90` → `6fb924c`; source `2026-12-04T23:23:26Z`, mirror `23:23:37Z`; both 771,674 bytes / `5170dd17…`; `release.js --check` 0; fresh-profile PASS (266×548 px, 0 guard errors).
- **Release Files (3.9.89, published)**: `src/diagnostics.js`, `autofish.js`, `panel.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/gift.test.js`, `package.json`, `dist/autofish.user.js`, `docs/releases/3.9.89.md`, `docs/tasks/TASK-2026-12-05-3.9.89-hotfixes.md`, `README.md`, `AUTOFISH.md`, this file and `docs/README.md`; tag `v3.9.89` → `a5362c2`; source `2026-12-04T22:55:50Z`, mirror `22:56:02Z`; both 758,953 bytes / `3ab6498b…`; `release.js --check` 0; fresh-profile stable install/panel PASS (266×548 px, 0 guard errors).
- **Release Files (3.9.88, published)**: `autofish.js`, `panel.js`, `src/gift.js`, `src/trophystar.js` (new), `build-userscript.js`, `types.d.ts`, `tests/gift.test.js`, `tests/trophystar.test.js` (new), `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/fixtures/shiny-puffer.json` + `tests/fixtures/shiny-puffer.rgba.deflate` (new), package files, `dist/autofish.user.js` (**755,490 bytes** / `2b09c37f…`), `docs/releases/3.9.88.md`, README, this file and `docs/README.md`; tag `v3.9.88` → `0796a81`; source `00:37:01Z`, mirror `00:38:36Z`; both 755,490 bytes / `2b09c37f…`; `release.js --check` 0; fresh-profile stable install/panel PASS.
- **Release Files (3.9.87, published)**: `session.js`, `types.d.ts`, `panel.js`, `tests/session.test.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/simulator.test.js`, `tests/player-block.test.js`, package files, `dist/autofish.user.js` (**692,120 bytes**), `docs/releases/3.9.87.md`, the task record, README, AUTOFISH, this file and `docs/README.md`; tag `v3.9.87` → `d8246f2`; source and mirror published 2026-12-02; fresh-profile stable install/panel PASS. Prior release files (3.9.85, published): `autofish.js`, `panel.js`, `session.js`, `src/gift.js`, `src/loop.js`, `scripts/fresh-profile-check.js`, the focus/session/gift/panel tests, `dist/autofish.user.js` (670,235 bytes), tag `v3.9.85` → `4fc8b72`.
- **Verification Commands (Scoped)**: `npm run typecheck`, `node --test`, `node build-userscript.js`, `node scripts/release.js --check`; for capture/overnight work, use the fishserve smoke, overnight report and capture review documented in their files.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-05-3.9.91-trophy-capture`
- **Task Record**: `docs/tasks/TASK-2026-12-05-3.9.91-trophy-capture.md`
- **Ceremony Level**: `2`
- **Specification**: `docs/specs/2026-12-05-3.9.91-trophy-capture-fallback.md`
- **Execution Scope**: `src/timing.js`, `autofish.js`, `panel.js`, `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/panel.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.91-trophy-capture-fallback.md`, `docs/tasks/TASK-2026-12-05-3.9.91-trophy-capture.md`, `docs/releases/3.9.91.md`, `docs/README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/STATE-ARCHIVE.md`
- **Execution State**: `3.9.91 owner-approved local build 2026-12-05: 684/684 tests, typecheck 0, dist 776,913 bytes / 2c59f2e3…, version/header/core 3.9.91; live-verified in Ego Lite at 1330x918 (stage 520x650, OBB 430x703 -> 397.6x650 contain, sprite 220 px pixelated, guard 0 tick errors; position-stable shell: single first-open vs multi both stage 520x650 at x318.5/y67, dock y733, meta y745.03, hidden nav kept its slot and refused focus); publication approved 2026-12-05 (Gate 0 + Gate 1); Gate 0 passed (STATE 126 lines / 5,904 tokens after final wording edits, doctor exit 0); Gate 1 executing the approved sequence`
- **Mapped `pk:tasks` Status**: `Review`
- **Active Task Pointer**: `TASK-2026-12-05-3.9.91-trophy-capture`
- **Owner / Current Actor**: Lead (loey_space session); owner release approver
- **Start Time**: `2026-12-05`
- **Current Revision**: 3.9.91 release on `main` (publication approved; 776,913 bytes / `2c59f2e3…`); prior published `v3.9.90` → `6fb924c` (771,674 bytes / `5170dd17…`).
- **Next Action**: Gate 0 passed (2026-12-05). Execute the approved Gate 1 sequence in `docs/releases/3.9.91-publication-plan.md`: release commit/tag, push, exact-SHA CI, source release, mirror publication, fresh-profile and stable-URL checks, then the post-release records. No force-push. Remaining field check: a real gate-miss catch to see the flagged fallback and a 4:5 padded new PNG (RNG-gated); the shell is position-stable (single first-open and multi both stage 520x650 at x318.5/y67, meta y745.03). The live in-game TownKey box and the live Firefox matrix are still unverified from earlier slices.

---

## 4. Locked Technical Invariants (Do Not Undo)
Document non-negotiable architectural decisions agreed upon during pairing sessions. Every **actual invariant entry** is a human-approved rule that carries an inline source: a confirmed decision ID (`DECISION-*`) or an explicit pre-existing project policy (`policy:` plus a project-relative path). An entry without one of those two sources is not an invariant.

**Illustrative syntax — not invariant entries.** The fenced lines below show only the required `source:` shape. They are placeholders, not locked or human-approved rules, and must never be copied into a tracker as policy:

```text
<invariant> — source: DECISION-<spec-slug>-<nnn>
<invariant> — source: policy: <project-relative path>
```

A candidate learning, derived PromptKit baseline, or unverified recommendation is never human-approved or locked without one of those sources. Keep it in §4A until the human decision is recorded (`protocols/context-sync.md` §3.1).

A contradiction between a detected project document and a confirmed decision is not a §4 entry: the Intake Record owns those divergence rows (`protocols/discovery-intake.md` §G). A precedence statement about a detected project document belongs in §4 only when a human approved it and it cites its `DIVERGENCE-*` row or policy path; an unsupported override claim stays out of the tracker.

**Empty state — not an invariant entry.** Until a pairing session locks a real decision, leave §4 without entry bullets; keep only this guidance and never pre-fill an entry.

---

## 4A. Candidate Learnings (Unpromoted)

Staging area for rules observed during sessions but not yet approved as invariants. Entries here are **never pre-filled** and are non-authoritative: agents must not treat them as policy, quote them as invariants, or copy them into project guardrails. Promotion requires a recorded human decision (`approved` / `rejected` / `deferred`) with approver, date, evidence reference, and destination (see `protocols/context-sync.md` §3.1).

| Date | Proposed Rule | Source / Evidence | Scope | Status | Human Decision (approver, date, destination) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| not tracked | not tracked | not tracked | not tracked | not tracked | not tracked |

---

## 5. Known Blockers, Risks & Open Questions
- **Blockers**: none for 3.9.87 publication; Firefox is a **deferred gate**, not a pass. The original fresh 1459 drawer miss (99.6 / 21.0 / 118.4) was not reproduced by the stopped-bot A/B (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1). Accepted residuals: panel tick p95 10.57 >4 ms, earlier game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts. Live Firefox remains owner-gated and unverified; its historical matrix fails 80%-of-paused overhead (running 96.9 / 143.2, 1459 83.1), 1459 worst 139.3 >120, and the soak 12/30 p95 >33 / 10/30 worst >120 with 452 ms and 6/30 detector-blind. Chromium's actual focus mask and 40-card drawer are reached; exact 3x20 s dial/catch is unreachable at 1.1 s / 0.84 s, not omitted. The published dist is 692,120 bytes / `63e88762…` and was served by both releases; no code blocker.
- **Architectural Questions**: none open.
- **Open questions**: field-only live catches and long-run budget edges remain open; the accepted boundaries and synthetic coverage are recorded in the task record.
- **Technical Debt & Risks**: user-account automation risk; **Gecko frame-budget risk (live Firefox unverified in this environment)** is the owner-gated historical matrix: running 96.9 / 7 / 20.9 / 104.4, 1459 83.1 / 7 / 27.9 / 139.3, soak 87.5 median / p95 30 (186 max) / worst 452, 6 high-severity detector-blind; the real Firefox session shows core detector cost (snapshot 8.5-11 ms/call at 28-30/s and findBubble 2.4-4.0 ms/call at 78-100/s) with only 3.01-4.13 ms lockDial; that historical Firefox 452 ms frame stall and 6 high-severity detector-blind warnings remain unresolved and are not reproduced here. Fresh Chromium long tasks are game-chunk only (LoAF `FrameRequestCallback`, no userscript script). The original worst medians remain recorded (90.5-208.7 at 1179 collapsed/Diagnostics/drawer; 55.8/83.5 at 1459 expanded/Diagnostics; 118.4 at the 1459 40-card drawer), but the 1459 drawer's 99.6/21.0/118.4 was **not reproduced** by the stopped-bot A/B and is classified as game/temporal variance, not panel-owned. Firefox heap remains unmeasured (owner-gated), so no Firefox heap pass is claimed. `main` is checked out in both trees; fishserve/dashboard ports can differ by checkout, so verify the capture address before a live pass.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`; the 2026-11-17/18 rows below are compact pointers to their archived full records.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | Focus pauses the run with a named reason, draws nothing, and releases only when the session ends or the toggle clears; prompt hiding was withdrawn after three attempts. `focusPref` stores the setting, not the live hold; a focus tick takes over a guard pause. | `AUTOFISH.md` 3.9.38-3.9.40; `docs/STATE-ARCHIVE.md` |
| 2026-11-18 | Unknown worklist | `__fish.log().worklist` classifies the cumulative unknown map at read time (`resolved`/`fragment`/`nonFish`/`open`); display aliases cover Pharaoh Cuttlefish and Golden Canny; released v3.9.49. | `AUTOFISH.md` 2026-11-18; `docs/STATE-ARCHIVE.md` |

---

## 7. Next Immediate Actions (Queued)
1. 3.9.91 trophy capture is **owner-approved and publication-approved** (2026-12-05, Gate 0 + Gate 1; 776,913 bytes / `2c59f2e3…`; 684/684 tests, typecheck 0). Gate 0 passed (STATE 126 lines / 5,904 tokens after final wording edits, doctor exit 0); Gate 1 executes the approved sequence in `docs/releases/3.9.91-publication-plan.md`. Field checks: the next live OBB-class card (flagged fallback quality) and a real 4:5 padded new capture.
2. Prior: 3.9.88 published 2026-12-03 (tag `v3.9.88` → `0796a81`, 755,490 bytes / `2b09c37f…`; source `00:37:01Z`, mirror `00:38:36Z`), and 3.9.87 before it (tag `v3.9.87` → `d8246f2`, 692,120 bytes). The stopped-bot A/B remains clean at both viewports (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1; expanded 143.2 / 7.1 at both); the original 1459 drawer miss is game/temporal variance, not panel-owned. Firefox is **deferred** and not measured. Accepted residuals remain panel tick p95 10.57 >4, earlier game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts; they are not passes.
3. Phase 1 trophy capture is built locally in 3.9.91 and awaits review; the rest of Phase 1+ from the 3.9.88 audit is unbuilt and needs its own spec: glass chime chips, volume slider, Billy Bass animation, and the readback/dpr/panel-render performance work.
4. Field watches: anywhere-prompt false positives at untested sizes, and the v3.9.74 fullscreen smoke test.
5. Missions-bot remains signed off; live claim action is still open after the auto-grant observation, and Cozier status remains unanswered in the D1 record.

---

## 8. Session Continuity Log
Compact record of pairing sessions (rows 2026-11-29..2026-12-05 archived in `docs/STATE-ARCHIVE.md`):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-05 | Lead (loey_space session) | 3.9.91 publication approved (Gate 0 + Gate 1) | Owner approved both gates; 27 §8 rows and 14 §9 rows archived byte-for-byte in `docs/STATE-ARCHIVE.md` under `## Archived 2026-12-05`; `docs/STATE.md` 164 lines / 46,615 bytes / 11,654 tokens -> 126 lines / 23,249 bytes / 5,812 tokens at the checkpoint (5,904 after final wording edits); `check-doctor.sh` exit 0. Gate 1 executing the approved remote sequence. | `docs/releases/3.9.91-publication-plan.md`; `docs/STATE-ARCHIVE.md`; `docs/STATE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-05 (3.9.91 publication) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner approved Gate 0 + Gate 1); verification=Gate 0 passed (126 lines / 5,904 tokens after final wording edits, doctor exit 0); Gate 1 executing; evidence in the task/release records; outcome=pending-publication |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
