# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.131 candidate 2026-12-25 (unreleased; Fish inventory + smart sell; candidate manifest `docs/releases/3.9.131.json`; draft PR #41; base 3.9.130 published 2026-12-25, manifest archived). Earlier history in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.131 CANDIDATE 2026-12-25 (unreleased)** — Fish inventory + smart sell on draft PR #41; candidate manifest `docs/releases/3.9.131.json`, 3.9.130 manifest archived, version bumped, wave 1 module + cached list/plan; dist 1,410,370 / `c2b0d318…`; PR CI green; live sell fixed (≤500-id batches + list-lag); progress/Cancel; 6 Anchovy sold, cancel after batch 1 verified; no tag/release/publish.
- **Branch**: `freebuff/pull-main-and-upgrade-prompkit-os`; **Updated**: 2026-12-25.
- **Engine Version**: v2.13.0 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.131
tag: v3.9.131
commit: 7294a0264918490e268d24a7f4d3d97e0dd0e8fd
status: candidate
asset_size_bytes: 0
asset_sha256:
<!-- RELEASE-STATUS:END -->
- **Owner live gates**: `readme-synced-species-capture` and old trophy cards passed 2026-12-16; `species-reload-live-check` passed on 3.9.120; 3.9.123 PiP and 3.9.126 in-place recovery checks passed; `firefox-live-session` retired (never called passed); W1 idle PASS; **W1 A2 PASSED** (accepted 2026-12-21; 3/3 windows p95 3.0/2.0/1.8 ms on the 3.9.128 chain); A3 Option B capture 1 FAIL C4 (+26.0%), rerun FAIL C4 (+46.4%, gap in grab); 3.9.129 frame-cache re-capture **PASSED C1–C5** (lockDial +10.75%, clean profile 8.22%; review 2026-12-21); W1 overall awaits owner acceptance; W2 not passed. Three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture` E1 pending) deferred to 3.9.131, not passed.
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.
- [x] **3.9.128 release** (L3; published 2026-12-20; tag `v3.9.128` → `0e16663`; CI `50673363271`; both 1,211,864 / `c509343f…`; fresh-profile PASS 13.6 s; W1 not passed).
- [x] **PiP UI polish slice** (L2; 2026-12-21; local commit `fe93726`, unreleased; version stays 3.9.128): `docs/tasks/TASK-2026-12-21-pip-ui-polish.md`; auto-hide PiP controls, compact chip, icon-only glass buttons, steady focus camera; focused 219/219, full 1144; live PiP check.
- [x] **W1 A2 outlier fix** (L2; 2026-12-21; commits `8e3cf07`, `dded05a`; version 3.9.128): `docs/tasks/TASK-2026-12-21-w1-a2-outlier-fix.md`; live A2 3/3 p95 3.0/2.0/1.8 ms accepted 2026-12-21 as passing W1 A2 on the 3.9.128 chain.
- [x] **A3 gate Option B** (L2; 2026-12-21; commit `24336e1`): `docs/tasks/TASK-2026-12-21-a3-gate-option-b.md`; capture 1 C4 FAIL (+26.0%), 3.9.129 re-capture PASSED C1–C5; W1 overall awaits owner acceptance.
- [x] **3.9.129 readUI frame cache** (L2; 2026-12-21; commit `cfb6f3d`): `docs/tasks/TASK-2026-12-21-readui-frame-cache.md`; `readUIFrame` cache + invalidation; build 1,225,494 / `d01531c7…`; live A3 Option B PASSED C1–C5; W1 overall awaits owner acceptance.
- [x] **3.9.129 release** (L3; published 2026-12-21; tag `v3.9.129` → `01aeac5`; CI `50807856944`; source `13:11:20Z`, mirror `13:11:51Z`, both 1,225,494 / `d01531c7…`; fresh-profile PASS 13.4 s; release task `TASK-2026-12-21-3.9.129-release`; two waivers carried to 3.9.130, not passed).
- [x] **Secret trophy card capture** (L2; 2026-12-25; PR #39 merged `95bd361`; version 3.9.130; `docs/tasks/TASK-2026-12-25-secret-trophy-card-capture.md`): probe, actor evidence, diagnostics ring (≤ 10), one-slot capture, hold guard, additive `captureMeta`; secret 27/27, focused 260/260, full 1177 (1176 pass, 1 skipped); typecheck 0; build 1,247,703 / `d579375d…`; E1 live Secret gate pending, waived to 3.9.131, not passed; review `docs/reviews/2026-12-25-secret-trophy-card-capture.md`.
- [x] **3.9.130 release** (L3; published 2026-12-25; tag `v3.9.130` → `a895a75`; CI `51820537306`; source `17:19:24Z`, mirror `17:19:38Z`, both 1,247,703 / `d579375d…`; stable URL HTTP 200 same bytes/hash; fresh-profile check failed to launch in sandbox, not passed; three waivers deferred to 3.9.131, not passed).
- [/] **Fish inventory + smart sell** (L2; 2026-12-25; `AUTH-fish-inventory-smart-sell-20261225` + follow-up `AUTH-fish-inventory-checks-install-20261225`; 3.9.131 candidate on draft PR #41): `docs/tasks/TASK-2026-12-25-fish-inventory-and-smart-sell.md`; M1–M4 built; full 1221/1221, validator VALID, PR CI green, build 1,410,370 / `c2b0d318…`; wave 1 `src/inventory-sheet.js` + 26k list/plan cache; live sheet 26,459 rows; live sell fixed (batches, list-lag); 6 Anchovy sold, progress/cancel live; no tag/release/publish; review `docs/reviews/2026-12-25-fish-inventory-and-smart-sell.md`; draft PR open.

---

## 3. Active Working Set
- **Target Workspace / Package**: standalone repo, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.130 published `docs/releases/3.9.130-publication-plan.md` / `docs/releases/3.9.130.md` (2026-12-25); 3.9.129 published `docs/releases/3.9.129-publication-plan.md` / `docs/releases/3.9.129.md` (2026-12-21); earlier specs in `docs/STATE-ARCHIVE.md`.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-25-3.9.130-release.md` (published 2026-12-25); manifest `docs/releases/3.9.130.json` (published);
- **Release authorization checkpoint** (`AUTH-3.9.130-release-20261225`): owner instruction "prepare publish and release" (2026-12-25, recorded `2026-12-25T17:04:00Z` in the plan) = release prep, release commit, tag `v3.9.130`, branch/tag push, source/mirror release, verification and closeout; three waivers deferred to 3.9.131, not passed; durable copy in the release Task Record.
- **Run authorization checkpoint** (`AUTH-secret-trophy-card-capture-20261225`): owner instruction "1 Pk:auto until pr" (2026-12-25) = `pk:auto --until pr`; feature work to draft PR for review (merge/tag/release/publish excluded); candidate-prep option 1 checkpoint allowed only the 3.9.130 candidate manifest, 3.9.129 archive, version bump, dist rebuild and draft-branch push; durable copies in the Task Record. Earlier tasks in `docs/STATE-ARCHIVE.md`.
- **Key Source Files**: `autofish.js`, `panel.js`, `src/diagnostics.js`, `src/loop.js`, `types.d.ts`, `build-userscript.js`, `dist/autofish.user.js`, `tests/timing.test.js`, `tests/result-missing.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `docs/*`.
- **Verification Commands (Scoped)**: `npm run typecheck`; `node --test`; `bash .promptkit/scripts/check-doctor.sh`; release: `bash scripts/validate-release-manifest.sh --root .`, `node scripts/check-release-manifest.js --mirror`, `bash .promptkit/scripts/check-doctor.sh --release`, `node scripts/release.js --check`.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-25-3.9.130-release`
- **Task Record**: `docs/tasks/TASK-2026-12-25-3.9.130-release.md`
- **Ceremony Level**: 2 (Controlled) for release prep; the 3.9.130 release is L3 and authorized by owner instruction "prepare publish and release".
- **Specification**: `docs/releases/3.9.130-publication-plan.md`
- **Execution Scope**: `autofish.js` (Secret trophy card capture: card-node probe, actor evidence, diagnostics ring, one-slot capture, hold guard, additive captureMeta), `src/loop.js`, `panel.js`, `types.d.ts`, `tests/`, `package.json`, `package-lock.json`, `dist/autofish.user.js` (1,247,703), `docs/releases/3.9.130*`, `docs/releases/archive/3.9.129.json`, specs/tasks/reviews, owner docs (`README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`, `docs/releases/CHECKLIST.md`) and this release task; no detector, threshold or schema change.
- **Execution State**: published 2026-12-25; tag v3.9.130 → a895a75; CI 51820537306 green; source/mirror 1,247,703 / d579375d…; stable URL HTTP 200 same bytes/hash; three waivers deferred to 3.9.131, not passed
- **Next Action**: Published 2026-12-25 (tag v3.9.130 → a895a75; CI 51820537306 green; source/mirror 1,247,703 / d579375d…; stable URL HTTP 200 same bytes/hash; fresh-profile check failed to launch in sandbox, not passed). Do not move tags v3.9.120..v3.9.130. Carry the three waived gates to 3.9.131 as not passed.
- **Mapped `pk:tasks` Status**: published 2026-12-25; three waivers deferred to 3.9.131, not passed
- **Active Task Pointer**: `TASK-2026-12-25-3.9.130-release` (published)
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: 2026-12-25 17:04 UTC
- **Current Revision**: 3.9.130 published 2026-12-25 (tag v3.9.130 → a895a75; CI 51820537306; source 17:19:24Z, mirror 17:19:38Z, both 1,247,703 / d579375d…; three waivers deferred to 3.9.131, not passed)
---

## 4. Locked Technical Invariants (Do Not Undo)
Human-approved rules only, each with an inline source (`DECISION-*` or `policy: <path>`; `protocols/context-sync.md` §3.1); candidate learnings stay in §4A.

**Illustrative syntax — not invariant entries.**

```text
<invariant> — source: DECISION-<spec-slug>-<nnn>
<invariant> — source: policy: <project-relative path>
```

A candidate learning or derived baseline is never locked without one of those sources; keep it in §4A until a human decision is recorded.

Detected-document divergences belong in the Intake Record, not §4; an unsupported override claim stays out.

**Empty state — not an invariant entry.** Leave §4 without entry bullets until a decision is locked; never pre-fill one.

---

## 4A. Candidate Learnings (Unpromoted)

Staging area for proposed rules; never policy or invariants until a recorded human decision (approver, date, evidence, destination; `protocols/context-sync.md` §3.1).

| Date | Proposed Rule | Source / Evidence | Scope | Status | Human Decision (approver, date, destination) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| not tracked | not tracked | not tracked | not tracked | not tracked | not tracked |

---

## 5. Known Blockers, Risks & Open Questions
- **Blockers**: no code blocker. Firefox is a **deferred gate**, not a pass (`firefox-live-session` retired, D1). Accepted residuals: 3.9.93 panel tick p95 6.4 >4 ms (3.9.97 candidate fails ≤4.0); 3.9.97 read-cost A1 structural HOLD (`readScale:1`), A3 10.8% lower (short of 40%), no CPU profile; 3.9.98–3.9.100 receipt/species/health holds. Historical release sizes and Firefox matrix details are in `docs/STATE-ARCHIVE.md` and `docs/releases/CHECKLIST.md`.
- **Architectural Questions**: none open.
- **Open questions**: field-only live catches and long-run budget edges remain open; the accepted boundaries and synthetic coverage are recorded in the task record.
- **Technical Debt & Risks**: user-account automation risk; **Gecko frame-budget risk** (live Firefox unverified, owner-gated): historical matrix failures, 452 ms soak stall and 6 detector-blind warnings unresolved; Firefox heap unmeasured (no pass claimed); Chromium long tasks are game-chunk only; historical details in `docs/STATE-ARCHIVE.md`. Dual checkout: verify capture address before a live pass.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`; the 2026-11-17/18 rows below are compact pointers to their archived full records.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | Focus pauses the run with a named reason, draws nothing, and releases only when the session ends or the toggle clears; prompt hiding was withdrawn after three attempts. `focusPref` stores the setting, not the live hold; a focus tick takes over a guard pause. | `AUTOFISH.md` 3.9.38-3.9.40; `docs/STATE-ARCHIVE.md` |
| 2026-11-18 | Unknown worklist | `__fish.log().worklist` classifies the cumulative unknown map at read time (`resolved`/`fragment`/`nonFish`/`open`); display aliases cover Pharaoh Cuttlefish and Golden Canny; released v3.9.49. | `AUTOFISH.md` 2026-11-18; `docs/STATE-ARCHIVE.md` |

---

## 7. Next Immediate Actions (Queued)
1. 3.9.131 candidate (unreleased) on draft PR #41 awaits human review: candidate manifest `docs/releases/3.9.131.json`, 3.9.130 manifest archived unchanged, version bumped, dist 1,410,370 / `c2b0d318…`; base 3.9.130 published 2026-12-25 (tag `v3.9.130` → `a895a75`; CI `51820537306`; 1,247,703 / `d579375d…`); three waivers (`speed-calibration-matrix`, `field-watch-runbook`, `secret-trophy-live-capture` E1 pending) deferred to 3.9.131, **not passed**. Do not move tags `v3.9.120`..`v3.9.130`.
2. 3.9.129 published 2026-12-21 (tag `v3.9.129` → `01aeac5`; CI `50807856944` green; source `13:11:20Z`, mirror `13:11:51Z`, both 1,225,494 / `d01531c7…`; `release.js --check` 0; fresh-profile PASS 13.4 s); tags `v3.9.120`..`v3.9.129` must not move.
3. 3.9.128 published 2026-12-20 (tag `v3.9.128` → `0e16663`; CI `50673363271` green; both 1,211,864 / `c509343f…`; fresh-profile PASS 13.6 s); its waivers carried forward to 3.9.131, **not passed**.
4. W1 `speed-calibration-matrix` **awaits owner acceptance of the combined gate**: idle PASS; A2 **PASSED** (owner accepted 2026-12-21, p95 3.0/2.0/1.8 ms on 3.9.128 chain); A3 Option B capture 1 FAIL C4 (+26.0%), rerun FAIL C4 (+46.4%), **3.9.129 re-capture PASSED C1–C5** (lockDial +10.75%, clean profile 8.22%; review 2026-12-21). W2 field-watch **not passed** (L-09 + field-only catches pass; L-01/L-03/L-04/L-08 carried; rest re-held under D2). `firefox-live-session` retired.
5. Published release tags, mirrors and frozen dist artifacts must not move; release history and accepted residuals are in `docs/releases/CHECKLIST.md` and §5.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md` (§0) — run `node scripts/state-archive.js` (`--dry-run` first); it archives finished §8 rows except the two newest, never the in-progress row; `--today` later than the local date is refused (exit 3).
Compact record of pairing sessions (rows 2026-11-29..2026-12-06 archived in `docs/STATE-ARCHIVE.md`; the 2026-12-05/06 onboarding, 3.9.94–3.9.103 rows moved there under § Archived from STATE 2026-12-07):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-25 | Buffy | Fish inventory + smart sell (`pk:auto --until pr`) | `AUTH-fish-inventory-smart-sell-20261225` + follow-up `AUTH-fish-inventory-checks-install-20261225`: M1–M4; 3.9.131 candidate (draft PR #41; manifest `docs/releases/3.9.131.json`, 3.9.130 archived; dist 1,410,370 / `c2b0d318…`); wave 1 `src/inventory-sheet.js` + 26k list/plan cache; full 1221/1221; validator VALID; PR CI green; live sheet 26,459 rows; live gate reader 26,398, order, `sell-screen-closed`, Leech move; live sell fixed (batches, list-lag wait); batch progress/cancel verified live; 6 Anchovy incl. cancel after batch 1; 500-fish batch, full sale, hand/Tampermonkey clicks not run; no tag/release/publish. | `src/game-inventory.js`; `src/game-inventory-bridge.js`; `autofish.js`; `session.js`; `panel.js`; `types.d.ts`; `dist/autofish.user.js`; `tests/game-inventory*.test.js`; `tests/session.test.js`; task/review; `README.md`; `AUTOFISH.md`; `docs/README.md`; `docs/STATE.md` |
| 2026-12-25 | Buffy | Secret trophy card capture + 3.9.130 candidate prep | `AUTH-secret-trophy-card-capture-20261225` (`pk:auto --until pr`; draft PR #39): T1–T7 code/docs, focused/full suite pass, typecheck 0; E1 pending, not passed. Owner option 1: failed 3.9.129 manifest check recorded, 3.9.130 candidate manifest, 3.9.129 manifest archived, version bump, dist rebuilt 1,247,703 / `d579375d…`; no tag/release/publish. | `autofish.js`; `src/loop.js`; `panel.js`; `types.d.ts`; `tests/`; `dist/autofish.user.js`; `package.json`; `package-lock.json`; `docs/releases/3.9.130*`; `docs/releases/archive/3.9.129.json`; task/review; `AUTOFISH.md`; `docs/STATE.md`; `docs/README.md`; `README.md` |
| 2026-12-21 | Buffy | 3.9.129 release (published) | Released 3.9.129: readUI CSS frame cache (commit `cfb6f3d`; build 1,225,494 / `d01531c7…` twice) and A3 Option B harness/capture (commit `24336e1`); owner instruction "commit and prepare release and publish" recorded `2026-12-21T12:52:36Z`; release commit `01aeac5` tagged `v3.9.129`; CI `50807856944` green; source `13:11:20Z`, mirror `13:11:51Z`; full 1149/1149 (c=2); typecheck 0; docs 4/4; validator/manifest published; doctor 0; release.js --check 0; fresh-profile PASS 13.4 s; two waivers carried to 3.9.130, not passed. | `docs/releases/3.9.129*`; `docs/tasks/TASK-2026-12-21-3.9.129-release.md`; `README.md`; `AUTOFISH.md`; `docs/STATE.md`; `docs/README.md`; `docs/releases/CHECKLIST.md`; archived `docs/releases/archive/3.9.128.json` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 and the 2026-12-05/06 3.9.91–3.9.94 rows archived in `docs/STATE-ARCHIVE.md` (the latter under § Archived from STATE 2026-12-07).

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-25 (3.9.130 release) | not tracked | host telemetry unavailable | not measured | verification=full 1177 (1176 pass, 1 skipped), typecheck 0, two builds 1,247,703 / `d579375d…`, docs 4/4, validator/manifest published (--mirror verified), doctor 0 local (docs-drift 10/10), git diff --check, release commit `a895a75`, lightweight tag `v3.9.130`, CI `51820537306` green (test/typecheck/release), source `17:19:24Z`, mirror `17:19:38Z`, both 1,247,703 / `d579375d…`, anonymous stable URL HTTP 200 same bytes/hash `@version 3.9.130`; release.js --check and local online doctor --release not run (no gh/token); fresh-profile check failed to launch (libglib-2.0.so.0 missing), not passed; three waivers deferred to 3.9.131, not passed; publication record `9566285`; final CI `51821787362` green (release job doctor --release passed); closeout commit `c3802c9`; closeout CI `51822036514` green (release job doctor --release passed); outcome=published |
| 2026-12-21 (A3 Option B approved, capture + review) | not tracked | host telemetry unavailable | not measured | verification=focused live-evidence 9/9, full suite 1147/1147 (c=2; default flaked watch stub), typecheck 0, docs 4/4, doctor 0, git diff --check, sha256sum 3/3; A2 accepted; A3 Option B capture 3 windows/side, C1/C2/C3/C5 pass, C4 FAIL (lockDial +26.0%), clean 60 s profile 9.34%; review written; W1 NOT PASSED; outcome=in-progress (uncommitted) |
| 2026-12-21 (W1 A2 outlier fix) | not tracked | host telemetry unavailable | not measured | verification=focused 267/267, full 1145 (1144 pass, 1 skipped), typecheck 0, build 1,222,772 / `d90cd654…`, docs 4/4, doctor 0, live A2 3/3 windows p95 3.0/2.0/1.8 ms, storm cleared, ring saved, steady 240 p50 1.1 / p95 2.1, diagnostics open/closed screenshots viewed; W1 idle live not rerun (active run); outcome=local-commit (awaiting owner review) |
| 2026-12-21 (PiP UI polish) | not tracked | host telemetry unavailable | not measured | verification=full 1144 tests (1143 pass, 1 skipped), focused 219/219, typecheck 0, build 1,221,785 / `ad63c146…`, docs 4/4, doctor 0, live PiP UI check and 60 s sampler, review complete; outcome=local-commit |
| 2026-12-18 (3.9.125 release) | not tracked | host telemetry unavailable | not measured | verification=full 1105/1105, typecheck 0, build 1,178,327 / `04579da5…` twice, docs 4/4, validator/manifest published, doctor 0, tag v3.9.125 → b3cbafd, CI 50354987329 green, source 17:58:33Z, mirror 17:59:10Z, fresh-profile PASS 13.0 s; two live gates waived to 3.9.126 and not passed; firefox-live-session retired; W1–W2 not run; outcome=published |
| 2026-12-11 (3.9.111 release prep) | not tracked | host telemetry unavailable | not measured | verification=963/963, focused trophy/viewer 216/216, typecheck 0, build 1,029,205 / `6bc2c678…` twice, docs 4/4 and validator/manifest green, doctor 0, state 5,770 <= 6,000; shiny-star guard restored with red→green real-DOM test; A1 live evidence skipped at the user's instruction because the game was paused with player-block; current build not installed for A1; outcome=release-authorized-a1-skipped |
| 2026-12-07 (release-gate CI) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (a `sed -i` deleted docs/STATE.md and it was restored from HEAD; two compaction scripts aborted before writing); interventions=not tracked; verification=CI `47925103619` green on both attempts (3 jobs), doctor 0 at 5,477 tok, manifest `VALID`, typecheck 0, 878/878; outcome=accepted |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, CI `49785928433` green, fresh-profile PASS 11.7 s; six live gates waived to 3.9.120, not passed; outcome=published |
| 2026-12-16 (3.9.119 release) | not tracked | host telemetry unavailable | not measured | verification=1059 tests (1058 pass, 1 skipped), focused 149/149, typecheck 0, build 1,118,930 / `0adcd40b…` twice, docs 4/4, validator/manifest published, doctor 0, tag `v3.9.119` → `3c2d3bb`, CI `49785928433` green, fresh-profile PASS 11.7 s; six owner live gates waived to 3.9.120, not passed; outcome=published |
| 2026-12-17 (3.9.121 release) | not tracked | host telemetry unavailable | not measured | verification=1063 tests (1062 pass, 1 skipped), focused receipt 16/16, typecheck 0, build 1,120,563 / `db6e2bcf…` twice, docs 4/4, validator/manifest published, doctor `--release` MATCH, tag v3.9.121 → 74de212, CI 49979820750 green, source 04:59:23Z, mirror 04:59:35Z, fresh-profile PASS 11.8 s, three live gates waived to 3.9.122, not passed; outcome=published |
| 2026-12-21 (3.9.129 release) | not tracked | host telemetry unavailable | not measured | verification=full 1149/1149 (c=2), typecheck 0, two builds 1,225,494 / `d01531c7…`, docs 4/4, validator/manifest published, doctor 0, git diff --check, release commit 01aeac5, tag v3.9.129, CI 50807856944 green, source 13:11:20Z, mirror 13:11:51Z, release.js --check 0, fresh-profile PASS 13.4 s; two waivers deferred to 3.9.130, not passed; outcome=published |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=; repairs=; interventions=; verification=; outcome=`; never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: operational telemetry, not CPAC benchmark evidence or provider billing; preserve historical rows and the five-column shape without silent backfill.
