# TASK-2026-12-01 — Trophy view restored to 3.9.82, smooth card-view motion

Ceremony level: **L2** (multi-file UI change; no schema, auth or public contract change).

## Owner request

Two screenshots, 3.9.83 (current) and 3.9.82 (past). In 3.9.83 the trophy list rows showed cropped
card slivers and the selected card was "really big"; the owner wanted both back to the 3.9.82 look,
and asked for a smooth transition when the Trophy cards panel opens and closes, plus smoother
buttons in general.

## What changed

### 1. Card-first display removed (visual revert)

Reverses commit `58f147b` plus the pixel detector from `3c4ed94`, and nothing else from 3.9.83.

| Removed | Where |
| :--- | :--- |
| `trophyCardRect`, `clampTrophyCardRect`, `applyCardImageRect`, `trophyCardAspect` | `panel.js` |
| `cardRectFromSavedPng`, `backfillTrophyCardRects`, `CARD_RECT_PAD`, the `listTrophyCards` call | `panel.js` |
| `.trophy-card-frame`, `.trophy-lb-cardframe`, `.trophy-card-img` | panel CSS |
| `cardRectFromPixels`, `cardRectBackfillPlan`, `cardRectBackfillResult` and their exports | `src/timing.js` |
| `captureMeta.cardRect` write | `autofish.js`, `panel.js` trophy save |

`paintTrophyThumb` now paints the whole capture as `.trophy-img` and lets the species sprite replace
it once the atlas resolves — the 3.9.82 list. `paintTrophyLightboxArt` mounts one plain
`.trophy-lb-img` (whole capture fit), so the card is the 3.9.82 size rather than the 72vh card frame.

**Deliberately kept:** the 3.9.83 species-art fallback for a missing *or* clipped screenshot. The
visual revert does not reintroduce a blank card for a record whose PNG never landed.

### 2. Trophy view motion

- `swapCardView(apply, after)` measures the card height, freezes it, runs the pane swap, measures the
  new height and transitions between them with `.card.view-anim` (`height var(--af-base)`), settling
  on `transitionend` or a 260 ms timeout. Reduced motion, a zero height, or no layout take the
  instant path.
- `retargetCardView()` re-aims the running transition when the list paints after its IndexedDB read,
  so the first open does not grow twice.
- `place()` skips repositioning while the swap runs, then recomputes once at the end.
- `closeTrophyPop` keeps the rows, status and object URLs alive until the fade finishes; the popover
  fades over the returning run view instead of emptying first.
- Rows fade in once per open (`.trophy-item.enter`, 12 ms stagger capped at six rows); filters and
  search re-renders do not replay it.

### 3. Button paint transitions

New `--af-ctl` token (transform, background-color, border-color, color, opacity at `--af-fast`) is
used by `.icon`, `.trophy-bar`, `.trophy-item`, `.trophy-tab`, `.trophy-lb-nav`, `.trophy-lb-keep`,
`.trophy-lb-download`, `.trophy-lb-close`, `.sel`, `.logmeta.clickable`/`.tier.clickable`, `.capture`
and `.pill`. The documented motion rule was updated: paint properties only, with the measured
accordion height and the animated card-view height as the sole layout exceptions.

## Review pass (fresh eyes, before the local commit)

- Restored the effective 3.9.82 sprite-failure branch in the list: a clipped record paints the
  shared placeholder and its title again instead of leaving an empty 46×52 box, and a sprite image
  error no longer blanks a readable capture.
- Dropped dead state: `trophyPopCloseTimer` had no writer once the card-height swap took over the
  close timing. Removed the redundant `overflow:hidden` on `.card.view-anim` (`.card` already clips)
  and moved the list's sprite lookup out of a stray bare block.

## Verification

- `npm test` — 593/593 green (the obsolete card-frame/detector/backfill tests were replaced with
  restored-render and absence tests; none were skipped). A new `swapCardView` test drives the helper
  against a fake layout: animated path freezes the start height, applies the measured target on the
  next frame, releases on `transitionend`, and runs the after-work once; the reduced-motion path
  never touches a height.
- `npm run typecheck` — clean.
- `node build-userscript.js` — rebuilt at `@version 3.9.84` (660,147 bytes); the removed selectors and
  `cardRect` are absent from the bundle.
- `node --test tests/docs.test.js tests/fishserve.test.js` — green (29/29, including the "dist is
  current" check).
- Visual: mounted the real panel in Chromium through a throwaway harness (`.tmp/preview/`, gitignored)
  with the production `panel.js`/`session.js`/`layout.js` and seeded trophy records in
  `autofish:trophies:v1`. The list painted species sprites for known species and a whole-capture
  thumbnail otherwise (no crop, no offsets), the viewer was one `.trophy-lb-img` at its natural
  448×524 (whole capture, no card frame), and the card height animated 833→730→597→540→523→514→509 px
  on open and 509→655→746→802→819→830→829 px on close, releasing the inline height and
  `.view-anim` at the end. Rows stayed painted through the close fade (7 rows at 70 ms, 0 after) and
  the run body came back visible. Screenshots: `.tmp/preview/list-open.png`, `.tmp/preview/viewer-open.png`.
- Not verified: the sprite art itself depends on the live game atlas; the harness proved layout and
  motion, not the exact thumbnails of a real capture in the owner's session.

## Publication (2026-12-01)

- Release commit: `4b594f6` (`release: v3.9.84`), tagged `v3.9.84`.
- `main` fast-forwarded `99b27e2..4b594f6`; CI run `46565193988` concluded `success` at that exact SHA.
- Source release published `2026-12-01T03:00:25Z`; public mirror release `03:00:58Z`; both assets
  660,147 bytes / SHA-256 `6acb5ef6bb39423cb1a95326fe3701532c949df0b96f6ffd6ded1225ed7579f9`;
  `releases/latest` resolves to `v3.9.84`.
- `node scripts/release.js --check` — exit `0`, both releases match the tagged build, anonymous
  latest URL match.
- Fresh-profile stable install and panel mount — passed (2026-12-01, automated). `node scripts/fresh-profile-check.js` installed the stable URL into a temporary Chrome for Testing `158.0.8127.88` profile with Tampermonkey `5.5.1`; `__fish.version` read `3.9.84`, `__panel.mounted` was `true`, `__panel.guard()` reported 0 tick errors and `#autofish-panel` measured 266 × 487 px (sign-in screen; the harness does not read the Tampermonkey dashboard list or the closed-shadow panel header).

## Boundaries

- Release: this task's commit is the 3.9.84 release commit; the annotated tag `v3.9.84`, the source
  release and the public mirror release are cut from it, and the notes live in
  `docs/releases/3.9.84.md`.
- No change to capture, storage, retention or the ledger.
- The 3.9.83 install observation from the release record is untouched by this task.
