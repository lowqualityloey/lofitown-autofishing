# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project**: lofitown-autofishing (autofish 3.9.103 — repair seat guards; **local candidate 2026-12-07, unpublished**). 3.9.100 remains the last published release (tag `v3.9.100` → `9e8b899`; held live/perf gates waived, not passed; browser/live: `docs/reviews/2026-12-06-3.9.97-3.9.100-live-verification.md`).
- **Milestone**: M2 active; M1/M3 closed.
- **Status**: **PUBLISHED 3.9.103, 2026-12-07** (tag `v3.9.103` → `950d99e`; source release 08:03:41Z, mirror 08:04:09Z; both assets 966,473 bytes / `fc9e2e14…`) — a repair never arms the return walk for a seated character (`already seated — not travelling`), a page with no readable game cannot spend the blind reload gate, and `F.faceSeat` decides from the game's raycast with a single bounded attempt; built on 3.9.102, where the auto-reload return spot is a validated setting (Vivid Swamp seat or Off), spots carry their own walk/face keys and labels, and an unknown id is refused loudly instead of walking to Vivid Swamp; the calibrated route, reload gate, 75 s budget and manual seat hold are unchanged; live pass 2026-12-07 (seat reached in 44.098 s from a repair heartbeat; Off arms no walk) and genuine-reload pass the same day on a temporary document-start Tampermonkey copy (done 37.593 s / 15 actions, `sit_up`, `CAST!` seen; Off armed nothing; copy removed); no tag/push/publish. Last published: 3.9.100 (tag `v3.9.100` → `9e8b899`; both assets 952,755 / `94104831…`; held live/perf gates waived, not passed). Prior: 3.9.95 (tag `v3.9.95`; 843,461 / `b87214c5…`); prior 3.9.94 (829,460).
- **Branch**: `main`; **Updated**: 2026-12-07.
---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/specs/2026-12-07-3.9.102-return-spot-selection.md`; `docs/releases/CHECKLIST.md` remains the release gate; 3.9.100 is the last published release (2026-12-07, held live/perf gates waived, not passed).
- **Active Task Spec**: `docs/tasks/TASK-2026-12-07-3.9.102-return-spot-selection.md` (3.9.102 local candidate 2026-12-07, unpublished; no live run; no tag/push/release). 3.9.99, 3.9.98 and 3.9.97 remain local candidates with their live/browser gates held. Last published: 3.9.100 (2026-12-07; `v3.9.100` → `9e8b899`; held live/perf gates waived, not passed). Prior 3.9.95 (tag `v3.9.95` → `93919be`; 843,461 / `b87214c5…`); prior 3.9.94 `v3.9.94` → `75489dd` (829,460 / `623653d0…`); earlier in `docs/STATE-ARCHIVE.md`.
- **Key Source Files (working tree)**: `autofish.js`, `src/detector-health.js`, `src/diagnostics.js`, `src/vision.js`, `src/receipt.js`, `src/ledger.js`, `panel.js`, `src/loop.js`, `tests/detector-health.test.js`, `tests/detector-health-guards.test.js`, `tests/doctor.test.js`, `tests/panel-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `docs/*`.
- **Prior release file inventories (3.9.88–3.9.93)**: archived byte-for-byte in `docs/STATE-ARCHIVE.md` § Archived 2026-12-06.
- **Verification Commands (Scoped)**: WSL `npm run typecheck`, `node --test`, `node build-userscript.js`; no `release.js --check` for 3.9.100 (no tag/source release).

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-12-07-3.9.102-return-spot-selection`
- **Task Record**: `docs/tasks/TASK-2026-12-07-3.9.102-return-spot-selection.md`
- **Ceremony Level**: `2`
- **Specification**: `docs/specs/2026-12-07-3.9.102-return-spot-selection.md`
- **Execution Scope**: `src/travel.js`, `autofish.js`, `panel.js`, `tests/travel.test.js`, `tests/panel.test.js`, `tests/blind-recovery.test.js`, `tests/watchdog.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/specs/2026-12-07-3.9.102-return-spot-selection.md`, `docs/tasks/TASK-2026-12-07-3.9.102-return-spot-selection.md`, `docs/releases/3.9.102.md`, `docs/LIVE-TESTING.md`, `docs/README.md`, `docs/STATE.md`, `AUTOFISH.md`
- **Execution State**: `3.9.102 LOCAL CANDIDATE 2026-12-07, unpublished: validated return-spot pref (Off supported), per-spot walk/face keys, loud unknown-id refusal, spot-named banners; focused 142/142; no live run; no tag/push/publish.`
- **Next Action**: `Run the full suite, typecheck, docs gates and a double build; report the unverified live path; no tag/push/publish unless the owner asks.`
- **Mapped `pk:tasks` Status**: `3.9.102 LOCAL CANDIDATE 2026-12-07, unpublished; validated return-spot setting with Off; no live run; no tag/push/publish.`
- **Active Task Pointer**: `TASK-2026-12-07-3.9.102-return-spot-selection`
- **Owner / Current Actor**: `Buffy`
- **Start Time**: `2026-12-06`
- **Current Revision**: 3.9.103 local candidate 2026-12-07 (repair seat guards; unpublished); last published 3.9.100 (tag `v3.9.100` → `9e8b899`; held live/perf gates waived, not passed); prior 3.9.95 (tag `v3.9.95` → `93919be`; 843,461 / `b87214c5…`); prior 3.9.94 (tag `v3.9.94` → `75489dd`; 829,460 / `623653d0…`).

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
- **Blockers**: none for published 3.9.95, 3.9.94 or 3.9.92; Firefox is a **deferred gate**, not a pass. The original fresh 1459 drawer miss (99.6 / 21.0 / 118.4) was not reproduced by the stopped-bot A/B (1459 drawer 142.9 / 7.1, 1179 drawer 143.4 / 7.1). Accepted residuals: panel tick p95 6.4 >4 ms (3.9.93 live; 10.57 earlier; the 3.9.97 candidate is now measured at 22 / 6.5 / 9.3 ms p95 and fails ≤4.0), game-caused worst tails, and the 1179 collapsed/Diagnostics/drawer worsts. 3.9.97 read-cost and findBubble windows were measured on 2026-12-07: A1 is a structural HOLD (`readScale:1`), A3 is 10.8% lower (short of 40%), and no CPU profile exists. Live Firefox remains owner-gated and unverified; its historical matrix fails 80%-of-paused overhead (running 96.9 / 143.2, 1459 83.1), 1459 worst 139.3 >120, and the soak 12/30 p95 >33 / 10/30 worst >120 with 452 ms and 6/30 detector-blind. Chromium's actual focus mask and 40-card drawer are reached; exact 3x20 s dial/catch is unreachable at 1.1 s / 0.84 s, not omitted. The published dist is 843,461 bytes / `b87214c5…` and is served by both 3.9.95 releases; 3.9.94 and 3.9.93 remain historical releases. 3.9.98's native clipboard/download passed; its live receipt persistence remains a HOLD. 3.9.99's real Species row/live ledger and 3.9.100's Detector line/live trace/dial palette calibration were exercised at least partially in the 2026-12-07 live pass; their named species/health findings remain holds. No code blocker.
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

---

## 8. Session Continuity Log
Compact record of pairing sessions (rows 2026-11-29..2026-12-05 archived in `docs/STATE-ARCHIVE.md`):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-05 | Buffy | PromptKit onboarding | Kit 2.10.1 installed; PROMPTKIT.md (local-only, gitignored) populated; §1 archived; doctor 0; docs 4/4; no source edit | `PROMPTKIT.md`; `docs/STATE.md` |
| 2026-12-05 | Buffy | 3.9.94 local build + recalibration | Auto-reload return route (`returnSpot`, `src/travel.js`, `travelHold`, 75 s). Walk 0.090 px/ms, seat x 472 at 4037 ms, bus 5952 ms; constants 0.090/279/7000, target 472. 121/121, 715/715, typecheck 0, build 829,460 / `623653d0…`; live 31.597 s, seat 470.367, water, first dial 30/30; installed 20/20; doc-start test 5/5 caught; no tag/push/publish. | `docs/specs/2026-12-05-3.9.94-return-to-spot.md`; `docs/tasks/TASK-2026-12-05-3.9.94-return-to-spot.md`; `docs/releases/3.9.94.md` |
| 2026-12-06 | Buffy | 3.9.94 genuine auto-reload + pre-tag docs | Genuine cast-stall pass: four stalls / three 60 s retries, panel heartbeat, page reload, return 15 actions / 53.8 s, seat 470.907, water, 6 catches / 7 attempts / 1 lost, guard 0/0; 12 s banner source-confirmed but not captured. Pre-tag docs: release note, task record, README, STATE and the publication plan; message-only release amend `ecb796a` carries the trailer; final SHA after the docs amend. `node --test` 715/715, typecheck 0, docs 4/4. | `docs/releases/3.9.94-publication-plan.md`; `docs/LIVE-TESTING.md`; `docs/releases/3.9.94.md` |
| 2026-12-06 | Buffy | 3.9.94 published | Tag `v3.9.94` → `75489dd`; CI `47599230419` success at the exact SHA; source `2026-12-06T02:42:24Z`, mirror `02:42:58Z`; both 829,460 bytes / `623653d0…`; source authenticated hash match; `release.js --check` 0; fresh-profile PASS 14.2 s (3.9.94, mounted, guard 0, 266×548); `releases/latest` v3.9.94. | `docs/releases/3.9.94-publication-plan.md`; `docs/releases/3.9.94.md`; `docs/STATE.md` |
| 2026-12-06 | Buffy | 3.9.95 published | Tag `v3.9.95` → `93919be`; CI `47637081965` success; source `2026-12-06T10:11:44Z`, mirror `10:12:18Z`; both 843,461 bytes / `b87214c5…`; `release.js --check` 0; fresh-profile PASS 13.1 s (3.9.95, mounted, guard 0); `releases/latest` v3.9.95. | `docs/releases/3.9.95-publication-plan.md`; `docs/releases/3.9.95.md`; `docs/STATE.md` |
| 2026-12-06 | Buffy | 3.9.97 local candidate | CSS detector reads with one scale conversion (device capture/trophy crops retained), dirty/rAF panel paint with idle-zero render, band-first/rotated `findBubble`, 3.9.96 carried. 741/741, typecheck 0, build 864,572 / `83b64ddd…` twice; docs 4/4, doctor 0; browser/live exercised 2026-12-07 (A1 HOLD, A2 fail, A3 short); gate held; no tag/push/release. | `docs/specs/2026-12-05-readback-optimisation.md`; `docs/tasks/TASK-2026-12-05-readback-optimisation.md`; `docs/releases/3.9.97.md` |
| 2026-12-06 | Buffy | 3.9.98 local candidate | Run receipt: pure `src/receipt.js` summarizer, transition-only pause/resume/stop/reload evidence, five bounded per-profile aggregates with `startedAt` merge, collapsed Last run row with local Copy/Download. Carries 3.9.96/3.9.97. 762/762, typecheck 0, build 903,735 / `76f766de…` twice, docs 4/4, doctor 0; browser/live exercised 2026-12-07 (partial); gate held; no tag/push/release. | `docs/specs/2026-12-06-3.9.98-run-receipt.md`; `docs/tasks/TASK-2026-12-06-3.9.98-run-receipt.md`; `docs/releases/3.9.98.md` |
| 2026-12-06 | Buffy | 3.9.99 local candidate | Species completion: pure 232-row projection with canonical variants/aliases, cached on `F.log()`, collapsed Species row after Trophy cards with eight tier bars, variant/unknown counts, bounded missing list and receipt-scoped new species; no new key. Carries 3.9.96–3.9.98. 778/778, typecheck 0, build 918,033 / `af17463d…` twice, docs 4/4, doctor 0; browser/live exercised 2026-12-07 (partial); gate held; no tag/push/release. | `docs/specs/2026-12-06-3.9.99-species-completion.md`; `docs/tasks/TASK-2026-12-06-3.9.99-species-completion.md`; `docs/releases/3.9.99.md` |
| 2026-12-06 | Buffy | 3.9.100 published | Detector health/calibration: pure health/palette, fixed counters, read-only APIs, doctor warm-up, compact Diagnostics line + JSON; baseline reset on Start/Stop; no detector threshold/scan/gate/capture change or new key. Carries 3.9.96–3.9.99. 834/834, typecheck 0, 952,755 / `94104831…` twice, docs 4/4. 2026-12-07 browser/live: three tick windows (A2 fail), AC-06 pass, native Copy/Download exact payload, live 3.9.95 restore; published 2026-12-07; tag v3.9.100 → 9e8b899; CI 47736683384; held gates waived, not passed. | `docs/specs/2026-12-06-3.9.100-detector-health.md`; `docs/tasks/TASK-2026-12-06-3.9.100-detector-health.md`; `docs/releases/3.9.100.md` |
| 2026-12-07 | Buffy | 3.9.103 repair seat guards | Owner reported the character walking up and sitting away from Vivid Swamp; live records showed a `detector-blind` repair reload followed by the return walk (no `face shore` line, so `F.faceSeat` was not the cause). `checkInterrupted()` now refuses to arm the walk for a seated character (`already seated — not travelling`); `blindRepairEligible()` needs a readable game (`F.hasGame()`), so a login screen or an unfinished load cannot spend the reload gate; `F.faceSeat` decides from `seatWater()` (the player's raycast) and gets one attempt; the route-active guard returns before any spot is read, so the spot lookup and the duplicate attempt guard behind it were dead and were cut, leaving the shoreline's own `ArrowUp`. 127/127 focused, full suite + typecheck in the release note; build 966,692 / `1debb7a4…` twice, `@version 3.9.103`; live 2026-12-07 on the game tab: seated `sit_up` + staged `autoReload` heartbeat + re-mount → run continued, `lastTravel()` null, heartbeat consumed. No tag/push/publish. | `docs/releases/3.9.103.md`; `docs/LIVE-TESTING.md` |
| 2026-12-07 | Buffy | 3.9.102 return-spot setting | Repair return spot is a validated pref (Vivid Swamp seat or Off, native select under Auto-recover); spots carry `walkKey`/`walkSign`/`faceKey`/`label`/`menuLabel`; `trySpot` and `F.returnToSpot` refuse unknown ids with a named banner instead of falling back; `F.faceSeat` uses the armed spot's face key with `ArrowUp` fallback (superseded in 3.9.103: the route-active guard means no spot is read there); banners name the armed spot. Full 853/853; typecheck 0 (WSL); final build 963,465 / `5cfc5fef…` twice (a stalled frame loop bails on the second sub-`stallFps` reading and says `the game is barely rendering (N fps)` instead of `did not reach the van`, an arrival beats the bail so an almost-finished walk still sits, and the reading falls back to a page-level rAF sampler armed with the route when the core has no gaps or the game object is unreadable — verified live 2026-12-07 at ~5 fps with the core stopped: perf fps null, frames 0, no game loop, walk failed `the game is barely rendering (5 fps)` with 0 ms of hold budget); live pass 2026-12-07 on 957,984 / `13f76f36…` (re-mount route done 44.098 s / 15 actions, `sit_up`; Off wrote "" and armed no walk) plus a genuine-reload pass on a temporary document-start copy (mounted at `readyState:'interactive'`, route done 37.593 s / 15 actions, `sit_up`, `CAST!` seen; Off armed no walk and the run continued; two occluded-window attempts failed honestly at 1 frame/s; copy removed, reload reads 3.9.100); no tag/push/publish. | `docs/specs/2026-12-07-3.9.102-return-spot-selection.md`; `docs/tasks/TASK-2026-12-07-3.9.102-return-spot-selection.md`; `docs/releases/3.9.102.md` |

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
| 2026-12-05 (onboarding) | not tracked | host telemetry unavailable | not measured | verification=doctor 0; outcome=not tracked |
| 2026-12-05 (3.9.94 return-to-spot) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0; interventions=1 (plan approved in thread); verification=`node --test` 715/715, typecheck 0, build 829,460 / `623653d0…`; live 31.597 s, seat 470.367, water, dial 30/30; installed 20/20; doc-start test 5/5 caught; outcome=local-build-live-verified |
| 2026-12-06 (3.9.94 pre-tag docs) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner requested the pre-tag docs pass); verification=715/715, typecheck 0, docs 4/4, `git diff --check` clean; genuine reload 4 stalls/3 retries/page reload/return 53.8 s/6 catches, guard 0/0; outcome=release-candidate-docs-prepared-awaiting-approval |
| 2026-12-06 (3.9.94 publication) | not tracked | host telemetry unavailable | not measured | duration=not tracked; repairs=0; interventions=1 (Gate 1 approval); verification=CI `47599230419` success; both assets 829,460 bytes / `623653d0…`; `release.js --check` 0; fresh-profile PASS 14.2 s; `releases/latest` v3.9.94; outcome=published |
| 2026-12-06 (3.9.95 publication) | not tracked | host telemetry unavailable | not measured | interventions=1 (Gate 1 approval); verification=CI `47637081965` success; both assets 843,461 bytes / `b87214c5…`; `release.js --check` 0; fresh-profile PASS 13.1 s; `releases/latest` v3.9.95; outcome=published |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
