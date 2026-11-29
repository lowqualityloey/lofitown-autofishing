<a id="REVIEW-2026-11-28-trophy-capture-and-viewer-review"></a>
# Senior Code Review: Trophy Capture and Viewer Changes

## Executive Summary
- **Overall Verdict**: Approved after remediation. No remaining code blocker; a synthetic oversized capture has been replayed through the real browser path, while a live-game oversized catch and the audible-chime check remain manual. The blob-less consumer audit is covered by an executable render test.
- **Fixed Point Baseline**: `git diff HEAD` at `c5f2f61` (working tree; 14 tracked files plus the untracked task record and render test).
- **Spec Fidelity**: Clean Match.
- **Technical Standards**: One blocking accessibility regression, one fallback-copy error, and two follow-up accessibility/type gaps were found and fixed.

---

## Axis 1: Spec Fidelity
### Missing / Partial Requirements
- The synthetic capture path, flat scrim, glass tokens, Lucide icons, chime-tier migration, and edge-safe fallback match the approved plan. The oversized synthetic card was also replayed in the browser (fit at `+0.40`, boundary-opaque `0/1,980`; unfittable at `+0.65`, `clipped:true`, blob-less fallback).
- **Manual acceptance remains:** no live-game oversized catch and no audible chime session were available. The task record explicitly records this limitation rather than claiming success.

### Scope Creep / Unrequested Behavior
- None. Pre-existing dirty files and `.pkab/` were excluded from this work.

### Implementation Discrepancies
- None remaining after this review.

---

## Axis 2: Standards & Code Quality

### 🚨 [BLOCKING] — resolved during this review
- **`panel.js` — `setSectionOpen` / `section`**
  - *Finding*: The old `display:none` accordion was replaced by `max-height:0; overflow:hidden; pointer-events:none`. That hides pixels but leaves every closed control in the tab order and the accessibility tree.
  - *Risk*: Keyboard and screen-reader users can reach invisible settings; WCAG failure.
  - *Fix applied*: Closed sections start with `inert` and `aria-hidden="true"`; `setSectionOpen` toggles both with the open state. Verified in the browser harness: all closed sections were `inert=true`/`aria-hidden=true`; opening the first removed both; closing restored both.
  - *Test added*: `tests/panel.test.js` asserts the initial and runtime attributes.

### ⚠️ [IMPORTANT] — resolved during this review
- **`panel.js` — clipped capture storage**
  - *Finding*: A clipped capture was persisted as a cut PNG even though the list and lightbox already chose species art.
  - *Fix applied*: The record keeps `captureClipped`/`captureMeta` and `captureError: 'edge-clipped'` but stores `blob: null`; retention excludes the intentional fallback from the missing-screenshot count.
  - *Test added*: Panel assertions check the null blob and edge reason; the trophy retention suite checks that a clipped card is not reported missing.
- **`panel.js` — lightbox idle chrome**
  - *Finding*: The five-second idle rule hid the entire lightbox footer, taking Keep and Close with it. The foot was also marked `aria-hidden`, so assistive technology lost those controls.
  - *Fix applied*: Idle now hides only previous/next and the metadata pill. Keep and Close stay visible, focusable, and outside the hidden subtree; focus is moved only when the focused nav control is about to disappear.
  - *Test added*: The panel suite asserts the narrowed selector, the remaining footer, and the metadata-only `aria-hidden` update.
- **`panel.js` — compact type**
  - *Finding*: Several visible labels were still 10–10.5px and the panel test enforced that floor.
  - *Fix applied*: Visible labels now use an 11px floor while the 28px target floor stays in place. The transition audit also no longer exempts the accordion's redundant `padding-bottom` transition.
  - *Test updated*: The suite rejects sub-11px `font-size` declarations and checks the 11px action-label floor.
- **`src/timing.js` — `captureCropTouchesEdge`**
  - *Finding*: The edge check tested the padded crop rectangle, so the 8px transparent scrim pad could mark a fully visible near-edge fish as clipped.
  - *Fix applied*: The helper now inspects alpha on the crop edge that coincides with the source boundary; transparent padding is ignored. Added a near-edge-but-fully-visible fixture alongside the existing right-edge fixture.
- **`panel.js` — `trophySpriteFallback`**
  - *Finding*: If clipped-card species art failed to load, the placeholder reused the screen-edge note that says species art is being shown.
  - *Risk*: Contradictory state copy can make a failed fallback look successful.
  - *Fix applied*: The unavailable state now says “Card art was clipped; species art unavailable.” A static assertion covers it.

### 💡 [SUGGEST]
- None blocking. Text-entry focus states remain immediate by design because the plan limits animated properties to `opacity`/`transform`; button press/hover feedback uses transform only.

### 👏 [PRAISE]
- **`src/timing.js` / `autofish.js`**: The capture retry is bounded, clamps to the canvas, and records edge metadata instead of silently saving a cut image.
- **`tests/timing.test.js`**: The synthetic edge fixture and detached-fin retention tests cover both the P0 capture risk and the P2 cleanup risk, including a thin warm fin that could be mistaken for sparkle FX.
- **`panel.js` / `tests/trophy-ui.test.js`**: Clipped captures are metadata-only, so the fallback cannot accidentally expose a cut PNG or be counted as a missing screenshot.
- **`tests/panel.test.js`**: The transition parser enforces the opacity/transform rule rather than relying on a hand audit.

### Diagnostics Evidence
- **Evidence Source**: `tsc-cli` plus the project test runner.
| Check | Result |
| :--- | :--- |
| `tsc --noEmit` | exit 0 |
| `node build-userscript.js` | wrote `dist/autofish.user.js` (584,936 bytes) |
| `node --test` | **515/515 pass** |
| `node --check dist/autofish.user.js` | exit 0 |
| `git diff --check` | clean |
| Browser harness | Final rebuilt `3.9.77` re-run: flat scrim/no blur; frosted glass and simulated no-backdrop-filter fallback; idle Keep/Close visible after nav/metadata hide; seven independent chime tiers with Legendary-only gate and persisted prefs; lightbox/popover/directional-slide/close motion and measured accordion. Reduced-motion emulation (media rule forced on plus `matchMedia`) collapsed CSS motion to `1e-06s`, made lightbox close synchronous, skipped the popover close wait, and opened the accordion at `max-height:none`. No code defect. Live oversized catch and audible output remain manual. |

---

## Simplification Audit
- **Review ID [Required]**: `REVIEW-2026-11-28-trophy-capture-and-viewer-review`
- **Audit Status [Required]**: `complete`
- **Resolved Diff Reference [Required]**: `git diff HEAD` at `c5f2f61`
- **Audit Result [Required]**: `No Simplification Candidates found`
- **Authority [Required]**: `pk:review`

No Simplification Candidates found. The repeated lightbox-stage guard was consolidated into `trophyLightboxStageCurrent` during remediation; that is already applied and is not a remaining candidate.

---

## Fresh-Context Review: Clipped Capture Storage (2026-11-29)
- **Verdict**: Confirmed for the intended blob-less clipped path. The audit also added shared render seams and the missing list-image error fallback.
- **Storage**: `saveTrophyCard` stores `blob: null` and `captureClipped: true`, keeps `captureMeta`, and records `edge-clipped` instead of pretending the PNG exists.
- **List**: `paintTrophyThumb` skips the blob-image and missing-card branches for a clipped record, enters `resolveTrophySprite`, and appends `.trophy-sprite`. Its `onerror` restores the shared placeholder and changes the item title to the unavailable copy. `tests/trophy-render.test.js` executes this path.
- **Lightbox**: `paintTrophyLightboxArt` checks `rec.captureClipped` before `rec.blob`, then calls `trophySpriteFallback`. A valid resolver result renders `.trophy-lb-img.trophy-sprite` with alt text `<species> species art`; only a null/rejected/failed sprite reaches the unavailable placeholder.
- **Counts**: `trophyRetention` excludes a blob-less clipped record from the missing-screenshot count, so the list/footer do not report the intentional fallback as damage.
- **Verification**: current-turn `node --test` passes **515/515**; `node --check panel.js` and `git diff --check` pass. `tests/trophy-render.test.js` executes both render seams with a fake DOM rather than matching source strings.
- **List error fallback**: the generated `.trophy-sprite` now has an `onerror` that restores the shared placeholder; the new test simulates the failure. The lightbox already had the equivalent handler.

---

## Capture Execution Review (2026-11-28)
- **Verdict**: Confirmed. The retry/clipped behavior is now executed against the real capture function, not inferred from source strings.
- **Harness**: `tests/trophy-render.test.js` extracts `captureCardBlob()` and runs it in a VM with the real timing helpers, a fake canvas source, and a recording `readCanvasPixels()`. It asserts the first default crop's cleaned fish touches the capture edge, the next read uses `+0.20` headroom, and the selected box is wider/taller and canvas-clamped.
- **Unfittable art**: a fish reaching the canvas edge exhausts the bounded `0, .20, .40, .65` ladder. The final read is the full canvas, `meta.clipped` is true, and the real `saveTrophyCard()` persists no PNG with `captureError: 'edge-clipped'`.
- **Consumer proof**: the saved clipped record is passed through the real `paintTrophyThumb()` and `paintTrophyLightboxArt()` seams. Both resolve species art from the record, never call `URL.createObjectURL`, and do not throw.
- **Cleanup**: the detached thin warm fin and a 3×3 component exactly at the 1% area floor survive `stripCardSpecks()`; a 1px sub-threshold speck is removed.

---

## Verification Boundary
- The browser harness uses seeded trophy records and stubs game APIs; it does not prove a live oversized catch or audible chime.
- `docs/tasks/TASK-2026-11-28-trophy-capture-and-ui-audit.md` owns the live-game manual check.
