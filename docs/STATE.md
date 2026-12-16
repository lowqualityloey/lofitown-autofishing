# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.119 published 2026-12-16 (combined Batch A 3.9.118 follow-ups + Batch B held-gate code; build 1,118,930 / `0adcd40b…`; full 1059 tests, 1058 pass, 1 skipped; focused 149/149; tag `v3.9.119` → `3c2d3bb`; CI `49785928433`; source/mirror published; fresh-profile PASS 11.7 s; six owner live gates waived to 3.9.120, not passed). 3.9.117 prior published 2026-12-16 (tag `v3.9.117` → `ac850da`; CI `49715600290`; assets 1,065,135 / `f7d0aa63…`; installed live check passed); summaries in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.119 PUBLISHED 2026-12-16** — cached game collection with sync hint/labels, old trophy badge and safe replacement, shared repair helper, C1 structured calibration verdicts, A2 render caches and no neutral-tick layout reads, A3 bubble-scan fallback gating and manager cache, A1 measurement prep; tag `v3.9.119` → `3c2d3bb`; CI `49785928433` green; source `11:29:18Z`, mirror `11:29:39Z`, both 1,118,930 / `0adcd40b…`; `release.js --check` 0; fresh-profile PASS 11.7 s; `releases/latest` v3.9.119; details in `docs/releases/3.9.119.md` and its publication plan.
- **Branch**: `main`; **Updated**: 2026-12-16.
- **Engine Version**: v2.12.2 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.119
tag: v3.9.119
commit: 3c2d3bb8110aaaafdad60849dff4a6027ace9b78
status: published
asset_size_bytes: 1118930
asset_sha256: 0adcd40ba6ed4b119acc1b5ef8af6bda8b594871b08ab441f1717d66a831f25a
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: six gates are waived to 3.9.120 and **not passed** (fresh synced-Species README capture, cached Species reload, old trophy viewer, speed/calibration matrix, Firefox live session, field-watch runbook); details in `docs/releases/3.9.119-publication-plan.md`.
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.119 published 2026-12-16 (`docs/releases/3.9.119.md`, `docs/releases/3.9.119-publication-plan.md`); specs `docs/specs/2026-12-16-3.9.118-followups.md` + `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md` (§6); published 3.9.117 docs remain frozen; post-release owner runbook `docs/reviews/2026-12-16-owner-live-runbook.md`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-16-3.9.118-followups.md` and `docs/tasks/TASK-2026-12-16-3.9.119-held-gate-code.md` (published in 3.9.119; live checks waived to 3.9.120, not passed); 3.9.117 task remains published; earlier tasks in `docs/STATE-ARCHIVE.md`.
- **Key Source Files**: `autofish.js`, `src/game-journal.js`, `src/ledger.js`, `panel.js`, `build-userscript.js`, `types.d.ts`, `scripts/state-archive.js`, `tests/game-journal.test.js`, `tests/state-archive.test.js`, `dist/autofish.user.js`, `docs/*`.
- **Verification Commands (Scoped)**: WSL `node node_modules/typescript/bin/tsc --noEmit`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `bash scripts/validate-release-manifest.sh --root .`, `node scripts/check-release-manifest.js --mirror`, `bash .promptkit/scripts/check-doctor.sh --release`. `npm` fails on the UNC path (use WSL `node`); `release.js --check` requires a tagged release.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-16-3.9.119-held-gate-code`
- **Task Record**: `docs/tasks/TASK-2026-12-16-3.9.119-held-gate-code.md`
- **Ceremony Level**: `2`
- **Specification**: `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md` (extended with the 2026-12-16 task record); batch A companion `docs/specs/2026-12-16-3.9.118-followups.md`
- **Execution Scope**: `autofish.js`, `panel.js`, `tests/detector-health-core.test.js`, `tests/detector-health.test.js`, `tests/panel-render.test.js`, `tests/panel.test.js`, `tests/perf.test.js`, `scripts/firefox-audit.js` (dev-only), docs, `dist/autofish.user.js` (3.9.119 published build)
- **Execution State**: C1/A2/A3 code and unit tests implemented, including Diagnostics source-key caches and shared module-scope threshold owner fallback; A1 no code change, measurement prep documented; 3.9.119 published 2026-12-16 (tag `v3.9.119` → `3c2d3bb`; CI `49785928433` green; source/mirror 1,118,930 / `0adcd40b…`; fresh-profile PASS 11.7 s); live matrix waived to 3.9.120, not passed
- **Next Action**: after 3.9.119 publication, run the owner speed/calibration matrix and Firefox/field-watch runbook (`docs/reviews/2026-12-16-owner-live-runbook.md`), waived to 3.9.120 and not passed.
- **Mapped `pk:tasks` Status**: 3.9.119 published 2026-12-16 (tag `v3.9.119` → `3c2d3bb`; CI `49785928433`; source/mirror 1,118,930 / `0adcd40b…`; fresh-profile PASS 11.7 s; six live-gate waivers deferred to 3.9.120, not passed); 3.9.117 prior published 2026-12-16 (tag `v3.9.117` → `ac850da`; CI `49715600290`; assets 1,065,135 / `f7d0aa63…`)
- **Active Task Pointer**: `TASK-2026-12-16-3.9.119-held-gate-code`
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: `2026-12-16`
- **Current Revision**: 3.9.119 published 2026-12-16; tag `v3.9.119` → `3c2d3bb`; CI `49785928433`; source `11:29:18Z`, mirror `11:29:39Z`; both 1,118,930 / `0adcd40b…`; `release.js --check` 0; fresh-profile PASS 11.7 s; `releases/latest` v3.9.119; full 1059 (1058 pass, 1 skipped); focused 149/149; typecheck 0; docs 4/4; validator/manifest published; six owner live gates waived to 3.9.120, not passed. Prior 3.9.117 published 2026-12-16. Evidence in release note, plan and task records.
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
- **Blockers**: none for published 3.9.109/3.9.108/3.9.105; Firefox is a **deferred gate**, not a pass. Accepted residuals: panel tick p95 6.4 >4 ms (3.9.93; 10.57 earlier; 3.9.97 candidate 22 / 6.5 / 9.3 fails ≤4.0), game-caused worst tails and the 1179 worsts. 3.9.97 read-cost: A1 structural HOLD (`readScale:1`), A3 10.8% lower (short of 40%), no CPU profile. Live Firefox is owner-gated and unverified; the historical matrix fails 80%-of-paused overhead (96.9/143.2, 1459 83.1), 1459 worst 139.3 >120, soak 12/30 p95 >33 and 10/30 worst >120 with 452 ms and 6/30 detector-blind. Chromium reaches the focus mask and 40-card drawer; exact 3x20 s dial/catch is unreachable at 1.1 s / 0.84 s. Published dist 1,012,204 / `67dd2c6c…` serves both 3.9.109 releases; 3.9.108 (997,536), 3.9.105 (970,895), 3.9.103 (966,473) and earlier are historical. 3.9.98 receipt persistence, 3.9.99 species/live ledger and 3.9.100 species/health findings remain holds. No code blocker.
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
1. 3.9.119 is published and verified; no release action remains. Monitor installed copies updating from `releases/latest`; the published build is 1,118,930 / `0adcd40b…`.
2. Post-release owner live checks remain open in `docs/reviews/2026-12-16-owner-live-runbook.md` (C1/A1/A2/A3 matrix, Firefox session, cached Species reload, old trophy viewer, fresh synced-Species README capture). They were waived to 3.9.120 at release and are **not passed**. 3.9.110 L-01..L-11 unobserved/re-held, R-05/R-08 re-held, R-07/R-03/R-04 waived.
3. Field watches remain open: anywhere-prompt false positives at untested sizes, the v3.9.74 fullscreen smoke test, field-only live catches and long-run budget edges, and the 3.9.109 exact friend viewport / real catch on the fixed build (watch the stop during a normal bite wait).
4. Missions-bot remains signed off; the live claim action is still open.
5. Published release tags, mirrors and frozen dist artifacts must not move; release history and accepted residuals are in `docs/releases/CHECKLIST.md` and `docs/STATE.md` §5.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md` (§0) — run `node scripts/state-archive.js` (`--dry-run` first to preview) instead of moving rows by hand; it archives every finished §8 row except the two newest, never the in-progress session row, and appends whole blocks byte-for-byte. A `--today` later than the local date is refused (exit 3) because it would archive the in-progress row; `--allow-future-today` overrides that only for a simulated run on a copy.
Compact record of pairing sessions (rows 2026-11-29..2026-12-06 archived in `docs/STATE-ARCHIVE.md`; the 2026-12-05/06 onboarding, 3.9.94–3.9.103 rows moved there under § Archived from STATE 2026-12-07):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-16 | Buffy | 3.9.116 release | Species location/event groups, panel rows and grouped missing list; build 1,054,507 / `9fd7c14a…`; 1006 tests (1005 pass, 1 skipped); focused 200/200; typecheck 0; tag `v3.9.116` → `723466f`; CI `49696456613`; source/mirror published; fresh-profile PASS 9.9 s; in-game tab check waived to 3.9.117, not passed. | `src/ledger.js`; `panel.js`; `types.d.ts`; `tests/species.test.js`; `tests/panel-render.test.js`; `dist/autofish.user.js`; `docs/releases/3.9.116*`; `docs/tasks/TASK-2026-12-15-3.9.116-species-locations.md` |
| 2026-12-16 | Buffy | 3.9.117 release | Species tab synced from the game fishing collection with labelled local fallback, four locations only, rarity-colored missing names; build 1,065,135 / `f7d0aa63…`; 1019 tests (1018 pass, 1 skipped); focused 183/183; typecheck 0; docs 4/4; tag `v3.9.117` → `ac850da`; CI `49715600290`; source/mirror published; fresh-profile PASS 15.0 s; installed BrowserOS live check passed (225/232; Flow continued); no open waivers. | `src/game-journal.js`; `src/ledger.js`; `autofish.js`; `panel.js`; `types.d.ts`; `tests/game-journal.test.js`; `tests/species.test.js`; `tests/panel-render.test.js`; `tests/panel.test.js`; `dist/autofish.user.js`; `docs/releases/3.9.117*`; `docs/tasks/TASK-2026-12-16-3.9.117-species-game-sync.md` |
| 2026-12-16 | Buffy | 3.9.118/3.9.119 candidate code | Batch A: species snapshot cache + cached Species labels/hint, `Old capture` badge/refresh rule, repair reload helper, Chrome/Edge-only claims; Batch B: structured calibration verdicts/first-ok baseline, render phase attribution + Diagnostics text/health/rows/receipt/JSON formatting cache + no neutral-tick layout reads, bubble-scan fallback gating + shared manager cache + real boxed/band/anywhere fixture parity, single detector-health threshold owner; A1 no code change; dev-only Firefox BiDi harness rebuilt; no version bump/tag/push/publish. Build 1,118,930 / `d6c763c2…` twice (version stamp 3.9.117); focused 147/147; full 1057 (1056 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0; live owner checks pending. | `src/game-journal.js`; `autofish.js`; `panel.js`; `types.d.ts`; `scripts/firefox-audit.js`; `README.md`; `PRODUCT.md`; `AUTOFISH.md`; `docs/specs/2026-12-16-3.9.118-followups.md`; `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md`; `docs/tasks/TASK-2026-12-16-3.9.118-followups.md`; `docs/tasks/TASK-2026-12-16-3.9.119-held-gate-code.md`; `docs/reviews/2026-12-16-owner-live-runbook.md`; `docs/perf/README.md`; `docs/README.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 and the 2026-12-05/06 3.9.91–3.9.94 rows archived in `docs/STATE-ARCHIVE.md` (the latter under § Archived from STATE 2026-12-07).

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-11 (3.9.111 release prep) | not tracked | host telemetry unavailable | not measured | verification=963/963, focused trophy/viewer 216/216, typecheck 0, build 1,029,205 / `6bc2c678…` twice, docs 4/4 and validator/manifest green, doctor 0, state 5,770 <= 6,000; shiny-star guard restored with red→green real-DOM test; A1 live evidence skipped at the user's instruction because the game was paused with player-block; current build not installed for A1; outcome=release-authorized-a1-skipped |
| 2026-12-07 (release-gate CI) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (a `sed -i` deleted docs/STATE.md and it was restored from HEAD; two compaction scripts aborted before writing); interventions=not tracked; verification=CI `47925103619` green on both attempts (3 jobs), doctor 0 at 5,477 tok, manifest `VALID`, typecheck 0, 878/878; outcome=accepted |
| 2026-12-16 (3.9.116 release) | not tracked | host telemetry unavailable | not measured | verification=1006 tests (1005 pass, 1 skipped), focused 200/200, typecheck 0, build 1,054,507 / `9fd7c14a…` twice, docs 4/4, doctor 0, CI `49696456613` green, fresh-profile PASS 9.9 s; in-game tab check waived to 3.9.117; outcome=published |
| 2026-12-16 (3.9.117 release) | not tracked | host telemetry unavailable | not measured | verification=1019 tests (1018 pass, 1 skipped), focused 183/183, typecheck 0, build 1,065,135 / `f7d0aa63…` twice, docs 4/4, doctor 0, CI `49715600290` green, fresh-profile PASS 15.0 s, installed BrowserOS live check passed (225/232); outcome=published |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, CI `49785928433` green, fresh-profile PASS 11.7 s; six live gates waived to 3.9.120, not passed; outcome=published |
| 2026-12-16 (3.9.118/3.9.119 candidate code) | not tracked | host telemetry unavailable | not measured | verification=1057 tests (1056 pass, 1 skipped), focused 147/147, typecheck 0, build 1,118,930 / `d6c763c2…` twice, docs 4/4, doctor 0, `git diff --check` clean; no version bump/tag/push/publish; live owner checks pending; outcome=incomplete |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor 0, tag `v3.9.119` → `3c2d3bb`, CI `49785928433` green, fresh-profile PASS 11.7 s; six owner live gates waived to 3.9.120, not passed; outcome=published |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
