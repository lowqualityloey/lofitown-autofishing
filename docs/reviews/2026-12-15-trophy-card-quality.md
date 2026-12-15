# Trophy card image quality: Secret and Legendary follow-up

**Date:** 2026-12-15 (local; first audit 2026-12-14T14:33Z; live re-reads 2026-12-15T02:29Z and 2026-12-15T05:13Z)  
**Build audited live:** 3.9.112 (first audit); 3.9.113 (02:29Z fresh-tab read and 05:13Z Ego Lite game-tab read)  
**Viewport:** 1485×901, DPR 1, stage 520×650 (first audit); 1518×913, DPR 1, stage 540.5×675.6 (02:29Z re-read); 1506×901, DPR 1, stage 533.4×666.7 (05:13Z re-read)  
**Scope:** every record in `autofish:trophies:v1` / `cards` (raw `getAll`, no prune)  
**Status:** Phase 2 is complete and published in **3.9.115** on 2026-12-15 (tag `v3.9.115` → `9ffd999`; CI `49498033693` green; source/mirror 1,040,381 / `60614a48…`; fresh-profile PASS 11.5 s). The **3.9.115** release build is **1,040,381 bytes** / `60614a48…` (version stamp; same code as the tested `6e3e44f1…` build); an earlier 3.9.114-stamped 1,040,381-byte build was installed in Ego Lite Tampermonkey and reloaded once (version 3.9.114, panel mounted, guard 0 errors, idle; no run started). The viewer never enlarges a saved PNG past its natural pixel size, `captureCardBlob` caps width at the named bounded `CAPTURE_MAX_W = 1024` device px, and a fresh-capture check in a controlled real-Chrome harness showed that new Secret cards were still captured mid-reveal even with the old size-only steady check. The 3.9.115 build holds capture until two nearly identical inner-card frames are at least 180 ms apart (`cardFrameSteady`), using the existing gate read, one reusable sample buffer, and the existing 2500 ms cap, one retry and flagged fallback. A fresh-eyes review raised the hold from 90 ms to 180 ms because a reveal with overshoot can pause near its peak for ~120 ms; tests and an actual-sprite curve simulation confirm the hardened gate. A later fresh-eyes pass over the retry fixes found a duplicate-finish race: the 1000 ms watchdog could call `finish()` while the retry `toBlob` PNG was still encoding. `finish()` is now single-shot, tracks the held card with `trophyCardHeld` for the deferred tap, and clears wait state through `resetTrophyWait()`; `src/loop.js` was reviewed and needed no change. The Phase 1 audit found 0 fallback flags, 0 art-trimmed captures, 0 over-stripped scrims and 0 legacy JPEGs; crop/scrim and the clipped-card/no-PNG policy were not changed. Tested 180 ms build: **1,040,381 bytes**, SHA-256 `6e3e44f118dc782eb152b4261603556dbedbf21dcf6c5b7803e9638f7e75a215`; **3.9.115** release build: **1,040,381 bytes**, SHA-256 `60614a4839edcc6e1192e554d0d2feccf82cbcfa3eace793fe8167d1f6c313ff`. Live retry-fix proof (2026-12-15, build 1,040,404 / `9e7152f5…`): a normal **Blue Lobster** catch stored a settled **380×475** PNG (13,505 B, fallback null), its live viewer showed **380×475 at scale 1.0**, and a forced late **Garden Eel** catch ended at the 2500 ms cap in **2789 ms** with flagged fallback `inner-not-settled` (PNG 442×553, 15,701 B). The live run exposed and fixed two retry bugs: the loop dismissed the catch card before the 180 ms retry, and a `setTimeout` retry ran outside the post-render tick and read transparent pixels. The Ego Lite tab was restored to published **3.9.114** (**1,036,989 bytes**, SHA-256 `b64cafe8…`; tag `v3.9.114` → `6f7ec0a`; CI `49467025955`; fresh-profile PASS 12.0 s) after the proof, then the 180 ms 3.9.114-stamped build was installed in Ego Lite Tampermonkey and reloaded once. The 05:13Z raw read of the open Ego Lite game tab (loaded 3.9.113, not reloaded) held **40 records (37 PNG, 3 no PNG)** including all three Secret cards and Mermaid? 258×322. The **1,033,001-byte** viewer/cap build ran the 12-card fixed live proof (12/12 natural, 37/37 stored PNGs at scale ≤ 1). In the controlled real-Chrome harness rerun on the tested 1,040,381-byte 180 ms build, both Secret reveal scenarios stored a **357×446** PNG (**58,594 B**) with **341×389** visible card content (matching the settled card frame) at drawn scale **1.0**, and the viewer rendered it at **357×446**, natural scale **1.0**. The live proof ran on the immediately prior 1,040,404-byte build; the 3.9.115 release build differs from the harness-tested 1,040,381-byte build only by the version stamp. No live Secret catch occurred; the 357×446 Secret capture is the controlled harness result on the final 180 ms build. Final checks: focused **274/274**, timing **68/68**, full **996/996**, docs+fishserve **29/29**, typecheck **0**. The live run added rows through normal panel saving and cap/thinning; current store raw read is **40 records (35 PNG, 5 no PNG), 563,807 B (550.6 KB)** with all three old Secret rows still present. Old records were not manually changed. Release notes: [3.9.115](../releases/3.9.115.md) (published 2026-12-15).

---

## TL;DR

- **Live retry-fix proof (runtime-injected, 2026-12-15, build 1,040,404 / `9e7152f5…`):** normal **Blue Lobster** stored settled **380×475** PNG (13,505 B, no fallback, content 360×459, gradient 5.04); live viewer at 1506×901, DPR 1, stage 520×650 measured shot = figure = img **380×475**, natural **380×475**, fit **scale 1.0**. Forced late **Garden Eel** stored **442×553** PNG (15,701 B) with **`captureFallback: 'inner-not-settled'`** after **2789 ms** from the catch cue (2500 ms cap + retry overhead), card held and tapped after capture (`deferredTap: true`). Two retry bugs found live and fixed: the card was dismissed before the retry, and the `setTimeout` retry read transparent pixels outside Pixi's post-render tick; retry now runs inside `stepFrame` at the first rendered frame at/after 180 ms with a 1000 ms watchdog. Live test screenshots: [viewer](../images/live/2026-12-15-trophy-quality/live-final-blue-lobster-viewer-380x475.png) and [list](../images/live/2026-12-15-trophy-quality/live-final-trophy-list-blue-lobster-garden-eel.png). The final build after review is **1,040,381 bytes** (`6e3e44f1…`), with single-shot `finish()`/held-card hardening and a watchdog-during-retry regression test; the controlled real-Chrome Secret harness was rerun on that final 180 ms build and both scenarios stored **357×446** PNGs (**58,594 B**, content **341×389**) viewed at **357×446**, scale **1.0**. No live Secret catch occurred; the 357×446 Secret capture is the controlled harness result on the final 180 ms build, not a live catch. Ego Lite runtime was restored to published 3.9.114 after the proof, then the final build was installed in Ego Lite Tampermonkey and reloaded once: version 3.9.114, panel mounted, guard 0 errors, idle; no run started.
- **Live fixed build:** the rebuilt **1,033,001-byte** viewer/cap build ran the 12-card live proof in the **BrowserOS user tab** at **1170×840, DPR 1**: all **12 current PNG cards** render at their natural size (image = figure = `naturalWidth × naturalHeight`, scale **1.00**, no enlargement), the no-PNG Narwhal shows the **372×465** placeholder, and a live 844×500 viewport downscales Mermaid? (380×475) to **296×370**, scale **0.779**. Fixed screenshots are under `docs/images/live/2026-12-15-trophy-quality/fixed-*.png`. The published **1,036,830-byte** build / `fd612ee0…` (3.9.113) and **3.9.114** (**1,036,989 bytes**, SHA-256 `b64cafe8…`, profile-scoped trophy expiry pruning) are historical releases; both included the earlier size-only two-frame check, which the 3.9.115 build replaces after the controlled harness confirmed mid-reveal Secret captures. The 12-card proof above ran on the 1,033,001-byte viewer/cap build.
- **Historical 14:33Z audit:** all three Secret cards were small saved captures — **203×254**, **208×260** and **289×317** — and the old 465 px viewer enlarged them **1.83×**, **1.79×** and **1.47×**. Mermaid? was **258×322 shown at 373×465 (1.44×)**. Two Giant Squid were edge-clipped with no PNG, and one old Oh Boy had no PNG.
- **Current store (05:13Z re-read of the open Ego Lite game tab):** **40 records: 37 PNG, 3 no PNG**, **615.1 KB**. All three Secret cards (203×254, 208×260, 289×317) and Mermaid? 258×322 are present; the old 465 px viewer enlarged them 1.83×/1.79×/1.47×/1.44×. The store also holds Cthulhu 709×886 (old 480 cap) and five newer Christmas/Epic rows. The tab was already paused with a prior `startedAt`; the audit did not start, resume, stop, reload, click, or change the store. The 15:00Z fixed proof read 13 records from the **separate BrowserOS user tab store**, not this Ego Lite store. I did not add fake rows or re-capture old cards.
- **Phase 2 fixes the confirmed causes:** the viewer stops enlarging any saved PNG (290×363 stays 290×363, 372×465 stays 372×465, tall cards stay natural unless the stage is shorter, and a short stage still downscales); `captureCardBlob` uses the named bounded `CAPTURE_MAX_W = 1024` device-px width cap instead of 480; and a controlled real-Chrome harness confirmed that new Secret cards were still captured while the reveal was scaling in, so the 3.9.115 build adds a two-frame inner-card frame-similarity gate (two nearly identical frames at least 180 ms apart, same gate read, one reusable sample buffer, 2500 ms cap, one retry and flagged fallback kept; the hold was raised from 90 ms after review because an overshoot bounce can pause ~120 ms near its peak). The retry fixes are also single-shot: `finish()` ignores a late retry PNG after the watchdog and uses `resetTrophyWait()` for cleanup. Crop/scrim (0 art-trimmed, 0 over-stripped), legacy JPEG (0) and the no-PNG/clipped-card policy were not changed. Old PNGs cannot be re-captured.
- **Fresh Secret capture check (controlled real-Chrome harness):** before the fix, the running build stored **235×294** and **301×376** PNGs at drawn scales **0.65** and **0.837** while the settled card frame was **341×389**; the viewer showed those PNGs at natural scale 1.0, so they still looked small. Restoring the old size-only check still captured at **261×326** / **303×379** because the opaque box saturates on the inner 60% sample. After the inner-card frame-similarity fix, the controlled real-Chrome harness was rerun on the final 180 ms build (**1,040,381 bytes** / `6e3e44f1…`): both Secret reveal scenarios waited for drawn scale **1.0** and stored **357×446** PNGs (**58,594 bytes**, visible card content **341×389**) with `captureFallback: null`, `captureClipped: false` and `captureArtClipped: false`; the viewer displayed **357×446** at `naturalScale: 1`. Old stored records were not changed.

---

## What was measured

The live panel's trophy store was read directly, one raw `getAll` per snapshot. The panel's own list/prune path was not called. No reload, navigation, click, catch, keep, delete, or other store write was made during the audit. The 02:29Z re-read ran in a fresh agent tab on the same game URL; it did not reload the user's tab. The 05:13Z re-read claimed and adopted the existing Ego Lite game tab (`lofi.town`) and read it in place without reloading or navigating it. That tab was already in phase `paused` with a prior `startedAt` (`1797307713352`); the audit did not start, resume, or stop a run.

For each record the audit read:

- species, rarity, shiny/golden, keep, age, blob MIME and bytes;
- the PNG's natural size and opaque content box;
- `captureMeta.source`, `box`, `crop`, `output` and `encoded`;
- `captureFallback`, `captureClipped`, `captureArtClipped`, `captureError`;
- `captureClean.scrimPixels`, `edgeSpecks` and `removed`;
- the fitted viewer box at the real stage (520×650 first audit, 540.5×675.6 at 02:29Z, 533.4×666.7 at 05:13Z) and the 465 px reference;
- the mean absolute luma gradient (sharpness ranking) and Laplacian edge-energy score on the opaque card box.

The first snapshot had **40 records: 37 PNG, 3 no PNG**. The second raw read nine minutes later also had 40, but the live game had added one Christmas Narwhal and evicted the Whale Shark; the table below is the first complete snapshot. The worst ten were unchanged apart from the new Narwhal, which the contact sheet uses.

A third raw read at **2026-12-15T02:29:37Z** on the installed **3.9.113** build re-read the store: **40 records: 37 PNG, 3 no PNG**, **633,191 bytes (618.4 KB)**, DPR 1, viewport 1518×913, stage 540.5×675.6.

A fourth raw read at **2026-12-15T05:13:42Z** on the existing Ego Lite game tab (loaded **3.9.113**, not reloaded) found **40 records: 37 PNG, 3 no PNG**, **629,907 bytes (615.1 KB)**, DPR 1, viewport 1506×901, stage 533.4×666.7. Between reads the game replaced five rows (new Pinecone Fish, Fish-Deer, Walrus, Garden Eel and Betta; removed the prior Fish-Deer, Pinecone Fish, Walrus, one Ornated Jelly Fish and Manta Ray). The 35 records present in both reads had identical blob bytes and gradient scores. The full field table is in "Current live store audit" below.

**Variant key:** `K` = kept, `S` = shiny, `G` = golden. `Output → encoded` is the cleaned card size before the 4:5 frame and the stored PNG frame. A dash in `encoded` means an older record before that frame was recorded. `Edge energy` is the mean squared Laplacian on the opaque box; higher means more edge energy, not better image quality. The 203/208 Secret cards score high because their enlargement produces hard pixel steps.

---

## Current live store audit (2026-12-15T05:13Z)

Raw `getAll` on `autofish:trophies:v1` / `cards`; no panel list/prune, no reload, no navigation, no click, no catch, no store write. The existing Ego Lite game space (`lofi.town`) was claimed and read in place; its tab loaded **3.9.113**, panel mounted, and was **already** in phase `paused` with a prior `startedAt` (`1797307713352`). The audit did not start, resume, or stop a run. The viewport was **1506×901**, DPR **1**, stage **533.4×666.7**.

**Summary:** 40 records: 37 PNG, 3 no PNG; 629,907 bytes (615.1 KB); DPR 1; viewport 1506×901; stage 533.4×666.7. Upscale > 1.0: 12; > 1.2: 4; 480 cap hit: 5; clipped: 2; art-trimmed: 0; late fallback: 0; legacy MIME: 0; scrim over-strip: 0.

**Store changes since 02:29Z:** 40 records stayed, with five replacements in the live game (new Pinecone Fish, Fish-Deer, Walrus, Garden Eel and Betta; removed the prior Fish-Deer, Pinecone Fish, Walrus, one Ornated Jelly Fish and Manta Ray). The 35 rows present in both reads have identical blob bytes and gradient scores. The 10 worst are unchanged.

**Column keys:** `Record` = ID suffix; `Var` = `S` shiny, `G` golden, `K` kept; `Meta box` / `Source` / `Crop` / `Content box` = `x,y,w,h`; `Output` / `Encoded` = `w×h` (`Encoded` adds `@x,y`); `Clean` = `removed / scrimPixels / edgeSpecks`; `Stage display` = natural-size stage fit `w×h @scale`; `465 display` = forced 465 px viewer reference `w×h @scale`; `Scale` and `Device scale` = `stage / 465`. `scrimPixels` counts dark translucent dim-layer pixels cleared at capture; it is not an over-strip flag. No record had an over-stripped scrim warning; card frames stay intact in the decoded PNGs.

### Secret (3)

| Record | Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage display | 465 display | Scale (stage / 465) | Device scale (stage / 465) | Flags |
| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| qb0m5 | Devil's Hole Pupfish | K | 21.8h | image/png | 8,150 | 208×260 | 8,21 192×218 | 440,40,545,671 | 542,189,341,414 | 170,281,263,250 | 208×234 | 208×260 @0,13 | — | no | no | — | 24 / 327,669 / 0 | 208×260 @1.00 | 372×465 @1.79 | 1.00 / 1.79 | 1.00 / 1.79 | upscale>1.0, upscale>1.2, fx-removed=24 |
| hnhgy | Billy Bass | K | 6.4d | image/png | 8,714 | 203×254 | 8,20 187×213 | 328,44,585,716 | 438,203,365,442 | 189,311,258,244 | 203×229 | 203×254 @0,12 | — | no | no | — | 24 / 382,351 / 0 | 203×254 @1.00 | 372×465 @1.83 | 1.00 / 1.83 | 1.00 / 1.83 | upscale>1.0, upscale>1.2, fx-removed=24 |
| rfr14 | Billy Bass | K | 11.0d | image/png | 10,935 | 289×317 | 8,8 273×301 | 327,45,588,721 | 437,204.5,368,445 | 143,277,358,342 | 289×317 | — | — | no | no | — | 44 / 350,416 / 0 | 289×317 @1.00 | 424×465 @1.47 | 1.00 / 1.47 | 1.00 / 1.47 | upscale>1.0, upscale>1.2, fx-removed=44 |

### Legendary (15)

| Record | Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage display | 465 display | Scale (stage / 465) | Device scale (stage / 465) | Flags |
| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| po8qr | Cthulhu | — | 3.6h | image/png | 30,464 | 709×886 | 8,199 693×487 | 313,0,819,876 | 552,189,341,414 | 87,165,709,503 | 709×503 | 709×886 @0,191 | — | no | no | — | 6 / 542,634 / 0 | 533×667 @0.75 | 533×667 @0.75 | 0.75 / 0.75 | 0.75 / 0.75 | cap480, fx-removed=6 |
| ky8kl | White Lobster | K | 22.0h | image/png | 13,820 | 376×470 | 8,11 360×447 | 440,40,545,671 | 542,189,341,414 | 60,165,481,463 | 376×463 | 376×470 @0,3 | — | no | no | — | 21 / 229,630 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=21 |
| 01g4t | Mermaid | K | 47.5h | image/png | 14,023 | 376×470 | 8,28 360×413 | 226,0,632,734 | 384,176,316,382 | 97,180,481,454 | 376×429 | 376×470 @0,20 | — | no | no | — | 20 / 330,265 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=20 |
| asenw | Mermaid? | K | 3.6d | image/png | 9,107 | 258×322 | 9,8 240×306 | 289,38,506,619 | 384,176,316,382 | 116,204,318,322 | 256×322 | 258×322 @1,0 | — | no | no | — | 6 / 252,914 / 0 | 258×322 @1.00 | 373×465 @1.44 | 1.00 / 1.44 | 1.00 / 1.44 | upscale>1.0, upscale>1.2, fx-removed=6 |
| dyfxw | Cthulhu | K | 3.7d | image/png | 20,301 | 478×598 | 8,137 462×324 | 226,0,632,734 | 384,176,316,382 | 101,224,478,340 | 478×340 | 478×598 @0,129 | — | no | no | — | 4 / 386,400 / 0 | 478×598 @1.00 | 478×598 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=4 |
| rwo2c | Giant Squid | K | 6.2d | null | null | null | — | 150,0,901,822 | 445,173,311,377 | 0,114,901,515 | 901×515 | 480×600 @0,163 | — | yes | no | edge-clipped | 6 / 544,560 / 0 | — | — | — | — | no-png, clipped, capture-error, cap480, fx-removed=6 |
| r83xt | Giant Squid | K | 6.3d | null | null | null | — | 150,0,901,822 | 445,173,311,377 | 0,114,901,515 | 901×515 | 480×600 @0,163 | — | yes | no | edge-clipped | 11 / 544,290 / 0 | — | — | — | — | no-png, clipped, capture-error, cap480, fx-removed=11 |
| 2lcmh | Golden Goldfish | K | 6.3d | image/png | 11,693 | 376×470 | 8,31 360×408 | 289,0,623,723 | 445,173,311,377 | 98,190,475,439 | 376×424 | 376×470 @0,23 | — | no | no | — | 8 / 317,256 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=8 |
| 2gea1 | Dipterus | K | 10.5d | image/png | 55,379 | 480×433 | 7,7 466×419 | 328,45,587,721 | 437.5,204.5,367,445 | 65,200,508,458 | 508×458 | — | — | no | no | — | 5 / 280,496 / 0 | 480×433 @1.00 | 515×465 @1.07 | 1.00 / 1.07 | 1.00 / 1.07 | cap480, upscale>1.0, fx-removed=5 |
| 07ghd | Definitely not Catfish | K | 10.7d | image/png | 15,013 | 375×474 | 8,8 359×458 | 328,45,587,721 | 437.5,204.5,367,445 | 80,184,474,474 | 375×474 | — | — | no | no | — | 8 / 288,529 / 0 | 375×474 @1.00 | 375×474 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=8 |
| gylpt | Kappa | K | 10.7d | image/png | 11,764 | 376×425 | 8,8 360×409 | 328,45,587,721 | 437.5,204.5,367,445 | 76,203,482,455 | 376×425 | — | — | no | no | — | 20 / 289,270 / 0 | 376×425 @1.00 | 411×465 @1.09 | 1.00 / 1.09 | 1.00 / 1.09 | upscale>1.0, fx-removed=20 |
| bdna9 | Oh Boy Thats A Big Bass | K | 11.0d | null | null | null | — | — | — | — | — | — | — | no | no | inner-not-settled | — | — | — | — | — | no-png, capture-error |
| umbiu | Nyarlathotep | K | 11.2d | image/png | 48,500 | 480×433 | 6,6 468×421 | 253,0,736,855 | 437,204.5,368,445 | 70,120,646,583 | 646×583 | — | — | no | no | — | 7 / 446,088 / 0 | 480×433 @1.00 | 515×465 @1.07 | 1.00 / 1.07 | 1.00 / 1.07 | cap480, upscale>1.0, fx-removed=7 |
| yxapf | Kelpie | K | 11.2d | image/png | 19,992 | 379×621 | 8,8 363×605 | 327,45,588,721 | 437,204.5,368,445 | 77,37,482,621 | 379×621 | — | — | no | no | — | 20 / 264,526 / 0 | 379×621 @1.00 | 379×621 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=20 |
| 1hiwy | Oh Boy Thats A Big Bass | K | 11.3d | image/png | 27,396 | 430×703 | 8,6 414×689 | 323,0,602,816 | 436,136,376,540 | 108,0,430,703 | 430×703 | — | — | no | no | — | 0 / 286,473 / 0 | 408×667 @0.95 | 408×667 @0.95 | 0.95 / 0.95 | 0.95 / 0.95 | — |

### Christmas (8)

| Record | Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage display | 465 display | Scale (stage / 465) | Device scale (stage / 465) | Flags |
| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| tpdcj | Pinecone Fish | — | 0.3h | image/png | 15,921 | 442×553 | 8,72 426×408 | 450,40,545,671 | 552,189,341,414 | 61,174,478,454 | 442×424 | 442×553 @0,64 | — | no | no | — | 24 / 225,874 / 0 | 442×553 @1.00 | 442×553 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=24 |
| vwafs | Fish-Deer | — | 0.3h | image/png | 21,658 | 461×576 | 17,8 426×560 | 450,40,545,671 | 552,189,341,414 | 67,52,466,576 | 442×576 | 461×576 @9,0 | — | no | no | — | 8 / 198,562 / 0 | 461×576 @1.00 | 461×576 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=8 |
| gjr3c | Walrus | — | 0.5h | image/png | 19,476 | 448×560 | 8,26 432×508 | 450,40,545,671 | 552,189,341,414 | 76,104,448,524 | 448×524 | 448×560 @0,18 | — | no | no | — | 4 / 214,330 / 0 | 448×560 @1.00 | 448×560 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=4 |
| 4q4ao | Garden Eel | — | 1.0h | image/png | 15,696 | 442×553 | 8,72 426×408 | 450,40,545,671 | 552,189,341,414 | 64,189,472,439 | 442×424 | 442×553 @0,64 | — | no | no | — | 10 / 226,306 / 0 | 442×553 @1.00 | 442×553 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=10 |
| t1mq7 | Walrus | — | 3.3h | image/png | 19,477 | 448×560 | 8,26 432×508 | 450,40,545,671 | 552,189,341,414 | 76,104,448,524 | 448×524 | 448×560 @0,18 | — | no | no | — | 4 / 214,330 / 0 | 448×560 @1.00 | 448×560 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=4 |
| 1w1nv | Ornated Jelly Fish | — | 4.9h | image/png | 17,825 | 442×553 | 8,72 426×408 | 440,40,545,671 | 542,189,341,414 | 66,192,466,436 | 442×424 | 442×553 @0,64 | — | no | no | — | 8 / 226,504 / 0 | 442×553 @1.00 | 442×553 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=8 |
| 8nwzy | Shiny Garden Eel | S K | 6.9d | image/png | 16,534 | 443×554 | 8,72 427×409 | 328,44,585,716 | 438,203,365,442 | 82,219,467,437 | 443×425 | 443×554 @0,64 | — | no | no | — | 8 / 278,986 / 0 | 443×554 @1.00 | 443×554 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=8 |
| 0wzxj | Shiny Ornated Jelly Fish | S K | 10.5d | image/png | 17,020 | 443×425 | 8,8 427×409 | 328,45,587,721 | 437.5,204.5,367,445 | 82,221,467,437 | 443×425 | — | — | no | no | — | 8 / 283,297 / 0 | 443×425 @1.00 | 485×465 @1.09 | 1.00 / 1.09 | 1.00 / 1.09 | upscale>1.0, fx-removed=8 |

### Epic (4)

| Record | Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage display | 465 display | Scale (stage / 465) | Device scale (stage / 465) | Flags |
| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| k5258 | Betta | K | 0.8h | image/png | 12,247 | 372×465 | 15,8 342×449 | 450,40,545,671 | 552,189,341,414 | 61,148,478,465 | 358×465 | 372×465 @7,0 | — | no | no | — | 20 / 228,763 / 0 | 372×465 @1.00 | 372×465 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=20 |
| p1dnt | Betta | K | 30.8h | image/png | 12,222 | 372×465 | 15,8 342×449 | 289,38,506,619 | 384,176,316,382 | 37,116,469,465 | 358×465 | 372×465 @7,0 | — | no | no | — | 8 / 176,678 / 0 | 372×465 @1.00 | 372×465 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=8 |
| kq5ed | Shiny The Largest Mouth Bass | S K | 32.2h | image/png | 21,766 | 445×556 | 8,24 429×508 | 289,38,506,619 | 384,176,316,382 | 34,72,472,524 | 445×524 | 445×556 @0,16 | — | no | no | — | 18 / 150,815 / 0 | 445×556 @1.00 | 445×556 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=18 |
| icvf3 | Betta | K | 2.1d | image/png | 12,244 | 372×465 | 15,8 342×449 | 289,38,506,619 | 384,176,316,382 | 34,116,472,465 | 358×465 | 372×465 @7,0 | — | no | no | — | 20 / 176,282 / 0 | 372×465 @1.00 | 372×465 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=20 |

### Rare (2)

| Record | Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage display | 465 display | Scale (stage / 465) | Device scale (stage / 465) | Flags |
| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| li8wx | Shiny Platypus | S K | 28.5h | image/png | 13,439 | 376×470 | 8,31 360×408 | 289,38,506,619 | 384,176,316,382 | 40,160,466,436 | 376×424 | 376×470 @0,23 | — | no | no | — | 6 / 180,275 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=6 |
| 7ttm0 | Shiny Mekong Catfish | S K | 10.6d | image/png | 16,442 | 429×456 | 8,8 413×440 | 328,45,587,721 | 437.5,204.5,367,445 | 82,197,467,456 | 429×456 | — | — | no | no | — | 20 / 288,942 / 0 | 429×456 @1.00 | 437×465 @1.02 | 1.00 / 1.02 | 1.00 / 1.02 | upscale>1.0, fx-removed=20 |

### Uncommon (2)

| Record | Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage display | 465 display | Scale (stage / 465) | Device scale (stage / 465) | Flags |
| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| bq9i8 | Shiny Tuna | S K | 2.5d | image/png | 12,485 | 376×470 | 8,31 360×408 | 289,38,506,619 | 384,176,316,382 | 94,172,376,424 | 376×424 | 376×470 @0,23 | — | no | no | — | 0 / 180,401 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | — |
| 37s6m | Shiny Asian Swamp Eel | S K | 6.4d | image/png | 12,882 | 376×470 | 8,31 360×408 | 328,44,585,716 | 438,203,365,442 | 118,228,398,449 | 376×424 | 376×470 @0,23 | — | no | no | — | 10 / 284,662 / 2 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=10 |

### Common (6)

| Record | Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage display | 465 display | Scale (stage / 465) | Device scale (stage / 465) | Flags |
| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| m1bwa | Shiny Star Fish | S K | 3.1d | image/png | 11,268 | 376×470 | 8,31 360×408 | 289,38,506,619 | 384,176,316,382 | 85,169,385,427 | 376×424 | 376×470 @0,23 | — | no | no | — | 4 / 180,356 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | fx-removed=4 |
| rle4t | Shiny Lobster | S K | 3.2d | image/png | 12,013 | 376×470 | 8,31 360×408 | 289,38,506,619 | 384,176,316,382 | 94,172,376,424 | 376×424 | 376×470 @0,23 | — | no | no | — | 0 / 180,401 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | — |
| 2uahz | Shiny Sea Urchin | S K | 5.4d | image/png | 11,391 | 376×470 | 8,31 360×408 | 368,37,497,611 | 461,173,311,377 | 93,168,376,424 | 376×424 | 376×470 @0,23 | — | no | no | — | 0 / 170,854 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 / 1.00 | 1.00 / 1.00 | — |
| ovhbm | Shiny Bluegills | S K | 11.3d | image/png | 11,030 | 376×424 | 8,8 360×408 | 327,45,588,721 | 437,204.5,368,445 | 137,234,376,424 | 376×424 | — | — | no | no | — | 0 / 291,135 / 0 | 376×424 @1.00 | 412×465 @1.10 | 1.00 / 1.10 | 1.00 / 1.10 | upscale>1.0 |
| 8wf8u | Shiny Golden Shiner | S K | 11.4d | image/png | 11,336 | 375×424 | 8,8 359×408 | 327,45,588,721 | 437,204.5,368,445 | 129,231,384,427 | 375×424 | — | — | no | no | — | 4 / 291,153 / 0 | 375×424 @1.00 | 411×465 @1.10 | 1.00 / 1.10 | 1.00 / 1.10 | upscale>1.0, fx-removed=4 |
| qxfy6 | Shiny Anchovy | S K | 12.2d | image/png | 10,284 | 376×424 | 8,8 360×408 | 360,42,556,682 | 464,193.5,348,421 | 123,211,376,424 | 376×424 | — | — | no | no | — | 0 / 246,379 / 0 | 376×424 @1.00 | 412×465 @1.10 | 1.00 / 1.10 | 1.00 / 1.10 | upscale>1.0 |

### Sharpness ranking by gradient energy (37 PNGs)

Ranked by the mean absolute luma gradient on the opaque card box, from lowest (rank 1) to highest (rank 37). A higher score means stronger measured edges. A flat, clean card can score low; the 203/208 Secret cards score high because enlargement creates hard pixel steps. Laplacian edge energy is shown beside it. The 10-worst contact sheet is ranked by audit severity (missing PNG, clipped, late, art trim, legacy MIME, 480 cap, upscale), not by gradient energy alone.

| Rank | Record | Species | Rarity | PNG | Gradient energy | Laplacian energy | 465 scale | Flags |
| ---: | :--- | :--- | :--- | :---: | ---: | ---: | ---: | :--- |
| 1 | p1dnt | Betta | Epic | 372×465 | 4.23 | 1832 | 1.00 | fx-removed=8 |
| 2 | icvf3 | Betta | Epic | 372×465 | 4.33 | 1904 | 1.00 | fx-removed=20 |
| 3 | m1bwa | Shiny Star Fish | Common | 376×470 | 4.91 | 2378 | 1.00 | fx-removed=4 |
| 4 | qxfy6 | Shiny Anchovy | Common | 376×424 | 4.91 | 2439 | 1.10 | upscale>1.0 |
| 5 | 2lcmh | Golden Goldfish | Legendary | 376×470 | 4.94 | 2205 | 1.00 | fx-removed=8 |
| 6 | 8wf8u | Shiny Golden Shiner | Common | 375×424 | 4.94 | 2363 | 1.10 | upscale>1.0, fx-removed=4 |
| 7 | gylpt | Kappa | Legendary | 376×425 | 4.95 | 2161 | 1.09 | upscale>1.0, fx-removed=20 |
| 8 | 2uahz | Shiny Sea Urchin | Common | 376×470 | 5.15 | 2532 | 1.00 | — |
| 9 | ovhbm | Shiny Bluegills | Common | 376×424 | 5.22 | 2576 | 1.10 | upscale>1.0 |
| 10 | k5258 | Betta | Epic | 372×465 | 5.23 | 2481 | 1.00 | fx-removed=20 |
| 11 | 37s6m | Shiny Asian Swamp Eel | Uncommon | 376×470 | 5.34 | 2438 | 1.00 | fx-removed=10 |
| 12 | 4q4ao | Garden Eel | Christmas | 442×553 | 5.36 | 2504 | 1.00 | fx-removed=10 |
| 13 | rle4t | Shiny Lobster | Common | 376×470 | 5.43 | 2687 | 1.00 | — |
| 14 | vwafs | Fish-Deer | Christmas | 461×576 | 5.46 | 2326 | 1.00 | fx-removed=8 |
| 15 | bq9i8 | Shiny Tuna | Uncommon | 376×470 | 5.47 | 2516 | 1.00 | — |
| 16 | li8wx | Shiny Platypus | Rare | 376×470 | 5.49 | 2551 | 1.00 | fx-removed=6 |
| 17 | tpdcj | Pinecone Fish | Christmas | 442×553 | 5.50 | 2584 | 1.00 | fx-removed=24 |
| 18 | gjr3c | Walrus | Christmas | 448×560 | 5.61 | 2474 | 1.00 | fx-removed=4 |
| 19 | ky8kl | White Lobster | Legendary | 376×470 | 5.65 | 2500 | 1.00 | fx-removed=21 |
| 20 | t1mq7 | Walrus | Christmas | 448×560 | 5.67 | 2509 | 1.00 | fx-removed=4 |
| 21 | 8nwzy | Shiny Garden Eel | Christmas | 443×554 | 5.76 | 2725 | 1.00 | fx-removed=8 |
| 22 | umbiu | Nyarlathotep | Legendary | 480×433 | 5.77 | 1509 | 1.07 | cap480, upscale>1.0, fx-removed=7 |
| 23 | 1hiwy | Oh Boy Thats A Big Bass | Legendary | 430×703 | 5.77 | 2360 | 0.95 | — |
| 24 | po8qr | Cthulhu | Legendary | 709×886 | 5.77 | 2380 | 0.75 | cap480, fx-removed=6 |
| 25 | 1w1nv | Ornated Jelly Fish | Christmas | 442×553 | 5.88 | 2667 | 1.00 | fx-removed=8 |
| 26 | 7ttm0 | Shiny Mekong Catfish | Rare | 429×456 | 5.90 | 2779 | 1.02 | upscale>1.0, fx-removed=20 |
| 27 | 01g4t | Mermaid | Legendary | 376×470 | 6.18 | 3096 | 1.00 | fx-removed=20 |
| 28 | kq5ed | Shiny The Largest Mouth Bass | Epic | 445×556 | 6.28 | 2762 | 1.00 | fx-removed=18 |
| 29 | 2gea1 | Dipterus | Legendary | 480×433 | 6.33 | 1329 | 1.07 | cap480, upscale>1.0, fx-removed=5 |
| 30 | 07ghd | Definitely not Catfish | Legendary | 375×474 | 6.40 | 3204 | 1.00 | fx-removed=8 |
| 31 | 0wzxj | Shiny Ornated Jelly Fish | Christmas | 443×425 | 6.41 | 3007 | 1.09 | upscale>1.0, fx-removed=8 |
| 32 | yxapf | Kelpie | Legendary | 379×621 | 7.10 | 3564 | 1.00 | fx-removed=20 |
| 33 | rfr14 | Billy Bass | Secret | 289×317 | 7.66 | 3637 | 1.47 | upscale>1.0, upscale>1.2, fx-removed=44 |
| 34 | asenw | Mermaid? | Legendary | 258×322 | 7.71 | 3863 | 1.44 | upscale>1.0, upscale>1.2, fx-removed=6 |
| 35 | dyfxw | Cthulhu | Legendary | 478×598 | 8.69 | 3907 | 1.00 | fx-removed=4 |
| 36 | qb0m5 | Devil's Hole Pupfish | Secret | 208×260 | 9.71 | 5726 | 1.79 | upscale>1.0, upscale>1.2, fx-removed=24 |
| 37 | hnhgy | Billy Bass | Secret | 203×254 | 10.79 | 6246 | 1.83 | upscale>1.0, upscale>1.2, fx-removed=24 |

### Current Secret and Legendary verdicts (18)

Plain verdict for every Secret and Legendary record in the 05:13Z store. Display sizes use the real 533.4×666.7 stage and the old 465 px viewer reference.

| Rarity | Record | Species | PNG | Stage display | 465 display | Verdict |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| Secret | qb0m5 | Devil's Hole Pupfish | 208×260 | 208×260 @1.00 | 372×465 @1.79 | Soft from enlargement: small old capture; complete PNG, kept, no crop or late flag. Old capture cannot be re-captured. |
| Secret | hnhgy | Billy Bass | 203×254 | 203×254 @1.00 | 372×465 @1.83 | Soft from enlargement: small old capture; complete PNG, kept, no crop or late flag. Old capture cannot be re-captured. |
| Secret | rfr14 | Billy Bass | 289×317 | 289×317 @1.00 | 424×465 @1.47 | Soft from enlargement: old capture is small; complete PNG, kept, no crop or late flag. Cannot be re-captured. |
| Legendary | po8qr | Cthulhu | 709×886 | 533×667 @0.75 | 533×667 @0.75 | Sharp at stage: shown at 0.75×; complete PNG. Hit the old 480 cap (709×503 output), so pixels were lost, but it is not enlarged. |
| Legendary | ky8kl | White Lobster | 376×470 | 376×470 @1.00 | 376×470 @1.00 | Natural size at 1.00×; complete PNG. FX cleanup removed 21 detached sparkles, not card detail. |
| Legendary | 01g4t | Mermaid | 376×470 | 376×470 @1.00 | 376×470 @1.00 | Natural size at 1.00×; complete PNG. FX cleanup removed 20 detached sparkles, not card detail. |
| Legendary | asenw | Mermaid? | 258×322 | 258×322 @1.00 | 373×465 @1.44 | Soft from enlargement: only soft Legendary PNG. Small old capture; complete PNG, kept, no crop or late flag. |
| Legendary | dyfxw | Cthulhu | 478×598 | 478×598 @1.00 | 478×598 @1.00 | Natural size at 1.00×; complete PNG; sharp. |
| Legendary | rwo2c | Giant Squid | none | — | — | No screenshot: edge-clipped capture stores no PNG. Viewer shows the species placeholder; this is a missing image, not blur. |
| Legendary | r83xt | Giant Squid | none | — | — | No screenshot: edge-clipped capture stores no PNG. Viewer shows the species placeholder; this is a missing image, not blur. |
| Legendary | 2lcmh | Golden Goldfish | 376×470 | 376×470 @1.00 | 376×470 @1.00 | Natural size at 1.00×; complete PNG. FX cleanup removed 8 detached sparkles. |
| Legendary | 2gea1 | Dipterus | 480×433 | 480×433 @1.00 | 515×465 @1.07 | Soft from slight enlargement plus cap loss: old 480 cap reduced a 508×458 output; complete PNG, kept. |
| Legendary | 07ghd | Definitely not Catfish | 375×474 | 375×474 @1.00 | 375×474 @1.00 | Natural size at 1.00×; complete PNG; sharp. |
| Legendary | gylpt | Kappa | 376×425 | 376×425 @1.00 | 411×465 @1.09 | Slight enlargement to 1.09× at 465 px; complete PNG. FX cleanup removed 20 detached sparkles. |
| Legendary | bdna9 | Oh Boy Thats A Big Bass | none | — | — | No screenshot: old failed capture (`inner-not-settled`) has no PNG or metadata. Viewer shows the species placeholder; not blur. |
| Legendary | umbiu | Nyarlathotep | 480×433 | 480×433 @1.00 | 515×465 @1.07 | Soft from slight enlargement plus cap loss: old 480 cap reduced a 646×583 output; complete PNG, kept. |
| Legendary | yxapf | Kelpie | 379×621 | 379×621 @1.00 | 379×621 @1.00 | Natural size at 1.00×; complete PNG; tall card fits the stage. |
| Legendary | 1hiwy | Oh Boy Thats A Big Bass | 430×703 | 408×667 @0.95 | 408×667 @0.95 | Downscaled tall card (0.95×); complete PNG; sharp. |

**Current 10-worst contact sheets:** [native 1:1](2026-12-15-trophy-quality/current-contact-sheet-native-1x1.png) · [465 px viewer](2026-12-15-trophy-quality/current-contact-sheet-viewer-465.png). Both are drawn from the 05:13Z raw read at 05:15Z. The 10 shown are the two Giant Squid (no PNG), the old Oh Boy (no PNG), the three Secret cards, Mermaid? 258×322, Dipterus, Nyarlathotep and Cthulhu 709×886 (old 480 cap).

## Live fixed-build proof (2026-12-14T15:00Z)

The rebuilt **1,033,001-byte** `dist/autofish.user.js` (viewer/cap build) was run in the **BrowserOS user tab** after the old panel was unmounted. That tab held the separate 13-card store and gave the 12-card proof below. The 2026-12-15 check measured **37/37 stored PNGs at scale ≤ 1** in the Ego Lite store. The published **3.9.114** build (1,036,989 bytes, with the profile-scoped expiry prune fix and the earlier size-only two-frame check) was installed in Ego Lite Tampermonkey: after one reload in an agent tab on 2026-12-15 the panel mounts, `__fish.version` is 3.9.114, the phase is `idle` with `startedAt` null; no run was started. The 3.9.115 build replaces that size-only timing check with the inner-card frame-similarity check; it was runtime-injected into the Ego Lite tab for the live proof in the next section (build 1,040,404, not installed in Tampermonkey). The 1,033,001-byte viewer/cap proof above is unchanged, and the fresh Secret capture evidence is from the controlled real-Chrome harness below. The 05:13Z audit read the existing game tab in place without reload; it still loaded 3.9.113 and was already paused with a prior `startedAt`. The game socket was already disconnected during the 1,033,001-byte proof; no run was started, stopped or reloaded, and no catch, keep or clear action was made. The viewport was **1170×840**, DPR **1**, stage **497.3×621.6**.

The raw store read at **15:00:30Z** ran in the **BrowserOS user tab**, a separate browser store from the 40-card Ego Lite store. It held **13 records: 12 PNG, 1 no PNG**, all in `default`, totaling **160.2 KB**. None of its record IDs match the 40-card Ego Lite store.

| Card | Rarity | ID suffix | Natural PNG | Image | Figure | Scale | Result |
| :--- | :--- | :--- | :---: | :---: | :---: | ---: | :--- |
| Marlin | Epic | `luy5f` | 409×511 | 409×511 | 409×511 | 1.00 | natural |
| Sun Fish | Epic | `mibfs` | 466×582 | 466×582 | 466×582 | 1.00 | natural |
| Narwhal | Christmas | `wj6pb` | none | — | — | — | placeholder 372×465; `img:null` |
| Fried Egg Jellyfish | Epic | `b0we8` | 376×470 | 376×470 | 376×470 | 1.00 | natural |
| Betta | Epic | `alk3j` | 372×465 | 372×465 | 372×465 | 1.00 | natural |
| Betta | Epic | `fq2w0` | 372×465 | 372×465 | 372×465 | 1.00 | natural |
| Shiny Leech | Common | `nbajw` | 376×470 | 376×470 | 376×470 | 1.00 | natural |
| Shiny Softshell Turtle | Rare | `knor4` | 378×472 | 378×472 | 378×472 | 1.00 | natural |
| Shiny Mudfish | Uncommon | `ege7h` | 376×470 | 376×470 | 376×470 | 1.00 | natural |
| Shiny White Sucker | Common | `b7rgo` | 376×470 | 376×470 | 376×470 | 1.00 | natural |
| Kelpie | Legendary | `skcr8` | 496×620 | 496×620 | 496×620 | 1.00 | natural; tall but fits |
| Mermaid? | Legendary | `scuo7` | 380×475 | 380×475 | 380×475 | 1.00 | natural |
| Shiny Puffer Fish | Uncommon | `nrkpe` | 376×424 | 376×424 | 376×424 | 1.00 | natural |

All 12 PNGs have image = figure = natural; `__panel.lastTrophyFit.scale` is **1**, so no image is enlarged. The two tallest current cards, Kelpie **496×620** and Sun Fish **466×582**, fit the **497.3×621.6** stage at natural size. The no-PNG Narwhal shows the **372×465** placeholder with `img:null` and no error.

At a temporary live viewport of **844×500**, DPR **1**, the stage became **296×370**. Mermaid? **380×475** rendered at **296×370**, scale **0.779**, and image = figure = 296×370; it did not overflow. The viewport was reset to 1170×840.

The 14:33Z snapshot's Secret cards (`hnhgy`, `qb0m5`, `rfr14`) and old Mermaid? (`asenw`) belong to the Ego Lite 40-card store. They were not in the separate BrowserOS 13-card store read at 15:00Z. They were still present in the Ego Lite 02:29Z and 05:13Z re-reads; no records were removed or restored. The 15:00Z fixed proof used the BrowserOS store's Mermaid? `scuo7` at **380×475**, not 258×322. I did not add store rows, re-capture, or fake art. Their exact old sizes are covered by the focused tests; their fixed live before/after is not possible without the old blobs. The 05:13Z Ego Lite raw read is the authority for what remains.

**Store bytes:** **160.2 KB** across the 12 PNGs in the BrowserOS 15:00Z store. The 14:33Z Ego Lite audit measured **632.3 KB** across 37 PNGs; the 02:29Z Ego Lite re-read measured **618.4 KB** across 37 PNGs; the 05:13Z Ego Lite re-read measured **615.1 KB** across 37 PNGs. The named **CAPTURE_MAX_W = 1024** device-px cap is in the Phase 2 working-tree dist; the store-byte estimate is in "Store byte estimate" below.

**Fixed live screenshots:**

- [fixed-mermaid-380x475.png](../images/live/2026-12-15-trophy-quality/fixed-mermaid-380x475.png) — current Mermaid?, natural 380×475.
- [fixed-kelpie-496x620.png](../images/live/2026-12-15-trophy-quality/fixed-kelpie-496x620.png) — tall Legendary, natural 496×620.
- [fixed-betta-372x465.png](../images/live/2026-12-15-trophy-quality/fixed-betta-372x465.png) — 372×465 reference, natural.
- [fixed-narwhal-no-png.png](../images/live/2026-12-15-trophy-quality/fixed-narwhal-no-png.png) — no-PNG placeholder 372×465.
- [fixed-short-stage-mermaid-296x370.png](../images/live/2026-12-15-trophy-quality/fixed-short-stage-mermaid-296x370.png) — 844×500 stage, downscaled 296×370.

**Before evidence:** [secret-208x260-shown-372x465.png](../images/live/2026-12-15-trophy-quality/secret-208x260-shown-372x465.png), [legendary-mermaid-258x322-shown-373x465.png](../images/live/2026-12-15-trophy-quality/legendary-mermaid-258x322-shown-373x465.png), and [legendary-giant-squid-no-png.png](../images/live/2026-12-15-trophy-quality/legendary-giant-squid-no-png.png).

### Live catch proof (2026-12-15, build 1,040,404)

The **1,040,404-byte** `dist/autofish.user.js` (SHA-256 `9e7152f58f5cb380fa205b11c62d57688275450aca3e9a64c503b08f053bd6cb`) was injected into the existing Ego Lite game tab at 1506×901, DPR 1, and fished live. No Tampermonkey install or manual store edit was made. The published 3.9.114 runtime was restored into the tab after the proof. The final build after the fresh-eyes review is **1,040,381 bytes** (SHA-256 `6e3e44f118dc782eb152b4261603556dbedbf21dcf6c5b7803e9638f7e75a215`); it differs from the live-proof build only by the single-shot `finish()`/held-card guard and its regression test, and was verified by the full suite, typecheck, docs/fishserve tests and the controlled real-Chrome Secret harness rather than by another live catch. The final build was installed in Ego Lite Tampermonkey (stored source 1,040,381 bytes / `6e3e44f1…`, enabled) and the game tab was reloaded once: `__fish.version` 3.9.114, `__panel.mounted` true, guard tickErrors 0, phase idle, running false; no run was started.

| Live catch | Build | Row / ID | Stored PNG | Content box, gradient | Flags | Live viewer |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Normal Blue Lobster (Epic), settled | live-proof 1,040,404 | `1797319116607:ebkqo` | **380×475**, **13,505 B** | 10,8 **360×459**, gradient **5.04** | fallback null, error null, clipped false, artClipped false; clean removed 6, edgeSpecks 0, scrimPixels 229,111 | stage **520×650**: shot = figure = img **380×475**, natural **380×475**, fit **scale 1.0**, `targetH: 475` ([screenshot](../images/live/2026-12-15-trophy-quality/live-final-blue-lobster-viewer-380x475.png)) |
| Normal Blue Lobster (Epic), settled | earlier 1,039,072 | `1797317729820:7t3lk` | **380×475**, **13,520 B** | 10,8 **360×459**, gradient **5.07** | fallback null, error null, clipped false, artClipped false | not opened separately; replaced by the newer duplicate during normal duplicate thinning |
| Normal Ocean Man (Legendary), settled | earlier 1,037,637 | `1797316768752:07p3w` | **376×470**, **12,298 B** | **360×408**, gradient **5.38** | fallback null, clipped false; clean removed 44, edgeSpecks 2, scrimPixels 230,812 | live fit **scale 1.0**, image/figure/shot 376×470 |
| Forced late Garden Eel (Christmas) | live-proof 1,040,404 | `1797319027776:bvhxp` | **442×553**, **15,701 B** | 8,72 **426×408**, gradient **4.85** | **`captureFallback: 'inner-not-settled'`**, error null, clipped false, artClipped false; meta settled false, output 442×424, encoded 442×553@0,64; clean removed 0, edgeSpecks 0, scrimPixels 226,756 | not opened; list shows the “Late capture” badge ([list screenshot](../images/live/2026-12-15-trophy-quality/live-final-trophy-list-blue-lobster-garden-eel.png)) |

The live-proof normal **Blue Lobster** (build 1,040,404) stored the same dimensions and content geometry as the earlier fixed-build duplicate: 380×475 PNG, visible content 360×459, fallback null, settled true. Its gradient energy 5.04 is level with 5.07 on the earlier duplicate; the live Ocean Man measured 5.38 against 5.24 for the old-audit Ocean Man row (the old 376×470 row was above the 465 px floor and was not upscaled by the old viewer). The live Blue Lobster is 475 px tall, so scale 1.0 also would have been its old-viewer fit; the correction for cards shorter than 465 px is verified by the 12-card BrowserOS live proof, the 37/37 stored-PNG scale check, the real-Chrome layout test and the focused native-size tests, not by a live sub-465 capture here. No live Secret catch occurred; the 357×446 settled Secret capture with 341×389 content is the controlled real-Chrome harness result on the final 180 ms build (1,040,381 bytes).

The forced late Garden Eel was armed by wrapping `AutoFishTiming.isCardSettled()` to return `false`, forcing the one retry to miss and the 2500 ms cap to expire. The live hook measured **2789 ms** from the catch cue to the `onTrophy` callback with `deferredTap: true`; the trace showed attempt 0 `gateFrac 0.6`, retry at +183 ms `gateFrac 0.78`, `p0 [0,0,0,191]`, `opaqueFrac 1`, `plausible true`. The row persisted with `captureFallback: 'inner-not-settled'` and a real PNG, not a hang or a blank readback. The log recorded “catch card held for trophy retry” and the card was tapped only after capture finished.

**Live-found retry bugs and fixes.** Earlier live forced attempts on Narwhal (`1797317412738:1jq24`) and Walrus (`1797317705482:u4lcg`) stored no PNG (`captureError: 'inner-not-settled'`). They exposed two real bugs: (1) `src/loop.js` dismissed the catch card before the 180 ms retry, so the retry had no rendered card to capture; (2) the retry was scheduled by `setTimeout`, which ran outside Pixi's post-render tick, so WebGL readback returned transparent `[0,0,0,0]` pixels (`opaqueFrac 0`). The fixes hold the catch card while `F.trophyRetryPending` is true and run the retry inside `stepFrame` at the first rendered frame at/after the 180 ms due time; `finish()` taps the held card after capture, and a 1000 ms watchdog clears the wait and routes to `capture-retry-no-frame` if no frame renders. `resetTrophyWait()` clears the pending/due/timer state. The two failed attempts remain in the store as no-PNG rows with `captureError: 'inner-not-settled'` (not manually deleted).

**Fresh-eyes review hardening.** A second pass over the retry code found a duplicate-finish race: the 1000 ms watchdog could fire while the retry `toBlob` PNG was still encoding, allowing `finish()` to deliver a second result and tap. `finish()` is now single-shot (`trophyFinished`), keeps an explicit held-card flag (`trophyCardHeld`) for the deferred tap, and clears wait state through `resetTrophyWait()`. `src/loop.js`'s pending hold and `stepFrame` due call were reviewed and needed no change. `tests/timing.test.js` adds `a watchdog during an in-flight retry delivers one result and ignores the late PNG`.

**Store after live proof (read-only raw `getAll`):** **40 records: 35 PNG, 5 no PNG, 563,807 bytes (550.6 KB)**. The three old Secret rows are still present (`qb0m5` 8,150 B, `hnhgy` 8,714 B, `rfr14` 10,935 B). The live run added Ocean Man, the final Blue Lobster, the forced Garden Eel fallback and the failed Narwhal/Walrus no-PNG rows through normal panel saving; the 40-card cap/duplicate thinning replaced some older unkept rows as part of normal operation. No record was manually edited or deleted.

After the proof the Ego Lite tab was restored to the published **3.9.114** script: `__fish.version === '3.9.114'`, `AutoFishTiming.cardSizeSteady` is a function, `AutoFishTiming.cardFrameSteady` is undefined, test flags are cleared, phase is `running`, `startedAt` `1797307713352` is preserved, and `catchCount` continued at 250. The installed Tampermonkey extension was not modified.

---

## Secret cards (historical audit)

The three Secret records are the only cards in the store that are both small and soft. All are complete PNGs, kept, with no clipped or late flag. This section is the 14:33Z Ego Lite snapshot. Those records were not in the separate BrowserOS 15:00Z store used for the fixed-build check. They were still in the Ego Lite 02:29Z and 05:13Z re-reads; no records were removed or restored.

| Record | Age | PNG | Card content | Viewer | Output → encoded | Cause |
| :--- | ---: | :---: | :---: | :---: | :---: | :--- |
| Billy Bass `hnhgy` | 5.8d | 203×254 | 187×213 | 372×465 · 1.83× | 203×229 → 203×254 | 465 px minimum |
| Devil's Hole Pupfish `qb0m5` | 7.1h | 208×260 | 192×218 | 372×465 · 1.79× | 208×234 → 208×260 | 465 px minimum |
| Billy Bass `rfr14` | 10.4d | 289×317 | 273×301 | 424×465 · 1.47× | 289×317 → — | 465 px minimum |

The live check on the 7.1-hour Pupfish measured `__panel.lastTrophyFit` as **372×465, scale 1.788**, from a **208×260** PNG. The stage was 520×650, so the 465 px target was the only limit; the stage could have shown it larger. The live screenshot is [secret-208x260-shown-372x465.png](../images/live/2026-12-15-trophy-quality/secret-208x260-shown-372x465.png).

The three PNGs are lossless and complete. `captureArtClipped` is false on all three; `captureClipped` is false; `captureFallback` is null. The `captureClean.removed` values (24, 24, 44) are detached FX components, not the card frame. The large `scrimPixels` counts are the dark dim layer around the card. The audit found no evidence that the scrim strip cut the card itself.

The immediate cause is the old 465 px minimum. The deeper cause is the stored size: the captured Secret cards are 187–273 px of card content, while the regular cards in the same store are 360–466 px. The capture source box is similar (341–368 px wide in both groups), so the difference is in the card content the game produced, not in the card-box detector. The store cannot say why the game drew these Secret cards smaller; old records cannot be re-captured. Stopping the enlargement is the only honest fix for the existing PNGs.

---

## Legendary cards (historical audit)

Fifteen Legendary records: twelve PNG, three no PNG. This section is the 14:33Z snapshot; the 02:29Z and 05:13Z re-reads also hold 15 Legendary records, with a new Cthulhu 709×886 in place of Ocean Man. The current per-record verdicts are in the 05:13Z audit section above.

| Record | Age | State | Saved PNG | Viewer | Finding |
| :--- | ---: | :--- | :---: | :---: | :--- |
| Giant Squid `rwo2c` | 5.6d | clipped, kept | none | placeholder | Art reached the screen edge; no PNG stored |
| Giant Squid `r83xt` | 5.7d | clipped, kept | none | placeholder | Art reached the screen edge; no PNG stored |
| Oh Boy Thats A Big Bass `bdna9` | 10.4d | no meta, kept | none | placeholder | Old `inner-not-settled`; no PNG |
| Mermaid? `asenw` | 3.0d | kept | 258×322 | 373×465 · 1.44× | Only soft Legendary PNG |
| Dipterus `2gea1` | 9.9d | kept, capped | 480×433 | 515×465 · 1.07× | Output 508×458 reduced to 480 |
| Nyarlathotep `umbiu` | 10.5d | kept, capped | 480×433 | 515×465 · 1.07× | Output 646×583 reduced to 480 |
| Kappa `gylpt` | 10.1d | kept | 376×425 | 411×465 · 1.09× | Slight enlargement only |
| Ocean Man `s4cqc` | 1.1h | — | 376×470 | 376×470 · 1.00× | Natural |
| White Lobster `ky8kl` | 7.3d | kept | 376×470 | 376×470 · 1.00× | Natural |
| Mermaid `01g4t` | 32.8h | kept | 376×470 | 376×470 · 1.00× | Natural |
| Cthulhu `dyfxw` | 3.0d | kept | 478×598 | 478×598 · 1.00× | Natural |
| Golden Goldfish `2lcmh` | 5.7d | kept | 376×470 | 376×470 · 1.00× | Natural |
| Definitely not Catfish `07ghd` | 10.1d | kept | 375×474 | 375×474 · 1.00× | Natural |
| Kelpie `yxapf` | 10.6d | kept | 379×621 | 379×621 · 1.00× | Natural, contained |
| Oh Boy Thats A Big Bass `1hiwy` | 10.7d | kept | 430×703 | 408×667 · 0.95× | Tall card scaled down |

**Mermaid?** is the only Legendary screenshot with softness. Its live fit was **373×465, scale 1.444**, from a 258×322 PNG. The screenshot is [legendary-mermaid-258x322-shown-373x465.png](../images/live/2026-12-15-trophy-quality/legendary-mermaid-258x322-shown-373x465.png).

**Giant Squid** is not a low-quality screenshot. There is no screenshot. Both records are `captureClipped` with `captureError: edge-clipped`; the 0.65 grown capture reached the canvas edge at 901×822, the final crop was 901×515, and the panel deliberately stores no blob for a clipped card. The list shows “Art cropped ×2”; the viewer shows “Card capture reached the screen edge; no screenshot saved.” The live screenshot is [legendary-giant-squid-no-png.png](../images/live/2026-12-15-trophy-quality/legendary-giant-squid-no-png.png). The footer says “1 missing” because it counts clipped records separately; all three no-PNG records show the viewer placeholder.

**Oh Boy Thats A Big Bass** (`bdna9`) is an old failed capture with no `captureMeta` and no PNG. It predates the current retry/fallback path. It cannot be re-captured.

The two capped records lost pixels before storage: Dipterus 508→480 wide (×0.945), Nyarlathotep 646→480 (×0.743). The viewer then showed the 480×433 PNG at 515×465 (1.07×). The cap is a separate quality loss, not the cause of the Secret softness.

**Current Cthulhu 709×886 (`po8qr`, 05:13Z):** the newest Legendary is a 709×886 PNG from a 709×503 output; the 480 cap still applied, but the viewer downscales it to 533×667 (0.75×) at the 05:13Z stage, so it is not enlarged. It is sharp at the stage; the cap discarded pixels that a 1024 cap would keep.

---

## Causes, in order

1. **The viewer's 465 px minimum.** Any saved PNG shorter than 465 px was enlarged. All three Secret cards and Mermaid? fall in that group; the 05:13Z re-read has **12 PNGs upscaled > 1.0** and **4 > 1.2**. This is the direct cause of the visible softness.
2. **Early capture while the card was still growing (confirmed later by the 2026-12-15 controlled harness).** The Secret cards are 187–273 px wide; the regular cards are 360–466 px. The fixed read box was 341–368 px wide for both groups, and the same species (Billy Bass) stored at 203 px and 289 px from boxes of 365 and 368. The 2% cream gate checks colour shares only, so a dark card can pass while its reveal is still scaling it up; the fixed 450 ms wait could then capture it at 56–79% of full size. The Phase 1 audit itself found **0** `captureFallback` records and **0** fallback flags, so that snapshot could not prove the timing path; the controlled harness later reproduced the mid-reveal capture on the running build (see "Timing (fresh Secret capture check)" below). The old records cannot be made sharper without a new catch. The 05:13Z re-read still holds all three Secret cards and Mermaid? 258×322.
3. **The 480 px capture cap.** Five captures hit it. Two Giant Squid records were clipped and their PNG dropped; the three stored capped PNGs in the 05:13Z re-read are Dipterus, Nyarlathotep and Cthulhu 709×886 (the first snapshot's fifth was Narwhal). The cap removes real pixels before the viewer sees them.
4. **No-PNG records.** The two Giant Squid cards are edge-clipped; the old Oh Boy Thats A Big Bass is an unsettled capture. These show the placeholder, not a low-quality image. The 05:13Z re-read has the same three no-PNG records.
5. **Not the cause:** PNG is lossless; there are **0** legacy JPEG blobs, **0** late fallbacks, **0** art-trimmed records and no evidence of scrim over-stripping. The 05:13Z re-read confirms the same zeros. The `captureClean.removed` counts are detached FX. The game's `quality` text (“Fine”, “Pristine”) is catch quality, not image quality.

The Phase 1 audit found **0** late/mid-animation fallback frames (`captureFallback: 'inner-not-settled'`), so the initial Phase 2 pass left timing unchanged. A continuing controlled real-Chrome harness on the running build then confirmed that new Secret cards were still captured mid-reveal: the relaxed 2% cream gate passes before the card is full size, and the 450 ms wait can finish while the card is still growing. The 3.9.115 build therefore replaces the old size-only check with the two-frame inner-card frame-similarity gate described below; the one 180 ms retry, the 450 ms animation wait, the 2500 ms settle cap and the flagged fallback remain. The old small Secret PNGs cannot be enlarged back to detail.

---

## First 40-record snapshot (2026-12-14T14:33Z)

### Secret (3)

| Species | Variant | Saved PNG | Card box | Viewer | Output → encoded | Age | Edge energy | Flags |
| :--- | :--- | :---: | :---: | :---: | :---: | ---: | ---: | :--- |
| Billy Bass | K | 203×254 · 8.5 KB | 187×213 | 372×465 · 1.83× | 203×229 → 203×254 | 5.8d | 6246 | FX removed 24 |
| Devil's Hole Pupfish | K | 208×260 · 8.0 KB | 192×218 | 372×465 · 1.79× | 208×234 → 208×260 | 7.1h | 5726 | FX removed 24 |
| Billy Bass | K | 289×317 · 10.7 KB | 273×301 | 424×465 · 1.47× | 289×317 → — | 10.4d | 3637 | FX removed 44 |

### Legendary (15)

| Species | Variant | Saved PNG | Card box | Viewer | Output → encoded | Age | Edge energy | Flags |
| :--- | :--- | :---: | :---: | :---: | :---: | ---: | ---: | :--- |
| Giant Squid | K | none | — | placeholder | 901×515 → 480×600 | 5.6d | — | NO PNG, clipped, 480 cap hit, FX removed 6 |
| Giant Squid | K | none | — | placeholder | 901×515 → 480×600 | 5.7d | — | NO PNG, clipped, 480 cap hit, FX removed 11 |
| Oh Boy Thats A Big Bass | K | none | — | placeholder | — → — | 10.4d | — | NO PNG |
| Mermaid? | K | 258×322 · 8.9 KB | 240×306 | 373×465 · 1.44× | 256×322 → 258×322 | 3.0d | 3863 | FX removed 6 |
| Dipterus | K | 480×433 · 54.1 KB | 466×419 | 515×465 · 1.07× | 508×458 → — | 9.9d | 1329 | 480 cap hit, FX removed 5 |
| Nyarlathotep | K | 480×433 · 47.4 KB | 468×421 | 515×465 · 1.07× | 646×583 → — | 10.5d | 1509 | 480 cap hit, FX removed 7 |
| Kappa | K | 376×425 · 11.5 KB | 360×409 | 411×465 · 1.09× | 376×425 → — | 10.1d | 2161 | FX removed 20 |
| Ocean Man | — | 376×470 · 11.8 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 1.1h | 2423 | FX removed 20 |
| White Lobster | K | 376×470 · 13.5 KB | 360×447 | 376×470 · 1.00× | 376×463 → 376×470 | 7.3h | 2500 | FX removed 21 |
| Mermaid | K | 376×470 · 13.7 KB | 360×413 | 376×470 · 1.00× | 376×429 → 376×470 | 32.8h | 3096 | FX removed 20 |
| Cthulhu | K | 478×598 · 19.8 KB | 462×324 | 478×598 · 1.00× | 478×340 → 478×598 | 3.0d | 3907 | FX removed 4 |
| Golden Goldfish | K | 376×470 · 11.4 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 5.7d | 2205 | FX removed 8 |
| Definitely not Catfish | K | 375×474 · 14.7 KB | 359×458 | 375×474 · 1.00× | 375×474 → — | 10.1d | 3204 | FX removed 8 |
| Kelpie | K | 379×621 · 19.5 KB | 363×605 | 379×621 · 1.00× | 379×621 → — | 10.6d | 3564 | FX removed 20 |
| Oh Boy Thats A Big Bass | K | 430×703 · 26.8 KB | 414×689 | 408×667 · 0.95× | 430×703 → — | 10.7d | 2360 | — |

### Christmas (8)

| Species | Variant | Saved PNG | Card box | Viewer | Output → encoded | Age | Edge energy | Flags |
| :--- | :--- | :---: | :---: | :---: | :---: | ---: | ---: | :--- |
| Narwhal | — | 480×600 · 47.8 KB | 466×514 | 480×600 · 1.00× | 526×579 → 480×600 | 1.8h | 1355 | 480 cap hit, FX removed 8 |
| Shiny Ornated Jelly Fish | S K | 443×425 · 16.6 KB | 427×409 | 485×465 · 1.09× | 443×425 → — | 9.9d | 3007 | FX removed 8 |
| Ornated Jelly Fish | — | 442×553 · 17.5 KB | 426×408 | 442×553 · 1.00× | 442×424 → 442×553 | 0.1h | 2708 | FX removed 8 |
| Pinecone Fish | — | 442×553 · 15.7 KB | 426×408 | 442×553 · 1.00× | 442×424 → 442×553 | 1.0h | 2633 | FX removed 10 |
| Pinecone Fish | — | 442×553 · 15.7 KB | 426×408 | 442×553 · 1.00× | 442×424 → 442×553 | 1.3h | 2704 | FX removed 8 |
| Walrus | — | 442×553 · 18.9 KB | 426×508 | 442×553 · 1.00× | 442×524 → 442×553 | 1.5h | 2450 | FX removed 10 |
| Fish-Deer | — | 461×576 · 21.4 KB | 426×560 | 461×576 · 1.00× | 442×576 → 461×576 | 1.6h | 2335 | FX removed 10 |
| Shiny Garden Eel | S K | 443×554 · 16.1 KB | 427×409 | 443×554 · 1.00× | 443×425 → 443×554 | 6.2d | 2725 | FX removed 8 |

### Epic (4)

| Species | Variant | Saved PNG | Card box | Viewer | Output → encoded | Age | Edge energy | Flags |
| :--- | :--- | :---: | :---: | :---: | :---: | ---: | ---: | :--- |
| Whale Shark | — | 435×544 · 17.5 KB | 419×499 | 435×544 · 1.00× | 435×515 → 435×544 | 0.0h | 3018 | FX removed 39 |
| Betta | K | 372×465 · 11.9 KB | 342×449 | 372×465 · 1.00× | 358×465 → 372×465 | 16.1h | 1832 | FX removed 8 |
| Shiny The Largest Mouth Bass | S K | 445×556 · 21.3 KB | 429×508 | 445×556 · 1.00× | 445×524 → 445×556 | 17.6h | 2762 | FX removed 18 |
| Betta | K | 372×465 · 12.0 KB | 342×449 | 372×465 · 1.00× | 358×465 → 372×465 | 36.7h | 1904 | FX removed 20 |

### Common (6)

| Species | Variant | Saved PNG | Card box | Viewer | Output → encoded | Age | Edge energy | Flags |
| :--- | :--- | :---: | :---: | :---: | :---: | ---: | ---: | :--- |
| Shiny Bluegills | S K | 376×424 · 10.8 KB | 360×408 | 412×465 · 1.10× | 376×424 → — | 10.7d | 2576 | — |
| Shiny Golden Shiner | S K | 375×424 · 11.1 KB | 359×408 | 411×465 · 1.10× | 375×424 → — | 10.8d | 2363 | FX removed 4 |
| Shiny Anchovy | S K | 376×424 · 10.0 KB | 360×408 | 412×465 · 1.10× | 376×424 → — | 11.6d | 2439 | — |
| Shiny Star Fish | S K | 376×470 · 11.0 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 2.5d | 2378 | FX removed 4 |
| Shiny Lobster | S K | 376×470 · 11.7 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 2.6d | 2687 | — |
| Shiny Sea Urchin | S K | 376×470 · 11.1 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 4.8d | 2532 | — |

### Rare (2)

| Species | Variant | Saved PNG | Card box | Viewer | Output → encoded | Age | Edge energy | Flags |
| :--- | :--- | :---: | :---: | :---: | :---: | ---: | ---: | :--- |
| Shiny Mekong Catfish | S K | 429×456 · 16.1 KB | 413×440 | 437×465 · 1.02× | 429×456 → — | 10.0d | 2779 | FX removed 20 |
| Shiny Platypus | S K | 376×470 · 13.1 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 13.9h | 2551 | FX removed 6 |

### Uncommon (2)

| Species | Variant | Saved PNG | Card box | Viewer | Output → encoded | Age | Edge energy | Flags |
| :--- | :--- | :---: | :---: | :---: | :---: | ---: | ---: | :--- |
| Shiny Tuna | S K | 376×470 · 12.2 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 44.2h | 2516 | — |
| Shiny Asian Swamp Eel | S K | 376×470 · 12.6 KB | 360×408 | 376×470 · 1.00× | 376×424 → 376×470 | 5.8d | 2438 | FX removed 10 |

---

## Contact sheets

The first snapshot's ten worst records are shown at native 1:1 and at the old 465 px viewer size. The native sheet is smaller on purpose; the viewer sheet shows the enlargement.

- [contact-sheet-native-1x1.png](../images/live/2026-12-15-trophy-quality/contact-sheet-native-1x1.png) — first snapshot (14:42Z).
- [contact-sheet-viewer-465.png](../images/live/2026-12-15-trophy-quality/contact-sheet-viewer-465.png) — first snapshot, 465 px viewer.
- [current-contact-sheet-native-1x1.png](2026-12-15-trophy-quality/current-contact-sheet-native-1x1.png) — current store (05:15Z).
- [current-contact-sheet-viewer-465.png](2026-12-15-trophy-quality/current-contact-sheet-viewer-465.png) — current store, 465 px viewer.

The first pair is from the later 14:42Z read, so its Narwhal is the new copy and the Whale Shark is not present. The current pair is drawn at 05:15Z from the 05:13Z store and shows Cthulhu 709×886 instead of the Narwhal.

---

## Fix implemented

Phase 2 implements the confirmed causes: the 465 px viewer enlargement, the 480 px capture width cap, and the early Secret capture confirmed by the controlled real-Chrome harness. The audit found no confirmed crop/scrim, legacy JPEG or no-PNG policy defect, so those remain unchanged (see "Guardrails kept and findings not acted on" below).

### Viewer

Before Phase 2, the 465 px minimum enlarged a 203×254 card to 372×465 (1.83×); after Phase 2 it shows 203×254 at 1.00×.

`panel.js`:

- `trophyCardFit()` uses `scale = min(stageW / nw, stageH / nh, 1)` for every orientation and aspect ratio. It never enlarges a saved PNG.
- `sizeTrophyShot()` uses `targetH = min(nh, availH)` before the fit. A 290×363 capture shows **290×363**; a 372×465 capture shows **372×465**; a 203×254 shows **203×254**; a wide 480×433 shows **480×433**; a tall card keeps its natural size unless the stage is shorter; a short stage still scales it down. The old <=465 floor is gone in code, not masked with CSS `image-rendering`.
- The 465 px placeholder still uses the fixed 372×465 card standard. A missing screenshot is not a saved PNG and is still shown at the reference size.
- The `__panel.lastTrophyFit` probe now reports `targetH` as the natural/stage limit, and `scale` is never above 1 for a saved card.

### Capture cap

`autofish.js`:

- `captureCardBlob` uses the named bounded constant `const CAPTURE_MAX_W = 1024;` in device pixels. It downscales only when `cleaned.w > CAPTURE_MAX_W`; 600 px and 646 px captures keep their native pixels, and a wider capture is bounded to 1024 wide. The old 480 cap reduced 508, 526 and 646 wide captures before storage.
- `meta.output` records the cleaned size before the bound, and `meta.encoded` records the canonical 4:5 frame after it. Existing 480-wide PNGs stay as they are; the cap affects new captures only. A 1400 px fixture encodes to exactly 1024×1280.

### Timing (fresh Secret capture check)

The controlled harness loads the real built `dist/autofish.user.js` in real headless Chrome at **1506×901, DPR 1**. It uses the real panel save path into a throwaway profile's IndexedDB and the real panel lightbox CSS/sizing fixture. The card sprite is cropped from the actual Secret lightbox screenshot (visible card **341×389**, default box `{x:552, y:189, w:341, h:414}`, center `(722.5, 396)` on a 1506×901 canvas with the dim scrim). The harness hooks Secret text (`Devil's Hole Pupfish` and `Billy Bass`, `Secret`, `0.01kg`, `Decent`, `$1600`) and calls the real `recordCatch` path every ~100 ms while the card scales in. Two reveal scenarios run: Devil's Hole Pupfish over 1200 ms from scale 0.25→1.0, and Billy Bass over 900 ms from scale 0.45→1.0. The settled on-screen card frame is **341×389** in both.

Before the fix, with the timing gate absent, the harness captured mid-reveal at drawn scale **0.65** / **0.837**: the stored PNGs were **235×294** (34,599 bytes; visible content 219×250) and **301×376** (51,225 bytes; visible content 285×324), with `captureFallback: null`, `captureClipped: false` and `captureArtClipped: false`. The viewer displayed them at their natural size (scale 1.0), so they still looked small next to the settled card. Restoring the earlier size-only check still captured at drawn scale **0.724** / **0.843** (**261×326** and **303×379**): the inner gate read is only 205×248 at this viewport, and an opaque bounding box computed from it saturates once the card grows past that sample, so two frames looked equal while the card kept scaling.

The final build now uses `cardFrameSteady()` in `src/timing.js`. The gate read itself is sampled on a fixed 3 px grid into one reusable buffer per catch; each tick is compared with the first frame of the hold, and a frame that differs by more than the small tolerance replaces the reference and resets the hold. A changed-mean channel difference above 1.5 or more than 4% of sample points changing by more than 8 levels counts as movement; sub-threshold shimmer is tolerated. The hold is **180 ms** (raised from 90 ms after a fresh-eyes review: on the actual card sprite, a 1200 ms back-out reveal was accepted at scale **1.073** with the 90 ms hold, while 180 ms rejected the ~120 ms overshoot pause). This uses the same gate read, so it adds **no extra canvas read** and allocates once per catch rather than once per tick. The 450 ms animation wait, 2500 ms settle cap, one bounded 180 ms retry and flagged fallback remain in place; `resetTrophyWait()` clears the deadline, animation clock and frame reference at catch start, surface reset, clear, tune and after capture.

The controlled real-Chrome harness script was rebuilt for this rerun from the fixture described above (the earlier temp script had been removed during cleanup). It was rerun on the final **1,040,381-byte / 180 ms** build after the review hardening:

| Scenario | Reveal | Captured at (onTrophy) | Drawn scale at capture | Stored PNG | Visible card content | Viewer image | Viewer scale | Flags |
| :--- | :---: | ---: | ---: | :---: | :---: | :---: | ---: | :--- |
| Devil's Hole Pupfish | 1200 ms, 0.25→1.0 | 1581 ms (logged 1469 ms) | **1.0** | **357×446** · 58,594 B | **341×389** (x8 y28) | **357×446** | **1.00** (fit `targetH: 446`) | fallback null, clipped false, artClipped false, error null |
| Billy Bass | 900 ms, 0.45→1.0 | 1270 ms (logged 1206 ms) | **1.0** | **357×446** · 58,594 B | **341×389** (x8 y28) | **357×446** | **1.00** (fit `targetH: 446`) | fallback null, clipped false, artClipped false, error null |

Both stored records carried `captureMeta.source {x:552,y:189,w:341,h:414}`, `box {x:450,y:40,w:545,h:671}`, `crop {x:94,y:154,w:357,h:405}`, `output 357×405`, `encoded 357×446 @0,20`, `extra: 0`, `clipped: false`, `artClipped: false`, `settled: true`; `captureClean` had `edgeSpecks: 0`, `removed: 0`, `scrimPixels: 233046`; `captureError` was null. Both scenarios used the same locked 341×389 card sprite cropped from the actual Secret screenshot, so their stored PNG bytes and measured gradient (4.51) are equal. The viewer fixture used the real stage **520×650** at 1506×901: shot, figure and image all **357×446**, `naturalWidth/Height 357×446`, fit `targetH: 446`, `scale: 1`. The visible card content in the PNG is **341×389**, exactly the settled on-screen card frame **341×389**, at effective scale **1.0**. The new Secret catch is therefore full-size, settled, complete and sharp, and it no longer looks small. Old stored records were left untouched.

### Store byte estimate (no live-store write)

The 05:13Z raw read totals **629,907 bytes (615.1 KB)** across 37 PNGs. The audit flagged five rows with cleaned output width above 480 (`cap480`):

- Cthulhu `po8qr` is already stored at **709×886** (30,464 bytes), so the 1024 cap does not change its stored size.
- The two Giant Squid clipped rows (`rwo2c`, `r83xt`) have **no PNG** (0 bytes). The clipped-card policy is unchanged, so they still add 0 bytes.
- Dipterus `2gea1` is stored at **480×433** (55,379 bytes) from a 508×458 output. Scaling the existing PNG bytes by the output pixel area gives 55,379 × (508×458)/(480×433) ≈ **61,993 bytes** (+6,614).
- Nyarlathotep `umbiu` is stored at **480×433** (48,500 bytes) from a 646×583 output. The same output-area ratio gives 48,500 × (646×583)/(480×433) ≈ **87,885 bytes** (+39,385).

Estimated total for the same 37 PNGs with those two capped captures kept at full width: **~675,906 bytes (660.1 KB)**, an increase of **~45,999 bytes (44.9 KB, +7.3%)**. This uses the existing audit metadata and capture output-size math (PNG bytes scaled by opaque output pixel area; canonical transparent 4:5 padding compresses to near zero). No live store or IndexedDB was written; the current 480-wide PNGs stay unchanged until a new catch replaces them. For the canonical 4:5 frame, `fitCardAspect` gives Dipterus 508×635 and Nyarlathotep 646×808; the extra transparent padding compresses to near zero.

### Guardrails kept and findings not acted on

- **Timing gate — added after the fresh-capture harness and hardened on review.** The Phase 1 audit found **0** late/mid-animation fallback flags, but the controlled harness showed that new Secret cards were still captured mid-reveal, including with the older size-only check. The 3.9.115 build requires two nearly identical inner-card frames at least **180 ms** apart (`cardFrameSteady`) before accepting; the sample comes from the existing gate read into one reusable buffer, so it adds no canvas read. The 450 ms animation wait, 2500 ms settle cap, one bounded 180 ms retry and flagged fallback stay unchanged. The live-proof build below (1,040,404) found and fixed two retry-scheduling bugs (card dismissed too early; retry outside the post-render tick); a later fresh-eyes pass made `finish()` single-shot so a watchdog firing during retry encoding cannot deliver twice.
- **Crop/scrim — not changed.** The audit found **0** art-trimmed records (`captureArtClipped`), **0** over-stripped scrims and **0** legacy JPEG blobs. A crop is not blur; no blur fix is claimed for the crop case. `stripCardScrim`, speck cleanup and the JPEG path are unchanged.
- **No-PNG/clipped-card policy — not changed.** A clipped card frame still stores `blob: null`; the list and viewer still show the species art/plain placeholder. Storing a new cut PNG with a badge would be a separate product decision. The current no-PNG records are the two Giant Squid and the old Oh Boy.
- **No re-capture and no custom art or fake compositing.** The store holds only the saved PNGs, so the old Secret cards cannot be enlarged back to detail.

### Expected result from the fix (old-card fixtures)

| Card | Before | After |
| :--- | :---: | :---: |
| Secret 203×254 | 372×465 · 1.83× | 203×254 · 1.00× |
| Secret 208×260 | 372×465 · 1.79× | 208×260 · 1.00× |
| Secret 289×317 | 424×465 · 1.47× | 289×317 · 1.00× |
| Secret 290×363 | 372×465 · 1.28× | 290×363 · 1.00× |
| Mermaid? 258×322 | 373×465 · 1.44× | 258×322 · 1.00× |
| Betta 372×465 | 372×465 · 1.00× | 372×465 · 1.00× |
| Wide 480×433 | 515×465 · 1.07× | 480×433 · 1.00× |
| Oh Boy 430×703 | 408×667 · 0.95× | 408×667 · 0.95× |
| Short stage | contained | contained |

The old-card rows above are test expectations, not fixed live captures; those records were in the Ego Lite store, not in the separate BrowserOS 15:00Z store, and the Ego Lite 05:13Z re-read still holds them. The live 12-card table above is the measured fixed-viewer result from the 1,033,001-byte build. The 1,040,404-byte build was runtime-injected and live-proven in Ego Lite for a normal settled Blue Lobster capture and a forced late Garden Eel fallback (see the live catch proof above); the final 1,040,381-byte build after review adds the single-shot `finish()` guard and was checked by the full suite, typecheck, docs/fishserve tests and the rerun controlled real-Chrome Secret harness. No live Secret catch occurred; the fresh Secret 357×446 capture end to end (341×389 content, viewer 357×446 at scale 1.0) is the controlled real-Chrome harness result on the final 180 ms build. The cards will be smaller but sharp. A 203×254 card cannot show 465 px of real detail. Any optional “Fill” view would enlarge it again, so it is not the default.

---

## Verification

| Check | Result |
| :--- | :--- |
| Focused trophy/render/timing/panel/layout/simulator suite | **274/274 pass**, 0 skipped (`node --test tests/trophy-render.test.js tests/timing.test.js tests/trophy-ui.test.js tests/trophy-layout-browser.test.js tests/panel.test.js tests/simulator.test.js`; real-Chrome layout ran) |
| Timing tests | **68/68 pass** (includes the real `recordCatch` VM test and retry-hold/watchdog regression); timing+simulator **87/87** |
| Full suite (Git Bash) | **996 pass, 0 fail, 0 skipped** of 996; the real-Chrome layout ran |
| Typecheck (`tsc --noEmit`) | **0** |
| Fishserve + docs tests | **29/29 pass** (fishserve 25 + docs 4; includes dist build sync) |
| Phase 2 userscript build | **1,040,381 bytes**, SHA-256 `6e3e44f118dc782eb152b4261603556dbedbf21dcf6c5b7803e9638f7e75a215`, rebuilt with `node build-userscript.js`; runtime-injected for the previous live proof build (1,040,404); final build installed in Ego Lite Tampermonkey, stored source hash matched, reloaded once, version 3.9.114, panel mounted, guard 0 errors, idle, no run started |
| Fresh Secret capture harness (controlled real Chrome, final 180 ms build) | Both Secret reveal scenarios captured at drawn scale **1.0**; stored PNG **357×446**, **58,594 B**, visible content **341×389** = settled frame; viewer shot/figure/image **357×446**, `naturalScale/scale: 1`; `captureFallback: null`, `captureClipped: false`, `captureArtClipped: false`, `captureError: null`; onTrophy at **1581 ms** / **1270 ms**; before fix: **235×294** and **301×376** at scales 0.65/0.837 |
| Fresh-eyes retry review | `finish()` single-shot guard (`trophyFinished`) and held-card flag (`trophyCardHeld`) added; watchdog-during-in-flight-retry regression test passes; `src/loop.js` reviewed unchanged |
| **Live retry-proof normal catch** (2026-12-15, runtime injection, build 1,040,404) | Blue Lobster (Epic), row `1797319116607:ebkqo`: PNG **380×475**, **13,505 B**, content 10,8 **360×459**, gradient **5.04**, `captureFallback: null`, `captureError: null`, clipped/artClipped false; live viewer stage 520×650: shot = figure = img **380×475**, natural **380×475**, fit **scale 1.0** |
| **Live retry-proof forced late catch** (2026-12-15, runtime injection, build 1,040,404) | Garden Eel (Christmas), row `1797319027776:bvhxp`: forced gate miss, **2789 ms** from catch cue to `onTrophy` (2500 ms cap + retry), flagged **`captureFallback: 'inner-not-settled'`**, PNG **442×553**, **15,701 B**, content 8,72 **426×408**, gradient **4.85**, `deferredTap: true`; retry read opaque (`p0 [0,0,0,191]`, `opaqueFrac: 1`) |
| Review hardening (180 ms hold, actual Secret sprite) | Simulated back-out/soft/elastic reveals at 10/30/60 FPS, 900/1200 ms: with 90 ms hold a 1200 ms back-out was accepted at **1.073×**; with 180 ms all accepted at **0.999–1.001×**. Real `recordCatch` VM test: 120 ms overshoot pause rejected, final frame logs after 180 ms, gate miss ends at 2500 ms and resets state |
| Published builds (historical) | 3.9.113: **1,036,830 bytes**, SHA-256 `fd612ee0…` (viewer/cap and earlier two-frame check); 3.9.114: **1,036,989 bytes**, SHA-256 `b64cafe8f2494d20f2fdd1f5754a6a4db2204fe96baec932d064e25ff00a2223`, tag `v3.9.114` → `6f7ec0a`, CI `49467025955`, fresh-profile PASS 12.0 s |
| Store bytes (Ego Lite 14:33Z / BrowserOS 15:00Z / Ego Lite 02:29Z / Ego Lite 05:13Z) | **632.3 KB** across 37 PNGs / **160.2 KB** across 12 PNGs / **618.4 KB** across 37 PNGs / **615.1 KB** across 37 PNGs |
| Store byte estimate (1024 cap, no live write) | **629,907 → ~675,906 bytes** (+45,999; **615.1 → 660.1 KB**, +7.3%) for the same 37 PNGs |
| Old 3.9.112 live probe (before fix) | Secret 208×260 → **372×465, scale 1.788**; Mermaid? 258×322 → **373×465, scale 1.444**; Giant Squid → **372×465 placeholder** |
| Fixed live layout (BrowserOS 15:00Z, historical viewer/cap build) | **1,033,001-byte build**: **12/12 current PNGs natural**: image = figure = natural; scale **1.00**, no enlargement; Narwhal placeholder **372×465**, `img:null`; tall Kelpie **496×620** and Sun Fish **466×582** natural; 844×500 stage downscaled Mermaid? to **296×370** (0.779) |
| Current live store (05:13Z re-read) | **40 records: 37 PNG, 3 no PNG**, **615.1 KB**; all three Secret cards and Mermaid? 258×322 present; 12 upscaled > 1.0, 4 > 1.2; 5 cap hits; 2 clipped; 0 late/JPEG/art-trim/over-strip. Read in place on the open Ego Lite game tab (3.9.113, no reload/navigation/click); tab already paused with a prior `startedAt` |
| Current live store (after live proof build 1,040,404, raw `getAll`) | **40 records: 35 PNG, 5 no PNG**, **563,807 B (550.6 KB)**; all three old Secret rows present (`qb0m5` 8,150 B, `hnhgy` 8,714 B, `rfr14` 10,935 B); live run added Ocean Man, Blue Lobster, Garden Eel fallback and failed Narwhal/Walrus no-PNG rows via normal panel saving; cap/thinning replaced older unkept rows; no manual store edit; Ego Lite tab restored to published 3.9.114, phase running |

New and updated tests cover the native viewer at `290×363` (stays `290×363`), `372×465` (stays `372×465`), `176×230`, `203×254`, `208×260`, `258×322`, `289×317`, a wide `480×433` landscape capture, a tall `430×703` card contained by the stage, the short `300×200` stage downscale, and the real-Chrome layout figures. Capture tests cover a **600 px** cleaned capture that keeps its pixels above 480 and at or below 1024, and a **1400 px** capture that encodes to exactly **1024×1280** while the cleaned width stays >1024; both assert the named `const CAPTURE_MAX_W = 1024;`. The timing-gate tests cover the 3 px sample, 1 px read, hold reset on growth, same-bounds changed-pixel detection (the case the old size box missed), a 120 ms overshoot pause rejected by the 180 ms hold, shimmer tolerance, buffer reuse, reset helpers, and an executable VM run of the real `recordCatch` path through changing frames, a gate miss and the 2500 ms cap. The live retry fixes are covered by `tests/timing.test.js` (card held while retry pending, 180 ms due time, one extra capture, flagged fallback, deferred tap, watchdog clear and stale no-op, plus a watchdog during an in-flight retry delivering one result and ignoring the late PNG) and `tests/simulator.test.js` 7b (pending retry blocks taps/spaces; retry runs inside `stepFrame` only at/after due time).

The viewer behavior is verified by the historical 12-card live proof on the 1,033,001-byte viewer/cap build plus the live Blue Lobster viewer measurement (**380×475 at scale 1.0**, build 1,040,404), the focused tests and the real-Chrome layout test. The 1,040,404-byte build passed the full suite, typecheck and fishserve build-sync test, and was runtime-injected into the Ego Lite tab for live normal and forced-late catches. The final build (**1,040,381 bytes**, single-shot `finish()`/held-card hardening) passed the full suite, typecheck and fishserve build sync; the controlled real-Chrome Secret harness was rerun on that final 180 ms build and both Secret reveal scenarios stored settled 357×446 PNGs (content 341×389, viewer 357×446 at scale 1.0). The live normal/forced-late proof was not rerun on the final 1,040,381-byte build; it ran on 1,040,404. The final build was installed in Ego Lite Tampermonkey and reloaded once: version 3.9.114, panel mounted, guard 0 errors, idle; no run was started. No live Secret catch occurred. The Ego Lite tab was restored to published 3.9.114 after the live proof and before the final install. The old Secret/Mermaid? records remain in the store (no manual edits) and their exact fixed live result was not opened, but their sizes are covered by tests. The live probe above is old behavior and cause evidence.

---

## Limitations and open choices

- The 15:00Z fixed proof read 13 records from the separate BrowserOS user tab store and did not include the old Secret/Mermaid? rows; those remain in the Ego Lite 05:13Z re-read. Their exact fixed live after result is still not shown because the fixed viewer was not used to open them; the tests cover `203×254`, `208×260`, `258×322` and `289×317`, plus the real-Chrome `203×254` and `258×322` layout.
- The old Secret cards stay small and cannot be re-captured. A new Secret caught at the current window can produce a 376×470 PNG; the viewer will then show it at native size.
- The clipped-card policy is unchanged. If the owner wants a new edge-clipped capture stored as a cut PNG with an “Art cropped” badge instead of the placeholder, that is a separate decision. The 05:13Z snapshot's no-PNG records were the two Giant Squid and the old Oh Boy; the live proof also added the failed Narwhal and Walrus no-PNG rows. They show the placeholder.
- The 480→1024 cap applies to new captures. The old capped PNGs from the audit (Dipterus 480×433, Nyarlathotep 480×433) are still in the 05:13Z snapshot; Cthulhu is already 709×886. The named cap is in the final dist. Store bytes were measured again after the live proof: **563,807 B (550.6 KB)** across 35 PNGs; the 05:13Z audit was 629,907 B (615.1 KB) across 37 PNGs. The earlier +44.9 KB estimate assumed PNG bytes scale with output pixel area; the current store total is a live raw read after normal save/cap/thinning changes from the live run.
- No optional Fill control was added. The approved plan made it optional; the default is native size.
- **Timing change live-proven for a normal settled catch and a forced late fallback, but not for a live Secret reveal:** the live proof build (1,040,404) normal Blue Lobster stored a settled 380×475 PNG (fallback null) and the forced late Garden Eel reached the 2500 ms cap (2789 ms from cue) with flagged fallback `inner-not-settled`. The controlled real-Chrome harness was rerun on the final 1,040,381-byte 180 ms build through the real panel save path and a throwaway IndexedDB; both Secret reveal scenarios waited for drawn scale 1.0 and stored the full 357×446 PNG (content 341×389, viewer 357×446 at scale 1.0). The live proof was not repeated on the final build after the single-shot `finish()` hardening; the new watchdog-during-retry regression test and the full suite cover it. No live Secret catch occurred; the old Secret records still have their small stored PNGs.
- **Crop/scrim not acted on:** 0 art-trimmed captures, 0 over-stripped scrims and 0 legacy JPEGs; no crop/scrim change was made, and no blur fix is claimed for the crop case.
- **Final build installed in Ego Lite Tampermonkey:** the final Phase 2 dist (**1,040,381 bytes**, `6e3e44f1…`) passed the full test suite, typecheck and fishserve build sync; it adds the single-shot `finish()`/held-card guard to the 1,040,404-byte build that was runtime-injected into the Ego Lite tab for the live normal and forced-late proof. The final build was installed in Ego Lite Tampermonkey (stored source hash matched), and the game tab was reloaded once: version 3.9.114, panel mounted, guard 0 errors, idle, no run started. It was not live-proven again. The earlier live 12-card viewer proof and the 37/37 native-scale check used the 1,033,001-byte viewer/cap build and published builds.
- The 13-card read at 15:00Z came from the separate BrowserOS user tab store, not the Ego Lite store. The Ego Lite store held 40 records at 14:33Z, 14:42Z, 02:29Z and 05:13Z. No records were lost or restored. The 05:13Z re-read still has the old Secret and Mermaid? records; I did not delete them by hand.
- The open Ego Lite game tab was already paused with a prior `startedAt` before the 05:13Z read. The audit did not start, resume, stop, reload, click, catch, or change the store.
- **The live proof used the real game tab and changed store rows through normal operation:** the live-proof run (build 1,040,404) added Ocean Man, Blue Lobster, the forced Garden Eel fallback and the failed Narwhal/Walrus no-PNG rows; the 40-card cap/duplicate thinning replaced older unkept rows. No record was manually edited or deleted. All three old Secret rows remain. After the proof the tab was restored to published 3.9.114 with the run still active (`startedAt` preserved, `catchCount` 250).

---

## Files changed

- `panel.js` — saved-PNG viewer fit caps at natural pixel size; 465 px placeholder unchanged; profile-scoped expiry prune from the prior fix remains.
- `autofish.js` — named bounded `CAPTURE_MAX_W = 1024` capture width cap; `recordCatch` keeps the 450 ms animation wait, one retry and flagged fallback and uses the 180 ms inner-card similarity gate (`cardFrameSteady`, `F.trophyCore`); `resetTrophyGate`/`resetTrophyWait` clear wait state; live retry fixes hold the card while retry is pending, defer the tap into `finish()`, and run the retry inside the loop tick with a 1000 ms no-frame watchdog; fresh-eyes review made `finish()` single-shot (`trophyFinished`) with an explicit held-card flag (`trophyCardHeld`) so a watchdog firing during retry encoding cannot deliver twice.
- `src/loop.js` — hold the catch card while `F.trophyRetryPending`; run `F.trophyRetryDue()` inside `stepFrame` at the first rendered frame at/after the 180 ms due time; watchdog clears the pending retry and finishes with `capture-retry-no-frame` if no frame renders.
- `src/timing.js` — replaced the saturating size-only helpers with one `cardFrameSteady()` helper; 180 ms two-frame inner-card similarity gate with a reused sample buffer.
- `tests/trophy-render.test.js` — native 290×363, 372×465, 480×433 landscape, 176×230 and other audited sizes; tall contain; short-stage downscale; named cap tested at 600 px preserved and 1400 px capped to 1024×1280.
- `tests/trophy-ui.test.js` — focused cross-profile expiry pruning test (existing).
- `tests/trophy-layout-browser.test.js` — real-Chrome native 176×230, 203×254 and 258×322 checks (existing).
- `tests/panel.test.js` — placeholder-reference wording (existing).
- `tests/timing.test.js` — steady-frame assertions, including 1 px read, growth reset, same-bounds changed-pixel reset, 120 ms overshoot rejection by the 180 ms hold, shimmer tolerance and buffer reuse; real `recordCatch` VM test for the wait, overshoot, gate miss, 2500 ms cap and state resets; retry-hold tests for the 180 ms due time, one extra capture, flagged fallback, deferred tap, watchdog stale no-op and a watchdog during an in-flight retry delivering one result and ignoring the late PNG.
- `tests/simulator.test.js` — simulator 7b verifies the pending retry hold blocks taps/spaces and the retry runs only in `stepFrame` at/after the due time.
- `dist/autofish.user.js` — 3.9.115 release build: **1,040,381 bytes**, SHA-256 `60614a4839edcc6e1192e554d0d2feccf82cbcfa3eace793fe8167d1f6c313ff`, rebuilt with `node build-userscript.js`; same code as the tested 1,040,381-byte `6e3e44f1…` build plus the 3.9.115 version stamp; two consecutive builds are byte-identical. An earlier 1,040,381-byte build was installed in Ego Lite Tampermonkey and reloaded once (idle; no run started). Published history: 3.9.114 was 1,036,989 bytes; 3.9.113 was 1,036,830 bytes.
- `AUTOFISH.md` — Phase 2 final-build note; historical release notes remain.
- `docs/README.md` — index entry for this review.
- `docs/reviews/2026-12-15-trophy-card-quality.md` — this review.
- `docs/images/live/2026-12-15-trophy-quality/` — three old before screenshots, five fixed live screenshots, two first-snapshot contact sheets, and two live proof screenshots (build 1,040,404: `live-final-blue-lobster-viewer-380x475.png`, `live-final-trophy-list-blue-lobster-garden-eel.png`).
- `docs/reviews/2026-12-15-trophy-quality/` — two current-store contact sheets (native 1:1 and 465 px viewer), redrawn from the 05:13Z raw read.

## Release 3.9.115

- Published 2026-12-15: [release note](../releases/3.9.115.md), [publication plan](../releases/3.9.115-publication-plan.md), [manifest](../releases/3.9.115.json).
- Build **1,040,381 bytes** / SHA-256 `60614a4839edcc6e1192e554d0d2feccf82cbcfa3eace793fe8167d1f6c313ff`; header/core `3.9.115`; two consecutive builds are byte-identical.
- The 3.9.115 build differs from the harness-tested 180 ms build (`6e3e44f1…`) only by the version stamp; it was not separately live-caught. Release checks: focused 274/274; timing 68/68; full 996/996; docs+fishserve 29/29; typecheck 0.
- Published 2026-12-15: tag `v3.9.115` → `9ffd999`; CI `49498033693` green; source `08:31:30Z`, mirror `08:32:00Z`; `release.js --check` 0; stable URL HTTP 200; `releases/latest` v3.9.115; fresh-profile PASS 11.5 s (3.9.115, panel mounted, guard 0, 266×589 px).
