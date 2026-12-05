# Live testing — lofi.town walkthrough (BrowserOS Neo)

**Status: steps 1–7 verified live on 2026-12-05** (fresh login → Vivid Swamp → shoreline seat → Start, panel 3.9.93); **catches are unproven** — the recorded window ended with 0 catches (see Verification). This is the project's standing live-game procedure. Read it before any in-game verification, and use BrowserOS Neo — not the in-app browser, not a headless harness. The repo's policy is recorded in `PROMPTKIT.md` §5 and `AUTOFISH.md`.

## Scope and preconditions

- Desktop, visible, genuinely uncovered browser window. A covered or hidden window reports `hidden` and the game freezes its own timers (`README.md`, `AUTOFISH.md`), so a hidden pass is not a pass.
- Signed-in `https://app.lofi.town/` session in BrowserOS Neo. Do not handle credentials; if the session is signed out, ask the owner to sign in.
- Panel header reads the version under test (currently `3.9.93`) and the panel is mounted. Confirm with `__fish.version`, `__fish.status()` and `__panel.guard()`.
- Automation may violate the game's terms; the repository says so explicitly. This is the owner's account and the owner's call.
- The bot needs a seat (`needsSeat`). If the character is not seated, the run holds with a seat reason rather than fishing.

## The route

Seven steps, in order. Screenshots 1–7 are the owner's 2026-12-05 captures (app-resized copies; exact original pixels are not preserved); `shore-spot.webp` and `seat-button.webp` are the owner's close-ups of the two places people get wrong.

| # | Screen | Action | Expected result | Reference |
| :-- | :--- | :--- | :--- | :--- |
| 1 | Login | Click **Play**, centred under the lofi.town logo. | Main Town loads; the character and the top icon row appear. | `images/live/walkthrough-1.webp` |
| 2 | Main Town | Click the **map icon** in the top-right icon row (blue/green circular pin, left of the bell; accessibility name `World Map`). | The town map opens over the game. | `images/live/walkthrough-2.webp` |
| 3 | Map | Click the **Vivid Swamp tile itself** — the right-hand island. Hover shows `Vivid Swamp` and a player count (e.g. “5 players here”). At 1118×839 its centre is ≈ `(830, 455)`. The tile's text label is a non-clickable `span`; click the art, not the word. | The Vivid Swamp zone loads (boardwalk, teal water, mushrooms). The top-right **Next Town Key** bar is context only — keys come from spawned gifts and are not needed to fish. | `images/live/walkthrough-3.webp` |
| 4 | Vivid Swamp | Walk left to **Marlin's Kombine**: hold `ArrowLeft` (or `A`) for ~2.5 s, then ~1.9 s more. The camera pans from world x ≈ 624 to ≈ 195 and stops with the van at the left edge and the character at its rear, water above/left and the NPC + flower bush to the right. | The character stands on the grass strip at the rear of the van, on the shoreline. | `images/live/walkthrough-4.webp`, `images/live/shore-spot.webp` |
| 5 | Vivid Swamp | Hold `ArrowUp` for ~1 s. A hold both stands the character and steps it onto the water line; taps shorter than ~0.5 s are ignored. Then click the **portable-seat** button — bottom-left, chair glyph, ≈ `(328, 759)` — or click it via DOM. `__fish.seatState()` returns `true`. | The character sits at the water's edge. Movement locks while seated. | `images/live/walkthrough-5.webp`, `images/live/seat-button.webp` |
| 6 | Vivid Swamp | Wait ~2 s. | A **`CAST!`** bubble appears above the seated character (≈ `(561, 464)` at 1118×839). Seated and fishing-ready. | `images/live/walkthrough-6.webp` |
| 7 | AutoFish panel | If the “flow interrupted — continue or start fresh” banner is up, click **Start fresh**, then **Start** (header `v3.9.93`, `IDLE`). | The panel leaves `IDLE`, `__fish.status().running` is `true`, and `__panel.guard().tickErrors` stays 0. This step does not establish catches; the recorded window had none. | `images/live/walkthrough-7.webp` |

Movement notes: **hold, don't tap** — the game ignores very short holds, so a 200 ms tap looks like “the character won't move”. Sitting locks movement; hold `ArrowUp` to stand again. The character must end on the shoreline tile (feet at the water line): one tile short and the `CAST!` bubble does not appear.

## After Start

Do not click, walk or cast once the bot is running. The bot detects the `CAST!` prompt and plays the dial itself; a trusted click on the prompt is only a recovery when the panel keeps reporting `cast retry` and no dial appears.

## Known hazards

- **Panel controls are outside the page DOM.** `document.querySelectorAll('button')` does not see `Start fresh` / `Continue Flow` / `Start`; use the accessibility snapshot refs (they read as `Start fresh`, `Continue Flow`, `Start`) and click those, or click the panel by coordinates.
- **Agent-overlay click interception.** The BrowserOS agent overlay re-adds over the game, so `document.elementFromPoint` returns `BROWSEROS-AGENT-OVERLAY` and canvas clicks can be eaten. DOM `.click()` works for buttons; a real input-bridge click is required for the game canvas and the `CAST!` prompt.
- **Map label vs tile.** `Vivid Swamp` in the map is a plain `span`; clicking it does nothing. Click the island art at ≈ `(830, 455)` (1118×839).
- **Seat wording.** The step-5 control is the **portable-seat** button (chair glyph, bottom-left), not a chair in the world. `__fish.seatState() === true` is the authoritative check, not the sprite.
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
| 2026-12-05 | Chromium via BrowserOS Neo, 1118×839 (canvas 1118×839) | 3.9.93 | 1–7 observed end to end from a fresh login | 0 in the recorded window (5 dials, 2 losses, presses accepted) | `tickErrors` 0, `zombieRevives` 0 | Timings: 2.5 s + 1.9 s `ArrowLeft` holds moved world x 624 → 381 → 195; 1.0 s `ArrowUp` stood the character on the water line; `seatState()` true after the portable-seat click. Prompt at ≈ `(561, 464)`; the bot tapped it but the synthetic tap did not cast at this viewport, while a trusted click did. Map tile click must be the island art (~830, 455), not the `Vivid Swamp` label. |

## Maintenance

Update the route and screenshots when the game's login, map, seat or prompt UI changes. Keep the browser, URL and panel-version fields current; never record a pass for a step that was not observed.
