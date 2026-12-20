# Scope Change Record: the live gate reproduces the stuck state by holding back the game's answer

## 1. Identity and Approval Boundary

- **Record Type**: `Scope Change Record`
- **Scope Change ID**: `SCOPE-2026-12-20-TASK-2026-12-20-stuck-catch-in-place-recovery-01`
- **Task ID**: `TASK-2026-12-20-stuck-catch-in-place-recovery`
- **Specification**: `docs/specs/2026-12-20-stuck-catch-in-place-recovery.md`
- **Proposer / Actor**: `ZCode session`, during the owner's live gate
- **Created**: `2026-12-20 04:38 UTC`
- **Approval Boundary**: `Human approval required`. The method is part of the approved spec (section 9 and decision D6), and that file is digest-pinned, so the spec is not edited.

## 2. Proposed Change

- **Reason or Discovery**: At the live gate (2026-12-20 03:51:19 UTC) taking the tab offline did not leave the game waiting for a result. The game locked input with `reconnecting-overlay` and showed its reconnect screen; `waiting-for-result` never appeared. The method of spec section 9 cannot reach the state the feature exists for. Evidence: the "Live gate" section of the Task Record, and `docs/images/live/2026-12-20-stuck-catch-in-place/01-offline-reconnecting-overlay.jpg`.
- **Current Task Value**: Spec section 9 step 2: "While a dial is running, set the network offline, and keep it offline until 15 s after the win." Step 4: network back, the socket reconnects, a bite arrives after the next cast. Decision D6: "The live gate emulates the stuck state by taking the tab offline across a win."
- **Proposed Value**: For one catch, the game's answer is held back in the page. `fishingMgr.onFishingResult` is wrapped so that the first non-null result is ignored once, and the original is put back right after. The game then holds `waiting-for-result` with its socket alive, as in the incident. The network stays on, so step 4 becomes: after the recovery, the next cast gets a bite and the next catch is credited normally. Steps 1, 3 and 5 are unchanged.
- **Affected Objective**: `None`. The objective is unchanged.
- **Affected Files or Artifacts**: `None` in the product. The change is to the test procedure only. It adds this record and the live-gate evidence in the Task Record.
- **Affected Acceptance Criteria**: `AC-10`. Its wording is unchanged (a passed gate with evidence, or `waived, not passed`). What a pass shows in steps 2 and 4 of section 9 changes as above.
- **Affected Dependencies**: `None`
- **New or Changed Non-Goals**: One statement of spec section 9 no longer holds: "The catch used for the gate is not credited to the account." With this method the catch is credited by the server, and the bot does not see its card. The bot itself still captures no network traffic and still makes only its one opt-in call; the wrapper is test instrumentation, made by the agent with the owner's approval.
- **Risk / Estimate Impact**: `Low`. The wrapper sits on one instance for one call and is restored right after the swallowed result. If the game bound the original function when the manager was built, the wrapper is never called and the catch completes normally; the gate would then report that. The catch used is missing from the bot's local catch history. About three minutes of the owner's fishing time.
- **Changed Verification Condition**: `None`. The task's condition stays "every command in spec section 8 exits 0".

## 3. Impact and Disposition

- **Disposition**: `Scope expansion` (a verification method outside the approved spec text)
- **Independent Work Discovered**: Two observations for the owner, outside this task and with no Task Record proposed yet: on 2026-12-20 "Continue after reload: Auto" did not continue the Flow run after two reloads, and the game once showed "disconnected from the server" after a page load.
- **Required Human Confirmation**: `Required`
- **Required New Task Record**: `N/A`
- **Block Until Resolved**: `No` (approved)

## 4. Approval and Evidence

- **Decision**: `Approved`
- **Approver**: `repository owner`
- **Decision Timestamp**: `2026-12-20 04:38 UTC`, when this record was written. The reply arrived after 03:54 UTC.
- **Approval Evidence**: owner reply `a` to the live-gate decision callout ("Type `a` to reproduce the stuck state by holding back the game's answer for one catch"), ZCode session, 2026-12-20.
- **Related Checkpoint**: `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.checkpoint-04.md`. The M5 checkpoint follows.
- **Related Handoff**: `N/A`
- **Branch / Revision**: `main` @ `b7a3eb1`. Nothing is committed.
- **Verification Plan or Result**: Plan: run the gate once with this method in the owner's game tab, and record the log lines, `status()`, screenshots and the outcome in the Task Record. Result: in the "Live gate" section of the Task Record.
- **Blocker and Resume Condition**: `None`

## 5. Resolution

- **Previous Task State**: `in_progress`; M5 paused for this decision.
- **Resulting Task State**: `in_progress`; M5 proceeds with this method.
- **Task Record Updated**: `docs/tasks/TASK-2026-12-20-stuck-catch-in-place-recovery.md` (Scope Change Records line, Next Action, live gate section)
- **New Task / Exception Links**: `None`
- **Changed Scope Summary**: Accepted change: the live gate's method, from an offline tab to holding back the game's answer for one catch.
- **Next Action**: Run the live gate with this method.
- **Recorded By and Timestamp**: `ZCode session`, `2026-12-20 04:38 UTC`
