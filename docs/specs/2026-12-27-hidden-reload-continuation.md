# 3.9.136 follow-up — Continue a hidden-tab pause after reload and wait for visibility before Play

- **Status**: implemented, verified by focused tests and live-tested in ego(lite) (2026-12-27; 190/190 focused, full 1292 with 1291 passed and 1 skipped); 3.9.136 candidate, unreleased, draft PR only; base 3.9.135 published 2026-12-27. Installed in Tampermonkey and live-tested: hidden-tab pause → reload while hidden → same-run auto-continue → return walk waits while hidden → first visible tick clicks Play. Full evidence in [TASK-2026-12-27-hidden-reload-continuation.md](../tasks/TASK-2026-12-27-hidden-reload-continuation.md) §6.
- **Ceremony**: L2 (Controlled) — reload continuation in `panel.js` plus the return-walk planner (`src/travel.js`) and adapter (`autofish.js`).
- **Owner instruction (2026-12-27)**: "Allow a run paused because the game tab was hidden to auto-continue after a reload, and make the return walk wait until the tab is visible before clicking Play. Add tests and update the docs and spec."
- **Supersedes**: the `hidden` pause exclusion in [2026-12-09-3.9.109-external-reload-continuation.md](2026-12-09-3.9.109-external-reload-continuation.md) (see its 2026-12-27 amendment). All other paused holds remain excluded.

## Why

An update or external reload often happens while the game tab is in the background (for example, while another tab holds the update page). A hidden tab makes AutoFish pause the run with `phase: 'paused'` and `pauseReason: 'hidden'`, and that pause is written into the saved heartbeat.

On reload, the external reload path accepted only `running` / `waiting` heartbeats (plus the `result-missing` hold). A `hidden` pause fell through to `paused session ended by the reload — start again when ready`, leaving the panel idle at the game's title screen even with `Continue after reload` set to `Auto`.

A second gap appears once such a reload continues: the reloaded hidden tab is on the title screen, and the return walk jumps straight to `clickPlay`. The input guard refuses clicks while the page cannot act, and the walk's boot/play caps can expire before the owner returns to the tab. The walk must wait until the tab is visible before clicking Play.

## Decisions

| Decision | Choice |
| :--- | :--- |
| Hidden pause eligibility | `externalRun()` treats `phase: 'paused'` with `pauseReason: 'hidden'` as an active guard pause, like `result-missing`. It still requires the owning tab id, a fresh heartbeat (15 minutes) and the existing reload proof; Auto continues only on a proven reload in the owning tab. |
| Ask mode | With `Ask`, a hidden-paused heartbeat shows the existing Continue prompt with the extra note `(the game tab was hidden before the reload)`. Legacy Flow fallback also offers a fresh hidden-paused Flow heartbeat. |
| Other pauses | `user`, `focus`, `seat`, `gift`, `cast-stall` and other holds keep the existing `paused session ended by the reload — start again when ready` fallback. Off, stale, other-tab and unverifiable records keep their existing rules. |
| Visibility input | `travelObserve()` reports `visible: fishingVisible()`: true when the tab is visible, or when PiP keeps the game alive; false for a hidden tab without PiP. `visible` omitted in planner calls means visible, keeping existing callers and tests unchanged. |
| Waiting before Play | `Travel.next()` returns `wait` with no action before every step while `o.visible === false`, so it never clicks Play (or any other control) on a hidden tab. When visibility returns, the planner shifts `startedAt`, `stepAt`, `deadline` and any `sceneAt` by the hidden duration, so the hidden wait does not spend `bootCapMs`, `playCapMs` or `budgetMs`. `F.returnToSpot()` stamps the hidden start when arming a route while `fishingVisible()` is false, so a reload hidden with rAF suspended still has a gap to shift on the first visible tick. |
| Return walk scope | Applies to both the fixed Vivid Swamp route and the dynamic last-seat route. PiP keeps `fishingVisible()` true, so PiP users do not stall. |
| Files | `panel.js`, `src/travel.js`, `autofish.js`, `tests/panel.test.js`, `tests/travel.test.js`, `tests/travel-visibility.test.js`, `tests/last-seat.test.js`, `tests/travel-finish.test.js`, `dist/autofish.user.js` (rebuilt), spec/task/docs index/release note/README/AUTOFISH/STATE. No version bump beyond the unreleased 3.9.136 candidate. |

## Failure modes (FMEA)

| Failure | Detection | Mitigation |
| :--- | :--- | :--- |
| Hidden pause reloads while still within `hiddenStopMs` | Heartbeat has `phase: 'paused'`, `pauseReason: 'hidden'` | Auto continues the same run; no reload row; receipt keeps one run. |
| Reload while hidden and owner returns much later | First planner ticks have `visible: false`, the route was armed hidden with rAF suspended, or no tick runs until rAF resumes | Walk waits; `returnToSpot` records the hidden start at arm time and caps shift by the hidden duration; Play is clicked on the first visible tick. |
| Hidden pause replaced by an explicit hold | Heartbeat carries another `pauseReason` | Still refused with the paused-session reload message. |
| Hidden pause from another tab or stale heartbeat | Existing ownership/freshness checks run before phase handling | Left alone or ended honestly under the existing rules. |
| PiP keeps a hidden tab alive | `fishingVisible()` returns true | `visible: true`, walk proceeds; no regression for PiP. |
| Route fails on a tab that never returns | Route stays waiting while hidden | No failure is charged to hidden time; the existing hidden-tab stop limit still protects the run. |

## Acceptance criteria

- **AC-01** With `Continue after reload: Auto`, a proven reload of the owning tab with a fresh `paused`/`hidden` Flow heartbeat continues the same run: same `startedAt`, `fishingMs`, `catchCount`, `todayMs` and mode; phase `running`, `pauseReason` null, no reload row, the return walk is armed, and the receipt records one `external` reload with `continued: true`. **Verified live 2026-12-27**: hidden pause at `startedAt` 1798358182435 / 750 catches / 30,082,625 ms; reload while hidden produced `lastExternalReload {navType:'reload', owned:true, resumed:true, reason:'resumed'}` and the same run stayed running with travel armed.
- **AC-02** With `Ask`, a hidden-paused heartbeat opens the Continue prompt with `(the game tab was hidden before the reload)`; Continue restores the same run and Start fresh posts one row.
- **AC-03** Explicit and other guard pauses (`user`, `focus`, `seat`, `gift`, `cast-stall`, etc.), `Off`, stale heartbeats, other-tab records and unproven navigation types keep their existing behavior.
- **AC-04** The return-walk planner emits only `wait` while `visible === false` and emits no `clickPlay` or other action; after a hidden gap longer than `bootCapMs` and `budgetMs`, the first visible tick can still click Play and the route proceeds normally. **Verified live 2026-12-27**: after 129.0 s hidden (travel elapsed 129,022 ms > 90 s budget; Play button in DOM), travel stayed `boot` with 0 actions; the first visible tick at `lastTickAt` 1798390187762 clicked Play (`actions:1`, `lastAction:'clickPlay'`).
- **AC-05** `travelObserve()` passes `visible: fishingVisible()` so a hidden tab without PiP reads false and a visible tab (or active PiP) reads true.
- **AC-06** Focused tests, typecheck, rebuild (`dist/autofish.user.js` matches `build()`), docs tests, index and `git diff --check` pass; no commit, tag, release or publish unless asked.

## Live verification (2026-12-27, ego(lite), installed Tampermonkey 3.9.136)

- Installed build **1,496,506 bytes / `0720e0dc…`** in Tampermonkey and reloaded `p1` while hidden; `__fish.version` read `3.9.136`.
- Hidden pause: `p1` backgrounded by another active tab → state and heartbeat `paused`/`hidden` (`startedAt` 1798358182435, 750 catches, `fishingMs` 30082625, same tab id).
- Reload while hidden: non-activating CDP `Runtime.evaluate('location.reload()')` on the inactive `p1`; `lastExternalReload {at:1798390031967, navType:'reload', owned:true, resumed:true, reason:'resumed'}`; the same run stayed running and travel armed at `boot` with 0 actions.
- Wait while hidden: at 129.0 s after reload, `document.visibilityState:'hidden'`, `fishingVisible:false`, Play button present in the DOM, state running, travel `boot` with 0 actions and elapsed 129,022 ms (> 90 s budget); no Play click.
- First visible tick: after `Target.activateTarget`, tick `lastTickAt` 1798390187762 ran travel (`phase:'play'`, `actions:1`, `lastAction:'clickPlay'`); the game restored `winter-cottage` by +3.0 s.
- Environment note: after Play, the game's Daily Rewards modal opened and blocked the route's vertical key hold; it was closed manually and the last-seat route re-armed, then completed (`done`, 4 actions, 6,657 ms, `portable-down` at (376.9, 609.5)) with the run running and a fresh heartbeat. Handling that game modal is out of scope for this follow-up.

## Non-goals

- Continuing explicit user, focus, seat, gift or cast-stall holds after a reload.
- Clicking Play or other controls while the page cannot act (`fishingVisible()` false).
- Changing the hidden-tab stop limit, reload storm cap, receipt schema, Discord presence behavior or the 3.9.136 version/release status.
