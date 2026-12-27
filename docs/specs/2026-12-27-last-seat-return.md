# 3.9.134 — Remember and return to the last fishing seat (any zone)

**Status:** implemented and verified; released in 3.9.134 (published 2026-12-27)
**Ceremony:** L2 (Controlled)
**Date:** 2026-12-27 (NZST; 2026-12-26 UTC)
**Owner instruction:** "i wanted to record/remember to return last seat that depends on player where it fishes last" (following the question "will [it] record last seat in any areas / zone? not just winter cottage? before it reloads the game?").

## Why

The auto-reload return walk currently has one fixed spot, the Vivid Swamp seat (`vivid-swamp-marlins-rear`), and one `Off` choice. The game offers one portable seat that the player can sit on in any fishing place, including a Winter Cottage burrow or another World Map zone. After a repair reload, the character lands in Main Town and the bot walks to Vivid Swamp even when the player last fished somewhere else.

The owner wants the bot to remember where the player last fished and walk back to that seat.

## Decisions

| Decision | Choice |
| :--- | :--- |
| Setting | `Repair return spot` gains `Last seat (automatic)` (`last-seat`). New default for profiles with no saved `returnSpot`. Existing saved `vivid-swamp-marlins-rear` and `''` (Off) stay as stored; the select lists Last seat, Vivid Swamp (Marlin's rear), Off — stay put. |
| Seat record | `{ scene, x, y, face, at }` saved per profile at `autofish.lastseat.v1:<profile>`. `scene` is the game scene name (≤80 chars); `x`/`y` are finite numbers in -1000..10000; `face` is one of `ArrowUp/Down/Left/Right` (missing or invalid becomes `ArrowUp`). |
| Capture | Only when `F.seatState() === true`, `currentSeatId` exists, and x/y are readable. `F.sceneName()` reads `game.currentScene.name`, then a public `currentServerRoomId` without `:`. `F.seatSnapshot()` maps `animationState` `sit_up/down/left/right` to the facing arrow. The panel refreshes the record on each active tick and before heartbeat writes; it writes storage only when scene, face, or x/y (more than 0.5 px) changes. |
| Zone read | The game exposes the current scene (`currentScene.name`); the World Map buttons are DOM buttons with `aria-label` equal to the zone label (`#fast-travel-button-<sceneId>`). Source read from the public app bundle 2026-12-27 (not a live game check). |
| Zone map | `main` → Main Town; `fishing` → Fishing Pier; `vivid-swamp` → Vivid Swamp; `volcanic-beach` → Volcanic Island; `arctic` → Arctic; `evernight-peak` → Evernight Peak. Known non-map scenes get a friendly label with no map shortcut (`winter-cottage` → Winter Cottage, `volcanic-spa-interior` → Volcanic Spa Interior, `vivid-swamp-tree-interior` → Vivid Swamp Tree Interior, `arctic-whale-bar` → John's Whale Bar, `fishing-shop` → Fishing Shop). Unknown scenes use the scene id as the label and have no map shortcut. |
| Return path | If the reloaded page is already in the saved scene, walk directly with no map click. Otherwise, when the scene has a map label: Play → World Map → click the map button for that label → wait for the scene name to equal the saved scene → walk to the saved x/y. When there is no map shortcut and the page is in another scene, fail with a named reason and keep the run; never walk in another zone. |
| Walking | Dynamic route reads `F.playerPos()` x/y every tick. Only the saved-facing axis may stop short: its arrival tolerance is 8 px (stop short or overshoot). The across-facing axis has no stop-short tolerance; it is reached when its error is ≤ 0.5 px or the last hold on it touches or crosses the target line (`walk.crossReached`, recorded when the cross-axis error changes sign), and after that it is never walked again. A blocked across-facing axis (three consecutive no-movement holds) fails the walk with `did not reach the last seat` instead of sitting short; a blocked saved-facing axis still sits when within 8 px and otherwise fails the same way. Axis order puts the facing axis last (horizontal facing: y then x; vertical facing: x then y) so the last move usually sets the facing. Arrow key by sign; hold 80–400 ms scaled at 0.09 px/ms. Three consecutive holds with no movement on an axis mark that axis blocked (any real movement resets that axis's count); the other axis is tried. Both blocked, 18 s walk cap, unreadable position for 10 waits, or a starved frame rate (<8 fps twice) fails the route with a named reason. On arrival it clicks `Sit in a portable seat` directly; the existing sit retry (one 600 ms face nudge), CAST verification, and first-route-only seat guard stay. Dynamic budget 90 s; the fixed Vivid Swamp route keeps its 75 s budget and exact action order. |
| Heartbeats | When the pref is `last-seat`, `liveHeartbeat()` includes `lastSeat` (fresh snapshot or the stored record) and the three reload paths inherit it; on the reloaded page `armReturnSpot()` reads the stored heartbeat's `live.lastSeat` first, then the stored profile record. No extra copy is carried on the `externalRun()` result. The `returnSpot: 'last-seat'` field is still written so the selected mode travels. Off still writes no `returnSpot` and no `lastSeat`. |
| Banners | Dynamic spot label: `last seat in <Zone>`. Success: `back at the last seat in <Zone> · fishing`; failures name the reason. Missing record: `no saved last seat yet — not travelling; sit manually`. Unknown fixed ids keep the existing message. |
| Interfaces | `F.sceneName()`, `F.seatSnapshot()`, `F.returnToSpot(spotId, seat?)`; `Travel.LAST_SEAT`, `Travel.SCENE_LABELS`-backed `sceneLabel(scene)`, `Travel.lastSeatSpot(seat)`, `Travel.start(spotOrId, now)` accepting a built spot. `F.travelState()` keeps the dynamic label after the route finishes. `travelObserve()` adds `playerY` and `scene`; `mapOpen` is true when the target map label span or map button is visible. |
| Files | `src/travel.js`, `autofish.js`, `panel.js`, `tests/travel.test.js`, `tests/last-seat.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js` (if needed), docs and version 3.9.134. |

**Review follow-up (2026-12-27):** the arrival rule was first tightened so only the saved-facing axis kept the 8 px tolerance, then made strict: the 4 px cross-axis tolerance (`walkCrossTolerance`) was removed, the across-facing axis must be reached (0.5 px or a hold that touches/crosses the target line, tracked by `walk.crossReached`/`walk.crossDir`), and a blocked across-facing axis holds up to three times and fails `did not reach the last seat` instead of sitting short. A blocked saved-facing axis may still stop short inside its 8 px tolerance. The blocked-axis count is consecutive (any real movement resets it). The unused `externalRun()` `lastSeat` copy was removed (the reload reads the stored heartbeat's `lastSeat` directly), and duplicate last-seat validation/arming plus two planner helpers were simplified.

## Failure modes (FMEA)

| Failure | Detection | Mitigation |
| :--- | :--- | :--- |
| Scene cannot be read | `F.sceneName()` returns null | Dynamic route waits up to 3 s after the HUD appears, then fails `last seat zone could not be read`; no map click or blind walk. |
| Saved zone is a burrow or other non-map scene and the page is elsewhere | `zoneLabel` null and `scene` differs | Fail `last seat is in <Zone> and cannot be reached from the map`; run continues with the manual seat hold. Same-scene reloads still walk locally. |
| Locked or missing map tile | Map button click misses; scene never matches | `zoneWait` times out at `zoneCapMs` and fails `zone did not open`. |
| Player position unreadable | x/y null for 10 waits | Fail `cannot read the player position`; no blind key holds. |
| Obstacle blocks the straight path | 3 consecutive holds on an axis with <0.75 px movement (movement resets the count) | Mark that axis blocked, try the other; a blocked across-facing axis fails `did not reach the last seat` instead of sitting short, while a blocked saved-facing axis still sits inside its 8 px tolerance; if outside tolerance or both axes are blocked, fail `did not reach the last seat`. |
| No saved seat yet | No valid profile record or heartbeat `lastSeat` | Banner `no saved last seat yet — not travelling; sit manually`; run continues. |
| Two profiles share a browser | Profile suffix in the storage key and live snapshot owner check | The record cannot leak from one profile to another. |
| Old saved pref unknown | `loadPrefs()` validates | Falls back to `last-seat` default; no walk into an unchosen zone. |
| Fixed Vivid Swamp route regression | Existing planner tests assert the exact hold sequence and 75 s budget | Fixed spot path is unchanged; dynamic behavior lives behind `spot.dynamic`. |

## Acceptance criteria

- **AC-01** `F.sceneName()` and `F.seatSnapshot()` read scene, x, y, seat, facing, and reject unseated/unreadable pages (VM tests).
- **AC-02** `Travel.lastSeatSpot(seat)` validates records, maps `fishing|vivid-swamp|volcanic-beach|arctic|evernight-peak|main` to their World Map labels, and labels other scenes (e.g. `winter-cottage`) with no map shortcut.
- **AC-03** Dynamic planner: same-scene route skips the map and walks x/y by sign and short holds, uses the facing axis last, allows the 8 px stop-short tolerance only on the saved-facing axis while the across-facing axis must be reached (0.5 px or a hold crossing the target line), sits, verifies `CAST!`, and reaches `done`; a blocked across-facing axis fails instead of sitting, while a blocked saved-facing axis within 8 px sits; fixed route action order and 75 s budget unchanged.
- **AC-04** Dynamic planner from another scene: opens World Map, clicks the target map button, waits for the saved scene before walking; a wrong scene never gets walked.
- **AC-05** Dynamic planner failures: non-map scene in another zone, scene unreadable, missing map/scene load timeout, unreadable position, blocked across-facing axis, blocked saved-facing axis outside its 8 px tolerance, both axes blocked, 18 s cap, and starved FPS each fail with their named reason.
- **AC-06** Panel: default `last-seat` selects Last seat; stored fixed/Off values stay; the select lists Last seat, Vivid Swamp (Marlin's rear), Off; missing record shows the no-saved-seat banner and arms nothing; valid record arms `returnToSpot('last-seat', seat)` and names `last seat in <Zone>`.
- **AC-07** Heartbeats carry `lastSeat` only for `last-seat` (repair and external paths), and `armReturnSpot()` reads it from the stored heartbeat; Off writes neither `returnSpot` nor `lastSeat`; record is per profile and updated only when changed.
- **AC-08** Focused tests, full suite, typecheck, docs tests, two identical builds, `git diff --check`, and doctor pass. Existing fixed-spot and reload tests stay green.
- **AC-09** Docs: spec, Task Record, `docs/README.md`, release note `docs/releases/3.9.134.md`, `AUTOFISH.md` Status and section, `docs/STATE.md` within guard. Verification: focused 364/364, full 1253 (1252 pass, 1 skipped), typecheck 0, two builds 1,463,115 / `8ac39e7b…`; the owner clicked Update in Ego's Tampermonkey tab (copy updated to 3.9.134) and the short live last-seat return check passed 2026-12-27 (see Task Record); release records and publication are recorded in `TASK-2026-12-27-3.9.134-release.md` (3.9.134 published 2026-12-27).

## Non-goals

- Automatic navigation into Burrows menus or another player's burrow; a burrow return works only when the reloaded page is already in that same scene.
- Pathfinding around walls, furniture, or water; the route walks straight x/y and fails honestly when blocked.
- Calling hidden game APIs to join rooms or change scenes; map travel uses the game's own World Map UI. No in-place recovery change.
- Changing the fixed Vivid Swamp route, detector, thresholds, reload gates, receipt schema or release records.
- Live verification: the earlier follow-up could not run it (the Update click did not register, the update tab closed without installing, and the owner took control of Ego). On 2026-12-27 the owner clicked Update in Ego's Tampermonkey tab; installed 3.9.134 was confirmed on lofi.town and the short live last-seat return check passed: seated in `winter-cottage` at (362.6, 609.6) facing ArrowDown; reload → external resume → route "last seat in Winter Cottage" clicked Play, walked to (363.1, 609.4) (+0.5 px across-facing, 0.2 px short on the saved-facing axis), sat on `portable-down`, CAST prompt, done in 14,057 ms; run continued. The live check covered only the same-scene (winter-cottage) path; the World Map cross-zone path, the non-map failure banner and blocked-axis failures are covered by planner tests only.
