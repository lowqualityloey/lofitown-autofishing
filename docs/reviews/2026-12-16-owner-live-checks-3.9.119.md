# 2026-12-16 owner live checks — 3.9.119 evidence record

**Status: evidence recorded; the release gates are not all passed.** This note records the owner live checks from [the owner runbook](2026-12-16-owner-live-runbook.md) on the published **3.9.119** build. No code, detector threshold, tag, release asset or published manifest was changed. No credentials were entered.

- **Build:** AutoFish **3.9.119**, published 2026-12-16; tag `v3.9.119` → `3c2d3bb`; source/mirror **1,118,930 bytes / `0adcd40ba6ed4b119acc1b5ef8af6bda8b594871b08ab441f1717d66a831f25a`** (unchanged).
- **Panel source used for A2:** exact repo `panel.js` at tag `v3.9.119`, **484,156 bytes / SHA-256 `36761fd151f6ad038327e475b51d3474c04bac18f986edf159854e33b62bd5ff`**.
- **A3 control:** `v3.9.93` dist, **796,042 bytes / SHA-256 `3491325e6154adecd28d6515fa1032c75fee110294cfe38db06cf24cda1bb8d3`**.
- **Browser:** BrowserOS neo installed game tab, Chrome/155.0.8318.26, `https://app.lofi.town/`, viewport **1170×874**, DPR **1**. Times below are UTC from the saved JSON.

## Result at a glance

| 3.9.119 waiver gate | Status | Evidence and result |
| :--- | :--- | :--- |
| `readme-synced-species-capture` | **pass** | Fresh 3.9.119 capture saved and README images replaced. Observed RUNNING Flow, 27 catches, **Species 225/232 · 97%**, **Game collection · Shiny 50 · Local ledger**, `Local ledger · Last run +0 new species`, sync state `default · game collection · synced`. Shiny is **50** on this profile (the runbook example says 49). |
| `species-reload-live-check` | **re-held** | Cached Species after reload fails: Species shows **101/232 · 44%** from the local ledger with no sync hint, although `autofish:game-journal:v1` has the 225-species cache. Town Almanac → Fishing overview resyncs to **225/232** (`game collection`), Flow continues after resume and guard is 0. |
| `old-trophy-cards-live-check` | **re-held** | 40 saved cards, 10 kept, **0 cards under 320 px** (min width **372 px**, max **526 px**); no `Old capture` card exists to inspect and no replacement can be observed live. |
| `speed-calibration-matrix` | **re-held** | C1 **pass**; A1 **unmeasured / HOLD**; A2 **measured fail** (p95 12.7 / 16.4 / 14.5 ms > 4 ms); A3 **measured fail** on the 40%-lower-ms/call gate (5.19 vs 1.69 ms/call candidate vs control); 60 s profile detector self-share **12.05%** (exploratory; unfocused). |
| `firefox-live-session` | **waived** | No real signed-in Firefox profile with `--remote-debugging-port=9229` was available; no Firefox harness run. The separate [Firefox waiver note](2026-12-16-firefox-live-3.9.119.md) records the unobserved state. README/PRODUCT stay **Chrome/Edge only**. |
| `field-watch-runbook` | **waived** | Remaining field-watch/live checks were not run in this pass; each is listed as waived/unobserved below. |

## Method, disclosure and limits

- The game tab was visible at 1170×874 DPR 1. Focus was set with CDP `Page.bringToFront` / window focus and recorded in the JSON. Some checks have `focus:false` in the raw record; those limits are disclosed in their sections.
- BrowserOS draws `browseros-agent-overlay` over the page and blocks bot taps. A page-only `MutationObserver` (`window.__afOverlayObserver`) removed the overlay for testing; this is measurement instrumentation only. It was present for D1/C1/A2/A3 and is recorded as `overlay: 0` in the evidence.
- **A2** remounted the shipped panel from the exact v3.9.119 `panel.js` source via `__panel.unmount(); (0,eval)(window.__panelSrc)`. To let the run auto-continue past the panel's own reload-storm cap, `sessionStorage['autofish.reloads.v1']` was cleared in the harness before remounts 2 and 3. All three window JSONs record `panelSrc.bytes: 484156`; windows 2 and 3 record the SHA-256 `36761fd1…` (window 1 has no `sha256` field).
- **A3** injected the candidate 3.9.119 source, then the v3.9.93 control source, sequentially into the same game page at the Vivid Swamp seat, using local HTTP copies of the exact tag files. The candidate was restored from the published 3.9.119 source afterwards. Detector timing used the same wrapper as `scripts/perf-window.js` (20 s, wraps `findBubble`, `findCatch`, `lockDial`, `sample`); no detector threshold or code was changed. The 60 s CPU profile used CDP `Profiler` at 1 ms sampling.
- No credentials, tag moves, pushes, publishes or release-manifest edits were made.

## 1. README fresh capture — pass

- Raw screenshot: `docs/images/live/2026-12-16/3.9.119-synced-species.png` (full 1170×874 capture) and `3.9.119-synced-species-panel-crop.png` (284×840 panel crop from the same capture, used for the README panel thumbnail).
- Observed: header **AutoFish v3.9.119 · RUNNING**, **20 min flow**, **27 catches**, **142 presses**; Species expanded **225/232 · 97%** with Common 43/43, Uncommon 41/41, Rare 39/39, Epic 45/45, Legendary 37/42, Secret 8/10, Halloween 6/6, Christmas 6/6 and four location rows; meta line **Game collection · Shiny 50 · Local ledger · Shiny 7 · Golden 0 · Unknown 0**; **Local ledger · Last run +0 new species**; sync line **default · game collection · synced**.
- `README.md` now uses the fresh capture for the hero image and the panel crop for the panel image, with the observed **Shiny 50** value. The historical 3.9.103 images are no longer referenced by README (the old files remain in the repo as history).

## 2. Firefox live session — waived

The real signed-in Firefox profile with `--remote-debugging-port=9229` is not available in this environment. None of the five `scripts/firefox-audit.js` runs were started and no `firefox-real-*.json` files were written for 3.9.119. The separate [Firefox live session waiver note](2026-12-16-firefox-live-3.9.119.md) records the unobserved state. Firefox stays **unverified**; README and PRODUCT keep the Chrome/Edge-only claim. Owner action remains: launch real Firefox with port 9229, sign in, and run the harness commands in the runbook.

## 3. Species D1 reload check — re-held (finding)

Raw JSON: `2026-12-16-3.9.119-d1-synced-before-reload.json`, `-d1-cached-after-reload.json`, `-d1-query-cache.json`, `-d1-resynced.json`, `-d1-resumed.json`. Screenshots: `3.9.119-synced-species.png` (before reload), `3.9.119-species-reload-cached.png`, `3.9.119-species-resynced.png`.

- **Before reload, synced:** Species line `Species completion from the game collection: 225 of 232 catalogue species, 97 percent`; `gameCaught 225`, `gameShiny 50`, `speciesSource: "game"`, `speciesKey: "69-47ddbb90"`, `speciesSyncedAt: 1797421802877`, local ledger 101 species / 0 golden / 7 shiny, live Flow running, guard 0.
- **Reload without opening Town Almanac → Fishing overview:** Species line `Species completion from the local ledger: 101 of 232 catalogue species, 44 percent`; no sync hint; `speciesSource: "local"`, `speciesKey: ""`, `speciesSyncedAt: null`, `gameCaught: null`, `gameShiny: null`; Flow auto-continued and travelled back to the Vivid Swamp seat (travel 39,029 ms, `done`), running true, guard 0. The localStorage cache `autofish:game-journal:v1` is present (`count: 225`, `shiny: 50`, `key: "69-47ddbb90"`, `savedAt: 1797421802877`), but the React Query cache has only **3** queries (`burrow-preview`, `lobbyPlayer`, `pagedLobbyList`) and `journalEntry: null`; there is no `fishingJournal` query key. `src/game-journal.js` `readCached()` requires a `fishingJournal` query key/scope, so the cached 225-species snapshot is not used and `F.log()` reports `speciesSource: "local"` (101/232).
- **Open Town Almanac → Fishing overview:** Species line becomes `Species completion from the game collection: 225 of 232 catalogue species, 97 percent`; `gameCaught 225`, `gameShiny 50`, `speciesSource: "game"`, `speciesKey: "69-47ddbb90"`, guard 0. Flow was paused by the `player-block` guard after the modal, then resumed to `running: true`, `paused: false`, `speciesSource: "game"`, catch count 4 at 16:37:21Z, guard 0.
- **Verdict:** Sync and guard behavior pass; the required cached Species + sync hint after reload is missing. Re-held as a **real D1 finding** for a fix; no code change in this evidence pass.

## 4. Speed / calibration matrix — re-held

### C1 calibration — pass

Raw JSON: `2026-12-16-3.9.119-c1-calibration.json`, `-c1-retained-baseline.json`, `-c1-no-dial.json`. Screenshot: `3.9.119-calibration-dial.png` (dial open; the trophy drawer was still open from the preceding trophy check).

| Attempt | Status | Baseline | Samples / classified / unclassified | Palette (base / wedge / rim / pin) | Drift |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `unreadable` | false | 360 / 342 / 18 | base n260; wedge n78; rim n0; pin n4 | none |
| 2 | **`ok`** | **true (recorded)** | 360 / 348 / 12 | base n252 `[142,138,111]` 70.0%; wedge n71 `[182,188,132]` 19.7%; rim n21 `[204,199,192]` 5.8%; pin n4 `[217,112,88]` 1.1% | none (baseline recorded) |
| 3 | `unreadable` | false | 360 / 342 / 18 | base n259; wedge n79; rim n0; pin n4 | `{base:0, pin:40, rim:null, wedge:0}` vs retained baseline |
| Later dial-open attempts (4 in cal8) | all `unreadable` | all false | 360 / 342 / 18 each | base n188–192; wedge n146–150; rim n0; pin n4 | `{base:0, pin:40, rim:null, wedge:0}` each; baseline not replaced |
| Idle / dial closed | **`no-dial`** | **false** | 0 / 0 / 0 | all n0 | null; structured advice `no dial on screen` |

Thresholds recorded: `{blindMs:45000, blindRepairMs:180000, driftRgb:24, minChannelShare:0.04, minSamples:12}`. The first valid `ok` became the baseline, later runs compared against it without replacing it, and idle/no-dial was structured and non-baseline. Gate **pass**.

### A1 true device-pixel read cost — unmeasured / HOLD

Raw JSON: `2026-12-16-3.9.119-a1-baseline.json`, `-a1-zoom-attempts.json`.

- **Baseline 16:58:59Z:** DPR 1, inner **1170×874**; both canvases backing **1170×874**, CSS **1170×874**, ratio 1; `readback.readScale: 1`; detector `{w:1170,h:874}`; detector buffer ratio 1; `readback.calls 2787`, `gl 2787`, `canvas2d 0`; guard 0.
- **Four zoom attempts** (BrowserOS act and PowerShell SendKeys, 16:59:16Z–17:00:04Z): all four kept DPR 1, inner 1170×874, canvases 1170×874 ratio 1, readScale 1 and detector 1170×874. No true HiDPI/device-pixel path changed the backing store in this environment.
- **Verdict:** A1 is not passed; the true device-pixel read cost and wrapper ratio remain unmeasured. Owner decision needed: approve the AC-03 narrowing to the measured CSS-space cost only (as the runbook allows), or provide a real HiDPI path.
### A2 tick budget — measured fail

Raw JSON: `2026-12-16-3.9.119-a2-tick-window-1.json`–`3.json`. Three fresh isolated 20-tick windows at 1170×874 DPR 1, Diagnostics opened at calls 2, all recording the v3.9.119 panel source at 484,156 bytes (windows 2 and 3 record SHA-256 `36761fd1…`; window 1 records only the byte count), focused and running, guard 0.

| Window | Wall | calls | p50 | p95 | worst | paints / skips | render share | render phases | health |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | 16:52:13Z | 20 | 7.1 ms | **12.7 ms** | 12.7 ms | 20 / 0 | 0.989 | present (8 phases) | healthy / signals-current |
| 2 | 16:57:43Z | 20 | 7.8 ms | **16.4 ms** | 16.4 ms | 20 / 0 | 0.981 | present (8 phases) | waiting / waiting-bite |
| 3 | 16:58:13Z | 20 | 7.6 ms | **14.5 ms** | 14.5 ms | 20 / 0 | 0.986 | present (8 phases) | waiting / waiting-bite |

All three p95 values exceed the **≤ 4 ms** gate. Render attribution is present; all running windows painted every tick with `skips: 0`. Idle-zero/dirty-skip behavior was not separately measured live in this pass (unit tests cover it). Verdict: **measured fail** for 3.9.120 scope; no tuning.

### A3 bubble scan — measured fail on ms/call; profile recorded

Raw JSON: `2026-12-16-3.9.119-a3-candidate-window.json`, `-a3-control-3.9.93-window.json`, `-a3-profile-60s.json`, `-a3-profile-raw.json`.

Same live scene (Vivid Swamp seat, 1170×874 DPR 1, visible, focused before and after, 20 s wrapper windows, guard 0):

| Build | Window wall | Focus | fps / p50 / p95 / worst | findBubble (calls/s · ms/call · ms/s · share) | findCatch | lockDial | sample |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 3.9.119 candidate | 17:11:17Z | true → true | 131.5 / 7.0 / 13.8 / 48.8 ms | 18.6/s · **5.19 ms/call** · 96.9 ms/s · 0.097 | 16.7/s · 0.25 ms/call · 0.004 | 6.5/s · 5.33 ms/call · 0.035 | 21.8/s · 3.33 ms/call · 0.073 |
| 3.9.93 control | 17:15:23Z | true → true | 105.2 / 7.0 / 20.9 / 34.9 ms | 103.1/s · **1.69 ms/call** · 174.1 ms/s · 0.174 | 4.8/s · 0.24 ms/call · 0.001 | 1.8/s · 6.88 ms/call · 0.013 | 77.3/s · 3.70 ms/call · 0.286 |

- **ms/call gate:** candidate **5.19 ms/call** vs control **1.69 ms/call** is **207% higher**, not ≥40% lower. Cumulative `perf.rates.findBubble.msPerCall` agrees: candidate **5.50** vs control **1.44**. Candidate scanned much less often because of idle backoff (findBubble wrapper share 9.7% vs 17.4% of wall; sample share 7.3% vs 28.6%), but the pre-written per-call gate fails.
- **Candidate scan counters (window delta):** `finds 230`, `snapshotCalls 198`, `bandHits 0`, `bandMisses 165`, `rotations 131`, `fallbackGated 50`, reasons `{cast:16, reel:16, box:0, band:0, alt:0, anywhere:0, miss:198}`; snapshot `cacheHits 357`, `realReads 227`; readback detector 1170×874, `readScale 1`, calls 23,490, GL 23,490, canvas2d 0. Control 3.9.93 does not expose `bubbleScan` counters.
- **60 s CPU profile (17:02:31Z–17:03:31Z, 61.6 s, 39,876 samples):** total self 61,495.7 ms; detector-regex self **7,408.1 ms = 12.05%** of samples (12.02% of wall). **This profile is exploratory and not gate-grade:** both pre and post records have `focus:false` (visibility visible) while the bot was running and caught one fish, so it does not meet the focused-tab condition for a gate-change decision; a focused recapture is still required. The single largest detector cost is WebGL **`readPixels` 7,198.0 ms (11.70%)**; the userscript source itself is 1,241.8 ms (2.02%). Game chunks: `_cullRecursive` 8.15%, `set culled` 1.33%, `update` 1.16%; `(idle)` 40.58%, `(program)` 15.70%. Pre/post: running true, paused false, Flow running, guard 0, catchCount 9→10; `bubbleScan` finds 2,648→3,122 (+474), snapshot calls 2,240→2,652 (+412), reasons post `{cast:190, reel:280, box:0, band:0, alt:0, anywhere:0, miss:2652}`, bandHits 0, bandMisses 2,282, rotations 1,979, fallbackGated 562; snapshot cacheHits 3,940→4,595 (+655), realReads 2,967→3,584 (+617), gl 3,584, canvas2d 0. **Limit:** the browser tab was unfocused (`focus:false`) before and after capture; the numbers are reported as exploratory only.
- **Verdict:** Gate fails on the 40%-lower-ms/call condition. The exploratory profile's 12.05% is numerically within the 15% self-share budget, but it was captured unfocused and is not gate-grade for a gate-change decision; no owner decision to change the gate is recorded, and a named game-dominated reason is not established because detector `readPixels` is the largest named cost after idle/program. Owner decision remains: approve a focused recapture/gate change or set a 3.9.120 fix scope.

## 5. Old trophy cards — re-held

Raw JSON: `2026-12-16-3.9.119-trophy-inventory.json`. Screenshot: `3.9.119-trophy-list.png`.

The trophy drawer showed **40/40 saved · 10 kept**. Inventory of all 40 saved cards: width min **372 px**, max **526 px**; histogram 372:2, 376:13, 378:1, 380:2, 409:2, 421:1, 430:1, 442:9, 445:1, 448:2, 461:1, 466:1, 496:1, 526:3; `clipped 0`, `artClipped 0`, `noBlob 0`, `fallback 0`. The 12 shortest cards (372–376 px) include 7 kept and 5 unkept; none is below 320 px. No card carries the `Old capture` badge, so the live badge/tooltip and fresh-complete-capture replacement remain unobserved. Verdict: **re-held**; no synthetic card was created.

## 6. Remaining live checks / field watches — waived

No remaining field-watch checks were run in this pass. Each is **waived / unobserved** for 3.9.119; carry on the next manifest as schema-v2 waivers.

| Item | Status this pass |
| :--- | :--- |
| 3.9.110 L-01 panel mount | waived (prior 3.9.110 re-held; not rerun here) |
| 3.9.110 L-02 continue control | waived |
| 3.9.110 L-03 Ask reload | waived |
| 3.9.110 L-04 Auto reload | waived |
| 3.9.110 L-05 result-missing hold | waived |
| 3.9.110 L-06 soft ladder | waived |
| 3.9.110 L-07 repair breaker | waived |
| 3.9.110 L-08 4:5 viewer | waived |
| 3.9.110 L-09 download art | waived |
| 3.9.110 L-10 art trimmed | waived |
| 3.9.110 L-11 Billy Bass | waived |
| 3.9.110 R-05 Ego Lite discard navigation type | waived (named medium residual) |
| 3.9.110 R-08 variant Billy overlay guard | waived (named low residual) |
| 3.9.109 friend viewport and real catch | waived |
| v3.9.74 fullscreen smoke test | waived |
| Anywhere-prompt false positives at untested sizes | waived |
| Field-only catches | waived |
| Long-run budget edges | waived |
| 3.9.112 Town Key gift dismissal | waived |
| 3.9.111 shiny-star capture scrub check | waived (prior 3.9.111 pass not rerun on 3.9.119) |
| Missions live claim | waived |

## 7. Next actions and evidence index

- **Next manifest:** mark `readme-synced-species-capture` **pass**; carry `species-reload-live-check` (re-held), `old-trophy-cards-live-check` (re-held), `speed-calibration-matrix` (re-held; C1 pass, A1 unmeasured, A2 fail, A3 fail, A3 profile exploratory), `firefox-live-session` (waived; see [Firefox waiver note](2026-12-16-firefox-live-3.9.119.md)) and `field-watch-runbook` (waived) as schema-v2 waivers/records. The published `docs/releases/3.9.119.json` was not edited.
- **Findings for a later scope:** D1 cached Species after reload; A2 tick p95 >4 ms; A3 per-call detector cost vs control. **Owner decisions:** AC-03 narrowing for A1; A3 gate change vs fix scope; Firefox real-profile session.
- **Images (raw, with `SHA256SUMS`):** `docs/images/live/2026-12-16/3.9.119-synced-species.png`, `3.9.119-synced-species-panel-crop.png` (derived crop), `3.9.119-species-reload-cached.png`, `3.9.119-species-resynced.png`, `3.9.119-calibration-dial.png`, `3.9.119-trophy-list.png`. Verify with `cd docs/images/live/2026-12-16 && sha256sum -c SHA256SUMS`.
- **JSON (raw/summary):** `docs/perf/2026-12-16-3.9.119-c1-calibration.json`, `-c1-no-dial.json`, `-c1-retained-baseline.json`, `-d1-synced-before-reload.json`, `-d1-cached-after-reload.json`, `-d1-query-cache.json`, `-d1-resynced.json`, `-d1-resumed.json`, `-a1-baseline.json`, `-a1-zoom-attempts.json`, `-a2-tick-window-1.json`, `-a2-tick-window-2.json`, `-a2-tick-window-3.json`, `-a3-candidate-window.json`, `-a3-control-3.9.93-window.json`, `-a3-profile-60s.json`, `-a3-profile-raw.json`, `-trophy-inventory.json`.
