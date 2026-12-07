'use strict';
// A4 replay tests: frozen live frames -> the real detector entry points, candidate and 3.9.93.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const h = require('./a4-harness');
const png = require('./fixtures/a4/png.js');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/a4/manifest.json'), 'utf8'));

// A clone without the pinned tags cannot replay anything; that is a checkout problem, not a detector
// regression, so it is reported as one skipped test carrying the reason (and how to fix it) instead
// of a module-load stack trace. CI sets A4_REQUIRE_TAGS=1, where the same condition fails loudly.
if (h.SKIP_REASON) {
  test('A4 replay needs the ' + h.CANDIDATE_TAG + ' and ' + h.CONTROL_TAG + ' builds', { skip: h.SKIP_REASON }, () => {});
} else {

function plain(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function selected(result, keys) {
  const out = {};
  for (const key of keys) if (result && Object.prototype.hasOwnProperty.call(result, key)) out[key] = result[key];
  return out;
}

test('candidate and control are the exact signed-off bytes', () => {
  const candidate = Buffer.from(h.CANDIDATE_SRC, 'utf8');
  const control = Buffer.from(h.CONTROL_SRC, 'utf8');
  assert.equal(candidate.length, 952755);
  assert.equal(crypto.createHash('sha256').update(candidate).digest('hex'), '9410483137581ce4797f6834b28ba18c5b693cbe6b456fa4625829849317af05');
  assert.equal(control.length, 796042);
  assert.equal(crypto.createHash('sha256').update(control).digest('hex'), '3491325e6154adecd28d6515fa1032c75fee110294cfe38db06cf24cda1bb8d3');
  assert.equal(manifest.candidate.sha256, crypto.createHash('sha256').update(candidate).digest('hex'));
  assert.equal(manifest.control.sha256, crypto.createHash('sha256').update(control).digest('hex'));
});

test('manifest frames resolve frames to the stated dimensions and hashes', () => {
  for (const [name, meta] of Object.entries(manifest.frames)) {
    const buf = fs.readFileSync(path.join(__dirname, 'fixtures/a4', meta.file));
    const image = png.decode(buf);
    assert.equal(buf.length, meta.bytes, name + ' byte count');
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), meta.sha256, name + ' sha256');
    assert.equal(image.w, meta.w, name + ' width');
    assert.equal(image.h, meta.h, name + ' height');
  }
});

test('prompt pre/post: the live crop is null before and a glyph bubble after, matching the control', () => {
  const pre = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['prompt-pre'].file));
  const post = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['prompt-post'].file));
  assert.equal(h.runBubble(h.CANDIDATE, pre, null), null);
  assert.equal(h.runBubble(h.CONTROL, pre, null), null);
  const candidate = h.runBubble(h.CANDIDATE, post, null);
  const control = h.runBubble(h.CONTROL, post, null);
  assert.ok(candidate, 'prompt was detected');
  assert.ok(candidate.glyph, 'prompt glyph was seen');
  assert.equal(candidate.w, 111);
  assert.deepEqual(plain(candidate), plain(control));
  assert.deepEqual(selected(candidate, ['w', 'h', 'glyph', 'via']), { w: 111, h: 50, glyph: true, via: 'box' });
});

test('card pre/post: no card before, the same box and capture rect after, byte-identical crop', () => {
  const pre = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['card-pre'].file));
  const post = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['card-post'].file));
  assert.equal(h.runCard(h.CANDIDATE, pre).result, null);
  assert.equal(h.runCard(h.CONTROL, pre).result, null);
  const candidate = h.runCard(h.CANDIDATE, post).result;
  const control = h.runCard(h.CONTROL, post).result;
  assert.ok(candidate, 'card was detected');
  assert.ok(control, 'control card was detected');
  assert.deepEqual(selected(candidate, ['x', 'y', 'w', 'h', 'cx', 'cy', 'frac', 'via']),
    selected(control, ['x', 'y', 'w', 'h', 'cx', 'cy', 'frac', 'via']));
  assert.deepEqual(selected(candidate, ['x', 'y', 'w', 'h', 'cx', 'cy']), { x: 381, y: 193, w: 348, h: 421, cx: 555, cy: 404 });
  assert.deepEqual(candidate.capture, { x: 381, y: 193, w: 348, h: 421 });
  const a = png.encode(candidate.capture.w, candidate.capture.h,
    h.crop(post, candidate.capture.x, candidate.capture.y, candidate.capture.w, candidate.capture.h).d);
  const b = png.encode(control.w, control.h, h.crop(post, control.x, control.y, control.w, control.h).d);
  assert.equal(crypto.createHash('sha256').update(a).digest('hex'), crypto.createHash('sha256').update(b).digest('hex'));
});

test('findBubble entry point: frozen prompt pre/post through the real dispatcher', () => {
  const pre = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['prompt-pre'].file));
  const post = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['prompt-post'].file));
  assert.equal(h.runFindBubble(h.CANDIDATE, pre).result, null);
  assert.equal(h.runFindBubble(h.CONTROL, pre).result, null);
  const candidate = h.runFindBubble(h.CANDIDATE, post);
  const control = h.runFindBubble(h.CONTROL, post);
  assert.ok(candidate.result, 'findBubble found the frozen prompt');
  assert.ok(control.result, 'control findBubble found the frozen prompt');
  assert.deepEqual(plain(candidate.result), plain(control.result));
  assert.deepEqual(selected(candidate.result, ['w', 'h', 'glyph', 'via']), { w: 111, h: 50, glyph: true, via: 'box' });
  assert.equal(candidate.perf.bubbleFinds, 1);
  assert.equal(candidate.perf.bubbleSnapCalls, 1);
});

test('dial parity on the live dial-post frame: same ring result from candidate and control', () => {
  const frame = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['dial-post'].file));
  const geo = manifest.frames['dial-post'].geo;
  const candidate = h.runDial(h.CANDIDATE, frame, geo);
  const control = h.runDial(h.CONTROL, frame, geo);
  assert.deepEqual(plain(candidate), plain(control));
  assert.ok(candidate.ring >= 0.75, 'outer rim was visible at the recorded geometry');
  // This frozen 3.9.94 frame predates the current palette; the wedge does not validate.
  assert.equal(candidate.valid, false);
  assert.equal(candidate.greenN, 0);
});

test('dial entry point accepts a palette-derived positive fixture from both builds', () => {
  const frame = h.loadFrame(path.join(__dirname, 'fixtures/a4', manifest.frames['dial-synthetic'].file));
  const geo = manifest.frames['dial-synthetic'].geo;
  const candidate = h.runDial(h.CANDIDATE, frame, geo);
  const control = h.runDial(h.CONTROL, frame, geo);
  assert.deepEqual(plain(candidate), plain(control));
  assert.equal(candidate.valid, true);
  assert.equal(candidate.ring, 1);
  assert.ok(candidate.width > 0);
});

}
