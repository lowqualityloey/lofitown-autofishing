# Performance artifacts

3.9.87 raw samples behind [`../reviews/2026-12-01-3.9.87-performance-audit.md`](../reviews/2026-12-01-3.9.87-performance-audit.md).
These are local audit files, not release assets and not part of `dist/autofish.user.js`.

## 3.9.106 headless Firefox — measured; live profile pending

[`firefox-headless-3.9.106.json`](firefox-headless-3.9.106.json) and
[`2026-12-07-3.9.106-headless-firefox-review.md`](2026-12-07-3.9.106-headless-firefox-review.md)
record a separate **headless MCP Firefox 161** pass at a true 1280×720 document viewport against the
978,856-byte / `ddeac54c…` build. Headless-only results: **142.5 fps, p95 7 ms, worst 13.9 ms, 0 long
tasks**; idle scan gaps **56.3 → 200.4 ms**; snapshot **258 cache hits / 61 real reads**, with a direct
45 ms call showing **0 real / 3 cache**; Session & guards body width and trophy width changed by
**0 px**; Firefox fallback computed **no backdrop filter** with opaque `rgba(18,22,28,.96/.97)`
backgrounds; drag committed **127/199** and ended **127/99**, identical to the `git HEAD` control.

These are **not** live-game numbers. The owner's signed-in Firefox 3.9.106 re-baseline remains
**pending owner action**: it needs the real profile and `scripts/firefox-audit.js` for the fixed,
running-idle, 1459×954 and 30-minute soak states. Do not restart or attach to the owner's running
browser from an agent pass.

## Chromium

The `chromium-*` files include the 2026-12-01 leg and the fresh 2026-12-02 pass. The fresh
`chromium-1179-*-fresh.json` files are three separate 20 s windows for stopped, running idle,
running with Diagnostics, collapsed, expanded, Diagnostics open, the 40-card drawer, the viewer
and the actual armed focus mask. The current 1459 states are `chromium-1459-expanded-fresh.json`,
`chromium-1459-diagnostics-fresh.json` and `chromium-1459-trophy-drawer-fresh.json`; the older
`chromium-1459-running-fresh.json` is retained as prior comparison. `chromium-1179-transient-current.json`
records the fresh current-session dial (1.1 s) and catch card observed lifetime (0.84 s).
`chromium-1179-fresh-coverage.json` is the 1179-only derived table; `chromium-1459-fresh-coverage.json`
is the combined current PASS/FAIL table. All observed long tasks are game-chunk LoAF entries, not
the userscript.

The fixed-state, actual focus mask and 40-card checks are complete at both viewports. The exact
dial/catch 3 × 20 s matrix is **NOT MET as a state and cannot exist**: the current dial lives
1.1 s and the current catch cards were observed for 0.84 s. The running rows contain those events;
no hold was synthesized.
The original matrix reported a 1459 40-card drawer miss, but the stopped-bot alternating A/B did
not reproduce it: 1459 drawer **142.9 fps median / p95 7.1** and expanded **143.2 / 7.1**; 1179
drawer **143.4 / 7.1** and expanded **143.2 / 7.1**. The drawer is classified as **game/temporal
variance, not panel/drawer-owned**. Known accepted residuals: panel tick p95 **10.57 >4 ms** (not
a pass), the original 1179 collapsed/Diagnostics/drawer worst tails, and the same-build soak's
6/26 high-severity `detector-blind` rows. The signed-in Firefox baseline is **owner-deferred to the
next version**; the separate 3.9.106 headless pass is recorded above and is not a live-profile
substitute.

### Controlled stopped-bot A/B (2026-12-02)

The same live scene was measured with the bot stopped, expanded and drawer alternating, then the
order reversed. Raw samples: `chromium-ab-3.9.87.json`.

| A/B gate | Result | Deciding number |
| --- | --- | --- |
| drawer fps ≥100 | **PASS in A/B** | 1459 drawer 142.9 median; 1179 drawer 143.4 median |
| drawer p95 ≤16.7 ms | **PASS in A/B** | 7.1 ms in every drawer/expanded window |
| worst ≤50 ms | **NOT CLEARED** | game-caused 201.9 ms at 1459 and 83.5 ms at 1179 remain misses |
| panel render p95 ≤4 ms | **NOT CLEARED** | 10.57 ms from the separate tick trace |

The original 1459 drawer 99.6 / 21.0 / 118.4 is **not reproduced** by the alternating A/B and is
classified as game/temporal variance, not panel/drawer-owned. The residual worst tails are
game-caused; no userscript LoAF script was present.

Original combined fresh-matrix table (retained raw evidence; deciders are in
`chromium-1459-fresh-coverage.json`):

| Gate | Result | Deciding number |
| --- | --- | --- |
| fps ≥100 | **FAIL** | 99.6 fps at the 1459 40-card drawer |
| p50 ≤8 ms | **PASS** | 7 ms in every state |
| p95 ≤16.7 ms | **FAIL** | 21.0 ms at the 1459 40-card drawer |
| worst ≤50 ms | **FAIL** | 118.4 ms at the 1459 drawer; 55.8/83.5 at 1459 expanded/Diagnostics; 90.5/174.1/208.7 at 1179 collapsed/Diagnostics/drawer |
| 0 bot-attributable long tasks | **PASS** | 0 userscript LoAF scripts; game chunk only |
| alloc ≤0.1 MB/s / canvas2d 0 | **PASS** | 0.00 MB/s; 0/0 snapshot and readback |
| lockDial ≤8% / ≤10 ms | **PASS** | 4.25–4.56 ms/call; 2.1–3.1% |
| panel render p95 ≤4 ms | **FAIL** | 10.57 ms existing tick bound (render self 1.77) |
| 30-min heap ≤10 MB | **PASS** | +5.1 MB |
| 0 tick errors | **PASS** | 0 |
| no high-severity doctor | **FAIL** | 6/26 same-build soak rows |
| 30-min p95 ≤16.7 ms | **FAIL** | 17.9 ms max; 2/26 above |
| 30-min worst ≤50 ms | **PASS** | 45.5 ms max; 0/26 above |

## Firefox Developer Edition — real signed-in session

- `firefox-real-3.9.87-matrix.json` — the complete real-session evidence: 9 fixed/run states with
  three 20 s windows each, 30 post-warm-up soak samples, `perf()` / `status()` / `doctor()` /
  guard, rAF summaries, viewport, panel state and final state. It was collected on the owner's real
  `dev-edition-default-1790145745111` profile through WebDriver BiDi on `ws://127.0.0.1:9229`; no
  profile copy and no second game session were used.
- `firefox-real-3.9.87-summary.json` — the derived per-state/soak medians, thresholds, gate flags
  and coverage notes for the report.
- `firefox-real-3.9.87-profile.json` — the separate 60 s Firefox DevTools/RDP profile captured on
  the real signed-in game tab after the fixed/soak pass. It records the exact game-content-process
  sample counts for `findBubble`, `snapshot`, `postRenderTick`, `stepFrame`, `lockDial`, the game
  renderer, the panel's `render`/`renderPerf`/`renderLog`/`renderMissions`, and the compositor
  thread. It is attribution evidence, not a rerun of the fixed states or the soak, and the 1 ms
  sampling profiler adds overhead; its rAF numbers are not gate-comparable. The raw gzipped profile
  was extracted on the audit machine and then deleted; the summary above is the retained artifact.

The real session measured 1179×821 dpr 1, plus one 1459×954 dpr 1 pass. The panel was remounted
once with an `attachShadow` capture so its own closed-shadow controls could be driven; no
application source or built userscript changed. Every accepted rAF window was visible and focused.
The live game was left to generate its own dials and catches; no prompt, dial, catch or focus hold
was frozen or synthesized.

Coverage limits are recorded in both artifacts and the report:

- the Firefox real session had only **11** saved trophy cards at the time (the Chromium fresh
  pass now reaches the 40-card drawer);
- the Firefox `Pause & hide in focus` preference was toggled, but no live focus session existed
  then, so the **actual Firefox mask was not armed**; the Chromium 2026-12-02 pass now has the
  actual mask armed (`on: true`, `hidden: true`, 8,544 -> 13,951 clears);
- dials and catch cards occurred inside the running/1459×954 20 s windows, but the exact
  **dial-locked** and **catch-card-only** states are transient, so their 3 × 20 s matrices are
  **NOT MET**; the fresh Chromium evidence measures those lifetimes at 1.1 s and 0.84 s and marks
them **unreachable**, not omitted;
- Firefox exposed no JS heap API, so heap growth is **UNMEASURED**; document nodes and the GL
  readback are recorded instead;
- the fixed-state pass did not isolate panel render-only cost; the separate 60 s profile now
  provides sample counts for the panel render path, with the caveat that its 1 ms sampler adds
  overhead and the panel runs at about 1 Hz.

The real Firefox result remains a NO-GO as measured, but the owner **deferred it to the next
version**: 30-soak median 87.5 fps, p95 30 ms median / 186 ms maximum
(12/30 above 33), worst 452 ms (10/30 above 120), 6 high-severity detector-blind and one
frame-stall warning, with 0 tick errors and 0 allocation.

## Historical Firefox normal samples

`firefox-owner-normal-102.json` (102 fps / p95 20.9 / worst 69.6 on a 2,037-frame rAF series) and
`firefox-owner-normal-133.json` (133 fps perf / p95 12 / worst 27) remain historical normal-running
samples. The new real-session matrix supersedes their blocked status. `firefox-harness-smoke.json`
is the earlier copied-profile smoke, explicitly **not gate-grade**.

## Re-running the Firefox harness

The harness is [`../../scripts/firefox-audit.js`](../../scripts/firefox-audit.js), dev-only,
tracked for audit reruns, and absent from the userscript bundle. It uses Node 22+'s built-in
`WebSocket` client, so it adds no package or lockfile dependency. The rebuilt 2026-12-16 harness
supports `--mode probe` / `--mode fixed` (fixed states `pause`, `resume`, `drawer`),
`--viewport 1459x954` and `--mode soak --soak-minutes 30 --sample-seconds 60` (with
`--warmup-seconds`, default 300). It records rAF frame p50/p95/worst, `snapshot.cacheHits` /
`realReads`, `bubbleScan.reasons` (plus `fallbackGated`), long tasks, `doctor()` and
`__panel.guard()` errors, writing the JSON after every sample. It observes only and does not
judge gates; the owner runbook is
[`../reviews/2026-12-16-owner-live-runbook.md`](../reviews/2026-12-16-owner-live-runbook.md).
On the real profile use:

```sh
firefox.exe -profile C:/path/to/the/real/profile -no-remote --remote-debugging-port=9229
node scripts/firefox-audit.js --url ws://127.0.0.1:9229 \
  --state '' --mode probe --seconds 20 --windows 3 \
  --out docs/perf/firefox-real-running.json
```

Use the real profile only when its game session is the one being measured. A copied profile is a
second game session and is disconnected by the server. The harness's fixed-state `pause`/`drawer`
actions cover some states; the real pass additionally remounted the shipped panel once to capture
its closed root for the collapsed/expanded/Diagnostics/viewer controls. The 1459×954 pass uses
`--viewport 1459x954`; the soak uses `--mode soak --soak-minutes 30 --sample-seconds 60`. The result
is judged against the pre-written gates in the audit report, not by the harness itself. The
2026-12-16 rebuild was not run for 3.9.119: no live-profile Firefox pass has been recorded for
3.9.119, and that Firefox live gate was waived. It was later run for 3.9.120 on 2026-12-17 with a
dev-only BiDi session handshake patch (Firefox 163+ needs `session.new {}` on `/session` and
`session.end {}` before close; uncommitted `firefox-audit-bidi/3`); see the 3.9.120 section below.
That pass is **measured fail as written**, so the README/PRODUCT claim remains Chrome/Edge only.
An owner session must still save JSON and a review note for any future claim change.

## 3.9.119 owner live checks — 2026-12-16

Raw JSON for [the 3.9.119 owner live check note](../reviews/2026-12-16-owner-live-checks-3.9.119.md):

- `2026-12-16-3.9.119-c1-calibration.json`, `-c1-no-dial.json`, `-c1-retained-baseline.json`: C1 calibration pass (first valid `ok` baseline, later unreadable drift comparison with retained baseline, structured `no-dial`).
- `2026-12-16-3.9.119-d1-*.json`: D1 reload check (synced before, local-ledger fallback after reload, query cache, resync, resumed) — cached Species hint fails, **re-held**.
- `2026-12-16-3.9.119-a1-baseline.json`, `-a1-zoom-attempts.json`: A1 CSS-space baseline and four zoom attempts; true device-pixel path unmeasured / HOLD.
- `2026-12-16-3.9.119-a2-tick-window-1.json`..`3.json`: A2 20-tick windows; p95 12.7 / 16.4 / 14.5 ms > 4 ms, measured fail.
- `2026-12-16-3.9.119-a3-candidate-window.json`, `-a3-control-3.9.93-window.json`, `-a3-profile-60s.json`, `-a3-profile-raw.json`: A3 candidate vs control ms/call and 60 s CPU profile; ms/call gate fails (5.19 vs 1.69 ms/call), profile detector self-share 12.05% (exploratory, `focus:false`; not gate-grade for a gate-change decision).
- `2026-12-16-3.9.119-trophy-inventory.json`: old-trophy drawer inventory (40 saved, 10 kept, width min 372 / max 526 px, no card under 320 px; **re-held**).

Images and `SHA256SUMS`: [`../images/live/2026-12-16/`](../images/live/2026-12-16/). Firefox live session was not run (waived; see [the Firefox waiver note](../reviews/2026-12-16-firefox-live-3.9.119.md); README/PRODUCT remain Chrome/Edge only).

## 3.9.120 owner live checks — 2026-12-17

Raw JSON for [the 3.9.120 owner live check note](../reviews/2026-12-17-owner-live-checks-3.9.120.md) and [the Firefox live session note](../reviews/2026-12-17-firefox-live-3.9.120.md):

- C1: `2026-12-17-3.9.120-c1-probe.json`, `-c1-raw.json`, `-c1-repeat.json` — first probe recorded only `unreadable`/`weak` dial attempts and structured `no-dial` (no baseline); second probe recorded `ok` baseline (geo cx584 cy339 R85 width75, 360 samples/348 classified), `ok` comparison with drift `{wedge:0, base:0, rim:0, pin:0}`, and two `no-dial` idle attempts. **C1 pass**.
- A1: `2026-12-17-3.9.120-a1-baseline.json`, `-a1-attempts.json` — 1170×874 DPR 1 baseline (canvases 1170×874 CSS ratio 1/1, `readScale: 1`, detector 1170×874, GL-only); four zoom/device attempts did not raise the backing store; `trueDevicePixelObserved: false`; **unmeasured / HOLD** (AC-03 decision needed).
- A2: `2026-12-17-3.9.120-a2-tick-window-1.json`..`3.json`, `-a2-all.json`, `-a2-retries.json` — three remounted 20-tick windows; p95 **10.5 / 11.5 / 11.5 ms** > 4 ms; paints 20 / skips 0; panel source 484,156 bytes / `36761fd1…`; render attribution present; guard 0; **measured fail**.
- A3: `2026-12-17-3.9.120-a3-candidate-window.json`, `-a3-control-3.9.93-window.json`, `-a3-control-restore.json`, `-a3-control-core-3.9.93.json`, `-a3-profile-60s.json`, `-a3-profile-raw.json` — candidate vs v3.9.93 control core on the same scene: table `findBubble` **2.67 vs 0.58 ms/call (+360%)**, `perf.rates` 3.19 vs 0.61 ms/call; candidate restored (1,119,826 / `344847e8…`); 60 s profile focused start/end with 6 brief refocuses, detector self 3.57%, `readPixels` 3.51%, exploratory only; **measured fail** on ms/call gate.
- Old trophies: `2026-12-17-3.9.120-trophy-store-before.json`, `-trophy-store-0206.json`, `-trophy-store-0225.json`, `-trophy-small-cards.json`, `-trophy-small-0206.json`, `-trophy-small-0225.json`, `-trophy-viewer.json`, `-trophy-viewer-new-attempt.json`, `-trophy-after.json` — old Sun Fish/Octopus badges and tooltip in list and viewer; fresh complete Pinecone Fish (442×553) and Tiger Shark (376×470) replaced old unkept small copies; all 11 kept IDs preserved; old Sun Fish viewer natural 314×393 at scale 1 in 517.4×646.8 stage; new-card viewer capture not obtained; **pass**.
- Field-watch: `2026-12-17-3.9.120-field-reload.json`, `-field-auto-reload.json`, `-field-ask-reload.json`, `-field-prefs-restore.json`, `-field-post-restore.json`, `-field-reload-attempt-1.json` — Ask reload prompt/Continue Flow and Auto reload continued the same run (`startedAt 1797473489438`, travel done, guard 0); prefs restored Auto; transient early local-ledger line then cached 225/232 hint; **L-01/L-03/L-04/L-08 pass**, L-02 partial, remaining items re-held/unobserved.
- Firefox: `firefox-real-running.json`, `firefox-real-pause.json`, `firefox-real-drawer.json`, `firefox-real-1459.json`, `firefox-real-soak.json` — real signed-in Developer Edition profile via WebDriver BiDi on 3.9.120; **measured fail as written** (1459 running 100.5 fps / 72.1% of 139.4 paused baseline / 2360.5 ms worst; high-severity doctor rows; the 30-minute soak is partial — `firefox-real-soak.json` holds 11 of 30 planned samples from a 16-minute run: 105.7 fps median, p95 20.9 ms median, worst 2263 ms, 4/11 high `detector-blind`, 1 `frame-stalls` warn; full 30-minute soak missing). Dev-only `scripts/firefox-audit.js` patch (`firefox-audit-bidi/3`, uncommitted) adds `session.new {}` / `session.end {}` for Firefox 163+; the real profile's userscript was updated offline to exact 3.9.120 (metadata stays 3.9.87). README/PRODUCT stay Chrome/Edge only.

Images and `SHA256SUMS`: [`../images/live/2026-12-17/`](../images/live/2026-12-17/).
