# TASK-2026-11-30-live-feedback

## Execution-Control Projection

- **Task ID**: `TASK-2026-11-30-live-feedback`
- **Execution State**: `3.9.83 published 2026-12-01: tag v3.9.83 → c000e36; source release 00:58:02Z, mirror 01:15:37Z, both 669,778 bytes / e6df637c…; release.js --check 0 from clean main; trailer exemption landed on origin/main as 96d1bba; automated fetch/static proof passed; interactive fresh-profile install pending (owner manual step)`
- **Active Task Pointer**: `TASK-2026-11-30-live-feedback`
- **Next Action**: Owner runs the blocking fresh-profile interactive install in a real Chrome + Tampermonkey 5.5.1 profile and records dashboard version, `__fish.version`, panel header/mount and `__panel.guard()`; then land the step-6 final publication record. The docs repin update stays a local docs-only follow-up, separate from the landed trailer exemption.
- **Current Actor**: Buffy (Freebuff session); owner release approver
- **Ceremony Level**: `3`
- **Specification**: The owner-approved live-feedback plan in the 2026-11-30 session (gift open/claim, Secret capture, card-first list thumbnails with a standard-height card viewer whose full capture overflows, static Flow control, event-bell chimes and tier chips, labeled trophy row)
- **Execution Scope**: `src/timing.js`, `src/gift.js`, `autofish.js`, `panel.js`, `types.d.ts`, `tests/timing.test.js`, `tests/gift.test.js`, `tests/trophy-render.test.js`, `tests/trophy-ui.test.js`, `tests/panel.test.js`, `tests/panel-render.test.js`, `package.json`, `package-lock.json`, `dist/autofish.user.js`, `docs/releases/3.9.83.md`, `docs/releases/3.9.83-runbook.md`, `docs/releases/CHECKLIST.md`, `.github/workflows/test.yml`, `README.md`, `AUTOFISH.md`, this record, `docs/STATE.md` and `docs/README.md`
- **Start Time**: `2026-11-30`
- **Mapped `pk:tasks` Status**: `Review`

**Status:** **published 2026-12-01; interactive fresh-profile install pending (owner manual step).** Original cut on branch `fix/live-feedback-3.9.83` from `77e7c77`; package, userscript header and core `F.version` now report `3.9.83`; release build **669,778 bytes**, SHA-256 `e6df637cccda7315d4d10c3abfe93ddb48f22fa7d51f3a0a6f93e3be7d1fef40`; **596/596** tests, typecheck `0`, docs `4/4`, doctor `0` for those unchanged release bytes. The owner lifted the merge hold with **“Cut 3.9.83”** after the standard-height viewer fix, real Walrus/Cthulhu/Moon re-measurement, metadata-less backfill and previous-nav click passed. The release notes are `docs/releases/3.9.83.md`. Tag `v3.9.83` → `c000e36`; source release published `2026-12-01T00:58:02Z`, mirror `2026-12-01T01:15:37Z`; `origin/main` was fast-forwarded append-only `3c4ed94..c000e36` (then `c000e36..96d1bba` for the trailer exemption), CI is green, and only the interactive fresh-profile install remains pending.
**Level:** 2 implementation + Level 3 release preparation — multi-component behavior and a release cut; no schema or public contract change
**Owner / Approver:** owner approved the plan and accepted the ear verdict and three RNG-gated blocks on 2026-11-30; owner chose **hold merge; fix card detection and re-verify**, then lifted the hold with **“Cut 3.9.83.”** On 2026-12-01 the owner approved moving the release pin from `3c4ed94` to green CI-only `c000e36` before any tag or release.
**Base:** `77e7c77` (detached worktree base); original cut on `fix/live-feedback-3.9.83`; CI-only follow-up `c000e36` (parent `3c4ed94`; workflow only) now on `origin/main`
**Version:** `3.9.83`; old references below to the pre-version-bump `669,778` / `ac971ba9…` candidate describe the live-verified behavior build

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
- The gift banner’s title/accessible name carries the same compact evidence from `F.status`, so the live box is diagnosable without opening the console.

### 2. Secret capture: dark-card settle and never-blank viewer

- `captureSettleOpts()` relaxes only the cream gate to `0.02` for `Secret`, `Halloween` and `Christmas`; opacity, white-flash and dark-ink gates are unchanged. `recordCatch` passes the options through the settle wait, inner gate, post-strip gate and capture.
- One 180 ms retry is bounded to a dark rarity and `inner-not-settled`; a second failure reports the original reason.
- A settle timeout logs the inner card's actual `cardInkMetrics` in `trophy settle timeout`; `shouldRetryDarkCapture()` is the one-attempt decision and is behaviorally tested for attempt 0/1/2 and normal rarities.
- `captureMeta.cardRect` records the card rectangle as fractions of the cleaned PNG. `paintTrophyThumb` and `paintTrophyLightboxArt` fall back to the species sprite for any missing blob, clipped or not; the blank card now appears only when the sprite itself is unavailable.

### 3. Trophy cards: card-first thumbnails, standard-height viewer with overflowing capture

- `trophyCardRect()` reads `captureMeta.cardRect` or derives it from legacy `source`/`box`/`crop`/`output`, clamps it to the image and refuses a sliver.
- The list thumbnail fits the card's real pixel aspect inside the 46×52 box and positions a scaled/offset image inside a clipped frame. Records without metadata keep today's `object-fit: contain` path. The list crop remains because a full 448×524 PNG would make the card illegible at 46×52.
- The viewer sizes the **card**, not the whole PNG. A `.trophy-lb-cardframe` is fitted to the card's real aspect at the normal 72vh/82vw budget; the full `.trophy-lb-img` is scaled to that card rectangle and the frame uses `overflow:visible`, so the card keeps its standard height and the fish art spills outside it. This is the owner's latest follow-up (“don't shrink the card height … even the fish overlaps”). No pixel of the saved PNG is cropped by the frame.
- The download remains the full saved PNG; its dock label is **Download art** with the full-art tooltip/aria label. The **card** is fitted between the two 36 px nav buttons (never beyond `82vw x 72vh`); the full image can be larger, and its overflow is visible around the card.
- **Card-detection correction (2026-11-30, after the owner held merge).** The capture-time `source` box can be a stale centered estimate, so the panel now detects the saved card from its own PNG pixels. `src/timing.js` exports `cardRectFromPixels(data, w, h, opts)`, which finds the largest all-opaque rectangle inside the alpha image and pads it; `panel.js`'s `cardRectFromSavedPng` decodes the blob, reads its pixels, and persists `captureMeta.cardRect`, `cardRectFromImage`, `cardRectPad: 8` and `cardRectCheckedAt`. `backfillTrophyCardRects` upgrades records from the earlier 4 px pass, detects records with no metadata, skips clipped/blob-less records, writes the decoded output dimensions when the record had none, and re-renders the open list only when something changed. The card aspect is `(cardRect.fw * output.w) / (cardRect.fh * output.h)`, not `fw/fh`; the image top is `-cardRect.fy / cardRect.fh`. That combination makes the **list thumbnail's** four edges coincide with the saved card rectangle; the viewer uses the same rectangle to size the card at standard height while allowing the rest of the PNG to overflow.

### 4. Flow: plain static text

- The SVG wave, gradient defs, scrolling tracks, sheen/dash keyframes and gradient-text CSS are removed.
- The Mode control is a static glass pill (1 px `rgba(255,255,255,.12)` border, `rgba(255,255,255,.05)` fill); Flow switches to a mint border/text, Timed is muted, and `render()` updates the label, mint class and `aria-pressed` together. The pill explicitly overrides the base `.icon` transform transition and cancels the base `.icon:active` press scale with `.icon.mode:active{transform:none}`; no motion remains.

### 5. Chimes and tier chips

- The chime engine accepts `partials` (simultaneous overtones). Halloween is an A-minor toll with a quiet A2 bass and inharmonic bell partials; Christmas is the E5→C5 ding-dong with a low C3 and echo. Gains stay ≤ `.05` and tails ≤ `.68 s`.
- Tier chips are neutral glass in a three-column grid, with full `Legendary`, `Halloween` and `Christmas` labels. Chips no longer carry `text-overflow:ellipsis` or hidden overflow: a narrow track wraps a label instead of truncating it.
- Selected is a mint border/text plus a small dot; disabled stays muted; the master switch and per-tier audition are unchanged. The live pass found that 6 px side padding plus the selected dot pushed `Halloween` onto a second line by 0.2 px; the side padding is now 4 px, all seven chips stay one 30 px line at the real 264 px panel, and the harness pins that padding.
- The owner listened to the candidate chime WAV and accepted the set as **“bell-like and distinct.”** The accepted WAV was captured before the card-rect-only fix; the chime code is unchanged by that fix, and all seven profiles remain the accepted profiles.

### 6. Trophy entry

- The header icon is replaced by a full-width glass `Trophy cards` row above Catch history: trophy icon, label, count badge and chevron. It opens the All view and returns focus to itself. CSV and the all/today scope stay in the log header. The row keeps the 0 count and the mode-aware aria label.

### 7. Headless DOM/CSSOM proof

- `tests/panel-render.test.js` mounts the shipped `panel.js` in jsdom with its real session, layout, ledger, missions and timing modules, a stubbed `__fish.status`, and a seeded `fake-indexeddb` trophy store. It evaluates the panel's own `mount()`, `build()`, `render()` and event listeners, then reads the resulting shadow DOM and CSSOM.
- Visibility: before touching Flow or the chip grid, the harness clicks the real “Session & guards” header and asserts `aria-expanded="true"`, the `open` class, `aria-hidden="false"`, no `inert` attribute, and a non-zero max-height budget.
- Flow: the harness clicks the real Mode control, asserting `Timed` → `Flow` → `Timed`, changing `aria-label` **and** `aria-pressed`, the mint `flow-on` class, no SVG/wave markup, no `af-flow-*` rules, and no animation/transition/gradient text on every `.icon.mode` rule.
- Tier chips: the harness reads the real three-column `.chime-tiers` CSS rule at the 264 px default card width, asserts all seven full labels, enables the master switch, and asserts the selected class and `aria-pressed` state on a tier toggle.
- Trophy entry: the harness asserts the row precedes `.logbox`, has the label, count and two inline icons, waits for the seeded count, clicks the row, asserts the real `.trophy-pop` opens focused, closes it, and asserts focus returns to the row.
- Card frames: with a normal 300×420 card and a wide 720×300 Megalodon card, the harness reads the rendered `.trophy-card-frame` and image offsets, checks those offsets equal the fixture's card rectangle, maps the card through the actual CSS percentages, and asserts the card region is inside the 46×52 frame on every edge. It also opens a wide card and asserts the viewer's full `.trophy-lb-img` has no `.trophy-lb-cardframe`, no card-rect offsets, and the full-art download still works. It derives the real 400 px stage from CSS (352 px shell minus two 36 px navs and two 12 px gaps = **256 px**) and gives that width to the real `.trophy-lb-stage`.
- The tests cover the card-rect aspect and top-offset correction: a normal portrait card and a wide card both fit without card crop, and a blob-less record still shows species art.

### 8. Live in-game proof

- The original candidate (661,843 bytes / SHA-256 `55842068…`) was injected into the signed-in `app.lofi.town` tab in BrowserOS neo at 400×700 after unmounting the published panel. It mounted with `__fish.version` 3.9.82 and the new closed-shadow panel.
- Flow switched `Flow → Timed → Flow` with matching `aria-label`/`aria-pressed`, no SVG, `transition-property:none`, `animation-name:none` and `transform:none` at rest.
- All seven tier chips rendered in three 74.66 px tracks with 5 px gaps, full labels, 30 px height and no ellipsis/overflow. The selected dot and the longest live text widths (Halloween 50.86 px, Legendary 50.61 px) fit the 4 px padded track.
- The `Trophy cards` row rendered above Catch history with label, count 35 and two icons; opening it focused the real `.trophy-pop` dialog, and closing returned focus to the row.
- The live tier gate used the real Legendary chip off with master on: a synthetic `__fish.onCatch` Legendary row produced **0** oscillator starts; re-enabling produced **4**. This is a labelled synthetic fallback; an organic tier-disabled catch remains an accepted RNG block.
- The real Ghost Shark missing-blob record (`1795996927057:l7d5j`, `blob:null`, `inner-not-settled`) showed a species sprite in the list and the lightbox (`alt="Ghost Shark species art"`, 42×34 natural data URL, no `.trophy-lb-missing` node). This is fallback verification, not a new catch.
- All seven saved chime settings were restored to master on / all tiers on; the real source was unchanged by the settings pass.

## 2026-11-30 owner hold and card-detection re-verification

- **Why the closeout was held.** Audit #1 found that the chime WAV had been captured from the published `646,519`-byte build, not the candidate, and that the Walrus legacy framing was called “0 px” when the saved PNG's actual card edges did not match the rendered frame. The owner chose **“Hold merge; fix card detection and re-verify.”** After the card fix, the owner reviewed the Cthulhu card and asked for the complete saved capture in the viewer rather than the card-only crop.
- **Candidate identity.** The published build was `646,519` bytes / SHA-256 `f0a9af6b…`; the first candidate was `661,843` bytes / `55842068…`; intermediate card-detection builds were `667,680`, `668,238`, `668,558`, `669,683`, `667,930` and `667,768` bytes; the last three are the backfill-state/regression-test pass, the earlier full-capture viewer and its dead-CSS cleanup. The final candidate is **669,778 bytes / `ac971ba9…`** after the viewer was restored to a standard card height with visible overflow, the controls were stacked above the art, and metadata-less records were added to the pixel backfill.
- **Real Walrus pixels.** The saved Walrus PNG is 448×524. Its alpha bounding box is 8,8,432×508; the actual green card frame is approximately **x=56..391, y=118..494** (336×377). The largest fully opaque solid rectangle inside the card is **330×369 at (59,126)**. With the 8 px pad the detected card region is **x=51..397, y=118..503** — fractions `.11384/.22519/.77232/.73473` of the output — which contains the actual card on every edge. The old legacy formula gave `.063616/.079198/.774554/.803435`; that rectangle did **not** contain the actual card, so the previous “0 px” claim was false.
- **Backfill.** `backfillTrophyCardRects` detected 32 of 37 current-profile records on page 12 before the no-metadata pass, including both Walrus records; the final pass also decoded the three metadata-less blobs, so 35 of 37 now have a detected rectangle. The first pass used a 4 px pad; the final pass re-detected the image-derived records with 8 px and the Walrus records updated. Backfill is per profile: three kept `nepchur` records with real blobs are outside the current list and were not marked; the two blob-less/clipped records are skipped. The final backfill also decoded the three real non-clipped records with no `captureMeta` (**Shiny Moon Jellyfish**, **Flowerhorn Cichlid**, **Shiny Ribbon Moray**); each now renders a card frame in the live list, so the standard-height rule covers every real non-clipped blob. A failed attempt records `cardRectCheckedAt` **and** the attempted `cardRectPad`, so the pad-8 upgrade is attempted once, not on every list open; `cardRectBackfillPlan`/`cardRectBackfillResult` are pure and regression-tested.
- **Rendered list (Walrus, 400×700).** Item **230×70.546** at `(23,301.281)`; card frame **46×51.172** at `(31,310.953)`; image **59.547×69.641** at `(24.234,295.281)`. The card rectangle maps to all four frame edges within 0.1 px, and the actual card pixels sit inside the frame with the 8 px pad margin.
- **Rendered viewer (Walrus, 400×700, final standard-height behavior).** The card frame is **256×284.859** with `overflow:visible`; the full 448×524 PNG is **331.453×387.672**, larger than the frame, so its surrounding art spills out instead of shrinking the card. The card is standard height and the complete PNG is present and uncropped by the frame. `Download art` is enabled (85.687×28) and names the full saved PNG; the prior download returned 18,835 bytes / SHA-256 `5dfb23e…`.
- **Rendered viewer (Cthulhu, 400×700, the card that prompted the follow-up).** The card frame is **328×358.547** with `overflow:visible`; the full 480×341 PNG is **647.891×460.266**, so the card keeps its standard height and the tentacle art spills beyond the frame (and past the 400 px viewport edges; the frame never crops it). List thumbnail for the same record is **46×50.281** at `(31,214.125)`, image **90.859×64.547**; the list remains card-first.
- **No regression loop.** The asynchronous backfill re-renders only when it changed a record; the live pass ended with the list open and no repeated re-render or checked-marker loop. The final candidate was remounted cleanly from `http://127.0.0.1:8741/autofish.user.js` with the published panel unmounted and `__autofishInstalled` cleared.

## Owner sign-off

- **Ear verdict.** Owner listened to the seven-chime WAV and accepted the set as **“bell-like and distinct.”** The accepted WAV is 11.16 s, 22.05 kHz mono 16-bit PCM, 492,200 bytes, SHA-256 `e308a3997174fe694a6b8a7265faf55678cc9526099ec8d7f4cf54f5a1b57119`; it was captured from the candidate before the card-rect-only code change. The chime code is unchanged and all seven profiles remain the accepted profiles.
- **Wide-card boundary.** Owner accepted the real Walrus card as sufficient for the live wide-card boundary; no Megalodon source is required for this closeout. The re-verification above confirms the real Walrus card is fully inside the list thumbnail, and the viewer keeps the card at its standard height while the saved capture overflows without frame cropping.
- **RNG blocks accepted.** Owner accepted the three documented blocks — live gift box, next live Secret/event catch, organic tier-disabled catch — as pre-merge boundaries. They remain unverified live, not silently passed.
- **Merge hold lifted.** After the audit evidence, the owner chose to hold merge, fix card detection, and re-verify. That fix is implemented and the final candidate is locally verified. On 2026-11-30 the owner replied **“Cut 3.9.83”**, lifting the hold for local release preparation. No push, merge, tag, release or publish was made.

## 2026-11-30 release cut

- **Owner authorization.** The owner selected **“Cut 3.9.83”** from the release decision card, which authorized a local release commit, version bump and notes, followed by a handoff for the human-only remote release steps.
- **Version bump.** `package.json`, `package-lock.json`, the userscript header and core `F.version` now report **3.9.83**.
- **Release notes.** `docs/releases/3.9.83.md` records the changed behavior, local gates, live evidence, accepted RNG boundaries and the human runbook. `README.md`, `AUTOFISH.md`, `docs/README.md` and `docs/releases/CHECKLIST.md` point at the candidate.
- **Release build.** `npm run build:userscript` wrote **669,778 bytes** / SHA-256 `e6df637cccda7315d4d10c3abfe93ddb48f22fa7d51f3a0a6f93e3be7d1fef40`; header and core both report 3.9.83. The preceding behavior candidate was 669,778 bytes / `ac971ba9…`; only the version fields changed.
- **Not done.** No merge, push, tag, CI run, source release, mirror release, publication or fresh-profile install. Those are the human release owner’s next steps in the notes.

## 2026-12-01 publication

- **Tag and source release.** Tag `v3.9.83` targets the approved pin `c000e36`; the source release was created with `--verify-tag`, public notes exported from `c000e36`, and the `669,778`-byte dist asset (SHA-256 `e6df637c…`), published `2026-12-01T00:58:02Z`.
- **Mirror.** `node scripts/release.js` published the mirror release (`2026-12-01T01:15:37Z`) and anonymously verified source, mirror and `releases/latest` bytes; `node scripts/release.js --check` exits `0`, including from a clean `main` checkout after the exemption landed.
- **Trailer exemption.** The already-published tag lacks a `HeyLoey-Milestone:` trailer and cannot move, so the vault note was logged by hand on 2026-12-01 and the prescribed `TRAILER_EXEMPT` entry for `v3.9.83` landed on `origin/main` as `96d1bba` (append-only `c000e36..96d1bba`; docs follow-up kept separate). Release-guard tests `5/5`, `git diff --check` clean.
- **Automated fetch/static proof — passed.** Anonymous cache-busted stable-URL download: HTTP `200`, `669,778` bytes, SHA-256 `e6df637c…`, byte-identical to the tagged build; served header declares `@version 3.9.83` with the stable `@downloadURL`/`@updateURL`, `@match https://app.lofi.town/*`, `@grant none`; served bytes pass `node --check`; `app.lofi.town` answers HTTP `200`.
- **Interactive fresh-profile install — pending.** No Tampermonkey profile has installed or run 3.9.83 in a page yet; dashboard version, `__fish.version`, panel header/mount shape and `__panel.guard()` remain unobserved. This is the blocking owner manual step.

## 2026-12-01 release-pin recovery

- **Why the pin moved.** The exact-SHA CI run `46544978766` for `3c4ed94` failed because the old test job did not install `jsdom`; only `tests/panel-render.test.js` failed to load. The recovery commit `c000e36` adds npm caching plus `npm ci` to the test job and removes the stale no-dependencies comment. No product, version, dist, notes or header bytes changed.
- **Green evidence.** PR `38` validated `c000e36`: PR CI run `46546848059` succeeded (PR `38` now reports MERGED because the append-only fast-forward brought its head commit into `main`; no merge commit was introduced). After the append-only fast-forward, `main` CI run `46547202444` for `c000e36` also succeeded. The release asset remains **669,778 bytes** / SHA-256 `e6df637c…`.
- **At that point.** No tag, source/mirror release, publication or fresh-profile install had been performed; those steps were then governed by the updated runbook. Publication is recorded in the 2026-12-01 publication section above; only the interactive fresh-profile install remains pending.

## Verification

| Check | Result |
| :--- | :--- |
| `node --test tests/panel-render.test.js tests/trophy-render.test.js tests/trophy-ui.test.js tests/timing.test.js` | **108/108 pass** — Flow, chips, trophy row/focus, card-first thumbnails, standard-height viewer with visible overflow, pixel card-rect detector, Walrus aspect mismatch, backfill state transition |
| `node --test` | **596/596 pass**, 0 fail, 0 skipped |
| `npm run typecheck` | exit `0` |
| `node --test tests/docs.test.js` | **4/4 pass** |
| `bash .promptkit/scripts/check-doctor.sh` | exit `0`; docs-drift OK |
| `npm run build:userscript` | exit `0`; wrote **669,778 bytes**; header/core **3.9.83** |
| Release SHA-256 | `e6df637cccda7315d4d10c3abfe93ddb48f22fa7d51f3a0a6f93e3be7d1fef40` |
| `node --check dist/autofish.user.js` | exit `0` |
| Dist freshness (`tests/fishserve.test.js`) | pass in the final full suite after the build |
| Live behavior candidate | `ac971ba91b3c3f1dc5d660836952d46950a7169ac7c3efecb64910c5872ede9f`, 669,778 bytes; same behavior code, live measurements below |
| Live clean candidate remount | **pass** — final behavior candidate mounted from 8741 after unmounting the published panel; 400×700 viewport |
| Live Walrus list thumbnail | **pass** — frame 46×51.172, card rectangle maps to all frame edges within 0.1 px; actual card inside the 8 px pad |
| Live Walrus standard-height viewer | **pass** — card frame 256×284.859, `overflow:visible`; full 448×524 PNG 331.453×387.672 overflows the card, uncropped |
| Live Cthulhu standard-height viewer | **pass** — card frame 328×358.547, `overflow:visible`; full 480×341 PNG 647.891×460.266 overflows the card; list thumbnail remains card-first |
| Live previous-nav hit test | **pass** — stage `z-index:0`, nav/dock/meta `z-index:2`; a real pointer click at the Walrus previous button moved the viewer from 1 of 2 to 2 of 2 on the final 669,778 build |
| Live nav clearance | **pass** — 36 px navs; the stage is below and the controls above the overflowing art |
| Live no-metadata backfill | **pass** — Shiny Moon Jellyfish, Flowerhorn Cichlid and Shiny Ribbon Moray each now render a `.trophy-card-frame` and `trophy-card-img`; the Moon Jellyfish viewer is 328×364.969 with its full 376×424 PNG overflowing |
| Live `Download art` | **enabled, full-art aria/tooltip**; full 448×524 PNG action unchanged (prior file: 18,835 bytes, `5dfb23e…`) |
| Live tier gate, synthetic Legendary row | **pass (synthetic)** — real chip off: 0 oscillator starts; chip on: 4 starts; state restored |
| Live Ghost Shark missing-blob fallback | **pass (fallback, before the card-rect-only fix)** — species sprite in list and lightbox; no blank placeholder; current code path covered by 596 tests |
| Owner sign-off | ear accepted “bell-like and distinct”; real Walrus accepted for the wide-card boundary; three RNG blocks accepted; merge hold lifted with “Cut 3.9.83” |
| Release cut | **pin approved as `c000e36`** — version 3.9.83, notes written, release build `e6df637c…` unchanged; `origin/main` fast-forwarded append-only; PR CI `46546848059` and `main` CI `46547202444` success; publication recorded in the 2026-12-01 section above |
| Live gift box / next Secret-event catch / organic tier-disabled catch | **not observed**; owner accepted as RNG-gated blocks |
| Tag `v3.9.83` | targets approved pin `c000e36`; local and remote refs agree; no published history rewritten |
| Source release | **published** `2026-12-01T00:58:02Z`, public, `669,778` bytes / `e6df637c…`, notes exported from `c000e36` |
| Mirror release + `--check` | **published** `2026-12-01T01:15:37Z`; source/mirror/`latest` bytes match; `--check` exit `0`, including from clean `main` |
| Trailer exemption | `TRAILER_EXEMPT` entry for `v3.9.83` + vault note 2026-12-01; landed on `origin/main` as `96d1bba`; release-guard `5/5` |
| Stable-URL fetch/static proof | **pass** — anonymous HTTP `200`, tagged-build bytes, header metadata, `node --check` clean |
| Fresh-profile interactive install | **pending** — owner manual step; dashboard/`__fish.version`/panel/`__panel.guard()` unobserved |
| `git diff --check` | clean, exit `0` |

## Pre-merge boundaries

The six boundaries below are closed for this task: the wide-card and rendering checks are live-verified on the real Walrus; the Ghost Shark fallback is verified; the tier gate is verified with the labelled synthetic row; the owner accepted the three RNG-gated blocks and lifted the merge hold with **“Cut 3.9.83.”** The candidate was published 2026-12-01 (tag `v3.9.83` → `c000e36`; source/mirror releases live); only the interactive fresh-profile install remains pending.

- **Live gift box — ACCEPTED RNG BLOCK (owner, 2026-11-30).** No box was present in the closeout. `giftProbe().gift` stayed at `stage: none` with `tries/openTries/boxTries/actionTries/claimTries` all 0. The Open-only, Open→Claim, paid/upsell, cap and probe paths remain synthetic tests; the live prompt's scale, the real Open control's acceptance and whether the box opens on the first tap remain unmeasured.
- **Next Secret/event catch — ACCEPTED RNG BLOCK (owner, 2026-11-30).** No new Secret/event catch occurred, so the relaxed settle gate and one bounded retry were not exercised live. The real Ghost Shark missing-blob record was opened live and rendered its species sprite in both list and lightbox; that is fallback verification, not a new capture. The next Secret/event catch remains the accepted gate.
- **Subjective ear verdict — ACCEPTED (owner, 2026-11-30).** The owner listened to the seven-chime WAV and accepted the set as “bell-like and distinct.” The WAV is 11.16 s, 22.05 kHz mono 16-bit PCM, 492,200 bytes, SHA-256 `e308a399…`; the chime code is unchanged by the later card-rect-only fix.
- **Organic catch with a tier disabled — ACCEPTED RNG BLOCK (owner, 2026-11-30).** The real Legendary chip off with a synthetic Legendary row produced **0** oscillator starts; re-enabling produced **4**. The original master-on/all-seven-on state was restored. An in-game catch with the tier disabled remains unmeasured and accepted as RNG-gated. The master-on preview is intentionally forced and bypasses the tier map.
- **Live wide-card source — VERIFIED on a real Walrus card; owner accepted Walrus sufficiency.** The 35-card store has no Megalodon, but it contains two real saved Walrus PNGs with non-trivial capture rectangles. On the final candidate at 400×700 the Walrus list frame is 46×51.172; the viewer's card frame is 256×284.859 and the full 448×524 PNG overflows it at 331.453×387.672, so the card keeps its standard height and the art is not cropped. **Download art** is the full-PNG action. This replaces the temporary decoded fixture for the list-card/standard-height viewer check.
- **Legacy rectangle precision — VERIFIED on a real Walrus record; old 0 px claim retracted.** The old formula `.063616/.079198/.774554/.803435` did **not** match the actual saved card; the earlier “0 px” wording was a false rendered match and is removed. The pixel detector now uses `.11384/.22519/.77232/.73473` after the 8 px pad, which contains the actual card (`x=56..391, y=118..494`) on every edge. The list-thumbnail measurement above is the current evidence; the viewer uses the same card rectangle for its standard-height frame and lets the complete capture overflow rather than cropping it. Because `crop == output`, this record carries no speck-strip offset; other legacy records were not raster-tested.

## Acceptance

1. Gift dialogs with an exact Open control are opened, then their Town Key claim is clicked; only dialogs that prove gift wording or a Town Key are considered, paid/upsell/profile dialogs remain untouched, the first Open waits 1.5 s after the prompt tap, the three-action cap holds, and the banner carries the dialog/prompt/box diagnostics.
2. Dark Secret/event cards can settle without cream, with one bounded retry; every other rarity keeps the cream gate; a missing or clipped PNG shows species art rather than a blank card; the blank card remains only if the species sprite itself is unavailable.
3. Wide-art trophy cards display the **detected saved card** in the list thumbnail; the viewer sizes that same card at the standard height and lets the complete saved PNG overflow visibly instead of shrinking the card or cropping the art; metadata-less records are pixel-backfilled too, and only clipped/blob-less records keep the fallback; download is the full PNG and says so. The list frame uses the card's real pixel aspect and the card is not clipped.
4. Flow is static text in a glass pill with no wave, gradient or animation.
5. Event chimes use bell-shaped partials and distinct event motifs; the tier grid is three neutral-glass columns with full labels and a clear selected state. The owner accepted the live audition as “bell-like and distinct.”
6. The Trophy cards row is a full-width labeled control above Catch history and opens the viewer; CSV stays in the header.
7. The task record and STATE projection/continuity rows are updated; 3.9.83 is published (tag `v3.9.83` → `c000e36`; source/mirror releases live) with only the interactive fresh-profile install pending.
8. A headless jsdom harness executes the shipped panel: the Session & guards accordion is opened before its controls are read, Flow flips label and aria state without animated markup, tier chips are three columns with full labels and selected state, the Trophy cards row opens a focused viewer and restores focus, normal and wide cards fit the 46×52 thumbnail, and the viewer keeps the card at standard height while its full capture overflows the frame.
9. The live chime master and all seven tier chips were exercised: master-off disables and rejects, each chip saves off/on and plays its motif, a deselected Legendary catch is silent while the master preview is the documented forced audition, and the original all-on settings were restored and reread after a fresh remount.
10. After the owner held merge, card detection was fixed with the saved PNG's pixel rectangle and re-verified live on the real Walrus: the detected card rectangle maps to the list thumbnail edges, the viewer keeps the card at standard height with the full capture overflowing for Walrus, Cthulhu and a backfilled no-metadata card, one normal card opened normally after migration, and the final candidate passes 596/596 tests, typecheck, docs, doctor and dist freshness. The owner then lifted the hold with “Cut 3.9.83”; after the old pin’s exact-SHA CI failed on the missing test-dependency install, the owner approved moving the pin to green CI-only `c000e36` with identical release bytes. 3.9.83 was published 2026-12-01; only the interactive fresh-profile install remains pending.
