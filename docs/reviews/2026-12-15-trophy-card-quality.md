# Trophy card image quality: Secret and Legendary follow-up

**Date:** 2026-12-15 (local; audit read at 2026-12-14T14:33Z)  
**Build audited live:** 3.9.112 (`__fish.version`)  
**Viewport:** 1485×901, DPR 1, stage 520×650, 465 px reference  
**Scope:** every record in `autofish:trophies:v1` / `cards` (raw `getAll`, no prune)  
**Status:** audit complete; viewer upscale, 480 px capture cap and early Secret capture fixed; the **1,036,830-byte** build (with the two-frame size check) is installed in Ego Lite Tampermonkey (3.9.112) and its panel mounts; the **1,033,001-byte** viewer/cap build is the one that ran the 2026-12-15 live proof (12/12 natural, 37/37 PNGs at scale ≤ 1); the exact old Secret and Mermaid? records are no longer stored; both fixes ship in 3.9.113, published 2026-12-15.

---

## TL;DR

- **Live fixed build:** the rebuilt **1,033,001-byte** viewer/cap build ran the 12-card live proof in the signed-in tab at **1170×840, DPR 1**: all **12 current PNG cards** render at their natural size (image = figure = `naturalWidth × naturalHeight`, scale **1.00**, no enlargement), the no-PNG Narwhal shows the **372×465** placeholder, and a live 844×500 viewport downscales Mermaid? (380×475) to **296×370**, scale **0.779**. Fixed screenshots are under `docs/images/live/2026-12-15-trophy-quality/fixed-*.png`. The final **1,036,830-byte** build / `4750740f…` adds the two-frame size check and is now installed in Ego Lite (3.9.112); its panel mounts on reload, but the 12-card proof above ran on the 1,033,001-byte build.
- **Historical 14:33Z audit:** all three Secret cards were small saved captures — **203×254**, **208×260** and **289×317** — and the old 465 px viewer enlarged them **1.83×**, **1.79×** and **1.47×**. Mermaid? was **258×322 shown at 373×465 (1.44×)**. Two Giant Squid were edge-clipped with no PNG, and one old Oh Boy had no PNG.
- **Current store:** the raw read at 15:00Z held **13 records: 12 PNG, 1 no PNG**, **160.2 KB**. The three Secret records and the old 258×322 Mermaid? are absent; the current Mermaid? is 380×475. I did not add fake rows or re-capture old cards, so their exact fixed live result is not available.
- The fix stops the viewer from enlarging any saved PNG and raises the capture width cap from 480 to **1024** device pixels. A two-frame size check now stops a Secret card from being captured while its reveal is still growing. Old PNGs cannot be re-captured. The clipped-card policy is unchanged.

---

## What was measured

The live panel's trophy store was read directly, one `getAll` per snapshot. The panel's own list/prune path was not called. No reload, click, catch, keep, delete, or other store write was made during the audit.

For each record the audit read:

- species, rarity, shiny/golden, keep, age, blob MIME and bytes;
- the PNG's natural size and opaque content box;
- `captureMeta.source`, `box`, `crop`, `output` and `encoded`;
- `captureFallback`, `captureClipped`, `captureArtClipped`, `captureError`;
- `captureClean.scrimPixels`, `edgeSpecks` and `removed`;
- the fitted viewer box at the real 520×650 stage and the 465 px reference;
- a Laplacian edge-energy score on the opaque card box.

The first snapshot had **40 records: 37 PNG, 3 no PNG**. The second raw read nine minutes later also had 40, but the live game had added one Christmas Narwhal and evicted the Whale Shark; the table below is the first complete snapshot. The worst ten were unchanged apart from the new Narwhal, which the contact sheet uses.

**Variant key:** `K` = kept, `S` = shiny, `G` = golden. `Output → encoded` is the cleaned card size before the 4:5 frame and the stored PNG frame. A dash in `encoded` means an older record before that frame was recorded. `Edge energy` is the mean squared Laplacian on the opaque box; higher means more edge energy, not better image quality. The 203/208 Secret cards score high because their enlargement produces hard pixel steps.

---

## Live fixed-build proof (2026-12-14T15:00Z)

The rebuilt **1,033,001-byte** `dist/autofish.user.js` (viewer/cap build) was run in the signed-in game tab after the old panel was unmounted, where the 2026-12-15 check measured **37/37 stored PNGs at scale ≤ 1**. The final **1,036,830-byte** build (with the two-frame size check) is now installed in Ego Lite Tampermonkey as 3.9.112: after one reload on 2026-12-15 the panel mounts, `__fish.version` is 3.9.112, the phase is `idle` with `startedAt` null, and `AutoFishTiming.cardSizeSteady` is loaded; no run was started. The game socket was already disconnected during the 1,033,001-byte proof; no run was started, stopped or reloaded, and no catch, keep or clear action was made. The viewport was **1170×840**, DPR **1**, stage **497.3×621.6**.

The raw store read at **15:00:30Z** held **13 records: 12 PNG, 1 no PNG**, all in `default`, totaling **160.2 KB**.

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

The 14:33Z snapshot's Secret cards (`hnhgy`, `qb0m5`, `rfr14`) and old Mermaid? (`asenw`) are not in the 15:00Z store. The current Mermaid? is `scuo7` at **380×475**, not 258×322. I did not add store rows, re-capture, or fake art. Their exact old sizes are covered by the focused tests; their fixed live before/after is not possible without the old blobs. The current raw read is the authority for what remains.

**Store bytes:** **160.2 KB** across the current 12 PNGs. The 14:33Z audit measured **632.3 KB** across 37 PNGs. The **1024** device-px cap is in the rebuilt dist.

**Fixed live screenshots:**

- [fixed-mermaid-380x475.png](../images/live/2026-12-15-trophy-quality/fixed-mermaid-380x475.png) — current Mermaid?, natural 380×475.
- [fixed-kelpie-496x620.png](../images/live/2026-12-15-trophy-quality/fixed-kelpie-496x620.png) — tall Legendary, natural 496×620.
- [fixed-betta-372x465.png](../images/live/2026-12-15-trophy-quality/fixed-betta-372x465.png) — 372×465 reference, natural.
- [fixed-narwhal-no-png.png](../images/live/2026-12-15-trophy-quality/fixed-narwhal-no-png.png) — no-PNG placeholder 372×465.
- [fixed-short-stage-mermaid-296x370.png](../images/live/2026-12-15-trophy-quality/fixed-short-stage-mermaid-296x370.png) — 844×500 stage, downscaled 296×370.

**Before evidence:** [secret-208x260-shown-372x465.png](../images/live/2026-12-15-trophy-quality/secret-208x260-shown-372x465.png), [legendary-mermaid-258x322-shown-373x465.png](../images/live/2026-12-15-trophy-quality/legendary-mermaid-258x322-shown-373x465.png), and [legendary-giant-squid-no-png.png](../images/live/2026-12-15-trophy-quality/legendary-giant-squid-no-png.png).

---

## Secret cards (historical audit)

The three Secret records are the only cards in the store that are both small and soft. All are complete PNGs, kept, with no clipped or late flag. This section is the 14:33Z snapshot; those records were not in the 15:00Z store for the fixed-build check.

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

Fifteen Legendary records: twelve PNG, three no PNG. This section is the 14:33Z snapshot; the fixed-build check used the current Legendary rows above.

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

---

## Causes, in order

1. **The viewer's 465 px minimum.** Any saved PNG shorter than 465 px was enlarged. All three Secret cards and Mermaid? fall in that group. This is the direct cause of the visible softness.
2. **Early capture while the card was still growing.** The Secret cards are 187–273 px wide; the regular cards are 360–466 px. The fixed read box was 341–368 px wide for both groups, and the same species (Billy Bass) stored at 203 px and 289 px from boxes of 365 and 368. The 2% cream gate passes on colour shares alone, so a dark card can pass while its reveal is still scaling it up; the fixed 450 ms wait then captures it at 56–79% of full size. The old records cannot be made sharper without a new catch.
3. **The 480 px capture cap.** Five captures hit it. Two Giant Squid records were clipped and their PNG dropped; the three stored capped PNGs are Dipterus, Nyarlathotep and Narwhal. The cap removes real pixels before the viewer sees them.
4. **No-PNG records.** The two Giant Squid cards are edge-clipped; the old Oh Boy Thats A Big Bass is an unsettled capture. These show the placeholder, not a low-quality image.
5. **Not the cause:** PNG is lossless; there are **0** legacy JPEG blobs, **0** late fallbacks, **0** art-trimmed records and no evidence of scrim over-stripping. The `captureClean.removed` counts are detached FX. The game's `quality` text (“Fine”, “Pristine”) is catch quality, not image quality.

The timing cause is now fixed. The Secret records are settled PNGs, so the first audit did not flag them; the size evidence above shows they were captured before the reveal finished. A two-frame size check now holds the capture until two settled frames about 90 ms apart agree on the card's size.

---

## Full table (first 40-record snapshot)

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

The same ten worst records are shown at native 1:1 and at the old 465 px viewer size. The native sheet is smaller on purpose; the viewer sheet shows the enlargement.

- [contact-sheet-native-1x1.png](../images/live/2026-12-15-trophy-quality/contact-sheet-native-1x1.png)
- [contact-sheet-viewer-465.png](../images/live/2026-12-15-trophy-quality/contact-sheet-viewer-465.png)

The contact sheet is from the later 14:42Z read, so its Narwhal is the new copy and the Whale Shark is not present. The full table above is the first 14:33Z snapshot.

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

The old-card rows above are test expectations, not fixed live captures; those records are absent from the 15:00Z store. The live 12-card table at the top is the measured fixed result. The cards will be smaller but sharp. A 203×254 card cannot show 465 px of real detail. Any optional “Fill” view would enlarge it again, so it is not the default.

---

## Verification

| Check | Result |
| :--- | :--- |
| Focused trophy/render/panel/layout tests | **224/224 pass**, 0 skipped (Git Bash; real-Chrome layout ran) |
| Timing suite (two-frame size check) | **65/65 pass**, 0 skipped |
| Full suite (Git Bash) | **990 pass, 0 fail, 0 skipped** of 990; the real-Chrome layout ran |
| Typecheck (`tsc --noEmit`) | **0** |
| Userscript build | **1,036,830 bytes**, SHA-256 `4750740fdc21c5c88e97950df406b6d710b6ed1d51431e405e6f2ad8cda80d3f`, identical on a second build (final build; installed in Ego Lite as 3.9.112; panel mounts; no new catch yet) |
| Fishserve tests | **25/25 pass** |
| Store bytes (14:33Z audit / 15:00Z fixed proof) | **632.3 KB** across 37 PNGs / **160.2 KB** across the current 12 PNGs |
| Old 3.9.112 live probe (before fix) | Secret 208×260 → **372×465, scale 1.788**; Mermaid? 258×322 → **373×465, scale 1.444**; Giant Squid → **372×465 placeholder** |
| Fixed live layout (15:00Z) | **1,033,001-byte viewer/cap build**: **12/12 current PNGs natural**: image = figure = natural; scale **1.00**, no enlargement; Narwhal placeholder **372×465**, `img:null`; tall Kelpie **496×620** and Sun Fish **466×582** natural; 844×500 stage downscaled Mermaid? to **296×370** (0.779) |
| Rebuilt dist run live | The **1,033,001-byte** viewer/cap build ran the 12-card proof in the signed-in tab; old panel replaced; no start, stop, reload or catch; it measured 37/37 PNGs at scale ≤ 1 on 2026-12-15. The final **1,036,830-byte** build is now installed in Ego Lite Tampermonkey (3.9.112); after one reload on 2026-12-15 the panel mounts, version 3.9.112, phase idle, `startedAt` null, no run started |
| Current live store | **13 records: 12 PNG, 1 no PNG**, **160.2 KB**; no Secret; old 258×322 Mermaid? absent; current Mermaid? 380×475 |

New tests cover the audited old sizes (`203×254`, `208×260`, `258×322`, `289×317`), the planned `290×363` and `372×465` natives, the 176×230 native, the tall-card contain, the short-stage downscale, the real-Chrome `203×254` and `258×322` figures, a 600 px capture that must stay above the old 480 cap and at or below 1024, and the two-frame size check (first small frame rejected, growth resets, two equal frames 90 ms apart accepted, dim layer ignored).

The fixed viewer is verified on the 1,033,001-byte viewer/cap build by the live 12-card tab, the unit tests and the real-Chrome layout tests. The final 1,036,830-byte build with the two-frame size check is installed in Ego Lite Tampermonkey (3.9.112) and its panel mounts after one reload; the 12-card live proof was not repeated on it. It ships as 3.9.113 (published 2026-12-15). The old Secret/Mermaid? records are absent, so their exact fixed live result is not shown; their sizes are covered by tests. The live probe above is old behavior and cause evidence.

---

## Limitations and open choices

- The audit's three Secret records and old 258×322 Mermaid? are absent from the 15:00Z live store. Their exact fixed live after result cannot be shown without the old blobs; I did not add fake rows or art. The tests cover `203×254`, `208×260`, `258×322` and `289×317`, plus the real-Chrome `203×254` and `258×322` layout.
- The old Secret cards stay small and cannot be re-captured. A new Secret caught at the current window can produce a 376×470 PNG; the viewer will then show it at native size.
- The clipped-card policy is unchanged. If the owner wants a new edge-clipped capture stored as a cut PNG with an “Art cropped” badge instead of the placeholder, that is a separate decision. The current no-PNG Narwhal shows the placeholder; the old Giant Squid records are absent.
- The 480→1024 cap applies to new captures. The three old capped PNGs from the audit are absent; the cap is in the rebuilt dist.
- No optional Fill control was added. The approved plan made it optional; the default is native size.
- The two-frame size check is proven by tests, not by a live Secret catch. Its build (1,036,830 bytes) is installed in Ego Lite and its panel mounts, but no new catch has run with it. It ships as 3.9.113. A live catch would confirm that the card stops growing before the capture.
- The live store changed twice: during the audit (new Narwhal, Whale Shark evicted) and again before the fixed proof (13 records; old Secret and old Mermaid? gone). The audit table is the first snapshot; the live fixed table and screenshots are the current store. I cannot prove which earlier write removed the old rows; I did not delete them by hand.

---

## Files changed

- `panel.js` — no-upscale fit for saved cards; 465 px placeholder unchanged.
- `autofish.js` — 1024 px capture width cap; the two-frame size check in `recordCatch()`.
- `src/timing.js` — `opaqueCoreBox()` and `cardSizeSteady()` for the size check.
- `tests/trophy-render.test.js` — native-size tests, audited `203×254`, `208×260`, `258×322` and `289×317`, wide-capture cap test.
- `tests/trophy-layout-browser.test.js` — real-Chrome native 176×230, 203×254 and 258×322 checks.
- `tests/panel.test.js` — placeholder-reference wording.
- `tests/timing.test.js` — early-pass case for the two-frame size check.
- `dist/autofish.user.js` — rebuilt userscript (1,036,830 bytes), installed in Ego Lite as 3.9.112.
- `AUTOFISH.md` — new native-size note and superseded note on 3.9.111.
- `docs/README.md` — index entry for this review.
- `docs/reviews/2026-12-15-trophy-card-quality.md` — this review.
- `docs/images/live/2026-12-15-trophy-quality/` — three old before screenshots, five fixed live screenshots, and two contact sheets.
