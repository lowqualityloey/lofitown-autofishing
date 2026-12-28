// @ts-check
/* src/trophystar.js — find the flat shiny star baked into a saved capture, and paint it out.
 *
 * The trophy lightbox shows the game's own catch-card capture. A shiny card prints one static
 * frame of the game's twinkle on its nameplate, and the panel's job here is to replace it with the
 * animated sprite the game itself uses (sheet-ui-fishing-0.json, shiny-star/star1..star7). The
 * star's position inside the card is not fixed: the nameplate wraps, card art differs by rarity,
 * and the capture is cropped and downscaled before it is stored. So the star is located, not
 * assumed: the caller supplies the alpha masks of every animation frame and this module matches
 * their silhouette against "ink" pixels in the nameplate band.
 *
 * Everything here is pure (RGBA buffers and alpha masks in, plain numbers and buffers out), so it
 * runs in the unit suite on hand-built images. No DOM, no canvas, no game access.
 *
 * UMD: browser global AutoFishTrophyStar, CommonJS require('./src/trophystar.js').
 */
/**
 * @param {any} root
 * @param {() => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishTrophyStar = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Alpha of one sprite frame as a 0..1 coverage map. The star sprites carry their shape in alpha;
   * colour differs per frame (the twinkle alternates), so geometry is the only stable signal.
   * @param {Uint8Array | Uint8ClampedArray} data RGBA
   * @param {number} w
   * @param {number} h
   */
  function maskFromAlpha(data, w, h) {
    var out = new Float32Array(w * h);
    for (var p = 0, i = 3; p < out.length; p++, i += 4) out[p] = data[i] / 255;
    return { w: w, h: h, data: out };
  }

  /**
   * Union of several frames: every pixel any frame lights up belongs to the silhouette, so one
   * match finds the star wherever it moves inside the twinkle.
   * @param {Array<{ w: number, h: number, data: Float32Array } | null | undefined>} masks
   */
  function unionMasks(masks) {
    var list = (masks || []).filter(Boolean);
    var first = list[0];
    if (!first || !first.w || !first.h) return null;
    var w = first.w, h = first.h;
    var out = new Float32Array(w * h);
    list.forEach(function (m) {
      if (!m || m.w !== w || m.h !== h) return;
      for (var p = 0; p < out.length; p++) if (m.data[p] > out[p]) out[p] = m.data[p];
    });
    return { w: w, h: h, data: out };
  }

  /**
   * The card's nameplate band, as a fraction of the stored capture. The star prints beside the
   * species name on the upper half of the card; the lower half holds weight, quality and value.
   * @param {number} w
   * @param {number} h
   */
  function nameplateBounds(w, h) {
    return {
      x0: Math.max(0, Math.round(w * 0.52)),
      y0: Math.max(0, Math.round(h * 0.24)),
      x1: Math.min(w, Math.round(w * 0.99)),
      y1: Math.min(h, Math.round(h * 0.62)),
    };
  }

  /**
   * Locate the star inside `bounds` by matching the frame silhouette against ink pixels.
   *
   * The scale search runs over the caller's minWidth..maxWidth (the panel asks for 8–20% of the
   * capture width, which covers the printed star and its HiDPI variants); the default is 9–34 px.
   * The coarse pass keeps several distinct position peaks and refines each, so a small
   * high-contrast piece of type or card art cannot pull the only search window away from the
   * full star. The score subtracts ink that lands just outside the silhouette, so a busy name or
   * a printed border does not win by accident.
   *
   * @param {{ data: Uint8Array | Uint8ClampedArray, w?: number, h?: number, width?: number, height?: number }} img
   * @param {{ w: number, h: number, data: Float32Array }} mask union silhouette
   * @param {{ x0: number, y0: number, x1: number, y1: number } | null} [bounds]
   * @param {{ minWidth?: number, maxWidth?: number, steps?: number, minScore?: number }} [opts]
   * @returns {{ x: number, y: number, w: number, h: number, score: number } | null}
   */
  function findStarIn(img, mask, bounds, opts) {
    var o = opts || {};
    // Accepts a plain {data,w,h} buffer or a DOM ImageData (which names its size width/height).
    var W = img.w || img.width, H = img.h || img.height, d = img.data;
    if (!W || !H) return null;
    var b = bounds || nameplateBounds(W, H);
    var x0 = Math.max(0, Math.min(W - 1, b.x0 | 0));
    var y0 = Math.max(0, Math.min(H - 1, b.y0 | 0));
    var x1 = Math.max(x0 + 1, Math.min(W, b.x1 | 0));
    var y1 = Math.max(y0 + 1, Math.min(H, b.y1 | 0));
    var bw = x1 - x0, bh = y1 - y0;
    if (bw < 12 || bh < 12) return null;
    // Background is the row's dominant colour (a coarse colour mode, averaged back to full
    // precision), so the star is whatever does not match its own row. The nameplate is a wide
    // flat tile, so it wins every row it covers even when the printed name or the star takes a
    // slice of it. A right-hand strip looked simpler but broke whenever the plate stopped short
    // of that strip: the card's cream margin became the background and the whole plate turned to
    // "ink". A chroma test also failed on the real atlas, whose dim frames average chroma 43
    // against a tan plate's 48.
    var ink = new Uint8Array(bw * bh);
    var counts = new Int32Array(32768);
    // The band also covers card art and the card's paper margin. A tall card's art can outnumber
    // the paper there, so look for any frequent light neutral colour instead of only the single
    // mode. The right margin can touch a star at the plate edge (real Shiny Mackerel dim frame,
    // whale-shark card); excluding paper keeps that arm from merging into the huge border
    // component. Star fills are saturated (pink, blue, orange), so this never erases the star.
    var globalCounts = new Int32Array(32768);
    for (var gy = 0; gy < bh; gy++) {
      for (var gx = 0; gx < bw; gx++) {
        var gi = ((gy + y0) * W + (gx + x0)) * 4;
        if (d[gi + 3] < 140) continue;
        globalCounts[((d[gi] >> 3) << 10) | ((d[gi + 1] >> 3) << 5) | (d[gi + 2] >> 3)]++;
      }
    }
    var paper = new Uint8Array(32768);
    var minPaper = Math.max(24, Math.round(bw * bh * 0.004));
    for (var pk = 0; pk < globalCounts.length; pk++) {
      if (globalCounts[pk] < minPaper) continue;
      var pr = ((pk >> 10) << 3) + 4;
      var pg = (((pk >> 5) & 31) << 3) + 4;
      var pb = ((pk & 31) << 3) + 4;
      var pmin = Math.min(pr, pg, pb), pmax = Math.max(pr, pg, pb);
      if (pmin >= 195 && pmax - pmin <= 65) paper[pk] = 1;
    }
    for (var y = 0; y < bh; y++) {
      var keys = [];
      for (var sx = 0; sx < bw; sx++) {
        var si = ((y + y0) * W + (x0 + sx)) * 4;
        if (d[si + 3] < 140) continue;
        var key = ((d[si] >> 3) << 10) | ((d[si + 1] >> 3) << 5) | (d[si + 2] >> 3);
        if (!counts[key]) keys.push(key);
        counts[key]++;
      }
      var bestKey = -1, bestN = 0;
      for (var kk = 0; kk < keys.length; kk++) {
        if (counts[keys[kk]] > bestN) { bestN = counts[keys[kk]]; bestKey = keys[kk]; }
      }
      var sr = 0, sg = 0, sb = 0, sn = 0;
      if (bestKey >= 0) {
        for (sx = 0; sx < bw; sx++) {
          si = ((y + y0) * W + (x0 + sx)) * 4;
          if (d[si + 3] < 140) continue;
          var k2 = ((d[si] >> 3) << 10) | ((d[si + 1] >> 3) << 5) | (d[si + 2] >> 3);
          if (k2 !== bestKey) continue;
          sr += d[si]; sg += d[si + 1]; sb += d[si + 2]; sn++;
        }
      }
      for (kk = 0; kk < keys.length; kk++) counts[keys[kk]] = 0;
      if (!sn) continue;
      var bg = { r: sr / sn, g: sg / sn, b: sb / sn };
      for (var x = 0; x < bw; x++) {
        var i = ((y + y0) * W + (x + x0)) * 4;
        if (d[i + 3] < 150) continue;
        // A dim twinkle frame can print its pink fill only ~23 RGB units from the plate
        // (squared distance ~531, e.g. 220,178,185 on 207,197,184). The old 900 floor kept only
        // the darker outline, so a multi-part star broke into fragments and a tiny companion won
        // the match. 450 includes the dim fill; paper is already excluded above.
        var dr = d[i] - bg.r, dg = d[i + 1] - bg.g, db = d[i + 2] - bg.b;
        var key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
        ink[y * bw + x] = !paper[key] && (dr * dr + dg * dg + db * db) > 450 ? 1 : 0;
      }
    }
    // Connected components of ink. The star is an isolated blob roughly its own size; the card's
    // cream margin beside the nameplate is a big rectangle, and a diamond template fits inside a
    // corner of it unless the blob itself is checked. One flood fill, then a bbox test per match.
    var comp = new Int32Array(bw * bh).fill(-1);
    var compBox = [];
    var stack = [];
    for (var cy = 0; cy < bh; cy++) {
      for (var cx = 0; cx < bw; cx++) {
        if (!ink[cy * bw + cx] || comp[cy * bw + cx] >= 0) continue;
        var id = compBox.length;
        var box = { x0: cx, y0: cy, x1: cx, y1: cy };
        comp[cy * bw + cx] = id;
        stack.push(cy * bw + cx);
        while (stack.length) {
          var at = stack.pop();
          var ax = at % bw, ay = (at / bw) | 0;
          if (ax < box.x0) box.x0 = ax; if (ax > box.x1) box.x1 = ax;
          if (ay < box.y0) box.y0 = ay; if (ay > box.y1) box.y1 = ay;
          if (ax > 0 && ink[at - 1] && comp[at - 1] < 0) { comp[at - 1] = id; stack.push(at - 1); }
          if (ax + 1 < bw && ink[at + 1] && comp[at + 1] < 0) { comp[at + 1] = id; stack.push(at + 1); }
          if (ay > 0 && ink[at - bw] && comp[at - bw] < 0) { comp[at - bw] = id; stack.push(at - bw); }
          if (ay + 1 < bh && ink[at + bw] && comp[at + bw] < 0) { comp[at + bw] = id; stack.push(at + bw); }
        }
        compBox.push(box);
      }
    }
    function blobFits(ox, oy, sc) {
      for (var k = 0; k < sc.on.length; k++) {
        var p = sc.on[k];
        var at = (oy + ((p / sc.sw) | 0)) * bw + ox + (p % sc.sw);
        if (!ink[at]) continue;
        var box = compBox[comp[at]];
        if (!box) return false;
        return (box.x1 - box.x0 + 1) <= sc.sw * 1.9 && (box.y1 - box.y0 + 1) <= sc.sh * 2.2;
      }
      return false;
    }

    var minWidth = o.minWidth == null ? 9 : o.minWidth;
    var maxWidth = o.maxWidth == null ? Math.min(34, bw) : Math.min(o.maxWidth, bw);
    var steps = o.steps == null ? 7 : Math.max(1, o.steps);
    if (maxWidth < minWidth) return null;
    // One sparse sample per scale: a sparkle has ~100 lit pixels and 64 of them score the same.
    function keep(list, cap) {
      if (list.length <= cap) return list;
      var stride = Math.ceil(list.length / cap);
      var out = [];
      for (var i = 0; i < list.length; i += stride) out.push(list[i]);
      return out;
    }
    /** @param {number} sw @returns {{ sw: number, sh: number, on: number[], off: number[] } | null} */
    function makeScale(sw) {
      var sh = Math.max(4, Math.round(sw * mask.h / mask.w));
      if (sw > bw || sh > bh) return null;
      var on = [], off = [];
      for (var my = 0; my < sh; my++) {
        var sy = Math.min(mask.h - 1, Math.floor(my * mask.h / sh));
        for (var mx = 0; mx < sw; mx++) {
          var sx = Math.min(mask.w - 1, Math.floor(mx * mask.w / sw));
          (mask.data[sy * mask.w + sx] >= 0.5 ? on : off).push(my * sw + mx);
        }
      }
      if (on.length < 20) return null;
      return { sw: sw, sh: sh, on: keep(on, 72), off: keep(off, 40) };
    }
    /** @type {Array<{ sw: number, sh: number, on: number[], off: number[] }>} */
    var scales = [];
    for (var s = 0; s < steps; s++) {
      var sw = Math.round(minWidth + (maxWidth - minWidth) * (steps === 1 ? 0 : s / (steps - 1)));
      var sc = makeScale(sw);
      if (sc) scales.push(sc);
    }
    if (!scales.length) return null;

    // Four silhouette anchors (top tip, bottom tail, left arm, right edge), measured from the
    // union rather than hard-coded: a horizontal plate edge can imitate a star's fill, but it
    // cannot be inked at the top and the bottom of the same small box, nor on both sides.
    // The sprite may not touch its frame's edges (a hand-built or re-cropped star can sit inset),
    // so the anchor bands come from the mask's own bounding box, not the frame border.
    var mbx0 = mask.w, mbx1 = -1, mby0 = mask.h, mby1 = -1;
    for (var by = 0; by < mask.h; by++) {
      for (var bx = 0; bx < mask.w; bx++) {
        if (mask.data[by * mask.w + bx] < 0.5) continue;
        if (bx < mbx0) mbx0 = bx;
        if (bx > mbx1) mbx1 = bx;
        if (by < mby0) mby0 = by;
        if (by > mby1) mby1 = by;
      }
    }
    if (mbx1 < mbx0 || mby1 < mby0) return null;
    var bandX = Math.max(1, Math.floor((mbx1 - mbx0 + 1) * 0.15));
    var bandY = Math.max(1, Math.floor((mby1 - mby0 + 1) * 0.15));

    function bandAnchor(y0b, y1b, x0b, x1b) {
      var sx = 0, sy = 0, n = 0;
      for (var yy = y0b; yy <= y1b; yy++) {
        for (var xx = x0b; xx <= x1b; xx++) {
          if (mask.data[yy * mask.w + xx] < 0.5) continue;
          sx += xx; sy += yy; n++;
        }
      }
      return n ? { x: sx / n / (mask.w - 1), y: sy / n / (mask.h - 1) } : null;
    }
    /** @type {Array<{ x: number, y: number }>} */
    var anchors = [];
    var anchorCandidates = [
      bandAnchor(mby0, mby0 + bandY, mbx0, mbx1),
      bandAnchor(mby1 - bandY, mby1, mbx0, mbx1),
      bandAnchor(mby0, mby1, mbx0, mbx0 + bandX),
      bandAnchor(mby0, mby1, mbx1 - bandX, mbx1),
    ];
    for (var ac = 0; ac < anchorCandidates.length; ac++) {
      var cand = anchorCandidates[ac];
      if (cand) anchors.push(cand);
    }
    if (anchors.length < 4) return null;

    function anchorInk(ox, oy, sc, tol) {
      for (var a = 0; a < anchors.length; a++) {
        var ax = ox + Math.round(anchors[a].x * (sc.sw - 1));
        var ay = oy + Math.round(anchors[a].y * (sc.sh - 1));
        var found = 0;
        for (var dy = -tol; dy <= tol && !found; dy++) {
          for (var dx = -tol; dx <= tol && !found; dx++) {
            var px = ax + dx, py = ay + dy;
            if (px < 0 || py < 0 || px >= bw || py >= bh) continue;
            if (ink[py * bw + px]) found = 1;
          }
        }
        if (!found) return false;
      }
      return true;
    }

    /** A solid patch or a window ringed by another colour is a corner, not a sparkle. */
    function shapePlausible(ox, oy, sc) {
      var grid = 0;
      for (var gy = 0; gy < 5; gy++) {
        for (var gx = 0; gx < 5; gx++) {
          grid += ink[(oy + ((gy * (sc.sh - 1) / 4) | 0)) * bw + ox + ((gx * (sc.sw - 1) / 4) | 0)];
        }
      }
      if (grid > 21) return false;                 // 84% solid: a plate area, not a sprite
      var ring = 0, ringN = 0, x, y;
      for (x = ox - 1; x <= ox + sc.sw; x++) {
        if (x < 0 || x >= bw) continue;
        if (oy > 0) { ring += ink[(oy - 1) * bw + x]; ringN++; }
        if (oy + sc.sh < bh) { ring += ink[(oy + sc.sh) * bw + x]; ringN++; }
      }
      for (y = oy; y < oy + sc.sh; y++) {
        if (ox > 0) { ring += ink[y * bw + ox - 1]; ringN++; }
        if (ox + sc.sw < bw) { ring += ink[y * bw + ox + sc.sw]; ringN++; }
      }
      // The printed name may sit on one side; more than half the ring means the window is inside
      // a larger ink region (a card corner or a solid block) rather than around an isolated star.
      return !ringN || ring / ringN <= 0.5;
    }

    function scoreAt(ox, oy, sc, tol) {
      if (!blobFits(ox, oy, sc)) return 0;
      if (!shapePlausible(ox, oy, sc)) return 0;
      if (!anchorInk(ox, oy, sc, tol)) return 0;
      var hit = 0, k, p;
      for (k = 0; k < sc.on.length; k++) {
        p = sc.on[k];
        hit += ink[(oy + ((p / sc.sw) | 0)) * bw + ox + (p % sc.sw)];
      }
      var cover = hit / sc.on.length;
      if (cover < 0.42) return 0;
      var stray = 0;
      for (k = 0; k < sc.off.length; k++) {
        p = sc.off[k];
        stray += ink[(oy + ((p / sc.sw) | 0)) * bw + ox + (p % sc.sw)];
      }
      var penalty = sc.off.length ? (stray / sc.off.length) : 0;
      return cover - penalty * 0.35;
    }

    // Coarse pass over every fourth pixel. Keep the six best separated peaks instead of one
    // global winner: on a tall card or a wrapped name, a high-contrast speck in the card art can
    // outscore the true star at the coarse pass, and refining only that peak loses the real star.
    // Refinement then visits each peak at every scale with a 1 px stride.
    /** @type {Array<{ ox: number, oy: number, score: number, sc: any }>} */
    var peaks = [];
    var PEAK_LIMIT = 6;
    var PEAK_SEP = 4;
    /** @param {number} ox @param {number} oy @param {number} score @param {any} sc */
    function addPeak(ox, oy, score, sc) {
      if (score < 0.3) return;
      for (var pi = 0; pi < peaks.length; pi++) {
        var old = peaks[pi];
        if (Math.abs(old.ox - ox) <= PEAK_SEP && Math.abs(old.oy - oy) <= PEAK_SEP) {
          if (score <= old.score) return;
          peaks.splice(pi, 1);
          break;
        }
      }
      peaks.push({ ox: ox, oy: oy, score: score, sc: sc });
      peaks.sort(function (a, b) { return b.score - a.score; });
      if (peaks.length > PEAK_LIMIT) peaks.pop();
    }
    for (var scIdx = 0; scIdx < scales.length; scIdx++) {
      var sc0 = scales[scIdx];
      for (var coy = 0; coy + sc0.sh <= bh; coy += 4) {
        for (var cox = 0; cox + sc0.sw <= bw; cox += 4) {
          addPeak(cox, coy, scoreAt(cox, coy, sc0, 2), sc0);
        }
      }
    }
    if (!peaks.length) return null;

    /** @type {{ x: number, y: number, w: number, h: number, score: number } | null} */
    var best = null;
    for (var pIdx = 0; pIdx < peaks.length; pIdx++) {
      var peak = peaks[pIdx];
      for (var scJ = 0; scJ < scales.length; scJ++) {
        var scf = scales[scJ];
        var oy0 = Math.max(0, peak.oy - 5), oy1 = Math.min(bh - scf.sh, peak.oy + 5);
        var ox0 = Math.max(0, peak.ox - 5), ox1 = Math.min(bw - scf.sw, peak.ox + 5);
        for (var roy = oy0; roy <= oy1; roy++) {
          for (var rox = ox0; rox <= ox1; rox++) {
            var rScore = scoreAt(rox, roy, scf, 1);
            if (rScore > 0 && (!best || rScore > best.score)) {
              best = { x: rox + x0, y: roy + y0, w: scf.sw, h: scf.sh, score: +rScore.toFixed(3) };
            }
          }
        }
      }
    }
    // The coarse scale list can step ~5 px on a 400 px card, skipping the star's exact width
    // (Garden Eel's 60 px star lands between 55 and 64). A skipped width scores a little lower and
    // can let the tightened box merge the neighbouring name letter. Refine +-one coarse step at
    // 1 px around the winner, letting the box shift a few pixels.
    if (best) {
      var span = Math.max(1, maxWidth - minWidth);
      var stepW = Math.max(1, Math.ceil(span / Math.max(1, steps - 1)));
      var bwx = best.x - x0, bwy = best.y - y0;
      var fw0 = Math.max(minWidth, best.w - stepW), fw1 = Math.min(maxWidth, best.w + stepW);
      for (var fsw = fw0; fsw <= fw1; fsw++) {
        var fsc = makeScale(fsw);
        if (!fsc) continue;
        var fy0 = Math.max(0, bwy - 5), fy1 = Math.min(bh - fsc.sh, bwy + 5);
        var fx0 = Math.max(0, bwx - 5), fx1 = Math.min(bw - fsc.sw, bwx + 5);
        for (var fry = fy0; fry <= fy1; fry++) {
          for (var frx = fx0; frx <= fx1; frx++) {
            var fScore = scoreAt(frx, fry, fsc, 1);
            if (fScore > 0 && (!best || fScore > best.score)) {
              best = { x: frx + x0, y: fry + y0, w: fsc.sw, h: fsc.sh, score: +fScore.toFixed(3) };
            }
          }
        }
      }
    }
    var minScore = o.minScore == null ? 0.52 : o.minScore;
    if (!best || best.score < minScore) return null;

    // Tighten the rect to the ink the match actually covers. A scale search can settle one step
    // small (the dense core scores a touch higher than the full sprite), and an overlay placed on
    // that smaller rect would leave the printed star's arms poking out. The component set inside
    // the box is the printed star, so its exact bounds win; the cap stops a touch of printed name
    // from stretching the box into a different shape.
    var obx0 = Math.max(0, (best.x - x0) - 1), oby0 = Math.max(0, (best.y - y0) - 1);
    var obx1 = Math.min(bw - 1, (best.x - x0) + best.w), oby1 = Math.min(bh - 1, (best.y - y0) + best.h);
    var seen = {};
    var bx0 = bw, by0 = bh, bx1 = -1, by1 = -1;
    for (y = oby0; y <= oby1; y++) {
      for (x = obx0; x <= obx1; x++) {
        var li = comp[y * bw + x];
        if (li < 0 || seen[li]) continue;
        seen[li] = 1;
        var cb = compBox[li];
        if (!cb) continue;
        // Only pull in a component that mostly sits in the box. A neighbouring name letter can
        // touch the box by a few pixels (Garden Eel's "E" beside the star's left spark); its
        // centre outside the box means it is type, not a detached piece of the star.
        var ccx = (cb.x0 + cb.x1) / 2, ccy = (cb.y0 + cb.y1) / 2;
        if (ccx < best.x - x0 || ccx > best.x - x0 + best.w - 1 ||
            ccy < best.y - y0 || ccy > best.y - y0 + best.h - 1) continue;
        if (cb.x0 < bx0) bx0 = cb.x0; if (cb.x1 > bx1) bx1 = cb.x1;
        if (cb.y0 < by0) by0 = cb.y0; if (cb.y1 > by1) by1 = cb.y1;
      }
    }
    if (bx1 >= bx0 && by1 >= by0) {
      var nw = bx1 - bx0 + 1, nh = by1 - by0 + 1;
      if (nw >= best.w * 0.75 && nh >= best.h * 0.75 && nw <= best.w * 1.6 && nh <= best.h * 1.6) {
        best = { x: bx0 + x0, y: by0 + y0, w: nw, h: nh, score: best.score };
      }
    }
    return best;
  }

  /**
   * Null-safe entry point: the match body wants a non-null image and mask, and TS keeps captured
   * variables at their declared (nullable) type inside closures, so the guard lives here.
   *
   * @param {{ data: Uint8Array | Uint8ClampedArray, w?: number, h?: number, width?: number, height?: number }} img
   * @param {{ w: number, h: number, data: Float32Array } | null} mask union silhouette
   * @param {{ x0: number, y0: number, x1: number, y1: number } | null} [bounds]
   * @param {{ minWidth?: number, maxWidth?: number, steps?: number, minScore?: number }} [opts]
   * @returns {{ x: number, y: number, w: number, h: number, score: number } | null}
   */
  function findStar(img, mask, bounds, opts) {
    if (!img || !mask || !mask.data || !img.data) return null;
    return findStarIn(img, mask, bounds, opts);
  }

  /**
   * Paint the star out by filling each covered column from the plate just above and below it.
   * A flat plate becomes a flat patch; a plate edge that runs through the star keeps its side,
   * because each column reads its own neighbouring colour instead of one global fill.
   *
   * @param {{ data: Uint8Array | Uint8ClampedArray, w?: number, h?: number, width?: number, height?: number }} img
   * @param {{ x: number, y: number, w: number, h: number }} hit
   * @param {{ w: number, h: number, data: Float32Array }} mask
   * @returns {{ data: Uint8ClampedArray, filled: number } | null}
   */
  function scrubStar(img, hit, mask) {
    if (!img || !hit || !mask || !img.data) return null;
    var W = img.w || img.width, H = img.h || img.height;
    if (!W || !H) return null;
    var out = new Uint8ClampedArray(img.data);
    var x0 = Math.max(0, hit.x | 0), y0 = Math.max(0, hit.y | 0);
    var w = Math.max(1, Math.min(W - x0, hit.w | 0));
    var h = Math.max(1, Math.min(H - y0, hit.h | 0));
    var covered = new Uint8Array(w * h);
    var filled = 0;
    for (var y = 0; y < h; y++) {
      var sy = Math.min(mask.h - 1, Math.floor(y * mask.h / h));
      for (var x = 0; x < w; x++) {
        var sx = Math.min(mask.w - 1, Math.floor(x * mask.w / w));
        if (mask.data[sy * mask.w + sx] >= 0.35) covered[y * w + x] = 1;
      }
    }
    for (var col = 0; col < w; col++) {
      var gx = x0 + col;
      // Nearest opaque plate sample above and below this column, outside the patch.
      var up = -1, down = -1;
      for (var ay = y0 - 2; ay >= Math.max(0, y0 - 8); ay--) {
        var ui = (ay * W + gx) * 4;
        if (out[ui + 3] > 180) { up = ay; break; }
      }
      for (var by = y0 + h + 1; by <= Math.min(H - 1, y0 + h + 8); by++) {
        var di = (by * W + gx) * 4;
        if (out[di + 3] > 180) { down = by; break; }
      }
      if (up < 0 && down < 0) continue;
      // Same column, nearest plate sample: a flat plate stays flat, and a plate edge running
      // through the star keeps its own side because every column reads its own neighbour.
      var midY = y0 + h / 2;
      var useUp = up >= 0 && (down < 0 || (midY - up) <= (down - midY));
      var src = ((useUp ? up : down) * W + gx) * 4;
      var r = out[src], g = out[src + 1], b = out[src + 2], a = out[src + 3];
      for (var row = 0; row < h; row++) {
        var c = row * w + col;
        if (!covered[c]) continue;
        var pi = ((y0 + row) * W + gx) * 4;
        out[pi] = r; out[pi + 1] = g; out[pi + 2] = b; out[pi + 3] = a;
        filled++;
      }
    }
    return { data: out, filled: filled };
  }

  return {
    maskFromAlpha,
    unionMasks,
    nameplateBounds,
    findStar,
    scrubStar,
  };
});
