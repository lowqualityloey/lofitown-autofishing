# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.122 approved local release candidate 2026-12-17 (manifest approved with three waivers deferred to 3.9.123; A2 panel render fixes: `renderLog` memo, one `healthKey` per paint, cached display CSS size, guarded writes; A3 negative pixel-miss reuse with exact cast/reel bypass; build 1,125,206 / `70d66c88…` twice; focused 239/239; full 1066 tests (1065 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0; three owner live gates waived to 3.9.123, not passed; not committed/tagged/published). 3.9.121 published 2026-12-17 (receipt counts from compact `exportRun()` rows: `v`/`sp`/`r`/`t` normalized to one attempt shape in `src/receipt.js`; compact-row regression test; build 1,120,563 / `db6e2bcf…` twice; full 1063 tests, 1062 pass, 1 skipped; focused receipt 16/16; tag `v3.9.121` → `74de212`; CI `49979820750`; source `04:59:23Z`, mirror `04:59:35Z`; fresh-profile PASS 11.8 s; three owner live gates waived to 3.9.122, not passed). 3.9.120 published 2026-12-17 (cached Species reload hardening: unified query-cache scan, strict single-account scope, conflict rejection, loose fallback removed; build 1,119,826 / `344847e8…`; full 1062 tests, 1061 pass, 1 skipped; focused game-journal 18/18; tag `v3.9.120` → `6a20275`; CI `49945985715`; source `00:57:59Z`, mirror `00:58:17Z`; fresh-profile PASS 13.5 s; summaries in `docs/STATE-ARCHIVE.md`).
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.122 APPROVED LOCAL RELEASE CANDIDATE 2026-12-17 — three waivers recorded; not committed, tagged or published.** A2 render fixes (`panel.js` `renderLog` memo, one `healthKey` read shared with `renderDetectorHealth`, guarded status/controls/banner/mode writes; `autofish.js` `uiCssSize` cache + `uiCssSizeForReport()` ≤1500 ms reuse used by `F.healthKey`/`F.perf`) and A3 idle bubble-scan reuse (`F.findBubble` reuses a full pixel miss for `bubbleDeepIdleMs`, default 200 ms, after exact cast/reel checks; hits never cached). Build 1,125,206 / `70d66c88…` twice; focused 239/239; full 1066 (1065 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0; validator/manifest approved (`STATUS=approved`, `OWNERS=3`, `WAIVERS=3`; three waivers deferred to 3.9.123, not passed); `git diff --check` clean. Three owner live gates remain waived and **not passed** (speed/calibration matrix — A2/A3 live windows/compare/profile not run; Firefox — D2 Option B Chrome/Edge only; field-watch — no live session, re-held); see `docs/reviews/2026-12-17-3.9.122-live-gates-not-run.md`. 3.9.121 published 2026-12-17 (`v3.9.121` → `74de212`).
- **Branch**: `main`; **Updated**: 2026-12-17.
- **Engine Version**: v2.12.2 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.122
tag: v3.9.122
commit: 2cc824ac8bfc856823d483a306624e7c34a466a6
status: approved
asset_size_bytes: 0
asset_sha256:
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: `readme-synced-species-capture` passed 2026-12-16; `species-reload-live-check` (D1) passed on the hardened 3.9.120 candidate on 2026-12-17; old trophy cards live check passed on 3.9.120; three gates are recorded as waived in the approved 3.9.122 manifest (deferred to 3.9.123) and **not passed** (speed/calibration matrix, Firefox live session, field-watch runbook); details in `docs/reviews/2026-12-17-3.9.122-live-gates-not-run.md`.
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.122 approved local candidate 2026-12-17 (`docs/releases/3.9.122.md`, `docs/releases/3.9.122-publication-plan.md` APPROVED local; no tag/push/publish); spec `docs/specs/2026-12-17-3.9.122-deferred-live-gates.md`; 3.9.121 published release remains prior (`docs/releases/3.9.121.md`, plan EXECUTED); published 3.9.120 docs remain frozen; owner runbook `docs/reviews/2026-12-16-owner-live-runbook.md`; 3.9.122 live gates not run (`docs/reviews/2026-12-17-3.9.122-live-gates-not-run.md`).
- **Active Task Spec**: `docs/tasks/TASK-2026-12-17-3.9.122-deferred-live-gates.md` (approved local candidate; three waivers deferred to 3.9.123, not passed; no tag/push/publish); 3.9.121 task remains published; earlier tasks in `docs/STATE-ARCHIVE.md`.
- **Key Source Files**: `autofish.js`, `panel.js`, `src/receipt.js`, `src/game-journal.js`, `src/ledger.js`, `build-userscript.js`, `types.d.ts`, `scripts/state-archive.js`, `tests/perf.test.js`, `tests/panel-render.test.js`, `tests/receipt.test.js`, `tests/game-journal.test.js`, `tests/state-archive.test.js`, `dist/autofish.user.js`, `docs/*`.
- **Verification Commands (Scoped)**: WSL `node node_modules/typescript/bin/tsc --noEmit`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `bash scripts/validate-release-manifest.sh --root .`, `node scripts/check-release-manifest.js --mirror`, `bash .promptkit/scripts/check-doctor.sh --release`. `npm` fails on the UNC path (use WSL `node`); `release.js --check` requires a tagged release.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-17-3.9.122-deferred-live-gates`
- **Task Record**: `docs/tasks/TASK-2026-12-17-3.9.122-deferred-live-gates.md`
- **Ceremony Level**: 2 (Controlled) for the code and evidence work; the 3.9.122 release is L3 and needs `pk:ship` plus explicit owner approval.
- **Specification**: `docs/specs/2026-12-17-3.9.122-deferred-live-gates.md`
- **Execution Scope**: `panel.js`, `autofish.js` performance paths, focused tests, `dist/autofish.user.js` (3.9.122 build after checks), `package.json`, `package-lock.json`, docs. No Firefox code (`D2 Option B`).
- **Execution State**: approved local candidate; W1 A2 and W2 A3 code + focused tests done, W3 A1 wording done, W4 Firefox closed by D2 Option B, W5 field-watch re-held/waived (no live session), W6 candidate checks done; manifest approved with three waivers deferred to 3.9.123; release docs prepared; not committed, tagged or published.
- **Next Action**: No tag, push or publish (owner kept the tree local). Explicit release execution authorization remains pending; tags `v3.9.120` and `v3.9.121` must not move. Owner live checks remain waived and not passed (A2 windows, A3 comparison/profile, field-watch, optional Firefox).
- **Mapped `pk:tasks` Status**: approved local candidate, three waivers recorded (not passed), not committed/tagged/published
- **Active Task Pointer**: `TASK-2026-12-17-3.9.122-deferred-live-gates` (active)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-17 (plan approval)
- **Current Revision**: 3.9.122 approved local candidate 2026-12-17; build 1,125,206 / `70d66c88…` twice; focused 239/239; full 1066 (1065 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0; validator/manifest approved (`STATUS=approved`, `OWNERS=3`, `WAIVERS=3`, deferred to 3.9.123); not committed/tagged/published; three waivers recorded, not passed. Prior 3.9.121 published 2026-12-17. Evidence in task record and plan.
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
1. 3.9.122 candidate prepared 2026-12-17 (build 1,125,206 / `70d66c88…`); **Gate 1 owner approval pending** before release commit, tag, push or publish. Published tags `v3.9.121` → `74de212` and `v3.9.120` → `6a20275` must not move.
2. Owner live checks remain waived in the approved 3.9.122 manifest (deferred to 3.9.123) and **not passed**: speed/calibration matrix (C1 pass; A1 narrowed to CSS-space read cost, not a true device-pixel pass; A2/A3 live windows and gate-grade profile not run on candidate), Firefox live session (D2 Option B Chrome/Edge only; 3.9.120 measured fail stands) and field-watch runbook (no live session; L-01/L-03/L-04/L-08 keep 3.9.120 pass, L-02 partial, all others re-held); old trophy cards live check passed on 3.9.120.
3. Field watches remain open: anywhere-prompt false positives at untested sizes, the v3.9.74 fullscreen smoke test, field-only live catches and long-run budget edges, 3.9.110 L-01..L-11 and R-05/R-08, the 3.9.109 exact friend viewport / real catch on the fixed build, the 3.9.112 Town Key dismissal, the 3.9.111 shiny-star scrub check, and the Missions live claim.
4. Published release tags, mirrors and frozen dist artifacts must not move; release history and accepted residuals are in `docs/releases/CHECKLIST.md` and `docs/STATE.md` §5.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md` (§0) — run `node scripts/state-archive.js` (`--dry-run` first to preview) instead of moving rows by hand; it archives every finished §8 row except the two newest, never the in-progress session row, and appends whole blocks byte-for-byte. A `--today` later than the local date is refused (exit 3) because it would archive the in-progress row; `--allow-future-today` overrides that only for a simulated run on a copy.
Compact record of pairing sessions (rows 2026-11-29..2026-12-06 archived in `docs/STATE-ARCHIVE.md`; the 2026-12-05/06 onboarding, 3.9.94–3.9.103 rows moved there under § Archived from STATE 2026-12-07):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-16 | Buffy | 3.9.118/3.9.119 candidate code | Batch A: species snapshot cache + cached Species labels/hint, `Old capture` badge/refresh rule, repair reload helper, Chrome/Edge-only claims; Batch B: structured calibration verdicts/first-ok baseline, render phase attribution + Diagnostics text/health/rows/receipt/JSON formatting cache + no neutral-tick layout reads, bubble-scan fallback gating + shared manager cache + real boxed/band/anywhere fixture parity, single detector-health threshold owner; A1 no code change; dev-only Firefox BiDi harness rebuilt; no version bump/tag/push/publish. Build 1,118,930 / `d6c763c2…` twice (version stamp 3.9.117); focused 147/147; full 1057 (1056 pass, 1 skipped); typecheck 0; docs 4/4; doctor 0; live owner checks pending. | `src/game-journal.js`; `autofish.js`; `panel.js`; `types.d.ts`; `scripts/firefox-audit.js`; `README.md`; `PRODUCT.md`; `AUTOFISH.md`; `docs/specs/2026-12-16-3.9.118-followups.md`; `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md`; `docs/tasks/TASK-2026-12-16-3.9.118-followups.md`; `docs/tasks/TASK-2026-12-16-3.9.119-held-gate-code.md`; `docs/reviews/2026-12-16-owner-live-runbook.md`; `docs/perf/README.md`; `docs/README.md` |
| 2026-12-17 | Buffy | 3.9.122 candidate (deferred live gates, A2/A3) | Recorded D1–D4; A2 fixes (`renderLog` memo, one `healthKey`/paint, cached display CSS size, guarded writes); A3 negative pixel-miss reuse (200 ms default, exact cast/reel bypass, hits never cached); focused tests 239/239; full 1066 (1065 pass, 1 skipped); typecheck 0; two builds 1,125,206 / `70d66c88…`; docs 4/4; doctor 0; manifest approved with three waivers deferred to 3.9.123; live gates not run (no browser/game session), not passed; release note/plan updated; no commit/tag/push/publish per owner instruction. | `panel.js`; `autofish.js`; `tests/perf.test.js`; `tests/panel-render.test.js`; `dist/autofish.user.js`; `package.json`; `package-lock.json`; `docs/releases/3.9.122*`; `docs/specs/2026-12-17-3.9.122-deferred-live-gates.md`; `docs/tasks/TASK-2026-12-17-3.9.122-deferred-live-gates.md`; `docs/reviews/2026-12-17-3.9.122-live-gates-not-run.md`; `README.md`; `AUTOFISH.md`; `docs/STATE.md`; `docs/README.md` |
| 2026-12-17 | Buffy | 3.9.120 release | Cached Species reload hardening: unified `cacheFacts()` scan, strict single live account scope for `read()`/`readCached()`, old/new account conflict rejection, loose fallback removed; `tests/game-journal.test.js` 18/18; build 1,119,826 / `344847e8…` twice; full 1062 (1061 pass, 1 skipped); typecheck 0; docs 4/4; D1 cached reload live check passed on the hardened candidate; four owner live gates waived to 3.9.121, not passed; published 2026-12-17 (tag v3.9.120 → 6a20275; CI 49945985715; source 00:57:59Z, mirror 00:58:17Z; fresh-profile PASS 13.5 s); state archive flushed 2 §8 and 2 §9 rows (post 134 lines / 4,955 tokens). | `src/game-journal.js`; `tests/game-journal.test.js`; `dist/autofish.user.js`; `package.json`; `package-lock.json`; `docs/releases/3.9.120*`; `docs/tasks/TASK-2026-12-17-3.9.120-species-reload-hardening.md`; `docs/reviews/2026-12-17-cached-species-reload-3.9.120.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 and the 2026-12-05/06 3.9.91–3.9.94 rows archived in `docs/STATE-ARCHIVE.md` (the latter under § Archived from STATE 2026-12-07).

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-11 (3.9.111 release prep) | not tracked | host telemetry unavailable | not measured | verification=963/963, focused trophy/viewer 216/216, typecheck 0, build 1,029,205 / `6bc2c678…` twice, docs 4/4 and validator/manifest green, doctor 0, state 5,770 <= 6,000; shiny-star guard restored with red→green real-DOM test; A1 live evidence skipped at the user's instruction because the game was paused with player-block; current build not installed for A1; outcome=release-authorized-a1-skipped |
| 2026-12-07 (release-gate CI) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (a `sed -i` deleted docs/STATE.md and it was restored from HEAD; two compaction scripts aborted before writing); interventions=not tracked; verification=CI `47925103619` green on both attempts (3 jobs), doctor 0 at 5,477 tok, manifest `VALID`, typecheck 0, 878/878; outcome=accepted |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, CI `49785928433` green, fresh-profile PASS 11.7 s; six live gates waived to 3.9.120, not passed; outcome=published |
| 2026-12-16 (3.9.118/3.9.119 candidate code) | not tracked | host telemetry unavailable | not measured | verification=1057 tests (1056 pass, 1 skipped), focused 147/147, typecheck 0, build 1,118,930 / `d6c763c2…` twice, docs 4/4, doctor 0, `git diff --check` clean; no version bump/tag/push/publish; live owner checks pending; outcome=incomplete |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor 0, tag `v3.9.119` → `3c2d3bb`, CI `49785928433` green, fresh-profile PASS 11.7 s; six owner live gates waived to 3.9.120, not passed; outcome=published |
| 2026-12-17 (3.9.120 release) | not tracked | host telemetry unavailable | not measured | verification=1062 tests (1061 pass, 1 skipped), focused game-journal 18/18, typecheck 0, build 1,119,826 / `344847e8…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, tag v3.9.120 → 6a20275, CI 49945985715 green, source 00:57:59Z, mirror 00:58:17Z, fresh-profile PASS 13.5 s, D1 cached reload live check passed on the hardened candidate, four live gates waived to 3.9.121, not passed; outcome=published |
| 2026-12-17 (3.9.121 release) | not tracked | host telemetry unavailable | not measured | verification=1063 tests (1062 pass, 1 skipped), focused receipt 16/16, typecheck 0, build 1,120,563 / `db6e2bcf…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, tag v3.9.121 → 74de212, CI 49979820750 green, source 04:59:23Z, mirror 04:59:35Z, fresh-profile PASS 11.8 s, three live gates waived to 3.9.122, not passed; outcome=published |
| 2026-12-17 (3.9.122 candidate) | not tracked | host telemetry unavailable | not measured | verification=1066 tests (1065 pass, 1 skipped), focused 239/239, typecheck 0, build 1,125,206 / `70d66c88…` twice, docs 4/4, validator/manifest approved with three waivers, doctor 0, live gates waived to 3.9.123 and not passed, not committed/tagged/published per owner instruction; outcome=incomplete |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
