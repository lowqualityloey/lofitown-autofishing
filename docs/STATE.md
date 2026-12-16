# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing; autofish 3.9.116 local candidate (committed locally, not published) adds Town Almanac location and magazine event groups to Species; build 1,054,507 / `9fd7c14a…`; full 1000 tests (999 pass, 1 skipped); typecheck 0; read-only Ego preview check passed on the live 135/232 snapshot at 266 px; active 3.9.115 run untouched; in-game tab check pending. 3.9.115 published 2026-12-15 holds trophy capture for two nearly identical inner-card frames at least 180 ms apart, keeps the card open for the one bounded retry, and hardens single-shot finish; build 1,040,381 / `60614a48…`; 996/996; typecheck 0. 3.9.114 published 2026-12-15 (tag `v3.9.114` → `6f7ec0a`; 1,036,989 / `b64cafe8…`; 991/991; profile-scoped trophy expiry pruning). 3.9.113 prior (tag `v3.9.113` → `93bcc71`; 1,036,830 / `fd612ee0…`; 990/990; native-size viewer, 1024 px capture cap, two-frame size check). Earlier releases are in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **3.9.116 LOCAL CANDIDATE — NOT PUBLISHED (2026-12-15)** — Species location/event groups, panel rows and grouped missing list; build 1,054,507 / `9fd7c14a…`; full 1000 tests (999 pass, 1 skipped); focused 200/200; typecheck 0; read-only Ego preview check passes at 266 px on the live 135/232 snapshot; active 3.9.115 run stayed running and untouched; in-game 3.9.116 tab check pending until reload; local commit only, no tag, push or publish. 3.9.115 remains latest published (`v3.9.115` → `9ffd999`; CI `49498033693`; 1,040,381 / `60614a48…`; fresh-profile PASS 11.5 s). PromptKit OS upgraded to v2.12.2. Details are in `docs/releases/3.9.116.md`.
- **Branch**: `main`; **Updated**: 2026-12-15.
- **Engine Version**: v2.12.2 @ unknown
- **Release status**: projected below; machine-checked by `bash .promptkit/scripts/check-doctor.sh --release`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.115
tag: v3.9.115
commit: 9ffd9993474c48cd4136707058e54e92153faeb9
status: published
asset_size_bytes: 1040381
asset_sha256: 60614a4839edcc6e1192e554d0d2feccf82cbcfa3eace793fe8167d1f6c313ff
<!-- RELEASE-STATUS:END -->
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: 3.9.116 local candidate (`docs/specs/2026-12-15-3.9.116-species-locations.md`, `docs/releases/3.9.116.md`); 3.9.115 remains latest published (`docs/releases/3.9.115.md`); the trophy audit is `docs/reviews/2026-12-15-trophy-card-quality.md`. `docs/releases/CHECKLIST.md` is the release gate.
- **Active Task Spec**: `docs/tasks/TASK-2026-12-15-3.9.116-species-locations.md` (AC-01..AC-07; AC-07 preview pass, in-game pending; 1000 tests, 999 pass, 1 skipped; 1,054,507 / `9fd7c14a…`; local candidate). Prior 3.9.111/110/109/108 tasks are published; 3.9.99/98/97 remain held; earlier records in `docs/STATE-ARCHIVE.md`.
- **Key Source Files (working tree)**: `autofish.js`, `src/detector-health.js`, `src/diagnostics.js`, `src/vision.js`, `src/receipt.js`, `src/ledger.js`, `panel.js`, `src/loop.js`, `tests/detector-health.test.js`, `tests/detector-health-guards.test.js`, `tests/doctor.test.js`, `tests/panel-render.test.js`, `build-userscript.js`, `scripts/state-archive.js`, `tests/state-archive.test.js`, `dist/autofish.user.js`, `docs/*`.
- **Prior release file inventories (3.9.88–3.9.93)**: archived byte-for-byte in `docs/STATE-ARCHIVE.md` § Archived 2026-12-06.
- **Verification Commands (Scoped)**: `wsl.exe -d Ubuntu -- bash -lc 'cd ~/personal/lofitown-autofishing && node node_modules/typescript/bin/tsc --noEmit && node --test'`, then `bash .promptkit/scripts/check-doctor.sh`; `npm run typecheck` and `npm test` fail from this shell (npm starts `cmd.exe` on the UNC path, and the local `typescript` install is for Linux); `node scripts/release.js --check` only after a tagged source release exists (it fails before that by design). Release gate: `bash scripts/validate-release-manifest.sh --root .`, `node scripts/check-release-manifest.js [--mirror]`, `bash .promptkit/scripts/check-doctor.sh --release`; `docs/releases/3.9.115.json` is the published manifest; `docs/releases/archive/3.9.114.json` is the prior published manifest.

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-15-3.9.116-species-locations`
- **Task Record**: `docs/tasks/TASK-2026-12-15-3.9.116-species-locations.md`
- **Ceremony Level**: `2`
- **Specification**: approved PromptKit L2 plan in this thread; spec docs/specs/2026-12-15-3.9.116-species-locations.md
- **Execution Scope**: src/ledger.js, panel.js, types.d.ts, tests/species.test.js, tests/panel-render.test.js, tests/panel.test.js, dist/autofish.user.js, docs/specs/2026-12-15-3.9.116-species-locations.md, docs/tasks/TASK-2026-12-15-3.9.116-species-locations.md, docs/releases/3.9.116.md; tooling upgrade updates .github/workflows/test.yml, PROMPTKIT.md, docs/STATE.md, AUTOFISH.md, docs/README.md
- **Execution State**: implemented locally as 3.9.116; location/event groups, panel rows and grouped missing list; full suite 1000 tests (999 pass, 1 skipped), typecheck 0, build 1,054,507 bytes / 9fd7c14a… twice; read-only Ego preview check passed on the live 135/232 snapshot at 266 px with the active 3.9.115 run left running and untouched; in-game 3.9.116 tab check pending until reload is safe; committed locally; not pushed or published
- **Next Action**: Owner review of the 3.9.116 local candidate; in-game 3.9.116 tab check remains pending until the active run can be reloaded; local commit made; no push or publish without approval.
- **Mapped `pk:tasks` Status**: 3.9.116 local commit; preview checked; not published
- **Active Task Pointer**: `TASK-2026-12-15-3.9.116-species-locations`
- **Owner / Current Actor**: `Buffy`
- **Current Actor**: `Buffy`
- **Start Time**: `2026-12-15`
- **Current Revision**: 3.9.116 local candidate 2026-12-15; build 1,054,507 / `9fd7c14a…`; 1000 tests (999 pass, 1 skipped); typecheck 0; PromptKit OS v2.12.2; Ego preview check passed on live 135/232 snapshot, in-game tab check pending; not published; 3.9.115 prior published (v3.9.115 → 9ffd999). Full evidence is in the release draft and task record.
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
1. 3.9.100 published 2026-12-07 (tag `v3.9.100` → `9e8b899`; 952,755 / `94104831…`); carries 3.9.96-3.9.99; held gates waived.
2. 3.9.99/98/97 remain local candidates with live/browser gates held; native Copy/Download passed (1,218-byte payloads).
3. 3.9.94 published 2026-12-06 (75489dd; 829,460 / `623653d0…`); stopped-bot A/B clean at both viewports; Firefox deferred.
4. Prior: 3.9.92 panel polish published 2026-12-05 (tag `v3.9.92` → `a22c4ba`; 785,822 / `3d2cf9a6…`).
5. Field watches: anywhere-prompt false positives at untested sizes, and the v3.9.74 fullscreen smoke test.
6. Missions-bot remains signed off; live claim action is still open.
7. 3.9.95 source/dist stays frozen; the 3.9.100 tag and both releases are published and must not move.
8. 3.9.103 is **published 2026-12-07** (`v3.9.103` → `950d99e`; CI `47777445512` green after `b4979bb` fixed the tagless checkout that broke `tests/a4-replay.test.js`): a repair never arms the return walk for a seated character, a page without a readable game is not a blind detector, and `F.faceSeat` decides from the raycast with one water-checked attempt; `docs/releases/3.9.103.md`. It carries 3.9.102, where the repair return spot became a validated setting (Vivid Swamp seat or Off) with per-spot keys and a loud unknown-id refusal (`docs/releases/3.9.102.md`).
9. The held-gate fix pass: R1 + H1 are implemented and shipped in 3.9.110 (`docs/tasks/TASK-2026-12-10-held-gate-r1-h1.md`); C1, A1, A2, A3 and D1 remain DRAFT in `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md` and need live evidence.
10. 3.9.105 is **published 2026-12-07** (tag `v3.9.105` → `de4c43c`; CI `47794456061`; both assets 970,895 / `72a3a5f5…`; `release.js --check` 0; fresh-profile PASS 22.0 s; `releases/latest` v3.9.105); the [publication plan](releases/3.9.105-publication-plan.md) is EXECUTED and the tag must not move.
11. The push gate on `main` runs the validator, manifest vs `package.json`/`dist/` and the mirror size/SHA-256 with the courier and `node_modules` cached; a candidate/approved manifest gets ordinary doctor checks, while a tagged/published one gets full `doctor --release`. 3.9.106 has an [EXECUTED Gate 1 publication plan](releases/3.9.106-publication-plan.md); tag `v3.9.106` → `d2937c1`, and the 2026-12-08 checks are recorded there (W1 blocked, W2 not observed; both waived for this release to 3.9.107; W3 PASS).
12. 3.9.108 is **published 2026-12-09**: 23 live catches at 1285×822, DPR 1, viewScale 3, 125/125 presses, 0 reloads; tag `v3.9.108` → `9e278d9`; CI `48358075762`; source/mirror 997,536 / `a0361bbd…`; fresh-profile PASS 13.9 s; `releases/latest` v3.9.108. W1/W2/W4 were waived, not passed. The 3.9.107 manifest is archived at `docs/releases/archive/3.9.107.json`.
14. **3.9.110 is published 2026-12-10** (tag `v3.9.110` → `6fb4a06`; CI `48483521264`; source/mirror 1,035,361 / `f75ef74d…`; `release.js --check` 0; fresh-profile PASS 11.8 s; plan `docs/releases/3.9.110-publication-plan.md`). 953/953; typecheck 0. Live checks L-01..L-11 are unobserved/re-held; R-05/R-08 are re-held and R-07/R-03/R-04 are waived. Ego Lite Memory Saver exclusion is a manual user step. The tag must not move.
13. 3.9.109 is **published 2026-12-10** (tag `v3.9.109` → `bfd4eff`; CI `48448130942`; source and mirror 1,012,204 / `67dd2c6c…`; `release.js --check` 0; fresh-profile PASS 11.5 s). It carries the external-reload continuation and the dial-recovery hotfix: a no-green whole-surface recovery is a bite wait, not a view-size failure; only a green dial that cannot lock records `lastFailAt`; the finding expires after 30 s; a no-target recalibration spends no strike. The exact friend viewport and a real catch on the fixed build were not live-tested; watch the stop during a normal bite wait.
15. **3.9.113 is published 2026-12-15** (tag `v3.9.113` → `93bcc71`; CI `49444088361`; source/mirror 1,036,830 / `fd612ee0…`; fresh-profile PASS 12.0 s; `releases/latest` v3.9.113): trophy native-size viewer, 1024 px capture cap, two-frame size check; 990/990; typecheck 0.
16. **3.9.114 is published 2026-12-15** (tag `v3.9.114` → `6f7ec0a`; CI `49467025955`; source/mirror 1,036,989 / `b64cafe8…`; fresh-profile PASS 12.0 s; `releases/latest` v3.9.114): profile-scoped trophy expiry pruning and focused cross-profile test; 991/991; focused 225/225; typecheck 0; plan `docs/releases/3.9.114-publication-plan.md`.
17. **3.9.115 is published 2026-12-15** (tag `v3.9.115` → `9ffd999`; CI `49498033693`; source/mirror 1,040,381 / `60614a48…`; fresh-profile PASS 11.5 s; `releases/latest` v3.9.115): 180 ms two-frame trophy capture, held-card retry and single-shot finish hardening; 996/996; focused 274/274; timing 68/68; docs+fishserve 29/29; typecheck 0; plan `docs/releases/3.9.115-publication-plan.md`.

---

## 8. Session Continuity Log
Archive boundary: `state-retention:` in `PROMPTKIT.md` (§0) — run `node scripts/state-archive.js` (`--dry-run` first to preview) instead of moving rows by hand; it archives every finished §8 row except the two newest, never the in-progress session row, and appends whole blocks byte-for-byte. A `--today` later than the local date is refused (exit 3) because it would archive the in-progress row; `--allow-future-today` overrides that only for a simulated run on a copy.
Compact record of pairing sessions (rows 2026-11-29..2026-12-06 archived in `docs/STATE-ARCHIVE.md`; the 2026-12-05/06 onboarding, 3.9.94–3.9.103 rows moved there under § Archived from STATE 2026-12-07):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-15 | Buffy | 3.9.113 release | Trophy native-size viewer, 1024 px capture cap and two-frame size check; build 1,036,830 / `fd612ee0…`; 990/990; typecheck 0; tag `v3.9.113` → `93bcc71`; CI `49444088361`; source/mirror published; fresh-profile PASS 12.0 s. | `panel.js`; `src/timing.js`; `autofish.js`; `tests/timing.test.js`; `dist/autofish.user.js`; `docs/releases/3.9.113*` |
| 2026-12-15 | Buffy | 3.9.114 release | Profile-scoped trophy expiry pruning and focused cross-profile test; build 1,036,989 / `b64cafe8…`; 991/991; focused 225/225; typecheck 0; tag `v3.9.114` → `6f7ec0a`; CI `49467025955`; source/mirror published; fresh-profile PASS 12.0 s. | `panel.js`; `tests/trophy-ui.test.js`; `dist/autofish.user.js`; `docs/releases/3.9.114*`; `docs/reviews/2026-12-15-trophy-card-quality.md` |
| 2026-12-15 | Buffy | 3.9.115 release | Trophy capture holds for two steady 180 ms inner-card frames and hardens the one bounded retry; build 1,040,381 / `60614a48…`; 996/996; focused 274/274; timing 68/68; docs+fishserve 29/29; typecheck 0; tag `v3.9.115` → `9ffd999`; CI `49498033693`; source/mirror published; fresh-profile PASS 11.5 s. | `autofish.js`; `src/timing.js`; `src/loop.js`; `tests/timing.test.js`; `tests/simulator.test.js`; `tests/trophy-render.test.js`; `dist/autofish.user.js`; `docs/releases/3.9.115*`; `docs/reviews/2026-12-15-trophy-card-quality.md` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 and the 2026-12-05/06 3.9.91–3.9.94 rows archived in `docs/STATE-ARCHIVE.md` (the latter under § Archived from STATE 2026-12-07).

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-11 (3.9.111 release prep) | not tracked | host telemetry unavailable | not measured | verification=963/963, focused trophy/viewer 216/216, typecheck 0, build 1,029,205 / `6bc2c678…` twice, docs 4/4 and validator/manifest green, doctor 0, state 5,770 <= 6,000; shiny-star guard restored with red→green real-DOM test; A1 live evidence skipped at the user's instruction because the game was paused with player-block; current build not installed for A1; outcome=release-authorized-a1-skipped |
| 2026-12-07 (release-gate CI) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (a `sed -i` deleted docs/STATE.md and it was restored from HEAD; two compaction scripts aborted before writing); interventions=not tracked; verification=CI `47925103619` green on both attempts (3 jobs), doctor 0 at 5,477 tok, manifest `VALID`, typecheck 0, 878/878; outcome=accepted |
| 2026-12-15 (3.9.113 release) | not tracked | host telemetry unavailable | not measured | verification=990/990, focused 224/224, timing 65/65, typecheck 0, build 1,036,830 / `fd612ee0…` twice, CI `49444088361` green, fresh-profile PASS 12.0 s; outcome=published |
| 2026-12-15 (3.9.114 release) | not tracked | host telemetry unavailable | not measured | verification=991/991, focused 225/225, timing 65/65, typecheck 0, build 1,036,989 / `b64cafe8…` twice, CI `49467025955` green, fresh-profile PASS 12.0 s; outcome=published |
| 2026-12-15 (3.9.115 release) | not tracked | host telemetry unavailable | not measured | verification=996/996, focused 274/274, timing 68/68, docs+fishserve 29/29, typecheck 0, build 1,040,381 / `60614a48…` twice, CI `49498033693` green, fresh-profile PASS 11.5 s; outcome=published |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
