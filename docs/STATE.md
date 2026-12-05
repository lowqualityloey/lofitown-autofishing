# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing (autofish 3.9.92 — panel polish).
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: ACTIVE — **3.9.92 local build live-verified 2026-12-05; publication approved 2026-12-05, executing**: Billy Bass 29-frame lightbox animation, glass chime chips, 60–180 step-5 range; gates green (687/687, typecheck 0, dist 785,822 bytes / `3d2cf9a6…`); live pass 29 frames, reduced motion, stage stable, guard 0. Gate 0 executed; Gate 1 approved 2026-12-05; publication executing. **3.9.91 published 2026-12-05**: tag `v3.9.91` → `ad736c7`, 776,913 bytes / `2c59f2e3…`, `release.js --check` 0, fresh-profile PASS; 3.9.90 and earlier in `docs/STATE-ARCHIVE.md`.
- **Branch**: `main`; 3.9.92 release approved 2026-12-05, publication executing. **Updated**: 2026-12-05.
- **Residuals**: Firefox owner-deferred/unverified; live TownKey box unverified; real late-fallback badge and 4:5 padded capture RNG-gated.

---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/releases/CHECKLIST.md` is the release gate; prior 3.9.78/3.9.79 specs shipped.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-05-3.9.92-panel-polish.md` (local build live-verified 2026-12-05; Gate 0 §1 compaction executed, doctor exit 0; Gate 1 approved 2026-12-05; publication executing; spec `docs/specs/2026-12-05-3.9.92-panel-polish.md`; plan `docs/releases/3.9.92-publication-plan.md`). Prior: `docs/tasks/TASK-2026-12-05-3.9.91-trophy-capture.md` (published 2026-12-05 as tag `v3.9.91` → `ad736c7`; CI `47453258301`; source/mirror 776,913 bytes / `2c59f2e3…`; `release.js --check` 0; fresh-profile PASS; plan in `docs/releases/3.9.91-publication-plan.md`). Prior: `docs/tasks/TASK-2026-12-05-3.9.90-gift-escape.md` (3.9.90 published 2026-12-05: bounded gift holds — 2.5 s replan, one 30 s retry, a 180 s escape that records its evidence and stops the session; whole-word control matching; a bounded probe for a gift-shaped prompt whose art band cannot be read; Skip and Town-Key claim semantics unchanged; no Phase 1+ work). Prior: `docs/tasks/TASK-2026-12-05-3.9.89-hotfixes.md` (3.9.89 local build 2026-12-05: the result-missing reload grace on wall time plus a behavioural regression test, and gift blocked-reason/dialog-text diagnostics with no gift behaviour change). Prior: `docs/tasks/TASK-2026-12-01-stall-watch-and-recovery.md` (3.9.87 published 2026-12-02; cast-stall watching hold + immediate late-prompt resume, stall evidence and copy, one `stallExhausted` hand-off to a bounded reload that continues the run). Prior: `docs/tasks/TASK-2026-12-01-stuck-catch-recovery.md` (3.9.86 built locally 2026-12-01; `result-missing` hold + self-resume, bounded 60 s auto-reload, latch evidence).
- **Key Source Files (released)**: `session.js`, `panel.js`, `types.d.ts`, `tests/panel.test.js`, `tests/session.test.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `install.html`, `docs/releases/3.9.79.md`, `docs/releases/CHECKLIST.md`, `docs/reviews/2026-11-29-3.9.79-impeccable-audit.md`, `docs/tasks/TASK-2026-11-29-release-3.9.79.md`, `docs/*`.
- **Release Files (3.9.92, live-verified, publication approved 2026-12-05)**: `panel.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/trophy-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.92-panel-polish.md`, `docs/tasks/TASK-2026-12-05-3.9.92-panel-polish.md`, `docs/releases/3.9.92.md`, `docs/releases/3.9.92-publication-plan.md`, `docs/README.md`, `AUTOFISH.md`, `docs/STATE-ARCHIVE.md` (Gate 0 append), this file; Gate 1 approved 2026-12-05, release sequence executing.
- **Release Files (3.9.91, published)**: `src/timing.js`, `autofish.js`, `panel.js`, `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/panel.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.91-trophy-capture-fallback.md`, `docs/tasks/TASK-2026-12-05-3.9.91-trophy-capture.md`, `docs/releases/3.9.91.md`, `docs/releases/3.9.91-publication-plan.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/STATE-ARCHIVE.md`, and `docs/README.md`; tag `v3.9.91` → `ad736c7`; source `2026-12-05T00:18:01Z`, mirror `00:18:48Z`; both 776,913 bytes / `2c59f2e3…`; `release.js --check` 0; fresh-profile PASS 18.8 s (266×548 px, 0 guard errors).
- **Release Files (3.9.90, published)**: `src/gift.js`, `autofish.js`, `panel.js`, `session.js`, `types.d.ts`, `tests/gift.test.js`, `tests/session.test.js`, `tests/status.test.js`, `package.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.90-gift-escape.md`, `docs/tasks/TASK-2026-12-05-3.9.90-gift-escape.md`, `docs/releases/3.9.90.md`, `README.md`, `AUTOFISH.md`, this file and `docs/README.md`; tag `v3.9.90` → `6fb924c`; source `2026-12-04T23:23:26Z`, mirror `23:23:37Z`; both 771,674 bytes / `5170dd17…`; `release.js --check` 0; fresh-profile PASS (266×548 px, 0 guard errors).
- **Release Files (3.9.89, published)**: `src/diagnostics.js`, `autofish.js`, `panel.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/gift.test.js`, `package.json`, `dist/autofish.user.js`, `docs/releases/3.9.89.md`, `docs/tasks/TASK-2026-12-05-3.9.89-hotfixes.md`, `README.md`, `AUTOFISH.md`, this file and `docs/README.md`; tag `v3.9.89` → `a5362c2`; source `2026-12-04T22:55:50Z`, mirror `22:56:02Z`; both 758,953 bytes / `3ab6498b…`; `release.js --check` 0; fresh-profile stable install/panel PASS (266×548 px, 0 guard errors).
- **Release Files (3.9.88, published)**: `autofish.js`, `panel.js`, `src/gift.js`, `src/trophystar.js` (new), `build-userscript.js`, `types.d.ts`, `tests/gift.test.js`, `tests/trophystar.test.js` (new), `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/fixtures/shiny-puffer.json` + `tests/fixtures/shiny-puffer.rgba.deflate` (new), package files, `dist/autofish.user.js` (**755,490 bytes** / `2b09c37f…`), `docs/releases/3.9.88.md`, README, this file and `docs/README.md`; tag `v3.9.88` → `0796a81`; source `00:37:01Z`, mirror `00:38:36Z`; both 755,490 bytes / `2b09c37f…`; `release.js --check` 0; fresh-profile stable install/panel PASS.
- **Release Files (3.9.87, published)**: `session.js`, `types.d.ts`, `panel.js`, `tests/session.test.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/simulator.test.js`, `tests/player-block.test.js`, package files, `dist/autofish.user.js` (**692,120 bytes**), `docs/releases/3.9.87.md`, the task record, README, AUTOFISH, this file and `docs/README.md`; tag `v3.9.87` → `d8246f2`; source and mirror published 2026-12-02; fresh-profile stable install/panel PASS. Prior release files (3.9.85, published): `autofish.js`, `panel.js`, `session.js`, `src/gift.js`, `src/loop.js`, `scripts/fresh-profile-check.js`, the focus/session/gift/panel tests, `dist/autofish.user.js` (670,235 bytes), tag `v3.9.85` → `4fc8b72`.
- **Verification Commands (Scoped)**: `npm run typecheck`, `node --test`, `node build-userscript.js`, `node scripts/release.js --check`; for capture/overnight work, use the fishserve smoke, overnight report and capture review documented in their files.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-05-3.9.92-panel-polish`
- **Task Record**: `docs/tasks/TASK-2026-12-05-3.9.92-panel-polish.md`
- **Ceremony Level**: `2`
- **Specification**: `docs/specs/2026-12-05-3.9.92-panel-polish.md`
- **Execution Scope**: `panel.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/trophy-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.92-panel-polish.md`, `docs/tasks/TASK-2026-12-05-3.9.92-panel-polish.md`, `docs/releases/3.9.92.md`, `docs/releases/3.9.92-publication-plan.md`, `docs/README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/STATE-ARCHIVE.md`
- **Execution State**: `3.9.92 local build live-verified 2026-12-05 (Gate 1 approved, publication executing): Billy Bass 29-frame lightbox-only atlas animation, glass chime tier chips, 60-180 step-5 volume range; node --test 687/687, typecheck 0, dist rebuilt 785,822 bytes / 3d2cf9a6...; Ego Lite pass at 1157x918/1330x918/900x800 (29-frame motion with 14 distinct sampled positions, reduced-motion static, saved card/list thumb static, glass chips + focus ring, range fill 33.3/54.2/70.8%, silent drag/one commit announcement, stage 520x650 stable at x318.5/y67 for single and multi, guard 0); Gate 0 bounded §1 compaction executed 2026-12-05 (STATE 128 lines / 5,898 tokens, doctor exit 0; §1 2,515 bytes archived); Gate 1 approved 2026-12-05 (m02094); publication sequence executing. Prior 3.9.91 published 2026-12-05: tag v3.9.91 -> ad736c7; CI 47453258301 success at the exact SHA; source 2026-12-05T00:18:01Z, mirror 00:18:48Z; both 776,913 bytes / 2c59f2e3...; release.js --check 0; releases/latest v3.9.91; fresh-profile PASS 18.8 s (3.9.91, mounted, guard 0, 266x548); local gates 684/684 tests, typecheck 0; live-verified in Ego Lite at 1330x918 (stage 520x650, OBB 430x703 -> 397.6x650 contain, sprite 220 px pixelated, guard 0 tick errors; position-stable shell: single first-open vs multi both stage 520x650 at x318.5/y67, dock y733, meta y745.03, hidden nav kept its slot and refused focus); Gate 0 passed (STATE 126 lines / 5,904 tokens after final wording edits, doctor exit 0)`
- **Mapped `pk:tasks` Status**: `Publication approved 2026-12-05; executing`
- **Active Task Pointer**: `TASK-2026-12-05-3.9.92-panel-polish`
- **Owner / Current Actor**: Lead (loey_space session); owner release approver
- **Start Time**: `2026-12-05`
- **Current Revision**: 3.9.92 release approved 2026-12-05 (publication executing); prior published 3.9.91 (tag `v3.9.91` → `ad736c7`; 776,913 bytes / `2c59f2e3…`) and `v3.9.90` → `6fb924c` (771,674 bytes / `5170dd17…`).
- **Next Action**: 3.9.92 is live-verified with green local gates (687/687 tests, typecheck 0, dist 785,822 bytes / `3d2cf9a6…`) and a publication plan (`docs/releases/3.9.92-publication-plan.md`). Gate 0 bounded §1 compaction is executed (doctor exit 0 at 5,898 tokens); Gate 1 was approved 2026-12-05 (m02094) and the release sequence is executing. 3.9.92 is not yet published. Remaining 3.9.91 field checks: a real gate-miss catch to see the flagged fallback and a 4:5 padded new PNG (RNG-gated); the shell is position-stable. The live in-game TownKey box and the live Firefox matrix remain unverified from earlier slices; no force-push.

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
- **Blockers**: none for the 3.9.92 publication-approved build or the published 3.9.91; Firefox is a **deferred gate**, not a pass. The original fresh 1459 drawer miss (99.6 / 21.0 / 118.4) was not reproduced by the stopped-bot A/B (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1). Accepted residuals: panel tick p95 10.57 >4 ms, earlier game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts. Live Firefox remains owner-gated and unverified; its historical matrix fails 80%-of-paused overhead (running 96.9 / 143.2, 1459 83.1), 1459 worst 139.3 >120, and the soak 12/30 p95 >33 / 10/30 worst >120 with 452 ms and 6/30 detector-blind. Chromium's actual focus mask and 40-card drawer are reached; exact 3x20 s dial/catch is unreachable at 1.1 s / 0.84 s, not omitted. The published dist is 776,913 bytes / `2c59f2e3…` and is served by both 3.9.91 releases; no code blocker.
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
1. 3.9.91 trophy capture is **published 2026-12-05** (tag `v3.9.91` → `ad736c7`; 776,913 bytes / `2c59f2e3…`; 684/684 tests, typecheck 0; `release.js --check` 0; fresh-profile PASS; `releases/latest` v3.9.91). Gate 0/1 are complete. Field checks: the next live OBB-class card (flagged fallback quality) and a real 4:5 padded new capture.
2. Prior: 3.9.88 published 2026-12-03 (tag `v3.9.88` → `0796a81`, 755,490 bytes / `2b09c37f…`; source `00:37:01Z`, mirror `00:38:36Z`), and 3.9.87 before it (tag `v3.9.87` → `d8246f2`, 692,120 bytes). The stopped-bot A/B remains clean at both viewports (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1; expanded 143.2 / 7.1 at both); the original 1459 drawer miss is game/temporal variance, not panel-owned. Firefox is **deferred** and not measured. Accepted residuals remain panel tick p95 10.57 >4, earlier game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts; they are not passes.
3. Panel polish (audit P2 items 5-6) is built locally as 3.9.92 and live-verified: Billy Bass' 29-frame lightbox animation, glass chime chips and the 60-180 volume range. Gate 0 §1 compaction executed (doctor exit 0); Gate 1 approved 2026-12-05; publication executing. The remaining Phase 1+ work (readback/dpr/panel-render performance) still needs its own spec.
4. Field watches: anywhere-prompt false positives at untested sizes, and the v3.9.74 fullscreen smoke test.
5. Missions-bot remains signed off; live claim action is still open after the auto-grant observation, and Cozier status remains unanswered in the D1 record.

---

## 8. Session Continuity Log
Compact record of pairing sessions (rows 2026-11-29..2026-12-05 archived in `docs/STATE-ARCHIVE.md`):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-05 | Lead (loey_space session) | 3.9.91 published | Owner approved Gate 0 + Gate 1; 27 §8/14 §9 rows archived byte-for-byte in `docs/STATE-ARCHIVE.md`; STATE 164 lines / 46,615 bytes / 11,654 tokens -> 126 lines / 5,904 tokens, doctor exit 0; commit `ad736c7`, tag `v3.9.91` and `main` pushed; CI `47453258301` success at the exact SHA; source `2026-12-05T00:18:01Z`, mirror `00:18:48Z`; both 776,913 bytes / `2c59f2e3…`; source asset authenticated hash match; `release.js --check` 0; fresh-profile PASS 18.8 s (3.9.91, mounted, guard 0, 266×548); `releases/latest` v3.9.91. | `docs/releases/3.9.91-publication-plan.md`; `docs/releases/3.9.91.md`; `docs/STATE.md` |
| 2026-12-05 | Lead (loey_space session) | 3.9.92 local build | Panel polish from audit P2 items 5-6: Billy Bass animates all 29 atlas frames in the lightbox species-art fallback only (list thumb frame 1, saved card bitmap, reduced motion still); glass chime chips; 60-180 step-5 volume range with numeric/`aria-valuetext`, preview on change and dblclick 100. `node --test` 687/687, `npm run typecheck` 0, `node build-userscript.js` 785,822 bytes / `3d2cf9a6…`, `git diff --check` clean; doctor was OK at 130 lines / 5,684 tokens before the live docs, then over the 6,000 guard with 0 default-archivable rows; Gate 0 compaction proposed; no tag, push or publish. | `docs/specs/2026-12-05-3.9.92-panel-polish.md`; `docs/tasks/TASK-2026-12-05-3.9.92-panel-polish.md`; `docs/releases/3.9.92.md` |
| 2026-12-05 | Lead (loey_space session) | 3.9.92 live verification + publication plan | Ego Lite pass at 1157x918/1330x918/900x800: 29-frame Billy animation (14 distinct sampled positions), reduced-motion static, saved card/list thumb static, glass chips/focus, range fill 33.3/54.2/70.8% with silent drag and one commit announcement, stage 520x650 at x318.5/y67 for single and multi, guard 0. No trophy record written; fixture removed. Publication plan prepared (Gate 0 freshness check; Gate 1 release sequence); awaiting owner approval; no tag/push/publish. | `docs/specs/2026-12-05-3.9.92-panel-polish.md`; `docs/tasks/TASK-2026-12-05-3.9.92-panel-polish.md`; `docs/releases/3.9.92-publication-plan.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-05 (3.9.91 publication) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner approved Gate 0 + Gate 1); verification=Gate 0 passed (126 lines / 5,904 tokens after final wording edits, doctor exit 0); CI `47453258301` success; both assets 776,913 bytes / `2c59f2e3…`; `release.js --check` 0; fresh-profile PASS 18.8 s; `releases/latest` v3.9.91; evidence in the task/release records; outcome=published |
| 2026-12-05 (3.9.92 panel polish) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=2 (owner approved the slice in m01159 and the live pass + publication-plan preparation in m01659); verification=`node --test` 687/687, typecheck 0, build 785,822 bytes / `3d2cf9a6…`, `git diff --check` clean; doctor was 130 lines / 5,684 tokens before the live docs and over the 6,000 guard after them (0 default-archivable rows; Gate 0 compaction proposed); live Ego Lite pass at 1157x918/1330x918/900x800 (29-frame motion, reduced-motion static, saved card/list thumb static, glass chips, slider fill, stage 520x650 stable, guard 0); outcome=local-build-live-verified-awaiting-publication-approval |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
