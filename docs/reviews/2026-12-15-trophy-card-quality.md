# Trophy card image quality: Secret and Legendary follow-up

**Date:** 2026-12-15 (local; first audit 2026-12-14T14:33Z; live re-read 2026-12-15T02:29Z)  
**Build audited live:** 3.9.112 (first audit); 3.9.113 (live re-read)  
**Viewport:** 1485×901, DPR 1, stage 520×650 (first audit); 1518×913, DPR 1, stage 540.5×675.6 (re-read)  
**Scope:** every record in `autofish:trophies:v1` / `cards` (raw `getAll`, no prune)  
**Status:** audit complete; viewer upscale, 480 px capture cap and early Secret capture fixed; the **1,036,830-byte** build (with the two-frame size check) is installed in Ego Lite Tampermonkey (3.9.113) and its panel mounts; the **1,033,001-byte** viewer/cap build is the one that ran the 2026-12-15 live proof (12/12 natural, 37/37 PNGs at scale ≤ 1); the live re-read at 02:29Z held **40 records (37 PNG, 3 no PNG)** including all three Secret cards and Mermaid? 258×322; both native-size fixes ship in 3.9.113, published 2026-12-15; the profile-scoped trophy expiry prune fix ships in 3.9.114 (published 2026-12-15; tag `v3.9.114` → `6f7ec0a`; CI `49467025955`; build **1,036,989 bytes**, SHA-256 `b64cafe8…`; fresh-profile PASS 12.0 s).

---

## TL;DR

- **Live fixed build:** the rebuilt **1,033,001-byte** viewer/cap build ran the 12-card live proof in the **BrowserOS user tab** at **1170×840, DPR 1**: all **12 current PNG cards** render at their natural size (image = figure = `naturalWidth × naturalHeight`, scale **1.00**, no enlargement), the no-PNG Narwhal shows the **372×465** placeholder, and a live 844×500 viewport downscales Mermaid? (380×475) to **296×370**, scale **0.779**. Fixed screenshots are under `docs/images/live/2026-12-15-trophy-quality/fixed-*.png`. The published **1,036,830-byte** build / `fd612ee0…` (3.9.113) adds the two-frame size check and is now installed in Ego Lite; its panel mounts on reload, but the 12-card proof above ran on the 1,033,001-byte build.
- **Historical 14:33Z audit:** all three Secret cards were small saved captures — **203×254**, **208×260** and **289×317** — and the old 465 px viewer enlarged them **1.83×**, **1.79×** and **1.47×**. Mermaid? was **258×322 shown at 373×465 (1.44×)**. Two Giant Squid were edge-clipped with no PNG, and one old Oh Boy had no PNG.
- **Current store (02:29Z re-read):** **40 records: 37 PNG, 3 no PNG**, **618.4 KB**. All three Secret cards (203×254, 208×260, 289×317) and Mermaid? 258×322 are present; the old 465 px viewer enlarged them 1.83×/1.79×/1.47×/1.44×. The store also holds a new Cthulhu 709×886 (480 cap) and Manta Ray. The 15:00Z fixed proof read 13 records from the **separate BrowserOS user tab store**, not this Ego Lite store. I did not add fake rows or re-capture old cards.
- The fix stops the viewer from enlarging any saved PNG and raises the capture width cap from 480 to **1024** device pixels. A two-frame size check now stops a Secret card from being captured while its reveal is still growing. Old PNGs cannot be re-captured. The clipped-card policy is unchanged.

---

## What was measured

The live panel's trophy store was read directly, one `getAll` per snapshot. The panel's own list/prune path was not called. No reload of the game tab, click, catch, keep, delete, or other store write was made during the audit. The 02:29Z re-read ran in a fresh agent tab on the same game URL; it did not reload the user's tab.

For each record the audit read:

- species, rarity, shiny/golden, keep, age, blob MIME and bytes;
- the PNG's natural size and opaque content box;
- `captureMeta.source`, `box`, `crop`, `output` and `encoded`;
- `captureFallback`, `captureClipped`, `captureArtClipped`, `captureError`;
- `captureClean.scrimPixels`, `edgeSpecks` and `removed`;
- the fitted viewer box at the real 520×650 stage and the 465 px reference;
- a Laplacian edge-energy score on the opaque card box.

The first snapshot had **40 records: 37 PNG, 3 no PNG**. The second raw read nine minutes later also had 40, but the live game had added one Christmas Narwhal and evicted the Whale Shark; the table below is the first complete snapshot. The worst ten were unchanged apart from the new Narwhal, which the contact sheet uses.

A third raw read at **2026-12-15T02:29:37Z** on the installed **3.9.113** build re-read the store: **40 records: 37 PNG, 3 no PNG**, **633,191 bytes (618.4 KB)**, DPR 1, viewport 1518×913, stage 540.5×675.6. The full field table is in "Current live store audit" below.

**Variant key:** `K` = kept, `S` = shiny, `G` = golden. `Output → encoded` is the cleaned card size before the 4:5 frame and the stored PNG frame. A dash in `encoded` means an older record before that frame was recorded. `Edge energy` is the mean squared Laplacian on the opaque box; higher means more edge energy, not better image quality. The 203/208 Secret cards score high because their enlargement produces hard pixel steps.

---

## Current live store audit (2026-12-15T02:29Z)

Raw `getAll` on `autofish:trophies:v1` / `cards`; no panel list/prune, no reload of the game tab, no click, no catch, no store write. The read ran in a fresh agent tab on the same game URL; the user's game tab was not reloaded. The panel was mounted on **3.9.113**, phase `idle`, `startedAt` null, `running` false. The viewport was **1518×913**, DPR **1**, stage **540.5×675.6**.

**Summary:** 40 records: 37 PNG, 3 no PNG; 633,191 bytes (618.4 KB); DPR 1; viewport 1518×913; stage 540.5×675.6. Upscale > 1.0: 12; > 1.2: 4; 480 cap hit: 5; clipped: 2; art-trimmed: 0; late fallback: 0; legacy MIME: 0; scrim over-strip: 0.

### Secret (3)

| Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage | 465 | Scale | Dev | Flags |
| :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | ---: | ---: | :--- |
| Devil's Hole Pupfish | K | 19.1h | image/png | 8,150 | 208×260 | 192×218 | 440,40,545,671 | 542,189,341,414 | 170,281,263,250 | 208×234 | 208×260 | — | no | no | — | 24 / 327,669 / 0 | 208×260 @1.00 | 372×465 @1.79 | 1.79 | 1.79 | upscale>1.0, upscale>1.2, fx-removed=24 |
| Billy Bass | K | 6.3d | image/png | 8,714 | 203×254 | 187×213 | 328,44,585,716 | 438,203,365,442 | 189,311,258,244 | 203×229 | 203×254 | — | no | no | — | 24 / 382,351 / 0 | 203×254 @1.00 | 372×465 @1.83 | 1.83 | 1.83 | upscale>1.0, upscale>1.2, fx-removed=24 |
| Billy Bass | K | 10.9d | image/png | 10,935 | 289×317 | 273×301 | 327,45,588,721 | 437,204.5,368,445 | 143,277,358,342 | 289×317 | — | — | no | no | — | 44 / 350,416 / 0 | 289×317 @1.00 | 424×465 @1.47 | 1.47 | 1.47 | upscale>1.0, upscale>1.2, fx-removed=44 |

### Legendary (15)

| Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage | 465 | Scale | Dev | Flags |
| :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | ---: | ---: | :--- |
| Cthulhu | — | 0.9h | image/png | 30,464 | 709×886 | 693×487 | 313,0,819,876 | 552,189,341,414 | 87,165,709,503 | 709×503 | 709×886 | — | no | no | — | 6 / 542,634 / 0 | 540×675 @0.76 | 540×675 @0.76 | 0.76 | 0.76 | cap480, fx-removed=6 |
| White Lobster | K | 19.2h | image/png | 13,820 | 376×470 | 360×447 | 440,40,545,671 | 542,189,341,414 | 60,165,481,463 | 376×463 | 376×470 | — | no | no | — | 21 / 229,630 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | fx-removed=21 |
| Mermaid | K | 44.8h | image/png | 14,023 | 376×470 | 360×413 | 226,0,632,734 | 384,176,316,382 | 97,180,481,454 | 376×429 | 376×470 | — | no | no | — | 20 / 330,265 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | fx-removed=20 |
| Mermaid? | K | 3.5d | image/png | 9,107 | 258×322 | 240×306 | 289,38,506,619 | 384,176,316,382 | 116,204,318,322 | 256×322 | 258×322 | — | no | no | — | 6 / 252,914 / 0 | 258×322 @1.00 | 373×465 @1.44 | 1.44 | 1.44 | upscale>1.0, upscale>1.2, fx-removed=6 |
| Cthulhu | K | 3.5d | image/png | 20,301 | 478×598 | 462×324 | 226,0,632,734 | 384,176,316,382 | 101,224,478,340 | 478×340 | 478×598 | — | no | no | — | 4 / 386,400 / 0 | 478×598 @1.00 | 478×598 @1.00 | 1.00 | 1.00 | fx-removed=4 |
| Giant Squid | K | 6.1d | null | null | null | — | 150,0,901,822 | 445,173,311,377 | 0,114,901,515 | 901×515 | 480×600 | — | yes | no | edge-clipped | 6 / 544,560 / 0 | — | — | — | — | no-png, clipped, capture-error, cap480, fx-removed=6 |
| Giant Squid | K | 6.2d | null | null | null | — | 150,0,901,822 | 445,173,311,377 | 0,114,901,515 | 901×515 | 480×600 | — | yes | no | edge-clipped | 11 / 544,290 / 0 | — | — | — | — | no-png, clipped, capture-error, cap480, fx-removed=11 |
| Golden Goldfish | K | 6.2d | image/png | 11,693 | 376×470 | 360×408 | 289,0,623,723 | 445,173,311,377 | 98,190,475,439 | 376×424 | 376×470 | — | no | no | — | 8 / 317,256 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | fx-removed=8 |
| Dipterus | K | 10.4d | image/png | 55,379 | 480×433 | 466×419 | 328,45,587,721 | 437.5,204.5,367,445 | 65,200,508,458 | 508×458 | — | — | no | no | — | 5 / 280,496 / 0 | 480×433 @1.00 | 515×465 @1.07 | 1.07 | 1.07 | cap480, upscale>1.0, fx-removed=5 |
| Definitely not Catfish | K | 10.6d | image/png | 15,013 | 375×474 | 359×458 | 328,45,587,721 | 437.5,204.5,367,445 | 80,184,474,474 | 375×474 | — | — | no | no | — | 8 / 288,529 / 0 | 375×474 @1.00 | 375×474 @1.00 | 1.00 | 1.00 | fx-removed=8 |
| Kappa | K | 10.6d | image/png | 11,764 | 376×425 | 360×409 | 328,45,587,721 | 437.5,204.5,367,445 | 76,203,482,455 | 376×425 | — | — | no | no | — | 20 / 289,270 / 0 | 376×425 @1.00 | 411×465 @1.09 | 1.09 | 1.09 | upscale>1.0, fx-removed=20 |
| Oh Boy Thats A Big Bass | K | 10.9d | null | null | null | — | — | — | — | — | — | — | no | no | inner-not-settled | — | — | — | — | — | no-png, capture-error |
| Nyarlathotep | K | 11.0d | image/png | 48,500 | 480×433 | 468×421 | 253,0,736,855 | 437,204.5,368,445 | 70,120,646,583 | 646×583 | — | — | no | no | — | 7 / 446,088 / 0 | 480×433 @1.00 | 515×465 @1.07 | 1.07 | 1.07 | cap480, upscale>1.0, fx-removed=7 |
| Kelpie | K | 11.1d | image/png | 19,992 | 379×621 | 363×605 | 327,45,588,721 | 437,204.5,368,445 | 77,37,482,621 | 379×621 | — | — | no | no | — | 20 / 264,526 / 0 | 379×621 @1.00 | 379×621 @1.00 | 1.00 | 1.00 | fx-removed=20 |
| Oh Boy Thats A Big Bass | K | 11.2d | image/png | 27,396 | 430×703 | 414×689 | 323,0,602,816 | 436,136,376,540 | 108,0,430,703 | 430×703 | — | — | no | no | — | 0 / 286,473 / 0 | 413×676 @0.96 | 413×676 @0.96 | 0.96 | 0.96 | — |

### Christmas (8)

| Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage | 465 | Scale | Dev | Flags |
| :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | ---: | ---: | :--- |
| Walrus | — | 0.6h | image/png | 19,477 | 448×560 | 432×508 | 450,40,545,671 | 552,189,341,414 | 76,104,448,524 | 448×524 | 448×560 | — | no | no | — | 4 / 214,330 / 0 | 448×560 @1.00 | 448×560 @1.00 | 1.00 | 1.00 | fx-removed=4 |
| Ornated Jelly Fish | — | 2.2h | image/png | 17,825 | 442×553 | 426×408 | 440,40,545,671 | 542,189,341,414 | 66,192,466,436 | 442×424 | 442×553 | — | no | no | — | 8 / 226,504 / 0 | 442×553 @1.00 | 442×553 @1.00 | 1.00 | 1.00 | fx-removed=8 |
| Fish-Deer | — | 2.6h | image/png | 22,110 | 461×576 | 426×560 | 440,40,545,671 | 542,189,341,414 | 66,52,466,576 | 442×576 | 461×576 | — | no | no | — | 8 / 198,562 / 0 | 461×576 @1.00 | 461×576 @1.00 | 1.00 | 1.00 | fx-removed=8 |
| Pinecone Fish | — | 2.7h | image/png | 15,950 | 442×553 | 426×408 | 440,40,545,671 | 542,189,341,414 | 66,192,466,436 | 442×424 | 442×553 | — | no | no | — | 8 / 226,504 / 0 | 442×553 @1.00 | 442×553 @1.00 | 1.00 | 1.00 | fx-removed=8 |
| Walrus | — | 2.7h | image/png | 19,821 | 449×561 | 433×508 | 440,40,545,671 | 542,189,341,414 | 75,104,449,524 | 449×524 | 449×561 | — | no | no | — | 4 / 213,960 / 0 | 449×561 @1.00 | 449×561 @1.00 | 1.00 | 1.00 | fx-removed=4 |
| Ornated Jelly Fish | — | 2.8h | image/png | 18,083 | 442×553 | 426×408 | 440,40,545,671 | 542,189,341,414 | 63,189,472,439 | 442×424 | 442×553 | — | no | no | — | 10 / 226,306 / 0 | 442×553 @1.00 | 442×553 @1.00 | 1.00 | 1.00 | fx-removed=10 |
| Shiny Garden Eel | S K | 6.7d | image/png | 16,534 | 443×554 | 427×409 | 328,44,585,716 | 438,203,365,442 | 82,219,467,437 | 443×425 | 443×554 | — | no | no | — | 8 / 278,986 / 0 | 443×554 @1.00 | 443×554 @1.00 | 1.00 | 1.00 | fx-removed=8 |
| Shiny Ornated Jelly Fish | S K | 10.3d | image/png | 17,020 | 443×425 | 427×409 | 328,45,587,721 | 437.5,204.5,367,445 | 82,221,467,437 | 443×425 | — | — | no | no | — | 8 / 283,297 / 0 | 443×425 @1.00 | 485×465 @1.09 | 1.09 | 1.09 | upscale>1.0, fx-removed=8 |

### Epic (4)

| Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage | 465 | Scale | Dev | Flags |
| :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | ---: | ---: | :--- |
| Manta Ray | — | 0.1h | image/png | 12,318 | 376×470 | 360×413 | 450,40,545,671 | 552,189,341,414 | 61,174,478,454 | 376×429 | 376×470 | — | no | no | — | 20 / 232,024 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | fx-removed=20 |
| Betta | K | 28.1h | image/png | 12,222 | 372×465 | 342×449 | 289,38,506,619 | 384,176,316,382 | 37,116,469,465 | 358×465 | 372×465 | — | no | no | — | 8 / 176,678 / 0 | 372×465 @1.00 | 372×465 @1.00 | 1.00 | 1.00 | fx-removed=8 |
| Shiny The Largest Mouth Bass | S K | 29.5h | image/png | 21,766 | 445×556 | 429×508 | 289,38,506,619 | 384,176,316,382 | 34,72,472,524 | 445×524 | 445×556 | — | no | no | — | 18 / 150,815 / 0 | 445×556 @1.00 | 445×556 @1.00 | 1.00 | 1.00 | fx-removed=18 |
| Betta | K | 2.0d | image/png | 12,244 | 372×465 | 342×449 | 289,38,506,619 | 384,176,316,382 | 34,116,472,465 | 358×465 | 372×465 | — | no | no | — | 20 / 176,282 / 0 | 372×465 @1.00 | 372×465 @1.00 | 1.00 | 1.00 | fx-removed=20 |

### Rare (2)

| Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage | 465 | Scale | Dev | Flags |
| :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | ---: | ---: | :--- |
| Shiny Platypus | S K | 25.8h | image/png | 13,439 | 376×470 | 360×408 | 289,38,506,619 | 384,176,316,382 | 40,160,466,436 | 376×424 | 376×470 | — | no | no | — | 6 / 180,275 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | fx-removed=6 |
| Shiny Mekong Catfish | S K | 10.5d | image/png | 16,442 | 429×456 | 413×440 | 328,45,587,721 | 437.5,204.5,367,445 | 82,197,467,456 | 429×456 | — | — | no | no | — | 20 / 288,942 / 0 | 429×456 @1.00 | 437×465 @1.02 | 1.02 | 1.02 | upscale>1.0, fx-removed=20 |

### Uncommon (2)

| Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage | 465 | Scale | Dev | Flags |
| :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | ---: | ---: | :--- |
| Shiny Tuna | S K | 2.3d | image/png | 12,485 | 376×470 | 360×408 | 289,38,506,619 | 384,176,316,382 | 94,172,376,424 | 376×424 | 376×470 | — | no | no | — | 0 / 180,401 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | — |
| Shiny Asian Swamp Eel | S K | 6.3d | image/png | 12,882 | 376×470 | 360×408 | 328,44,585,716 | 438,203,365,442 | 118,228,398,449 | 376×424 | 376×470 | — | no | no | — | 10 / 284,662 / 2 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | fx-removed=10 |

### Common (6)

| Species | Var | Age | Blob | Bytes | PNG | Content box | Meta box | Source | Crop | Output | Encoded | FB | Clip | Art | Err | Clean (removed / scrim / edge) | Stage | 465 | Scale | Dev | Flags |
| :--- | :--- | ---: | :--- | ---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | ---: | ---: | :--- |
| Shiny Star Fish | S K | 3.0d | image/png | 11,268 | 376×470 | 360×408 | 289,38,506,619 | 384,176,316,382 | 85,169,385,427 | 376×424 | 376×470 | — | no | no | — | 4 / 180,356 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | fx-removed=4 |
| Shiny Lobster | S K | 3.1d | image/png | 12,013 | 376×470 | 360×408 | 289,38,506,619 | 384,176,316,382 | 94,172,376,424 | 376×424 | 376×470 | — | no | no | — | 0 / 180,401 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | — |
| Shiny Sea Urchin | S K | 5.3d | image/png | 11,391 | 376×470 | 360×408 | 368,37,497,611 | 461,173,311,377 | 93,168,376,424 | 376×424 | 376×470 | — | no | no | — | 0 / 170,854 / 0 | 376×470 @1.00 | 376×470 @1.00 | 1.00 | 1.00 | — |
| Shiny Bluegills | S K | 11.2d | image/png | 11,030 | 376×424 | 360×408 | 327,45,588,721 | 437,204.5,368,445 | 137,234,376,424 | 376×424 | — | — | no | no | — | 0 / 291,135 / 0 | 376×424 @1.00 | 412×465 @1.10 | 1.10 | 1.10 | upscale>1.0 |
| Shiny Golden Shiner | S K | 11.3d | image/png | 11,336 | 375×424 | 359×408 | 327,45,588,721 | 437,204.5,368,445 | 129,231,384,427 | 375×424 | — | — | no | no | — | 4 / 291,153 / 0 | 375×424 @1.00 | 411×465 @1.10 | 1.10 | 1.10 | upscale>1.0, fx-removed=4 |
| Shiny Anchovy | S K | 12.1d | image/png | 10,284 | 376×424 | 360×408 | 360,42,556,682 | 464,193.5,348,421 | 123,211,376,424 | 376×424 | — | — | no | no | — | 0 / 246,379 / 0 | 376×424 @1.00 | 412×465 @1.10 | 1.10 | 1.10 | upscale>1.0 |

### Sharpness ranking by gradient energy (37 PNGs)

Gradient energy is the mean absolute luma gradient on the opaque card box. Lower means flatter, not worse: a clean flat card can score low. Laplacian edge energy is shown beside it because the 203/208 Secret cards score high from hard pixel steps after enlargement.

| Rank | Species | Rarity | PNG | Gradient energy | Laplacian energy | 465 scale | Flags |
| ---: | :--- | :--- | :---: | ---: | ---: | ---: | :--- |
| 1 | Betta | Epic | 372×465 | 4.23 | 1832 | 1.00 | fx-removed=8 |
| 2 | Betta | Epic | 372×465 | 4.33 | 1904 | 1.00 | fx-removed=20 |
| 3 | Shiny Star Fish | Common | 376×470 | 4.91 | 2378 | 1.00 | fx-removed=4 |
| 4 | Shiny Anchovy | Common | 376×424 | 4.91 | 2439 | 1.10 | upscale>1.0 |
| 5 | Golden Goldfish | Legendary | 376×470 | 4.94 | 2205 | 1.00 | fx-removed=8 |
| 6 | Shiny Golden Shiner | Common | 375×424 | 4.94 | 2363 | 1.10 | upscale>1.0, fx-removed=4 |
| 7 | Kappa | Legendary | 376×425 | 4.95 | 2161 | 1.09 | upscale>1.0, fx-removed=20 |
| 8 | Shiny Sea Urchin | Common | 376×470 | 5.15 | 2532 | 1.00 | — |
| 9 | Shiny Bluegills | Common | 376×424 | 5.22 | 2576 | 1.10 | upscale>1.0 |
| 10 | Shiny Asian Swamp Eel | Uncommon | 376×470 | 5.34 | 2438 | 1.00 | fx-removed=10 |
| 11 | Manta Ray | Epic | 376×470 | 5.39 | 2570 | 1.00 | fx-removed=20 |
| 12 | Shiny Lobster | Common | 376×470 | 5.43 | 2687 | 1.00 | — |
| 13 | Shiny Tuna | Uncommon | 376×470 | 5.47 | 2516 | 1.00 | — |
| 14 | Shiny Platypus | Rare | 376×470 | 5.49 | 2551 | 1.00 | fx-removed=6 |
| 15 | Pinecone Fish | Christmas | 442×553 | 5.53 | 2610 | 1.00 | fx-removed=8 |
| 16 | Fish-Deer | Christmas | 461×576 | 5.59 | 2386 | 1.00 | fx-removed=8 |
| 17 | Walrus | Christmas | 449×561 | 5.65 | 2512 | 1.00 | fx-removed=4 |
| 18 | White Lobster | Legendary | 376×470 | 5.65 | 2500 | 1.00 | fx-removed=21 |
| 19 | Walrus | Christmas | 448×560 | 5.67 | 2509 | 1.00 | fx-removed=4 |
| 20 | Shiny Garden Eel | Christmas | 443×554 | 5.76 | 2725 | 1.00 | fx-removed=8 |
| 21 | Nyarlathotep | Legendary | 480×433 | 5.77 | 1509 | 1.07 | cap480, upscale>1.0, fx-removed=7 |
| 22 | Oh Boy Thats A Big Bass | Legendary | 430×703 | 5.77 | 2360 | 0.96 | — |
| 23 | Cthulhu | Legendary | 709×886 | 5.77 | 2380 | 0.76 | cap480, fx-removed=6 |
| 24 | Ornated Jelly Fish | Christmas | 442×553 | 5.88 | 2667 | 1.00 | fx-removed=8 |
| 25 | Shiny Mekong Catfish | Rare | 429×456 | 5.90 | 2779 | 1.02 | upscale>1.0, fx-removed=20 |
| 26 | Ornated Jelly Fish | Christmas | 442×553 | 5.97 | 2711 | 1.00 | fx-removed=10 |
| 27 | Mermaid | Legendary | 376×470 | 6.18 | 3096 | 1.00 | fx-removed=20 |
| 28 | Shiny The Largest Mouth Bass | Epic | 445×556 | 6.28 | 2762 | 1.00 | fx-removed=18 |
| 29 | Dipterus | Legendary | 480×433 | 6.33 | 1329 | 1.07 | cap480, upscale>1.0, fx-removed=5 |
| 30 | Definitely not Catfish | Legendary | 375×474 | 6.40 | 3204 | 1.00 | fx-removed=8 |
| 31 | Shiny Ornated Jelly Fish | Christmas | 443×425 | 6.41 | 3007 | 1.09 | upscale>1.0, fx-removed=8 |
| 32 | Kelpie | Legendary | 379×621 | 7.10 | 3564 | 1.00 | fx-removed=20 |
| 33 | Billy Bass | Secret | 289×317 | 7.66 | 3637 | 1.47 | upscale>1.0, upscale>1.2, fx-removed=44 |
| 34 | Mermaid? | Legendary | 258×322 | 7.71 | 3863 | 1.44 | upscale>1.0, upscale>1.2, fx-removed=6 |
| 35 | Cthulhu | Legendary | 478×598 | 8.69 | 3907 | 1.00 | fx-removed=4 |
| 36 | Devil's Hole Pupfish | Secret | 208×260 | 9.71 | 5726 | 1.79 | upscale>1.0, upscale>1.2, fx-removed=24 |
| 37 | Billy Bass | Secret | 203×254 | 10.79 | 6246 | 1.83 | upscale>1.0, upscale>1.2, fx-removed=24 |


**Current 10-worst contact sheets:** [native 1:1](2026-12-15-trophy-quality/current-contact-sheet-native-1x1.png) · [465 px viewer](2026-12-15-trophy-quality/current-contact-sheet-viewer-465.png). The 10 worst are the two Giant Squid (no PNG), the old Oh Boy (no PNG), the three Secret cards, Mermaid? 258×322, Dipterus, Nyarlathotep and the new Cthulhu 709×886 (480 cap). The sheets are drawn from the current store at 02:36Z.

**Sharpness ranking:** the table above ranks all 37 PNGs by gradient energy. The lowest gradient energy is not the same as the worst card: a flat, clean card scores low, while the 203/208 Secret cards score high because enlargement creates hard pixel steps. The 10-worst sheet is ranked by audit severity (missing PNG, clipped, late, art trim, legacy MIME, 480 cap, upscale), not by gradient energy alone.

## Live fixed-build proof (2026-12-14T15:00Z)

The rebuilt **1,033,001-byte** `dist/autofish.user.js` (viewer/cap build) was run in the **BrowserOS user tab** after the old panel was unmounted. That tab held the separate 13-card store and gave the 12-card proof below. The 2026-12-15 check measured **37/37 stored PNGs at scale ≤ 1** in the Ego Lite store. The final **1,036,830-byte** build (with the two-frame size check) is now installed in Ego Lite Tampermonkey as 3.9.113: after one reload on 2026-12-15 the panel mounts, `__fish.version` is 3.9.113, the phase is `idle` with `startedAt` null, and `AutoFishTiming.cardSizeSteady` is loaded; no run was started. The game socket was already disconnected during the 1,033,001-byte proof; no run was started, stopped or reloaded, and no catch, keep or clear action was made. The viewport was **1170×840**, DPR **1**, stage **497.3×621.6**.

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

The 14:33Z snapshot's Secret cards (`hnhgy`, `qb0m5`, `rfr14`) and old Mermaid? (`asenw`) belong to the Ego Lite 40-card store. They were not in the separate BrowserOS 13-card store read at 15:00Z. They were still present in the Ego Lite 02:29Z re-read; no records were removed or restored. The 15:00Z fixed proof used the BrowserOS store's Mermaid? `scuo7` at **380×475**, not 258×322. I did not add store rows, re-capture, or fake art. Their exact old sizes are covered by the focused tests; their fixed live before/after is not possible without the old blobs. The 02:29Z Ego Lite raw read is the authority for what remains.

**Store bytes:** **160.2 KB** across the 12 PNGs in the BrowserOS 15:00Z store. The 14:33Z Ego Lite audit measured **632.3 KB** across 37 PNGs; the 02:29Z Ego Lite re-read measured **618.4 KB** across 37 PNGs. The **1024** device-px cap is in the rebuilt dist.

**Fixed live screenshots:**

- [fixed-mermaid-380x475.png](../images/live/2026-12-15-trophy-quality/fixed-mermaid-380x475.png) — current Mermaid?, natural 380×475.
- [fixed-kelpie-496x620.png](../images/live/2026-12-15-trophy-quality/fixed-kelpie-496x620.png) — tall Legendary, natural 496×620.
- [fixed-betta-372x465.png](../images/live/2026-12-15-trophy-quality/fixed-betta-372x465.png) — 372×465 reference, natural.
- [fixed-narwhal-no-png.png](../images/live/2026-12-15-trophy-quality/fixed-narwhal-no-png.png) — no-PNG placeholder 372×465.
- [fixed-short-stage-mermaid-296x370.png](../images/live/2026-12-15-trophy-quality/fixed-short-stage-mermaid-296x370.png) — 844×500 stage, downscaled 296×370.

**Before evidence:** [secret-208x260-shown-372x465.png](../images/live/2026-12-15-trophy-quality/secret-208x260-shown-372x465.png), [legendary-mermaid-258x322-shown-373x465.png](../images/live/2026-12-15-trophy-quality/legendary-mermaid-258x322-shown-373x465.png), and [legendary-giant-squid-no-png.png](../images/live/2026-12-15-trophy-quality/legendary-giant-squid-no-png.png).

---

## Secret cards (historical audit)

The three Secret records are the only cards in the store that are both small and soft. All are complete PNGs, kept, with no clipped or late flag. This section is the 14:33Z Ego Lite snapshot. Those records were not in the separate BrowserOS 15:00Z store used for the fixed-build check. They were still in the Ego Lite 02:29Z re-read; no records were removed or restored.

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

Fifteen Legendary records: twelve PNG, three no PNG. This section is the 14:33Z snapshot; the 02:29Z re-read also holds 15 Legendary records, with a new Cthulhu 709×886 in place of Ocean Man.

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

**Current Cthulhu 709×886 (`po8qr`, 02:29Z):** the newest Legendary is a 709×886 PNG from a 709×503 output; the 480 cap still applied, but the viewer downscales it to 540×675 (0.76×), so it is not enlarged. It is sharp at the stage; the cap discarded pixels that a 1024 cap would keep.

---

## Causes, in order

1. **The viewer's 465 px minimum.** Any saved PNG shorter than 465 px was enlarged. All three Secret cards and Mermaid? fall in that group; the 02:29Z re-read has **12 PNGs upscaled > 1.0** and **4 > 1.2**. This is the direct cause of the visible softness.
2. **Early capture while the card was still growing.** The Secret cards are 187–273 px wide; the regular cards are 360–466 px. The fixed read box was 341–368 px wide for both groups, and the same species (Billy Bass) stored at 203 px and 289 px from boxes of 365 and 368. The 2% cream gate passes on colour shares alone, so a dark card can pass while its reveal is still scaling it up; the fixed 450 ms wait then captures it at 56–79% of full size. The old records cannot be made sharper without a new catch. The 02:29Z re-read still holds all three Secret cards and Mermaid? 258×322.
3. **The 480 px capture cap.** Five captures hit it. Two Giant Squid records were clipped and their PNG dropped; the three stored capped PNGs in the 02:29Z re-read are Dipterus, Nyarlathotep and Cthulhu 709×886 (the first snapshot's fifth was Narwhal). The cap removes real pixels before the viewer sees them.
4. **No-PNG records.** The two Giant Squid cards are edge-clipped; the old Oh Boy Thats A Big Bass is an unsettled capture. These show the placeholder, not a low-quality image. The 02:29Z re-read has the same three no-PNG records.
5. **Not the cause:** PNG is lossless; there are **0** legacy JPEG blobs, **0** late fallbacks, **0** art-trimmed records and no evidence of scrim over-stripping. The 02:29Z re-read confirms the same zeros. The `captureClean.removed` counts are detached FX. The game's `quality` text (“Fine”, “Pristine”) is catch quality, not image quality.

The timing cause is now fixed. The Secret records are settled PNGs, so the first audit did not flag them; the size evidence above shows they were captured before the reveal finished. A two-frame size check now holds the capture until two settled frames about 90 ms apart agree on the card's size.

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
- [current-contact-sheet-native-1x1.png](2026-12-15-trophy-quality/current-contact-sheet-native-1x1.png) — current store (02:36Z).
- [current-contact-sheet-viewer-465.png](2026-12-15-trophy-quality/current-contact-sheet-viewer-465.png) — current store, 465 px viewer.

The first pair is from the later 14:42Z read, so its Narwhal is the new copy and the Whale Shark is not present. The current pair is drawn at 02:36Z from the 02:29Z store and shows the new Cthulhu 709×886 instead of the Narwhal.

---

## Fix implemented

### Viewer

`panel.js`:

- `trophyCardFit()` now uses `scale = min(stageW / nw, stageH / nh, 1)`. It never enlarges a saved PNG.
- `sizeTrophyShot()` uses `targetH = min(nh, availH)` before the fit. A 203×254 card shows **203×254**; a 372×465 card shows **372×465**; a tall card keeps its natural size; a short stage still scales it down.
- The 465 px placeholder still uses the fixed 372×465 card standard. A missing screenshot is not a saved PNG and is still shown at the reference size.
- The `__panel.lastTrophyFit` probe now reports `targetH` as the natural/stage limit, and `scale` is never above 1 for a saved card.

### Capture cap

`autofish.js`:

- `maxW` changed from **480** to **1024** device pixels. The live audit found 508, 526 and 646 wide captures; the old cap reduced them before storage. The 1024 bound still limits a pathological crop.
- The cap change affects new captures only. Existing 480-wide PNGs stay as they are.

### Two-frame size check

`src/timing.js` and `autofish.js`:

- `opaqueCoreBox()` measures the card's opaque box from the same read the settle gate already takes. It ignores the dim layer (alpha about 155), so a small card inside the dim is measured at its own size.
- `cardSizeSteady()` records the first settled frame's size. A frame that differs by more than 2 px restarts the record; a frame of equal size at least 90 ms after the record is ready.
- `recordCatch()` waits for that steady size before it captures. The existing 450 ms animation wait and 2500 ms settle cap still apply, so a card that keeps shimmering is captured at the cap, not lost.
- The check adds no extra canvas read: the box comes from the gate read.

### Not changed

- **No clipped-card policy change.** The two Giant Squid records still store no PNG and show the placeholder. Storing a cut frame would be a separate product decision.
- **No change to the 450 ms animation wait or the 2500 ms settle cap.** The size check sits inside them; the one old unsettled Oh Boy record has no blob to improve.
- **No scrim/speck change.** No art-trimmed record and no evidence of card loss from scrubbing. The removed components are detached FX.
- **No re-capture.** The store holds only the saved PNGs. The old Secret cards cannot be enlarged back to detail.
- **No custom art or fake compositing.**

### Expected result from the fix (old-card fixtures)

| Card | Before | After |
| :--- | :---: | :---: |
| Secret 203×254 | 372×465 · 1.83× | 203×254 · 1.00× |
| Secret 208×260 | 372×465 · 1.79× | 208×260 · 1.00× |
| Secret 289×317 | 424×465 · 1.47× | 289×317 · 1.00× |
| Mermaid? 258×322 | 373×465 · 1.44× | 258×322 · 1.00× |
| Betta 372×465 | 372×465 · 1.00× | 372×465 · 1.00× |
| Oh Boy 430×703 | 408×667 · 0.95× | 408×667 · 0.95× |
| Short stage | contained | contained |

The old-card rows above are test expectations, not fixed live captures; those records were in the Ego Lite store, not in the separate BrowserOS 15:00Z store, and the Ego Lite 02:29Z re-read still holds them. The live 12-card table at the top is the measured fixed result. The cards will be smaller but sharp. A 203×254 card cannot show 465 px of real detail. Any optional “Fill” view would enlarge it again, so it is not the default.

---

## Verification

| Check | Result |
| :--- | :--- |
| Focused trophy/render/panel/layout tests | **225/225 pass**, 0 skipped (Git Bash; real-Chrome layout ran) |
| Timing suite (two-frame size check) | **65/65 pass**, 0 skipped |
| Full suite (Git Bash) | **991 pass, 0 fail, 0 skipped** of 991; the real-Chrome layout ran |
| Typecheck (`tsc --noEmit`) | **0** |
| Userscript build | Published 3.9.113: **1,036,830 bytes**, SHA-256 `fd612ee0e44d70d2ae47a211ef46095bb49f8c5673a5474030327a6c3a965595`, installed in Ego Lite; panel mounts; no new catch yet. Published 3.9.114 adds the profile-scoped prune fix: **1,036,989 bytes**, SHA-256 `b64cafe8f2494d20f2fdd1f5754a6a4db2204fe96baec932d064e25ff00a2223`, built twice byte-identical; tag `v3.9.114` → `6f7ec0a`; CI `49467025955`; source and mirror match; fresh-profile PASS 12.0 s (3.9.114, panel mounted, guard 0, 266×589 px). Not installed in Ego Lite; 3.9.113 remains installed there. The audited `4750740f…` build is the same code with the 3.9.112 stamp |
| Fishserve tests | **25/25 pass** |
| Store bytes (Ego Lite 14:33Z / BrowserOS 15:00Z / Ego Lite 02:29Z) | **632.3 KB** across 37 PNGs / **160.2 KB** across 12 PNGs / **618.4 KB** across 37 PNGs |
| Old 3.9.112 live probe (before fix) | Secret 208×260 → **372×465, scale 1.788**; Mermaid? 258×322 → **373×465, scale 1.444**; Giant Squid → **372×465 placeholder** |
| Fixed live layout (BrowserOS 15:00Z) | **1,033,001-byte viewer/cap build**: **12/12 current PNGs natural**: image = figure = natural; scale **1.00**, no enlargement; Narwhal placeholder **372×465**, `img:null`; tall Kelpie **496×620** and Sun Fish **466×582** natural; 844×500 stage downscaled Mermaid? to **296×370** (0.779) |
| Rebuilt dist run live | The **1,033,001-byte** viewer/cap build ran the 12-card proof in the **BrowserOS user tab (13-card store)**; old panel replaced; no start, stop, reload or catch. The 2026-12-15 check measured 37/37 PNGs at scale ≤ 1 in the Ego Lite store. The final **1,036,830-byte** build is now installed in Ego Lite Tampermonkey (3.9.113); after one reload on 2026-12-15 the panel mounts, version 3.9.113, phase idle, `startedAt` null, no run started |
| Current live store (02:29Z re-read) | **40 records: 37 PNG, 3 no PNG**, **618.4 KB**; all three Secret cards and Mermaid? 258×322 present; 12 upscaled > 1.0, 4 > 1.2; 5 cap hits; 2 clipped; 0 late/JPEG/art-trim |

New tests cover the audited old sizes (`203×254`, `208×260`, `258×322`, `289×317`), the planned `290×363` and `372×465` natives, the 176×230 native, the tall-card contain, the short-stage downscale, the real-Chrome `203×254` and `258×322` figures, a 600 px capture that must stay above the old 480 cap and at or below 1024, and the two-frame size check (first small frame rejected, growth resets, two equal frames 90 ms apart accepted, dim layer ignored).

The fixed viewer is verified on the 1,033,001-byte viewer/cap build by the live 12-card BrowserOS tab, the unit tests and the real-Chrome layout tests. The final 1,036,830-byte build with the two-frame size check is installed in Ego Lite Tampermonkey (3.9.112) and its panel mounts after one reload; the 12-card live proof was not repeated on it. It ships as 3.9.113 (published 2026-12-15). The profile-scoped expiry prune fix ships in 3.9.114 (published 2026-12-15; `trophyPrunePlan()` returns early for other profiles; focused cross-profile test added). The old Secret/Mermaid? records are still in the Ego Lite 02:29Z re-read, but their exact fixed live result is still not shown because the fixed viewer was not used to open them; their sizes are covered by tests. The live probe above is old behavior and cause evidence.

---

## Limitations and open choices

- The 15:00Z fixed proof read 13 records from the separate BrowserOS user tab store and did not include the old Secret/Mermaid? rows; those remain in the Ego Lite 02:29Z re-read. Their exact fixed live after result is still not shown because the fixed viewer was not used to open them; the tests cover `203×254`, `208×260`, `258×322` and `289×317`, plus the real-Chrome `203×254` and `258×322` layout.
- The old Secret cards stay small and cannot be re-captured. A new Secret caught at the current window can produce a 376×470 PNG; the viewer will then show it at native size.
- The clipped-card policy is unchanged. If the owner wants a new edge-clipped capture stored as a cut PNG with an “Art cropped” badge instead of the placeholder, that is a separate decision. The current no-PNG records are the two Giant Squid and the old Oh Boy; they show the placeholder.
- The 480→1024 cap applies to new captures. The capped PNGs from the audit (Dipterus, Nyarlathotep) are still in the 02:29Z store; the cap is in the rebuilt dist.
- No optional Fill control was added. The approved plan made it optional; the default is native size.
- The two-frame size check is proven by tests, not by a live Secret catch. Its build (1,036,830 bytes) is installed in Ego Lite and its panel mounts, but no new catch has run with it. It ships as 3.9.113. A live catch would confirm that the card stops growing before the capture.
- The 13-card read at 15:00Z came from the separate BrowserOS user tab store, not the Ego Lite store. The Ego Lite store held 40 records at 14:33Z, 14:42Z and 02:29Z. No records were lost or restored. The 02:29Z re-read still has the old Secret and Mermaid? records; I did not delete them by hand.

---

## Files changed

- `panel.js` — no-upscale fit for saved cards; 465 px placeholder unchanged; expiry pruning scoped to the active profile.
- `autofish.js` — 1024 px capture width cap; the two-frame size check in `recordCatch()`.
- `src/timing.js` — `opaqueCoreBox()` and `cardSizeSteady()` for the size check.
- `tests/trophy-render.test.js` — native-size tests, audited `203×254`, `208×260`, `258×322` and `289×317`, wide-capture cap test.
- `tests/trophy-ui.test.js` — focused cross-profile expiry pruning test.
- `tests/trophy-layout-browser.test.js` — real-Chrome native 176×230, 203×254 and 258×322 checks.
- `tests/panel.test.js` — placeholder-reference wording.
- `tests/timing.test.js` — early-pass case for the two-frame size check.
- `dist/autofish.user.js` — rebuilt userscript (3.9.114 published: 1,036,989 bytes after the profile-scoped prune fix; published 3.9.113 was 1,036,830 bytes), installed in Ego Lite as 3.9.113.
- `AUTOFISH.md` — new native-size note and superseded note on 3.9.111.
- `docs/README.md` — index entry for this review.
- `docs/reviews/2026-12-15-trophy-card-quality.md` — this review.
- `docs/images/live/2026-12-15-trophy-quality/` — three old before screenshots, five fixed live screenshots, and two first-snapshot contact sheets.
- `docs/reviews/2026-12-15-trophy-quality/` — two current-store contact sheets (native 1:1 and 465 px viewer).
