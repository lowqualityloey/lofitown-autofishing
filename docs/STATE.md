# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing (autofish 3.9.93 — readback reliability).
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: PUBLISHED — **3.9.93 published 2026-12-05 and P6 live-verified**: tag `v3.9.93` → `41472c6`; CI `47475953691`; both assets 796,042 bytes / `3491325e…`; fresh-profile PASS 14.9 s. Prior 3.9.92 published 2026-12-05 (tag `v3.9.92` → `a22c4ba`; 785,822 bytes / `3d2cf9a6…`); earlier in `docs/STATE-ARCHIVE.md`.
- **Branch**: `main`; 3.9.93 released (`41472c6`). **Updated**: 2026-12-05.
- **Residuals**: 3.9.93 tick p95 6.4 ms >4 (render 94.8%) and no live forced-loss probe (unit-covered); Firefox owner-deferred/unverified; live TownKey box unverified; real late-fallback badge and 4:5 padded capture RNG-gated.

---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/releases/CHECKLIST.md` is the release gate; prior 3.9.78/3.9.79 specs shipped.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-05-3.9.93-readback-reliability.md` (local 3.9.93 build 2026-12-05; 796,042 bytes / `3491325e…`; spec `docs/specs/2026-12-05-3.9.93-readback-reliability.md`; P6 live 305 s / 11 catches / `gl` / guard 0; tick p95 6.4 >4; published 2026-12-05). Prior 3.9.92 `v3.9.92` → `a22c4ba`; 3.9.91 `ad736c7`; earlier in `docs/STATE-ARCHIVE.md`.
- **Key Source Files (released)**: `session.js`, `panel.js`, `types.d.ts`, `tests/panel.test.js`, `tests/session.test.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `install.html`, `docs/releases/3.9.79.md`, `docs/releases/CHECKLIST.md`, `docs/reviews/2026-11-29-3.9.79-impeccable-audit.md`, `docs/tasks/TASK-2026-11-29-release-3.9.79.md`, `docs/*`.
- **Release Files (3.9.93, release cut 2026-12-05)**: `src/vision.js`, `autofish.js`, `panel.js`, `types.d.ts`, `tests/readback.test.js` (new), `tests/perf.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/timing.test.js`, `tests/session.test.js`, `tests/zombie.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js` (796,042 bytes / `3491325e…`), `docs/specs/2026-12-05-3.9.93-readback-reliability.md`, `docs/tasks/TASK-2026-12-05-3.9.93-readback-reliability.md`, `docs/releases/3.9.93.md`, `docs/releases/3.9.93-publication-plan.md`, `docs/README.md`, `AUTOFISH.md`, this file; published 2026-12-05 (tag `v3.9.93`).
- **Release Files (3.9.92, published 2026-12-05)**: `panel.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/trophy-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.92-panel-polish.md`, `docs/tasks/TASK-2026-12-05-3.9.92-panel-polish.md`, `docs/releases/3.9.92.md`, `docs/releases/3.9.92-publication-plan.md`, `docs/README.md`, `AUTOFISH.md`, `docs/STATE-ARCHIVE.md` (Gate 0 append), this file; tag `v3.9.92` → `a22c4ba`; source `2026-12-05T01:22:05Z`, mirror `01:22:22Z`; both 785,822 bytes / `3d2cf9a6…`; `release.js --check` 0; fresh-profile PASS 16.4 s.
- **Release Files (3.9.91, published)**: `src/timing.js`, `autofish.js`, `panel.js`, `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/panel.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.91-trophy-capture-fallback.md`, `docs/tasks/TASK-2026-12-05-3.9.91-trophy-capture.md`, `docs/releases/3.9.91.md`, `docs/releases/3.9.91-publication-plan.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/STATE-ARCHIVE.md`, and `docs/README.md`; tag `v3.9.91` → `ad736c7`; source `2026-12-05T00:18:01Z`, mirror `00:18:48Z`; both 776,913 bytes / `2c59f2e3…`; `release.js --check` 0; fresh-profile PASS 18.8 s (266×548 px, 0 guard errors).
- **Release Files (3.9.90, published)**: `src/gift.js`, `autofish.js`, `panel.js`, `session.js`, `types.d.ts`, `tests/gift.test.js`, `tests/session.test.js`, `tests/status.test.js`, `package.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.90-gift-escape.md`, `docs/tasks/TASK-2026-12-05-3.9.90-gift-escape.md`, `docs/releases/3.9.90.md`, `README.md`, `AUTOFISH.md`, this file and `docs/README.md`; tag `v3.9.90` → `6fb924c`; source `2026-12-04T23:23:26Z`, mirror `23:23:37Z`; both 771,674 bytes / `5170dd17…`; `release.js --check` 0; fresh-profile PASS (266×548 px, 0 guard errors).
- **Release Files (3.9.89, published)**: `src/diagnostics.js`, `autofish.js`, `panel.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/gift.test.js`, `package.json`, `dist/autofish.user.js`, `docs/releases/3.9.89.md`, `docs/tasks/TASK-2026-12-05-3.9.89-hotfixes.md`, `README.md`, `AUTOFISH.md`, this file and `docs/README.md`; tag `v3.9.89` → `a5362c2`; source `2026-12-04T22:55:50Z`, mirror `22:56:02Z`; both 758,953 bytes / `3ab6498b…`; `release.js --check` 0; fresh-profile stable install/panel PASS (266×548 px, 0 guard errors).
- **Release Files (3.9.88, published)**: `autofish.js`, `panel.js`, `src/gift.js`, `src/trophystar.js` (new), `build-userscript.js`, `types.d.ts`, `tests/gift.test.js`, `tests/trophystar.test.js` (new), `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/fixtures/shiny-puffer.json` + `tests/fixtures/shiny-puffer.rgba.deflate` (new), package files, `dist/autofish.user.js` (**755,490 bytes** / `2b09c37f…`), `docs/releases/3.9.88.md`, README, this file and `docs/README.md`; tag `v3.9.88` → `0796a81`; source `00:37:01Z`, mirror `00:38:36Z`; both 755,490 bytes / `2b09c37f…`; `release.js --check` 0; fresh-profile stable install/panel PASS.
- **Release Files (3.9.87, published)**: `session.js`, `types.d.ts`, `panel.js`, `tests/session.test.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/simulator.test.js`, `tests/player-block.test.js`, package files, `dist/autofish.user.js` (**692,120 bytes**), `docs/releases/3.9.87.md`, the task record, README, AUTOFISH, this file and `docs/README.md`; tag `v3.9.87` → `d8246f2`; source and mirror published 2026-12-02; fresh-profile stable install/panel PASS. Prior release files (3.9.85, published): `autofish.js`, `panel.js`, `session.js`, `src/gift.js`, `src/loop.js`, `scripts/fresh-profile-check.js`, the focus/session/gift/panel tests, `dist/autofish.user.js` (670,235 bytes), tag `v3.9.85` → `4fc8b72`.
- **Verification Commands (Scoped)**: `npm run typecheck`, `node --test`, `node build-userscript.js`, `node scripts/release.js --check`; for capture/overnight work, use the fishserve smoke, overnight report and capture review documented in their files.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-05-3.9.93-readback-reliability`
- **Task Record**: `docs/tasks/TASK-2026-12-05-3.9.93-readback-reliability.md`
- **Ceremony Level**: `2`
- **Specification**: `docs/specs/2026-12-05-3.9.93-readback-reliability.md`
- **Execution Scope**: `src/vision.js`, `autofish.js`, `panel.js`, `types.d.ts`, `tests/readback.test.js`, `tests/perf.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `tests/timing.test.js`, `tests/session.test.js`, `tests/zombie.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-05-3.9.93-readback-reliability.md`, `docs/tasks/TASK-2026-12-05-3.9.93-readback-reliability.md`, `docs/releases/3.9.93.md`, `docs/README.md`, `AUTOFISH.md`, `docs/STATE.md`
- **Execution State**: `3.9.93 local build 2026-12-05: 796,042 bytes / 3491325e...; node --test 697/697, typecheck 0; P6 live 305 s/11 catches/both paths gl/snapshotPhases 2,943/guard 0; tick p95 6.4 >4 residual; published 2026-12-05 (tag v3.9.93 -> 41472c6; CI 47475953691; both 796,042 bytes / 3491325e...; fresh-profile PASS 14.9 s).`
- **Mapped `pk:tasks` Status**: `Released; records open`
- **Active Task Pointer**: `TASK-2026-12-05-3.9.93-readback-reliability`
- **Owner / Current Actor**: Lead (loey_space session); owner release approver
- **Start Time**: `2026-12-05`
- **Current Revision**: 3.9.93 local build 2026-12-05 (796,042 bytes / `3491325e…`); prior published 3.9.92 (tag `v3.9.92` → `a22c4ba`; 785,822 bytes / `3d2cf9a6…`) and 3.9.91 (`v3.9.91` → `ad736c7`; 776,913 bytes / `2c59f2e3…`).
- **Next Action**: Push docs commit; verify CI; log publication once.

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
- **Blockers**: none for published 3.9.93, 3.9.92 or 3.9.91; Firefox is a **deferred gate**, not a pass. The original fresh 1459 drawer miss (99.6 / 21.0 / 118.4) was not reproduced by the stopped-bot A/B (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1). Accepted residuals: panel tick p95 6.4 >4 ms (3.9.93 live; 10.57 earlier), game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts. Live Firefox remains owner-gated and unverified; its historical matrix fails 80%-of-paused overhead (running 96.9 / 143.2, 1459 83.1), 1459 worst 139.3 >120, and the soak 12/30 p95 >33 / 10/30 worst >120 with 452 ms and 6/30 detector-blind. Chromium's actual focus mask and 40-card drawer are reached; exact 3x20 s dial/catch is unreachable at 1.1 s / 0.84 s, not omitted. The published dist is 796,042 bytes / `3491325e…` and is served by both 3.9.93 releases; 3.9.91 remains a historical release. No code blocker.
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
1. 3.9.93 readback reliability is **published 2026-12-05** (tag `v3.9.93` → `41472c6`; both 796,042 bytes / `3491325e…`; fresh-profile PASS 14.9 s). Records pushed.
2. Prior: 3.9.88 published 2026-12-03 (tag `v3.9.88` → `0796a81`, 755,490 bytes / `2b09c37f…`; source `00:37:01Z`, mirror `00:38:36Z`), and 3.9.87 before it (tag `v3.9.87` → `d8246f2`, 692,120 bytes). The stopped-bot A/B remains clean at both viewports (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1; expanded 143.2 / 7.1 at both); the original 1459 drawer miss is game/temporal variance, not panel-owned. Firefox is **deferred** and not measured. Accepted residuals remain panel tick p95 10.57 >4, earlier game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts; they are not passes.
3. Prior: 3.9.92 panel polish published 2026-12-05 (tag `v3.9.92` → `a22c4ba`; 785,822 bytes / `3d2cf9a6…`; fresh-profile PASS). Deferred readback work: dpr-1 reads, panel-render optimisation and `findBubble` still need their own spec; the 3.9.93 slice deliberately excluded them. Field checks: a real gate-miss late-fallback badge and a real 4:5 padded new PNG (RNG-gated).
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
| 2026-12-05 | Lead (loey_space session) | 3.9.92 published | Tag `v3.9.92` → `a22c4ba`; CI `47460811171` success; source `2026-12-05T01:22:05Z`, mirror `01:22:22Z`; both 785,822 bytes / `3d2cf9a6…`; `release.js --check` 0; fresh-profile PASS 16.4 s (3.9.92, mounted, guard 0, 266×548); `releases/latest` v3.9.92. | `docs/releases/3.9.92-publication-plan.md`; `docs/releases/3.9.92.md`; `docs/STATE.md` |
| 2026-12-05 | Lead (loey_space session) | 3.9.93 local build + P6 live | Readback reliability from audit P3 item 7: transient full/quarter GL failures cool down 2,000 ms and probe once (initial no-webgl and pixel mismatch stay permanent), `F.perf()` reports ui/snapshot health and draw/upload/read/compare phases, `__panel.tickPerf()` reports p50/p95 and eight phase shares, `hasInk`/`WHT` and the duplicate panel `parseClock` are removed, and settle boundaries have a matrix. `node --test` 697/697, typecheck 0, build 796,042 bytes / `3491325e…`, docs 4/4, `git diff --check` clean; P6 live 305 s/11 catches/both paths `gl`/2,943 phases/guard 0; tick p95 6.4 >4; no tag, push or publish. | `docs/specs/2026-12-05-3.9.93-readback-reliability.md`; `docs/tasks/TASK-2026-12-05-3.9.93-readback-reliability.md`; `docs/releases/3.9.93.md` |
| 2026-12-05 | Lead (loey_space session) | 3.9.93 published | Tag `v3.9.93` → `41472c6`; CI `47475953691` success; source `2026-12-05T03:57:00Z`, mirror `03:57:39Z`; both 796,042 bytes / `3491325e…`; `release.js --check` 0; fresh-profile PASS 14.9 s; `releases/latest` v3.9.93. | `docs/releases/3.9.93-publication-plan.md`; `docs/releases/3.9.93.md`; `docs/STATE.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 archived in `docs/STATE-ARCHIVE.md`.

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-05 (3.9.91 publication) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner approved Gate 0 + Gate 1); verification=Gate 0 passed (126 lines / 5,904 tokens after final wording edits, doctor exit 0); CI `47453258301` success; both assets 776,913 bytes / `2c59f2e3…`; `release.js --check` 0; fresh-profile PASS 18.8 s; `releases/latest` v3.9.91; evidence in the task/release records; outcome=published |
| 2026-12-05 (3.9.92 panel polish) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=2 (owner approved the slice in m01159 and the live pass + publication-plan preparation in m01659); verification=`node --test` 687/687, typecheck 0, build 785,822 bytes / `3d2cf9a6…`, `git diff --check` clean; doctor was 130 lines / 5,684 tokens before the live docs and over the 6,000 guard after them (0 default-archivable rows; Gate 0 compaction proposed); live Ego Lite pass at 1157x918/1330x918/900x800 (29-frame motion, reduced-motion static, saved card/list thumb static, glass chips, slider fill, stage 520x650 stable, guard 0); outcome=local-build-live-verified-awaiting-publication-approval |
| 2026-12-05 (3.9.92 publication) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (Gate 1 approval, m02094); verification=CI `47460811171` success; both assets 785,822 bytes / `3d2cf9a6…`; `release.js --check` 0; fresh-profile PASS 16.4 s; `releases/latest` v3.9.92; outcome=published |
| 2026-12-05 (3.9.93 readback reliability) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner approved P1–P5/P6 in m02541); verification=`node --test` 697/697, typecheck 0, build 796,042 bytes / `3491325e…`, docs 4/4, `git diff --check` clean; P6 live 305 s/11 catches/gl/guard 0; tick p95 6.4 >4; outcome=local-build-live-verified-awaiting-publication |
| 2026-12-05 (3.9.93 publication) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0; interventions=1 (Gate 0 + Gate 1, m00001); verification=CI `47475953691` success; both assets 796,042 bytes / `3491325e…`; `release.js --check` 0; fresh-profile PASS 14.9 s; outcome=published |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
