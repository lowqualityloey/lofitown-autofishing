# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing (autofish 3.9.105, published 2026-12-07 — water-driven re-seat; tag `v3.9.105` → `de4c43c`; both assets 970,895 bytes / `72a3a5f5…`; 877/877 tests). Earlier releases and their evidence are in `docs/STATE-ARCHIVE.md`.
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **PUBLISHED 3.9.105, 2026-12-07** (CI `47794456061` success at `de4c43c`; source 09:53:39Z, mirror 09:54:12Z; `release.js --check` 0; fresh-profile PASS 22.0 s; `releases/latest` v3.9.105). The dry-seat re-seat reads the game's water and CAST prompt, takes the live route's `faceKey` or the next untried direction, reads every attempt back, and ends two dry reads in the named `seat` pause; a finished route no longer steers a later seat fix. No tag, push, or publish action is open.
- **Branch**: `main`; **Updated**: 2026-12-07.
- **Engine Version**: v2.11.0 @ unknown
- **Release status**: projected below and machine-checked by `bash .promptkit/scripts/check-doctor.sh --release --manifest docs/releases/3.9.105.json`; the manifest is the source of truth.
<!-- RELEASE-STATUS:START -->
version: 3.9.105
tag: v3.9.105
commit: de4c43cd335fa0878b859a4bd9f859f333d5f457
status: published
asset_size_bytes: 970895
asset_sha256: 72a3a5f5a463e01b168c5f02af6c0925fbbbd75310e789062dca7a12cbd56765
<!-- RELEASE-STATUS:END -->
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/releases/3.9.105-publication-plan.md` (EXECUTED 2026-12-07); `docs/releases/CHECKLIST.md` remains the release gate; 3.9.105 is the published release (970,895 / `72a3a5f5…`).
- **Active Task Spec**: `docs/tasks/TASK-2026-12-07-3.9.105-water-driven-reseat.md` (3.9.105 published 2026-12-07; live pass recorded). 3.9.102/3.9.103 are historical records; 3.9.99, 3.9.98 and 3.9.97 remain local candidates with their live/browser gates held. Last published: 3.9.103 (2026-12-07; `v3.9.103` → `950d99e`; 966,473 / `fc9e2e14…`). Prior 3.9.100 (`v3.9.100` → `9e8b899`; 952,755 / `94104831…`); prior 3.9.95 (`v3.9.95` → `93919be`; 843,461 / `b87214c5…`); earlier in `docs/STATE-ARCHIVE.md`.
- **Key Source Files (working tree)**: `autofish.js`, `src/detector-health.js`, `src/diagnostics.js`, `src/vision.js`, `src/receipt.js`, `src/ledger.js`, `panel.js`, `src/loop.js`, `tests/detector-health.test.js`, `tests/detector-health-guards.test.js`, `tests/doctor.test.js`, `tests/panel-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `docs/*`.
- **Prior release file inventories (3.9.88–3.9.93)**: archived byte-for-byte in `docs/STATE-ARCHIVE.md` § Archived 2026-12-06.
- **Verification Commands (Scoped)**: WSL `npm run typecheck`, `node --test`, `node build-userscript.js`, `bash .promptkit/scripts/check-doctor.sh`; `node scripts/release.js --check` only after a 3.9.105 source release exists (it fails before that by design).

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-07-3.9.105-water-driven-reseat`
- **Task Record**: `docs/tasks/TASK-2026-12-07-3.9.105-water-driven-reseat.md`
- **Ceremony Level**: `3`
- **Specification**: `docs/releases/3.9.105-publication-plan.md`
- **Execution Scope**: `autofish.js`, `src/loop.js`, `tests/face-seat.test.js`, `tests/face-seat-harness.js`, `tests/travel-finish.test.js`, `tests/watchdog.test.js`, `dist/autofish.user.js`, `package.json`, `README.md`, `AUTOFISH.md`, `docs/LIVE-TESTING.md`, `docs/STATE.md`, `docs/STATE-ARCHIVE.md`, `docs/README.md`, `docs/releases/3.9.103.md`, `docs/releases/3.9.105.md`, `docs/releases/3.9.105-publication-plan.md`, `docs/tasks/TASK-2026-12-07-3.9.105-water-driven-reseat.md`, `docs/images/autofish-3.9.103-hero.jpg`, `docs/images/autofish-3.9.103-panel.jpg`
- **Execution State**: `3.9.105 PUBLISHED 2026-12-07: tag v3.9.105 → de4c43c; CI 47794456061; both assets 970,895 / 72a3a5f5…; release.js --check 0; fresh-profile PASS 22.0 s; 877/877, typecheck 0; live pass recorded (Up, dry, Left 5 s later, dry, needs a seat, two holds).`
- **Next Action**: `No open release action: the tag and both releases are published and must not move; the next slice needs a new spec and owner approval.`
- **Mapped `pk:tasks` Status**: `3.9.105 PUBLISHED 2026-12-07; tag de4c43c; fresh-profile PASS 22.0 s; no further action on this task.`
- **Active Task Pointer**: `TASK-2026-12-07-3.9.105-water-driven-reseat`
- **Owner / Current Actor**: `Buffy`
- **Start Time**: `2026-12-07`
- **Current Revision**: 3.9.105 local candidate 2026-12-07 (water-driven re-seat; unpublished); last published 3.9.103 (tag `v3.9.103` → `950d99e`; 966,473 / `fc9e2e14…`); prior 3.9.100 (`v3.9.100` → `9e8b899`; 952,755 / `94104831…`); prior 3.9.95 (`v3.9.95` → `93919be`; 843,461 / `b87214c5…`).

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
- **Blockers**: none for published 3.9.103, 3.9.100 or 3.9.95; Firefox is a **deferred gate**, not a pass. The original fresh 1459 drawer miss (99.6 / 21.0 / 118.4) was not reproduced by the stopped-bot A/B (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1). Accepted residuals: panel tick p95 6.4 >4 ms (3.9.93 live; 10.57 earlier; the 3.9.97 candidate is now measured at 22 / 6.5 / 9.3 ms p95 and fails ≤4.0), game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts. 3.9.97 read-cost and findBubble windows were measured on 2026-12-07: A1 is a structural HOLD (`readScale:1`), A3 is 10.8% lower (short of 40%), and no CPU profile exists. Live Firefox remains owner-gated and unverified; its historical matrix fails 80%-of-paused overhead (running 96.9 / 143.2, 1459 83.1), 1459 worst 139.3 >120, and the soak 12/30 p95 >33 / 10/30 worst >120 with 452 ms and 6/30 detector-blind. Chromium's actual focus mask and 40-card drawer are reached; exact 3x20 s dial/catch is unreachable at 1.1 s / 0.84 s, not omitted. The published dist is 970,895 bytes / `72a3a5f5…` and is served by both 3.9.105 releases (source `2026-12-07T09:53:39Z`, mirror `09:54:12Z`); 3.9.103 (966,473 / `fc9e2e14…`), 3.9.100 (952,755 / `94104831…`), 3.9.95, 3.9.94 and 3.9.93 remain historical releases. 3.9.98's native clipboard/download passed; its live receipt persistence remains a HOLD. 3.9.99's real Species row/live ledger and 3.9.100's Detector line/live trace/dial palette calibration were exercised at least partially in the 2026-12-07 live pass; their named species/health findings remain holds. No code blocker.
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
1. 3.9.100 is **published 2026-12-07**: pure detector health/palette, counters, read-only APIs, doctor warm-up and one Diagnostics line; carries 3.9.96–3.9.99; tag `v3.9.100` → `9e8b899`; CI `47736683384`; both assets 952,755 / `94104831…`; fresh-profile PASS 12.9 s; held live/perf gates waived, not passed. `v3.9.95` is the prior published release (tag `v3.9.95` → `93919be`; 843,461 / `b87214c5…`).
2. 3.9.99, 3.9.98 and 3.9.97 remain **local candidates with their live/browser gates held** (Species row/live ledger; receipt persistence/same-run reload; CSS readback, dirty/rAF paint, band-first `findBubble`). Native Copy and Download passed with exact 1,218-byte payloads; outcomes: see the live note.
3. Prior: 3.9.94 published 2026-12-06 (tag `v3.9.94` → `75489dd`; 829,460 / `623653d0…`). The stopped-bot A/B remains clean at both viewports (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1; expanded 143.2 / 7.1 at both); the original 1459 drawer miss is game/temporal variance, not panel-owned. Firefox is **deferred** and not measured.
4. Prior: 3.9.92 panel polish published 2026-12-05 (tag `v3.9.92` → `a22c4ba`; 785,822 / `3d2cf9a6…`).
5. Field watches: anywhere-prompt false positives at untested sizes, and the v3.9.74 fullscreen smoke test.
6. Missions-bot remains signed off; live claim action is still open.
7. 3.9.95 source/dist stays frozen; the 3.9.100 tag and both releases are published and must not move.
8. 3.9.103 is **published 2026-12-07** (`v3.9.103` → `950d99e`; CI `47777445512` green after `b4979bb` fixed the tagless checkout that broke `tests/a4-replay.test.js`): a repair never arms the return walk for a seated character, a page without a readable game is not a blind detector, and `F.faceSeat` decides from the raycast with one water-checked attempt; `docs/releases/3.9.103.md`. It carries 3.9.102, where the repair return spot became a validated setting (Vivid Swamp seat or Off) with per-spot keys and a loud unknown-id refusal (`docs/releases/3.9.102.md`).
9. The held-gate fix pass is still DRAFT only: `docs/specs/2026-12-07-3.9.101-held-gate-fix-pass.md` plans the R1/H1/C1/A1/A2/A3/D1 pass; no version bump, rebuild, tag or release.
10. 3.9.105 is **published 2026-12-07** (tag `v3.9.105` → `de4c43c`; CI `47794456061`; both assets 970,895 / `72a3a5f5…`; `release.js --check` 0; fresh-profile PASS 22.0 s; `releases/latest` v3.9.105); the [publication plan](releases/3.9.105-publication-plan.md) is EXECUTED and the tag must not move.

---

## 8. Session Continuity Log
Compact record of pairing sessions (rows 2026-11-29..2026-12-05 archived in `docs/STATE-ARCHIVE.md`; the 2026-12-05/06 onboarding, 3.9.94–3.9.98 rows moved there under § Archived from STATE 2026-12-07):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-06 | Buffy | 3.9.99 local candidate | Species completion: pure 232-row projection with canonical variants/aliases, cached on `F.log()`, collapsed Species row after Trophy cards with eight tier bars, variant/unknown counts, bounded missing list and receipt-scoped new species; no new key. Carries 3.9.96–3.9.98. 778/778, typecheck 0, build 918,033 / `af17463d…` twice, docs 4/4, doctor 0; browser/live exercised 2026-12-07 (partial); gate held; no tag/push/release. | `docs/specs/2026-12-06-3.9.99-species-completion.md`; `docs/tasks/TASK-2026-12-06-3.9.99-species-completion.md`; `docs/releases/3.9.99.md` |
| 2026-12-06 | Buffy | 3.9.100 published | Detector health/calibration: pure health/palette, fixed counters, read-only APIs, doctor warm-up, compact Diagnostics line + JSON; baseline reset on Start/Stop; no detector threshold/scan/gate/capture change or new key. Carries 3.9.96–3.9.99. 834/834, typecheck 0, 952,755 / `94104831…` twice, docs 4/4. 2026-12-07 browser/live: three tick windows (A2 fail), AC-06 pass, native Copy/Download exact payload, live 3.9.95 restore; published 2026-12-07; tag v3.9.100 → 9e8b899; CI 47736683384; held gates waived, not passed. | `docs/specs/2026-12-06-3.9.100-detector-health.md`; `docs/tasks/TASK-2026-12-06-3.9.100-detector-health.md`; `docs/releases/3.9.100.md` |
| 2026-12-07 | Buffy | 3.9.103 repair seat guards | Owner reported the character walking up and sitting away from Vivid Swamp; live records showed a `detector-blind` repair reload followed by the return walk (no `face shore` line, so `F.faceSeat` was not the cause). `checkInterrupted()` now refuses to arm the walk for a seated character (`already seated — not travelling`); `blindRepairEligible()` needs a readable game (`F.hasGame()`), so a login screen or an unfinished load cannot spend the reload gate; `F.faceSeat` decides from `seatWater()` (the player's raycast) and gets one attempt; the route-active guard returns before any spot is read, so the spot lookup and the duplicate attempt guard behind it were dead and were cut, leaving the shoreline's own `ArrowUp`. 127/127 focused, full suite + typecheck in the release note; build 966,692 / `1debb7a4…` twice, `@version 3.9.103`; live 2026-12-07 on the game tab: seated `sit_up` + staged `autoReload` heartbeat + re-mount → run continued, `lastTravel()` null, heartbeat consumed. No tag/push/publish. | `docs/releases/3.9.103.md`; `docs/LIVE-TESTING.md` |
| 2026-12-07 | Buffy | 3.9.102 return-spot setting | Repair return spot is a validated pref (Vivid Swamp seat or Off, native select under Auto-recover); spots carry `walkKey`/`walkSign`/`faceKey`/`label`/`menuLabel`; `trySpot` and `F.returnToSpot` refuse unknown ids with a named banner instead of falling back; `F.faceSeat` uses the armed spot's face key with `ArrowUp` fallback (superseded in 3.9.103: the route-active guard means no spot is read there); banners name the armed spot. Full 853/853; typecheck 0 (WSL); final build 963,465 / `5cfc5fef…` twice (a stalled frame loop bails on the second sub-`stallFps` reading and says `the game is barely rendering (N fps)` instead of `did not reach the van`, an arrival beats the bail so an almost-finished walk still sits, and the reading falls back to a page-level rAF sampler armed with the route when the core has no gaps or the game object is unreadable — verified live 2026-12-07 at ~5 fps with the core stopped: perf fps null, frames 0, no game loop, walk failed `the game is barely rendering (5 fps)` with 0 ms of hold budget); live pass 2026-12-07 on 957,984 / `13f76f36…` (re-mount route done 44.098 s / 15 actions, `sit_up`; Off wrote "" and armed no walk) plus a genuine-reload pass on a temporary document-start copy (mounted at `readyState:'interactive'`, route done 37.593 s / 15 actions, `sit_up`, `CAST!` seen; Off armed no walk and the run continued; two occluded-window attempts failed honestly at 1 frame/s; copy removed, reload reads 3.9.100); no tag/push/publish. | `docs/specs/2026-12-07-3.9.102-return-spot-selection.md`; `docs/tasks/TASK-2026-12-07-3.9.102-return-spot-selection.md`; `docs/releases/3.9.102.md` |
| 2026-12-07 | Buffy | 3.9.105 published | Dry-seat re-seat: water/prompt checked before moving, live-route `faceKey` only while active else the next untried direction, 1.7 s read-back, two dry reads → named seat pause, `travelFinish` clears `F.travel`; 3.9.104's `sit_up` guard removed; live pass (Up dry, Left 5 s later dry, `needs a seat`, two holds); 877/877; tag `de4c43c`, CI `47794456061`, both releases 970,895 / `72a3a5f5…`, fresh-profile PASS 22.0 s. |
| 2026-12-07 | Buffy | PromptKit OS 2.11.0 upgrade | Courier `--update` 2.10.1 → 2.11.0 under WSL (tarball SHA-verified; kept balanced/local/`opencode,cline`; `ASSERT\|courier\|tree\|OK`); host stamps refreshed (stamp-only diffs), `PROMPTKIT.md` engine bumped; init rerun byte-identical; doctor 0 (`--release` n/a: no manifest). | `AGENTS.md`; `.clinerules/promptkit.md`; `.opencode/rules.md`; `PROMPTKIT.md`; `docs/STATE.md` |
| 2026-12-07 | Buffy | Release-gate automation | 3.9.105 manifest plus a `RELEASE-STATUS` projection in §1, so `doctor --release` reports MATCH on manifest, package version, tag, GitHub release and asset hash. CI now runs the vendored validator (parity pinned by `tests/vendor-drift.test.js`), `scripts/check-release-manifest.js` (version, size and SHA against `package.json` and `dist/`), actions v5, and a push-only `release` job that installs the pinned 2.11.0 courier and runs `doctor --release` with `GITHUB_TOKEN` after re-branching the detached checkout. 878/878, typecheck 0; runs `47918368212`, `47919119468`, `47920037404` green. | `docs/releases/3.9.105.json`; `docs/releases/CHECKLIST.md`; `.github/workflows/test.yml` |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->
Rows 2026-11-29..2026-12-02 and the 2026-12-05/06 3.9.91–3.9.94 rows archived in `docs/STATE-ARCHIVE.md` (the latter under § Archived from STATE 2026-12-07).

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-06 (3.9.94 pre-tag docs) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner requested the pre-tag docs pass); verification=715/715, typecheck 0, docs 4/4, `git diff --check` clean; genuine reload 4 stalls/3 retries/page reload/return 53.8 s/6 catches, guard 0/0; outcome=release-candidate-docs-prepared-awaiting-approval |
| 2026-12-06 (3.9.94 publication) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0; interventions=1 (Gate 1 approval); verification=CI `47599230419` success; both assets 829,460 bytes / `623653d0…`; `release.js --check` 0; fresh-profile PASS 14.2 s; `releases/latest` v3.9.94; outcome=published |
| 2026-12-06 (3.9.95 publication) | not tracked | host telemetry unavailable | not measured | interventions=1 (Gate 1 approval); verification=CI `47637081965` success; both assets 843,461 bytes / `b87214c5…`; `release.js --check` 0; fresh-profile PASS 13.1 s; `releases/latest` v3.9.95; outcome=published |
| 2026-12-07 (3.9.105 publication) | not tracked | host telemetry unavailable | not measured | interventions=1 (Gate 1 approval); verification=CI `47794456061` success; both assets 970,895 bytes / `72a3a5f5…`; `release.js --check` 0; fresh-profile PASS 22.0 s; `releases/latest` v3.9.105; outcome=published |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
