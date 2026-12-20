# SPEC-2026-12-20 — recover a stuck catch in place instead of reloading (L2)

- **Status**: ACCEPTED 2026-12-20 (AC-01 to AC-10 pass); feature commit `caaf2c9`; shipped in the 3.9.126 approved release candidate. This spec and its task record are unchanged from the approved plan.
- **Ceremony**: L2 (Controlled). The feature makes one opt-in call into the game's own code and touches the core diagnostics, the loop, the panel preference, types, tests and docs. A release is L3 and needs separate owner approval.
- **Task record**: `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.md`
- **Base**: published 3.9.125 (`v3.9.125` → `b3cbafd`); `main` at `b7a3eb1` when this was written.
- **Owner decision**: on 2026-12-20 the owner picked option A of the in-place recovery decision: plan it as an opt-in switch, together with the read-only diagnostics improvements.
- **Trigger**: the live incident of 2026-12-20 (section 10). One winning catch left the game frozen for 23.1 minutes. The bot held its casts and stopped after 10 minutes, and the only way out was a page reload.

## 1. Goals

- **G1 — Opt-in.** A new panel switch, **Recover a stuck catch without reloading**, is off unless the owner turns it on. While it is off, the core never calls game code and today's behaviour is unchanged.
- **G2 — One guarded call.** With the switch on, when the result-missing latch fires and the game's own input lock reads `waiting-for-result`, the core calls the game's no-result handler once: `fishingMgr.onFishingResult(null)`. The game then shows its cast prompt and fishing continues without a reload.
- **G3 — Verified, with fallback.** The call counts as a recovery only if, within 2 seconds, the `waiting-for-result` lock is gone and the cast prompt is visible. Otherwise the latch stays and today's path continues: hold, reload after 60 s when Auto-recover is on, stop after 10 minutes.
- **G4 — Bounded.** At most one call per catch and at most 3 calls in any rolling 60 minutes.
- **G5 — Measured, not inferred.** The latch evidence records what the game reports: its input-lock reasons, `isFishing`, `canCatchFish`, the fish, its rarity and a short challenge id. It also records what started the dial and whether the bot saw the REEL prompt for that catch.
- **G6 — Observable.** A recovery is logged (`in-place unlock`), counted (`stats.inPlaceUnlocks`), shown in the Diagnostics hold text and carried in the run receipt.

## 2. Non-goals

- The switch stays off by default. Turning it on for everyone is a later decision after field use.
- No change to the 8 s latch, the 10-minute stop, the 60 s reload grace or the 2-reloads-per-hour cap. They stay as the fallback.
- No change to how the bot casts, reads prompts, plays the dial or presses.
- No listening on, or recording of, the game's network traffic. Why the server's answer never completed stays open (section 10).
- No new session state and no new session-log row. The pause and the resume are the existing `result-missing` ones.
- No change to the loop's Space cast-retry. It can start a dial for which the bot never saw a REEL prompt (section 10); that is a separate follow-up candidate.
- No version bump, release, tag, commit or push. Reporting the freeze to lofi.town is the owner's action.

## 3. Acceptance criteria

- **AC-01 Off means untouched:** with the switch off or absent, the core never calls `fishingMgr.onFishingResult`, `status().inPlaceRecover` is `false`, and the latch, hold, stop and reload behaviour is the published one.
- **AC-02 Every guard holds:** with the switch on, the core calls the handler only when every guard in section 4.2 holds in the same tick, and at most once per catch. A refused call is logged with its reason and leaves the latch as it was.
- **AC-03 Recovery:** after a verified call the lock reason is gone, the cast prompt is tapped within 1 s of the next tick, the latch clears through the existing cast-prompt path, the session resumes by itself with no reload, and the log shows `in-place unlock` with `heldMs` and `verifyMs`.
- **AC-04 Fallback:** when verification fails, the log shows `in-place unlock failed` with the reason, no second call is made for that catch, and the hold, the 60 s reload and the 10-minute stop run exactly as today.
- **AC-05 Cap:** a fourth call inside 60 minutes is refused and logged as `in-place unlock cap`; the hold continues.
- **AC-06 Evidence:** the latch evidence carries `lock`, `isFishing`, `canCatch`, `fish`, `rarity`, `challenge`, `dialCause` and `sinceReelMs`, each read-only, and `holdEvidenceText` prints them; the receipt carries them through `lastResultMissing`.
- **AC-07 Panel:** the switch sits under **Auto-recover a stuck game**, saves as `inPlaceRecover`, is off when the stored preference has no such key, reaches the core through `F.tune({ inPlaceRecover })` on change and on start, and its tooltip says it calls the game's own no-result handler once per stuck catch.
- **AC-08 Rule text:** the core comment that today ends "The game itself is never touched" states the new rule: the game is never written to, except this one opt-in call under the guards in 4.2. `AUTOFISH.md` documents the switch and the rule.
- **AC-09 Quality gate:** the focused tests and the full suite pass, `npm run typecheck` exits 0, `dist/autofish.user.js` is rebuilt, `git diff --check` is clean, the doctor script exits 0 and the docs test passes with this spec and task indexed.
- **AC-10 Live gate:** section 9 records either a passed gate with its evidence, or `waived, not passed` with the owner's reason.

## 4. Design

### 4.1 What happens, in order

| Step | Where | What happens |
| :--- | :--- | :--- |
| 1 | game | A winning dial ends. The game asks the server for the result and freezes all input with the reason `waiting-for-result`. |
| 2 | core, `src/loop.js` 3b | 8 s after the dial closes with no card and no prompt, the latch fires, as today. Its evidence now also records what the game reports (G5). |
| 3 | core, `src/loop.js`, new step 3c | If the switch is on and every guard in 4.2 holds, the core calls the game's no-result handler once. |
| 4 | game | The handler removes `waiting-for-result` and shows the cast prompt. It makes no server call. |
| 5 | core | For up to 2 s the core re-reads the lock and the prompt and records success or failure (G3). |
| 6 | core, `src/loop.js` step 1 | On success the next tick sees the cast prompt. The existing path clears the latch and taps it. |
| 7 | session | The existing rule resumes the run by itself when the latch is gone (`runningAgain`). No reload. |
| 8 | fallback | On failure, or when a guard refuses, nothing else changes: hold, reload after 60 s if Auto-recover is on, stop after 10 minutes. |

### 4.2 Guards for the call

All of these must hold in the same tick. The first one that fails is the logged reason.

| Guard | Refusal reason |
| :--- | :--- |
| `F.opts.inPlaceRecover === true` | `off` |
| The latch is set, the pending win is `hit` with a known close time, and no card was seen or parsed | `not-latched` |
| No live dial, and no cast or reel prompt on screen this tick | `busy` |
| A live `FishingManager` is in `game.gameObjects` and not destroyed | `no-manager` |
| The game's lock set is readable and contains `waiting-for-result` | `lock-unreadable` or `lock-absent` |
| `fm.isFishing === false` and `fm.canCatchFish === false` | `game-fishing` |
| `typeof fm.onFishingResult === 'function'` | `no-handler` |
| No call was already made for this catch | `already-tried` |
| Fewer than 3 calls in the last 60 minutes | `cap` |

### 4.3 Pieces

- **`src/diagnostics.js`** (pure, no game access): `gameResultLock(fm)` copies the lock reasons or returns `null`; `inPlaceUnlockDue(F, lock, t)` applies 4.2 and returns `{ ok }` or `{ ok: false, why }`; `inPlaceUnlockGate(times, now)` is the rolling cap; `inPlaceUnlockVerified(lock, promptVisible)` applies G3. `createResultMissing.mark` gains the G5 fields.
- **`src/loop.js`**: new step 3c right after the latch. It also stamps `F.lastReelAt` when the prompt it finds is a REEL prompt and keeps `F.lastDialCause.kind`.
- **`autofish.js`**: `loopIo.gameResultLock` and `loopIo.inPlaceUnlock`, the only place that calls the game; `F.opts.inPlaceRecover` (default `false`) accepted by `F.tune`; the new status and export fields; the rule comment (AC-08).
- **`panel.js`**: the saved preference, the switch, `fish().tune({ inPlaceRecover })` on change and on start, and the longer hold text.
- **`types.d.ts`**, the tests in 4.5, `AUTOFISH.md`, and the rebuilt `dist/autofish.user.js`.

### 4.4 Contracts

| Field | Type | Meaning |
| :--- | :--- | :--- |
| `F.opts.inPlaceRecover` | boolean, default `false` | The core's only switch for the call. |
| `F.inPlaceUnlockAttempt` | `{ n, at, reasons } \| null` | The catch number and time of the one call. |
| `F.inPlaceUnlockTimes` | `number[]` | Loop-clock stamps used by the cap. Not persisted: a reload resets it, and the reload cap bounds that case. |
| `F.lastInPlaceUnlock` | `{ n, at, heldMs, verifyMs, ok, why } \| null` | The last outcome, for status and receipt. |
| `ResultMissingEvidence.lock` | `string[] \| null` | The game's lock reasons at the latch, or `null` when unreadable. |
| `ResultMissingEvidence.isFishing`, `.canCatch` | `boolean \| null` | The game's flags at the latch. |
| `ResultMissingEvidence.fish`, `.rarity` | `string \| null` | From `fm.currentFish`, when present. |
| `ResultMissingEvidence.challenge` | `string \| null` | The first 8 characters of `fm.currentChallenge`. |
| `ResultMissingEvidence.dialCause` | `string \| null` | `tap`, `space`, `tap+space`, `unknown` or `none`. `unknown` means no bot press in the 10 s before the dial. |
| `ResultMissingEvidence.sinceReelMs` | `number \| null` | Time since the bot last found a REEL prompt, or `null` if it never did. |
| `stats.inPlaceUnlocks`, `stats.inPlaceUnlockFails` | number | Counters reset with the other stats. |
| panel preference `inPlaceRecover` | boolean | Absent means off. Old builds ignore the key. |

No stored data changes shape. The one new key is optional and additive, so Expand-Contract does not apply.

### 4.5 Test surfaces

- `tests/in-place-recovery.test.js` (new): each pure function, one test per guard, the cap boundary, and the two verification outcomes.
- `tests/simulator.test.js`: a scenario that latches, receives one call from a fake `inPlaceUnlock`, then sees the prompt and clears the latch; and the same scenario with the switch off, where the fake is never called.
- `tests/result-missing.test.js`: the new evidence fields and the source pins for step 3c and the single call site.
- `tests/panel.test.js` and, if the switch needs render coverage, `tests/panel-render.test.js`: the default, the save, the `tune` call and the hold text.

## 5. Failure modes

| Failure | Likelihood / impact | Detection | Mitigation |
| :--- | :--- | :--- | :--- |
| A game deploy renames or removes the handler. | Medium / low | The `no-handler` guard runs every time. | No call; today's path. |
| The result was slow, not lost, and arrives after the call. | Low / low | The card is seen later and counted as today. | The call needs 8 s with no card seen. A late result still shows and is already credited server-side. |
| Another game overlay is open at the same time. | Low / low | The other lock reasons are logged; the prompt check fails. | Verification requires a visible prompt; otherwise fallback. |
| The server is down and every catch sticks. | Medium / low | The cap log line. | 3 calls per hour, then the existing hold, reload and stop limits. |
| The game and server disagree after a call, so no bite comes. | Low / medium | The existing seat and stall watchdogs. | The manual test got a new bite 63.7 s after the cast; the cap bounds exposure. |
| The owner leaves the switch on and forgets. | Low / low | The switch is visible; the receipt shows the count. | Tooltip and receipt line. |

Security, authentication, tenancy and rate limiting on an HTTP surface do not apply: the call passes `null`, runs in the page, and sends nothing anywhere.

## 6. Decisions defaulted for the owner

Each is provisional until the owner accepts or changes it.

| # | Default | If wrong | How to check |
| :--- | :--- | :--- | :--- |
| D1 | The call happens the moment the latch fires (8 s after the dial closes), with no extra wait. | A slow-but-alive result is cut short. | Watch `inPlaceUnlocks` against late cards in the receipt. Raise the delay if late cards show up. |
| D2 | Cap of 3 calls per rolling hour, kept in memory. | A reload resets the count. | The reload cap (2 per hour) still bounds the loop. |
| D3 | A 2 s verification window; success needs the lock gone and the prompt visible. | A slow prompt animation is counted as a failure. | The manual test showed both within one frame; the failure log carries the after-state. |
| D4 | The switch sits under Auto-recover and is off by default. | Owners who want it must find it. | Field use first; default on is a later decision. |
| D5 | No new session-log row; the recovery shows in the core log, the Diagnostics hold text, the receipt and the stats. | The session log omits the event. | Read `logTail` and the receipt. |
| D6 | The live gate emulates the stuck state by taking the tab offline across a win (section 9). | It may not match every real cause. | It reproduces the class "the answer never arrives" on the real game without touching game code. |

## 7. Milestones

TDD Enforcement Mode is `disabled` in the task record, so these are dependency-ordered.

1. **M1 Pure core.** The four functions in `src/diagnostics.js`, the evidence fields, their types and `tests/in-place-recovery.test.js`. No behaviour change.
2. **M2 Loop and wiring.** Step 3c, the two `loopIo` entries, `F.tune`, status and export fields, the rule comment, the simulator scenarios and the source pins.
3. **M3 Panel.** The preference, the switch, the `tune` calls and the hold text, with panel tests.
4. **M4 Docs, build and full gate.** `AUTOFISH.md`, the rebuilt dist, and every command in section 8.
5. **M5 Live gate.** Section 9, with the owner's approval.

## 8. Verification

From Git Bash in the native Windows checkout:

- `node --test tests/in-place-recovery.test.js tests/result-missing.test.js tests/simulator.test.js tests/panel.test.js tests/panel-render.test.js tests/docs.test.js`
- `node --test`
- `npm run typecheck`
- `node build-userscript.js`
- `git diff --check`
- `bash .promptkit/scripts/check-doctor.sh`

## 9. Live gate (owner-approved)

A real stuck catch cannot be ordered on demand, so the gate reproduces its class on the real game:

1. With the owner at the keyboard and the switch on, attach CDP to the game tab.
2. While a dial is running, set the network offline, and keep it offline until 15 s after the win. The game's request cannot reach the server, so no answer comes back and the game freezes itself exactly as in the incident.
3. Expected: the latch at about 8 s, the call, the cast prompt back, the latch cleared, no reload, and `stats.inPlaceUnlocks` at 1.
4. Bring the network back. Expected: the socket reconnects and a bite arrives after the next cast.
5. Record the log lines, `status()` and a screenshot in the task record.

The catch used for the gate is not credited to the account. If the owner declines the gate, the task record states `waived, not passed` with the reason.

## 10. Incident evidence (2026-12-20)

Read from the live game tab and the bot's own state. Times are UTC.

| Time | Event |
| :--- | :--- |
| 00:36:53.7 | The bot taps CAST for attempt 72. |
| 00:37:24.2 | The dial starts. The bot logged no REEL prompt for this catch and its last press was the CAST tap 30.6 s earlier. |
| 00:37:25.6 | The dial closes as a win (5 of 5 presses accepted). |
| 00:37:33.6 | No card and no prompt for 8.0 s: the latch fires. |
| 00:47:34.5 | The bot stops itself after 10 minutes (`result-missing`). |
| 00:53 | Read from the game: the lock set is exactly `waiting-for-result`, the same websocket is delivering world updates, and no card is on screen. |
| 01:00:31.8 | A manual call to `fishingMgr.onFishingResult(null)`: the lock is gone and the cast prompt is back. |
| 01:00:32.4 | One Space press: the game accepts the cast. |
| 01:01:36.0 | A new bite arrives, 63.7 s after the cast. |

Decoded from the live build (minified names kept):

```js
win: ()=>{ … socket.emit("getFishingResult",{result:"success",response:solveFishingChallenge(this.currentChallenge)});
       this.resetFishingAttempt(); this.input.stopInput(!0,"waiting-for-result") }
onFishingResult: e=>{ this.autoResolvingFocusCatch=!1;
  if(!e){ this.input.stopInput(!1,"waiting-for-result"); signal.emit("showCastButton"); return } … }
stopInput:(e,t)=>{ e ? (this.disableInputEvents.add(t), this.movement={x:0,y:0})
                      : (this.disableInputEvents.delete(t), this.isFrozen()&&(…)) }
isFrozen: ()=>this.disableInputEvents.size>0
```

- Only `onFishingResult` removes the lock, and nothing in the game times the wait out.
- No player input clears it: the cast and reel key handlers need their prompts, which are hidden, and the minigame handler needs an active fishing session, which the win ended.
- The browser log held 91 entries and no script error: 90 were refused requests to the local capture address and 1 was a browser notice that was not inspected.
- Not established: why the answer never completed. The network traffic was not recorded, so "the server never answered" and "the client failed to finish" cannot be told apart.
- The bot's event ring keeps 600 lines and `__fish.exportRun()` carries the last 250. What was missing is not log depth but facts: the latch evidence has no lock, REEL or dial-cause fields. G5 adds them.
- The game also starts a dial when Space is released while the REEL prompt shows, and the loop sends a Space cast-retry every 5 s of silence. That is one way a dial can start with the cause `unknown`; a press by hand is the other.
