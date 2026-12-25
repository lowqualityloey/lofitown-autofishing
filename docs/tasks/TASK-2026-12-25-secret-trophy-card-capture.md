# TASK-2026-12-25 — capture Secret trophy cards from live card frames (L2)

<a id="TASK-2026-12-25-secret-trophy-card-capture"></a>

## Identity

- **Record Type**: `Task Record`
- **Record Form**: `Lite`
- **Task ID**: `TASK-2026-12-25-secret-trophy-card-capture`
- **Ceremony Level**: 2 (Controlled) — trophy capture behavior, saved trophy-card data and tests across `autofish.js`, `src/loop.js` and `tests/`; a release is L3 and needs separate owner approval.
- **Work Type**: `Code Work`
- **TDD Enforcement Mode**: `enabled`
  Red → Green → Refactor milestones per Behavior ID (see "TDD intent and execution register"); matches the spec Planning Record's reference proposal.
- **Specification**: `docs/specs/2026-12-25-secret-trophy-card-capture.md`
- **Planning Record Link**: [PLAN-secret-trophy-card-capture](../specs/2026-12-25-secret-trophy-card-capture.md#PLAN-secret-trophy-card-capture)
- **Planning Depth Reference**: `Full`
- **Assumption Record Links**: [ASSUMPTION-secret-trophy-card-capture-001](../specs/2026-12-25-secret-trophy-card-capture.md#ASSUMPTION-secret-trophy-card-capture-001), [ASSUMPTION-secret-trophy-card-capture-002](../specs/2026-12-25-secret-trophy-card-capture.md#ASSUMPTION-secret-trophy-card-capture-002)
- **Owner / Actor**: repository owner / Buffy
- **Execution Scope**: `autofish.js` (card-node presence probe, actor input evidence, trophy frame slot, encoder path, failure reasons, diagnostics ring, additive `captureMeta`), `src/loop.js` (hold-input guard only), `panel.js` (additive `captureMeta` copy), `types.d.ts` (`LoopIo` hooks), `tests/secret-trophy-capture.test.js` (new), `tests/secret-trophy-behavior.test.js` (new), `tests/timing.test.js`, `tests/perf.test.js`, `tests/simulator.test.js`, `tests/gift.test.js`, `tests/trophy-render.test.js`, `tests/key-defer.test.js`, rebuilt `dist/autofish.user.js`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`, `docs/reviews/2026-12-25-secret-trophy-card-capture.md`, this record and a review note. The approved spec is not edited (its digest stays valid). No schema change. Feature work stayed at 3.9.129; the later owner option 1 instruction adds candidate-prep scope: `package.json`, `package-lock.json`, new candidate manifest `docs/releases/3.9.130.json`, new candidate release note `docs/releases/3.9.130.md`, `docs/releases/3.9.129.md` (managed status block removal and archived-manifest link only), archived `docs/releases/archive/3.9.129.json` (moved unchanged from `docs/releases/3.9.129.json`), `README.md` and rebuilt `dist/autofish.user.js`.
- **Approval Boundary**: The owner approves this Task Record before `ready` or `in_progress`. A commit, push, tag, release, version bump or live check that changes page state each needs an explicit owner request. The live next-Secret diagnostic check is read-only and runs with the owner present. The later explicit owner instruction of 2026-12-25 authorizes option 1 (candidate manifest 3.9.130, archive 3.9.129 manifest, version bump, dist rebuild, commit and push to the draft PR branch); merge, tag, release and publish stay excluded.
- **Created**: 2026-12-25 08:00 UTC
- **Base**: commit `dcf26a8` (`chore(promptkit): upgrade PromptKit OS to 2.13.0`), branch `freebuff/2f987c528c6f13123a95fe12`; published version 3.9.129.

## Boundaries

- **Objective**: Secret (and other trophy) catches save a PNG of the actual catch card from a stored card frame, and a future failure names the real cause and the dismissal actor instead of mislabelling the miss as `inner-not-settled`.
- **In Scope**:
  - `autofish.js`: optional card-node presence probe (`cardNodeState`) validated by `everSeen`; `inputEvidence()` AutoFish timestamps plus a passive trusted pointer/Space listener over the whole card-pending window; one-slot full-frame capture after trophy text parses; slot-first encoder path; new failure reasons; bounded diagnostics ring; additive `captureMeta` fields.
  - `src/loop.js`: hold-input guard only — no bubble tap, cast retry or dial press while `F.trophyWaitAt` or `F.trophyRetryPending`.
  - `panel.js`: copy the additive `captureMeta` fields (`frameSource`, `snapshotAgeMs`, `cardNodeSeen`, `cardNodeMismatch`) in `saveTrophyCard`; `types.d.ts`: two optional `LoopIo` hooks (`openInputWindow`, `scanCardNode`).
  - `tests/`: new `tests/secret-trophy-capture.test.js` and `tests/secret-trophy-behavior.test.js`; migrate structural assertions in `tests/timing.test.js`, `tests/perf.test.js`, `tests/simulator.test.js`, `tests/trophy-render.test.js` and `tests/key-defer.test.js`; keep and extend `tests/gift.test.js` and `tests/trophy-render.test.js`.
  - Docs and build: `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md`, `docs/reviews/2026-12-25-secret-trophy-card-capture.md`, `docs/specs/2026-12-25-secret-trophy-card-capture.md` (approved planning-round spec, committed unchanged with the digest preserved; no edit in this run), this record `docs/tasks/TASK-2026-12-25-secret-trophy-card-capture.md` and rebuilt `dist/autofish.user.js`.
  - Candidate prep (owner option 1 instruction, 2026-12-25): create `docs/releases/3.9.130.json` (`status: candidate`) and `docs/releases/3.9.130.md`, move the published 3.9.129 manifest unchanged to `docs/releases/archive/3.9.129.json`, remove the managed status block and point the manifest link in `docs/releases/3.9.129.md` at the archive, bump `package.json` and `package-lock.json` to 3.9.130, rebuild `dist/autofish.user.js`, update `README.md`, `docs/STATE.md`, `AUTOFISH.md`, `docs/README.md`, the review note and this Task Record, then commit and push the draft PR branch. No tag, release, publish or deploy.
- **Explicit Non-Goals**:
  - No release, tag, merge, publish or change to the live game; feature work stayed at 3.9.129, and the later owner option 1 instruction allows only the unreleased 3.9.130 candidate manifest, 3.9.129 manifest archive, version bump, dist rebuild, commit and push to the draft PR branch recorded in Authorization Checkpoints.
  - No multi-frame RGBA ring and no `classifyCardSurface` classifier; no prompt pixel signature.
  - No sampling before trophy text parses; `src/loop.js` gets no canvas access or sampling.
  - No crop geometry from card-node bounds; no capture or reconstruction from the asset atlas; no recovery of dismissed cards.
  - No PNG promised when the card is dismissed before any plausible coloured frame exists.
  - No fix for BrowserOS overlay input delivery or the game's cast-prompt click path; diagnostics record the target only.
  - No IndexedDB version bump or backfill; no viewer, panel, chime, ledger or fish text parser redesign; no change to dial or minigame detection, loss diagnostics or other rarity behaviour beyond the shared snapshot path.
- **Dependencies**: `None` for code work. The live evidence gate (E1) depends on the next Secret catch occurring on the owner's tab while the diagnostic build runs; Assumption Records 001 and 002 stay open until that evidence lands.
- **Risk**: `Medium` — capture-path changes add readback cost on trophy catches, and a wrong card-node probe could block valid captures. Mitigation: the probe is optional and authoritative only after `everSeen` validation; existing pixel gates and thresholds stay; one slot at ≤ 7 Hz only after trophy text; the buffer is at most one canvas crop (~4.1 MB at the live viewport); mismatch fails closed; rollback is a code revert.
- **Verification Condition**: `node --test tests/secret-trophy-capture.test.js tests/timing.test.js tests/perf.test.js tests/simulator.test.js tests/gift.test.js tests/trophy-render.test.js tests/docs.test.js`, full `node --test`, `npm run typecheck`, `node build-userscript.js`, `git diff --check` and `bash .promptkit/scripts/check-doctor.sh` exit 0 during implementation; live next-Secret evidence is recorded separately and is not replaced by unit fixtures.

## Acceptance Criteria

Full wording and evidence: spec §6. Each criterion below is a state at acceptance.

- [x] **AC-01**: A visible settled Secret frame (live metrics: opaque ≈ 1.0, cream ≥ 0.20, Secret gate ≥ 0.02, dark ≥ 0.045, white < 0.25; measured Secret example: opaque 1.0, cream 0.43, white 0.008, dark 0.052) passes the existing gates and produces a PNG of that frame.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `TDD-EXEC-secret-trophy-card-capture-004`; `tests/secret-trophy-behavior.test.js` (settled Secret fixture passes `isCardSettled`/`isCardFramePlausible` and stores a PNG from the slot); `tests/trophy-render.test.js`
- [x] **AC-02**: Once a plausible card frame is in the slot while the validated card node is present, replacing the live canvas before the 450 ms reveal/steady wait ends still produces the PNG from the slot, marked `frameSource: "snapshot"`; the PNG is not the prompt or overlay; no slot sample is taken before trophy text parses or for non-trophy catches.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `tests/secret-trophy-behavior.test.js` (cleared canvas after slot: snapshot PNG, `snapshotAgeMs: 100`, no live read; shared WebGL-style read buffer: owned slot pixels survive a later prompt read; non-trophy and unparsed text do no readback)
- [x] **AC-03**: The measured CAST prompt (opaqueFrac ≈ 0.1427, white ≈ 0.546, cream ≈ 0.547, dark ≈ 0.253) never produces a PNG; with a validated probe and the node seen then gone the failure is `card-dismissed-before-settle`, not `inner-not-settled`; with an unvalidated or unavailable probe the existing gates reject it and the diagnostic records `surfaceAtEnd: 'prompt'`.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `tests/secret-trophy-behavior.test.js` (measured ink rejected by both gates; prompt frame no PNG; validated gone gives `card-dismissed-before-settle`; unvalidated and unavailable give `inner-not-settled` with `surfaceAtEnd: 'prompt'`)
- [x] **AC-04**: When a validated card node is seen during a trophy card's pending window and is destroyed before any usable slot frame, the trophy wait ends within one tick after destruction, no PNG is stored, `captureError` is `card-dismissed-before-settle`, and the diagnostic records node created/last-seen/gone times, snapshot state, AutoFish input timestamps and trusted pointer/Space timestamps. If the card is destroyed before text parses, no trophy record exists; the pending-catch diagnostic and attempt-loss log carry the same timeline (no `captureError`).
  - **Result**: `Pass (unit fixtures; live actor evidence pending E1)`
  - **Evidence**: `tests/secret-trophy-behavior.test.js` (one-tick end, no retry, ring entry with first/last/gone times, inputs, snapshot); `tests/secret-trophy-capture.test.js` (pre-text entry + source wiring of `resolveAttempt`/`lastAttemptLoss`); `tests/simulator.test.js`
- [x] **AC-05**: With a validated node probe, a gift-box/`OPEN!` frame, black overlay, dial frame, white flash and transparent hole never store a PNG; with an unvalidated or unavailable probe the existing pixel gates are unchanged (the old gift-box false positive is not worsened); a slot or canvas frame that exists but fails post-strip returns the encoder reason rather than `card-dismissed-before-settle`.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `tests/secret-trophy-behavior.test.js` (validated probe never-seen frames: no PNG, `no-card-frame`; encoder reason pass-through with a slot; unvalidated/unavailable keep the pixel path); `tests/gift.test.js` passes
- [x] **AC-06**: The card-node probe is optional and never drives crop geometry: with the node present, absent, unvalidated or the probe unavailable, the crop still uses `cardBox`/`lastCardRect`/`cardByShape`, and the card is inside the crop at 1170×874 DPR 1 and a second viewport/DPR fixture. A never-validated or broken probe preserves the pixel path and logs `validated: false`; a validated probe that misses strict card pixels logs `cardNodeMismatch` and fails closed.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `tests/secret-trophy-behavior.test.js` (crop box/crop identical from live and slot at 1170×874 and 1620×1031 with probe up/down; mismatch fail-closed with ink kept, including mismatch with a stored slot: slot dropped, no PNG; `validated: false`/`cardNodeSeen: null/false`); probe contract test in `tests/secret-trophy-capture.test.js`
- [x] **AC-07**: While `F.trophyWaitAt` or `F.trophyRetryPending` is set, the loop emits no bubble tap, cast retry or dial press; a prompt appearing during the hold is not tapped and no Space is sent.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `tests/simulator.test.js` `simulator 7c` + `7`/`7b`; `tests/timing.test.js`; `tests/perf.test.js` pass
- [x] **AC-08**: Existing on-time behaviour is preserved: strict first attempt, 180 ms retry only for a present card's gate miss (or unvalidated/unavailable probe), 2500 ms settle cap, 450 ms reveal wait, steady-frame requirement for static cards and the Billy Bass exception; old structural tests are migrated in the same change.
  - **Result**: `Pass`
  - **Evidence**: `tests/timing.test.js`, `tests/simulator.test.js`, `tests/perf.test.js`, `tests/trophy-render.test.js`, `tests/key-defer.test.js` pass with migrated structural assertions; `tests/trophy-render.test.js` read assertions migrated to one full-canvas read
- [x] **AC-09**: `trophy settle timeout` and `trophy capture failed` events and the diagnostics ring include reason, surface, card-node timeline, input evidence, snapshot source/age and ink; entries stay bounded (≤ 10) and contain no PII; actor evidence covers the whole card-pending window, not only the trophy wait.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `tests/secret-trophy-behavior.test.js` (ring bound copy, contract fields only, no PII; timeout event carries `reason`; timeout and failure entries; pre-text timeline with inputs from before text; completed trophy and non-trophy catches clear the timeline so no stale pre-text entry); `tests/secret-trophy-capture.test.js` (actor window and structural wiring)
- [x] **AC-10**: Only one full-frame slot is held at a time; sampling runs only after trophy text parses, while the validated node is present and the inner frame is plausible, at ≤ 7 Hz in the post-render tick; idle sessions and non-trophy catches do no extra readback; the slot buffer is one canvas-bounded RGBA crop (≤ 4.1 MB at the live 1170×874 viewport) and is cleared at catch end.
  - **Result**: `Pass (unit fixtures)`
  - **Evidence**: `tests/secret-trophy-behavior.test.js` (one slot, 143 ms throttle ≤ 7 Hz, owned pixel copy, no readback before text/for non-trophy, single canvas-bounded crop ≤ 4.1 MB at 1170×874, cleared at end); `tests/perf.test.js` passes

## Task breakdown

Priorities use `#priority/p0`–`#priority/p3`; labels use `area:*` and `type:*`. Each task is sized for 1–4 hours. Local tracking (`tracking: local`): no external issue commands.

- **Reconciliation with spec §8**: slice 1 is listed there with `src/loop.js`; per §4.1 and G-07 the loop holds only the hold-input guard, so slice 1 touches no loop file and the loop change is T6 (slice 3). Slice 3's perf and idempotence check is covered by T6, T7 and M19.

### T1 — Optional card-node presence probe (2–3 h) · `#priority/p1` · `area:frontend`, `type:feature`

- **Behavior**: `BEHAVIOR-secret-trophy-card-capture-001`; slice 1; covers AC-06 and the probe part of AC-10.
- **User story**: As the project owner, I want an optional card-node presence hint so the bot can tell a catch card from the CAST prompt before trusting a frame.
- **Scope**: `autofish.js` `cardNodeState(pixelCard)` → `{ available, everSeen, present, animFrame, childCount, firstSeenAt, lastSeenAt, goneAt }`. It climbs from `FishingManager.castUI.container` to the UI container, looks for a direct child with `zIndex === 11` and a pointer cursor, checks `!destroyed` and visibility, caches the UI container on `F` and revalidates it against the live chain each tick (a destroyed or rebuilt scene is re-walked), and never throws. The probe section is self-contained: it uses only `F`, `now()`, `castGame()` and `fishingManager()`. `everSeen` is set only when the probe matched a real card (pixel card detected at the same time): `pixelCard` is true when this tick's strict pixel-card read passed, and it sets `everSeen` only while the node is present on that same tick. Unset values: `animFrame: -1`, `childCount: 0`, `firstSeenAt`/`lastSeenAt`/`goneAt: 0`; `available: true` means the chain was readable, even with no card node present. A child whose `parent` points at another container is ignored. The contract has no `bounds` field. Window reset: a root change resets the window, and the pending-catch/trophy exit path calls the probe's `resetCardNodeWindow()` helper (timeline values zero; `everSeen` stays session-scoped); the helper is covered in T1 and its use in T3.
- **Invariants**: presence and lifetime hint only; never feeds the crop box; an unvalidated or absent probe leaves the pixel path unchanged; a validated probe with an absent node fails closed with `cardNodeMismatch`; no new dependency; no persistent data; one guarded DOM read per tick only while a trophy is pending.
- **Out of scope**: crop geometry from node bounds; dismissing or retrying cards; changes to `FishingManager`.
- **Gherkin (happy path)**: Given a fake stage chain where the card container is a direct child with `zIndex 11` and a pointer cursor, When `cardNodeState()` runs while the card is up and after it is destroyed, Then `present` is true with `animFrame` and `childCount`, then false with `goneAt` set, and `firstSeenAt`/`lastSeenAt` cover the lifetime.
- **Gherkin (negative / edge)**: Given a wrong container, a missing chain or a throwing getter, When `cardNodeState()` runs, Then it returns `{ available: false, everSeen: false }` and never throws; a hidden, destroyed, wrong-cursor, wrong-zIndex or foreign-parent child is not reported as the card; a present card alone or a pixel-only tick keeps `everSeen: false`; a structural check proves node bounds never enter the crop box.
- **Automated verification command**: `node --test tests/secret-trophy-capture.test.js` and `node --test tests/timing.test.js`

### T2 — Actor input evidence across the card-pending window (2–3 h) · `#priority/p1` · `area:frontend`, `type:feature`

- **Behavior**: `BEHAVIOR-secret-trophy-card-capture-002`; slice 1; covers the inputs part of AC-04 and AC-09.
- **User story**: As the project owner, I want to see whether AutoFish or the player removed a pending card, so the next Secret names the real actor.
- **Scope**: `autofish.js` `inputEvidence()` → `{ lastTapAt, lastSpaceAt, trustedPointerAt, trustedSpaceAt }`. AutoFish `tap()` and `space()` record their own timestamps. One passive capture listener records only `event.isTrusted`, the event type and the time for `pointerdown` and Space `keydown` from the start of a pending catch until it is logged or lost. The listener is removed when the pending catch resolves and at session stop.
- **Invariants**: no key values, text or PII are stored; the listener is passive and removed on every exit; evidence covers the whole card-pending window including before text parses, not only the trophy wait.
- **Out of scope**: changing AutoFish input, BrowserOS overlay delivery or sending new input.
- **Gherkin (happy path)**: Given a pending card window, When a trusted Space keydown and a trusted pointerdown happen before text parses and AutoFish sends a tap during the wait, Then `inputEvidence()` shows the trusted timestamps and AutoFish timestamps from the same window.
- **Gherkin (negative / edge)**: Given untrusted synthetic events, When they fire, Then they do not set trusted timestamps; after catch end, attempt loss or session stop the listener is removed and a second catch shows no stale earlier timestamps; malformed events do not throw.
- **Automated verification command**: `node --test tests/secret-trophy-capture.test.js`

### T3 — Honest failure reasons, bounded diagnostics ring and pre-text timeline (2–3 h) · `#priority/p1` · `area:frontend`, `type:feature`

- **Behavior**: `BEHAVIOR-secret-trophy-card-capture-003`; slice 1; covers AC-03, AC-04 (reasons and diagnostics), AC-05 (reason mapping) and AC-09.
- **User story**: As the project owner, I want a future failure to name its real cause and carry the timeline, so I can fix the cause instead of guessing.
- **Scope**: `autofish.js` failure mapping (`card-dismissed-before-settle`, `no-card-frame`, fail-closed `cardNodeMismatch`; encoder reasons pass through), `surfaceAtEnd: 'prompt'` as a diagnostic field only, a bounded ring (≤ 10 entries) and `exportDiag` with `{ t, species, rarity, reason, phase, surfaceAtEnd, ink, snapshot, cardNode, inputs, promptVisible }`, richer `trophy settle timeout` and `trophy capture failed` events, and a pre-text dismissal timeline referenced by the existing attempt-loss log (no trophy record, no `captureError`).
- **Invariants**: additive only; `autofish:trophies:v1` schema and version stay unchanged; ring ≤ 10 entries with no PII; thresholds unchanged; no `prompt-instead-of-card` error.
- **Out of scope**: new pixel signature, multi-sample ring or classifier; viewer or panel changes.
- **Gherkin (happy path)**: Given a trophy wait whose validated node disappeared after text with no slot, When the wait resolves, Then the record has `card-dismissed-before-settle`, one ring entry holds node timeline, input evidence, snapshot state and ink, and no PNG is stored; given a validated probe that never saw a node, the reason is `no-card-frame`.
- **Gherkin (negative / edge)**: Given the measured CAST prompt ink, When it is read with an unvalidated or unavailable probe, Then no PNG is stored and the diagnostic records `surfaceAtEnd: 'prompt'`; a validated probe that misses strict pixels fails closed with `cardNodeMismatch`; 15 failures leave 10 ring entries; a pre-text dismissal creates no trophy record and the attempt-loss log carries the timeline; `exportDiag` has no PII.
- **Automated verification command**: `node --test tests/secret-trophy-capture.test.js`

### T4 — One-slot frame capture and slot-first encoder (3–4 h) · `#priority/p1` · `area:frontend`, `type:feature`

- **Behavior**: `BEHAVIOR-secret-trophy-card-capture-004`; slice 2; covers AC-01, AC-02, AC-10 and the slot part of AC-05.
- **User story**: As the project owner, I want the bot to keep one real card frame, so a later prompt or canvas clear cannot replace the trophy PNG.
- **Scope**: `autofish.js` `recordCatch` samples one latest full padded crop (same growth as the encoder, up to the canvas edge) after trophy text parses and `isTrophyCatch` is true, when the inner-0.6 read passes `isCardFramePlausible` and either the validated node is present or the pixel path's strict `isCardSettled` passes, at most every 143 ms (≤ 7 Hz). Slot shape: `{ raw, box, canvasW, canvasH, at, settled, nodePresent }`. `captureCardBlob(card, canvasOrSnapshot, cb, opts)` encodes from stored pixels with no live canvas read when a slot exists; with no slot it reads the canvas once into the same frame shape. `captureMeta` gains `frameSource` (`snapshot` or `live`), `snapshotAgeMs`, `cardNodeSeen` and `cardNodeMismatch`. `clearTrophyFrame()` runs on every exit.
- **Invariants**: one slot only; buffer at most one canvas-bounded RGBA crop (≤ 4.1 MB at 1170×874); no readback before trophy text or for non-trophy catches; sampling only in post-render `recordCatch` ticks; thresholds unchanged; additive metadata only.
- **Out of scope**: sampling in the loop; a multi-sample ring; classifier; crop from node bounds.
- **Gherkin (happy path)**: Given a Secret trophy catch whose text parsed and whose plausible coloured frame is in the slot, When the live canvas is cleared or replaced by the prompt or overlay before the wait ends, Then the stored PNG is the card frame with `frameSource: "snapshot"` and `snapshotAgeMs`.
- **Gherkin (negative / edge)**: Given a white-flash frame (opaque ≥ 0.20 but white ≥ 0.25) or a transparent hole, When sampling runs, Then the frame is rejected and never enters the slot; non-trophy catches and pre-text ticks do no readback; the slot is cleared after capture, failure, attempt loss or session stop, and a second catch shows no stale frame; the old gift-box PNG does not pass the validated path; a readback of all zeros is dropped and the last good sample stays; the settled Secret fixture passes the gates (AC-01).
- **Automated verification command**: `node --test tests/secret-trophy-capture.test.js tests/trophy-render.test.js tests/gift.test.js`

### T5 — End the wait on early dismissal; keep retry and pixel fallback (2–3 h) · `#priority/p1` · `area:frontend`, `type:feature`

- **Behavior**: `BEHAVIOR-secret-trophy-card-capture-005`; slice 2; covers AC-03, AC-04, AC-05 and AC-08.
- **User story**: As the project owner, I want an early-dismissed trophy card to fail fast with the right reason, so the bot does not wait 2.5 s on the CAST prompt or store the wrong image.
- **Scope**: `autofish.js` `recordCatch` ends the trophy wait within one tick when the validated node is gone; it uses the slot only if it was sampled while the node was present or passes strict `isCardSettled`; otherwise it stores no PNG and reports the mapped reason. The 180 ms retry runs only for `inner-not-settled` while the card is present, or while the probe is unvalidated or unavailable; a gone validated card never retries. The unvalidated or unavailable probe keeps the existing pixel path; post-strip failures keep the encoder reason; on-time behaviour stays (strict first attempt, 450 ms reveal wait, 2500 ms settle cap, steady frame, Billy Bass exception).
- **Invariants**: thresholds unchanged; no new heuristic; no fallback against the prompt; existing on-time capture semantics preserved.
- **Out of scope**: changing thresholds, the Billy Bass exception, settle cap, retry timing, or dial, minigame and loss logic.
- **Gherkin (happy path)**: Given trophy text parsed and a validated node that was seen and present, When the node is destroyed before any usable slot frame and the next tick runs, Then the wait ends, no PNG is stored and `captureError` is `card-dismissed-before-settle`.
- **Gherkin (negative / edge)**: Given a validated probe that says absent while strict card pixels appear, When the trophy wait resolves, Then the result is `cardNodeMismatch`, it fails closed and keeps pixels for diagnostics; given an unvalidated or unavailable probe, When a gate is missed, Then it still retries once at +180 ms and succeeds if the next frame settles; a card that stays present but never settles still ends at the 2500 ms cap; a settled Secret fixture captures on the strict first attempt; a stored frame that fails post-strip returns the encoder reason.
- **Automated verification command**: `node --test tests/secret-trophy-capture.test.js tests/timing.test.js tests/simulator.test.js`

### T6 — Loop hold-input guard and structural test migration (2–3 h) · `#priority/p1` · `area:frontend`, `type:feature`

- **Behavior**: `BEHAVIOR-secret-trophy-card-capture-006`; slice 3; covers AC-07 and AC-08.
- **User story**: As the project owner, I want the loop to send no input while a trophy card is pending, so AutoFish cannot remove the card it is waiting for.
- **Scope**: `src/loop.js` skips bubble taps, cast retries and dial presses (and Space) while `F.trophyWaitAt` or `F.trophyRetryPending` is set. It adds no public API and no sampling or slot state. Update structural assertions in `tests/timing.test.js`, `tests/perf.test.js` and `tests/simulator.test.js` in the same change; put the hold-guard tests in `tests/simulator.test.js` or `tests/secret-trophy-capture.test.js`.
- **Invariants**: no canvas access in the loop; other loop phases unchanged when no trophy is pending; behavioural assertions stay as strong; the `tests/perf.test.js` budget passes; perf and idempotence checks pass.
- **Out of scope**: changing input paths or dial play; removing cast retry or Space for non-trophy states.
- **Gherkin (happy path)**: Given `F.trophyWaitAt` or `F.trophyRetryPending` is set, When the loop ticks with a prompt visible or a bubble or dial due, Then it emits no bubble tap, cast retry, dial press or Space until the pending trophy resolves.
- **Gherkin (negative / edge)**: Given the hold clears, When the next tick runs, Then the normal loop resumes (bubble tap, cast retry, dial press as before); idle loops and non-trophy catches are unchanged; migrated structural tests still fail if the guard is removed.
- **Automated verification command**: `node --test tests/timing.test.js tests/perf.test.js tests/simulator.test.js`

### T7 — Verification, build and docs (1–2 h) · `#priority/p2` · `area:perf`, `type:test`

- **Behavior**: none (verification and documentation work); slice 4; covers AC-08, AC-09 evidence and the spec §7 verification plan.
- **User story**: As the project owner, I want a clean gate result and updated docs, so the slice can be reviewed and, later, released.
- **Scope**: run focused tests, full `node --test`, typecheck, `node build-userscript.js`, `git diff --check` and `bash .promptkit/scripts/check-doctor.sh`; verify perf and idempotence (spec §8 slice 3); update `AUTOFISH.md`, the spec status, `docs/README.md` and `docs/STATE.md`; record the live next-Secret result (or its pending state) in this record.
- **Invariants**: no test is weakened to gain a pass; the live gate is recorded as observed, never inferred from fixtures; the version stayed 3.9.129 during T1–T7 feature work, and the later owner option 1 candidate prep bumps it to 3.9.130 only as an unreleased candidate.
- **Out of scope**: release, tag, version bump, commit or push.
- **Gherkin (happy path)**: Given all slices are implemented, When the verification commands run, Then focused tests, full suite, typecheck, rebuild, diff check and doctor exit 0, and docs list the new behaviour and metadata.
- **Gherkin (negative / edge)**: Given the next-Secret diagnostic shows AutoFish input removed the card, When the diagnostic is read, Then fix that input path first and record the decision; if trusted user input or no visible card frame caused the removal, keep the honest failure and add no pixel heuristics; if no Secret has occurred, the live gate stays pending, not passed.
- **Automated verification command**: `node --test && npm run typecheck && node build-userscript.js && git diff --check && bash .promptkit/scripts/check-doctor.sh`

## TDD intent and execution register (enabled)

Each Behavior ID has one intent, one Red command and one execution record. Red, Green and Refactor results are entered at their milestones; the command stays the same through all three steps.

<a id="TDD-INTENT-secret-trophy-card-capture-001"></a>
<a id="BEHAVIOR-secret-trophy-card-capture-001"></a>
<a id="TDD-EXEC-secret-trophy-card-capture-001"></a>

- **Intent / Behavior / Execution**: `TDD-INTENT-secret-trophy-card-capture-001` · `BEHAVIOR-secret-trophy-card-capture-001` · `TDD-EXEC-secret-trophy-card-capture-001` (T1).
- **Expected failing assertion (Red)**: `cardNodeState()` returns `present: true` for a fake `zIndex 11` pointer child, `present: false` with `goneAt` after destroy, and `{ available: false, everSeen: false }` with no throw for a wrong or broken chain; the function is missing before Green.
- **Exact runnable command**: `node --test tests/secret-trophy-capture.test.js`
- **Execution status**: `refactored` — Red recorded at M1, Green at M2 and Refactor at M3 on 2026-12-25; all three steps of T1 are recorded.
- **Red result**: observed 7 tests, 0 passed, 7 failed, exit 1; every test stops at `the card-node probe section has stable sentinels` because `cardNodeState` and its sentinels are not in `autofish.js` yet.
- **Green result**: observed 9 tests, 9 passed, 0 failed, exit 0 (`node --test tests/secret-trophy-capture.test.js`): the 7 M1 tests plus 2 M2 hardening tests (a sighting at time zero; `resetCardNodeWindow`), after the probe section was added at `autofish.js` lines 2056–2178 and `dist/autofish.user.js` was rebuilt (1,230,818 bytes).
- **Refactor result**: observed 9 tests, 9 passed, 0 failed, exit 0 (`node --test tests/secret-trophy-capture.test.js`) after folding the no-card fallback into the candidate loop in `cardNodeState`; the probe section is now `autofish.js` lines 2056–2173 and `dist/autofish.user.js` was rebuilt (1,230,662 bytes).

<a id="TDD-INTENT-secret-trophy-card-capture-002"></a>
<a id="BEHAVIOR-secret-trophy-card-capture-002"></a>
<a id="TDD-EXEC-secret-trophy-card-capture-002"></a>

- **Intent / Behavior / Execution**: `TDD-INTENT-secret-trophy-card-capture-002` · `BEHAVIOR-secret-trophy-card-capture-002` · `TDD-EXEC-secret-trophy-card-capture-002` (T2).
- **Expected failing assertion (Red)**: `inputEvidence()` records a trusted Space keydown and trusted pointerdown before text parses plus AutoFish tap and Space timestamps during the trophy wait, ignores untrusted events, and clears the passive listener at catch end; the listener and fields are missing before Green.
- **Exact runnable command**: `node --test tests/secret-trophy-capture.test.js`
- **Execution status**: `green_recorded` — T2 tests and implementation landed in the same pass of the `pk:auto --until pr` run; no separate Red run was captured for T2 (TDD process deviation, disclosed).
- **Red / Green / Refactor result**: not separately captured (`green_recorded` with deviation); actor evidence tests pass in `tests/secret-trophy-capture.test.js`: trusted pointer/Space only inside the window, untrusted/other-key ignored, window reset, listener removal, tap/space recording and source wiring (`noteAutoInput('tap')`/`('space')`, `closeInputWindow`, loopIo, `resolveAttempt` reference).

<a id="TDD-INTENT-secret-trophy-card-capture-003"></a>
<a id="BEHAVIOR-secret-trophy-card-capture-003"></a>
<a id="TDD-EXEC-secret-trophy-card-capture-003"></a>

- **Intent / Behavior / Execution**: `TDD-INTENT-secret-trophy-card-capture-003` · `BEHAVIOR-secret-trophy-card-capture-003` · `TDD-EXEC-secret-trophy-card-capture-003` (T3).
- **Expected failing assertion (Red)**: a validated node seen then gone with no slot stores no PNG with `captureError: "card-dismissed-before-settle"`; a validated probe that never saw a node gives `no-card-frame`; the measured CAST prompt stores no PNG with diagnostic `surfaceAtEnd: "prompt"`; 15 failures leave 10 ring entries; a pre-text dismissal creates no trophy record and the attempt-loss log carries the timeline.
- **Exact runnable command**: `node --test tests/secret-trophy-capture.test.js`
- **Execution status**: `green_recorded` — T3 tests and implementation landed in the same pass of the `pk:auto --until pr` run; no separate Red run was captured for T3 (TDD process deviation, disclosed).
- **Red / Green / Refactor result**: not separately captured (`green_recorded` with deviation); diagnostics tests pass in `tests/secret-trophy-behavior.test.js`: ring bound ≤ 10, contract-only fields and no PII, pre-text entry with timeline/inputs and no trophy record, reason mapping (`card-dismissed-before-settle`, `no-card-frame`, `cardNodeMismatch`), prompt diagnostic `surfaceAtEnd: 'prompt'`.

<a id="TDD-INTENT-secret-trophy-card-capture-004"></a>
<a id="BEHAVIOR-secret-trophy-card-capture-004"></a>
<a id="TDD-EXEC-secret-trophy-card-capture-004"></a>

- **Intent / Behavior / Execution**: `TDD-INTENT-secret-trophy-card-capture-004` · `BEHAVIOR-secret-trophy-card-capture-004` · `TDD-EXEC-secret-trophy-card-capture-004` (T4).
- **Expected failing assertion (Red)**: after a plausible frame is in the slot and the live canvas is replaced by the prompt, capture still returns the card PNG with `captureMeta.frameSource: "snapshot"`; white flash and transparent hole never enter the slot; non-trophy catches do no readback; the slot clears at catch end.
- **Exact runnable command**: `node --test tests/secret-trophy-capture.test.js tests/trophy-render.test.js tests/gift.test.js`
- **Execution status**: `green_recorded` — T4 tests and implementation landed in the same pass of the `pk:auto --until pr` run; no separate Red run was captured for T4 (TDD process deviation, disclosed).
- **Red / Green / Refactor result**: not separately captured (`green_recorded` with deviation); slot and encoder tests pass in `tests/secret-trophy-behavior.test.js` and migrated `tests/trophy-render.test.js`: settled Secret PNG from one slot frame, cleared-canvas snapshot with `frameSource: 'snapshot'` and `snapshotAgeMs`, one read per live encode, ≤ 7 Hz sampling, slot cleared at catch end, no sampling before text or for non-trophy catches, panel `captureMeta` fields.

<a id="TDD-INTENT-secret-trophy-card-capture-005"></a>
<a id="BEHAVIOR-secret-trophy-card-capture-005"></a>
<a id="TDD-EXEC-secret-trophy-card-capture-005"></a>

- **Intent / Behavior / Execution**: `TDD-INTENT-secret-trophy-card-capture-005` · `BEHAVIOR-secret-trophy-card-capture-005` · `TDD-EXEC-secret-trophy-card-capture-005` (T5).
- **Expected failing assertion (Red)**: after text parses, a validated node destroyed before any usable slot frame ends the wait within one tick with `card-dismissed-before-settle` and no retry; a validated probe that is absent while strict card pixels appear fails closed with `cardNodeMismatch`; an unvalidated or unavailable probe still retries once at +180 ms; the settled Secret fixture captures on the first attempt; the 2500 ms cap and Billy Bass exception stay.
- **Exact runnable command**: `node --test tests/secret-trophy-capture.test.js tests/timing.test.js tests/simulator.test.js`
- **Execution status**: `green_recorded` — T5 tests and implementation landed in the same pass of the `pk:auto --until pr` run; no separate Red run was captured for T5 (TDD process deviation, disclosed).
- **Red / Green / Refactor result**: not separately captured (`green_recorded` with deviation); early-dismissal, retry and fallback tests pass in `tests/secret-trophy-behavior.test.js` and `tests/timing.test.js`: one-tick end with `card-dismissed-before-settle`, no retry for a gone validated node, flagged fallback from a plausible slot, mismatch fail-closed, unvalidated/unavailable probe retry and 2500 ms cap, encoder reason pass-through.

<a id="TDD-INTENT-secret-trophy-card-capture-006"></a>
<a id="BEHAVIOR-secret-trophy-card-capture-006"></a>
<a id="TDD-EXEC-secret-trophy-card-capture-006"></a>

- **Intent / Behavior / Execution**: `TDD-INTENT-secret-trophy-card-capture-006` · `BEHAVIOR-secret-trophy-card-capture-006` · `TDD-EXEC-secret-trophy-card-capture-006` (T6).
- **Expected failing assertion (Red)**: a loop tick with `F.trophyWaitAt` or `F.trophyRetryPending` set emits no bubble tap, cast retry, dial press or Space, and normal input resumes after the hold clears; before Green the loop emits the ungated input.
- **Exact runnable command**: `node --test tests/timing.test.js tests/perf.test.js tests/simulator.test.js`
- **Execution status**: `green_recorded` — T6 tests and implementation landed in the same pass of the `pk:auto --until pr` run; no separate Red run was captured for T6 (TDD process deviation, disclosed).
- **Red / Green / Refactor result**: not separately captured (`green_recorded` with deviation); hold-guard test passes in `tests/simulator.test.js` (`simulator 7c`: no bubble tap, Space, dial press or cast retry while `F.trophyWaitAt` or `F.trophyRetryPending` is set; the card branch resumes after the hold) and migrated structural tests in `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/key-defer.test.js` pass.

## Milestones

| # | Behavior | Step | Slice | Covers | Done when |
| :--- | :--- | :--- | :--- | :--- | :--- |
| M1 | BEHAVIOR-secret-trophy-card-capture-001 | Red | 1 | T1, AC-06 | Probe tests are added to `tests/secret-trophy-capture.test.js`; the Red command fails only because `cardNodeState` is missing. |
| M2 | BEHAVIOR-secret-trophy-card-capture-001 | Green | 1 | T1, AC-06 | `cardNodeState()` is implemented in `autofish.js`; the Red command passes. |
| M3 | BEHAVIOR-secret-trophy-card-capture-001 | Refactor | 1 | T1, AC-06 | Probe code is cleaned up and hardening kept; the Red command still passes. |
| M4 | BEHAVIOR-secret-trophy-card-capture-002 | Red | 1 | T2, AC-04, AC-09 | Actor evidence tests are added; the Red command fails only on the missing listener and timestamps. |
| M5 | BEHAVIOR-secret-trophy-card-capture-002 | Green | 1 | T2, AC-04, AC-09 | `inputEvidence()` and the passive listener are implemented; the Red command passes. |
| M6 | BEHAVIOR-secret-trophy-card-capture-002 | Refactor | 1 | T2, AC-04, AC-09 | Cleanup; the Red command still passes. |
| M7 | BEHAVIOR-secret-trophy-card-capture-003 | Red | 1 | T3, AC-03, AC-04, AC-05, AC-09 | Reason mapping, ring and pre-text diagnostic tests are added; the Red command fails only on the missing behaviour. |
| M8 | BEHAVIOR-secret-trophy-card-capture-003 | Green | 1 | T3, AC-03, AC-04, AC-05, AC-09 | Reasons, ring and attempt-loss timeline are implemented; the Red command passes. |
| M9 | BEHAVIOR-secret-trophy-card-capture-003 | Refactor | 1 | T3, AC-03, AC-04, AC-05, AC-09 | Cleanup; the Red command still passes. |
| E1 | Evidence gate | Owner review | 1 to 2 | Assumptions 001 and 002 | If a next-Secret diagnostic exists, read it: AutoFish input removed the card → fix that input path first; otherwise continue. If no Secret occurred, the owner decides to wait or proceed. The decision is recorded here. |
| M10 | BEHAVIOR-secret-trophy-card-capture-004 | Red | 2 | T4, AC-01, AC-02, AC-10 | Slot and encoder tests are added; the Red command fails only on the missing slot. |
| M11 | BEHAVIOR-secret-trophy-card-capture-004 | Green | 2 | T4, AC-01, AC-02, AC-10 | Slot sampling and the slot-first encoder are implemented; the Red command passes. |
| M12 | BEHAVIOR-secret-trophy-card-capture-004 | Refactor | 2 | T4, AC-01, AC-02, AC-10 | Cleanup; the Red command still passes. |
| M13 | BEHAVIOR-secret-trophy-card-capture-005 | Red | 2 | T5, AC-03, AC-04, AC-05, AC-08 | Early-dismissal, retry matrix and fallback tests are added; the Red command fails only on the missing behaviour. |
| M14 | BEHAVIOR-secret-trophy-card-capture-005 | Green | 2 | T5, AC-03, AC-04, AC-05, AC-08 | Stop-on-gone, retry rule and reason pass-through are implemented; the Red command passes. |
| M15 | BEHAVIOR-secret-trophy-card-capture-005 | Refactor | 2 | T5, AC-03, AC-04, AC-05, AC-08 | Cleanup; the Red command still passes. |
| M16 | BEHAVIOR-secret-trophy-card-capture-006 | Red | 3 | T6, AC-07 | Hold-guard tests are added; the Red command fails on the ungated input. |
| M17 | BEHAVIOR-secret-trophy-card-capture-006 | Green | 3 | T6, AC-07, AC-08 | The hold guard is implemented in `src/loop.js`; structural assertions are migrated without weakening behavioural tests; the Red command passes. |
| M18 | BEHAVIOR-secret-trophy-card-capture-006 | Refactor | 3 | T6, AC-07, AC-08 | Cleanup; the Red command still passes. |
| M19 | Verification | Gate | 4 | T7, AC-08, AC-09 | Focused tests, full `node --test`, typecheck, `node build-userscript.js`, `git diff --check` and doctor exit 0; perf and idempotence checked; `AUTOFISH.md`, spec, README and STATE are updated; results are pasted here. |

- **Evidence gate E1 (after M9, Slice 1)**: the first slice alone makes the next Secret diagnosable. Before M10, read any next-Secret diagnostic on record. If AutoFish input caused the card's removal, fix that input path first. If trusted user input or no visible card frame caused it, keep the honest failure and do not add pixel heuristics. Slice 2 still helps only when a coloured card frame was drawn before dismissal.
- **E1 decision (2026-12-25, this run)**: no Secret occurred in the sandbox; no next-Secret diagnostic exists. The live next-Secret gate stays **pending, not passed**. Under the owner's standing `pk:auto --until pr` authorization (`AUTH-secret-trophy-card-capture-20261225`) the run proceeds through T6–T7 to a draft PR with the gate recorded as pending; the decision gate's diagnostic action stays queued for the owner's next live Secret.
- **Live verification**: pending. It needs a Secret catch on the owner's tab while the diagnostic build runs; no Secret occurred during the earlier read-only probe or this run, and the live gate is not claimed from unit fixtures.

### M1 Red — TDD-EXEC-secret-trophy-card-capture-001 (verified 2026-12-25)

- **What changed**: new `tests/secret-trophy-capture.test.js` with 7 tests for `cardNodeState()`: contract keys with no `bounds` key and no crop geometry or `getBounds` use in the probe section; present card with 1 child before text and 9 children after text, `animFrame`, `firstSeenAt`/`lastSeenAt`, then `goneAt` after destroy; hidden, destroyed, wrong-cursor, wrong-zIndex and wrong-parent children rejected; nested `castUI.container` climb; missing chain, wrong container, null game and throwing `castUI`/`parent` getters return `{ available: false, everSeen: false, present: false }` with no throw; `everSeen` set only when the node is present on a strict pixel tick; the card is re-found after a scene rebuild replaces the manager chain. No source file changed.
- **Command**: `node --test tests/secret-trophy-capture.test.js`
- **Observed (Red)**: 7 tests, 0 passed, 7 failed, exit 1. Every failure is the same assertion: `the card-node probe section has stable sentinels` (the probe is not in `autofish.js` yet).
- **Also checked**: `node --check tests/secret-trophy-capture.test.js` exit 0; plan handoff `PLAN-HANDOFF|VALID`, exit 0; `node --test tests/docs.test.js` 4 of 4 passed, `check-doctor.sh` exit 0 and `git diff --check` clean after the record edits.

### M2 Green — TDD-EXEC-secret-trophy-card-capture-001 (verified 2026-12-25)

- **What changed**: `autofish.js` lines 2056–2178 gain the self-contained probe section between the `card node probe` sentinels: `cardNodeState(pixelCard)` (everSeen set from the strict pixel tick while the node is present; cached UI container revalidated against the live chain; ancestor climb with a 64-step guard; direct-child match on `zIndex === 11`, pointer cursor, `!destroyed`, visible and matching `parent`; `animFrame` from the first numeric `currentFrame`; timeline with a once-stamped `goneAt`; a fresh window when the root changes; never throws) plus helpers `cardNodeChild`, `cardNodeAnimFrame` and `resetCardNodeWindow`. One `envelope()` builder owns the return shape, timeline fields hold `null` while unset so a sighting at time zero keeps its first time and still gets a `goneAt`, and the section has no `bounds` key, crop geometry or `getBounds` read. No caller is wired yet (T3–T5). `dist/autofish.user.js` rebuilt with `node build-userscript.js` (1,230,818 bytes). Two hardening tests were added to `tests/secret-trophy-capture.test.js` for the time-zero case and `resetCardNodeWindow` (7 M1 tests → 9 tests).
- **Command**: `node --test tests/secret-trophy-capture.test.js`
- **Observed (Green)**: 9 tests, 9 passed, 0 failed, exit 0.
- **Typecheck**: `tsc --noEmit` exit 0 after adding `@type {any}` on `root` and `node` and JSDoc on the helpers (the first run reported 2 TS2339 errors at the `node.children` read).
- **Also checked**: full `node --test` → 1152 tests, 1148 passed, 2 failed; both failures are `tests/live-evidence.test.js` `w1-a3` tests failing on `git show v3.9.93:src/diagnostics.js` (`fatal: invalid object name 'v3.9.93'`) because this clone has no git tags (`git tag | wc -l` = 0), not caused by this change; the suite's dist-current check passes; `node --test tests/docs.test.js` 4 of 4 passed; `check-doctor.sh` exit 0; `git diff --check` clean.

### M3 Refactor — TDD-EXEC-secret-trophy-card-capture-001 (verified 2026-12-25)

- **What changed**: folded the separate no-card fallback loop in `cardNodeState` into the candidate search loop: the first readable ancestor is the fallback root, and the ancestor that holds the card node wins. No behavior change; the hardening stays (one `envelope()` builder, `null` timeline sentinel for a time-zero sighting, cached root revalidation, 64-step climb guard, `now()` inside the `try` so even a throwing clock cannot escape, no `bounds` key or crop geometry). The probe section is now `autofish.js` lines 2056–2173; no caller is wired yet (T3–T5). `dist/autofish.user.js` rebuilt with `node build-userscript.js` (1,230,662 bytes).
- **Command**: `node --test tests/secret-trophy-capture.test.js`
- **Observed (Refactor)**: 9 tests, 9 passed, 0 failed, exit 0.
- **Also checked**: `tsc --noEmit` exit 0; `node build-userscript.js` exit 0 and the dist file matches `build()`; full `node --test` → 1152 tests, 1148 passed, 2 failed (the same two `tests/live-evidence.test.js` `w1-a3` tests failing on `git show v3.9.93:src/diagnostics.js` because this clone has no git tags; not caused by this change); `node --test tests/docs.test.js` 4 of 4 passed; `check-doctor.sh` exit 0; `git diff --check` clean; `git diff --stat` shows `autofish.js` +119 and `dist/autofish.user.js` +119.

### M4–M18 — T2–T7 implementation evidence (verified 2026-12-25, `pk:auto --until pr`)

- **Process note (disclosed)**: T1 followed Red → Green → Refactor. For T2–T6 of this run the implementation and the behavior tests were written in the same pass (tests were first run green, and two harness/probe issues found by the tests were fixed: the per-tick slot variable initialised from `trophyFrame()` and the `noteAutoInput` stubs in sliced tests). No separate Red run was captured for T2–T6; the TDD register records this deviation. No behavioral assertion was weakened; structural migrations kept their intent.
- **M4–M6 (T2, BEHAVIOR-002)**: `autofish.js` actor section between `actor input evidence` sentinels: `inputEvidence()`, `noteAutoInput(kind)`, passive `window` capture listeners for trusted `pointerdown` and Space `keydown`, `openInputWindow()` (resets four timestamps and the card-node window), `closeInputWindow()` (removes listeners, keeps readable times); `tap()` and `space()` call `noteAutoInput`; `clearPendingWin()`, `F.start` and `F.stop` close the window; `loopIo.openInputWindow` wired from `src/loop.js closeDial` after `F.pendingWin = rec`; `resolveAttempt('lost')` calls `noteAttemptLostDiag()` and carries `trophyDiag` in the attempt-loss log and `F.lastAttemptLoss`. No key values or text are stored.
- **M7–M9 (T3, BEHAVIOR-003)**: helpers block between `trophy capture helpers` sentinels: bounded ring (`TROPHY_DIAG_MAX = 10`) on `F.trophyDiagRing`, `pushTrophyDiag`, `exportDiag` (copy), `F.status().trophyDiag`; entry `{ t, species, rarity, reason, phase, surfaceAtEnd, ink, snapshot, cardNode, inputs, promptVisible }`; `noteAttemptLostDiag` writes one `pre-text`/`card-dismissed-before-settle` entry and clears the slot, with no trophy record; failure mapping `card-dismissed-before-settle` / `no-card-frame` / `cardNodeMismatch` fail-closed; enriched `trophy settle timeout` and `trophy capture failed` events; `cardNodeState(false)` scanned each pending frame from `src/loop.js stepFrame` via `loopIo.scanCardNode`.
- **M10–M12 (T4, BEHAVIOR-004)**: one slot (`F.trophySlot = { raw, box, canvasW, canvasH, at, settled, nodePresent }`) sized by `trophyPadBox`/`trophyGrowth` (the encoder's growth ladder, canvas-clamped), sampled by `sampleTrophyFrame` at most every `TROPHY_SLOT_GAP_MS = 143` ms (≤ 7 Hz) after trophy text parses, when the validated node is present and the inner frame is plausible (else only a settled frame), dropping all-zero reads; `sampleTrophyFrame` and `pickSettledCardSurface` copy readback pixels into an owned `Uint8ClampedArray` so the shared WebGL `glBuf` cannot overwrite a stored slot or diagnostic ink; `clearTrophyFrame()` clears the slot, listener and card-node timeline at capture end, attempt loss, `F.start` and `F.stop` (non-trophy catches clear the timeline too); `captureCardBlob` accepts `opts.slot`, crops/scrubs/encodes from the stored pixels with no live read, or takes one full-canvas `readCanvasPixels` and uses the same in-memory crop path; `captureMeta` adds `frameSource`, `snapshotAgeMs`, `cardNodeSeen`, `cardNodeMismatch`; `panel.js saveTrophyCard` copies the four fields additively; `tests/trophy-render.test.js` reads assertions migrated to one full-canvas read with crop/meta checks kept.
- **M13–M15 (T5, BEHAVIOR-005)**: validated probe rules in `recordCatch`: node present samples a plausible frame; node absent accepts no snapshot; node seen then gone ends the wait within one tick, using a usable slot (`nodePresent` or `settled`; strict when settled, flagged fallback otherwise) or failing closed with the mapped reason and no retry; node never seen this window waits out the cap then `no-card-frame`; strict pixels while validated node absent set `cardNodeMismatch: true` and fail closed while keeping ink in diagnostics; unvalidated/unavailable probe keeps the existing gates, 180 ms retry, cap, steady hold and Billy Bass exception; only `inner-not-settled` maps to the node reason when the node is gone, other encoder reasons pass through.
- **M16–M18 (T6, BEHAVIOR-006)**: `src/loop.js stepFrame` returns before the bubble/gift/cast-retry/dial input branches when `F.trophyWaitAt` is set (the existing frozen branch already holds `F.trophyRetryPending`); the card branch above still logs and dismisses a logged card; `tests/simulator.test.js` adds `simulator 7c`; `types.d.ts LoopIo` adds optional `openInputWindow` and `scanCardNode`; `tests/key-defer.test.js` harness gains `F`/`now` stubs because `space()` now records its time.
- **M19 (T7)**: see Verification Evidence in Evidence and Completion; `AUTOFISH.md`, `docs/README.md`, `docs/STATE.md` and the review note updated; approved spec not edited (digest preserved); live gate E1 recorded pending.
- **Fresh-eyes audit pass (2026-12-25)**: audit found and the run fixed three blockers with regression tests — slot pixels aliased the shared WebGL `glBuf`, mismatch with a usable slot still stored a PNG, and a stale card-node timeline wrote false pre-text entries. Also fixed: timeout event `reason`, 143 ms throttle for ≤ 7 Hz, unused `F.trophySlotAt` removed, timing structural regex migrated with intent kept. Details: `docs/reviews/2026-12-25-secret-trophy-card-capture.md`.

## Execution Policy

- **Mode**: `Gated Mode`
- **Batch Authorization**: `N/A - each milestone ends at a checkpoint`
- **Soft Checkpoint**: around 60 minutes
- **Hard Checkpoint**: at or before 90 minutes
- **Event-Driven Checkpoints**: milestone end, evidence gate E1, scope expansion, handoff, compaction
- **Stop Conditions**: missing approval, failed verification, a blocker, or the owner's stop
- **Host Timer Capability**: none observed; live timing and forced termination are not enforceable

## State and Ownership

- **Execution State**: `awaiting_review`
- **Mapped `pk:tasks` Status**: `Released 3.9.130 (published 2026-12-25)`
- **Active Task Pointer**: `None`
- **Start Time**: `2026-12-25 08:14 UTC`
- **Current Actor**: `Buffy`
- **Next Action**: PR #39 merged into main as `95bd361`; 3.9.130 release approved 2026-12-25 under owner instruction "prepare publish and release" (release task `TASK-2026-12-25-3.9.130-release`; publication in progress); the live next-Secret gate E1 stays pending and is not passed.

### Plan approval (digest-backed handoff)

| Field | Value |
| :--- | :--- |
| `plan_path` | `docs/specs/2026-12-25-secret-trophy-card-capture.md` |
| `plan_sha256` | `53cc3242486cf80bf52a61e14a94108ee753378331cda5dcb9d8e85570511385` |
| `plan_bytes` | `38435` |
| `approver` | `repository owner` |
| `approval_event` | owner reply "Approve the Secret trophy card capture Task Record and start T1: write the failing tests first for BEHAVIOR-secret-trophy-card-capture-001 (the card-node presence probe), per the task record's TDD milestones", 2026-12-25, this session |

Verified read-only on 2026-12-25 08:14 UTC, before any edit, with `bash .promptkit/scripts/validate-plan-handoff.sh --root . --plan docs/specs/2026-12-25-secret-trophy-card-capture.md --sha256 53cc3242486cf80bf52a61e14a94108ee753378331cda5dcb9d8e85570511385 --bytes 38435 --approver "repository owner" --approval-event ...` → `PLAN-HANDOFF|VALID`, exit 0. A digest proves content identity, not authorization. Re-verified read-only on 2026-12-25 in the `pk:auto --until pr` run before code edits: `PLAN-HANDOFF|VALID`, exit 0; the spec is still 38,435 bytes with the same sha256 and was not edited.

### Authorization Checkpoints

<a id="AUTH-secret-trophy-card-capture-20261225"></a>

- **Authorization ID**: `AUTH-secret-trophy-card-capture-20261225` (durable copy of the first `docs/STATE.md` micro-checkpoint).
- **Quoted owner instruction**: "1 Pk:auto until pr" (owner message, 2026-12-25, this session).
- **Workflow / declared boundary**: `.promptkit/workflows/auto.md` literal `pk:auto --until pr` → stop at "draft PR ready for human review"; Turn-1 banner announced in this run.
- **Permitted actions**: finish the frozen task, run tests and checks, local commits, push the feature branch, open a draft PR (`draft: true`).
- **Excluded actions**: merge, tag, release, version bump, publish, deploy, rollback, production data changes.
- **Milestone scope frozen at invocation**: only the uncompleted task in `docs/STATE.md` at run start — `TASK-2026-12-25-secret-trophy-card-capture` (T1–T7 / M1–M19).
- **Git baseline**: `dcf26a8` on branch `freebuff/2f987c528c6f13123a95fe12`; base `main`.
- **Plan digest verification before Phase 3**: recorded below (`PLAN-HANDOFF|VALID`); re-verified read-only on 2026-12-25 before code edits → `PLAN-HANDOFF|VALID`, exit 0; spec unchanged (38,435 bytes, sha256 `53cc3242…`).
- **E1 gate decision under this authorization**: no live Secret occurred; the live next-Secret gate stays **pending, not passed**; the owner's standing `--until pr` instruction authorizes proceeding to a draft PR with that gate recorded honestly.

<a id="AUTH-3.9.130-release-20261225"></a>

- **Authorization ID**: `AUTH-3.9.130-release-20261225` (owner release instruction 2026-12-25, "prepare publish and release", recorded `2026-12-25T17:04:00Z` in `docs/releases/3.9.130-publication-plan.md`).
- **Authorized By**: repository owner; **Recorded**: 2026-12-25; **Actor**: Buffy.
- **Scope**: release commit, tag `v3.9.130`, branch and tag push, source and mirror GitHub releases, stable-URL verification and publication closeout under release task `TASK-2026-12-25-3.9.130-release`; live gate E1 and the carried W1/W2 gates stay waived, not passed, deferred to 3.9.131.
- **Boundary**: 3.9.130 only; no npm publish; tags `v3.9.120`..`v3.9.129` must not move; durable copy in the release Task Record and publication plan.

<a id="AUTH-secret-trophy-card-capture-20261225-candidate-prep"></a>

- **Authorization ID**: `AUTH-secret-trophy-card-capture-20261225-candidate-prep` (owner option 1 instruction, 2026-12-25, this session).
- **Quoted owner instruction**: "Update the Task Record and PR body to record the failed manifest check, its cause, and the 1,247,703-byte build. Then do option 1: prepare the 3.9.130 candidate manifest, archive the 3.9.129 manifest, bump the version, rebuild dist, and push to the draft PR branch."
- **Permitted actions**: update this Task Record and PR #39 body; record the failed manifest check, cause and 1,247,703-byte build; create the 3.9.130 candidate manifest and candidate release note; archive `docs/releases/3.9.129.json` unchanged to `docs/releases/archive/3.9.129.json`; bump `package.json`/`package-lock.json` to 3.9.130; rebuild `dist/autofish.user.js`; project candidate status into the three status owners; commit and push the draft PR branch.
- **Excluded actions**: merge, tag, release, publish, deploy, workflow edits, spec edits, and any edit to the published 3.9.129 manifest content. The live gate E1 remains pending, not passed.
- **E1 gate decision under this authorization**: unchanged — no live Secret occurred; E1 stays **pending, not passed**; no release or publish claim is made.

### Transition History

| Previous State | New State | Timestamp | Actor | Reason | Evidence |
|---|---|---|---|---|---|
| `N/A` | `planned` | 2026-12-25 08:00 UTC | `Buffy` | Created by `pk:tasks` from `PLAN-secret-trophy-card-capture` | this record; `docs/specs/2026-12-25-secret-trophy-card-capture.md` |
| `planned` | `ready` | 2026-12-25 08:14 UTC | repository owner | Owner approved the Task Record and the plan; digest, byte length and approval identity verified | `PLAN-HANDOFF\|VALID`, exit 0 |
| `ready` | `in_progress` | 2026-12-25 08:14 UTC | `Buffy` | Start time, execution scope and active pointer recorded; T1 started | this record |
| `in_progress` | `awaiting_review` | 2026-12-25 | `Buffy` | T2–T7 complete under `AUTH-secret-trophy-card-capture-20261225` (`pk:auto --until pr`); checks green, audit fixes landed, commits pushed and draft PR opened; live gate E1 stays pending | commits `42a8272`, `c2dea42`; draft PR #39 |

## Evidence and Completion

- **Changed Files**:
  - `autofish.js` - card-node probe (T1); actor input evidence section, diagnostics ring and helpers, one-slot frame capture, slot-first encoder with single live read, validated-node wait/stop/retry rules, `captureMeta` fields, status `trophyDiag`, pre-text diagnostic reference in `resolveAttempt` (T2–T6)
  - `src/loop.js` - hold-input guard `if (F.trophyWaitAt) return;` before prompt/cast/dial input; `openInputWindow` call on a new pending win; `scanCardNode` call while awaiting a card (T2, T3, T6)
  - `panel.js` - `saveTrophyCard` copies the four additive `captureMeta` fields
  - `types.d.ts` - optional `LoopIo.openInputWindow` and `LoopIo.scanCardNode`
  - `tests/secret-trophy-capture.test.js` - new: T1 probe tests (9) + T2 actor evidence and wiring tests (2)
  - `tests/secret-trophy-behavior.test.js` - new: T3–T6 behavior and fixture tests (16) over the real probe, actor window, slot helpers, `recordCatch` and encoder
  - `tests/timing.test.js` - sandbox stubs for the new helpers; structural capture-growth assertions migrated to `trophyGrowth`/`frame.canvasW/H` with the same intent
  - `tests/trophy-render.test.js` - read-count assertions migrated to one full-canvas read with crop/meta/edge checks kept
  - `tests/simulator.test.js` - `simulator 7c` hold-guard test
  - `tests/key-defer.test.js` - `space()` slice harness gains `F` and `now` stubs for `noteAutoInput`
  - `dist/autofish.user.js` - rebuilt with `node build-userscript.js` (1,247,703 bytes; 3.9.129 feature-work stamp `58005c54…`, then 3.9.130 candidate stamp `d579375d…`)
  - `package.json`, `package-lock.json` - version bumped 3.9.129 → 3.9.130 for the unreleased candidate
  - `docs/releases/3.9.130.json` - new schema-v2 `candidate` manifest (commit `f05bf36…`, empty asset/mirror/approval fields, `waivers: []`)
  - `docs/releases/3.9.130.md` - new candidate release note with managed status block and failed-manifest-check history
  - `docs/releases/archive/3.9.129.json` - published 3.9.129 manifest moved unchanged from `docs/releases/3.9.129.json`
  - `docs/releases/3.9.129.md` - published note keeps its history; managed status block removed and manifest link points to the archive
  - `README.md` - managed status block projected to candidate 3.9.130 and visible line names the unreleased candidate
  - `AUTOFISH.md` - Status line at 3.9.130 candidate, dated section for the 2026-12-25 Secret trophy card capture change and candidate-prep note
  - `docs/STATE.md` - candidate status block/prose, §2 task bullet, §3 task/candidate links, §8 session row
  - `docs/README.md` - 3.9.130 candidate release note row and updated spec/task/review rows
  - `docs/reviews/2026-12-25-secret-trophy-card-capture.md` - dated review note for this run
  - `docs/tasks/TASK-2026-12-25-secret-trophy-card-capture.md` - this Task Record: authorization checkpoint, T2–T7 evidence, AC results and completion state
  - `docs/specs/2026-12-25-secret-trophy-card-capture.md` - not edited in T2–T7; approved digest preserved (planning-round rows above unchanged)
- **Scope Change Records**: Candidate prep (2026-12-25, owner option 1 instruction quoted under `AUTH-secret-trophy-card-capture-20261225-candidate-prep`): extend the frozen task's record and branch with the unreleased 3.9.130 candidate manifest, unchanged archive of the published 3.9.129 manifest, version bump, rebuilt dist, owner docs projection, PR body update and branch push; no new Task Record or contract, and no release/tag/publish. Earlier scope clarifications under the frozen task: `panel.js` copies the additive `captureMeta` fields; `types.d.ts` adds two optional `LoopIo` hooks; new test files `tests/secret-trophy-behavior.test.js` and the review note; `tests/key-defer.test.js` harness stubs. The approved spec is unchanged.
- **Attribution rewrite (2026-12-25, owner-approved)**: the 9 PR #39 commits on this branch were rewritten to remove the AI attribution footer lines from the commit messages and to set author and committer to the repo owner (Jonell Balanay <itsjonellmb@gmail.com>); every file tree is identical. Old → new SHAs: `678fe77` → `dcf26a8`, `37c2edd` → `42a8272`, `6d2d44e` → `c2dea42`, `24cb59d` → `5e6eb03`, `5458cef` → `a70c58d`, `8ff9a94` → `f05bf36`, `e72dbfa` → `cf47daf`, `abca289` → `568696d`, `25127d6` → `4e3bf0e`. The CI runs cited in this record ran on the pre-rewrite commits with the same trees.
- **Checkpoint Records**: `None`
- **Handoff Records**: `None`
- **Verification Evidence**: Planning round (2026-12-25, this checkout): `node --test tests/docs.test.js` → 4 passed, 0 failed, exit 0; `check-doctor.sh` → exit 0, `docs-drift` OK(10/10), `state-freshness` WARN(near guard) (advisory only; `node scripts/state-archive.js --dry-run` finds nothing eligible); `validate-execution-control.sh` → no diagnostics for this Task ID (24 errors remain on older records); `git diff --check` clean. T1 (2026-12-25): plan handoff `PLAN-HANDOFF|VALID`, exit 0; M1 Red `node --test tests/secret-trophy-capture.test.js` → 7 tests, 0 passed, 7 failed, exit 1 (all stop at the missing probe section sentinel); `node --check tests/secret-trophy-capture.test.js` exit 0; `node --test tests/docs.test.js` 4 of 4 passed, `check-doctor.sh` exit 0 and `git diff --check` clean after the record edits. M2 Green (2026-12-25, after `npm ci --ignore-scripts` installed the lockfile dev dependencies): `node --test tests/secret-trophy-capture.test.js` → 9 tests, 9 passed, 0 failed, exit 0; `node node_modules/typescript/bin/tsc --noEmit` exit 0 (the first run failed twice with TS2339 on the `node.children` read; fixed with `@type {any}` and helper JSDoc, then rerun exit 0); `node build-userscript.js` → wrote `dist/autofish.user.js` (1,230,818 bytes), exit 0; full `node --test` → 1152 tests, 1148 passed, 2 failed, exit 1, both failures in `tests/live-evidence.test.js` (`w1-a3` Option B) from `fatal: invalid object name 'v3.9.93'` because this clone has no git tags (`git tag | wc -l` = 0), unrelated to this change; `node --test tests/docs.test.js` 4 of 4 passed; `check-doctor.sh` exit 0 (`state-freshness` WARN near guard advisory); `git diff --check` clean; `git diff --stat` shows `autofish.js` +124 and `dist/autofish.user.js` +124. M3 Refactor (2026-12-25): `node --test tests/secret-trophy-capture.test.js` → 9 tests, 9 passed, 0 failed, exit 0; `tsc --noEmit` exit 0; `node build-userscript.js` → wrote `dist/autofish.user.js` (1,230,662 bytes), exit 0, and the file matches `build()`; full `node --test` → 1152 tests, 1148 passed, 2 failed (the same two `live-evidence` `w1-a3` failures from the missing git tag), exit 1; `node --test tests/docs.test.js` 4 of 4 passed; `check-doctor.sh` exit 0 (`state-freshness` WARN near guard advisory); `git diff --check` clean; `git diff --stat` shows `autofish.js` +119 and `dist/autofish.user.js` +119.
- **Failed manifest check (PR #39 CI, before candidate prep)**: PR #39 CI `test` failed on commits `5e6eb03` and `f05bf36` (pre-rewrite SHAs `24cb59d` and `8ff9a94`) at step "Manifest matches package.json and the committed build"; `typecheck` passed and `release` was skipped on the pull request. Local `node scripts/check-release-manifest.js` exited 1: `MANIFEST_DRIFT|asset_size_bytes|expected=1247703|found=1225494` and `MANIFEST_DRIFT|asset_sha256|expected=58005c54522039ec30f132561b66548c5e4409a7ba797e3b2361348c5a2c4ca7|found=d01531c71a80c0cb3858407cdcac50ea42870337417ed3e33a0019222fe8c0d5`. Cause: the published 3.9.129 manifest pins the published 3.9.129 release asset (1,225,494 / `d01531c7…`), while the feature work rebuilt dist at the same 3.9.129 version (1,247,703 bytes / `58005c54…`). Feature work and the release bump normally land together; option 1 prepares the 3.9.130 candidate instead of changing the published 3.9.129 manifest.
- **Verification Evidence (T2–T7, 2026-12-25, `pk:auto --until pr`)**: plan handoff re-verified read-only → `PLAN-HANDOFF|VALID`, exit 0; `node node_modules/typescript/bin/tsc --noEmit` exit 0; after the audit fixes: `node --test tests/secret-trophy-capture.test.js tests/secret-trophy-behavior.test.js` → 27 tests, 27 passed, 0 failed, exit 0; focused `node --test tests/timing.test.js tests/trophy-render.test.js tests/secret-trophy-capture.test.js tests/secret-trophy-behavior.test.js tests/simulator.test.js tests/perf.test.js tests/gift.test.js tests/key-defer.test.js` → 260 tests, 260 passed, 0 failed, exit 0; `node build-userscript.js` → 1,247,703 bytes; full `node --test` → 1177 tests, 1176 passed, 1 skipped, 0 failed, exit 0 (after `git fetch --tags origin` fetched the 84 repository tags including `v3.9.93` so the two `tests/live-evidence.test.js` `w1-a3` tests run). `node --test tests/docs.test.js` 4/4 passed; `validate-execution-control.sh --root .` has no diagnostics for this Task ID; `check-doctor.sh` exit 0 (advisory state-freshness warning only); `git diff --check` clean. No live game input and no live Secret occurred; gate E1 stays pending.
- **Verification Evidence (candidate prep, 2026-12-25, owner option 1)**: `bash scripts/validate-release-manifest.sh --root .` → `VALID|MANIFEST=docs/releases/3.9.130.json|STATUS=candidate|OWNERS=3`, exit 0; `node scripts/check-release-manifest.js` → `MANIFEST_CONSISTENT|MANIFEST=docs/releases/3.9.130.json|version=3.9.130|status=candidate|asset=deferred until tagged|mirror=deferred`, exit 0; `A4_REQUIRE_TAGS=1 node --test` → 1177 tests, 1176 pass, 1 skipped, 0 fail, exit 0; `node node_modules/typescript/bin/tsc --noEmit` exit 0; `node --test tests/docs.test.js` 4/4, exit 0; `bash .promptkit/scripts/check-doctor.sh` exit 0; `validate-execution-control.sh --root .` no diagnostics for this Task ID; `node build-userscript.js` → 1,247,703 bytes / `d579375d9d8061e25ae50061ff99813c587bfd93e893dc8de549f330b9021d35`, matches committed `dist/autofish.user.js`; `git diff --check` clean. 3.9.130-stamped build keeps the same 1,247,703-byte size as the 3.9.129-stamped build (different sha256). No live game input; gate E1 stays pending, not passed.
- **Behavior IDs [enabled]**: `BEHAVIOR-secret-trophy-card-capture-001` (T1 probe), `-002` (T2 actor evidence), `-003` (T3 reasons and diagnostics), `-004` (T4 slot and encoder), `-005` (T5 early-dismissal stop, retry and fallback), `-006` (T6 loop hold guard).
- **TDD Intent Register [enabled]**: `TDD-INTENT-secret-trophy-card-capture-001` to `-006`, anchors in "TDD intent and execution register" above.
- **TDD Execution Evidence [enabled]**: `TDD-EXEC-secret-trophy-card-capture-001` is `refactored` (M1 Red, M2 Green, M3 Refactor); `TDD-EXEC-secret-trophy-card-capture-002` to `-006` are `green_recorded` — tests and implementation landed in the same pass of the `--until pr` run and no separate Red run was captured for T2–T6 (TDD process deviation, disclosed; no behavioral assertion was weakened).
- **TDD Exception Verification**: `N/A - Code Work`
- **CI Evidence**: PR #39 `test` job failed on `5e6eb03` and `f05bf36` (pre-rewrite SHAs `24cb59d` and `8ff9a94`; same trees) at "Manifest matches package.json and the committed build" (`MANIFEST_DRIFT` asset_size_bytes/sha256; cause above); `typecheck` passed; `release` skipped on pull requests. CI on candidate-prep commit `cf47daf` (run [`51770448215`](https://github.com/lowqualityloey/lofitown-autofishing/actions/runs/51770448215), run on the pre-rewrite SHA `e72dbfa` with the same tree): `test` success, `typecheck` success, `release` skipped on the pull request. This run replaces the failed `test` run on `f05bf36` (pre-rewrite `8ff9a94`). CI on `568696d` (run [`51811153053`](https://github.com/lowqualityloey/lofitown-autofishing/actions/runs/51811153053), PR #39; run on the pre-rewrite SHA `abca289` with the same tree): `test` success, `typecheck` success, `release` skipped on the pull request. CI on `9222607` (run [`51813913805`](https://github.com/lowqualityloey/lofitown-autofishing/actions/runs/51813913805), PR #39): `test` success, `typecheck` success, `release` skipped on the pull request. CI on head `1bbc376` (run [`51814357737`](https://github.com/lowqualityloey/lofitown-autofishing/actions/runs/51814357737), PR #39): `test` success, `typecheck` success, `release` skipped on the pull request. CI on head `782e624` (run [`51815120528`](https://github.com/lowqualityloey/lofitown-autofishing/actions/runs/51815120528), PR #39): `test` success, `typecheck` success, `release` skipped on the pull request.
- **Review Evidence**: review note `docs/reviews/2026-12-25-secret-trophy-card-capture.md` (fresh-eyes audit after checks; findings and fixes recorded there).
- **Commit Evidence**: `42a8272 feat(capture): store Secret trophy card frame snapshot and fail closed; c2dea42 docs(capture): record Secret trophy card capture task evidence and review; 5e6eb03 docs(capture): record draft PR #39 and commit evidence; a70c58d refactor(capture): share one diagnostics builder in capture path; f05bf36 docs(capture): record builder refactor and 1,247,703-byte build; cf47daf chore(release): prepare 3.9.130 candidate and record manifest check failure; 568696d docs(tasks): record green CI run for 3.9.130 candidate prep; 4e3bf0e docs(tasks): record green CI run for abca289; plus this SHA-reference update commit on draft PR #39`
- **Pull Request Evidence**: `PR #39 - https://github.com/lowqualityloey/lofitown-autofishing/pull/39 (merged 2026-12-25 as 95bd3617b61dedcdc24d3e041e2abc9e804ec761; base main, branch freebuff/2f987c528c6f13123a95fe12; body records failed manifest check, cause, 1,247,703-byte build and 3.9.130 candidate prep; head 292711c CI run 51817244184 green)`
- **Release Evidence**: `3.9.130 published 2026-12-25: manifest docs/releases/3.9.130.json published (release commit a895a7533ed142d5d5d3494bd22c5a4ba23d2462; tag v3.9.130 → a895a75, lightweight, 17:16:50Z; CI run 51820537306 green; source 17:19:24Z, mirror 17:19:38Z, both 1,247,703 / d579375d9d8061e25ae50061ff99813c587bfd93e893dc8de549f330b9021d35; anonymous stable URL HTTP 200 same bytes/hash; fresh-profile check failed to launch in sandbox, not passed); waivers speed-calibration-matrix, field-watch-runbook, secret-trophy-live-capture (E1 pending) waived to 3.9.131, not passed; release task TASK-2026-12-25-3.9.130-release; publication plan EXECUTED; closeout commit c3802c9142e129afbe056e7b87cbf92840d4a507 pushed; final closeout CI run 51822036514 green (test, typecheck, release; doctor --release passed)`
- **Blocker and Resume Condition**: `None`
- **Completion State**: `None - PR #39 merged 95bd361; 3.9.130 published 2026-12-25 (tag v3.9.130 → a895a75; release task TASK-2026-12-25-3.9.130-release); live next-Secret gate E1 pending, waived to 3.9.131 (not passed)`
- **Acceptance Results**: `AC-01 to AC-10 Pass (unit/fixture evidence); live next-Secret gate E1 Pending - not passed; candidate prep valid (candidate manifest VALID, manifest consistent, local gates exit 0); 3.9.130 release approved and published 2026-12-25 under AUTH-3.9.130-release-20261225 (tag v3.9.130 → a895a75; CI 51820537306 green; source/mirror 1,247,703 / d579375d…; stable URL HTTP 200 same bytes/hash; fresh-profile check failed to launch in sandbox, not passed); closeout commit c3802c9142e129afbe056e7b87cbf92840d4a507 pushed; final closeout CI run 51822036514 green (test, typecheck, release)`
- **Changed-File Summary**: `autofish.js` (probe, actor evidence, slot/encoder, reasons, ring), `src/loop.js` (hold guard, window/scan hooks), `panel.js` (`captureMeta` copy), `types.d.ts` (`LoopIo` hooks), `tests/secret-trophy-capture.test.js` and `tests/secret-trophy-behavior.test.js` (new), migrated `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/simulator.test.js`, `tests/key-defer.test.js`, rebuilt `dist/autofish.user.js` (1,247,703 bytes; 3.9.130 stamp `d579375d…`), candidate prep `package.json`, `package-lock.json`, new `docs/releases/3.9.130.json` and `docs/releases/3.9.130.md`, archived `docs/releases/archive/3.9.129.json` (unchanged), `docs/releases/3.9.129.md` (managed block and link only), `README.md`, `AUTOFISH.md`, `docs/STATE.md`, `docs/README.md`, review note and this Task Record; approved spec unchanged.
- **Completion Exception**: `None` for code work; the live next-Secret gate E1 stays pending because no Secret occurred and is not replaced by unit fixtures.
- **Completion Decision and Timestamp**: `2026-12-25 - implementation complete, checks green; PR #39 merged into main as 95bd361; owner option 1 candidate prep complete under AUTH-secret-trophy-card-capture-20261225-candidate-prep; owner release instruction "prepare publish and release" recorded 2026-12-25T17:04:00Z (AUTH-3.9.130-release-20261225), 3.9.130 release approved and published 2026-12-25 under TASK-2026-12-25-3.9.130-release (tag v3.9.130 → a895a75; CI 51820537306 green; source/mirror 1,247,703 / d579375d…; stable URL HTTP 200 same bytes/hash; fresh-profile check failed to launch in sandbox, not passed); live gate E1 pending, waived to 3.9.131, not passed; closeout commit c3802c9 pushed; final closeout CI run 51822036514 green`
