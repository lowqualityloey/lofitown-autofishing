# Project State & Living Execution Tracker

<!-- Bounded projection: respect `state-guard:` thresholds in `PROMPTKIT.md`; `pk:checkpoint` archives completed history to `docs/STATE-ARCHIVE.md`. -->
## 1. Executive Summary & Current Position
- **Project Name**: lofitown-autofishing (autofish 3.9.83 - standard-height trophy cards, gift claims, live-feedback closeout)
- **Current Milestone**: M2 active; M1/M3 closed.
- **Overall Status**: ACTIVE - v3.9.82 published 2026-11-29 (tag `29e727e`). 3.9.83 **cut locally** after the owner replied **“Cut 3.9.83”**: package/header/core `3.9.83`, release build 669,778 bytes / SHA-256 `e6df637c…`; 596/596 tests, typecheck 0, docs 4/4, doctor 0. Behavior candidate `ac971ba9…` live-verified at 400×700 (standard-height cards with visible overflow, nav clicks); ear accepted; three RNG boundaries accepted. **No push, merge, tag, release or publish**; CI and fresh-profile pending.
- **Current Working Branch**: `main` in the WSL primary; this worktree is on `fix/live-feedback-3.9.83` (base `77e7c77`; local release commit; not pushed).
- **Git Client**: use each checkout's native Git: WSL Git in the primary (`wsl.exe -d Ubuntu --exec git -C /home/heyloey/personal/lofitown-autofishing <cmd>`); native Windows Git in a Windows worktree (the Windows Git client's `core.autocrlf=true`; WSL Git cannot resolve the UNC gitdir).
- **Last Updated**: 2026-11-30
- **Engine Version**: v2.8.0 @ unknown
- **Runtime**: Node v26.13.1 (WSL)

---

## 2. Milestone & Task Progress
- [/] **Milestone 1** — in-game AutoFish panel (session reducer, server records, layout, HUD, guards G1-G7, wake lock + reload resume, install page). Live-verified.
- [/] **Milestone 2** — trustworthy accuracy & seat-aware sessions (fish-attempt oracle, catch ledger, WebGL readback, post-render hook, `__fish.doctor()`, `__fish.exportRun()`, guard/blind diagnostics). Detailed 3.9.6–3.9.31 notes & closed tasks `T1`–`T10`, `Milestone R`, `Milestone 3` archived in `docs/STATE-ARCHIVE.md`.

---

## 3. Active Working Set
- **Target Workspace / Package (if Monorepo)**: standalone repo, no bundler, plain CommonJS + browser globals
- **Active RFC / Spec**: `docs/releases/CHECKLIST.md` is the release gate; prior 3.9.78/3.9.79 specs shipped.
- **Active Task Spec**: `docs/tasks/TASK-2026-11-30-live-feedback.md` (3.9.83 cut locally; remote publication pending)
- **Key Source Files (released)**: `session.js`, `panel.js`, `types.d.ts`, `tests/panel.test.js`, `tests/session.test.js`, `tests/trophy-ui.test.js`, `tests/trophy-render.test.js`, `build-userscript.js`, `dist/autofish.user.js`, `README.md`, `AUTOFISH.md`, `install.html`, `docs/releases/3.9.79.md`, `docs/releases/CHECKLIST.md`, `docs/reviews/2026-11-29-3.9.79-impeccable-audit.md`, `docs/tasks/TASK-2026-11-29-release-3.9.79.md`, `docs/*`.
- **Release Files (committed, not pushed)**: the 10 source/test files, package files, `dist/autofish.user.js`, 3.9.83 notes/checklist, README, AUTOFISH, task record, this file and `docs/README.md`.
- **Verification Commands (Scoped)**:
  - Typecheck: `npm run typecheck` (`tsc --noEmit` via `typescript@7.0.2`, `checkJs: true`, `strictNullChecks: true`; `devDependencies` only)
  - Unit Tests: `node --test` (never `node --test tests/` — fails on Node v24.22.1)
  - Build: `node build-userscript.js`; a test fails when the committed `dist/` is stale
  - Release mirror: `node scripts/release.js --check` after every tag — verifies both release assets
    against the tagged build and fetches the public URL anonymously
  - Server smoke: `FISHSERVE_PORT=8741 node fishserve.js` then `curl -s localhost:8741/recent?n=1`
  - Overnight report: `node scripts/overnight-report.js` (12 h ending at the newest snapshot; `## Coverage`; exit 1 when truncated)
  - Capture live check: start fishserve, enable Overnight capture, confirm the first POST, then read the live review (`docs/reviews/2026-11-18-capture-address-live.md`)

---
## 3A. Execution-Control Projection (Optional)
> `docs/tasks/<task-id>.md` is authoritative; escape `|` as `\|` in tables.
- **Task ID**: `TASK-2026-11-30-live-feedback`
- **Task Record**: `docs/tasks/TASK-2026-11-30-live-feedback.md`
- **Ceremony Level**: `3`
- **Specification**: The owner-approved live-feedback plan in the 2026-11-30 session (gift open/claim, Secret capture, card-first list thumbnails with a standard-height card viewer whose full capture overflows, static Flow control, event-bell chimes and tier chips, labeled trophy row)
- **Execution Scope**: `src/timing.js`, `src/gift.js`, `autofish.js`, `panel.js`, `types.d.ts`, `tests/timing.test.js`, `tests/gift.test.js`, `tests/trophy-render.test.js`, `tests/trophy-ui.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/releases/3.9.83.md`, `docs/releases/CHECKLIST.md`, `README.md`, `AUTOFISH.md`, this record, `docs/STATE.md` and `docs/README.md`
- **Execution State**: `release candidate cut locally as 3.9.83 after the owner lifted the merge hold; package/header/core at 3.9.83; 596/596 tests, typecheck 0, docs 4/4, doctor 0; release build 669,778 bytes / e6df637c…; no push, merge, tag, release or publish`
- **Mapped `pk:tasks` Status**: `Review`
- **Active Task Pointer**: `TASK-2026-11-30-live-feedback`
- **Owner / Current Actor**: Buffy (Freebuff session); owner release approver
- **Start Time**: `2026-11-30`
- **Current Revision**: `fix/live-feedback-3.9.83` from `77e7c77`; package/header/core `3.9.83`; release build 669,778 bytes / SHA-256 `e6df637c…`; behavior candidate `ac971ba9…`
- **Next Action**: Human release owner merges, tags and publishes 3.9.83, then runs the blocking fresh-profile install. No remote action has been performed by the agent.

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
- **Blockers**:
  - none open. Gap 2 was closed live on 2026-11-29: a fixed-build Flow run restored
    `carriedMs:109623` / `catchCount:2` (base 2) and the original `startedAt`, then a post-Continue
    catch took the panel to 3; the visible meter read `Timer4 min flow` / `catches3`, and the next
    heartbeat held `fishingMs:219214` / `catchCount:3`. The old-build failure (`startedAt
    1795930612888`, `catchCount:0` after Continue) and the earlier portable-seat blocker
    (`startedAt 1795933819028`) remain historical evidence, not open gaps.
- **Architectural Questions**:
  - none open — placement, history storage, pause semantics and the clock-window meaning were settled
    in the approved spec.
- **Open questions**:
  - The 30-minute seat cap, the clock-window stop and the daily-cap stop have never fired in the
    field; only an overnight run shows what they cost when they do.
  - The whole-surface prompt scan's false-positive rate against other white UI (name tags, chat
    bubbles) is unmeasured at window sizes nobody has run.
  - The gift gate's canvas signature, Open→Claim loop, three-action cap and box-sprite fallback
    were exercised against synthetic fixtures and the attached screenshots, never a live box. The
    2026-11-30 closeout still saw `giftProbe().gift.stage = none` with every counter 0, so the live
    prompt's scale/clickability, the real Open/claim controls' acceptance and whether a box always
    spawns within reach remain unmeasured. The owner accepted this as an RNG-gated pre-merge block on
    2026-11-30.
    - The jsdom harness and the 2026-11-30 BrowserOS neo live pass now cover real DOM wiring, CSSOM, live 264 px chip text layout (all one line), Trophy focus, decoded image geometry, the pixel-detected card rectangle and the 400 px stage budget (256 px between navs). A visual screenshot review of the in-game compositor was not taken; the live measurements above replace the earlier pixel/geometry unknowns. The owner held merge until the real Walrus card mapping was re-measured; that fix now maps the detected card rectangle to the list thumbnail edges, and the owner's follow-up restored the standard card height in the viewer, with the complete saved capture overflowing the frame instead of shrinking the card.
  - The relaxed Secret/event cream gate and its one bounded retry remain unmeasured until the next
    live Secret/event catch. The real Ghost Shark missing-blob record was opened on the clean
    2026-11-30 candidate and rendered its species sprite in both list and lightbox; there is no Black
    Seadevil record in the live 35. That is fallback verification, not a new capture. The owner accepted
    the next live Secret/event catch as an RNG-gated pre-merge block.
  - The live chime pass auditioned all seven profiles, exercised the real master and every tier chip,
    confirmed each on-selection saved and played its signature, and restored the original all-on
    settings. The master-on confirmation preview intentionally plays Legendary even when that tier is
    deselected; actual catches remain tier-gated (synthetic `__fish.onCatch` with Legendary off was
    silent). On 2026-11-30 the real Legendary chip off produced 0 oscillator starts and chip-on 4.
    The owner accepted the ear verdict as “bell-like and distinct” and accepted the organic
    tier-disabled catch as an RNG-gated pre-merge block.
- **Technical Debt & Risks**:
  - **Zen frame budget unmeasured.** Every timing figure in AUTOFISH.md from 3.8.2 on is Chromium. A
    Gecko readback is not a Chromium one; measure with `__fish.perf()` before changing a throttle.
  - **Port collision.** 8731 was free on 2026-11-18, but a stale fishserve can still hold it; the
    browser talks to whatever listens there, not to the WSL instance. Probe
    `curl -s localhost:8731/overnight.js` and use `FISHSERVE_PORT=8741` (or stop the old process) if
    it answers old code. The panel derives its API origin from the stored capture address, so any
    port works.
  - **Stale worktree index.** `main` is also checked out in the WSL worktree at
    `//wsl.localhost/Ubuntu/home/heyloey/personal/lofitown-autofishing`. Merge commits made from the
    Windows worktree move the ref but not that tree, so it reads a large diff until a
    `git reset --hard` is run there; the Windows worktree is the one that writes. (The `heyloey` CLI
    lives only on the WSL side - run milestone writes through `wsl.exe -e bash -lc '...'`.)
  - **Dashboard override is systemd config, not repo config.** The live 8731 unit reads this
    worktree's dashboard via `~/.config/systemd/user/fishserve.service.d/dashboard-worktree.conf`
    (WSL user `heyloey`):
    `Environment=FISHSERVE_DASHBOARD=/mnt/c/Users/jonel/.freebuff/worktrees/c8d892c2/lofitown-autofishing/dashboard.html`.
    `/dashboard` is looked up per request and falls back to the sibling `dashboard.html` when the
    override is missing. The fallback is labelled `X-Fishserve-Dashboard: fallback` and carries an
    amber banner naming the missing path; a healthy page is byte-identical and labelled `override`
    (`local` when no drop-in is set). Recreating the unit without the drop-in silently serves the
    local copy as `local`, so recreate the drop-in too, then check
    `systemctl --user show fishserve -p Environment` and
    `curl -sD - -o /dev/null http://127.0.0.1:8731/dashboard`.
  - **Ban risk** sits entirely with the user's account; the bot does client-side input only and
    refuses to run while the tab is not visible.

---

## 6. Recent Architectural Decisions (ADR Log)
Older decisions (2026-10-27–2026-11-17) are archived in `docs/STATE-ARCHIVE.md`; the 2026-11-17/18 rows below are compact pointers to their archived full records.

| Date | Title & Scope | Decision Summary | ADR File |
| :--- | :--- | :--- | :--- |
| 2026-11-17 | Focus session hold | Focus pauses the run with a named reason, draws nothing, and releases only when the session ends or the toggle clears; prompt hiding was withdrawn after three attempts. `focusPref` stores the setting, not the live hold; a focus tick takes over a guard pause. | `AUTOFISH.md` 3.9.38-3.9.40; `docs/STATE-ARCHIVE.md` |
| 2026-11-18 | Unknown worklist | `__fish.log().worklist` classifies the cumulative unknown map at read time (`resolved`/`fragment`/`nonFish`/`open`); display aliases cover Pharaoh Cuttlefish and Golden Canny; released v3.9.49. | `AUTOFISH.md` 2026-11-18; `docs/STATE-ARCHIVE.md` |

---

## 7. Next Immediate Actions (Queued)
1. **Monitor `v3.9.65` overnight soak.** Confirm `overnight-report.js` coverage cleanly after an unattended Flow night. (Status 2026-11-28: the soak was observed live during the D2 smoke — 94 catches today, 20 capture posts saved — then cleared/paused with owner approval; fishing left IDLE. Re-run when convenient.)
2. **Field-run across local midnight.** Verify that only the post-midnight share spends the new day's cap (`Timed` mode) and that `Flow` mode runs smoothly across rollover.
3. **Measure the Zen frame budget.** Use `__fish.perf()` on Gecko before changing any scan throttle.
4. **Watch the for-anywhere prompt scan** for false positives on other white UI (name tags, chat bubbles) at untested window sizes.
5. **Run the `v3.9.74` live in-game smoke test** on fullscreen viewports and verify intact postage stamps, bottom-safe accordion HUD, and Lightbox navigation/metadata pill.
6. **Missions-bot follow-up (`TASK-2026-11-28-daily-missions-scoping`, signed off 2026-11-28 - D1 then D2).** M0 spike done (A1-A4 resolved; daily reset ≈08:00 UTC read from the DOM countdown, decoupled from local midnight); D1 implemented and signed off as `TASK-2026-11-28-missions-awareness-d1`; D2 auto-claim awareness/handling implemented under a fresh owner go as `TASK-2026-11-28-missions-claim-d2` (L2 Lite, `preset: solo-fast`): pure exact-match claim planner, opt-in (default off) guarded claim pass with HARD-1 stand-downs (focus session, Cozier upsell), additive panel/dashboard/capture claim state - signed off and committed locally 2026-11-28 (owner reply 'sign-off D2 commit'). A read-only live smoke passed 2026-11-28 (L1, §8); a live claim-action observation remains open (the game showed 0 claim controls — auto-grant). The Cozier focus-fishing paywall stays a hard constraint (detect + report, never bypass); the owner's Cozy/Cozier status and post-spike panel-restart fact remain unknown (recorded as unanswered in the D1 record).

---

## 8. Session Continuity Log
Compact record of pairing sessions (older rows archived in `docs/STATE-ARCHIVE.md`):
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-11-29 | Buffy (Freebuff session, pk:ship) | 3.9.79/3.9.82 publication + fresh-profile verification | 3.9.79: tag `c3b31c0`, 628,140 bytes / `d49ba1c3…`, CI `46238845461`; 3.9.82: tag `29e727e`, 646,519 bytes / `f0a9af6b…`, CI `46313991575`; both `release.js --check` 0 and fresh-profile install/panel passed (sign-in scope). Full rows archived in `docs/STATE-ARCHIVE.md`. | `docs/releases/3.9.79.md`; `docs/releases/3.9.82.md`; `docs/STATE-ARCHIVE.md` |
| 2026-11-29 | Buffy (Freebuff session) | PromptKit issue-set review & STATE archival | Cross-linked #829–#832; archived completed §8/§9 history. | `docs/STATE.md`; `docs/STATE-ARCHIVE.md` |
| 2026-11-30 | Buffy (Freebuff session) | Live-feedback candidate + live/DOM proof | Implemented the gift/Secret/trophy/Flow/chime/trophy-row plan; 591/591 tests, dist 661,843 bytes / `55842068…`; live 400×700 4/4 and headless DOM 4/4. Details in task record. | task record |
| 2026-11-30 | Buffy (Freebuff session) | Live chime audition + master/tier control pass | Seven profiles auditioned at 96 kHz (305–824 ms in that run; Shiny 303 ms later; peaks 0.054–0.097; no clipping); real master + seven chips saved off/on and each played its signature; Legendary-off catch 0 ms; restored all-on, reread after remount; 35 cards. Full measurements in task record §9. | `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session) | Owner hold: pixel card-detection fix + live re-verification | Owner held merge after audit showed the old Walrus “0 px” claim was false. Added `cardRectFromPixels` in `src/timing.js` and PNG-pixel backfill in `panel.js`; pad 8, persisted `cardRectFromImage/cardRectPad`, card aspect `(fw*output.w)/(fh*output.h)`. Final dist 669,778 bytes / `ac971ba9…`; standard-height viewers with visible overflow for Walrus (256×284.859 frame), Cthulhu (328×358.547) and backfilled Moon Jellyfish; nav/dock/meta above the art, real previous click passed. Merge held. | `docs/tasks/TASK-2026-11-30-live-feedback.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session, pk:ship) | PromptKit 2.8.0 upgrade & worktree seed | Adopted the compacted STATE/archive pair (`77e7c77`); doctor/typecheck 0; 572/572 tests. | `PROMPTKIT.md`; `docs/STATE.md` |
| 2026-11-30 | Buffy (Freebuff session, pk:ship) | 3.9.83 release cut (local) | Owner replied **“Cut 3.9.83.”** Version/docs bumped; rebuilt 669,778 bytes / `e6df637c…`; no remote action. | `docs/releases/3.9.83.md`; task record |

---

## 9. Session Spend Ledger
<!-- Table Invariant: Keep rows strictly contiguous without blank lines; escape literal pipes as \|; use <br> for multi-line cells -->

| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-11-29 (issue-set review & archival) | ~8 | host telemetry unavailable | not measured | verification=doctor green |
| 2026-11-30 (PromptKit 2.8.0 upgrade & worktree seed) | ~14 | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (canonical projection headers added to the closed 3.9.82 Task Record); interventions=1 (plan approval for the outside-checkout update); verification=`check-doctor.sh` exit 0 in both checkouts, `npm run typecheck` exit 0, `node --test` 572/572; outcome=accepted |
| 2026-11-30 (live-feedback candidate + DOM proof) | ~55 | host telemetry unavailable | not measured | duration=not tracked; repairs=not tracked (stale gift/Flow/trophy expectations, dark-card fixture below the new gate, cross-realm test comparisons, missing `cardInkMetrics` import, nullable lightbox frame, stale `Download` label, dist freshness, Flow `aria-pressed` wiring, jsdom IDB backfill fixture, CSSOM `background-clip` default, card-rect percentage factor, and the audit fixes: foreign-Open proof, 1.5 s prompt→Open gap, thumbnail aspect, anywhere-prompt box gate, accordion-open proof, stage-aware lightbox frame, inherited Flow transition/press scale, chip ellipsis, measured-stage branch and 400px padding math); interventions=0; verification=`npm run typecheck` exit 0, `node --test` 591/591, focused 193/193, headless 4/4, build exit 0; outcome=review-ready |
| 2026-11-30 (live in-game verification + local commit) | ~5 | host telemetry unavailable | not measured | duration=not tracked; repairs=1 (selected-dot Halloween chip wrapped at 6 px side padding; fixed to 4 px); interventions=0; verification=BrowserOS neo live pass 4/4 at 400x700, `node --test` 591/591, typecheck exit 0, dist 661,843 bytes / sha256 `55842068…`; outcome=accepted (local commit, merge pending) |
| 2026-11-30 (live chime audition + master/tier controls) | ~15 | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=0; verification=seven live previews 7/7 (303–824 ms across both passes, no clipping), real master + seven chips 8/8, Legendary-off catch 0 ms, fresh-remount restore all on, settings restored; outcome=accepted |
| 2026-11-30 (owner hold: pixel card detection fix) | ~12 | host telemetry unavailable | not measured | duration=not tracked; repairs=4 (legacy frame aspect chosen from stale source; image top offset assumed card filled the frame; 4 px pad trimmed the real rounded frame; re-detect needed a pad-version marker); interventions=1 (owner chose hold/fix); verification=`node --test` 596/596, focused 108/108, typecheck 0, docs 4/4, doctor 0, dist 669,778 bytes / `ac971ba9…`, live Walrus list card edges mapped, standard-height viewers with overflowing art, no-metadata backfill passed, previous-nav pointer click passed; outcome=held-for-review |
| 2026-11-30 (3.9.83 release cut) | ~4 | host telemetry unavailable | not measured | duration=not tracked; repairs=0 source; interventions=1 (owner chose **Cut 3.9.83**); verification=version 3.9.83, release build 669,778 bytes / `e6df637c…`, 596/596 tests, typecheck 0, docs 4/4, doctor 0; no remote action; outcome=release-cut-local |

- **Running total**: `not measured` on current session (host telemetry unavailable); 128k–240k heuristic context payload preserved on the 2026-11-22 historical row. Refreshed by `pk:checkpoint`; one row per real work session.
- **Note evidence**: use `duration=<value>; repairs=<count or not tracked>; interventions=<count or not tracked>; verification=<result or not tracked>; outcome=<accepted | rejected | incomplete | blocked | not tracked>`. Never infer `0`, `passed`, or `accepted` from missing evidence.
- **Evidence boundary**: this ledger is operational telemetry, not CPAC benchmark evidence. Heuristic context payload is not provider billing telemetry or actual spend; avoided rework remains `not measured` without comparative evidence. Preserve historical rows and the five-column shape without silent backfill.
