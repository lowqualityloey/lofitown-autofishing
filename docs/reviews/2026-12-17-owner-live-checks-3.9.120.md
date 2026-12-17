# 2026-12-17 owner live checks — 3.9.120 evidence record

**Status: evidence recorded; the gates are not all passed.** This note records the owner live checks from [the owner runbook](2026-12-16-owner-live-runbook.md) on the published **3.9.120** build. No detector threshold, game code, userscript source, published asset, tag or manifest was changed. No credentials were entered.

- **Build:** AutoFish **3.9.120**, published 2026-12-17; tag `v3.9.120` → `6a20275`; source/mirror **1,119,826 bytes / `344847e8cc78405ed4cda15c1c9dd9a6a4bd810f739047050487592eae96a`** (unchanged).
- **Panel source used for A2:** exact shipped 3.9.120 `panel.js`, **484,156 bytes / SHA-256 `36761fd151f6ad038327e475b51d3474c04bac18f986edf159854e33b62bd5ff`**.
- **A3 control:** v3.9.93 control core, **400,134 bytes / SHA-256 `65ac6987a03dc25628e741b58b855d30da3c804262b54a39fc19387bc5eb3d79`**.
- **Chrome browser:** BrowserOS neo game tab, Chrome/155.0.8318.26, `https://app.lofi.town/`, viewport **1170×874**, DPR **1**. Times below are UTC from the saved JSON.
- **Firefox browser:** real signed-in Firefox Developer Edition profile (`dev-edition-default-1790145745111`), WebDriver BiDi on `ws://127.0.0.1:9229`, separate [Firefox live session note](2026-12-17-firefox-live-3.9.120.md).

## Result at a glance

| Gate | Status | Evidence and result |
| :--- | :--- | :--- |
| `old-trophy-cards-live-check` | **pass** | Start: 40 saved cards, 11 kept, 5 old small copies (Pinecone Fish 300×375; Sun Fish 314×393; Tiger Shark 256×320; Octopus 256×320; Tiger Shark 256×320). The `Old capture` badge and tooltip were observed in the list and in the viewer on the old Sun Fish card; the old Octopus row also carried the badge. Fresh complete Pinecone Fish (442×553) and Tiger Shark (376×470) captures removed the old unkept small copies; old-card rows fell 5 → 4 → 2, and all 11 kept IDs stayed unchanged (40 → 40 → 39 saved). Old Sun Fish remained because it was not caught fresh again. Viewer showed the old 314×393 card at scale **1** inside the 517.4×646.8 stage (not enlarged). |
| `speed-calibration-matrix` | **re-held / measured fail as written** | C1 **pass**. A1 **unmeasured / HOLD** (no device-pixel backing store in this environment). A2 **measured fail**: tick p95 **10.5 / 11.5 / 11.5 ms** > 4 ms. A3 **measured fail**: table `findBubble` **2.67 ms/call** (3.9.120) vs **0.58 ms/call** (3.9.93 control), **+360%** (not ≥40% lower); `perf.rates` 3.19 vs 0.61 ms/call (**+423%**). Focused 60 s CPU profile is exploratory only: detector self **3.57%**, `readPixels` 3.51%. |
| `firefox-live-session` | **measured fail as written** | Real signed-in Firefox Developer Edition profile on 3.9.120 through WebDriver BiDi: running 128.2 fps median (1 high `detector-blind`, 2 `player-block` paused windows), clean pause baseline 139.4 fps, drawer 136.8 fps (paused by `player-block`), 1459×954 100.5 fps (72.1% of paused) with 2360.5 ms worst frame; partial soak (11 of 30 samples saved) 105.7 fps median, p95 20.9 ms median, 2263 ms worst, 4 high `detector-blind` and 1 `frame-stalls` warn; tick errors 0. Details in [the Firefox live session note](2026-12-17-firefox-live-3.9.120.md). |
| `field-watch-runbook` | **re-held / partially observed** | In the Chrome field-watch pass, **L-01 pass**, **L-03 Ask reload pass**, **L-04 Auto reload pass**, **L-08 viewer pass (policy note)**; **L-02 re-held** (controls and persistence observed, fresh-profile default Ask not live-created); remaining field-watch items **re-held / unobserved** (not passed). Flow auto-reload and Ask/Continue Flow restored the same run, guard 0; prefs restored to Auto. |

## Method, disclosure and limits

- The Chrome game tab was visible at 1170×874 DPR 1. Focus was set with CDP `Page.bringToFront` / window focus and recorded in each JSON. Some checks record `focus:false`; those limits are disclosed in their sections. The Firefox foreground window at the end of the field pass is why [`field-post-restore.json`](../perf/2026-12-17-3.9.120-field-post-restore.json) records `focus:false`.
- BrowserOS draws `browseros-agent-overlay` over the page and can block bot taps. The measurement harness removed the overlay with a page-only `MutationObserver` (overlay instrumentation only); `overlay: 0` is recorded in A2/A3 evidence.
- **C1** used two dial probes. The first (`-c1-probe.json`, `-c1-raw.json`) produced only `unreadable`/`weak` dial attempts and two `no-dial` idle attempts and recorded no baseline. The second (`-c1-repeat.json`) recorded the baseline and comparison used for the pass. Both are retained; C1 ran with `focus:false` in the paused snapshot.
- **A2** remounted the shipped panel from the exact 3.9.120 `panel.js` source for each of three windows (`remount.mounted: true`, `remount.before.catchCount` 3/1/1 → 0 after mount). All three window files record `panelSrc.bytes: 484156` and the same SHA-256.
- **A3** injected the 3.9.120 candidate, then the v3.9.93 control, into the same Vivid Swamp game page with local copies of the exact source files; the candidate was restored afterwards. Wrapper timing (20 s, wrapping `findBubble`, `findCatch`, `lockDial`, `sample`) did not change detector code or thresholds. The 60 s CPU profile is exploratory and not gate-grade.
- **Trophy check:** no card was created or edited by the harness. The run caught fresh fish while the checks were in progress; the store snapshots are the live result.
- **Firefox harness:** `scripts/firefox-audit.js` is a dev-only audit tool. It was patched (uncommitted) to send the Firefox 163-required WebDriver BiDi `session.new {}` handshake and `session.end {}` cleanup, and its `VERSION` changed to `firefox-audit-bidi/3`. The real Firefox profile's installed Tampermonkey userscript source was updated offline from 3.9.87 to the exact 3.9.120 build so the live page ran 3.9.120; the userscript metadata version remains 3.9.87 while `window.__fish.version` and the panel header show 3.9.120. The real profile, signed-in session, visible focused game tab, auto-reload and player-block pauses are recorded in the separate Firefox note.
- No credentials, tag moves, pushes, publishes or release-manifest edits were made.

## 1. Speed / calibration matrix — re-held

### C1 calibration — pass

Raw JSON: [`-c1-raw.json`](../perf/2026-12-17-3.9.120-c1-raw.json), [`-c1-probe.json`](../perf/2026-12-17-3.9.120-c1-probe.json), [`-c1-repeat.json`](../perf/2026-12-17-3.9.120-c1-repeat.json). Screenshot: [`3.9.120-calibration-dial.png`](../images/live/2026-12-17/3.9.120-calibration-dial.png).

| Probe / step | Status | Baseline | Samples / classified / unclassified | Palette (base / wedge / rim / pin) | Drift |
| :--- | :--- | :--- | :--- | :--- | :--- |
| First probe, dial 1 (6 attempts) | `unreadable` ×2, `weak` ×4 | false | 360 / 342 / 18 (unreadable); 360 / 334 / 26 (weak) | not accepted | none |
| First probe, dial 2 (4 attempts) | `unreadable` ×2, `weak` ×2 | false | 360 / 342 / 18 (unreadable); 360 / 334 / 26 (weak) | not accepted | none |
| First probe, idle (2 attempts) | **`no-dial`** ×2 | false | 0 / 0 / 0 | all n0 | none; structured `no dial on screen` |
| Second probe, dial 1 baseline | **`ok`** | **true (recorded)** | 360 / 348 / 12 | base n256 `[142,138,111]` 71.1%; wedge n67 `[182,188,132]` 18.6%; rim n21 `[204,199,192]` 5.8%; pin n4 `[217,112,88]` 1.1% | none (baseline recorded) |
| Second probe, dial 2 comparison | **`ok`** | false | 360 / 348 / 12 | base n254 70.6%; wedge n69 19.2%; rim n21 5.8%; pin n4 1.1% | `{wedge:0, base:0, rim:0, pin:0}` |
| Second probe, idle (2 attempts) | **`no-dial`** ×2 | false | 0 / 0 / 0 | all n0 | none; structured `no dial on screen` |

Thresholds recorded: `{blindMs:45000, blindRepairMs:180000, driftRgb:24, minSamples:12, minChannelShare:0.04}`. The first valid `ok` became the baseline; later runs compared against it without replacing it; idle was structured and non-baseline. Gate **pass** (the first probe is retained and disclosed; it never recorded a baseline).

### A1 true device-pixel read cost — unmeasured / HOLD

Raw JSON: [`-a1-baseline.json`](../perf/2026-12-17-3.9.120-a1-baseline.json), [`-a1-attempts.json`](../perf/2026-12-17-3.9.120-a1-attempts.json).

- **Baseline 02:07:01Z:** focused, visible, DPR 1, inner **1170×874**; both canvases backing **1170×874**, CSS **1170×874**, ratio 1/1; `readScale: 1`; detector `{w:1170,h:874}`; `readback.calls 28051`, `gl 28051`, `canvas2d 0`; snapshot `realReads 11255`, `gl 11255`, `cacheHits 13969`; guard 0.
- **Four attempts** (`cdp-device-metrics-dpr2`, `cdp-dpr-1.25-936x699`, `cdp-page-scale-1.25`, `cdp-ctrl-plus-key`, 02:07:06Z–02:07:18Z) all left `readScale: 1` and detector at the CSS size (1170×874 or 936×699); no attempt raised the canvas backing store above CSS size. `trueDevicePixelObserved: false`; DPR was back to 1 after the attempts.
- **Verdict:** A1 is **not passed**; the true device-pixel read cost and wrapper ratio remain unmeasured. Owner decision remains: approve the AC-03 narrowing to measured CSS-space cost only, or provide a real HiDPI path.

### A2 tick budget — measured fail

Raw JSON: [`-a2-tick-window-1.json`](../perf/2026-12-17-3.9.120-a2-tick-window-1.json), [`-a2-tick-window-2.json`](../perf/2026-12-17-3.9.120-a2-tick-window-2.json), [`-a2-tick-window-3.json`](../perf/2026-12-17-3.9.120-a2-tick-window-3.json), [`-a2-all.json`](../perf/2026-12-17-3.9.120-a2-all.json), [`-a2-retries.json`](../perf/2026-12-17-3.9.120-a2-retries.json). Three fresh isolated 20-tick windows at 1170×874 DPR 1, Diagnostics opened at call 2, focused and visible, guard 0, `overlay: 0`, all recording the v3.9.120 panel source at 484,156 bytes / `36761fd1…`.

| Window | Wall | calls | p50 | p95 | worst | paints / skips | render share | render phases | health |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | 02:15:06Z | 20 | 7.2 ms | **10.5 ms** | 10.5 ms | 20 / 0 | 0.971 | present (8 phases) | waiting / waiting-bite |
| 2 | 02:15:28Z | 20 | 7.3 ms | **11.5 ms** | 11.5 ms | 20 / 0 | 0.975 | present (8 phases) | waiting / waiting-bite |
| 3 | 02:15:49Z | 20 | 7.0 ms | **11.5 ms** | 11.5 ms | 20 / 0 | 0.983 | present (8 phases) | waiting / waiting-bite |

All three p95 values exceed the **≤ 4 ms** gate. Render attribution is present; every tick painted (`skips: 0`). No retries were needed (`acceptedCount: 3`, `retries: []`). Idle-zero/dirty-skip behavior was not separately measured live. Verdict: **measured fail**; no tuning.

### A3 bubble scan — measured fail on ms/call; profile recorded

Raw JSON: [`-a3-candidate-window.json`](../perf/2026-12-17-3.9.120-a3-candidate-window.json), [`-a3-control-3.9.93-window.json`](../perf/2026-12-17-3.9.120-a3-control-3.9.93-window.json), [`-a3-control-restore.json`](../perf/2026-12-17-3.9.120-a3-control-restore.json), [`-a3-control-core-3.9.93.json`](../perf/2026-12-17-3.9.120-a3-control-core-3.9.93.json), [`-a3-profile-60s.json`](../perf/2026-12-17-3.9.120-a3-profile-60s.json), [`-a3-profile-raw.json`](../perf/2026-12-17-3.9.120-a3-profile-raw.json).

Same live scene (Vivid Swamp seat, 1170×874 DPR 1, visible, focused before and after, 20 s wrapper windows, guard 0, `overlay: 0`):

| Build | Window wall | Focus | fps / p50 / p95 / worst | findBubble (calls/s · ms/call · ms/s · share) | findCatch | lockDial | sample |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 3.9.120 candidate | 02:21:03Z | true → true | 140.1 / 7 / 7.2 / 34.9 ms | 14.6/s · **2.67 ms/call** · 38.9 ms/s · 0.039 | 14.7/s · 0.23 ms/call · 0.003 | 8.0/s · 3.37 ms/call · 0.027 | 0.2/s · 2.20 ms/call · 0.001 |
| 3.9.93 control | 02:24:13Z | true → true | 131.7 / 7 / 7.1 / 369.1 ms | 137.2/s · **0.58 ms/call** · 79.6 ms/s · 0.080 | 17.2/s · 0.27 ms/call · 0.005 | 5.2/s · 4.13 ms/call · 0.021 | 49.0/s · 2.39 ms/call · 0.117 |

- **ms/call gate:** candidate **2.67 ms/call** vs control **0.58 ms/call** is **360% higher**, not ≥40% lower. Cumulative `perf.rates.findBubble.msPerCall` agrees: candidate **3.19** vs control **0.61** (**+423%**). Candidate scan frequency is much lower (14.6 vs 137.2 calls/s; wrapper share 3.9% vs 8.0% of wall), but the pre-written per-call gate fails. `lockDial` table 3.37 vs 4.13 ms/call (rates 3.46 vs 3.95); snapshot rate 1.39 vs 1.67 ms/call.
- **Candidate scan counters (saved cumulative):** `finds 2780`, `snapshotCalls 2436`, `bandHits 0`, `bandMisses 2186`, `rotations 2021`, `fallbackGated 399`, reasons `{cast:189, reel:155, box:0, band:0, alt:0, anywhere:0, miss:2436}`; snapshot `cacheHits 4412`, `realReads 3417`, `gl 3417`, `canvas2d 0`; readback detector 1170×874, `readScale 1`, calls 7866, GL 7866, canvas2d 0. Control 3.9.93 does not expose `bubbleScan` counters.
- **Candidate restore:** `restoreInjected.installed: true`, version 3.9.120; final state 3.9.120, running Flow with the same `startedAt`, guard tickErrors 0. `candidateDist` restored at 1,119,826 bytes / `344847e8…`.
- **60 s CPU profile (02:21:26Z–02:22:29Z, 60.39 s total self, 1 ms sampler):** detector-regex self **2,157.36 ms = 3.57%** of samples; WebGL `readPixels` **2,119.55 ms = 3.51%**. Largest game functions: `_getGlobalBoundsRecursive` 8.91%, `_cullRecursive` 8.28%; `(idle)` 44.21%, `(program)` 14.40%. Start/end focused and visible, running Flow, catches 9, guard 0; `refocusCount 6` and `focusFalsePolls 6` show brief focus loss and automatic refocuses during capture. **This profile is exploratory and not gate-grade.** The 3.57% is numerically within the 15% self-share budget, but no gate change is made here.
- **Verdict:** gate fails on the ≥40%-lower-ms/call condition. No tuning or code change was made.

## 2. Old trophy cards — pass

Raw JSON: [`-trophy-store-before.json`](../perf/2026-12-17-3.9.120-trophy-store-before.json), [`-trophy-small-cards.json`](../perf/2026-12-17-3.9.120-trophy-small-cards.json), [`-trophy-store-0206.json`](../perf/2026-12-17-3.9.120-trophy-store-0206.json), [`-trophy-small-0206.json`](../perf/2026-12-17-3.9.120-trophy-small-0206.json), [`-trophy-store-0225.json`](../perf/2026-12-17-3.9.120-trophy-store-0225.json), [`-trophy-small-0225.json`](../perf/2026-12-17-3.9.120-trophy-small-0225.json), [`-trophy-viewer.json`](../perf/2026-12-17-3.9.120-trophy-viewer.json), [`-trophy-viewer-new-attempt.json`](../perf/2026-12-17-3.9.120-trophy-viewer-new-attempt.json), [`-trophy-after.json`](../perf/2026-12-17-3.9.120-trophy-after.json). Screenshots: [`3.9.120-trophy-drawer-old.png`](../images/live/2026-12-17/3.9.120-trophy-drawer-old.png), [`3.9.120-trophy-viewer-old-sunfish.png`](../images/live/2026-12-17/3.9.120-trophy-viewer-old-sunfish.png), [`3.9.120-trophy-drawer-after.png`](../images/live/2026-12-17/3.9.120-trophy-drawer-after.png).

- **Start inventory (01:48:59Z):** **40** saved cards, **11** kept. Five unkept old small copies: Pinecone Fish `1797469701948:9qgyz` (300×375, output 300), Sun Fish `1797470202039:bp7kj` (314×393, output 256), Tiger Shark `1797470514269:ma2lv` (256×320), Octopus `1797470762910:d9t8l` (256×320), Tiger Shark `1797470921635:4rflf` (256×320).
- **Badge and tooltip:** the list showed `Old capture` with title **“Saved before the settle gate; a new catch of this fish replaces this card.”** on the old Octopus group row and old Sun Fish row (two badge nodes; rows also had `old: true`). The viewer was opened on the old Sun Fish card: AX names included `Trophy catch card preview`, `Sun Fish catch card`, `Old capture`, `Keep this trophy card past 24h expiry`, `Download this trophy card’s full art as a PNG`, and `Close trophy preview`; the viewer old badge carried the same tooltip.
- **Viewer fit:** stage **517.4×646.8**, shot/figure/img **314×393** at (428, 194.5), natural 314×393, **fit scale 1** — contained and not enlarged. This follows the 3.9.115 never-enlarge policy (the earlier 3.9.110 4:5 wording is superseded). A separate new-card viewer capture was attempted (`Show All trophy cards (40)` → no open layout; `layout.open: false` in `-trophy-viewer-new-attempt.json`) and is not claimed.
- **Fresh replacements and kept cards:**
  - 01:55:55Z fresh Pinecone Fish `1797472555067:b5q20` and 02:01:10Z `1797472870649:sqgc1`: **442×553**, `captureClipped: false`, `captureArtClipped: false`, `captureWidths {encoded:442, output:442}`. By 02:06:19Z the old Pinecone `9qgyz` was gone and the old-card list was **4**; saved 40, kept 11. `Old capture` badge count in the later drawer was 2 (Sun Fish, Octopus).
  - 02:16:18Z fresh Tiger Shark `1797473778641:mlsz9`: **376×470**, `captureClipped: false`, `captureArtClipped: false`, `captureWidths {encoded:376, output:376}`. By 02:24:57Z both old Tiger Sharks `ma2lv` and `4rflf` were gone and the old-card list was **2** (Sun Fish, Octopus); saved **39**, kept 11.
  - **Kept cards stayed:** all 11 kept IDs were identical in the before, 02:06, and 02:25 snapshots (including `1796228486213:nrkpe`, `1796527932849:scuo7`, `1796556317599:skcr8`, `1796609998878:b7rgo`, `1796640693890:ege7h`, `1796641332891:knor4`, `1796641593342:nbajw`, `1796902665547:fq2w0`, `1796903326988:alk3j`, `1797390044109:vdhw5`, `1797406123750:5q7kp`).
  - The remaining old Sun Fish and old Octopus cards are the live old cards not caught fresh again; their badges/tooltips are the expected 3.9.119 behavior (a new catch of that fish replaces them).
- **Verdict:** **pass**. The old badge/tooltip was observed in list and viewer on an existing small card, fresh complete captures replaced old small unkept copies, and kept cards stayed. No synthetic card was created.

## 3. Firefox live session

The real signed-in Firefox Developer Edition profile completed the five-run 3.9.120 matrix through WebDriver BiDi; see [the Firefox live session note](2026-12-17-firefox-live-3.9.120.md) and raw JSON `firefox-real-running.json`, `firefox-real-pause.json`, `firefox-real-drawer.json`, `firefox-real-1459.json`, `firefox-real-soak.json` under `docs/perf/`.

- **Probes:** running 128.2 fps median (window 1 high `detector-blind`; windows 2–3 paused by `player-block`); clean pause baseline 139.4 fps; drawer 136.8 fps (measured while paused by `player-block`); 1459×954 100.5 fps (72.1% of the paused baseline) with a 2360.5 ms worst frame.
- **Soak:** the 30-minute soak is partial — the saved file holds 11 of 30 planned 60 s samples from a 16-minute run (03:25:09Z–03:41:10Z, 5-minute warm-up discarded): fps median 105.7 (min 89.7), p95 median 20.9 ms (max 27.8), worst 2263 ms (3/11 over 120), 4/11 high-severity `detector-blind` and 1 `frame-stalls` warn, tick errors 0, long tasks 0, alloc 0.00–0.01 MB/s. The full 30-sample soak was not completed and is recorded as missing.
- **Verdict:** **measured fail as written**; Firefox remains unverified and README/PRODUCT keep the Chrome/Edge-only claim. The dev-only `scripts/firefox-audit.js` BiDi patch and offline userscript update are disclosed in the note.

## 4. Field-watch runbook — re-held / partially observed

Raw JSON: [`-field-reload.json`](../perf/2026-12-17-3.9.120-field-reload.json), [`-field-auto-reload.json`](../perf/2026-12-17-3.9.120-field-auto-reload.json), [`-field-ask-reload.json`](../perf/2026-12-17-3.9.120-field-ask-reload.json), [`-field-prefs-restore.json`](../perf/2026-12-17-3.9.120-field-prefs-restore.json), [`-field-post-restore.json`](../perf/2026-12-17-3.9.120-field-post-restore.json), [`-field-reload-attempt-1.json`](../perf/2026-12-17-3.9.120-field-reload-attempt-1.json). Screenshots: [`3.9.120-field-auto-reload.png`](../images/live/2026-12-17/3.9.120-field-auto-reload.png), [`3.9.120-field-auto-after.png`](../images/live/2026-12-17/3.9.120-field-auto-after.png), [`3.9.120-field-ask-reload.png`](../images/live/2026-12-17/3.9.120-field-ask-reload.png), [`3.9.120-field-ask-after.png`](../images/live/2026-12-17/3.9.120-field-ask-after.png).

- **Pre-state (02:34:07Z):** Chrome game tab visible and focused; version 3.9.120; Flow running, same `startedAt 1797473489438`; panel mounted, guard 0; seat Vivid Swamp done (39,026 ms); in-game catches 28. Continue control selected `auto`; options observed: `Off — end the run`, `Ask — offer the run back`, `Auto — continue at once`. Fresh-profile default `Ask` was not created live.
- **Auto reload (L-04):** reload wait 1,195 ms; no Ask prompt appeared; Flow continued at once on the same `startedAt 1797473489438`, travel done at 36,022 ms (wait 29,385 ms), `running: true`, `paused: false`, guard tickErrors 0, prefs `continueAfterReload: "auto"`, receipts count 5. Early post-reload AX showed the transient local-ledger line `101 of 232 catalogue species, 44 percent`; the next check showed the saved-game-collection hint `Species completion from the saved game collection: 225 of 232 catalogue species, 97 percent, saved 17 Dec 12:50 am; Open Town Almanac → Fishing overview to sync`. The hardened 3.9.120 cached Species behavior was separately passed in [the D1 note](2026-12-17-cached-species-reload-3.9.120.md). **Pass** (transient early ledger line disclosed).
- **Ask reload (L-03):** prefs set to `ask` (Ask option selected). Reload wait 1,096 ms; prompt AX text: **“Flow was interrupted by a reload with 20 min and 28 catches. Continue where it left off, or start a fresh run?”** with `Start fresh` and `Continue Flow` buttons. Clicked **Continue Flow**; same `startedAt 1797473489438`, `running: true`, travel done at 33,230 ms, guard 0, prefs `ask`, live catches 28, `fishingMs` 1,220,598 (up from 1,181,371 before reload), receipts count 5. **Pass**.
- **Prefs restore and post-state:** restored `auto` (Auto option selected at 02:35:29Z). At 02:59:13Z (focus `false` because Firefox was in the foreground), version 3.9.120, panel mounted, Flow still running on `startedAt 1797473489438`, **56 catches**, `fishingMs` 2,561,043, guard tickErrors 0, prefs `continueAfterReload: "auto"`, `speciesSource: "game-cache"`, `gameCompletion 225/232 (97%)`, receipt count 5. **Pass**.
- **Disclosure:** one earlier harness run (`-field-reload-attempt-1.json`, started 02:32:03Z) ended with `reload wait timeout: TypeError: Cannot read properties of undefined (reading 'ready')`; no check result is taken from it. The successful run started 02:34:05Z. Screenshots were taken while focused; `field-post-restore.json` is unfocused at 02:59Z as noted.

| Item | Status this pass | Observed / note |
| :--- | :--- | :--- |
| 3.9.110 L-01 panel mount | **pass** | Panel mounted v3.9.120, Flow running, guard 0, across reloads. |
| 3.9.110 L-02 continue control | **re-held (partial)** | Off/Ask/Auto labels and selected option observed; Auto→Ask→Auto persisted. Fresh-profile default Ask not live-created. |
| 3.9.110 L-03 Ask reload | **pass** | Prompt text/buttons observed; Continue Flow restored same run, travel, guard 0. |
| 3.9.110 L-04 Auto reload | **pass** | No prompt; same run continued automatically, cached Species hint shown; early local-ledger line disclosed. |
| 3.9.110 L-05 result-missing hold | re-held | Not exercised this pass. |
| 3.9.110 L-06 soft ladder | re-held | Not exercised this pass. |
| 3.9.110 L-07 repair breaker | re-held | Not exercised this pass. |
| 3.9.110 L-08 4:5 viewer | **pass (policy note)** | Real old Sun Fish viewer: natural 314×393 contained in 517.4×646.8 stage at scale 1; never-enlarge policy (3.9.115 supersedes earlier 4:5 wording). New-card viewer not separately captured. |
| 3.9.110 L-09 download art | re-held | Download button present in viewer AX; download click/result not observed. |
| 3.9.110 L-10 art trimmed | re-held | Not observed this pass. |
| 3.9.110 L-11 Billy Bass | re-held | Not observed this pass. |
| 3.9.110 R-05 Ego Lite discard navigation type | re-held | Named medium residual; not exercised. |
| 3.9.110 R-08 variant Billy overlay guard | re-held | Named low residual; not exercised. |
| 3.9.109 friend viewport and real catch | re-held | Not exercised this pass. |
| v3.9.74 fullscreen smoke test | re-held | Not exercised this pass. |
| Anywhere-prompt false positives at untested sizes | re-held | Not exercised this pass. |
| Field-only catches | re-held | Not exercised this pass. |
| Long-run budget edges | re-held | Not exercised this pass. |
| 3.9.112 Town Key gift dismissal | re-held | Not observed live this pass. |
| 3.9.111 shiny-star capture scrub check | re-held | Not rerun on 3.9.120. |
| Missions live claim | re-held | Not observed live. |

**Field-watch gate verdict:** **re-held / partially observed** — the four observed items above pass (two with notes); every remaining item stays re-held/unobserved and is not passed.

## 5. Next actions and evidence index

- **For the next manifest (3.9.121):** mark `old-trophy-cards-live-check` **pass**; record `speed-calibration-matrix` as **not passed** (C1 pass; A1 unmeasured/HOLD with AC-03 decision; A2 measured fail; A3 measured fail; profile exploratory); record the Firefox gate and remaining field-watch items as required by the [Firefox note](2026-12-17-firefox-live-3.9.120.md) and the table above. The published `docs/releases/3.9.120.json` was not edited.
- **Findings for a later scope:** A2 tick p95 > 4 ms; A3 per-call bubble scan higher than the 3.9.93 control; A1 true device-pixel path unavailable; Firefox live-session results in the separate note; field-watch items listed as re-held.
- **Images (raw, with `SHA256SUMS`):** `docs/images/live/2026-12-17/3.9.120-calibration-dial.png`, `3.9.120-trophy-drawer-old.png`, `3.9.120-trophy-viewer-old-sunfish.png`, `3.9.120-trophy-drawer-after.png`, `3.9.120-field-auto-reload.png`, `3.9.120-field-auto-after.png`, `3.9.120-field-ask-reload.png`, `3.9.120-field-ask-after.png`, `firefox-vivid-swamp-running.png`, `firefox-player-block-paused.png`. Verify with `cd docs/images/live/2026-12-17 && sha256sum -c SHA256SUMS`.
- **JSON/screenshots (raw/summary):** Chrome gates under `docs/perf/2026-12-17-3.9.120-*`; Firefox probes under `docs/perf/firefox-real-*.json` (listed in [`docs/perf/README.md`](../perf/README.md)); the separate [Firefox live session note](2026-12-17-firefox-live-3.9.120.md) records the Firefox details.
