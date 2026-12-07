'use strict';
/**
 * Detector geometry is CSS pixels with dpr-1 semantics; capture rectangles stay in backing-store
 * pixels, and elementFromPoint, PointerEvent and the panel's exclusion rect are CSS. The boundary
 * converts only the device-space capture, never the already-CSS detector rects.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const SRC = readFileSync(join(__dirname, '..', 'autofish.js'), 'utf8');
const T = require('../src/vision.js');

test('cssPoint is the identity when the canvas matches its CSS box', () => {
  assert.deepEqual(
    T.cssPoint(840, 411, { left: 0, top: 0, w: 1680, h: 1031, cw: 1680, ch: 1031 }),
    { x: 840, y: 411 }
  );
});

test('cssPoint maps a scaled backing store back into the CSS box', () => {
  assert.deepEqual(
    T.cssPoint(840, 411, { left: 0, top: 0, w: 840, h: 515.5, cw: 1680, ch: 1031 }),
    { x: 420, y: 205.5 }
  );
});

test('cssPoint adds the canvas offset, and a missing frame changes nothing', () => {
  assert.deepEqual(
    T.cssPoint(10, 20, { left: 7, top: 11, w: 100, h: 200, cw: 200, ch: 400 }),
    { x: 12, y: 21 }
  );
  assert.deepEqual(T.cssPoint(840, 411, null), { x: 840, y: 411 });
  assert.deepEqual(T.cssPoint(840, 411, { left: 0, top: 0, w: 0, h: 0, cw: 0, ch: 0 }), { x: 840, y: 411 });
});

test('the DOM boundaries both convert: the press point and the exclusion rects', () => {
  assert.match(SRC, /function uiFrame\(\)/);
  assert.match(SRC, /const p = cssPoint\(x \* sx, y \* sy, uiFrame\(\)\);/);
  const zones = SRC.slice(SRC.indexOf('F.zones = function'), SRC.indexOf('F.zones = function') + 1800);
  assert.match(zones, /cssBox\(/, 'bubble, dial and hint zones are already CSS rects');
  assert.match(zones, /deviceBox\(F\.lastCardRect/, 'only the capture rectangle converts from device space');
  assert.match(SRC, /pxScale:/, 'status must expose the ratio it used');
});

test('zones at dpr 2 keep CSS detector rects and convert only the card capture', () => {
  const vm = require('node:vm');
  const start = SRC.indexOf('F.zones = function');
  const end = SRC.indexOf('\n  };', start) + 5;
  const sandbox = {
    F: {
      lastBubble: { cx: 420, cy: 180, w: 108, h: 50 },
      geo: null,
      hint: { x: 100, y: 250 },
      lastCardRect: { x: 336, y: 206, w: 200, h: 400 },
    },
    uiFrame: () => ({ left: 0, top: 0, w: 840, h: 515.5, cw: 1680, ch: 1031 }),
    cssPoint: T.cssPoint,
  };
  vm.runInNewContext(SRC.slice(start, end) + '\nthis.zones = F.zones;', sandbox);
  const z = sandbox.zones();
  assert.deepEqual({ ...z.bubble }, { x: 366, y: 155, w: 108, h: 50 }, 'the CSS bubble is not scaled twice');
  assert.deepEqual({ ...z.card }, { x: 168, y: 103, w: 100, h: 200 }, 'the device capture maps once into CSS');

  const bubble = sandbox.F.lastBubble;
  sandbox.F.lastBubble = null;
  assert.deepEqual({ ...sandbox.zones().hintZone }, { x: 10, y: 160, w: 180, h: 180 }, 'the CSS hint is not scaled twice');
  sandbox.F.lastBubble = bubble;

  sandbox.F.geo = { cx: 500, cy: 300, R: 40 };
  const dial = sandbox.zones().dial;
  assert.deepEqual({ ...dial }, { x: 460, y: 260, w: 80, h: 80 }, 'the CSS dial is not scaled twice');
});
