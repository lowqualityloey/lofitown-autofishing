# TASK-2026-11-28-gift-box-unblock

**Status:** implemented, uncommitted (no commit, push, release or deploy authorized)
**Level:** 2 — multi-component bot behavior
**Parent:** Milestone 2 (trustworthy sessions and honest pause reasons)

## Problem

A random town-key gift box put a white `OPEN!` bubble in the world. The bot had no gift state:

1. `bubbleConfirmed()` refused the bubble when its glyphs read as opaque (`glyph:false`), or the
   normal cast path treated it as `CAST!`/`REEL!`.
2. No cast prompt and no dial for `seatWatchdogMs` (45 s) set `needsSeat`.
3. The session paused as `seat`, held casts, and told the owner to sit on a chair. Nothing could
   clear the box, so Start looked broken.

## Evidence

- Attached live screenshot: pink/peach gift box with a cream ribbon and a white `OPEN!` speech
  bubble whose glyphs are purple/cream pixel text.
- App bundle: `giftBoxModal`, `.cozy-giftbox-open`, `Claim gift box`, and
  `.cozy-missions-claim` (starter final gift). Wiki: `E` is the interact key.
- No live gift box was available for this pass. The classifier is therefore evidence-gated:
  auto-open only for a narrow colored/wide/short bubble, auto-claim only for a visible dialog
  containing `Town Key`. Everything else holds with an honest manual message.

## Implementation

- **`src/gift.js`** (new UMD/pure): `classifyPrompt()` (`gift` / `cast` / `name-tag` / `unknown`),
  `readGiftDialog()` (visible gift/claim dialog, exact Claim/Open labels, Town Key/paid/profile/
  upsell flags), and `planGiftClear()` (tap prompt, click Town Key claim, wait, block, or none).
- **`src/vision.js`**: `glyphMetrics()` now reports `colored`, the share of saturated dark ink.
  Neutral tag text stays at zero; the purple `OPEN!` is non-zero. `GLYPH_OPAQUE_MAX` is unchanged.
- **`autofish.js`**: `findBubble()` tags every sighting with `kind`; `F.gift` state;
  `F.noteGiftPrompt()` taps at most three times with a 1.5 s gap; `F.tryClearGift()` reads the DOM
  dialog and clicks an exact Claim control only with a proven Town Key; `F.noteRefusedBubble()`
  holds after 5 s of an unreadable white bubble; `F.clearGift()`; `F.giftProbe()` read-only evidence;
  `F.clickElement()` (pointer sequence plus one MouseEvent, detached/zero-size refused); status and
  doctor fields.
- **`src/loop.js`**: gift clearing runs after catch-card handling and before the cast branch. A gift
  bubble is never cast; `F.giftOpen` holds the water. A refused glyph-false bubble is reported to the
  gift guard instead of being treated as a chair problem.
- **`session.js`**: `gift` pause reason; holds casts like `seat`, keeps the core alive, outranks
  `seat`, freezes fishing time, releases on `gift:false`, and stops as `gift-blocked` after 30 min.
  Focus still takes over and releases the hold.
- **`panel.js`**: `PAUSE_WHY.gift`, a gift banner, seat-note suppression, `host.dataset.gift`/
  `giftBlocked`, and `gift` in the live reducer tick.
- **`src/diagnostics.js`**: `gift-blocked` (high) and `gift-clearing` (ok) before the generic
  `paused` verdict.
- **`types.d.ts` / `build-userscript.js`**: contracts and `src/gift.js` in the core assembly.

## Safety and exclusions

- No movement keys and no walking.
- No input on a hidden tab, profile dialog, Cozier upsell, focus hold, paid/subscription text, or a
  non-Town-Key reward.
- No blind click: a profile/paid/unknown dialog blocks without pressing.
- Prompt taps: at most 3 per box, 1.5 s apart; claim clicks: at most 3. After a block, further
  frames send no input until the owner clears the box (or the prompt/dialog disappears for two clean
  reads).
- The core never clears `needsSeat` or sets `lastBubble` for a gift sighting.

## Verification

Run for this task:

- `node --test tests/gift.test.js` — 20/20: pure classifier/planner, real-core method harness
  (open → claim → release, exact click counts, non-Town-Key hold, three-tap cap, paid/profile
  stand-downs), loop ordering (no cast while gift), session hold/cap/focus, panel/doctor.
- `node --check` on touched JS, `npm run typecheck` (WSL), `node build-userscript.js`,
  `node --test` (538/538), `git diff --check`.
- `.tmp/preview/gift-probe.html` (gitignored): draws the real `OPEN!` bubble, reads it through
  `AutoFishVision.glyphMetrics`, then drives the real `F.noteGiftPrompt()`/`F.tryClearGift()` against
  a visible Town Key dialog and an unsafe variant. Exercised in the preview browser: the drawn
  `OPEN!` classified as `gift` (`colored 0.221`) and the neutral tag as `name-tag` (`colored 0`);
  the real core tapped the prompt once, clicked the Town Key claim once, released to `none`, and
  left the unsafe variant blocked with zero clicks. No page console errors.

## Manual / not run

- A live gift box was not reproduced in this pass. The real canvas scale, prompt clickability, DOM
  dialog class/claim timing, and whether the box always spawns within reach remain manual checks.
- The probe is a synthetic page; it is not proof that the live app's claim control accepts the
  dispatched click. If the live prompt is not uniquely identifiable, the shipped behavior is the
  honest `gift` pause + manual clear, never a guessed click.

## Acceptance

1. Gifts are never cast prompts or `seat` pauses; `doctor()` names `gift-clearing`/`gift-blocked`.
2. The synthetic real-core fixture opens, claims and releases; each control is pressed once per
   attempt; no cast or dial input is sent while held.
3. Unsafe/unknown gifts freeze the clock, keep the core alive, send no blind input, and the banner
   tells the owner what to do; the 30-minute cap stops as `gift-blocked`.
4. No input on profile, Cozier upsell, focus, hidden tab, paid/subscription, or non-Town-Key reward.
5. Suite, typecheck, build and `git diff --check` pass; the live-game gift check is listed as manual.
