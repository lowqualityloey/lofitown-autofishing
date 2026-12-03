'use strict';
/**
 * Trophy star surgery: find the flat shiny star baked into a saved catch card, paint it out, and
 * never guess. The module is pure, so this suite builds RGBA cards by hand and checks pixel facts:
 * the star's rect, the scrub result, and every case that must return null.
 *
 * The frames themselves come from the game's UI atlas at runtime; here the template is a synthetic
 * sparkle drawn from a slightly different shape so the matcher is exercised, not the fixture.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const STAR = require(path.join(__dirname, '..', 'src', 'trophystar.js'));

const PLATE = [216, 200, 168];
const CARD = [242, 236, 220];
const STAR_INK = [214, 96, 104];
const NAME_INK = [70, 60, 50];

/** A four-point sparkle, the same family as the game's shiny-star frames. */
function sparkleMask(w, h) {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.abs((x - (w - 1) / 2) / ((w - 1) / 2));
      const dy = Math.abs((y - (h - 1) / 2) / ((h - 1) / 2));
      data[y * w + x] = Math.pow(dx, 0.55) + Math.pow(dy, 0.55) <= 1 ? 1 : 0;
    }
  }
  return { w, h, data };
}

function put(d, W, x, y, rgb) {
  const i = (y * W + x) * 4;
  d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
}

/**
 * A synthetic card: cream body, a muted tan nameplate, a dark printed name on the left of the
 * plate, and optionally the shiny star at a chosen spot.
 */
function card(opts) {
  const o = opts || {};
  const W = 480, H = 600;
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 30; y < 570; y++) for (let x = 30; x < 450; x++) put(d, W, x, y, CARD);
  for (let y = 300; y < 362; y++) for (let x = 60; x < 420; x++) put(d, W, x, y, PLATE);
  // The printed name: neutral ink, left of the star, wide enough to be tempting.
  for (let y = 318; y < 342; y++) for (let x = 78; x < 250; x += 2) put(d, W, x, y, NAME_INK);
  const mask = sparkleMask(20, 16);
  let rect = null;
  if (o.star !== false) {
    const x0 = o.x == null ? 330 : o.x;
    const y0 = o.y == null ? 312 : o.y;
    const w = o.w == null ? 22 : o.w;
    const h = o.h == null ? 18 : o.h;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const mx = Math.min(19, Math.floor((x * 20) / w));
        const my = Math.min(15, Math.floor((y * 16) / h));
        if (mask.data[my * 20 + mx] < 0.5) continue;
        put(d, W, x0 + x, y0 + y, STAR_INK);
      }
    }
    rect = { x: x0, y: y0, w, h };
  }
  return { img: { data: d, w: W, h: H }, mask, rect };
}

test('the union of frames is one silhouette', () => {
  const a = sparkleMask(20, 16);
  const b = { w: 20, h: 16, data: new Float32Array(320) };
  assert.equal(STAR.unionMasks([]), null);
  assert.equal(STAR.unionMasks([null, undefined]), null);
  const u = STAR.unionMasks([a, b]);
  assert.equal(u.w, 20);
  assert.equal(u.h, 16);
  assert.equal(u.data.length, 320);
  let lit = 0;
  for (let i = 0; i < u.data.length; i++) if (u.data[i] > 0) lit++;
  assert.ok(lit > 40, 'the sparkle has a real silhouette: ' + lit);
  assert.equal(STAR.unionMasks([a]) && STAR.unionMasks([a, b]).data[0], u.data[0]);
});

test('the nameplate band is a fraction of the card, never off-image', () => {
  const b = STAR.nameplateBounds(480, 600);
  assert.ok(b.x0 >= 240 && b.x0 < b.x1 && b.x1 <= 480, JSON.stringify(b));
  assert.ok(b.y0 >= 100 && b.y0 < b.y1 && b.y1 <= 600, JSON.stringify(b));
  const tiny = STAR.nameplateBounds(10, 10);
  assert.ok(tiny.x0 >= 0 && tiny.x1 <= 10 && tiny.y1 <= 10);
});

test('an ImageData-shaped image (width/height) is accepted like a plain buffer', () => {
  const built = card({ star: true });
  const img = built.img;
  const plain = { data: img.data, w: img.w, h: img.h };
  const dom = { data: img.data, width: img.w, height: img.h };
  const a = STAR.findStar(plain, built.mask, STAR.nameplateBounds(img.w, img.h));
  const b = STAR.findStar(dom, built.mask, STAR.nameplateBounds(img.w, img.h));
  assert.ok(a && b);
  assert.deepEqual({ x: b.x, y: b.y, w: b.w, h: b.h }, { x: a.x, y: a.y, w: a.w, h: a.h });
  const scrub = STAR.scrubStar(dom, b, built.mask); // the panel passes getImageData() straight through
  assert.ok(scrub && scrub.filled > 0);
});

test('the real Shiny Puffer card: the printed star is found, then scrubbed away', () => {
  // The card from the owner's screenshot (380x405, cropped as the panel stores it) with the real
  // atlas union mask: this is the fixture that catches a range calibrated on a synthetic 22 px
  // sprite. The star is 60x42 here, 16% of the capture width.
  const dir = path.join(__dirname, 'fixtures');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'shiny-puffer.json'), 'utf8'));
  const raw = zlib.inflateRawSync(fs.readFileSync(path.join(dir, 'shiny-puffer.rgba.deflate')));
  assert.equal(raw.length, meta.w * meta.h * 4, 'the fixture holds one full RGBA card');
  const data = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.length);
  const mask = { w: 20, h: 16, data: Float32Array.from(meta.mask, (c) => (c === '1' ? 1 : 0)) };
  const img = { data: data, w: meta.w, h: meta.h };
  const bounds = STAR.nameplateBounds(meta.w, meta.h);
  const opts = {
    minWidth: Math.max(11, Math.round(meta.w * 0.03)),
    maxWidth: Math.max(20, Math.round(meta.w * 0.2)),
    steps: 12,
    minScore: 0.72,
  };
  const hit = STAR.findStar(img, mask, bounds, opts);
  assert.ok(hit, 'the printed sparkle must match at its real size');
  assert.ok(Math.abs(hit.x - meta.star.x) <= 3 && Math.abs(hit.y - meta.star.y) <= 3, 'rect ' + JSON.stringify(hit));
  assert.ok(Math.abs(hit.w - meta.star.w) <= 6 && Math.abs(hit.h - meta.star.h) <= 6, 'size ' + JSON.stringify(hit));
  assert.ok(hit.score >= 0.75, 'score ' + hit.score);
  const scrub = STAR.scrubStar(img, hit, mask);
  assert.ok(scrub && scrub.filled > 800, 'the patch covers the star');
  const after = STAR.findStar({ data: scrub.data, w: meta.w, h: meta.h }, mask, bounds, opts);
  assert.equal(after, null, 'no star survives the scrub');
});

test('the star is found at its drawn rect, not at the printed name', () => {
  const { img, mask, rect } = card();
  const hit = STAR.findStar(img, mask, STAR.nameplateBounds(img.w, img.h));
  assert.ok(hit, 'a saturated sparkle on the plate must match');
  assert.ok(Math.abs(hit.x - rect.x) <= 3, 'x ' + hit.x + ' vs ' + rect.x);
  assert.ok(Math.abs(hit.y - rect.y) <= 3, 'y ' + hit.y + ' vs ' + rect.y);
  assert.ok(Math.abs(hit.w - rect.w) <= 4, 'w ' + hit.w + ' vs ' + rect.w);
  assert.ok(hit.score >= 0.52, 'score ' + hit.score);
});

test('a card without a star returns null instead of a guess', () => {
  const { img, mask } = card({ star: false });
  assert.equal(STAR.findStar(img, mask, STAR.nameplateBounds(img.w, img.h)), null);
});

test('a star above the nameplate band is not this star', () => {
  const { img, mask } = card({ y: 60 });
  assert.equal(STAR.findStar(img, mask, STAR.nameplateBounds(img.w, img.h)), null);
});

test('the confidence floor can refuse a partial match', () => {
  const { img, mask } = card();
  assert.equal(STAR.findStar(img, mask, STAR.nameplateBounds(img.w, img.h), { minScore: 1.01 }), null);
});

test('scrubbing paints the star out from the plate and leaves the rest alone', () => {
  const { img, mask, rect } = card();
  const hit = STAR.findStar(img, mask, STAR.nameplateBounds(img.w, img.h));
  assert.ok(hit);
  const before = new Uint8ClampedArray(img.data);
  const out = STAR.scrubStar(img, hit, mask);
  assert.ok(out && out.filled > 40, 'the covered pixels are counted');
  assert.equal(out.data.length, before.length);
  // Every scrubbed pixel inside the hit is the plate colour, not the star.
  let starPixels = 0;
  for (let y = hit.y; y < hit.y + hit.h; y++) {
    for (let x = hit.x; x < hit.x + hit.w; x++) {
      const i = (y * img.w + x) * 4;
      if (out.data[i] === STAR_INK[0] && out.data[i + 1] === STAR_INK[1]) starPixels++;
    }
  }
  assert.equal(starPixels, 0, 'no star-coloured pixel survives the patch');
  // The source buffer is never modified in place: the caller's stored capture stays untouched.
  assert.equal(Buffer.compare(Buffer.from(img.data), Buffer.from(before)), 0);
  // A pixel far from the star keeps its exact value.
  const far = (100 * img.w + 100) * 4;
  assert.equal(out.data[far], before[far]);
  assert.equal(out.data[far + 1], before[far + 1]);
});

test('scrubbing an empty hit changes nothing', () => {
  const { img, mask } = card();
  const out = STAR.scrubStar(img, { x: 0, y: 0, w: 0, h: 0 }, mask);
  assert.ok(out);
  assert.equal(out.filled, 0);
  assert.deepEqual(Array.from(out.data.slice(0, 400)), Array.from(img.data.slice(0, 400)));
});
