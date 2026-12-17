# Firefox live session — 3.9.120 (real signed-in profile)

**Status: measured fail as written; Firefox remains unverified.** The real signed-in Firefox Developer Edition profile completed the five-run 3.9.120 live matrix, but the pre-written Firefox gates fail. The 30-minute soak is partial: `firefox-real-soak.json` holds 11 of 30 planned samples from a 16-minute run and is reported as saved. No game code, detector threshold, published asset, tag or manifest was changed. `README.md` and `PRODUCT.md` keep the Chrome/Edge-only claim.

- **Build:** AutoFish **3.9.120**, published 2026-12-17 (tag `v3.9.120` → `6a20275`; source/mirror 1,119,826 bytes / `344847e8cc78405ed4cda15c1c9dd9a6a4bd810f739047050487592eae96a`); unchanged.
- **Browser/profile:** real Firefox Developer Edition profile `dev-edition-default-1790145745111`, signed in, single live game session, WebDriver BiDi at `ws://127.0.0.1:9229/session`. No profile copy was used.
- **Viewport:** **1484×860** DPR 1 for the running, pause and drawer probes; **1459×954** DPR 1 for the 1459 probe and the partial 30-minute soak (11 of 30 samples saved).
- **Harness:** [`scripts/firefox-audit.js`](../../scripts/firefox-audit.js) `firefox-audit-bidi/3` (dev-only, uncommitted patch). Every accepted run records `bidiSession: "started"`, every Base64 screenshot/observation JSON has `version: "3.9.120"`, and all five files are under `docs/perf/`. The harness only observes; gates are judged below against [the 3.9.87 performance audit](2026-12-01-3.9.87-performance-audit.md).
- **Userscript disclosure:** the installed Tampermonkey userscript on the real profile was updated offline from 3.9.87 to the exact 3.9.120 source so the live page ran 3.9.120; the userscript metadata version remains 3.9.87, while `window.__fish.version` and the panel header show 3.9.120. This was a local measurement setup, not a release action.
- **Focus:** a PowerShell focus keeper raised Firefox when another window took the foreground PID (no Alt taps, which had toggled the Firefox menu bar and changed the viewport during setup). Every saved sample in all five runs is `focus: true`, `visibility: "visible"` unless the soak table says otherwise.

## Method and disclosures

- **Harness patch:** Firefox 163+ requires an explicit WebDriver BiDi session on `/session`. Without it, commands failed with `invalid session id` and the next connection hit the active-session limit. The patch sends `session.new {capabilities:{}}` after connect, records `out.bidiSession`, and sends `session.end {}` in `finally`; the harness version is `firefox-audit-bidi/3`. This is a dev harness fix only; it is not in the userscript bundle. Focused harness test: `tests/firefox-audit.test.js` 3/3 pass.
- **Game session history:** the live session started at 03:02Z at the Vivid Swamp seat. It caught 15 fish before a detector-blind interval triggered the panel's own auto-reload at 03:18:02Z (`lastBlindReload.at 1797477482125`, `why: "detector-blind"`, `outcome: "reloaded"`, `blindMs: 181981`); the same run continued and travel was redone. The post-reload settled state was healthy. This auto-reload is part of the live evidence, not a harness action.
- **Player-block pauses:** another player reliably put the bot into `paused / player-block` (core `status.paused: true`) during the running and drawer probes. No synthetic pause or hold was injected; the samples are reported as observed. The pause probe uses the panel's own `Pause` action and was clean (`pauseReason: "user"`).
- **Discarded attempt:** a first pause run was invalid because Resume was externally triggered about 2 s after the pause; it was discarded and `firefox-real-pause.json` is the clean rerun. No discarded result is used here.
- **Long tasks / attribution:** all five saved files report `longtasks.total: 0` and `over50: 0`; the large `raf` frame gaps are reported as measured frame gaps, not attributed to a script.

## Results

| Probe | Raw JSON | Samples (phases) | fps (median / samples) | p50 | p95 (median) | worst (max) | doctor | guard | long tasks |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Running (`--state ''`) | [`firefox-real-running.json`](../perf/firefox-real-running.json) | 3: running ×1, paused `player-block` ×2 | **128.2** / 113.7, 129.1, 128.2 | 7 ms | **13.9 ms** / 13.9, 13.9, 13.9 | 76.6 / 76.6, 69.6, 69.6 | window 1 **high `detector-blind`** (`sincePromptMs 72425`, `sinceDialMs 78127`); windows 2–3 `paused / ok` | tickErrors 0 | total 0 |
| Paused (`--mode fixed --state pause`) | [`firefox-real-pause.json`](../perf/firefox-real-pause.json) | 3: paused `user` ×3 | **139.4** / 140.7, 139.4, 138.7 | 7 ms | **7 ms** / 7, 7, 7 | 62.7 / 62.7, 34.8, 27.9 | paused / ok ×3 | tickErrors 0 | total 0 |
| Drawer (`--state drawer`) | [`firefox-real-drawer.json`](../perf/firefox-real-drawer.json) | 3: paused `player-block` ×3; action `drawer` applied true | **136.8** / 136.8, 136.8, 139.5 | 7 ms | **7 ms** / 7, 7, 7 | 41.8 / 41.8, 41.8, 27.8 | paused / ok ×3 | tickErrors 0 | total 0 |
| 1459×954 (`--viewport 1459x954`) | [`firefox-real-1459.json`](../perf/firefox-real-1459.json) | 3: running (`waiting-bite` / `fishing` / `waiting-bite`) | **100.5** / 113, 97.5, 100.5 | 7 ms | **20.9 ms** / 13.9, 20.9, 20.9 | **2360.5** / 97.5, 83.6, 2360.5 | `ok` ×3 | tickErrors 0 | total 0 |
| Soak, partial (1459×954, 11 of 30 samples) | [`firefox-real-soak.json`](../perf/firefox-real-soak.json) | 11: running ×10, paused `profile-open` ×1 | **105.7** / 101.5, 105.7, 118.4, 98.5, 110.3, 107, 117.1, 102.3, 103.8, 131.3, 89.7 | **7 ms** / 7 in all 11 | **20.9 ms** / 20.9, 20.9, 13.9, 20.9, 20.9, 20.9, 13.9, 20.9, 20.9, 13.9, 27.8 | **2263** / 160.2, 104.5, 90.5, 2068.1, 90.5, 97.5, 90.5, 90.5, 111.4, 97.5, 2263 | 5 ok `waiting-bite`, 1 ok `paused`, **4 high `detector-blind`**, 1 warn `frame-stalls` | tickErrors 0 | total 0 |

### 30-minute soak — partial (11 of 30 samples saved)

- **Run:** `--mode soak --soak-minutes 30 --sample-seconds 60 --warmup-seconds 300` at 1459×954 DPR 1. The file starts at 03:25:09Z and its last sample is at 03:41:10Z (16 minutes); it holds **11 of the planned 30** 60 s samples (03:31:09Z–03:41:10Z) after the 5-minute warm-up was discarded. The run did not complete and the stop reason is not recorded. The full 30-sample soak is **missing**; no number is interpolated.
- **Samples:** all 11 are `focus: true`, `visibility: "visible"`, version 3.9.120, 1459×954 DPR 1. Phases: 10 running (`paused: false`), 1 paused (`panelState.pauseReason: "profile-open"` at sample 9); sample 3 recorded a transient `cast-stall` pause reason and sample 11 `seat` with `retries: 1`.
- **Frames:** fps 89.7–131.3 (median **105.7**); p50 7 ms in all 11; p95 median **20.9 ms**, max **27.8 ms**, 0/11 above 33 ms; worst max **2263 ms** (sample 11), 3/11 above 120 ms (samples 1 160.2 ms, 4 2068.1 ms, 11 2263 ms); 1,728 of 71,133 frames over 33 ms, 51 over 120 ms. Relative to the 139.4 fps paused baseline: **75.8%** (bot overhead **24.2%**).
- **Health:** 5 ok `waiting-bite`, 1 ok `paused`, **4 high-severity `detector-blind`** (samples 3, 4, 7, 10), 1 warn `frame-stalls` (sample 11; doctor evidence `worstFrameMs: 281` while the rAF worst for that sample is 2263 ms). `guard.tickErrors` 0, `zombieRevives` 0 and `longtasks.total` 0 in every sample; `stats.errors` 0, catches 11 → 18, lost 0.
- **Core rates (median over 11):** `snapshot` 8.07 ms/call (8.00–8.15, share 13.1%), `findBubble` 17.18 ms/call (16.25–17.74, share 13.5%), `lockDial` **3.32 ms/call** (3.30–3.35, share **1.8%**), `sample` 2.37, `findCatch` 0.97.
- **Readback and DOM:** alloc 0.00–0.01 MB/s, GL-only (`canvas2d: 0`, GL calls 13,233 → 23,513), `readScale: 1`, detector 1459×954. Document nodes 439 → 602 in samples 1–10, then **9983** in sample 11; Firefox exposed no heap API, so heap growth is **UNMEASURED**.
- **Verdict:** on the saved 11 samples the p50, p95, fps ≥50, lockDial, alloc and tick-error gates pass; the 80%-of-paused, bot-overhead, worst-frame, high-severity-doctor and full 30-minute soak conditions fail or are incomplete. The pre-written Firefox verdict (measured fail as written) does not change.

## Gate judgement (pre-written Firefox gates)

Paused baseline for the relative gates: **139.4 fps** (`firefox-real-pause.json`). 80% of paused = **111.5 fps**; bot overhead = `1 − state / paused`.

| Gate | Measured result | Judgement |
| :--- | :--- | :--- |
| fps ≥50 | Running samples 113.7–129.1; pause 138.7–140.7; drawer 136.8–139.5; 1459 97.5–113; soak min 89.7 (11 samples) | **PASS** on saved windows (soak 11/11 ≥50; partial soak) |
| fps ≥80% of paused (≥111.5) | Running 128.2 = **92.0%**; drawer 136.8 = **98.1%**; 1459 100.5 = **72.1%**; soak median 105.7 = **75.8%** | **FAIL** (1459 ×954; soak also FAIL at 75.8%) |
| p50 ≤16.7 ms | 7 ms in every probe window; soak median 7 ms (max 7 ms) | **PASS** (probe windows; soak also PASS, 0/11 above 16.7) |
| p95 ≤33 ms | Running 13.9; pause 7; drawer 7; 1459 20.9 (median); soak median 20.9 ms, 0 of 11 above 33 (max 27.8 ms) | **PASS** on probes and saved soak windows (partial soak: 11 of 30) |
| worst ≤120 ms | Running max 76.6; pause 62.7; drawer 41.8; 1459 **2360.5** (1 window over 120); soak max 2263 ms, 3 of 11 over 120 | **FAIL** |
| bot overhead ≤20% | Running **8.0%**; drawer **1.9%**; 1459 **27.9%**; soak median **24.2%** below paused | **FAIL** (1459; soak also FAIL at 24.2%) |
| lockDial ≤12 ms / ≤15% | 3.11–3.44 ms/call; 1.0–1.7% of wall across the four probe files; soak **3.32 ms/call at 1.8%** | **PASS** on probes and saved soak windows |
| alloc ≤0.2 MB/s | 0.01–0.02 MB/s (`readback.allocMBPerSec`); canvas2d 0; GL only | **PASS** (probes; soak **PASS**, 0.00–0.01 MB/s, canvas2d 0) |
| no bot frame >100 ms | 1459 has **2360.5 ms**; soak has 3 of 11 windows over 120 ms (max 2263 ms; 51 frames over 120 ms); probes have 0 long tasks | **FAIL as measured frame gaps** |
| 0 tick errors | 0 in every probe and soak sample (`tickErrors: 0`); guard errors 0 | **PASS** (incl. saved soak windows) |
| no high-severity doctor | Running 1/3 **high detector-blind**; pause 0/3; drawer 0/3; 1459 0/3; soak 4/11 high-severity rows (plus 1 `frame-stalls` warn) | **FAIL** |
| 30-min heap growth ≤10 MB | Firefox heap growth not recorded by the harness; document nodes only | **UNMEASURED** |
| same states as Chromium | Running (mixed with player-block), paused, drawer (on player-block state), 1459 running, 30 min soak; no separate collapsed/expanded/Diagnostics/viewer/focus-mask matrix | **PARTIAL** |
| exact 3×20 s dial/catch matrix | Not reachable (dial/catch are transient; running/1459 windows contain live catches/dials) | **NOT MET / UNREACHABLE** |

## Decision and findings

- **Decision:** the Firefox live session is **measured fail as written**, not a pass. Firefox stays **unverified**; `README.md` and `PRODUCT.md` remain Chrome/Edge only. No Firefox claim was added or changed.
- **Top findings:**
  1. **1459×954 running and worst frame:** median 100.5 fps (72.1% of the 139.4 paused baseline, below 80%), max 2360.5 ms frame gap, p95 20.9 ms, 1/3 window over 120 ms; doctor stayed `ok` and long tasks 0.
  2. **Soak tails and health:** the saved 11 of 30 soak samples failed on health and tails independent of frame gaps: 4/11 high-severity `detector-blind` rows and 1 `frame-stalls` warning, with 3/11 windows over 120 ms (max 2263 ms) and 75.8% of the paused baseline; tick errors stayed 0. The full 30-sample soak was not completed.
  3. **Running probe was not a clean 3-window running state:** window 1 was running and doctor high `detector-blind`; windows 2–3 were paused by `player-block`; the clean running fps data available are window 1 (113.7 fps) and the 1459 probe (97.5–113 fps).
  4. **Drawer probe was measured while paused by `player-block`:** drawer action applied, guard 0, doctor ok, fps 136.8 median; it is not a running drawer result.
  5. **Harness gap:** Firefox 163 required the dev-only BiDi session handshake patch; userscript metadata stayed 3.9.87 while the live code was exact 3.9.120.
- **Owner decision:** approve a Firefox fix scope (frame tails, 1459 running, soak health) or drop/keep Firefox out of claims; until then the docs claim Chrome/Edge only.

## Evidence index

- **Firefox JSON:** `docs/perf/firefox-real-running.json`, `firefox-real-pause.json`, `firefox-real-drawer.json`, `firefox-real-1459.json`, `firefox-real-soak.json`.
- **Screenshots:** `docs/images/live/2026-12-17/firefox-vivid-swamp-running.png` (live v3.9.120 Flow at the Vivid Swamp seat) and `firefox-player-block-paused.png` (paused / `player-block` state). Verify with `cd docs/images/live/2026-12-17 && sha256sum -c SHA256SUMS`.
- **Related:** [owner live checks for 3.9.120](2026-12-17-owner-live-checks-3.9.120.md); [owner runbook](2026-12-16-owner-live-runbook.md); [3.9.87 performance audit](2026-12-01-3.9.87-performance-audit.md).
