# Docs

| File | What it is |
| :--- | :--- |
| [STATE.md](STATE.md) | Living project tracker: current position, locked invariants, decisions, next actions, continuity log. |
| [specs/2026-10-28-catch-log.md](specs/2026-10-28-catch-log.md) | Approved spec for the local catch ledger, embedded catalogue and rarity strip. |
| [specs/2026-11-18-overnight-capture.md](specs/2026-11-18-overnight-capture.md) | Contract for overnight capture (3.9.45-3.9.47): origin resolution, self-healing, the amber address line, row controls and the morning report's coverage verdict. |
| [specs/2026-11-19-3.9.52-held-forced-prereg.md](specs/2026-11-19-3.9.52-held-forced-prereg.md) | Pre-registered read-only telemetry plan for 3.9.52: metrics, strengthened sample, one-sided 95% Wilson bound, and the 20% cap retirement rule. |
| [specs/2026-11-27-jsdoc-typecheck-and-architecture.md](specs/2026-11-27-jsdoc-typecheck-and-architecture.md) | Implementation plan (RFC) for incremental JSDoc + `tsc --noEmit` type-checking, optional sentinel modularization, headless `step()` simulator, CI, and docs updates. |
| [specs/2026-11-27-m4-modular-core-and-simulator.md](specs/2026-11-27-m4-modular-core-and-simulator.md) | Architecture & execution RFC (`PLAN-m4-modular-core`) for extracting `autofish.js` sentinels into `src/` UMD modules, shared `fishserve`/build assembly, and headless `step()` simulator. |
| [specs/2026-11-27-flow-mode-and-panel-simplification.md](specs/2026-11-27-flow-mode-and-panel-simplification.md) | Architecture & execution RFC (`PLAN-flow-mode-panel`) for nonstop `Flow` mode, retiring `Fast first press` from UI, keeping `Cozier popup`, and unifying `Local capture`. |
| [specs/2026-11-28-trophy-alerts-and-local-dashboard.md](specs/2026-11-28-trophy-alerts-and-local-dashboard.md) | Architecture & execution RFC (`PLAN-trophy-alerts-dashboard`) for rare catch chimes, 24h IndexedDB trophy card viewer, clickable update badge, `fishserve` web dashboard, CSV export, and field reliability fixes. |
| [specs/2026-11-29-3.9.79-focus-hide-trophy-dock.md](specs/2026-11-29-3.9.79-focus-hide-trophy-dock.md) | L2 spec for 3.9.79: explicit focus pause-and-hide copy/status, chime/keyboard fixes, one trophy dock with PNG download, HAL/CHR filters, Flow reload continuity, and optional capture guidance. |
| [specs/2026-10-27-in-game-panel-design.md](specs/2026-10-27-in-game-panel-design.md) | Panel design spec: intent, goals, anti-goals, and the control surface chosen on 2026-10-27. |
| [tasks/autofish-panel.md](tasks/autofish-panel.md) | Task record for the panel milestone (T1-T10, acceptance criteria). Its design spec is [specs/2026-10-27-in-game-panel-design.md](specs/2026-10-27-in-game-panel-design.md); its decisions live in [STATE.md §6](STATE.md). |
| [tasks/TASK-2026-10-28-catch-log.md](tasks/TASK-2026-10-28-catch-log.md) | Task record for Catch log v1, with its verify commands. |
| [tasks/TASK-2026-11-02-lag-and-first-press.md](tasks/TASK-2026-11-02-lag-and-first-press.md) | Task record for the lag and held-first-press fixes, with the live measurements that located them. |
| [tasks/TASK-2026-11-02-autofish-doctor.md](tasks/TASK-2026-11-02-autofish-doctor.md) | Task record for `doctor()`, the verdict that names why the bot is or is not fishing. |
| [tasks/TASK-2026-11-02-quotable-run.md](tasks/TASK-2026-11-02-quotable-run.md) | Task record for `exportRun()`, the per-run store and the interval maths a headline is quoted from. |
| [tasks/TASK-2026-11-02-narrow-band.md](tasks/TASK-2026-11-02-narrow-band.md) | Task record for the narrow band: the press gate that arrived closed, and the per-dial telemetry that proves it. |
| [tasks/TASK-2026-11-02-press-error.md](tasks/TASK-2026-11-02-press-error.md) | Task record for per-press timing error: how far from the window a press landed, in degrees. |
| [tasks/TASK-2026-11-18-overnight-capture.md](tasks/TASK-2026-11-18-overnight-capture.md) | Task record for overnight capture and address correction, with acceptance and live evidence. |
| [tasks/TASK-2026-11-18-install-3.9.51.md](tasks/TASK-2026-11-18-install-3.9.51.md) | Post-night install checklist for 3.9.51: restart fishserve first, install the userscript second, and the counters that prove the re-arm change. |
| [tasks/TASK-2026-11-27-dial-continuity-and-seat-prompt.md](tasks/TASK-2026-11-27-dial-continuity-and-seat-prompt.md) | Task record for fixing mid-fish >90° lock drops, 12-press cap losses, re-arm lag, and off-center seat prompt freezes. |
| [tasks/TASK-2026-11-27-jsdoc-typecheck.md](tasks/TASK-2026-11-27-jsdoc-typecheck.md) | Task record for incremental JSDoc + `tsc --noEmit` typing (M1–M3), CI, and docs alignment (M5). |
| [tasks/TASK-2026-11-27-m4-modular-core.md](tasks/TASK-2026-11-27-m4-modular-core.md) | Task record for M4 `src/` modular core extraction, test/script migration, and headless `step()` simulator. |
| [tasks/TASK-2026-11-27-flow-mode-and-panel-simplification.md](tasks/TASK-2026-11-27-flow-mode-and-panel-simplification.md) | Task record for nonstop `Flow` fishing mode, retiring `Fast first press` UI, and unified `Local capture` toggle. |
| [tasks/TASK-2026-11-28-trophy-alerts-and-local-dashboard.md](tasks/TASK-2026-11-28-trophy-alerts-and-local-dashboard.md) | Task record for rare catch chimes, 24h IndexedDB trophy viewer, update badge, `fishserve` dashboard, and false-loss / retention fixes. |
| [tasks/TASK-2026-11-28-daily-missions-scoping.md](tasks/TASK-2026-11-28-daily-missions-scoping.md) | Task record scoping the lofi.town daily-missions bot: directions D1-D3, the Cozier paywall as a hard constraint, assumption records, and the M0-M2 milestone sketch. |
| [tasks/TASK-2026-11-28-daily-missions-scoping.scope-1.md](tasks/TASK-2026-11-28-daily-missions-scoping.scope-1.md) | Scope change record: added the docs index rows this suite requires for the missions-scoping task record. |
| [tasks/TASK-2026-11-28-missions-awareness-d1.md](tasks/TASK-2026-11-28-missions-awareness-d1.md) | Task record for read-only daily-mission awareness (D1): Quests DOM parser, folded panel section, capture snapshot, and `/dashboard` display. |
| [tasks/TASK-2026-11-28-missions-claim-d2.md](tasks/TASK-2026-11-28-missions-claim-d2.md) | Task record for mission auto-claim awareness & handling (D2): pure exact-match claim planner, opt-in guarded claim pass (HARD-1 stand-downs), additive capture/dashboard claim state. |
| [tasks/TASK-2026-11-28-trophy-event-ui-followups.md](tasks/TASK-2026-11-28-trophy-event-ui-followups.md) | Task record for trophy retention/Keep, reversible saved-card cleanup, Event context, list triage, and unreadable-card resilience. |
| [tasks/TASK-2026-11-28-trophy-capture-and-ui-audit.md](tasks/TASK-2026-11-28-trophy-capture-and-ui-audit.md) | Task record for edge-safe trophy capture, the flat lightbox scrim, glass/motion polish, inline Lucide icons, and independent chime-tier controls. |
| [tasks/TASK-2026-11-28-gift-box-unblock.md](tasks/TASK-2026-11-28-gift-box-unblock.md) | Task record for the gift-box gate: colored OPEN! prompt classification, Town-Key-only claim, a `gift` session hold, and the honest manual fallback. |
| [tasks/TASK-2026-11-29-release-3.9.78.md](tasks/TASK-2026-11-29-release-3.9.78.md) | Release task for 3.9.78: gift-box gate, edge-safe trophy capture, verification evidence, the 2026-11-29 publication record, and the fresh-profile install/panel-mount pass; closed 2026-11-29. |
| [tasks/TASK-2026-11-29-release-3.9.79.md](tasks/TASK-2026-11-29-release-3.9.79.md) | Release task for 3.9.79: full checklist, gate results, the executed release runbook, publication record, and the fresh-profile install/panel, focus-toggle/status-fallback, chime and keyboard checks; closed 2026-11-29. |
| [tasks/TASK-2026-11-29-release-3.9.82.md](tasks/TASK-2026-11-29-release-3.9.82.md) | Release task for 3.9.82: full checklist, gate results, the executed runbook, publication record (tag `v3.9.82` → `29e727e`, 646,519 bytes / `f0a9af6b…`) and the fresh-profile install/panel result; closed 2026-11-29. |
| [tasks/TASK-2026-11-29-3.9.79-focus-hide-trophy-dock.md](tasks/TASK-2026-11-29-3.9.79-focus-hide-trophy-dock.md) | L2 task record for 3.9.79: focus copy/status, chime/keyboard fixes, trophy dock and download, HAL/CHR filters, Flow continuity, capture clarity, and the audit; released in 3.9.79. |
| [tasks/TASK-2026-11-30-live-feedback.md](tasks/TASK-2026-11-30-live-feedback.md) | L2 task record for the locally committed 3.9.83 live-feedback candidate: gift Open→Claim, dark Secret capture, card-first trophy frames, static Flow pill, event-bell chimes, full-label tier chips and the labeled Trophy cards row; 591/591 tests, clean candidate remount, live panel 4/4, seven-chime audition 7/7, master/tier controls 8/8 and restored all-on settings. Closeout: real Walrus wide-card/legacy 0 px precision and full-art download verified, Ghost Shark species fallback verified, synthetic tier gate 0/4; owner accepted the ear verdict, the real Walrus card for the wide-card boundary and the three RNG-gated blocks; docs committed locally, merge review pending. |
| [reviews/2026-10-27-panel-verification.md](reviews/2026-10-27-panel-verification.md) | Panel verification review: observed versus reasoned. |
| [reviews/2026-11-18-capture-address-live.md](reviews/2026-11-18-capture-address-live.md) | Live verification of capture arming and stale-address correction in the real game, with the closed shadow root and the failed-POST bug. |
| [reviews/2026-11-23-catch-and-focus-live.md](reviews/2026-11-23-catch-and-focus-live.md) | Live verification of the rebuilt userscript's catch POST, focus takeover, seat warning and next catch. |
| [reviews/2026-11-27-m4-modular-core-live.md](reviews/2026-11-27-m4-modular-core-live.md) | Live BrowserOS Neo verification of the M4 modular core (`src/*.js` globals, `10/10` catches, `53/53` presses accepted, `143.1 fps`, WebGL `0` fallbacks). |
| [reviews/2026-11-28-trophy-capture-and-viewer-review.md](reviews/2026-11-28-trophy-capture-and-viewer-review.md) | Two-axis review of the uncommitted trophy capture/viewer work; records the fixed accordion accessibility blocker and the simplification audit. |
| [reviews/2026-11-29-3.9.81-live-typing-and-card-loss.md](reviews/2026-11-29-3.9.81-live-typing-and-card-loss.md) | Live 3.9.79 → 3.9.81 comparison on page 55: the 124 s seat hold with the message log open, then `typing: true`/`needsSeat: false` for 54 s focused and a dial 4.6 s after blur; the post-miss hold diagnosed as a false hold (`sit_right`, seat `x440y336`); and a deterministic old-vs-new replay of the delayed card (`lost` at 4.7 s vs `caught` at 5.5 s). |
| [reviews/2026-11-29-3.9.82-trophy-audit.md](reviews/2026-11-29-3.9.82-trophy-audit.md) | Live 3.9.82 trophy audit: the eviction bug vs trophy-only scope, catch-time 24h TTL (not midnight), 12-hour clock, Fish-Deer 4,338 → 0 scrim pixels with backups, a fresh Betta at 0, the duplicate test panels, the capture-clean marker and legacy backfill, and a 4× visual pass on the three-lane Flow wave. |
| [reviews/2026-11-29-3.9.80-trophy-panel-live-store.md](reviews/2026-11-29-3.9.80-trophy-panel-live-store.md) | Harness replay of the built 3.9.80 panel against the live 40-card trophy store: observed non-CHR rows, 12-hour AM/PM times, and a shadow-free Fish-Deer after the in-panel clean pass. |
| [reviews/2026-11-29-3.9.79-impeccable-audit.md](reviews/2026-11-29-3.9.79-impeccable-audit.md) | Fresh 3.9.79 design audit: glass palette preserved, P0/P1 chime, keyboard, dock, shadow, HAL/CHR, Flow, and capture fixes, with P2 recommendations recorded. |
| [reviews/2026-10-27-event-card-freeze.md](reviews/2026-10-27-event-card-freeze.md) | Review of the stuck catch-card bug and its fix. |
| [reviews/2026-10-28-performance-review.md](reviews/2026-10-28-performance-review.md) | Performance review: where the frame budget actually goes, the findings ranked, and the smallest useful fixes. |
| [reviews/2026-11-02-lag-and-first-press-review.md](reviews/2026-11-02-lag-and-first-press-review.md) | Two-axis review of the 3.9.10-3.9.12 work, including the snapshot path that silently never ran. |
| [images/](images/) | 3.9.77 README screenshots (`in-game-3.9.77.jpg`, `panel-3.9.77.jpg`), plus the 3.9.47 capture states (`capture-armed-3.9.47.png`, `capture-stale-3.9.47.png`). |

## Releases

| File | What it is |
| :--- | :--- |
| [releases/CHECKLIST.md](releases/CHECKLIST.md) | Release checklist: pre-tag, publish, the blocking fresh stable-install check, the 3.9.79 result (published; fresh-profile install, panel mount, focus toggle/status fallback, chime lockout and keyboard isolation passed; sign-in screen), and the 3.9.78/3.9.77 fresh-profile results. |
| [releases/3.9.82.md](releases/3.9.82.md) | 3.9.82 (published 2026-11-29): Trophy copy states the 24h-from-catch window and the trophy-only capture scope; captured cards record their scrub so only genuine legacy cards count as to clean; the Mode control becomes a visually checked three-lane wave with a moving current. Source and mirror verified; fresh-profile install/panel passed (sign-in screen). |
| [releases/3.9.81.md](releases/3.9.81.md) | 3.9.81 (local build, not published): A focused text field is a visible typing pause instead of a false seat hold, the seat probe closes the message log with its own button, and a pending catch card is re-read before any `lost (cast prompt)`. |
| [releases/3.9.80.md](releases/3.9.80.md) | 3.9.80 (local build, not published): Trophy cards keep the capture that filled the store, duplicates thin to three per species and variant, enclosed card shadows are cleared, catch times read 12-hour AM/PM, and Flow is a wave pill. |
| [releases/3.9.77.md](releases/3.9.77.md) | 3.9.77: Auto-hiding trophy lightbox chrome, glass panel surface, refined tier chimes, and icon/count polish. |
| [releases/3.9.78.md](releases/3.9.78.md) | 3.9.78: Gift-box gate and edge-safe trophy capture, flat scrim, Lucide icons, and independent chime tiers. Published 2026-11-29; source and mirror verified; fresh-profile install and panel mount passed (sign-in screen). |
| [releases/3.9.79.md](releases/3.9.79.md) | 3.9.79: Focus pause-and-hide copy/status, chime/keyboard fixes, one trophy dock with PNG download, HAL/CHR filters, Flow reload continuity, and optional capture guidance. Published 2026-11-29; source and mirror verified; fresh-profile install/panel, focus-toggle/status-fallback, chime and keyboard checks passed (sign-in screen). |
| [releases/3.9.76.md](releases/3.9.76.md) | 3.9.76: Tiered catch chimes (Epic, Legendary, Secret, Golden, Shiny, HAL/CHR; plain Rare silent) and inline Material Symbols action icons. |
| [releases/3.9.75.md](releases/3.9.75.md) | 3.9.75: Trophy retention/Keep, reversible saved-card cleanup, filter counts, species search/sort/grouping, visible-weight group ordering, and stale/unreadable card resilience. |
| [releases/3.9.74.md](releases/3.9.74.md) | 3.9.74: Self-contained dashboard taste pass (system fonts, no Google Fonts) and `FISHSERVE_DASHBOARD` live override with a labelled amber fallback; userscript rebuild is version-only. |
| [releases/3.9.73.md](releases/3.9.73.md) | 3.9.73: Full-stamp catch framing (`lastCardRect` exact bbox + `pb: 0.26`) and Phase 2 `$impeccable` HUD, Lightbox nav/pill, Dashboard profile filter, and Install polish. |
| [releases/3.9.72.md](releases/3.9.72.md) | 3.9.72: Viewport-flexible centered `cardBox()`, DPR scaling, `maxInk: 0.46` rare-card acceptance, `fallbackCatchCard()` text backstop, and `castRetry` card guard. |
| [releases/3.9.71.md](releases/3.9.71.md) | 3.9.71: Transparent scrim-stripped PNG trophy capture (`uiCanvas`-locked settle gating, post-flash hold, post-trim core verification, and stale-text catch sync). |
| [releases/3.9.70.md](releases/3.9.70.md) | 3.9.70: Dual-surface non-white trophy screen capture (`uiCanvas` + `gameCanvas`) and clean card-only floating Lightbox overlay. |
| [releases/3.9.69.md](releases/3.9.69.md) | 3.9.69: Authentic lofi.town catch card Lightbox renderer (`Fish-Tier-*` pixel badges, rarity frames, PNG export) and removal of white `uiCanvas` captures. |
| [releases/3.9.68.md](releases/3.9.68.md) | 3.9.68: Game sprite-atlas thumbnails (`Base`/`Shiny` + `Golden`) in Trophy list with captured-card Lightbox, Epic trophy capture (`EPI`) with priority eviction, wider rare-art crop, and stale banner fixes. |
| [releases/3.9.67.md](releases/3.9.67.md) | 3.9.67: Settled trophy card capture (padded transparent WebP), compact rarity rows, centered lightbox preview, dark scrollbars, and Chromium IDB fix. |
| [releases/3.9.66.md](releases/3.9.66.md) | 3.9.66: Rare catch chime, 24h IndexedDB trophy viewer, 1-click CSV, fishserve `/dashboard`, bounded reload recovery, and UI/ARIA polish. |
| [releases/3.9.65.md](releases/3.9.65.md) | 3.9.65: Flow nonstop mode, unified Local capture, M4 modular core (`src/`), JSDoc type-checking, and hot-path perf cleanups. |
| [releases/3.9.64.md](releases/3.9.64.md) | 3.9.64: dial lock continuity across >90° spawns, 30-press dial cap, off-center seat prompt box, and WebGL snapshot recovery. |
| [releases/3.9.63.md](releases/3.9.63.md) | 3.9.63: guard and blind diagnostics in the overnight export and morning report. |
| [releases/3.9.62.md](releases/3.9.62.md) | 3.9.62: combined 3.9.57-3.9.62 release. |
| [releases/3.9.56.md](releases/3.9.56.md) | 3.9.56: catch upload and focus/seat behavior patch. |
| [releases/3.9.55.md](releases/3.9.55.md) | 3.9.55: daily budget across midnight. |
| [releases/3.9.54.md](releases/3.9.54.md) | 3.9.54: interrupted-session logging fix. |
| [releases/3.9.53.md](releases/3.9.53.md) | 3.9.53: seat-hold deadlock fix. |
| [releases/3.9.52.md](releases/3.9.52.md) | 3.9.52: read-only first-press telemetry. |
| [releases/3.9.51.md](releases/3.9.51.md) | 3.9.51: profile-scoped session rows and press cadence. |

The lab notebook is not here: every measurement, fix and retraction lives in
[AUTOFISH.md](../AUTOFISH.md), in the order it happened. Start at "Measured facts", then read the
dated sections above it.

The earlier feasibility spike is [SPIKE.md](../SPIKE.md): what worked, the three detectors that failed
and why, and the operational constraints it confirmed.
