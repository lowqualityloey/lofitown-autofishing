# TASK-2026-11-30-live-feedback

## Execution-Control Projection

- **Task ID**: `TASK-2026-11-30-live-feedback`
- **Execution State**: `implementation complete; candidate cleanly remounted at 400x700; six-boundary closeout complete — live wide-card and legacy precision verified on a real Walrus, Ghost Shark fallback verified, synthetic tier gate 0/4, owner accepted the ear verdict and the three RNG blocks; docs committed locally; merge review pending`
- **Active Task Pointer**: `TASK-2026-11-30-live-feedback`
- **Next Action**: Owner reviews the locally committed closeout and decides whether to merge. Do not push, tag, release or publish. The ear verdict and the three RNG blocks are recorded as accepted; no source changed.
- **Current Actor**: Buffy (Freebuff session); owner reviewer
- **Ceremony Level**: `2`
- **Specification**: The owner-approved live-feedback plan in the 2026-11-30 session (gift open/claim, Secret capture, card-first trophy display, static Flow control, event-bell chimes and tier chips, labeled trophy row)
- **Execution Scope**: `src/gift.js`, `autofish.js`, `panel.js`, `types.d.ts`, `tests/gift.test.js`, `tests/timing.test.js`, `tests/trophy-render.test.js`, `tests/trophy-ui.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, this record, `docs/STATE.md` and `docs/README.md`
- **Start Time**: `2026-11-30`
- **Mapped `pk:tasks` Status**: `Review`

**Status:** **implementation complete — six-boundary closeout complete; docs committed locally**; branch `fix/live-feedback-3.9.83` from `77e7c77`; `591/591` tests, typecheck `0`, dist rebuilt, headless DOM harness `4/4`, live in-game pass `4/4`, seven-chime audition `7/7`, live master/tier controls `8/8`; original all-on chime settings restored. The 2026-11-30 closeout exposed that the browser tab was still running the published `646,519`-byte build, not the `661,843`-byte candidate; a clean candidate remount is now proven, and the real Walrus wide-card/legacy geometry plus the Ghost Shark missing-blob fallback were re-measured on it. The owner then accepted the seven-chime ear verdict, the real Walrus card as sufficient for the wide-card boundary, and the three RNG-gated blocks. No source changed. Merge review remains; no push, tag, release or publish was made.
**Level:** 2 — multi-component behavior, no schema or public contract change
**Owner / Approver:** owner approved the plan and accepted the closeout on 2026-11-30; merge review pending
**Base:** `77e7c77` (detached worktree base); local branch `fix/live-feedback-3.9.83`
**Version:** remains `3.9.82`; this task does not bump the package, userscript header or core version

## Evidence

Five live-feedback images from the owner's 3.9.82 session:

1. **Black Seadevil (Secret) has no saved card.** The viewer shows `No card screenshot saved` / `inner-not-settled`, and the list shows the broken-image placeholder. The capture gate required the normal cream fraction and never passed on the dark card.
2. **Megalodon fills the viewer with fish, not the card.** The saved PNG includes oversized Legendary art, and the viewer fits the whole wide PNG, leaving the card small.
3. **Flow is the only animated control.** The Mode control drew an SVG wave, a five-stop gradient, scrolling tracks and gradient text.
4. **Event chimes are plain arpeggios and the tier chips truncate.** Halloween descends a minor scale, Christmas rises a major one; the four-column saturated-green grid clips `Legend…`, `Hallowe…` and `Christm…`.
5. **Trophy cards are easy to miss.** The entry is a small trophy icon plus `35` in the log header, the same weight as CSV.

## Implementation

### 1. Gift box: open, then claim

- `src/gift.js` adds a punctuation-tolerant exact-label matcher, an `open` field, `controls` diagnostics, and a `click-open` plan. A dialog is only ours when its text proves gift wording or a Town Key; a Settings-style modal with an Open button is not read at all, so it can never be clicked. Paid/upsell/profile dialogs remain blocked.
- `autofish.js` runs Open and Claim through one bounded loop: click the exact Open control, re-read, click the emerging Town Key claim, and release when the dialog clears. Open and Claim share a three-action budget; the next frame blocks with `gift-action-attempts`. The 1.5 s `giftActionGapMs` starts at the prompt or box tap, so the first Open waits too.
- One bounded box-sprite fallback follows the first OPEN! prompt tap when no dialog is present, and only for a classified gift prompt found in the normal box channel (`via !== 'anywhere'`). It never walks, buys or clicks other UI.
- `F.giftProbe()` reports dialog text, controls (label and class), control rects, the candidate's box point, and `tries`/`openTries`/`boxTries`/`actionTries`/`claimTries`.
- The gift banner’s title/accessible name carries the same compact evidence (stage, reason, dialog text, control labels/classes, prompt rect, box point) from `F.status`, so the live box is diagnosable without opening the console.
- The blocked branch now holds while an actionable gift dialog is still on screen, so a capped box cannot release the loop into a cast behind the dialog.

### 2. Secret capture: dark-card settle and never-blank viewer

- `captureSettleOpts()` relaxes only the cream gate to `0.02` for `Secret`, `Halloween` and `Christmas`; opacity, white-flash and dark-ink gates are unchanged. `recordCatch` passes the options through the settle wait, inner gate, post-strip gate and capture.
- One 180 ms retry is bounded to a dark rarity and `inner-not-settled`; a second failure reports the original reason.
- A settle timeout logs the inner card's actual `cardInkMetrics` in `trophy settle timeout`; `shouldRetryDarkCapture()` is the one-attempt decision and is behaviorally tested for attempt 0/1/2 and normal rarities.
- `captureMeta.cardRect` records the card rectangle as fractions of the cleaned PNG. `paintTrophyThumb` and `paintTrophyLightboxArt` fall back to the species sprite for any missing blob, clipped or not; the blank card now appears only when the sprite itself is unavailable.

### 3. Megalodon: card-first display

- `trophyCardRect()` reads `captureMeta.cardRect` or derives it from legacy `source`/`box`/`crop`/`output`, clamps it to the image and refuses a sliver.
- The list thumbnail fits the card's aspect inside the 46×52 box (portrait cards are letterboxed, not stretched), and the lightbox frame uses the same aspect. Both position a scaled/offset image inside a clipped frame. Records without metadata keep today's `object-fit: contain` path.
- The download remains the full saved PNG; its dock label is now **Download art** with the full-art tooltip/aria label. The lightbox frame is fitted to the stage between the two 36 px nav buttons (and never beyond `82vw x 72vh`); filling 82vw inside that row made a wide card overlap the nav, so the card uses the smaller actual stage width.

### 4. Flow: plain static text

- The SVG wave, gradient defs, scrolling tracks, sheen/dash keyframes and gradient-text CSS are removed.
- The Mode control is a static glass pill (1 px `rgba(255,255,255,.12)` border, `rgba(255,255,255,.05)` fill); Flow switches to a mint border/text, Timed is muted, and `render()` updates the label, mint class and `aria-pressed` together. The pill explicitly overrides the base `.icon` transform transition and cancels the base `.icon:active` press scale with `.icon.mode:active{transform:none}`; no motion remains.

### 5. Chimes and tier chips

- The chime engine accepts `partials` (simultaneous overtones). Halloween is an A-minor toll (E4/A4/C5) with a quiet A2 bass, a C6 shimmer and inharmonic bell partials. Christmas is the E5→C5 ding-dong with a low C3, an echo and octave/fifth partials. Gains stay ≤ `.05` and tails ≤ `.68 s`.
- Tier chips are neutral glass in a three-column grid, with full `Legendary`, `Halloween` and `Christmas` labels. Chips no longer carry `text-overflow:ellipsis` or hidden overflow: a narrow track wraps a label instead of truncating it, so the old `Legend…` failure is structurally impossible. Selected is a mint border/text plus a small dot; disabled stays muted; the master switch and per-tier audition are unchanged. The live pass found that 6 px side padding plus the selected dot pushed `Halloween` onto a second line by 0.2 px; the side padding is now 4 px, all seven chips stay one 30 px line at the real 264 px panel, and the harness pins that padding.

### 6. Trophy entry

- The header icon is replaced by a full-width glass `Trophy cards` row above Catch history: trophy icon, label, count badge and chevron. It opens the All view and returns focus to itself. CSV and the all/today scope stay in the log header. The row keeps the 0 count and the mode-aware aria label.

### 7. Headless DOM/CSSOM proof

- `tests/panel-render.test.js` mounts the shipped `panel.js` in jsdom with its real session, layout, ledger, missions and timing modules, a stubbed `__fish.status`, and a seeded `fake-indexeddb` trophy store. It does not execute a reimplementation: it evaluates the panel's own `mount()`, `build()`, `render()` and event listeners, then reads the resulting shadow DOM and CSSOM. jsdom and fake-indexeddb are test-only exact devDependencies; jsdom is used because the repository had no DOM renderer, and the test opens the panel's closed shadow root in-process only.
- Visibility: before touching Flow or the chip grid, the harness clicks the real “Session & guards” header and asserts `aria-expanded="true"`, the `open` class, `aria-hidden="false"`, no `inert` attribute, and a non-zero max-height budget. Clicking hidden children directly would have been a false pass.
- Flow: the harness clicks the real Mode control, asserting `Timed` → `Flow` → `Timed`, changing `aria-label` **and** `aria-pressed`, the mint `flow-on` class, no SVG/wave markup, no `af-flow-*` rules, and no animation/transition/gradient text on every `.icon.mode` rule (base, hover, Flow, label descendant). It also asserts the pill's `transition-property:none` override against the base `.icon` transform transition, that the base `.icon:active` still scales, and that `.icon.mode:active` cancels it with `transform:none`. The inherited transition and press scale were real misses in the first harness and are now covered.
- Tier chips: the harness reads the real three-column `.chime-tiers` CSS rule at the 264 px default card width, asserts all seven full labels, enables the master switch, and asserts the selected class and `aria-pressed` state on a tier toggle. It also asserts the chip rule has no ellipsis, no hidden overflow and no `nowrap`, so a full label cannot be clipped by CSS. This is a structural/geometry proof, not a glyph raster measurement.
- Trophy entry: the harness asserts the row precedes `.logbox`, has the label, count and two inline icons, waits for the seeded count, clicks the row, asserts the real `.trophy-pop` opens focused, closes it, and asserts focus returns to the row.
- Card frames: with a normal 300×420 card and a wide 720×300 Megalodon card, the harness reads the rendered `.trophy-card-frame` and image offsets, checks those offsets equal the fixture's card rectangle, maps the card through the actual CSS percentages, and asserts the card region is inside the 46×52 frame on every edge. It then derives the real 400 px stage from CSS — 400 − 48 px lightbox padding = 352 px of shell, minus two 36 px navs and two 12 px gaps = **256 px** — gives that width to the real `.trophy-lb-stage`, and opens the wide card. This exercises the measured-`clientWidth` branch production uses (not only the zero-width fallback), and asserts the card region is inside the stage-capped frame and 82vw × 72vh. The full PNG may extend outside the frame by design; the card does not.
- This proof found and fixed a series of gaps rather than only confirming the layout: the Mode button exposed no toggle state; the Flow/chip controls were tested while still inert; the wide lightbox frame could be wider than its stage and overlap the nav; the Mode pill inherited the base `.icon` transform transition and press scale; chip CSS still allowed an ellipsis; and the first 400 px stage estimate forgot the lightbox's 24 px padding. `panel.js` now sets `aria-pressed` at first paint and from `render()`, fits the frame to `ui.trophyLbStage.clientWidth` with a 256 px first-paint fallback at 400 px, and the Mode pill overrides both inherited motion rules.

### 8. Live in-game proof

- The rebuilt candidate (661,843 bytes / sha256 `55842068…`) was injected into the signed-in `app.lofi.town` tab in BrowserOS neo from the local fishserve copy, after unmounting the published 3.9.82 panel. The candidate mounted with `__fish.version` 3.9.82 and the new closed-shadow panel; the load replaced only that tab's runtime panel, not the files on disk.
- At a real emulated **400 x 700** viewport the panel stayed 264 px wide. Flow switched `Flow → Timed → Flow` with matching `aria-label`/`aria-pressed`, no SVG, `transition-property:none`, `animation-name:none` and `transform:none` at rest.
- All seven tier chips rendered in three 74.66 px tracks with 5 px gaps, full labels, 30 px height and no ellipsis/overflow. The selected dot and the longest live text widths (Halloween 50.86 px, Legendary 50.61 px) fit the 4 px padded track.
- The `Trophy cards` row rendered above Catch history with label, count 35 and two icons; opening it focused the real `.trophy-pop` dialog, and closing returned focus to the row.
- A temporary local trophy group with two decoded 1200 x 800 PNG fixtures and 720 x 300 card rectangles opened at 400 x 700 with both 36 px nav buttons visible. The stage measured 256 px, the frame was 256 x 106.66 px, the card region was 255.99 x 106.66 px entirely inside it, and the navs sat at 24-60 px and 340-376 px with the frame between them. `Download art` remained the full-PNG action. Both temporary records were deleted; the owner's store is back to 35 records and the viewport was restored.
- The live pass exposed one remaining visual defect: 6 px side padding plus the selected dot wrapped `Halloween` to a second line (35.28 px chip height). It is fixed at 4 px and re-measured at 30 px for every chip.

### 9. Live chime audition and control pass

- **Seven-chime audition.** All seven `__panel.previewChime` paths rendered through the live panel's real Web Audio graph at 96 kHz: Epic, Legendary, Secret, Golden, Shiny, Halloween and Christmas. Every context was running; the audition run's active durations were 305–824 ms with peaks 0.054–0.097, and the later chip pass measured Shiny at 303 ms, so the combined range is 303–824 ms, with no clipping. A temporary 8.75 s WAV (22.05 kHz mono PCM) was captured for the owner in the OS temp folder; it is not a repo artifact. The event motifs are structurally different in source, and the live duration/centroid signatures are distinct, but the agent cannot hear, so the subjective ear verdict remains the owner's.
- **Real master and tier controls.** The saved state was master on / all seven on. Turning the real master off saved `false`, preserved every tier choice, disabled all seven chips, rejected a real click with “Element is disabled”, and created no AudioContext. Turning it on saved `true`, restored all choices, and previewed Legendary at 582 ms / 1209 Hz.
- **Chip persistence and playback.** Each chip was clicked off (saved false), then on (saved true and captured): Epic 366 ms / 1316 Hz, Legendary 574 / 1241, Secret 644 / 807, Golden 623 / 467, Shiny 303 / 1332, Halloween 823 / 473, Christmas 671 / 1145. All seven signatures match their profiles; every transition was written to `autofish.prefs`.
- **Gating.** With Legendary deselected but master on, a Legendary row through the real `__fish.onCatch` hook produced 0 ms of audio. Toggling the master off/on with Legendary still deselected saved `true` / `false` and played the intentional forced Legendary master preview at 575 ms; restoring Legendary made the same catch path play 583 ms. Actual catches respect the tier map; the master's confirmation preview is the documented exception.
- **Restored and reread.** A fresh remount loaded master on / all seven on from storage, matching the original saved settings. Final page state was a closed-shadow 3.9.82 panel with 35 trophy cards and the viewport at 1282×917. No source changed; the worktree was clean at `58f147b` before this record edit.
- **Boundaries.** The catch path used the real hook with a synthetic Legendary row, not an organic game catch. Motif identity was matched by live duration/centroid signatures and the chip-to-kind mapping, not a note-by-note classifier. The temporary capture harness and fishserve were stopped; no test settings remain.

### 10. 2026-11-30 six-boundary closeout (clean candidate remount)

- **Candidate identity corrected.** The tab had been running the published 3.9.82 build (646,519 bytes / `f0a9af6b…`), not the 661,843-byte candidate (`55842068…`). The giveaway was live behavior: no `trophyCardRect`/`trophy-card-img`, and `giftProbe().gift` had no `openTries`/`boxTries`/`actionTries`. The candidate bundle guards on `window.__autofishInstalled`; after unmounting the published panel, stopping its fish, and clearing that flag, the candidate was injected from 8741 into the page's main world. `giftProbe().gift` then exposed all counters and `__panel.mounted` was true. This is a harness correction, not a production change.
- **Live wide card (Walrus, real saved PNG).** At 400×700 the Walrus lightbox frame/stage measured **256×310.578** at (72,142.406); the 448×524 saved PNG rendered **330.5×386.562** at (50.984,111.797); prev/next were **33.12 px** at (25.44,281.128)/(341.44,281.128), leaving 12.88 px clear of the frame. The card filled the frame; it was not a tiny fish or a cropped card. **Download art** returned the full PNG: **18,835 bytes, 448×524**, `autofish-walrus-christmas-2026-11-30.png`, SHA-256 `5dfb23eebf5de856a3f7887a36a6a0696067691ea828a70bed489b65f10f13c3`. No Megalodon record exists in the store; this is the real saved card that exercises a non-trivial card rectangle, not the temporary decoded fixture.
- **Legacy precision (same Walrus, no `cardRect`).** Both Walrus records carry legacy `source`/`box`/`crop`/`output` and no `cardRect`: `source` 347×421 at (442.5,193.5), `box` 555×682 at (339,42), `crop` 448×524 at (75,110), `output` 448×524. The formula gives fx `(442.5−339−75)/448 = .063616`, fy `.079198`, fw `.774554`, fh `.803435`; the rendered image/frame positions differ from those values by ≤0.03 px (expected left 50.98 vs actual 50.984; top 111.80 vs 111.797; frame 255.99×310.57 vs 256×310.578). Offset is **0 px** for this record. Because `crop == output`, this record carries no speck-strip offset; other legacy records were not raster-tested.
- **Missing-blob fallback (Ghost Shark).** The real Ghost Shark record (`1795996927057:l7d5j`, `blob:null`, `inner-not-settled`) shows a species sprite in the list and the lightbox: list title “No card screenshot saved; showing species art instead.”, lightbox `alt="Ghost Shark species art"`, 42×34 natural data URL, no `.trophy-lb-missing` node. This is fallback verification, not a new live catch. There is no Black Seadevil record in the live 35.
- **Tier gate (synthetic fallback).** Master on; the real Legendary chip was clicked off (all other tiers unchanged) and the real `__fish.onCatch({species:'Synthetic Legendary',rarity:'Legendary'})` path produced **0** oscillator starts. Clicking the real chip back on produced **4** starts for the same row. The original master-on/all-seven-on-except-Epic state was restored. This is the labelled synthetic row; an organic catch with the tier disabled remains open.
- **Owner sign-off.** The owner listened to the seven-chime WAV and accepted it as “bell-like and distinct”; accepted the real Walrus card as sufficient for the wide-card boundary; and accepted the three RNG-gated blocks (live gift box, next live Secret/event catch, organic tier-disabled catch). No live gift box appeared (`giftProbe().gift.stage = none`, all counters 0); no new live Secret/event catch occurred; no organic tier-disabled catch occurred. The WAV was **8.7466 s, 22.05 kHz mono 16-bit PCM, 385,770 bytes**, SHA-256 `fe436b3d…`; it is not a repo artifact and was removed after the verdict.

### 11. Owner sign-off (2026-11-30)

- **Ear verdict.** Owner listened to the seven-chime WAV and accepted the set as “bell-like and distinct.”
- **Wide-card boundary.** Owner accepted the real Walrus card as sufficient for the live wide-card boundary; no Megalodon source is required for this closeout.
- **RNG blocks accepted.** Owner accepted the three documented blocks — live gift box, next live Secret/event catch, organic tier-disabled catch — as pre-merge boundaries. They remain unverified live, not silently passed.
- **Closeout verdict.** The six-boundary list is closed: wide-card and legacy precision verified on the real Walrus; Ghost Shark fallback verified; tier gate verified synthetically (0/4 starts); ear verdict accepted; gift, next Secret/event catch and organic tier-disabled catch explicitly accepted as RNG-gated. No source changed; docs-only local commit.

## Verification

| Check | Result |
| :--- | :--- |
| `node --test tests/panel-render.test.js` | **4/4 pass** — Flow, tier chips, trophy row/focus, normal + wide card geometry |
| `node --test tests/panel-render.test.js tests/panel.test.js tests/gift.test.js tests/timing.test.js tests/trophy-render.test.js tests/trophy-ui.test.js` | **193/193 pass** |
| `npm run typecheck` | exit `0` |
| `node --test` | **591/591 pass**, 0 fail, 0 skipped (re-run after the final build) |
| `node build-userscript.js` | exit `0`; wrote **661,843 bytes** |
| SHA-256 | `55842068f7c0dc7b5345656815173b2bb465c8f68df86ab5e4c149dcd0930780` |
| Dist freshness (`tests/fishserve.test.js`) | pass in the final full suite after the build |
| Live BrowserOS neo pass (400 x 700) | **4/4** — Flow/ARIA/static, seven one-line tier labels, Trophy open/focus/return, 256 px wide-card frame with decoded image; no crop |
| Live clean candidate remount | **pass** — published 646,519-byte build identified and replaced; 661,843-byte candidate mounted from 8741 after clearing `__autofishInstalled`; `giftProbe().gift` exposed `openTries/boxTries/actionTries` |
| Live Walrus wide-card/legacy (400 x 700) | **pass** — frame 256×310.578, PNG 330.5×386.562, nav gap 12.88 px, full 448×524 download, 0 px legacy offset |
| Live Ghost Shark missing-blob fallback | **pass (fallback)** — species sprite in list and lightbox; no blank placeholder; not a new catch |
| Live tier gate, synthetic Legendary row | **pass (synthetic)** — real chip off: 0 oscillator starts; chip on: 4 starts; state restored |
| Owner sign-off (2026-11-30) | ear accepted “bell-like and distinct”; real Walrus accepted for the wide-card boundary; three RNG blocks accepted |
| Live chime audition | **7/7** — all profiles rendered at 96 kHz; 305–824 ms in the audition run (303 ms Shiny on the later chip pass), peaks 0.054–0.097, no clipping |
| Live chime controls | **8/8** — real master plus all seven tier chips; off/on state saved, each on played its matching signature |
| Live chime gating/persistence | Legendary catch with the tier off produced **0 ms**; forced master preview 575 ms; restored catch 583 ms; fresh remount read master on / all seven on |
| `node --check dist/autofish.user.js` | exit `0` |
| `node --test tests/docs.test.js` | **4/4 pass** |
| `git diff --check` | clean, exit `0` |

## Pre-merge boundaries — closed (2026-11-30)

The six boundaries below are closed for this task: two are live-verified, two are verified through the real page/fallback paths, and the owner explicitly accepted the three RNG-gated blocks. The previous “all six open” wording and the false “existing Megalodon uses the legacy path” statement are corrected here.

- **Live gift box — ACCEPTED RNG BLOCK (owner, 2026-11-30).** No box was present in the 2026-11-30 closeout. `giftProbe().gift` stayed at `stage: none` with `tries/openTries/boxTries/actionTries/claimTries` all 0. The Open-only, Open→Claim, paid/upsell, cap and probe paths remain synthetic tests; the live prompt's scale, the real Open control's acceptance and whether the box opens on the first tap remain unmeasured. The next live box should be checked with `__fish.giftProbe()` before and after.
- **Next Secret/event catch — ACCEPTED RNG BLOCK (owner, 2026-11-30).** No new Secret/event catch occurred, so the relaxed settle gate and one bounded retry were not exercised live. The real Ghost Shark missing-blob record (`1795996927057:l7d5j`, `inner-not-settled`) **was opened live on the candidate** and rendered its species sprite in both list and lightbox (see §10); that is fallback verification, not a new capture. There is no Black Seadevil record in the live 35. No dark-card frame was available to capture; the next Secret/event catch remains the accepted gate.
- **Subjective ear verdict — ACCEPTED (owner, 2026-11-30).** The owner listened to the seven-chime WAV and accepted the set as “bell-like and distinct.” The WAV was 8.7466 s, 22.05 kHz mono 16-bit PCM, 385,770 bytes, SHA-256 `fe436b3d…`; it was a temporary OS-temp/.verify artifact and was removed after the verdict. No source changed after the capture, so it did not need regeneration.
- **Organic catch with a tier disabled — ACCEPTED RNG BLOCK (owner, 2026-11-30).** On the clean candidate, the real Legendary chip was clicked off with master on, and the real `__fish.onCatch` hook with a synthetic Legendary row produced **0** oscillator starts; clicking the chip back on produced **4** starts. The original master-on/all-seven-on-except-Epic state was restored. This is the labelled synthetic fallback; an in-game catch with the tier disabled remains unmeasured and is accepted as RNG-gated. The master-on preview is intentionally forced and bypasses the tier map.
- **Live wide-card source — VERIFIED on a real Walrus card; owner accepted Walrus sufficiency.** The 35-card store has no Megalodon, but it contains two real saved Walrus PNGs with non-trivial capture rectangles. On the clean candidate at 400×700 the Walrus frame/stage was 256×310.578, the 448×524 PNG rendered 330.5×386.562 inside it, navs were 12.88 px clear, the card was card-first and uncropped, and **Download art** returned the full 448×524 PNG (18,835 bytes, SHA-256 `5dfb23e…`). This replaces the temporary decoded fixture for the card-first/full-PNG check; it is not a 720×300 Megalodon, and the owner accepted it as sufficient.
- **Legacy rectangle precision — VERIFIED on a real Walrus record.** The two Walrus records have no `cardRect` and carry real legacy `source`/`box`/`crop`/`output`; the derived `.063616/.079198/.774554/.803435` rectangle matched the rendered frame within 0.03 px, i.e. **0 px offset** for this record. Because `crop == output`, this record has no speck-strip offset. No Megalodon record exists and no other legacy record was raster-tested; the previous “existing Megalodon uses the legacy path” statement was false and is corrected here.

## Acceptance

1. Gift dialogs with an exact Open control are opened, then their Town Key claim is clicked; only dialogs that prove gift wording or a Town Key are considered, paid/upsell/profile dialogs remain untouched, the first Open waits 1.5 s after the prompt tap, the three-action cap holds, and the banner carries the dialog/prompt/box diagnostics.
2. Dark Secret/event cards can settle without cream, with one bounded retry; every other rarity keeps the cream gate; a missing or clipped PNG shows species art rather than a blank card; the blank card remains only if the species sprite itself is unavailable.
3. Wide-art trophy cards display the card frame in both the list and lightbox; old records keep the contain fallback; download is the full PNG and says so.
4. Flow is static text in a glass pill with no wave, gradient or animation.
5. Event chimes use bell-shaped partials and distinct event motifs; the tier grid is three neutral-glass columns with full labels and a clear selected state. The owner accepted the live audition as “bell-like and distinct” on 2026-11-30.
6. The Trophy cards row is a full-width labeled control above Catch history and opens the viewer; CSV stays in the header.
7. The task record and STATE projection/continuity rows are updated; the live-verified candidate is committed locally for owner merge review, with no push, tag or release.
8. A headless jsdom harness executes the shipped panel: the Session & guards accordion is opened before its controls are read, Flow flips label and aria state without animated markup, tier chips are three columns with full labels and selected state, the Trophy cards row opens a focused viewer and restores focus, normal and wide cards fit the 46×52 thumbnail, and a wide card fits the 400×700 lightbox's stage/82vw × 72vh frame without card crop or nav overlap.
9. The live chime master and all seven tier chips were exercised: master-off disables and rejects, each chip saves off/on and plays its motif, a deselected Legendary catch is silent while the master preview is the documented forced audition, and the original all-on settings were restored and reread after a fresh remount.
10. The owner accepted the ear verdict, the real Walrus card as sufficient for the wide-card boundary, and the three RNG-gated blocks; the record/STATE/docs index are updated and the docs-only closeout is committed locally.
