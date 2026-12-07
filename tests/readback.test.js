'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../src/vision.js');

// The cooldown policy is pure data plus a clock: these tests pin the contract that a transient
// WebGL failure must not permanently downgrade readback to getImageData, while a pixel mismatch
// or an initially unavailable context stays permanent.

test('a fresh readback state starts on the GPU path with no history', () => {
  const s = V.createReadbackState();
  assert.deepEqual(s, { failures: 0, off: false, permanent: false, reason: null, retryAt: 0, probing: false, recoveries: 0, ever: false });
  assert.equal(V.readbackBegin(s, 0), true);
  assert.deepEqual(V.readbackStatus(s, 0, 'gl'), { path: 'gl', reason: null, retryInMs: null, fails: 0, recoveries: 0, permanent: false });
  V.readbackOk(s);
  assert.equal(s.ever, true);
  assert.equal(s.recoveries, 0, "an ordinary success is not a recovery");
  assert.deepEqual(V.readbackStatus(s, 0, ''), { path: 'none', reason: null, retryInMs: null, fails: 0, recoveries: 0, permanent: false });
});

test('three transient failures cool the GPU path down for 2s instead of disabling it', () => {
  const s = V.createReadbackState();
  V.readbackFail(s, 1000, 'context-lost');
  assert.equal(s.off, false, 'one failure still retries immediately');
  assert.equal(s.failures, 1);
  V.readbackFail(s, 1100, 'context-lost');
  assert.equal(s.off, false);
  assert.equal(s.failures, 2);
  V.readbackFail(s, 1200, 'context-lost');
  assert.equal(s.off, true);
  assert.equal(s.permanent, false);
  assert.equal(s.retryAt, 3200);
  assert.deepEqual(V.readbackStatus(s, 1200, 'gl'), { path: 'canvas2d', reason: 'context-lost', retryInMs: 2000, fails: 3, recoveries: 0, permanent: false });
  assert.equal(V.readbackBegin(s, 3199), false, "no probe before the cooldown expires");
  assert.equal(V.readbackStatus(s, 3199, 'gl').retryInMs, 1);
});

test('a cooldown probe gets exactly one chance and re-arms on failure', () => {
  const s = V.createReadbackState();
  V.readbackFail(s, 0, 'fbo');
  V.readbackFail(s, 10, 'fbo');
  V.readbackFail(s, 20, 'fbo');
  assert.equal(s.retryAt, 2020);
  assert.equal(V.readbackBegin(s, 2020), true);
  assert.equal(s.probing, true);
  assert.equal(s.off, false, "the probe is allowed to try the GPU path again");
  V.readbackFail(s, 2021, 'fbo');
  assert.equal(s.off, true, "a failed probe goes straight back to cooldown");
  assert.equal(s.retryAt, 4021);
  assert.equal(s.probing, false);
});

test('a successful probe is counted once as a recovery', () => {
  const s = V.createReadbackState();
  V.readbackFail(s, 0, 'gl-error');
  V.readbackFail(s, 5, 'gl-error');
  V.readbackFail(s, 10, 'gl-error');
  assert.equal(V.readbackBegin(s, 2010), true);
  V.readbackOk(s);
  assert.equal(s.failures, 0);
  assert.equal(s.recoveries, 1);
  assert.equal(s.off, false);
  assert.equal(s.probing, false);
  assert.deepEqual(V.readbackStatus(s, 2010, 'gl'), { path: 'gl', reason: null, retryInMs: null, fails: 0, recoveries: 1, permanent: false });
  V.readbackOk(s);
  assert.equal(s.recoveries, 1, "ordinary successes do not inflate the recovery count");
});

test('a permanent failure never retries and reports no cooldown', () => {
  const s = V.createReadbackState();
  V.readbackFail(s, 500, 'pixel-mismatch', { permanent: true });
  assert.equal(s.off, true);
  assert.equal(s.permanent, true);
  assert.equal(V.readbackBegin(s, 999999), false);
  assert.deepEqual(V.readbackStatus(s, 500, 'gl'), { path: 'canvas2d', reason: 'pixel-mismatch', retryInMs: null, fails: 0, recoveries: 0, permanent: true });
});

test('detectorRead sizes a CSS box and clamps the dpr scale', () => {
  assert.deepEqual(V.detectorRead(360, 210, 2), { w: 360, h: 210, scale: 0.5 });
  assert.deepEqual(V.detectorRead(360, 210, 1), { w: 360, h: 210, scale: 1 });
  assert.deepEqual(V.detectorRead(360, 210, 8), { w: 360, h: 210, scale: 0.25 }, 'dpr clamps at 4');
  assert.deepEqual(V.detectorRead(360, 210, 0.25), { w: 360, h: 210, scale: 2 }, 'dpr clamps at 0.5');
  assert.equal(V.readScaleFor(0), 1, 'a missing ratio is the dpr-1 path');
  assert.equal(V.readScaleFor(2), 0.5);
});
