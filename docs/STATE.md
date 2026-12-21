# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.128 published 2026-12-20 (tag `v3.9.128` → `0e16663`; CI `50673363271`; source `20:05:54Z`, mirror `20:06:33Z`, both 1,211,864 / `c509343f…`; fresh-profile PASS 13.6 s; W1 runtime performance repair candidate; base commit `aca9f7d` on published 3.9.127; build 1,211,864 / `c509343f…` twice; full 1140/1140; typecheck 0; two waivers carried to 3.9.129, not passed). 3.9.127 published summary and earlier summaries are in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.128 PUBLISHED 2026-12-20** (tag `v3.9.128` → `0e16663`; CI `50673363271` green; `release.js --check` 0; fresh-profile PASS 13.6 s; two carried waivers remain waived and not passed). Live gates remain not passed: the repair candidate passed W1 idle but A2 failed p95 18.4/7.7 ms (2/3 windows) and A3 was not rerun (§7); the prior-cycle live-gate run recorded W1 measured fail and W2 not passed. Local commits only (2026-12-21, not pushed): W1 perf follow-up `c203977` and PiP UI polish slice `fe93726` (`docs/specs/2026-12-21-pip-ui-polish.md`, reviewed), unreleased at 3.9.128, awaiting owner review (§2); W1 A2/A3 paused, not passed.
- **Branch**: `main`; **Updated**: 2026-12-21.
- **Engine Version**: v2.12.2 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.128
tag: v3.9.128
commit: 0e166636bf12d9f3aed5240d604aa9ddab842a6c
status: published
asset_size_bytes: 1211864
asset_sha256: c509343f92a387e82459de004804fdae2390c985423aa4b135dbf77e5d1e6256
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: `readme-synced-species-capture` and old trophy cards passed 2026-12-16; `species-reload-live-check` passed on 3.9.120; 3.9.123 PiP and 3.9.126 in-place recovery live checks passed; `firefox-live-session` retired (never called passed); 3.9.128 repair candidate (`ea493f0c…`): W1 idle PASS; A2 NOT PASSED (2 of 3 fresh windows, p95 18.4/7.7 ms > 4 ms; window 3 `run-not-running` after storm cap); A3 comparison/profile not rerun on candidate; no gate passed.
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **3.9.128 release** (L3; published 2026-12-20; tag `v3.9.128` → `0e16663`; CI `50673363271`; source `20:05:54Z`, mirror `20:06:33Z`, both 1,211,864 / `c509343f…`; fresh-profile PASS 13.6 s): ships the W1 runtime performance repair candidate; repair task `docs/tasks/TASK-2026-12-20-3.9.128-w1-perf-repair.md` (completed for release, W1 not passed), release task `docs/tasks/TASK-2026-12-20-3.9.128-release.md`. 3.9.127 features (PiP control truth `cb2e419`, cap 250 `fa91133`, Billy Bass capture `ae40889`) published in 3.9.127.
- [x] **PiP UI polish slice** (L2; 2026-12-21; implemented, local commit `fe93726` after `c203977`, unreleased; version stays 3.9.128; awaiting owner review): `docs/specs/2026-12-21-pip-ui-polish.md`, `docs/tasks/TASK-2026-12-21-pip-ui-polish.md` — auto-hide PiP controls when the PiP window is unfocused (hover/focus reveal), compact translucent phase chip, filled SVG icon-only glass buttons with aria-label/title, steady focus camera (dead zones + eased pan/zoom). Supersedes the 3.9.127 always-visible rule. Focused 219/219; full 1144 (1143 pass, 1 skipped); typecheck 0; build 1,221,785 / `ad63c146…`; live PiP UI check and 60 s sampler pass; doctor 0. W1 A2/A3 live captures remain paused, not passed.

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.128 published 2026-12-20 (`docs/releases/3.9.128-publication-plan.md` EXECUTED, `docs/releases/3.9.128.md`); W1 runtime repair spec `docs/specs/2026-12-20-3.9.128-w1-perf-repair.md` and review `docs/reviews/2026-12-20-3.9.128-w1-perf-repair.md`; 3.9.127 published 2026-12-20 (docs frozen); active PiP UI polish spec `docs/specs/2026-12-21-pip-ui-polish.md` (local commits only).
- **Active Task Spec**: `docs/tasks/TASK-2026-12-20-3.9.128-release.md` (published); repair task `docs/tasks/TASK-2026-12-20-3.9.128-w1-perf-repair.md`; live-gate record `docs/tasks/TASK-2026-12-20-3.9.128-live-gates.md`; active slice `docs/tasks/TASK-2026-12-21-pip-ui-polish.md` (local commits only); earlier tasks in `docs/STATE-ARCHIVE.md`.
- **Key Source Files**: `autofish.js`, `panel.js`, `src/diagnostics.js`, `src/loop.js`, `types.d.ts`, `build-userscript.js`, `dist/autofish.user.js`, `tests/timing.test.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `docs/*`.
- **Verification Commands (Scoped)**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `bash scripts/validate-release-manifest.sh --root .`, `node scripts/check-release-manifest.js --mirror`, `bash .promptkit/scripts/check-doctor.sh --release`, `node scripts/release.js --check`.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-21-pip-ui-polish`
- **Task Record**: `docs/tasks/TASK-2026-12-21-pip-ui-polish.md`
- **Ceremony Level**: 2 (Controlled) for the PiP window UI, preview camera, tests and docs; any release is L3 and needs separate owner approval.
- **Specification**: `docs/specs/2026-12-21-pip-ui-polish.md`
- **Execution Scope**: `panel.js`, `autofish.js`, `tests/pip.test.js`, `tests/panel-render.test.js`, `tests/panel.test.js`, rebuilt `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`, the PiP spec/task pair; the uncommitted W1 runtime repair stays in the tree and is not released.
- **Execution State**: implemented, reviewed and verified 2026-12-21; local commits `c203977` + `fe93726` (not pushed); unreleased (version stays 3.9.128); awaiting owner review; focused 219/219, full 1144 (1143 pass, 1 skipped), typecheck 0, build 1,221,785 / `ad63c146…`, live PiP check + sampler pass, doctor 0; W1 A2/A3 paused, not passed
- **Next Action**: Owner review of the local PiP commit; do not push, bump the version or move tags v3.9.120..v3.9.128; carry the two waived live gates to 3.9.129 as not passed and W1 A2/A3 as paused, not passed.
- **Mapped `pk:tasks` Status**: implemented (local commits only, unreleased); awaiting owner review; two waivers carried to 3.9.129, not passed
- **Active Task Pointer**: `TASK-2026-12-21-pip-ui-polish` (local commits only)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-21
- **Current Revision**: 3.9.128 published plus local commits `c203977` (W1 perf follow-up) and `fe93726` (PiP polish) (not pushed); W1 repair live gates not passed, waivers carried to 3.9.129.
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
- **Blockers**: no code blocker. Firefox is a **deferred gate**, not a pass (`firefox-live-session` retired, D1). Accepted residuals: 3.9.93 panel tick p95 6.4 >4 ms (3.9.97 candidate fails ≤4.0); 3.9.97 read-cost A1 structural HOLD (`readScale:1`), A3 10.8% lower (short of 40%), no CPU profile; 3.9.98–3.9.100 receipt/species/health holds. Historical release sizes and Firefox matrix details are in `docs/STATE-ARCHIVE.md` and `docs/releases/CHECKLIST.md`.
- **Architectural Questions**: none open.
- **Open questions**: field-only live catches and long-run budget edges remain open; the accepted boundaries and synthetic coverage are recorded in the task record.
- **Technical Debt & Risks**: user-account automation risk; **Gecko frame-budget risk** (live Firefox unverified, owner-gated): historical matrix fails 80%-of-paused overhead (96.9/143.2, 1459 83.1), 1459 worst 139.3 >120, soak p95 30 / worst 452 with 6 detector-blind; core detector cost 8.5–11 ms snapshot and 2.4–4.0 ms findBubble; the 452 ms stall and 6 warnings remain unresolved. Original 1179 worsts (90.5–208.7) and 1459 drawer 99.6/21.0/118.4 were not reproduced; drawer classified game/temporal variance. Firefox heap unmeasured (no pass claimed); Chromium long tasks are game-chunk only. Dual checkout: verify capture address before a live pass.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`; the 2026-11-17/18 rows below are compact pointers to their archived full records.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | Focus pauses the run with a named reason, draws nothing, and releases only when the session ends or the toggle clears; prompt hiding was withdrawn after three attempts. `focusPref` stores the setting, not the live hold; a focus tick takes over a guard pause. | `AUTOFISH.md` 3.9.38-3.9.40; `docs/STATE-ARCHIVE.md` |
| 2026-11-18 | Unknown worklist | `__fish.log().worklist` classifies the cumulative unknown map at read time (`resolved`/`fragment`/`nonFish`/`open`); display aliases cover Pharaoh Cuttlefish and Golden Canny; released v3.9.49. | `AUTOFISH.md` 2026-11-18; `docs/STATE-ARCHIVE.md` |

---

## 7. Next Immediate Actions (Queued)
1. PiP UI polish slice (L2, implemented, local commits only, unreleased, version stays 3.9.128): `docs/specs/2026-12-21-pip-ui-polish.md` / `docs/tasks/TASK-2026-12-21-pip-ui-polish.md` — auto-hide controls when the PiP window is unfocused, compact translucent chip, filled icon glass buttons, steady focus camera; verified (full 1144, live PiP check + sampler) and reviewed; awaiting owner review; do not push or release without an owner instruction.
2. 3.9.128 published 2026-12-20 (tag `v3.9.128` → `0e16663`; CI `50673363271` green; source `20:05:54Z`, mirror `20:06:33Z`, both 1,211,864 / `c509343f…`; `release.js --check` 0; fresh-profile PASS 13.6 s; `releases/latest` 3.9.128); two waivers deferred to 3.9.129, **not passed**. Tags `v3.9.120`..`v3.9.128` must not move.
3. 3.9.128 W1 repair candidate live evidence (`ea493f0c…`, same runtime source, 3.9.127 version stamp): W1 idle **PASS**; A2 **NOT PASSED** (2 of 3 fresh windows accepted, p95 18.4 / 7.7 ms > 4 ms gate; window 3 `run-not-running` after storm cap); A3 same-scene comparison and clean 60 s profile **not rerun** on candidate. Published 3.9.127 baseline: W1 measured fail (A2 p95 40.7/14.4/21.8 ms; A3 8.899 vs 0.7268 ms/call, `lowerPct -1124.41%`, clean 60 s profile 5.87% detector self-share) and W2 not passed (L-09 + field-only catches pass; L-01/L-03/L-04/L-08 carried; rest re-held under D2). `firefox-live-session` retired (never called passed).
4. Published release tags, mirrors and frozen dist artifacts must not move; release history and accepted residuals are in `docs/releases/CHECKLIST.md` and §5.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md` (§0) — run `node scripts/state-archive.js` (`--dry-run` first to preview) instead of moving rows by hand; it archives every finished §8 row except the two newest, never the in-progress session row, and appends whole blocks byte-for-byte. A `--today` later than the local date is refused (exit 3) because it would archive the in-progress row; `--allow-future-today` overrides that only for a simulated run on a copy.
Compact record of pairing sessions (rows 2026-11-29..2026-12-06 archived in `docs/STATE-ARCHIVE.md`; the 2026-12-05/06 onboarding, 3.9.94–3.9.103 rows moved there under § Archived from STATE 2026-12-07):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-21 | Buffy | PiP UI polish (unreleased) | Auto-hide PiP controls on window focus/hover/focus-within, compact translucent chip, filled SVG icon-only 28 px glass buttons, steady focus camera (dead zone + 140 ms ease); React Bits rejected; review fixes (chip .68, aspect clamp, single class writer); focused 219/219; full 1144 (1143 pass, 1 skipped); typecheck 0; build 1,221,785 / `ad63c146…`; live PiP check + 60 s sampler; doctor 0; W1 A2/A3 paused, not passed; local commit `fe93726`, version 3.9.128. | `panel.js`; `autofish.js`; `tests/pip.test.js`; `tests/panel-render.test.js`; `tests/panel.test.js`; `dist/autofish.user.js`; `docs/specs/2026-12-21-pip-ui-polish.md`; `docs/tasks/TASK-2026-12-21-pip-ui-polish.md`; `README.md`; `AUTOFISH.md`; `docs/STATE.md`; `docs/README.md` |
| 2026-12-20 | Buffy | 3.9.128 W1 repair + release | A2 displayed-timer signatures, guarded DOM writes, Diagnostics report caching, `profileOpen` observer cache; A3 real-work counters, `profileOpen` cache, dense early reject, `nextBubbleAt`/thresholds/throttle/reuse/snapshot cache and `tickPerf` unchanged; focused 355/355; full 1140/1140; typecheck 0; two builds 1,211,864 / `c509343f…`; docs 4/4; W1 idle PASS; A2 2/3 windows p95 18.4/7.7 ms fail; A3 not rerun; two waivers deferred to 3.9.129, not passed; published 2026-12-20 as tag `v3.9.128` → `0e16663`; CI `50673363271`; source `20:05:54Z`, mirror `20:06:33Z`; `release.js --check` 0; fresh-profile PASS 13.6 s. | `panel.js`; `autofish.js`; `scripts/live-evidence.js`; tests; `dist/autofish.user.js`; `package.json`; `package-lock.json`; `docs/releases/3.9.128*`; `docs/reviews/2026-12-20-3.9.128-w1-perf-repair.md`; `docs/perf/2026-12-20-3.9.128-*`; `README.md`; `AUTOFISH.md`; `docs/STATE.md`; `docs/README.md`; `docs/releases/CHECKLIST.md` |
| 2026-12-17 | Buffy | 3.9.122 release (deferred live gates, A2/A3) | Recorded D1–D4; A2 fixes (`renderLog` memo, one `healthKey`/paint, cached display CSS size, guarded writes); A3 negative pixel-miss reuse (200 ms default, exact cast/reel bypass, hits never cached); focused 239/239; full 1066 (1065 pass, 1 skipped); typecheck 0; two builds 1,125,206 / `70d66c88…`; docs 4/4; doctor 0; manifest published with three waivers deferred to 3.9.123; live gates not run, not passed; published 2026-12-17 as tag `v3.9.122` → `d2b021d`; CI `49998781286`; source `07:14:48Z`, mirror `07:15:05Z`; `release.js --check` 0; fresh-profile PASS 15.2 s; `releases/latest` 3.9.122. | `panel.js`; `autofish.js`; `tests/perf.test.js`; `tests/panel-render.test.js`; `dist/autofish.user.js`; `package.json`; `package-lock.json`; `docs/releases/3.9.122*`; `docs/specs/2026-12-17-3.9.122-deferred-live-gates.md`; `docs/tasks/TASK-2026-12-17-3.9.122-deferred-live-gates.md`; `docs/reviews/2026-12-17-3.9.122-live-gates-not-run.md`; `README.md`; `AUTOFISH.md`; `docs/STATE.md`; `docs/README.md` |
| 2026-12-17 | Buffy | 3.9.120 release | Cached Species reload hardening: unified `cacheFacts()` scan, strict single live account scope for `read()`/`readCached()`, old/new account conflict rejection, loose fallback removed; `tests/game-journal.test.js` 18/18; build 1,119,826 / `344847e8…` twice; full 1062 (1061 pass, 1 skipped); typecheck 0; docs 4/4; D1 cached reload live check passed on the hardened candidate; four owner live gates waived to 3.9.121, not passed; published 2026-12-17 (tag v3.9.120 → 6a20275; CI 49945985715; source 00:57:59Z, mirror 00:58:17Z; fresh-profile PASS 13.5 s); state archive flushed 2 §8 and 2 §9 rows (post 134 lines / 4,955 tokens). | `src/game-journal.js`; `tests/game-journal.test.js`; `dist/autofish.user.js`; `package.json`; `package-lock.json`; `docs/releases/3.9.120*`; `docs/tasks/TASK-2026-12-17-3.9.120-species-reload-hardening.md`; `docs/reviews/2026-12-17-cached-species-reload-3.9.120.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 and the 2026-12-05/06 3.9.91–3.9.94 rows archived in `docs/STATE-ARCHIVE.md` (the latter under § Archived from STATE 2026-12-07).

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-21 (PiP UI polish) | not tracked | host telemetry unavailable | not measured | verification=full 1144 tests (1143 pass, 1 skipped), focused 219/219, typecheck 0, build 1,221,785 / `ad63c146…`, docs 4/4, doctor 0, live PiP UI check and 60 s sampler, review complete; outcome=local-commit |
| 2026-12-18 (3.9.125 release) | not tracked | host telemetry unavailable | not measured | verification=full 1105/1105, typecheck 0, build 1,178,327 / `04579da5…` twice, docs 4/4, validator/manifest published, doctor 0, tag v3.9.125 → b3cbafd, CI 50354987329 green, source 17:58:33Z, mirror 17:59:10Z, fresh-profile PASS 13.0 s; two live gates waived to 3.9.126 and not passed; firefox-live-session retired; W1–W2 not run; outcome=published |
| 2026-12-11 (3.9.111 release prep) | not tracked | host telemetry unavailable | not measured | verification=963/963, focused trophy/viewer 216/216, typecheck 0, build 1,029,205 / `6bc2c678…` twice, docs 4/4 and validator/manifest green, doctor 0, state 5,770 <= 6,000; shiny-star guard restored with red→green real-DOM test; A1 live evidence skipped at the user's instruction because the game was paused with player-block; current build not installed for A1; outcome=release-authorized-a1-skipped |
| 2026-12-07 (release-gate CI) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (a `sed -i` deleted docs/STATE.md and it was restored from HEAD; two compaction scripts aborted before writing); interventions=not tracked; verification=CI `47925103619` green on both attempts (3 jobs), doctor 0 at 5,477 tok, manifest `VALID`, typecheck 0, 878/878; outcome=accepted |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, CI `49785928433` green, fresh-profile PASS 11.7 s; six live gates waived to 3.9.120, not passed; outcome=published |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor 0, tag `v3.9.119` → `3c2d3bb`, CI `49785928433` green, fresh-profile PASS 11.7 s; six owner live gates waived to 3.9.120, not passed; outcome=published |
| 2026-12-17 (3.9.120 release) | not tracked | host telemetry unavailable | not measured | verification=1062 tests (1061 pass, 1 skipped), focused game-journal 18/18, typecheck 0, build 1,119,826 / `344847e8…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, tag v3.9.120 → 6a20275, CI 49945985715 green, source 00:57:59Z, mirror 00:58:17Z, fresh-profile PASS 13.5 s, D1 cached reload live check passed on the hardened candidate, four live gates waived to 3.9.121, not passed; outcome=published |
| 2026-12-17 (3.9.121 release) | not tracked | host telemetry unavailable | not measured | verification=1063 tests (1062 pass, 1 skipped), focused receipt 16/16, typecheck 0, build 1,120,563 / `db6e2bcf…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, tag v3.9.121 → 74de212, CI 49979820750 green, source 04:59:23Z, mirror 04:59:35Z, fresh-profile PASS 11.8 s, three live gates waived to 3.9.122, not passed; outcome=published |
| 2026-12-17 (3.9.122 release) | not tracked | host telemetry unavailable | not measured | verification=1066 tests (1065 pass, 1 skipped), focused 239/239, typecheck 0, build 1,125,206 / `70d66c88…` twice, docs 4/4, validator/manifest published with three waivers, doctor `--release` MATCH, tag v3.9.122 → d2b021d, CI 49998781286 green, source 07:14:48Z, mirror 07:15:05Z, fresh-profile PASS 15.2 s, live gates waived to 3.9.123 and not passed; outcome=published |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
