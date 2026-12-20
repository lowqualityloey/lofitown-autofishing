'use strict';
/**
 * The dial's circle is the one piece of geometry a fresh run cannot learn without a prompt, so it
 * is remembered across reloads. The pure block lives in autofish.js and is extracted here by its
 * sentinels, like the timing core and the ledger.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const Ledger = require('../src/ledger.js');

const SRC = readFileSync(join(__dirname, '..', 'autofish.js'), 'utf8');
const LOOP_SRC = readFileSync(join(__dirname, '..', 'src', 'loop.js'), 'utf8');

function store(seed) {
  const data = new Map(Object.entries(seed || {}));
  return {
    data,
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
  };
}

function load(opts) {
  const o = opts || {};
  const st = o.store || store();
  const canvas = o.canvas === undefined ? { width: 1600, height: 1000 } : o.canvas;
  const mem = Ledger.createDialMemory({ localStorage: st }, () => canvas);
  return Object.assign({}, Ledger, mem, { store: st });
}

const T = load();

test('a remembered circle is reused unchanged on the canvas it was measured on', () => {
  assert.deepEqual(
    T.dialGeoFit({ cx: 840, cy: 411, R: 96, cw: 1680, ch: 1031 }, 1680, 1031),
    { cx: 840, cy: 411, R: 96 }
  );
});

test('a remembered circle scales with a proportionally resized canvas', () => {
  assert.deepEqual(
    T.dialGeoFit({ cx: 840, cy: 411, R: 96, cw: 1680, ch: 1031 }, 1260, 773.25),
    { cx: 630, cy: 308, R: 72 }
  );
  assert.deepEqual(
    T.dialGeoFit({ cx: 1680, cy: 822, R: 192, cw: 3360, ch: 2062 }, 3360, 2062, 2),
    { cx: 1680, cy: 822, R: 192 },
    'a HiDPI backing store already carries the scale; the band is canvas-relative'
  );
});

test('the remembered radius band follows the 3x canvas and still rejects a huge circle', () => {
  const band = T.dialRadiusBand(1285, 822);
  assert.deepEqual(band, { min: 41, max: 312 }, '1285x822 accepts the live ~200 px dial');
  assert.deepEqual(
    T.dialGeoFit({ cx: 642, cy: 411, R: 200, cw: 1285, ch: 822 }, 1285, 822),
    { cx: 642, cy: 411, R: 200 },
    'the 3x dial is remembered across a reload'
  );
  assert.equal(
    T.dialGeoFit({ cx: 840, cy: 411, R: 400, cw: 1680, ch: 1031 }, 1680, 1031),
    null,
    'a 400 px circle is not the dial at 1680x1031'
  );
  assert.deepEqual(
    T.dialGeoFit({ cx: 840, cy: 411, R: 96, cw: 1680, ch: 1031 }, 1680, 1031),
    { cx: 840, cy: 411, R: 96 },
    'the old 1x dial still passes'
  );
});

test('a circle from a different aspect, or junk, is not trusted', () => {
  const good = { cx: 840, cy: 411, R: 96, cw: 1680, ch: 1031 };
  assert.equal(T.dialGeoFit(good, 1680, 800), null, 'a different aspect is a different camera');
  assert.equal(T.dialGeoFit(good, 0, 0), null);
  assert.equal(T.dialGeoFit(null, 1680, 1031), null);
  assert.equal(T.dialGeoFit({ cx: 'x', cy: 411, R: 96, cw: 1680, ch: 1031 }, 1680, 1031), null);
  assert.equal(T.dialGeoFit({ cx: 10, cy: 411, R: 400, cw: 1680, ch: 1031 }, 1680, 1031), null, 'R out of range');
  assert.equal(T.dialGeoFit({ cx: -5, cy: 411, R: 96, cw: 1680, ch: 1031 }, 1680, 1031), null);
});

test('the memory round-trips, and a broken store is not fatal', () => {
  const one = load();
  assert.equal(one.saveDialMemory({ cx: 840.4, cy: 411.2, R: 96 }), true);
  assert.deepEqual(one.loadDialMemory(), { cx: 840, cy: 411, R: 96, cw: 1600, ch: 1000 });
  assert.equal(one.saveDialMemory(null), false, 'no canvas means no write');
  assert.equal(load({ canvas: null }).saveDialMemory({ cx: 1, cy: 1, R: 90 }), false);

  const bad = load({ store: store({ [T.DIAL_KEY]: '{not json' }) });
  assert.equal(bad.loadDialMemory(), null);
  const wrong = load({ store: store({ [T.DIAL_KEY]: JSON.stringify({ v: 2, cx: 1, cy: 1, R: 90, cw: 1, ch: 1 }) }) });
  assert.equal(wrong.loadDialMemory(), null, 'an unknown version is not read');
  const hostile = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const blocked = load({ store: hostile });
  assert.equal(blocked.loadDialMemory(), null);
  assert.equal(blocked.saveDialMemory({ cx: 1, cy: 1, R: 90 }), false);
});

test('sameDial only treats a small move as the same widget', () => {
  assert.equal(T.sameDial({ cx: 800, cy: 400, R: 96 }, { cx: 802, cy: 401, R: 97 }), true);
  assert.equal(T.sameDial({ cx: 800, cy: 400, R: 96 }, { cx: 810, cy: 400, R: 96 }), false);
  assert.equal(T.sameDial(null, { cx: 1, cy: 1, R: 90 }), false);
});

test('a fresh start seeds the hint from memory or the play area, never a literal', () => {
  const from = SRC.indexOf('F.start = function');
  const to = SRC.indexOf('F.stop = function', from);
  const start = SRC.slice(from, to > from ? to : from + 6000);
  assert.match(start, /dialGeoFit\(loadDialMemory\(\)/);
  assert.match(start, /if \(!F\.lastGeo\)/);
  assert.doesNotMatch(start, /x: 861, y: 372/);
});

test('the dial search can widen, and a blind run has a whole-surface recovery', () => {
  assert.match(SRC, /F\.lockDial = function \(hintX, hintY, span\)/);
  assert.match(SRC, /function dialAnywhere\(force\)/);
  assert.match(SRC, /dialFallbackMs: \d+/, 'the fallback needs a default');
  const at = LOOP_SRC.indexOf('o.lockDial ? o.lockDial(F.hint.x, F.hint.y)');
  assert.ok(at > 0, 'the hinted search is missing');
  const step = LOOP_SRC.slice(at, at + 500);
  assert.match(step, /dialAnywhere/, 'step must fall back when the hint is wrong');
  assert.match(step, /F\.opts\.dialFallbackMs/);
});

test('a missed surface asks the other canvas before concluding there is no prompt', () => {
  // Live 2026-11-02: the game put the prompt layer back on its own sparse canvas while the bot read
  // the world canvas, and it reported zero bubbles for fifteen minutes with REEL! on screen.
  assert.match(SRC, /function probeOtherSurface/);
  assert.match(SRC, /const alt = probeOtherSurface\(\);/);
  assert.match(SRC, /function inkStats/, 'has-ink alone cannot tell the world from the UI layer');
  assert.match(SRC, /other\.density < 0\.5/, 'never hand the layer back to the dense world canvas');
  assert.match(SRC, /t - \(F\.altAt \|\| 0\) > 300/);
  // One hit is not evidence: require the same spot twice, and never adopt a dense layer while this
  // surface has ink of its own.
  assert.match(SRC, /const same = prev && Math\.abs\(prev\.x - found\.cx\) <= 12/);
  assert.match(SRC, /if \(!allowDense && inkStats\(alt\)\.density >= 0\.5\) \{[^}]*F\.altHit = null; return null; \}/, 'only the blank-adoption path may consider a dense layer');
  const probe = SRC.slice(SRC.indexOf('function probeOtherSurface'), SRC.indexOf('function checkSurface'));
  assert.ok(probe.indexOf('inkStats(alt).density >= 0.5') < probe.indexOf('uiCanvas = alt;'),
    'the dense world layer is rejected before any alternate snapshot or box readback');
});

test('a new dial opens the press gate, and a proven new triangle re-arms at once', () => {
  // Live 2026-11-02, narrow band 9/12: one lost attempt locked seven dials and pressed three times
  // with nothing rejected. The gate (F.armed) was never opened on arrival at a new spawn.
  assert.match(LOOP_SRC, /g\._armed0 = !!F\.armed;\s+F\.armed = true;/, 'a new spawn must open the gate');
  assert.match(LOOP_SRC, /const spawnProven = newTriangle\(F\.pressStamp, s, F\.dialBlinks, F\.opts\) \|\|/);
  assert.match(LOOP_SRC, /F\.acceptedAt != null && t - F\.acceptedAt <=/, 'an accepted press is proof of a spawn');
  // Live 2026-11-18: waiting for the wedge to leave the window cost slow dials almost a full
  // rotation, so 61% of non-final slow dials got one press. A proven triangle is enough.
  assert.match(LOOP_SRC, /rearmReady\(spawnProven, F\.pressesThisDial, F\.opts\.maxPressPerDial \|\| 12\)/);
  assert.doesNotMatch(LOOP_SRC, /Math\.abs\(plan\.delta\) > plan\.win \+ 12/,
    'the new triangle is pressed even when the pin is already inside its window');
  assert.match(LOOP_SRC, /locksDisarmed = \(F\.stats\.locksDisarmed \|\| 0\) \+ 1/, 'a dial that dies unpressed must be countable');
  assert.match(LOOP_SRC, /!F\.geo\._armed0 && presses === 0/, 'and only that case: arriving shut is normal now');
  assert.match(LOOP_SRC, /F\.attempt\.dialLog\.push/, 'a dial that passed untouched must be visible per attempt');
});

test('a prompt is tapped once and Space is not also sent at the new dial', () => {
  // Live 2026-12-09: the tap-only prompt path sustained the 7-catch run. A prompt must not also
  // send Space, because that blind-presses the dial the tap just opened.
  assert.match(SRC, /via: 'anywhere'/);
  assert.match(SRC, /via: 'box'/);
  assert.match(SRC, /spaceTarget: \['window', 'document'\]/);
  assert.match(LOOP_SRC, /var confirmed = bubbleConfirmed\(b, t\);/);
  assert.match(LOOP_SRC, /var tapOk = !!\(confirmed && b\.glyph !== false\);/);
  assert.match(LOOP_SRC, /if \(tapOk\) \{ tap\(b\.cx, b\.cy\); noteBubbleTap\(t\); \}/);
  assert.doesNotMatch(LOOP_SRC, /fireSpace\(\)/, 'a prompt must not also send Space');
  // Boxed prompts steer the hint; an `anywhere` name tag must not drag the dial search.
  assert.match(LOOP_SRC, /var isBox = b\.via !== 'anywhere';/);
  assert.match(LOOP_SRC, /if \(isBox\) \{[\s\S]*?F\.hint = \{ x: b\.cx, y: b\.cy \+ 53 \};/);
  // A name tag is one size smaller than the prompt: the box scan refuses anything under 28 px tall
  // and anything that is not mostly solid white.
  assert.match(SRC, /bh >= 28 && bh < 95/);
  assert.match(SRC, /fill >= 0\.45/);
});

test('the recovery pass reuses the shared grab and the same validation', () => {
  const fn = SRC.slice(SRC.indexOf('const GREEN_LOOSE'), SRC.indexOf('F.sample = function'));
  assert.match(fn, /function greenBlobs\(\)/);
  assert.match(fn, /snapshot\(\)/);
  assert.match(fn, /finishLock\(r, mask, fine\)/, 'the recovery must prove its circle with the same validator');
  assert.ok(fn.indexOf('downscale()') < 0, 'no second copy of the layer');
  assert.match(fn, /dialFallbackWait\(F\.dialAnyFail, F\.opts\)/, 'the recovery is throttled and backs off');
  assert.match(fn, /F\.dialAnyFail = \(F\.dialAnyFail \|\| 0\) \+ 1/, 'a fruitless pass must raise the wait');
});

test('a lock is written back only when the widget actually moved', () => {
  assert.match(LOOP_SRC, /if \(!sameDial\(F\.lastGeo, g\)\) saveDialMemory\(g\);/);
});

// The first recovery shipped with a guessed size window that capped a wedge's height at 90 px.
// The real wedge is a ~165-degree sector, so its bbox is ~1.8R tall (~215 px at the largest dial)
// and the cap rejected the very thing it was looking for. These are the dimensions a live probe
// measured, not invented ones.
test('the whole-surface wedge finder accepts the real sector and rejects specks and washes', () => {
  const at = SRC.indexOf('function wedgeBoxOk');
  assert.ok(at > 0, 'wedgeBoxOk is missing');
  const ok = new Function(SRC.slice(at, SRC.indexOf('\n  }', at) + 4) + '\nreturn wedgeBoxOk;')();
  assert.equal(ok(216, 216), true, 'a 165-degree sector at R=120 must pass');
  assert.equal(ok(60, 108), true, 'the tall bbox the live probe measured must pass');
  assert.equal(ok(115, 60), true, 'a small window painting a real arc must pass');
  assert.equal(ok(30, 30), true, 'the smallest plausible wedge must pass');
  assert.equal(ok(12, 12), false, 'antialiasing speckle is not a wedge');
  assert.equal(ok(1000, 800), false, 'a green wash over the layer is not a wedge');
  assert.equal(ok(60, 4), false, 'a thin horizontal streak is not a wedge');
  assert.equal(ok(360, 360, 575), true, 'a 3x wedge passes the 1285x822 limit');
  assert.equal(ok(1000, 800, 575), false, 'the larger cap still rejects a green wash');
});

test('the whole-surface recovery finds a synthetic R=200 dial at 3x', () => {
  const at = SRC.indexOf('function dialAnywhere(force)');
  const end = SRC.indexOf('/** Current recovery evidence', at);
  assert.ok(at > 0 && end > at, 'the recovery block has stable boundaries');
  const source = SRC.slice(at, end);
  const seen = [];
  const reads = [];
  const saved = [];
  const stats = {
    attempts: 1, hits: 0, memoHits: 0, samples: 0, invalid: 0,
    lastInvalid: 'no-pin', anywhereTries: 0, anywhereFails: 2, lastR: null, lastAt: null,
    lastFailAt: 900,
  };
  const F = { opts: {}, dialAnyAt: 1000, dialAnyFail: 2, ghostGeo: null };
  const api = new Function(
    'now', 'F', 'dialFallbackWait', 'greenBlobs', 'detectorStats', 'SDOWN', 'readUI',
    'rimMask', 'rimHits', 'ANNULUS', 'RIM_C20', 'RIM_S20', 'finishLock', 'ghostBlocked',
    'L', 'noteDialHit', 'saveDialMemory',
    source + '\nreturn dialAnywhere;'
  )(
    () => 1001,
    F,
    () => 900,
    () => [{ x0: 0, y0: 0, x1: 359, y1: 359 }],
    { dial: stats },
    1,
    (x, y, w, h) => { reads.push({ x, y, w, h }); return { w, h, x: 0, y: 0, d: new Uint8Array(0) }; },
    () => ({}),
    (mask, r, cx, cy, R) => { seen.push(R); return Math.abs(R - 200) <= 4 ? 20 : 1; },
    [{ dx: 0, dy: 0 }],
    [], [],
    (r, mask, best) => ({ cx: best.cx, cy: best.cy, R: 200, width: 55 }),
    () => false,
    () => {},
    (geo, t) => {
      stats.hits++;
      stats.anywhereTries = 0;
      stats.anywhereFails = 0;
      stats.lastInvalid = null;
      stats.lastFailAt = null;
      stats.lastR = geo.R;
      stats.lastAt = t;
    },
    (geo) => saved.push(geo.R)
  );
  const geo = api(true);
  assert.equal(geo.R, 200, 'the forced recovery locks the large dial');
  assert.equal(reads[0].w, 720, 'the read covers the dial and the annulus offset');
  assert.ok(seen.some((R) => R > 116), 'the search scans above the old 80-116 px band');
  assert.ok(seen.some((R) => R >= 80 && R <= 116), 'the old band remains as a fallback');
  assert.deepEqual(F.lastGeo, { cx: 180, cy: 180, R: 200 }, 'the lock becomes the next hint');
  assert.deepEqual(F.hint, { x: 180, y: 180 });
  assert.deepEqual(saved, [200], 'the large dial is remembered across a reload');
  assert.equal(stats.anywhereTries, 0, 'a hit is not a recovery failure');
  assert.equal(stats.anywhereFails, 0, 'the current failure counters reset on a lock');
  assert.equal(stats.lastInvalid, null, 'the old invalid reason is history');
  assert.equal(stats.lastR, 200);
  assert.equal(stats.lastAt, 1001);
  assert.equal(stats.lastFailAt, null, 'a hit clears the last real recovery failure');
});

test('a recovery with no green dial is a bite wait, not a view-size failure', () => {
  const source = SRC.slice(SRC.indexOf('function dialAnywhere(force)'), SRC.indexOf('/** Current recovery evidence'));
  const stats = {
    attempts: 1, hits: 0, memoHits: 0, samples: 0, invalid: 0,
    lastInvalid: null, anywhereTries: 0, anywhereFails: 0, lastR: null, lastAt: null, lastFailAt: null,
  };
  const F = { opts: {}, dialAnyAt: 0, dialAnyFail: 0, ghostGeo: null };
  const api = new Function(
    'now', 'F', 'dialFallbackWait', 'greenBlobs', 'detectorStats', 'SDOWN', 'readUI',
    'rimMask', 'rimHits', 'ANNULUS', 'RIM_C20', 'RIM_S20', 'finishLock', 'ghostBlocked',
    'L', 'noteDialHit', 'saveDialMemory',
    source + '\nreturn dialAnywhere;'
  )(
    () => 1001,
    F,
    () => 900,
    () => [],
    { dial: stats },
    1,
    () => { throw new Error('a no-dial wait must not read the canvas'); },
    () => ({}),
    () => 0,
    [], [], [],
    () => null,
    () => false,
    () => {},
    () => {},
    () => {}
  );
  assert.equal(api(true), null, 'there is no dial to lock');
  assert.equal(stats.anywhereTries, 1, 'the attempt is still counted');
  assert.equal(stats.anywhereFails, 0, 'a missing dial is not a recovery failure');
  assert.equal(stats.lastFailAt, null, 'no failure timestamp is written');
  assert.equal(F.dialAnyNoTarget, true, 'the panel can see that no dial was present');
  assert.equal(F.dialAnyFail, 1, 'the retry backoff still advances');
});

test('a green dial that cannot lock records a current failure', () => {
  const source = SRC.slice(SRC.indexOf('function dialAnywhere(force)'), SRC.indexOf('/** Current recovery evidence'));
  const stats = {
    attempts: 1, hits: 0, memoHits: 0, samples: 0, invalid: 0,
    lastInvalid: null, anywhereTries: 0, anywhereFails: 0, lastR: null, lastAt: null, lastFailAt: null,
  };
  const F = { opts: {}, dialAnyAt: 0, dialAnyFail: 0, ghostGeo: null };
  const api = new Function(
    'now', 'F', 'dialFallbackWait', 'greenBlobs', 'detectorStats', 'SDOWN', 'readUI',
    'rimMask', 'rimHits', 'ANNULUS', 'RIM_C20', 'RIM_S20', 'finishLock', 'ghostBlocked',
    'L', 'noteDialHit', 'saveDialMemory',
    source + '\nreturn dialAnywhere;'
  )(
    () => 1001,
    F,
    () => 900,
    () => [{ x0: 0, y0: 0, x1: 359, y1: 359 }],
    { dial: stats },
    1,
    (x, y, w, h) => ({ w, h, x: 0, y: 0, d: new Uint8Array(0) }),
    () => ({}),
    () => 1,
    [{ dx: 0, dy: 0 }], [], [],
    () => null,
    () => false,
    () => {},
    () => {},
    () => {}
  );
  assert.equal(api(true), null, 'the green wedge did not produce a lock');
  assert.equal(stats.anywhereFails, 1, 'a dial that is on screen but unfindable is a failure');
  assert.equal(stats.lastFailAt, 1001, 'the failure is stamped for the current health finding');
  assert.equal(F.dialAnyNoTarget, false, 'this is not a no-dial wait');
});

test('off-center seats anchor a prompt box from the locked dial and update F.hint', () => {
  const Vision = require('../src/vision.js');
  const seatBox = Vision.seatPromptBox({ cx: 610, cy: 633, R: 90 }, 1620, 1031);
  assert.ok(seatBox, 'seatPromptBox must return a box for an off-center dial');
  assert.ok(seatBox.x <= 610 && 610 <= seatBox.x + seatBox.w, 'seat box covers x=610');
  assert.ok(seatBox.y <= 580 && 580 <= seatBox.y + seatBox.h, 'seat box covers prompt y=580');

  const lockAt = LOOP_SRC.indexOf('if (!sameDial(F.lastGeo, g)) saveDialMemory(g);');
  assert.ok(lockAt > 0);
  const lockTail = LOOP_SRC.slice(lockAt - 300, lockAt + 250);
  assert.match(lockTail, /F\.hint = \{ x: g\.cx, y: g\.cy \}/, 'dial lock must update F.hint for off-center seats');

  const bandAt = SRC.indexOf('function scanBand(');
  const bandFn = SRC.slice(bandAt, SRC.indexOf('\n  }', bandAt) + 4);
  assert.match(bandFn, /glyphMetrics\(/, 'the band scan must verify prompt glyphs');
});
