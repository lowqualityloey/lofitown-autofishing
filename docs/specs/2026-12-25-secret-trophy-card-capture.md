# SPEC-2026-12-25 — capture Secret trophy cards from live card frames (L2)

- **Status**: Draft — revised after `pk:grill` and audit (2026-12-25); Task Record created by `pk:tasks` (2026-12-25, state `planned`); planning only, no production code changed
- **Ceremony**: L2 (Controlled). Capture behavior, saved trophy-card data and tests. A release is L3 and needs separate owner approval.
- **Task record**: [TASK-2026-12-25-secret-trophy-card-capture](../tasks/TASK-2026-12-25-secret-trophy-card-capture.md) — created by `pk:tasks` (2026-12-25; `planned`; TDD Enforcement Mode `enabled`)
- **Owner request**: 2026-12-25: "pk:plan inspect and investigate why it cant capture secret trophy fish cards … plan resolving for future secret fish cards."
- **Live context**: lofi.town open in BrowserOS neo, 1170×874 CSS, DPR 1, AutoFish 3.9.129, profile `default`. Investigation was read-only; temporary page probes were restored at the end.

## Planning Record (PromptKit Adaptation)

<a id="PLAN-secret-trophy-card-capture"></a>

- **Planning Record ID**: `PLAN-secret-trophy-card-capture`
- **Planning Depth**: Full
- **Owner**: Project owner
- **Record Status**: draft — reviewed by `pk:grill` and audit; see §9
- **Local Task Record Link**: [TASK-2026-12-25-secret-trophy-card-capture](../tasks/TASK-2026-12-25-secret-trophy-card-capture.md)

### Planning Inputs

- **Requested Outcome**: Secret trophy catches save a correct PNG of the actual catch card, and a future failure names the real cause (with evidence of who removed the card) instead of mislabelling the miss as `inner-not-settled`.
- **Observable Completion Condition**: A Secret catch with a visible card frame that passes the existing gates yields a trophy record with that PNG and snapshot metadata. If the card leaves after text parses but before any usable frame exists, no PNG is stored and the record/log names the cause, the card-node timeline and the AutoFish/trusted input timestamps. If the card leaves before text parses, the attempt-loss diagnostic carries the same timeline.
- **Scope Boundary**: `autofish.js` trophy capture (card-pending actor timestamps, optional card-node presence probe, one-slot frame snapshot, snapshot encoder), `src/loop.js` hold-input guard only, `tests/`, additive metadata on existing trophy records. No schema version change, no viewer redesign, no release.
- **TDD Enforcement Proposal (Reference Only)**: `enabled` for the snapshot-slot, probe-validation and actor-evidence logic; the canonical Task Record owns `TDD Enforcement Mode`.

### Assumption Records

<a id="ASSUMPTION-secret-trophy-card-capture-001"></a>
- **Assumption ID**: `ASSUMPTION-secret-trophy-card-capture-001`
- **Unanswered Decision**: Which event removes the Red Handfish card before the settle timeout — a user Space/click, a stray AutoFish input, or the card never being on screen during the settle window?
- **Provisional Answer**: The card is gone before any settle completes (timeout ink is the CAST prompt). The exact actor is not proven. The design works without knowing the actor and records enough evidence to identify the actor on the next Secret, across the whole time a card can be pending.
- **Impact if Wrong**: If the card is actually rendered in a place the default box never reads, the card-node presence probe and diagnostic box/ink will show it; the failure becomes a coordinate/readback defect instead of an early dismissal.
- **Validation Action**: On the next Secret, record card-node presence/lifetime, prompt visibility, AutoFish input timestamps, trusted pointer/Space timestamps, and pixel-probe frames across card-pending time; verify the stored PNG or the explicit failure reason.
- **Decision Owner**: Project owner
- **Status**: open
- **Supporting Evidence**: live Red Handfish timeout ink matches the CAST prompt; live probe shows AutoFish's own tap hit the BrowserOS overlay and the card stayed visible. See §1.2 and §1.4.

<a id="ASSUMPTION-secret-trophy-card-capture-002"></a>
- **Assumption ID**: `ASSUMPTION-secret-trophy-card-capture-002`
- **Unanswered Decision**: Can the userscript reach the live UI card container reliably without webpack internals?
- **Provisional Answer**: Maybe. Use it only as an optional presence/lifetime hint, found by climbing from `FishingManager.castUI.container` to the UI container and reading a direct child with `zIndex === 11` / `cursor === 'pointer'`. It never drives the crop box. It is authoritative only after it has matched a real card once this session (`everSeen`); until then, and if the probe is missing or breaks, the existing pixel gates remain in charge.
- **Impact if Wrong**: The probe never validates; the log records `cardNode.available: true, validated: false` and the existing pixel path is unchanged. If a validated probe later disagrees with a strict pixel card, capture fails closed, logs `cardNodeMismatch` and keeps the pixel hypothesis for diagnostics.
- **Validation Action**: Unit tests with a fake stage chain (present → gone, wrong container, broken chain) and live check on the next catch card (present while card is up, gone at idle) before relying on it.
- **Decision Owner**: Project owner
- **Status**: open
- **Supporting Evidence**: live card node read on Eel/other cards (`zIndex 11`, `childCount 1` before text, `9` after text, prompt nodes hidden). Its `bounds` `[333,-13,498,849]` are the padded texture bounds, not the visible card box. See §1.4.

### Technology and Vendor Decision Records

None — no new technology, service, or version is introduced.

---

## 1. Problem and Root-Cause Evidence

### 1.1 Observed failures

Live IndexedDB `autofish:trophies:v1` has **no proven good Secret capture**:

| Record | Species | Result |
| :--- | :--- | :--- |
| `1798171963801:virgo` | Red Handfish (Secret) | `blob: null`, `captureError: "inner-not-settled"` |
| `1798148418086:jl0k3` | Barreleye Fish (Secret) | `blob: null`, `captureError: "inner-not-settled"` |
| `1797869604909:d3zue` (kept) | Red Handfish (Secret) | `blob: null`, `captureError: "inner-not-settled"` |
| `1797899187305:vvnvq` (kept) | Barreleye Fish (Secret) | PNG is a gift box with an `OPEN!` button, not a Secret card |

The most recent failure logged `trophy settle timeout` at `2507 ms` with inner-0.6 ink:

```json
{"opaqueFrac":0.142559,"white":0.54585,"cream":0.54717,"dark":0.25274}
```

The default capture box at 1170×874 is `{x:396,y:184,w:331,h:401}`; its inner 0.6 box is `199×241` at `(462,264)`.

### 1.2 The timeout ink is the game's CAST prompt, not a card

A passive pixel probe on the live UI canvas measured the game's idle **CAST prompt** in the same inner-0.6 box after a normal card was dismissed:

- pixel bbox inside the default box: `168×81` (pop-in `182×88 → 179×86 → 168×81`)
- inner ink: `white ≈ 0.546`, `cream ≈ 0.547`, `dark ≈ 0.253`, `opaqueFrac ≈ 0.1427` (rescaled from the probe's 251-row sample to AutoFish's 241-row sample)

These match the Red Handfish timeout ink to three decimals. Therefore **at timeout the capture box held the CAST prompt — there was no catch card on screen**. The failure is not explained by Secret card colours or dark ink.

For comparison, a live normal card (Trevally, Common) showed the expected sequence: white flash → colored card (`opaque 1`, `white ≈ 0.015`, `cream ≈ 0.33`, `dark ≈ 0.09`) → dismissal → dark closing overlay (~0.25 s) → CAST prompt (~0.9 s after dismissal). The CAST prompt appears only after the card is dismissed and the result's `onComplete` calls `showCastUI()`.

### 1.3 Secret card art and textures are healthy

The game bundle and live renderer were inspected read-only:

- `showFishResultQueue` builds one `AnimatedSprite` from the 25-frame `fish-details-secret/secret` animation, adds it to `uiContainer` at `zIndex 11`, and schedules the fish art/text at `13 / (60 × 0.2) × 1000 = 1083 ms`. It has no auto-dismiss timer; dismissal is pointerdown on the card or `Space` after the same 1083 ms delay.
- Live `GQ("fish-details-secret/secret")` returned all 25 frame names; every texture is in `Assets.cache`.
- Secret frames 13 and 16 come from `ui-journals-1` (pack 1); both render in the live UI renderer.
- Rendering the Secret card offscreen with the live UI renderer at 3× stage scale produced the same final frame as Epic (`bbox (26,84)-(139,214)`, 14,474 opaque pixels).
- Compositing the settled Secret final frame at the live default box gives inner-0.6 metrics `opaqueFrac 1.0`, `cream 0.43`, `white 0.008`, `dark 0.0519`. This passes `isCardSettled` with the existing Secret `minCream: 0.02`.
- Frames 1–13 are white flash; colour starts at frame 14, at about the same point as the text and Space listener (~1083 ms). Sampling before text only sees white flash and `isCardFramePlausible` rejects it.

### 1.4 Why the pipeline loses the card

`recordCatch` polls `pickSettledCardSurface` during `trophy-wait`, but **does not keep the pixels**. It stores `cardSurface = uiCanvas` (a canvas reference) and only calls `captureCardBlob` after the 450 ms reveal wait, the 180 ms steady frame, and one retry window. `captureCardBlob` then **re-reads the live canvas**. If the card leaves the screen at any point before that read — user click/Space, stray input, game flow, or window/scene change — the read lands on the CAST prompt, dial, or closing overlay and fails with `inner-not-settled`. For the Red Handfish, the timeout fired with the CAST prompt already up, so the card was gone **before any settle completed**, not just before the encoder read.

A second gap is **positive identity**. Text fallback forces `F.lastCardRect` to the fixed default box; nothing proves the sampled pixels belong to the fish card. The old kept gift-box PNG proves a large non-card UI can pass the fallback gates. `isCardFramePlausible` (opaque ≥ 0.20, white < 0.25) rejects the CAST prompt here but is not a card identity check.

A third gap is **diagnostics**. `trophy settle timeout` logs only ink ratios, so "card gone / prompt visible" is recorded and discussed as "Secret card did not settle". At probe time `stats.cardTextFallbacks = 581` versus `stats.cards = 163`.

Live card-node observation (normal Eel catch and later cards):

- the card container exists on the UI stage as `zIndex 11`, `cursor: "pointer"`, scale 1, alpha 1; it has 1 child before text and 9 after text; cast/reel/fishing prompt nodes are hidden while it is present;
- its `getBounds()` `[333,-13,498,849]` at 3× stage scale is the **full padded texture**, centre `(582, 411.5)`, while the visible card is centred near `(585, 437)`. **Node bounds are not a capture box.**
- AutoFish's own card tap during the Eel catch sent `pointerdown` at `(562, 385)` to `BROWSEROS-AGENT-OVERLAY`; the card node stayed visible at least 400 ms afterward (frames 13→18) while `F.cardWait` had already cleared. So AutoFish's synthetic tap cannot be assumed to dismiss the card, and the actor that removes a given card is not proven. The card left later while AutoFish was sending cast retries/Space and the user was active; the probe did not attribute that removal.

## 2. Goals

- **G1 — Keep one real card frame, not a canvas reference.** After a trophy catch text is parsed (rarity known), copy a single latest full-card frame when the card is plausibly present. Encode the trophy PNG from that stored frame so a later prompt/overlay/canvas clear cannot replace it. No pre-text sampling.
- **G2 — Require a real card when the game exposes one.** When the optional card-node probe is validated (it has matched a real card once this session), accept only frames sampled while the card node existed. Never store the CAST/REEL prompt, dial, closing overlay, gift box or white flash. If the probe is unavailable or unvalidated, keep the existing pixel gates as the fallback.
- **G3 — Handle early dismissal honestly.** If the validated card node disappears after trophy text parses and before any usable frame, end the wait within one tick, store no PNG, and report `card-dismissed-before-settle` with the timeline instead of a 2.5 s timeout on the prompt. If it disappears before text parses, there is no trophy record; the attempt-loss diagnostic carries the timeline.
- **G4 — Identify the dismissal actor.** Record card-node lifetime, AutoFish's own input timestamps, and trusted pointer/Space timestamps across the whole card-pending window. Do not assume AutoFish's taps landed.
- **G5 — Make future failures diagnosable.** Telemetry records surface state, snapshot state, card-node timeline and input evidence, with additive metadata only.

## 3. Non-Goals

- No release, tag, push, version bump, or changes to the live game.
- **No multi-frame RGBA ring and no new pixel-classifier taxonomy.** A single latest frame slot plus the existing gates replaces both (see §9).
- **No sampling before text parse.** The loop is a headless state machine with no canvas access; it does not own the slot. Early sampling sees only white flash and would add full-frame reads to every catch.
- **No crop geometry derived from the card-node bounds.** The node is a presence/identity hint only.
- No capture/reconstruction of the card from the asset atlas; only frames the game actually rendered.
- **No promised PNG when the card is dismissed before any plausible colored frame exists** (for example during the white flash, before its 1083 ms text/Space point). The honest failure plus actor evidence is the result for that case.
- No fix for BrowserOS overlay input delivery or the game's cast-prompt click path; diagnostics record the overlay target only.
- No IndexedDB version bump, store rename, or backfill. New record/meta fields are optional and additive.
- No redesign of the trophy viewer, panel, chime, ledger, or fish text parser; no change to dial/minigame detection, loss diagnostics, or other rarity behaviour beyond the shared snapshot path.
- No attempt to recover a card after it has been dismissed; no replay of the catch.

## 4. Design and Contracts

### 4.1 Components and seams

| Component | Public seam | Internal complexity |
| :--- | :--- | :--- |
| **UI card-node presence probe** (`autofish.js`, optional) | `cardNodeState()` → `{ available, everSeen, present, animFrame, childCount, firstSeenAt, lastSeenAt, goneAt }` | Climbs from `FishingManager.castUI.container` to the UI container, looks for a direct child with `zIndex 11` / pointer cursor, validates `!destroyed` and visibility. `everSeen` is set only when the probe matched a real card (pixel card detected at the same time); until then it cannot block the pixel path. Caches the root; never throws. `firstSeenAt`/`lastSeenAt`/`goneAt` are for the current card-pending window. Never used for crop geometry. |
| **Trophy frame slot** (`autofish.js`, owned by `recordCatch`) | `sampleTrophyFrame(at)`, `trophyFrame()`, `clearTrophyFrame()` | One slot, private to `autofish.js`: copies one full padded card crop while a trophy is pending, the inner frame passes `isCardFramePlausible`, and the validated probe says the card node is present (otherwise only a settled frame is sampled on the pixel path). Throttled to ≤ 7 Hz. No ring, no extra classifier. |
| **Capture encoder** (`autofish.js`) | `captureCardBlob(card, canvasOrSnapshot, cb, opts)` | One encode path. When a slot exists it scrubs/encodes from the stored pixels with **no live canvas read**. When no slot exists, the existing canvas argument is read **once** into the same frame shape at call time and then follows the same path. |
| **Loop hold guard** (`src/loop.js`) | No new public API; no sampling or slot state | While `F.trophyWaitAt` or `F.trophyRetryPending`, skip bubble taps, cast retries and dial presses. |
| **Actor timestamps** (`autofish.js`) | `inputEvidence()` → `{ lastTapAt, lastSpaceAt, trustedPointerAt, trustedSpaceAt }` | Tracks AutoFish's own `tap()`/`space()` calls. A passive capture listener records only `event.isTrusted`, type and time for `pointerdown` and Space `keydown` while a catch card is pending (from `awaitingCard`/pending win start until logged or attempt lost). No keys or text; removed when the pending catch resolves. |

No `classifyCardSurface` function and no prompt pixel-signature rule. Existing `isCardSettled`, `isCardFramePlausible`, `cardShapeOk`, `cardFrameSteady`, `cardByShape` remain the colour/shape authority.

### 4.2 Capture lifecycle (owner: `recordCatch` in `autofish.js`)

1. `recordCatch` runs on each tick the loop finds a card. It returns `'pending'` until text parses. **Sampling starts only after text parses and `isTrophyCatch` is true** (Secret/Epic/Legendary/event/shiny/golden); non-trophy catches never sample.
2. On each trophy tick, if the inner-0.6 read of the current box passes `isCardFramePlausible`, copy the full padded card region (the same box growth the encoder uses, up to the canvas edge) into the slot, replacing the older sample, at most every ~140 ms:
   - validated probe and node present → sample is allowed;
   - validated probe and node absent → no sample; leave sampling (the wait ends on node gone, or the cap handles the rest);
   - probe available but never validated, or probe unavailable → sample only when `isCardSettled` passes.
   The slot stores **only pixels** (no canvas reference) with `{ raw, box, canvasW, canvasH, at, settled, nodePresent }`. Memory cap: one full crop buffer, up to the full canvas RGBA (at 1170×874 the padded growth box is roughly 760×874–960×874, about 3–4 MB; worst case 1170×874×4 = 4.1 MB).
3. Existing wait rules stay: `isCardSettled` + `cardFrameSteady` + `trophyAnimMs` (450 ms) and the `trophySettleMs` (2500 ms) cap. When the wait completes:
   - a slot exists → encode from the slot (no live read);
   - no slot → the encoder reads the canvas once into the same frame shape (legacy/pixel-only path);
   - the validated probe says the node is gone → end the wait immediately. Use the slot only if it was sampled while the node was present (or passes strict `isCardSettled`); otherwise no PNG with the mapped reason. Do not retry against the prompt.
4. The 180 ms retry still runs only for `inner-not-settled` while the card is still present (or while the probe is unvalidated/unavailable). A gone validated card never retries.
5. **Pre-text loss:** if the card node disappears before text parses, no trophy record exists. The pending-catch cleanup writes the card-node/input timeline to the diagnostics ring and the existing attempt-loss log references it. Do not invent a capture record for a catch that did not land.
6. `clearTrophyFrame()` runs on every exit: capture finish, failure, retry watchdog, attempt lost, session stop. It drops the pixel buffer and sample times and removes the passive input listener.

### 4.3 Identity and rejection rules

- **Probe validated (`everSeen` true) and node present:** the surface is the card. White flash and transparent frames still fail `isCardFramePlausible`/`isCardSettled` and are rejected; they never reach the slot as plausible frames.
- **Probe validated and node absent:** no snapshot is accepted and no PNG is stored. A prompt-visible frame is logged as `surfaceAtEnd: 'prompt'` (from `castUI.container.visible` / `reelButton.sprite.visible`), never stored. If strict card pixels appear while the probe says absent, that is a probe/card mismatch: fail closed, log `cardNodeMismatch: true` and keep the pixel evidence for diagnostics.
- **Probe available but never validated:** the probe cannot block capture. Existing pixel gates apply unchanged; log `cardNode: { available: true, validated: false }`.
- **Probe unavailable:** existing pixel gates apply unchanged; log `cardNode: { available: false, validated: false }`. This preserves current behavior rather than inventing a weaker heuristic; it cannot be made worse than today.
- **Thresholds:** keep `isCardSettled` defaults (`minOpaque 0.20`, `maxWhite 0.25`, `minDark 0.045`, `minCream 0.11`; Secret/event `minCream 0.02`) and `isCardFramePlausible` (`minOpaque 0.20`, `maxWhite 0.25`) unchanged. Do not lower white/hole rejection.

### 4.4 Data contracts (additive only)

`autofish:trophies:v1` schema and version stay unchanged. Existing readers already tolerate `captureMeta: null`.

- `captureError` when no PNG is stored:
  - `inner-not-settled` — card present (or probe unvalidated/unavailable) and the colour/shape gate missed;
  - `card-dismissed-before-settle` — validated card node was seen, then gone for this trophy pending window, and no usable slot frame existed;
  - `no-card-frame` — validated probe never saw a card node for this trophy pending window and no slot frame existed;
  - encoder reasons pass through when a slot/canvas frame existed but failed post-strip (`scrim-strip`, `speck-strip`, `post-strip-not-settled`, etc.); keep existing values (`edge-clipped`, `no-png`) readable. `prompt-instead-of-card` from the earlier draft is dropped; prompt visibility is a diagnostic field, not a stored error.
- Optional `captureMeta` additions: `frameSource: "snapshot" | "live"`, `snapshotAgeMs`, `cardNodeSeen: boolean | null`, `cardNodeMismatch: boolean`. (`settled` and `fallback` already exist.)
- Bounded in-memory diagnostics ring (≤ 10 entries) and `exportDiag`: `{ t, species, rarity, reason, phase, surfaceAtEnd, ink, snapshot: { present, at, settled, nodePresent }, cardNode: { available, validated, everSeen, firstSeenAt, lastSeenAt, goneAt, animFrame, childCount, mismatch }, inputs: { lastTapAt, lastSpaceAt, trustedPointerAt, trustedSpaceAt }, promptVisible }`. No secrets, keys or PII.

### 4.5 Migration / rollback

N/A — no IndexedDB or file schema migration. Additive metadata only; rollback is reverting code, and old records remain valid.

## 5. FMEA

| Failure Scenario | Probability / Severity | Detection Method | Mitigation / Fallback | Recovery Strategy |
| :--- | :--- | :--- | :--- | :--- |
| Card dismissed before text parses (e.g. during white flash) | Medium / High | No text parsed; card node gone; pending-catch timeline in diagnostics + attempt-loss log | No trophy record exists; do not invent one | Attempt-loss diagnostic names actor via trusted/AutoFish input timestamps; next-Secret evidence shows whether to fix the input source |
| Card dismissed after text parses but before any plausible colored frame | Medium / High | Validated node gone, slot never sampled, `card-dismissed-before-settle` | Honest failure; no heuristic can recover pixels never drawn | No PNG; diagnostics name actor |
| Card dismissed after a plausible colored frame, before settle | Medium / High | Validated node gone, slot has `nodePresent` frame | Encode from slot; flagged fallback only if post-strip passes; strict if settled | Store slot frame with `frameSource: "snapshot"`, log `snapshotAgeMs`; encoder reason if post-strip fails |
| Card dismissed during the 450 ms reveal/steady hold | Medium / High | Validated node gone before encoder read | Slot refreshed at ≤ 7 Hz while node present; encode latest slot instead of live canvas | PNG from slot; no prompt/overlay |
| Visual detection misses card; text fallback uses default box | High / Medium | `cardTextFallbacks`, fixed default `lastCardRect` | Node presence still proves the card once validated; default pixel box remains the crop | Use slot with pixel crop; log box/ink if node and strict pixels disagree |
| CAST!/REEL! prompt or dial sampled as card | Medium / High (observed) | Node absent; prompt visible; existing gates fail | Validated node required for any sample; existing gates reject prompt | `surfaceAtEnd: 'prompt'`, no PNG, end wait promptly |
| Gift box / unrelated opaque UI stored as trophy | Low / High (old kept PNG proved) | Probe validated and node absent; slot never accepted | Validated probe path requires node present; fixture from old gift-box PNG | No PNG; diagnostic entry. Unvalidated/unavailable probe keeps old pixel path (not worsened) |
| Node probe unavailable, wrong container, or breaks on update | Medium / Medium | `available`/`everSeen` false, probe throws/returns null, or mismatch log | Probe is isolated with try/catch; never validated → pixel path unchanged; validated + absent → fail closed + `cardNodeMismatch` | Continue pixel path when unvalidated; on mismatch keep pixels for diagnosis |
| Card node bounds misused as crop box | Low / High (prevented by design) | Review + tests assert node bounds never feed `cardBox` | Remove `bounds` from the probe contract; crop stays `cardBox`/`lastCardRect`/`cardByShape` | N/A |
| AutoFish input dismisses the held card | Low / High | Actor timestamps during wait; node gone after AutoFish tap/Space | Skip bubble taps/cast retries/dial presses while trophy pending; record AutoFish input times | Test asserts zero synthetic inputs during hold; if still observed, fix that input path first |
| Memory/readback cost of full-frame samples | Medium / Low | FPS, `readPixels` cost, slot bytes | One slot only, ≤ 7 Hz, only after trophy text + node present + plausible, idle off, post-render only; buffer up to canvas RGBA (~4.1 MB max at live viewport) | Drop buffer at catch end; throttle harder if perf tests fail |
| Readback outside post-render tick returns zeros | Medium / Medium | Slot ink zeros/black against known overlay | Slot sampled only in `recordCatch` ticks/post-render; never from timers | Keep last good sample; drop bad sample |

Security/privacy: N/A — no auth, network, or new data source. Input evidence stores only event type, trust flag and timestamp; no keys or text.

## 6. Acceptance Criteria

- **AC-01** A visible settled Secret frame (live metrics: opaque ≈ 1.0, cream ≥ 0.20 (Secret gate ≥ 0.02), dark ≥ 0.045, white < 0.25) passes the existing gates and produces a PNG of that frame.
- **AC-02** Once a plausible card frame is in the slot while the validated card node is present, clearing/replacing the live canvas (card dismissed, prompt/overlay drawn) before the 450 ms reveal/steady wait ends still produces the PNG from the slot, marked `frameSource: "snapshot"`; the PNG is not the prompt/overlay. No slot sample is taken before trophy text parses or for non-trophy catches.
- **AC-03** The measured CAST prompt (`opaqueFrac ≈ 0.1427`, `white ≈ 0.546`, `cream ≈ 0.547`, `dark ≈ 0.253`) never produces a PNG. With a validated probe and the node seen then gone, the failure is `card-dismissed-before-settle`, not `inner-not-settled`; with an unvalidated/unavailable probe, existing gates reject it and the diagnostic records `surfaceAtEnd: 'prompt'`.
- **AC-04** When a validated card node is seen during a trophy card's pending window and is destroyed before any usable slot frame, the trophy wait ends within one tick after destruction, no PNG is stored, `captureError` is `card-dismissed-before-settle`, and the diagnostic records node created/last-seen/gone times, snapshot state, AutoFish input timestamps and trusted pointer/Space timestamps. If the card is destroyed before text parses, no trophy record exists; the pending-catch diagnostic and attempt-loss log carry the same timeline (no `captureError`).
- **AC-05** With a validated node probe, a gift-box/`OPEN!` frame, black overlay, dial frame, white flash and transparent hole never store a PNG. With an unvalidated/unavailable probe, the existing pixel gates are unchanged (the old gift-box false positive is not worsened). A slot/canvas frame that exists but fails post-strip returns the encoder reason rather than `card-dismissed-before-settle`.
- **AC-06** The card-node probe is optional and never drives crop geometry: with the node present, absent, unvalidated, or the probe unavailable, the crop still uses `cardBox`/`lastCardRect`/`cardByShape`, and the card is inside the crop at 1170×874 DPR 1 and a second viewport/DPR fixture. Never-validated or broken probe preserves the pixel path and logs `validated: false`; a validated probe that misses strict card pixels logs `cardNodeMismatch` and fails closed.
- **AC-07** While `F.trophyWaitAt` or `F.trophyRetryPending` is set, the loop emits no bubble tap, cast retry or dial press; a prompt appearing during the hold is not tapped and no Space is sent.
- **AC-08** Existing on-time behaviour is preserved: strict first attempt, 180 ms retry only for a present card's gate miss (or unvalidated/unavailable probe), 2500 ms settle cap, 450 ms reveal wait, steady-frame requirement for static cards, Billy Bass exception. Existing structural tests that assert old internals are migrated in the same change (see §8).
- **AC-09** `trophy settle timeout` / `trophy capture failed` events and the diagnostics ring include reason, surface, card-node timeline, input evidence, snapshot source/age and ink; entries stay bounded and contain no PII. Actor evidence covers the whole card-pending window, not only the trophy wait.
- **AC-10** Only one full-frame slot is held at a time; sampling runs only after trophy text parses, while the validated node is present and the inner frame is plausible, at ≤ 7 Hz in the post-render tick. Idle sessions and non-trophy catches do no extra readback. The slot buffer is one canvas-bounded RGBA crop (≤ 4.1 MB at the live 1170×874 viewport) and is cleared at catch end.

## 7. Verification Plan

Unit/fixture checks (to run during implementation, not in this planning task):

- `node --test tests/timing.test.js tests/trophy-render.test.js tests/simulator.test.js tests/perf.test.js tests/gift.test.js` (plus a focused snapshot-slot test if the seam warrants one).
- Fixtures built from measured live frames: Secret settled, Secret white-flash, CAST prompt (measured ink), REEL prompt, closing black overlay, transparent hole, old gift-box PNG; a fake UI-stage card-node chain (present → gone, wrong container, broken chain).
- Assertions cover AC-01–AC-10, including canvas-clear-after-slot, node-gone-before-settle, pre-text dismissal diagnostic, validated vs never-validated probe paths, node-mismatch fail-closed, slot post-strip failure reason, actor timestamps over the pending window, and node bounds never entering the crop box.
- **Structural test migration:** `tests/timing.test.js` currently asserts exact implementation strings (`pickSettledCardSurface` return shape, timeout `ink` line, retry helper, capture options) and `tests/perf.test.js` asserts detector structure. Update those assertions with the source change; do not weaken behavioural tests.
- `node node_modules/typescript/bin/tsc --noEmit`
- If code is implemented: `node build-userscript.js`, `node --test`, `git diff --check`.

Live verification (pending; cannot be completed in this planning run because no Secret occurred while the probe was installed):

- Keep a passive read-only capture probe through the next Secret, then restore it. Do not send game input.
- Expected, normal case: one trophy record with a Secret PNG (blue/cream card, correct fish text), `captureMeta.frameSource` present, no `inner-not-settled`.
- Expected, early-loss case: no PNG and explicit `card-dismissed-before-settle` or `no-card-frame` with card-node timeline and input evidence that names the actor. A PNG is not promised if no plausible card frame was ever drawn.
- Inspect the stored PNG and viewer; do not claim live success from unit fixtures alone.

## 8. Implementation Slices (handoff to `pk:tasks`)

1. **Diagnostics and actor evidence first** (`autofish.js`, tests; the loop holds only the hold-input guard in slice 3): optional card-node presence probe with `everSeen` validation, AutoFish input timestamps, passive trusted pointer/Space timestamps across the card-pending window, new failure reasons, diagnostics ring, attempt-loss timeline reference; no change to capture encoding yet. This slice alone makes the next Secret diagnosable.
2. **One-slot frame capture** (`autofish.js`, tests): `recordCatch` samples one full crop after trophy text while the validated node is present and the frame is plausible; `captureCardBlob` normalizes slot and canvas inputs into one encode path; stop on node gone; keep pixel path when probe is unvalidated/unavailable.
3. **Loop guard and test migration** (`src/loop.js`, `tests/timing.test.js`, `tests/perf.test.js`, `tests/simulator.test.js`): skip prompt/cast/dial input during trophy pending; update structural assertions; verify perf and idempotence.
4. **Verification and docs**: focused tests, typecheck, rebuild, `AUTOFISH.md`/spec status update; live next-Secret verification is a separate evidence gate.

**Decision gate after Slice 1:** if the next Secret's diagnostics show AutoFish input caused the removal, fix that input path first. If trusted user input or no visible card frame caused it, keep the honest failure and do not add further pixel heuristics. Slice 2 still helps only when a colored card frame was drawn before dismissal.

## 9. `pk:grill` Record and Audit Follow-Up (2026-12-25)

Pre-implementation grilling of the first draft, then one audit pass on the revised draft. Questions were answered from the repository and read-only live checks; material gaps are resolved here.

| Probe | Challenge | Evidence | Disposition |
| :--- | :--- | :--- | :--- |
| **G-01 — Simplest fix while actor is unproven** | Is a 6-sample inner RGBA ring + `classifyCardSurface` taxonomy justified before we know who dismisses the card? | Red Handfish never settled (timeout ink = CAST prompt); white flash lasts ~1.08 s; no evidence of which frames existed; a ring cannot recover a card that was never drawn, and adds reads, memory and untested heuristics. AutoFish already holds the card while `recordCatch` returns `trophy-wait`. | **Resolved in spec:** drop the ring and the classifier. Use one latest full-frame slot with the existing gates, plus actor diagnostics. |
| **G-02 — Card-node geometry** | Can the card node's bounds drive the capture box? | Live node bounds `[333,-13,498,849]` at 3× are padded texture bounds, centre `(582,411.5)`, not the visible card centre `(585,437)`. | **Resolved in spec:** the probe is a presence/lifetime hint only; crop geometry unchanged. AC-06 rewritten. |
| **G-03 — AutoFish tap assumption** | Did AutoFish's own tap dismiss the probed card? | Live input probe: `pointerdown` at `(562,385)` targeted `BROWSEROS-AGENT-OVERLAY`; the card node stayed visible ≥ 400 ms after and `F.cardWait` cleared independently. | **Resolved in spec:** corrected §1.4; add passive trusted-input timestamps and AutoFish input timestamps so the next Secret names the actor. No auto-retry or tap-success assumption. |
| **G-04 — Prompt pixel signature** | Is a separate prompt ink rule needed? | Existing gates already reject the measured CAST prompt (`opaqueFrac .1427 < .20`); prompt visibility comes from existing UI nodes. A second threshold rule adds fragility with no capture benefit. | **Resolved in spec:** no prompt pixel signature; log prompt visibility and rely on node absence + existing gates. |
| **G-05 — Structural test coupling** | Will the change break existing tests, and is that acceptable? | `tests/timing.test.js` asserts exact lines in `recordCatch`/`pickSettledCardSurface`; `tests/perf.test.js` asserts detector structure. | **Resolved in spec:** slice 3 includes explicit migration of structural assertions; behavioural tests stay. |
| **G-06 — Unsalvageable early loss** | What if the card is dismissed during the white flash before any plausible frame? | Nothing usable is drawn before the colored frame; no userscript can capture pixels the game did not draw. | **Resolved as bounded limitation/non-goal:** no PNG, honest early-loss diagnostic; do not add heuristics. |
| **G-07 — Sampling window and owner** | Should the loop sample before text to catch early frames? | Frames 1–13 are white flash and text/colour arrive together at ~1083 ms; pre-text sampling only sees rejected white flash, widens full-frame reads to every catch (581 text fallbacks vs 163 cards), and `src/loop.js` has no canvas access. | **Resolved in spec:** sampling moves fully into `recordCatch` (`autofish.js`) after trophy text parses; `src/loop.js` owns only the hold guard. No pre-text sampling. |
| **G-08 — Probe safety** | Can a wrong or stale card-node probe block all captures? | A parent chain could resolve to the wrong container and report `available: true, present: false`; the earlier draft then blocked every trophy PNG. | **Resolved in spec:** probe is authoritative only after matching a real card once (`everSeen`); otherwise pixel path unchanged. A validated probe that misses strict card pixels fails closed with `cardNodeMismatch`, never silently stores a prompt/gift. |
| **G-09 — Pre-text dismissal** | Does AC-04 describe a state that can exist? | A trophy record requires parsed text; pointer dismissal before text yields no catch record. Trusted input in that window was also missed by a trophy-only listener. | **Resolved in spec:** actor listener covers the whole card-pending window; pre-text loss is an attempt-loss diagnostic with the same timeline, not a trophy `captureError`. AC-04 split into text-parsed and pre-text cases. |
| **G-10 — Memory and error mapping** | Is the old ~2 MB bound and the failure-reason mapping accurate? | Padded growth at the live box is ~3–4 MB, up to 4.1 MB at full canvas; a slot that fails post-strip returns an encoder reason, not `card-dismissed-before-settle`. | **Resolved in spec:** AC-10 bound corrected to one canvas-bounded RGBA crop (≤ 4.1 MB); §4.4 maps slot post-strip failures to encoder reasons. |

Assumption records 001 and 002 remain open until live evidence lands; 002 is downgraded to an optional, self-validating probe with a safe fallback.

## 10. Sign-off Checklist

- [x] Architecture challenged via `pk:grill`; gaps G-01–G-10 resolved or bounded in §9.
- [ ] Database/IndexedDB evolution: N/A — additive metadata only.
- [ ] Non-goals agreed.
- [x] Task Record created by `pk:tasks` with `TDD Enforcement Mode` set (`enabled`): [TASK-2026-12-25-secret-trophy-card-capture](../tasks/TASK-2026-12-25-secret-trophy-card-capture.md), state `planned`.
- [ ] Live next-Secret verification scheduled (evidence gate E1 after slice 1).

👉 Next step: owner review of the Task Record; after approval, start T1 (M1 Red test for `BEHAVIOR-secret-trophy-card-capture-001`) or stop here. Planning only — no production code has been changed.
