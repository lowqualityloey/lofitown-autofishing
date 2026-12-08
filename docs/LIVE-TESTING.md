# Live testing — lofi.town walkthrough (BrowserOS Neo)

**Status: steps 1–7 verified live on 2026-12-05; the genuine 3.9.94 cast-stall pass reached its page reload and seat return on 2026-12-06, with the 12-second banner source-confirmed but not captured** (fresh login → Vivid Swamp → shoreline seat → Start); the 3.9.94 auto-reload route was re-measured and re-run on 2026-12-05, landing the seat facing the shoreline and throwing the first dial on the 829,460 build (see Verification). A temporary document-start copy of 3.9.94 then ran from a fresh reload and caught its first dial (see Verification). This is the project's standing live-game procedure. Read it before any in-game verification, and use BrowserOS Neo — not the in-app browser, not a headless harness. The repo's policy is recorded in `PROMPTKIT.md` §5 and `AUTOFISH.md`.

## Scope and preconditions

- Desktop, visible, genuinely uncovered browser window. A covered or hidden window reports `hidden` and the game freezes its own timers (`README.md`, `AUTOFISH.md`), so a hidden pass is not a pass.
- Signed-in `https://app.lofi.town/` session in BrowserOS Neo. Do not handle credentials; if the session is signed out, ask the owner to sign in.
- Panel header reads the version under test (currently `3.9.94`) and the panel is mounted. Confirm with `__fish.version`, `__fish.status()` and `__panel.guard()`.
- Automation may violate the game's terms; the repository says so explicitly. This is the owner's account and the owner's call.
- The bot needs a seat (`needsSeat`). If the character is not seated, the run holds with a seat reason rather than fishing.

## The route

Seven steps, in order. Screenshots 1–7 are the owner's 2026-12-05 captures (app-resized copies; exact original pixels are not preserved); `shore-spot.webp` and `seat-button.webp` are the owner's close-ups of the two places people get wrong.

| # | Screen | Action | Expected result | Reference |
| :-- | :--- | :--- | :--- | :--- |
| 1 | Login | Click **Play**, centred under the lofi.town logo. | Main Town loads; the character and the top icon row appear. | `images/live/walkthrough-1.webp` |
| 2 | Main Town | Click the **map icon** in the top-right icon row (blue/green circular pin, left of the bell; accessibility name `World Map`). | The town map opens over the game. | `images/live/walkthrough-2.webp` |
| 3 | Map | Click the **Vivid Swamp tile itself** — the right-hand island. Hover shows `Vivid Swamp` and a player count (e.g. “5 players here”). At 1118×839 its centre is ≈ `(830, 455)`. The tile's text label is a non-clickable `span`; click the art, not the word. | The Vivid Swamp zone loads (boardwalk, teal water, mushrooms). The top-right **Next Town Key** bar is context only — keys come from spawned gifts and are not needed to fish. | `images/live/walkthrough-3.webp` |
| 4 | Vivid Swamp | Walk left to **Marlin's Kombine**: hold `ArrowLeft` (or `A`) for ~4.0 s (3.8–4.1 s; the no-position fallback is two holds, 2.4 s + 1.4 s). Measured from the zone spawn at player x 809.4 (camera 624) at ~143 fps: 0.089955 px/ms (0.090), 36.2 px per 400 ms step; the seat x 472 is crossed at 4.04 s and x 469 at 4.07 s. The camera pans from 624 to 279 at the seat, with the van at the left edge and the character at its rear, water above/left and the NPC + flower bush to the right. **Do not hold to the left edge:** the van's anchor (x 300) is reached at 5.95 s and x ≈9 at ~9.5 s, where the portable seat is dry (`water:false`) and no `CAST!` appears. | The character stands on the grass strip at the rear of the van, on the shoreline. | `images/live/walkthrough-4.webp`, `images/live/shore-spot.webp` |
| 5 | Vivid Swamp | Hold `ArrowUp` for ~1 s. A hold both stands the character and steps it onto the water line; taps shorter than ~0.5 s are ignored. **Always face the shoreline before sitting:** a seat clicked while facing right reports `sit_right`, `seatState()===true`, `water:false` and never shows `CAST!`; holding `ArrowUp` (or `A`) ~0.6 s stands it `idle_up`, and the next seat click gives `sit_up` + the prompt. Then click the **portable-seat** button — bottom-left, chair glyph, ≈ `(328, 759)` — or click it via DOM. `__fish.seatState()` returns `true`. | The character sits at the water's edge. Movement locks while seated. | `images/live/walkthrough-5.webp`, `images/live/seat-button.webp` |
| 6 | Vivid Swamp | Wait ~2 s. If it sat facing away (no `CAST!`), hold `ArrowUp` ~0.6 s to stand/face up and click the portable seat again; the core does this automatically after 5 s without a prompt (one attempt, then an honest seat pause). | A **`CAST!`** bubble appears above the seated character (≈ `(561, 464)` at 1118×839). Seated and fishing-ready. | `images/live/walkthrough-6.webp` |
| 7 | AutoFish panel | If the “flow interrupted — continue or start fresh” banner is up, click **Start fresh**, then **Start** (header `v3.9.94`, `IDLE`). | The panel leaves `IDLE`, `__fish.status().running` is `true`, and `__panel.guard().tickErrors` stays 0. This step does not establish catches; the recorded window had none. | `images/live/walkthrough-7.webp` |

Movement notes: **hold, don't tap** — the game ignores very short holds, so a 200 ms tap looks like “the character won't move”. Sitting locks movement; hold `ArrowUp` to stand again. The character must end on the shoreline tile (feet at the water line): one tile short and the `CAST!` bubble does not appear.

Measured 2026-12-05 from the zone spawn `(809.4, 1000)` at ~143 fps: a continuous `ArrowLeft` hold measured **0.089955 px/ms** (0.090; `A` measured 0.089937) and **36.2 px per 400 ms step**; player x was **117.05** at 8.0 s, **71.93** at 8.5 s and **26.81** at 9.0 s. The seat x **472** is crossed at **4037 ms** and x **469** at **4071 ms**; the VW bus anchor (x 300) at **5952 ms**; the left edge (x 9) at **~9.5 s**. A 1 s `ArrowUp` at the rear stopped at `(465.831, 957.394)`, camera **279**, `water:true`, with the cast prompt visible. The 8–9 s figure in earlier notes was the left edge, not the bus.

## After Start

Do not click, walk or cast once the bot is running. The bot detects the `CAST!` prompt and plays the dial itself; a trusted click on the prompt is only a recovery when the panel keeps reporting `cast retry` and no dial appears.

## After an auto-reload (3.9.94)

3.9.94 adds a walk back to this seat after AutoFish's own auto-reload repair. The 2026-12-06 genuine page-reload pass is recorded at the end of this section; the 2026-12-05 notes below include a heartbeat-continuation attempt that did not reload. When a stuck catch (60 s result grace) or a spent cast-stall budget reloads the page, the heartbeat carries `returnSpot: 'vivid-swamp-marlins-rear'` and the continued run travels before it fishes:

1. click **Play** and wait for the HUD (≤20 s);
2. click **World Map** and wait for the `Vivid Swamp` label (one retry);
3. click the island tile (label rect + `(0.42w, 6.1h)`);
4. hold `ArrowLeft` until the player world x is ≤472 (a distance-scaled final hold; measured: seat x 472 crossed at 4037 ms, 0.090 px/ms, 36.2 px per 400 ms step, camera-left 279 at the seat; the two fixed holds 2.4 s + 1.4 s carry 342 px to x≈468 when no position or stage transform is readable), then hold `ArrowUp` 1.0 s (the character stops on the water line at y ≈957 and faces the shoreline);
5. click the **portable seat** while facing the shoreline and wait for `seatState() === true` (one stand-up retry, now a 600 ms `ArrowUp` hold);
6. wait for the `CAST!` prompt (one `ArrowUp` nudge). A `sit_right` seat is stood up with 600 ms and re-sat; a seat gets one attempt before the honest seat pause.

The whole walk has one 75 s budget; a failure names its step in the banner and log, releases the keys, and the normal seat hold takes over. It runs only on the gated auto-reload path (`Auto-recover`, 2/hour) — manual reload and **Continue Flow** do not travel.

Check: the banner says "returning to the Vivid Swamp seat"; `__fish.status().travel` names each step; `__panel.lastTravel()` has the last one. The 3.9.106 reads: `__fish.travelState()` / `__panel.lastTravel()` for the current/last route outcome → `{spot,label,phase,reason,elapsedMs,actions,lastAction}` or `null`; `__fish.playerPos()` → `{x,y,seat,anim,cameraLeft}` or `null`; `__fish.seatFacing()` → the raw `animationState` (`sit_up`/`sit_right`, possibly `idle_*` while standing) or `null`.

**Water check, 2026-12-05 (verified on the shipped 829,460 build):** `__fish.castGameRef.localPlayer.isRaycastHittingWater(50)` returned **`true`** at `(470.367, 957.376)`, seat `portable-up`, `sit_up`; the `CAST!` prompt was read via `cast-ui` 23 ms after the route's `done`. The earlier probe looked on the Game object and found no method; the raycast helper is on the local player. A follow-up genuine-reload attempt induced a real 90 s cast silence (the panel's `lastStall` recorded `sinceBubbleMs` 90.9 s / `sinceDialMs` 90.8 s) but the game's prompt/dial cleared the retry budget before `stallExhausted`, so the page did not reload; the continuation above is the heartbeat-continuation path, not a page-reload pass. The later 2026-12-06 pass reached the page-reload path; see **Genuine cast-stall reload pass** below.

**Live result, 2026-12-05 (verified on the shipped `829,460 bytes / 623653d0…` build):** the exact dist ran in the game tab after a fresh reload (the prior page instance was stopped and the dist mounted at document-idle; the next fresh reload confirmed the installed copy serves the same `0.09 / 279 / 7000` constants). The route ran `boot → mapWait` (3.2 s) `→ zoneWait → walkLeft → walkUp → sitWait → verify → done` in **31.597 s**; the final holds were 400 ms and 400 ms (camera 393 → 352), 302 ms (camera 313) and a 1.0 s `ArrowUp` (camera 284). It landed `portable-up` at **(470.367, 957.376)** with `animationState: sit_up`, `seatState() === true`, `isRaycastHittingWater(50) === true`, and the **`CAST!` prompt** via `cast-ui` 23 ms after `done`. The unchanged cast path then threw the first dial: after four `cast retry` lines the dial locked and recorded **30 presses, 30 accepted, 0 rejected** (`openAttempt {n:1, presses:30}`); `attempts` was still 0 when read (the fish was not resolved). `__panel.guard()` recorded `tickErrors 0`, `zombieRevives 0`. A second fresh-reload route on the installed copy repeated `done` in **32.4 s** with `seatState() === true` and `sit_up` (its Start click did not engage the core, so that pass confirms the walk). A third pass on that installed copy (fresh reload, no injection; `__autofishInstalled: true`, `0.09 / 279 / 7000`) pressed the real **Start**: `running: true`, panel `running`, route `done`, seat **(469.656, 957.385)**, `portable-up`, `sit_up`, water true. The first dial then ran: **20 presses, 20 accepted, 0 rejected** (`lastDialCause.space`, `dialAt` 52.339 s, page clock); attempt 1 was lost after 23.566 s with no catch. Guard: `tickErrors 0`, `zombieRevives 0`. The installed 3.9.94 header was later read from Tampermonkey as `@run-at document-idle`; these passes are installed-copy evidence, and the document-start test below uses a temporary copy. Evidence: a seat screenshot was captured to the system temp for this pass (not committed). The prior 829,203 pass recorded 3 dials/15 accepted presses/3 catches; the recalibration changed only the walk timing and target constants.

**Document-start test, 2026-12-05 (temporary copy):** the installed 3.9.94 header is `@run-at document-idle`. A test copy with a distinct name, `@version 3.9.94.1`, no update URLs, `@run-at document-start`, and the same dist body plus a start marker was installed, then the game was fresh-reloaded. The marker read `{readyState:"loading", startedAt:1066.6, loadedAt:1076.4, loadedReadyState:"loading"}`, and `__fish` 3.9.94 with the mounted panel was present. The real Start gave `running:true` / panel `running`; the route completed `boot → zoneWait → walkLeft → walkUp → sitWait → done` in **32.117 s** (15 actions). Seat: `portable-up` at **(469.710, 957.385)**, `sit_up`, `isRaycastHittingWater(50)` true. The first dial ran: **5 presses, 5 accepted, 0 rejected**, attempt 1 **caught** (`catchCount:1`, `lost:0`; `lastDialCause {tap:true, space:true, at:112443.1, dialAt:112968.4}`); guard `0/0` at the catch. The test copies were removed and a reload restored the shipped document-idle 3.9.94 (`__autofishDsTest` absent, panel idle, guard 0/0). The shipped dist remains document-idle; this one test copy ran and caught the first dial at document-start.

**Live failure path, 2026-12-05 (verified on the pre-recalibration build; the failure code is unchanged):** with the walk target forced out of reach in-page for the test only (`walkTarget* -5000`, `walkCapMs 900`), the route failed at `walkLeft` with `did not reach the van`. The panel banner read `return to the seat failed — did not reach the van; sit manually`; the three `ArrowLeft` holds were each matched by a `keyup` (last event `keyup`) and the player's world x held at 698.5 for 900 ms, so no key stayed down. The core resumed, and after two 45 s probe windows (91.4 s) it paused with `needsSeat` / `pauseReason: seat` and `clock paused — nothing to bite: sit on a chair by the water`. Zero dials or attempts ran, and the run was stopped and the character reseated afterward. Evidence: `images/live/3.9.94-live5-travel-fail.png`, `3.9.94-live5-seat-hold.png`.

**Walk calibration, 2026-12-05 (owner-requested re-measure; confirmed on the 829,460 build):** entered through the route's own Play → World Map → Vivid Swamp path. **Spawn `(809.4, 1000)`**, camera **624**; a 50 ms sampler ran at ~143 fps. A continuous `ArrowLeft` hold measured **0.089955 px/ms** (`A` 0.089937), **36.2 px per 400 ms step**; player x was **117.05** at 8.0 s, **71.93** at 8.5 s and **26.81** at 9.0 s. The seat x **472** was crossed at **4037 ms** and x **469** at **4071 ms**; `MarlinsKombini`'s anchor (x 300) at **5952 ms**; the left edge (x 9) at **~9.5 s**. A 1 s `ArrowUp` at the rear stopped at **(465.831, 957.394)**, camera **279**, `portable-up`, `sit_up`, `isRaycastHittingWater(50) === true`, prompt visible. The shipped route landed at **(470.367, 957.376)** (camera 284 after `ArrowUp`), water true. The constants changed from the old figures: `walkPxPerMs` **0.09** (was 0.0925), camera fallback **279** (was 274), `walkCapMs` **7000** (was 9000; 3.8 s measured hold plus a ~3.2 s margin); the player target stays **472** (the measured water band is 465.8–470.4) and the fixed holds stay **2.4 s + 1.4 s** (342 px → x 468). The old 624 → 195/283 camera figures were stale; the seat camera is **279**.

**Genuine cast-stall reload pass, 2026-12-06 (3.9.94):** With the bot paused on the dry portable seat at `(63.51299999999585, 976.1679999999956)` (`seatState() === true`, `sit_up`, `isRaycastHittingWater(50) === false`, no `CAST!`), resuming produced a real no-prompt/no-dial stall. The page clock recorded **four stalls and three 60 s retries**:

| Event | Page clock | Interval |
| :--- | ---: | ---: |
| Dry-seat run resumed | ~1796517098802 | — |
| First `cast-stall` | 1796517189424 | +90.6 s |
| Retry 1 resumes | 1796517249432 | +60.0 s |
| Second `cast-stall` | 1796517340461 | +91.0 s |
| Retry 2 resumes | 1796517401426 | +61.0 s |
| Third `cast-stall` | 1796517492426 | +91.0 s |
| Retry 3 resumes | 1796517552431 | +60.0 s |
| Fourth `cast-stall` | 1796517643448 | +91.0 s |
| Final retry deadline | 1796517703448 | +60.0 s |
| Panel `autoReload` heartbeat | 1796517704428 | +1.0 s |
| Pagehide capture | 1796517704643 | +0.2 s |
| New page `timeOrigin` | 1796517704433.1 | reloaded |
| Continued run heartbeat | 1796517706280 | +1.8 s |

The dry seat stayed `seated/sit_up/water:false` with no prompt through all four holds; `lastStall` recorded `seat:'seated'` and `needsSeat:false`, and the retry budget advanced 0 → 3. The sequence took about **10.1 minutes** from the dry-seat run to the reload, not the 5.5–6.5-minute estimate; each retry gets a fresh 90 s run.

At 1796517704428 the panel wrote its own auto-reload heartbeat: `autoReload:true`, `autoReloadWhy:'cast-stall'`, `returnSpot:'vivid-swamp-marlins-rear'`, `phase:'paused'`, `retries:3`, `retryAt:1796517703448`, `stallExhausted:true`. The pagehide snapshot at 1796517704643 preserved the dry seat, no prompt, and the reload gate. The page reloaded without a manual action: `performance.timeOrigin` changed from **1796516406244.7** to **1796517704433.1**. The gate was **`[1796506025061]` before** and **`[1796517704428]` after**; the pre-test entry was more than an hour old, so the rolling gate pruned it when the panel wrote the new one. No test-side heartbeat or gate write occurred.

The new page resumed running without a manual Resume. `__panel.lastTravel()` reported `phase:'done'` for `vivid-swamp-marlins-rear` in 15 actions after 53.8 s at the first read; the character was at `(470.9070000000051, 957.3850000000004)`, `seatState() === true`, `sit_up`, and `isRaycastHittingWater(50) === true`. The run kept fishing: no catch had been logged at the first post-return read (page clock 1796517760); **2 catches / 3 attempts** were recorded by 1796517902, and **6 catches / 7 attempts / 1 lost** at the last read (page clock 1796518161). `__panel.guard()` stayed `tickErrors 0`, `zombieRevives 0`.

The continued branch calls `showTempBanner('game reloaded after a stuck cast · run continued · returning to the Vivid Swamp seat', '', 12000)` at `panel.js:3446`. That is source-confirmed, but the 12-second banner was **not captured** (no screenshot or accessibility poll was running; the panel UI is outside the page DOM), so this pass does not visually demonstrate the banner. `resumeAfterReload` was left at `true` and untouched; the auto-reload branch does not require it (`panel.js:3426` runs before the `resumeOn`/`freshFlow` check at `3456`), but this pass did not behaviorally isolate that preference. No screenshot or recording was taken for this pass; the page-state and pagehide evidence is recorded here.

This is the page-reload pass the earlier 2026-12-05 heartbeat-only follow-up did not reach.

## Known hazards

- **Panel controls are outside the page DOM.** `document.querySelectorAll('button')` does not see `Start fresh` / `Continue Flow` / `Start`; use the accessibility snapshot refs (they read as `Start fresh`, `Continue Flow`, `Start`) and click those, or click the panel by coordinates.
- **Agent-overlay click interception.** The BrowserOS agent overlay re-adds over the game, so `document.elementFromPoint` returns `BROWSEROS-AGENT-OVERLAY` and canvas clicks can be eaten. DOM `.click()` works for buttons; a real input-bridge click is required for the game canvas and the `CAST!` prompt.
- **Map label vs tile.** `Vivid Swamp` in the map is a plain `span`; clicking it does nothing. Click the island art at ≈ `(830, 455)` (1118×839).
- **Seat wording.** The step-5 control is the **portable-seat** button (chair glyph, bottom-left), not a chair in the world. `__fish.seatState() === true` is the authoritative check, not the sprite.
- **Facing matters.** A right-facing sit (`sit_right`) reads as seated but is on dry land: `water:false` and no `CAST!`. Stand with a ≥600 ms `ArrowUp`/`A`, then sit again. The planner's retry and the core's bounded recovery do this; a 200 ms tap is ignored.
- **Movement threshold.** Short taps do nothing; holds of ~0.6 s+ stand and move. A seated character cannot walk until it is stood up with a hold.
- **Covered window.** A hidden/covered window freezes the game and invalidates timing evidence.
- **Multiple sessions.** Keep one live game session. Do not open a second signed-in tab while a run is in progress.

## Evidence protocol

Per pass, record:

- One screenshot per step (1–7), kept with the pass notes.
- `__fish.version` and `__fish.status()` before Start and after ~90 s.
- `__panel.guard()` (`tickErrors`, `zombieRevives`).
- Catches observed, and whether the run left `IDLE`.
- Any step whose live UI differs from the table above — the observed state wins and the table is corrected.

## Verification

| Date | Browser / viewport | Panel | Steps 1–7 | Catches | Guard | Deviations / notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-05 | BrowserOS Neo 1118×839 | 3.9.94, 829,460 / `623653d0…` | 1–7 + auto-reload route | first dial 30 presses, 30 accepted (0 rejected) | `tickErrors` 0, `zombieRevives` 0 | Fresh reload + exact dist; installed copy confirmed on the next reload as 0.09/279/7000. Route `done` in 31.597 s; seat (470.367, 957.376), `sit_up`, `portable-up`, water true, prompt 23 ms after done; first dial 30/30. A second fresh-reload route on the installed copy repeated `done` in 32.4 s with `seatState() === true` (Start did not engage; no second dial). |
| 2026-12-05 | BrowserOS Neo 1118×839 | 3.9.94, 829,460 / `623653d0…` (installed copy) | Route + real Start | 0 catches (first dial 20/20 accepted; attempt 1 lost) | `tickErrors` 0, `zombieRevives` 0 | Fresh reload, no injection; installed copy 0.09/279/7000; installed header read as `document-idle`, `running:true`. Route done; seat (469.656, 957.385), `sit_up`, `portable-up`, water true; first dial 20 presses/20 accepted/0 rejected, `lastDialCause.space`, `dialAt` 52.339 s; attempt 1 lost 23.566 s, no catch. |
| 2026-12-05 | BrowserOS Neo 1118×839 | 3.9.94.1 test copy, `document-start` | Route + real Start | 1 (first dial 5/5 accepted) | `tickErrors` 0, `zombieRevives` 0 at catch | Temporary copy; marker `readyState:"loading"` at 1066.6 ms and full load at 1076.4 ms; panel mounted. Route done 32.117 s; seat (469.710, 957.385), `portable-up`, `sit_up`, water true; first dial 5 presses/5 accepted/0 rejected, attempt 1 caught, no loss. Test copies removed; shipped document-idle 3.9.94 restored. |
| 2026-12-05 | BrowserOS Neo 1118×839 | 3.9.94, 829,203 / `799aa235…` (prior) | 1–7 + auto-reload route | 3 (3 dials, 15 accepted presses) | not read | Prior pass before the recalibration; route `done`, seat (467.838, 957.385), `sit_up`, `portable-up`, prompt, 3 catches. The old page-5 session stalled a first attempt at 585; single session passed. |
| 2026-12-05 | Chromium via BrowserOS Neo, 1118×839 (canvas 1118×839) | 3.9.93 | 1–7 observed end to end from a fresh login | 0 in the recorded window (5 dials, 2 losses, presses accepted) | `tickErrors` 0, `zombieRevives` 0 | Timings: 2.5 s + 1.9 s `ArrowLeft` holds moved world x 624 → 381 → 195; 1.0 s `ArrowUp` stood the character on the water line; `seatState()` true after the portable-seat click. Prompt at ≈ `(561, 464)`; the bot tapped it but the synthetic tap did not cast at this viewport, while a trusted click did. Map tile click must be the island art (~830, 455), not the `Vivid Swamp` label. |
| 2026-12-05 | Chromium via BrowserOS Neo, 1118×839 | 3.9.93 (installed) | Walk re-measure; seat check (no fishing) | n/a | n/a | Spawn `(810,1000)` camera 624; continuous `ArrowLeft` x 717.3/627.7/447.8/268.6/88.1/42.9 at 1/2/4/6/8/8.5 s (90 px/s); bus anchor `(300,982)`; at x 469.1 a 1 s `ArrowUp` → `(469.1,957.4)`, `water:true`, portable-up, cast UI visible; at x 42.9 the seat is dry (`water:false`). |
| 2026-12-06 | BrowserOS Neo 1118×839 | 3.9.94 | Auto-reload pass (four stalls, three retries) | 6 catches / 7 attempts, 1 lost at last read | `tickErrors 0`, `zombieRevives 0` | Dry seat (63.513, 976.168), seated/sit_up/no prompt. Stalls 1796517189424 / 1796517340461 / 1796517492426 / 1796517643448; retries 1796517249432 / 1796517401426 / 1796517552431; final deadline 1796517703448. Auto-reload heartbeat 1796517704428 with `returnSpot:'vivid-swamp-marlins-rear'`, `stallExhausted:true`; no manual reload; timeOrigin 1796516406244.7 → 1796517704433.1; gate [1796506025061] → [1796517704428] (old entry pruned). Return done in 15 actions / 53.8 s; seat (470.907, 957.385), sit_up, water true. The 12-second banner is source-confirmed at panel.js:3446 but not visually captured. |

## 3.9.102 live pass (2026-12-07)

Build: local candidate **957,984 / `13f76f36…`**, served byte-identical by `fishserve` at
`/autofish.user.js` and injected into a fresh agent-owned game tab (`build 3.9.102` in the panel
header). The same account, a visible window and a 1118×839 viewport; no Tampermonkey change.

| Check | Result |
| :--- | :--- |
| The setting renders | `Session & guards` → combobox **`Repair return spot`** = `Vivid Swamp (Marlin's rear)`, options `Vivid Swamp (Marlin's rear)` and `Off — stay put`. |
| Vivid Swamp seat after a repair | Seeded `autofish.live` with a repair heartbeat (`autoReload:true`, `mode:flow`, 5 min in, `returnSpot:'vivid-swamp-marlins-rear'`) and re-mounted the panel, which runs the same `checkInterrupted` path a reload runs. Travel armed (`spot`, `label:'Vivid Swamp seat'`), routed `boot → map → zone → walk → sit`, and reached **`done` in 44.098 s / 15 actions**; `seatState() === true`, `seatFacing() === 'sit_up'`. |
| Off | Selected through the control itself; `autofish.prefs.returnSpot` became `""`. A heartbeat **with no `returnSpot`** then armed `__panel.lastTravel() === null` (`running:true`) and the run continued — heartbeat rewritten at `fishingMs 300109`, no walk. |
| Failure path (incidental) | The first attempt ran in the user's already-open tab, whose window was `hidden`: the World Map button measured 0×0, every click was refused by `F.clickElement`'s visibility guard, and the route failed honestly with **`map did not open`** after the one retry, releasing its keys and leaving the run going. Environment artifact, not a code defect — the same route completed in a visible tab. |

A panel re-mount is not a reload, so the pass above was repeated through genuine navigations on the
same day — see **Genuine reload pass** below, which is the pass that certifies this build.

### Genuine reload pass (2026-12-07, document-start copy)

Method, the same one used for the 3.9.94 `document-start` test above: a temporary Tampermonkey copy
whose body is byte-for-byte `dist/autofish.user.js` except for its header (`@name lofi.town AutoFish
(3.9.102 document-start test)`, `@namespace lofitown-autofishing-ds-test`, `@version 3.9.102.1`,
`@run-at document-start`, no update URLs) plus a `window.__t102ds` marker after the install guard.
It was served from a throwaway loopback server and installed through Tampermonkey's install page;
the installed 3.9.100 then bails on the shared `__autofishInstalled` guard, so exactly one copy runs.
On the reloaded document the marker read `{at:953.1, readyState:'interactive', nav:'reload'}` — the
copy mounted before `DOMContentLoaded`, and `performance.getEntriesByType('navigation')[0].type` was
`reload` on every reading below.

| Check | Result |
| :--- | :--- |
| Vivid Swamp seat after a repair reload | `autofish.live` staged as a repair heartbeat (`autoReload:true`, `pauseReason:'result-missing'`, `returnSpot:'vivid-swamp-marlins-rear'`), then a real page reload. The panel armed the walk by itself (`play` at 11 s, 2 actions) and ran `play → mapWait → zoneWait → walkLeft → walkUp → sitWait → done` in **37.593 s / 15 actions**; `seatState() === true`, `seatFacing() === 'sit_up'`, run `running: true` afterwards. The `CAST!` prompt was read at the `sitWait` sample (34.4 s). |
| Off | Chosen through the control itself (`autofish.prefs.returnSpot` became `""`, and the staged heartbeat deliberately carried no `returnSpot`), then a real page reload: `__panel.lastTravel() === null`, `running: true`, character left standing — no walk and no return banner. |
| Frame rate matters | The first two reload attempts failed `did not reach the van` after 49.1 s with keys released: the window was occluded, `requestAnimationFrame` ran at **1 frame/s** and the character covered only ~73 of the ~337 px. After the window was brought to the front (`requestAnimationFrame` ≈ **134/s**) the identical route completed on the next reload. A repair walk needs a live frame loop; a covered window produces an honest failure, not a seat. The follow-up now names it and stops early: `walkLeft` reads the game's own frame rate, bails on the second reading below `spot.stallFps` (8) with `the game is barely rendering (N fps)` — about a second instead of the 7 s cap — and renames a cap failure the same way between 8 and `spot.minFps` (30); a page whose game object is unreadable or whose core has no frame history yet is sampled directly (`requestAnimationFrame` deltas, armed with the route), so only a frame loop that never calls back keeps the plain reason; and arrival is checked before the bail so an almost-finished walk still sits (`tests/travel.test.js`, `tests/travel-fps.test.js`). |
| Cleanup | The temporary copy was deleted in the Tampermonkey dashboard; a reload then read `__fish.version 3.9.100` with no `__t102ds`. Pref restored to `vivid-swamp-marlins-rear`, heartbeat cleared, agent tab closed. |

Earlier on the same day, before the copy existed, two reloads showed why a candidate cannot be
proven by injection: the installed 3.9.100 mounts at document-start and consumes the repair record
(staged with `resumeAfterReload:false`, it still resumed and rewrote `autofish.live` to a plain
running heartbeat by `readyState:'interactive'`), and the browser bridge refuses document-start
injection (`Page.addScriptToEvaluateOnNewDocument` → `target_scope_unsupported`). Extension pages
are likewise unreachable from the automation layer, which is why the copy had to be installed
through the `.user.js` install page and deleted by hand.

### Stall bail — live check (2026-12-07, build 960,825 / `92965757…`)

Goal: see the starved-page failure name the frame rate instead of `did not reach the van`, without
burning the 7 s hold cap. The build was the temporary `document-start` copy again (same body as
`dist/autofish.user.js`, distinct name/namespace/version), so the repair route could be armed exactly
as after a reload: `autofish.live` staged with `autoReload:true`, `returnSpot:'vivid-swamp-marlins-rear'`,
then `__fish.start()` and `__fish.returnToSpot('vivid-swamp-marlins-rear')` on the live game page.

| Check | Result |
| :--- | :--- |
| Frame rate at the walk | `__fish.perf().fps` **4.7–4.8** for the whole route |
| Failure reason | **`the game is barely rendering (5 fps)`** — the seat was never blamed |
| Hold budget spent | `travel.state.walk.leftMs` **0**, `slow` **2** — it left on the second low reading, at 16.5 s wall clock from arming (route boot included) |
| Old wording | still produced when the reading is unavailable: an earlier pass on the same page with the core **stopped** reported `did not reach the van` at `fps: null`, so the reading is what decides, not the page |
| Banner copy | **`return to the Vivid Swamp seat failed — the game is barely rendering (5 fps); sit manually`** — asserted in the panel render harness (`tests/panel-render.test.js`, "a starved repair walk names the frame rate in the banner") from the same reason string, since the live banner is one paint in a `mode:'closed'` shadow root (`panel.js:4559`) and read empty in the accessibility tree after the failure. The live banner itself was **not seen** by this pass. |

**How the starvation was produced.** The real condition is an occluded window. Two attempts to
produce it by covering the browser window both measured **136–143 fps** afterwards — the automation
layer raises that window back to the front, so occlusion cannot be held from here. The frame loop was
therefore starved **in-page**: `requestAnimationFrame` was replaced with a 200 ms `setTimeout` wrapper,
which is the same signal the game reports (`4.7 fps`) and the same slowdown the occluded window
produced on 2026-12-07 (`1 fps`). The rAF wrapper was removed afterwards; nothing was changed in the
build for the test.

### Stall bail with the core stopped (2026-12-07, build 963,465 / `5cfc5fef…`)

This is the hole the earlier live pass found, closed. With the **core stopped** there are no frame gaps
yet, and this page exposes no readable game loop, so the first two sources have nothing to give; the
reading has to come from the page's own sampler.

| Check | Result |
| :--- | :--- |
| Frame rate at the walk | `__fish.perf().fps` **`null`**, `frames` **0**, `castGameRef.loop` **none** — neither the game nor the core could answer |
| Failure reason | **`the game is barely rendering (5 fps)`** |
| Hold budget spent | `travel.state.walk.leftMs` **0**, `slow` **2** — the second low reading left the walk |
| Core state | `status().running` **false** for the whole route |
| Page loop | `requestAnimationFrame` throttled to a 200 ms wrapper (≈5 fps), restored afterwards |

The route took **72.8 s** of wall clock to fail (4 actions): at 5 fps the boot and zone steps are slow,
but the walk itself still spent nothing and the seat was never blamed.

**Method.** The build was injected into the page from the local `fishserve` copy of
`dist/autofish.user.js` (the shipped 3.9.100 instance unmounted first), so no userscript was installed
and nothing was left behind; the tab was closed after the pass. The starvation is synthetic again —
window occlusion still cannot be held from here — and the live banner was not read (closed shadow
root, one paint); the reason string is the panel's own source for that line.

### Repair walk — 2026-12-07 regression check (3.9.103, build 966,692 / `1debb7a4…`)

The incident: the owner reported the character walking upward and sitting "as if I were in Vivid
Swamp". The tab's own records named the path — `lastBlindReload()` `{ why:'detector-blind',
outcome:'reloaded', blindMs:182471 }`, then the reloaded page armed the route (`travel hold
ArrowLeft`, `travel hold ArrowUp 1000 ms`, `travel done` 38.0 s) and fished from the calibrated seat.
`F.faceSeat` never ran: no `face shore` line in the log. The live tab was still mid-walk when it was
read, and the walk was cancelled by hand.

Guard check on the same tab, 3.9.103 injected from the local `fishserve` copy:

| Step | Result |
| :--- | :--- |
| Character before the mount | `seatState()` **true**, `seatFacing()` **`sit_up`** |
| Staged heartbeat | `autofish.live` = `{ autoReload:true, autoReloadWhy:'manual', mode:'flow', fishingMs:600000, returnSpot:'vivid-swamp-marlins-rear', at:now }` — the exact shape a repair reload writes |
| After the re-mount | `__fish.version` **3.9.103**, `status().running` **true**, `__panel.lastTravel()` **`null`** |
| Heartbeat | consumed and removed (`autoReload` **null**) |

The run continued in place with **no walk armed**, which is the fix: a seated character is never
stood up for the return seat. The reverse case (not seated) is pinned by
`tests/panel.test.js` "an auto-reload repair arms the walk back to the Vivid Swamp seat", and the
`hasGame()` gate by `tests/blind-recovery.test.js` "a page with no readable game is not a blind
detector".

### Re-seat gate, live (same day, 3.9.103)

Setup note: the game ignores synthetic `KeyboardEvent`s while the tab does not have focus
(`document.hasFocus()` was `false`; two 1.4 s holds moved nobody). `Page.bringToFront` made the
holds work; every move below was sent as a real `keydown`/`keyup` pair on `window` and `document`,
the same path the bot uses.

**A seat the route does not own.** From the calibrated seat the character stood and walked right to
**(493, 957)** and the game's own `Sit in a portable seat` click seated it there: `seatState()` true,
**`isRaycastHittingWater(50)` false**, no `CAST!` prompt — the route was never armed
(`travelActive()` false, `__panel.lastTravel()` null).

| Observation | Result |
| :--- | :--- |
| Wrong-facing read at that seat | `sit_left` at **(412, 957)**, water **false**, no prompt — the game produced this itself when the seat was clicked after a left walk |
| Coerced back to `sit_up` within ~30 s | water then reads **true** at the same spot (`isRaycastHittingWater` depends on facing) |
| Core run at the `sit_up`/water-true seat (12 s) | **0** `face shore` lines, `faceTries` **0**, position unchanged — the water-driven skip |
| Core run with the wrong-facing read held (`__fish.seatFacing` forced to `'sit_right'`) | **exactly one** `face shore { from:'sit_right', holdMs:600 }`, `faceTries` **1** (the old second counter is gone), position unchanged at the seat |
| Second attempt in that run | **none** — 13 s later (two 5 s cooldowns) the count was still 1 |
| `travel` lines in any of it | **0** |

The facing reading is the one thing forced: the portable seat re-seats `sit_up` every time, so a
dry wrong-facing seat cannot be held for the 5 s gate by the game alone. Water, position and seat
state were the game's own. Reported as such rather than claimed as an unforced pass.

**The same decisions, automated.** `tests/face-seat.test.js` runs the real `F.faceSeat` and its
helpers from `autofish.js` in a VM against a stubbed seat (`tests/face-seat-harness.js`), and
`tests/watchdog.test.js` drives the same four rules, so the behaviour is executed rather than
spelled: water true **or a CAST prompt on screen** ⇒ no movement; dry ⇒ exactly one 600 ms step, one
800 ms re-sit click and a **read-back 900 ms later**; a seat still dry is tried **once more in a
different direction** (never the same key) and, if that is dry too, ends in the named `needs a seat`
pause (`why:'re-seat exhausted'`) with no third walk; a live route may supply its own `faceKey`; a
`done`/`failed` `F.travel` supplies neither a key nor a seat label; upright/unseated ⇒ left alone; a
stopped or paused core ⇒ nothing, not even the re-sit click. Full suite **877/877** on 2026-12-07,
beside `watchdog`'s shape and 5 s loop-gate assertions.

**Live pass, 3.9.105 (2026-12-07, installed from the candidate build; shipped the same day).** The candidate was installed
into the tab (Tampermonkey update from `http://127.0.0.1:8731/autofish.user.js`), the tab reloaded and
the character put back with the product's own route (`travel done`, 29.213 s / 16 actions, `sit_up`,
water true at **(462, 957)**). From there the character stood with a 1.6 s `ArrowDown` hold and the
game's own `Sit in a portable seat` click seated it on dry deck: `seatState()` true, **`sit_down` at
(462, 1048)**, `isRaycastHittingWater(50)` **false**, no CAST prompt, `travelActive()` false,
`__panel.lastTravel()` null. Start, and the log read (page ms):

| t | line | dir | water | prompt | tries |
| ---: | :--- | :--- | :--- | :--- | ---: |
| 94 156 | `face shore` | `ArrowUp` | — | — | 1 |
| 95 870 | `face shore dry` | `ArrowUp` | false | false | 1 |
| 100 366 | `face shore` | `ArrowLeft` | — | — | 2 |
| 102 082 | `face shore dry` | `ArrowLeft` | false | false | 2 |
| 102 082 | `needs a seat` | `ArrowLeft` | — | — | 2 |

`why:'re-seat exhausted'`; `needsSeat` true; the character ended re-seated **`sit_left` at (425, 1010)**,
water false; **two holds for the episode**, 5.0 s apart (the gate), each read back 1.7 s after its
stand, never the same key twice, and no third walk. **0** `travel` lines during the pass. This is an
unforced run: water, facing, prompt, seat state and position are all the game's own; nothing but the
route and the two standing holds was inserted. The same build was published as **3.9.105** later that
day (tag `v3.9.105` → `de4c43c`), and a fresh-profile install from the public stable URL passed in
**22.0 s**: `__fish.version` 3.9.105, panel mounted, guard 0 errors, 266×581 px.

**3.9.104 failed this same pass, and that is why 3.9.105 exists.** In the identical setup one step
earlier the log stopped after `face shore {dir:'ArrowUp'}` / `face shore dry {tries:1}`: `faceTries`
was back to **0** a few seconds later and only `cast retry` followed. Cause: the ladder starts at
`ArrowUp`, the re-sit comes back **`sit_up`**, and `F.faceSeat`'s old guard treated that animation as
"already facing the water" — it reset the episode and returned, so the second direction and the
`needs a seat` pause were unreachable in the one case they were written for. Fixed by letting only
the game's water/prompt reads close an episode (an unreadable facing still resets); the regression is
pinned by `tests/face-seat.test.js` — *a dry seat that re-sits sit_up still gets its second direction
(live 2026-12-07)* — and the harness now answers `seatFacing()` from a list, as a real re-sit does.

**Seat restored after the pass.** Stop; a 700 ms `ArrowUp` hold and one more seat click put the
character back on water — `sit_up` at **(425, 965)**, `isRaycastHittingWater(50)` **true**, core
stopped. `needsSeat` stays set from the test until the next Start resets it, as the panel's seat hold
records.

**Seat restored after the install reload (2026-12-07).** The reload that installed the current
bundle logged the character out, so the page was put back with the product's own route —
`__fish.returnToSpot('vivid-swamp-marlins-rear')` driven by `__fish.travelStep()` — rather than
hand-held keys: `boot → mapWait → zoneWait → walkLeft → walkUp → sitWait → verify → done` in
**25.005 s / 14 actions**, ending `seatState()` **true**, `sit_up`, water **true** at **(471, 957)**,
**0** `face shore` lines, no `autofish.live` heartbeat, `guard().tickErrors` 0, core stopped and the
panel `idle`. (A later read of the same route reports `elapsedMs` 30.088 s because the clock keeps
counting after `done`; it was one run, not two.)

**Honest seat hold.** Standing the character up with `opts.seatWatchdogMs` shortened to **4 000 ms**
for the test (same technique as the 3.9.81 live seat-watchdog check) produced `seat probe` and then
`needs a seat { why: 'two probe windows without a prompt' }`, and the panel went
`data-phase="paused"`, `data-pauseReason="seat"`, `data-needsSeat="1"` — the honest hold, not a
repeat walk. The watchdog was restored to **45 000 ms** afterwards.

**Recovery and hygiene.** With the character seated, `autoRecover` off for the test (restored), and
`stats.errors` 0: the full sequence stayed at `tickErrors` **0**, and the tab finished on 3.9.103
with the core stopped, seated `sit_up`, water true at **(464, 957)**, `__panel.lastTravel()` null and no
`autofish.live` heartbeat left behind.

### Genuine repair reload, end to end (3.9.103, installed copy)

The installed Tampermonkey copy is now **3.9.103** (a fresh tab read `build 3.9.103` from the
header), so a real navigation keeps the build: this pass ran the panel's own repair transaction
rather than an injected script.

Setup: the panel was in `running`, `autoRecover` on. The 2/hour reload gate was spent by the earlier
repairs in this session, so `autofish:reload-guard:v1` was **cleared for the test** (the only state
edited). A fault was injected through the page (`__fish.travelStep` throws; the tick keeps reading
`status()`), which grew `tickErrors` until `maybeAutoReloadPanelError` fired.

| Step | Result |
| :--- | :--- |
| Repair decision | `runRepairReload('panel-error')` → `writeRepairHeartbeat('panel-error')` with `returnSpot:'vivid-swamp-marlins-rear'`, then `location.reload()` |
| Navigation | `performance.timeOrigin` **1796628047970 → 1796628373893** (a real reload) |
| Reloaded page | installed **3.9.103** mounted (`__autofishInstalled: true`); `checkInterrupted()` armed the walk — character at the login screen, not seated, so the seated guard correctly allowed it (`__panel.lastTravel()` `phase:'boot'`, `actions:0` within 0.8 s of the mount) |
| Route | `boot → zoneWait → walkLeft (9 actions) → walkUp (14) → done` in **39.316 s / 16 actions** |
| Seat | `seatState()` **true**, `seatFacing()` **`sit_up`** |
| `face shore` during the pass | **0** — no wrong-facing detour bolted onto the return |

So the returned walk is not blocked by the 3.9.103 seated guard (the guard only sees a character that
is *already* seated), and the walk still lands the character seated.

Not checked live: a seat in another zone — the game offers one portable seat, so "a seat the route
does not own" was reached by moving the seat's own position and facing, not by travelling to another
island.

## Calibrating a new return spot (3.9.102)

The repair walk is data-driven now: a spot is one object in `SPOTS` (`src/travel.js`) and the planner
holds its `walkKey`, `walkSign` and `faceKey` instead of ArrowLeft/ArrowUp (the planner's holds use them;
`F.faceSeat` may borrow that `faceKey` **only while the route is live**, otherwise it walks a direction
ladder and verifies each attempt — see the re-seat section above). The numbers still have to come from
the game, so a second spot or island needs this measurement pass before it is added:

1. Fresh login → Play and record the spawn `(x, y)` and the camera's world-left at the default zoom.
2. World Map → the island tile, and record the exact zone label the map draws (it is the tile's
   accessible name and the `zoneLabel`).
3. Walk one axis toward the water in 400 ms holds, recording `localPlayer.currentPos.x` (or the
   camera left) after each. Fit px/ms over 1–6 s; the measured value for Vivid Swamp is 0.09.
4. Stop on the water band and record the seat `(x, y)`, the animation state (`sit_up`/`sit_right`)
   and `isRaycastHittingWater(50)`. If the correct facing is a different key, that key is the planner's `faceKey`, which the re-seat uses only while that route is running.
5. Record the seat button's exact label (it becomes `seatLabel`) and a short `label`/`menuLabel`.
6. Add the object with its caps (`walkCapMs`, `bootCapMs`, `budgetMs`, …), then run a genuine repair
   reload on that island and confirm `travelState()` reaches `done` with water true and a prompt.

Never guess a spot's numbers from another island: the constants are the measured route, and an
unknown or uncalibrated id is refused rather than walking somewhere approximate.

## Maintenance

Update the route and screenshots when the game's login, map, seat or prompt UI changes. Keep the browser, URL and panel-version fields current; never record a pass for a step that was not observed.
