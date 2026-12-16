'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const healthApi = require('../src/detector-health.js');

const health = healthApi.health;
const paletteReport = healthApi.paletteReport;

/** @param {any} [over] */
function facts(over) {
  return Object.assign({
    at: 1000,
    runAgeMs: 60000,
    phase: 'running',
    pauseReason: null,
    paused: false,
    running: true,
    visible: true,
    stalled: false,
    hidden: false,
    needsSeat: false,
    giftOpen: false,
    giftBlocked: false,
    typing: false,
    profileOpen: false,
    traveling: false,
    resultMissing: false,
    sincePromptMs: 3000,
    sinceDialMs: 4000,
    prompt: { hits: 2, confirmed: 2, refused: 0, glyphRefused: 0, tagBlocked: 0, lastPath: 'box' },
    dial: { attempts: 2, hits: 1, memoHits: 0, samples: 2, invalid: 0, lastInvalid: null, anywhereTries: 0, anywhereFails: 0 },
    card: { pending: false, gateHits: 0, boxHits: 0, shapeHits: 0, parseFails: 0, lastParseWhy: null },
    readback: {
      ui: { path: 'gl', fails: 0, permanent: false, reason: null },
      snapshot: { path: 'gl', fails: 0, permanent: false, reason: null },
    },
    doctor: { verdict: 'fishing', severity: 'none' },
  }, over || {});
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.keys(value).forEach(function (k) { deepFreeze(value[k]); });
  return value;
}

test('health: a current prompt and dial are healthy', function () {
  const out = health(facts());
  assert.equal(out.state, 'healthy');
  assert.equal(out.severity, 'ok');
  assert.equal(out.channels.prompt.state, 'ok');
  assert.equal(out.channels.dial.state, 'ok');
  assert.equal(out.channels.readback.state, 'ok');
  assert.equal(out.findings.length, 0);
});

test('health: a deliberate hold suppresses prompt/dial/card findings', function () {
  const out = health(facts({
    paused: true,
    phase: 'paused',
    pauseReason: 'user',
    prompt: { hits: 5, glyphRefused: 8, tagBlocked: 8, lastPath: 'box' },
    dial: { attempts: 9, hits: 0, samples: 9, invalid: 9, anywhereFails: 4 },
    card: { parseFails: 5 },
    doctor: { verdict: 'paused', severity: 'none' },
  }));
  assert.equal(out.state, 'held');
  assert.equal(out.hold, 'user');
  assert.equal(out.channels.prompt.state, 'held');
  assert.equal(out.channels.dial.state, 'held');
  assert.equal(out.findings.length, 0);
});

test('health: a deliberate hold stays held while preserving result-missing evidence', function () {
  const out = health(facts({
    paused: true,
    phase: 'paused',
    pauseReason: 'user',
    resultMissing: true,
    card: { pending: true, parseFails: 1, lastParseWhy: 'empty' },
  }));
  assert.equal(out.state, 'held');
  assert.equal(out.hold, 'user');
  assert.ok(out.findings.some(function (f) { return f.code === 'result-missing'; }));
  assert.equal(out.channels.card.state, 'degraded', 'the real result evidence remains visible');
});

test('health: a deliberate hold stays held with a permanent readback finding', function () {
  const out = health(facts({
    paused: true,
    phase: 'paused',
    pauseReason: 'user',
    readback: {
      ui: { path: 'none', fails: 0, permanent: true, reason: 'no-webgl' },
      snapshot: { path: 'none', fails: 0, permanent: true, reason: 'no-webgl' },
    },
  }));
  assert.equal(out.state, 'held');
  assert.equal(out.hold, 'user');
  assert.ok(out.findings.some(function (f) { return f.code === 'readback-permanent'; }));
  assert.equal(out.channels.readback.state, 'permanent');
});

test('health: permanent readback without a hold is degraded', function () {
  const out = health(facts({
    readback: {
      ui: { path: 'none', fails: 0, permanent: true, reason: 'no-webgl' },
      snapshot: { path: 'none', fails: 0, permanent: true, reason: 'no-webgl' },
    },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'readback-permanent');
  assert.equal(out.channels.readback.state, 'permanent');
  assert.ok(out.findings.some(function (f) { return f.code === 'readback-permanent'; }));
});

test('health: a historical card hit is not a current ok', function () {
  const out = health(facts({
    card: { pending: false, gateHits: 4, boxHits: 2, shapeHits: 1, parseFails: 0, parseFailStreak: 0, lastParseWhy: null },
  }));
  assert.equal(out.state, 'healthy');
  assert.equal(out.channels.card.state, 'unknown');
  assert.equal(out.channels.card.gateHits, 4);
});

test('health: the paused phase wins over a lagging core flag', function () {
  const out = health(facts({
    paused: false,
    phase: 'paused',
    pauseReason: 'user',
  }));
  assert.equal(out.state, 'held');
  assert.equal(out.hold, 'user');
  assert.equal(out.channels.prompt.state, 'held');
});

test('health: a fresh run with no detector signal is warming', function () {
  const out = health(facts({
    runAgeMs: 20000,
    sincePromptMs: null,
    sinceDialMs: null,
    prompt: { hits: 0 },
    dial: { attempts: 0, hits: 0, samples: 0, invalid: 0 },
    doctor: { verdict: 'warming', severity: 'none' },
  }));
  assert.equal(out.state, 'warming');
  assert.equal(out.reason, 'warming');
  assert.equal(out.findings.length, 0);
});

test('health: a prompt-only failure names prompt, not blindness', function () {
  const out = health(facts({
    prompt: { hits: 0, confirmed: 0, refused: 0, glyphRefused: 4, tagBlocked: 0, lastPath: null },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'prompt-glyph-refused');
  assert.equal(out.channels.prompt.state, 'degraded');
  assert.equal(out.channels.dial.state, 'ok');
  assert.equal(out.findings[0].code, 'prompt-glyph-refused');
});

test('health: a dial-only failure names dial, not the whole detector', function () {
  const out = health(facts({
    dial: { attempts: 4, hits: 0, memoHits: 0, samples: 10, invalid: 8, lastInvalid: 'jump', anywhereTries: 0, anywhereFails: 0 },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'dial-invalid');
  assert.equal(out.channels.dial.state, 'degraded');
  assert.equal(out.channels.prompt.state, 'ok');
  assert.equal(out.findings[0].evidence.lastReason, 'jump');
});

test('health: an old dial-recovery failure expires instead of stopping a bite wait', function () {
  const stale = health(facts({
    at: 200000,
    dial: { attempts: 20, hits: 0, memoHits: 0, samples: 20, invalid: 0, lastInvalid: null,
      anywhereTries: 4, anywhereFails: 4, lastR: 200, lastAt: 900, lastFailAt: 100000 },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(stale.findings.some(function (f) { return f.code === 'dial-recovery-failed'; }), false,
    'a failure older than 30 s is history, not a current view-size problem');
  assert.equal(stale.state, 'healthy');
  const recent = health(facts({
    at: 200000,
    dial: { attempts: 20, hits: 0, memoHits: 0, samples: 20, invalid: 0, lastInvalid: null,
      anywhereTries: 4, anywhereFails: 4, lastR: 200, lastAt: 900, lastFailAt: 195000 },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.ok(recent.findings.some(function (f) { return f.code === 'dial-recovery-failed'; }),
    'a failure inside 30 s is still current');
});

test('health: a dial-recovery failure carries fixed radius, view scale and actionable copy', function () {
  const out = health(facts({
    at: 200000,
    viewScale: 3,
    dial: { attempts: 20, hits: 0, memoHits: 0, samples: 20, invalid: 0, lastInvalid: null,
      anywhereTries: 4, anywhereFails: 4, lastR: 200, lastAt: 900, lastFailAt: 195000 },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'dial-recovery-failed');
  assert.equal(out.viewScale, 3, 'the view scale rides the report');
  assert.equal(out.channels.dial.lastR, 200, 'the last good radius is fixed evidence');
  assert.equal(out.channels.dial.lastAt, 900);
  const finding = out.findings.find(function (f) { return f.code === 'dial-recovery-failed'; });
  assert.ok(finding);
  assert.equal(finding.action, 'the dial was not found at this view size; recalibrate or reset the game view');
  assert.equal(finding.evidence.lastR, 200);
  assert.equal(finding.evidence.viewScale, 3);
});

test('health: cumulative recovery counters without a timed failure do not degrade', function () {
  const out = health(facts({
    at: 200000,
    dial: { attempts: 30, hits: 2, memoHits: 0, samples: 30, invalid: 0, lastInvalid: null,
      anywhereTries: 10, anywhereFails: 10, lastR: 200, lastAt: 195000 },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(out.findings.some(function (f) { return f.code === 'dial-recovery-failed'; }), false,
    'counts alone are history; a finding needs a timed, current failure');
  assert.equal(out.state, 'healthy');
});

test('health: a failure older than a later dial lock does not degrade', function () {
  const out = health(facts({
    at: 200000,
    dial: { attempts: 30, hits: 1, memoHits: 0, samples: 30, invalid: 0, lastInvalid: null,
      anywhereTries: 6, anywhereFails: 4, lastR: 200, lastAt: 150000, lastFailAt: 100000 },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(out.findings.some(function (f) { return f.code === 'dial-recovery-failed'; }), false,
    'a lock after the failure makes that failure history');
  assert.equal(out.state, 'healthy');
});

test('health: recovered branch failures return to healthy', function () {
  const out = health(facts({
    prompt: { hits: 200, confirmed: 100, refused: 4, glyphRefused: 4, tagBlocked: 4, lastPath: 'box' },
    dial: { attempts: 100, hits: 8, memoHits: 0, samples: 20, invalid: 0, lastInvalid: null, anywhereTries: 100, anywhereFails: 4 },
    card: { pending: false, gateHits: 3, boxHits: 0, shapeHits: 0, parseFails: 5, parseFailStreak: 0, lastParseWhy: 'nowords' },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(out.state, 'healthy');
  assert.equal(out.findings.length, 0);
});

test('health: result-missing is a high card finding', function () {
  const out = health(facts({
    resultMissing: true,
    card: { pending: true, parseFails: 1, lastParseWhy: 'empty' },
    doctor: { verdict: 'paused', severity: 'medium' },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'result-missing');
  assert.equal(out.severity, 'high');
  assert.equal(out.channels.card.state, 'degraded');
  assert.equal(out.channels.card.resultMissing, true);
  assert.ok(out.findings.some(function (f) { return f.code === 'result-missing'; }));
});

test('health: a recovered readback failure is history, not a finding', function () {
  const out = health(facts({
    readback: {
      ui: { path: 'gl', fails: 2, permanent: false, reason: 'transient' },
      snapshot: { path: 'gl', fails: 1, permanent: false, reason: null },
    },
  }));
  assert.equal(out.state, 'healthy');
  assert.equal(out.channels.readback.state, 'ok');
  assert.equal(out.channels.readback.ui.fails, 2);
  assert.equal(out.findings.length, 0);
});

test('health: a held run hides even a calibration drift', function () {
  const out = health(facts({
    paused: true,
    phase: 'paused',
    pauseReason: 'user',
    calibration: { status: 'drift', drift: { wedge: 30 } },
  }));
  assert.equal(out.state, 'held');
  assert.equal(out.held, true);
  assert.equal(out.findings.length, 0);
});

test('health: a missing canvas is unavailable, not healthy', function () {
  const out = health(facts({
    readback: {
      ui: { path: 'none', fails: 0, permanent: false, reason: null },
      snapshot: { path: 'none', fails: 0, permanent: false, reason: null },
    },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'readback-unavailable');
  assert.equal(out.channels.readback.state, 'unavailable');
  assert.equal(out.channels.readback.reason, 'readback-unavailable');
  assert.ok(out.findings.some(function (f) { return f.code === 'readback-unavailable'; }));
});

test('health: a readback fallback is degraded, not blind', function () {
  const out = health(facts({
    readback: {
      ui: { path: 'canvas2d', fails: 0, recoveries: 1, retryInMs: 0, permanent: false, reason: null },
      snapshot: { path: 'gl', fails: 0, recoveries: 2, retryInMs: null, permanent: false, reason: null },
      calls: 5,
      gl: 4,
      canvas2d: 1,
      snapshotGl: 3,
      snapshotCanvas2d: 2,
    },
    sincePromptMs: 60000,
    sinceDialMs: 60000,
    doctor: { verdict: 'detector-blind', severity: 'high' },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'readback-fallback');
  assert.equal(out.channels.readback.state, 'degraded');
  assert.equal(out.channels.readback.calls, 5);
  assert.equal(out.channels.readback.gl, 4);
  assert.equal(out.channels.readback.canvas2d, 1);
  assert.equal(out.channels.readback.fallbacks, 1);
  assert.equal(out.channels.readback.snapshotGl, 3);
  assert.equal(out.channels.readback.snapshotCanvas2d, 2);
  assert.equal(out.channels.readback.snapshotFallbacks, 2);
  assert.equal(out.channels.readback.ui.recoveries, 1);
  assert.equal(out.channels.readback.snapshot.recoveries, 2);
  assert.ok(out.findings.some(function (f) { return f.code === 'readback-fallback'; }));
});

test('health: real silence at the blind boundary stays blind', function () {
  const out = health(facts({
    sincePromptMs: 60000,
    sinceDialMs: 60000,
    prompt: { hits: 0 },
    dial: { attempts: 0, hits: 0, samples: 0, invalid: 0 },
    doctor: { verdict: 'detector-blind', severity: 'high' },
  }));
  assert.equal(out.state, 'blind');
  assert.equal(out.severity, 'high');
  assert.equal(out.findings.length, 0);
  assert.equal(out.channels.prompt.state, 'unknown', 'an old sighting is not a current prompt');
  assert.equal(out.channels.dial.state, 'unknown', 'an old lock is not a current dial');
});

test('health: 45 s with no signal is blind, matching the doctor', function () {
  const out = health(facts({
    runAgeMs: 45000,
    sincePromptMs: null,
    sinceDialMs: null,
    prompt: { hits: 0 },
    dial: { attempts: 0, hits: 0, samples: 0, invalid: 0 },
    doctor: { verdict: 'detector-blind', severity: 'high' },
  }));
  assert.equal(out.state, 'blind');
});

test('health: the exact 45 s age boundary follows the doctor waiting verdict', function () {
  const out = health(facts({
    runAgeMs: 45000,
    sincePromptMs: 45000,
    sinceDialMs: 45000,
    doctor: { verdict: 'waiting-bite', severity: 'ok' },
  }));
  assert.equal(out.state, 'waiting');
  assert.equal(out.channels.prompt.state, 'ok');
  assert.equal(out.channels.dial.state, 'ok');
});

test('health: 45,001 ms with real silence is blind', function () {
  const out = health(facts({
    runAgeMs: 45001,
    sincePromptMs: 45001,
    sinceDialMs: 45001,
    doctor: { verdict: 'detector-blind', severity: 'high' },
  }));
  assert.equal(out.state, 'blind');
  assert.equal(out.channels.prompt.state, 'unknown');
  assert.equal(out.channels.dial.state, 'unknown');
});

test('health: a current card parse streak names the card', function () {
  const out = health(facts({
    card: { pending: false, gateHits: 4, boxHits: 0, shapeHits: 0, parseFails: 5, parseFailStreak: 2, lastParseWhy: 'nowords' },
    doctor: { verdict: 'fishing', severity: 'none' },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'card-parse-failed');
  assert.equal(out.channels.card.state, 'degraded');
});

test('health: the three-minute silence is named differently but stays blind', function () {
  const out = health(facts({
    runAgeMs: 200000,
    sincePromptMs: 190000,
    sinceDialMs: 190000,
    doctor: { verdict: 'detector-blind', severity: 'high' },
  }));
  assert.equal(out.state, 'blind');
  assert.equal(out.reason, 'detector-blind-repair');
});

test('health: a stale doctor cannot make a fresh run blind', function () {
  const out = health(facts({
    runAgeMs: 20000,
    sincePromptMs: null,
    sinceDialMs: null,
    prompt: { hits: 0 },
    dial: { attempts: 0, hits: 0, samples: 0, invalid: 0 },
    doctor: { verdict: 'detector-blind', severity: 'high' },
  }));
  assert.equal(out.state, 'warming');
  assert.equal(out.silenceMs, 20000);
});

test('health: a stale warming doctor cannot hide the 45 s blind boundary', function () {
  const out = health(facts({
    runAgeMs: 45000,
    sincePromptMs: null,
    sinceDialMs: null,
    prompt: { hits: 0 },
    dial: { attempts: 0, hits: 0, samples: 0, invalid: 0 },
    doctor: { verdict: 'warming', severity: 'none' },
  }));
  assert.equal(out.state, 'blind');
  assert.equal(out.reason, 'detector-blind');
});

test('health: a doctor warning outside the blind boundary is degraded', function () {
  const out = health(facts({
    doctor: { verdict: 'snapshot-fallback', severity: 'high', action: 'report the fallback' },
  }));
  assert.equal(out.state, 'degraded');
  assert.equal(out.reason, 'snapshot-fallback');
  assert.equal(out.severity, 'medium');
});

test('health: calibration drift is miscalibrated', function () {
  const out = health(facts({
    calibration: { status: 'drift', drift: { wedge: 30, base: 2 } },
  }));
  assert.equal(out.state, 'miscalibrated');
  assert.equal(out.reason, 'calibration-drift');
  assert.equal(out.severity, 'medium');
});

test('health: malformed input is safe and does not mutate its facts', function () {
  assert.doesNotThrow(function () { health(null); });
  assert.doesNotThrow(function () { health({ prompt: null, dial: null, card: null, readback: null }); });
  const input = deepFreeze(facts());
  const before = JSON.stringify(input);
  const out = health(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(out.state, 'healthy');
  assert.notEqual(out, input);
});

test('paletteReport: a known palette is ok and records a baseline', function () {
  /** @type {any[]} */
  const samples = [];
  for (let i = 0; i < 20; i++) samples.push({ rgb: [142, 138, 111], a: 255 });
  for (let i = 0; i < 20; i++) samples.push({ rgb: [182, 188, 132], a: 255 });
  for (let i = 0; i < 20; i++) samples.push({ rgb: [205, 205, 205], a: 255 });
  for (let i = 0; i < 3; i++) samples.push({ rgb: [229, 118, 83], a: 255 });
  const out = paletteReport(samples);
  assert.equal(out.status, 'ok');
  assert.equal(out.baseline, true);
  assert.equal(out.samples, 63);
  assert.equal(out.palette.base.n, 20);
  assert.equal(out.palette.wedge.n, 20);
  assert.equal(out.palette.rim.n, 20);
  assert.equal(out.palette.pin.n, 3);
});

test('paletteReport: a shifted wedge drifts from the baseline', function () {
  /** @type {any[]} */
  const first = [];
  for (let i = 0; i < 20; i++) first.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) first.push({ rgb: [182, 188, 132] });
  for (let i = 0; i < 20; i++) first.push({ rgb: [205, 205, 205] });
  for (let i = 0; i < 3; i++) first.push({ rgb: [229, 118, 83] });
  const baseline = paletteReport(first);
  assert.equal(baseline.status, 'ok');

  /** @type {any[]} */
  const second = [];
  for (let i = 0; i < 20; i++) second.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) second.push({ rgb: [198, 205, 148] });
  for (let i = 0; i < 20; i++) second.push({ rgb: [205, 205, 205] });
  for (let i = 0; i < 3; i++) second.push({ rgb: [229, 118, 83] });
  const out = paletteReport(second, baseline);
  assert.equal(out.status, 'drift');
  assert.ok(out.drift.wedge > 24);
  assert.equal(out.baseline, false);
});

test('paletteReport: a shifted rim drifts too', function () {
  /** @type {any[]} */
  const first = [];
  for (let i = 0; i < 20; i++) first.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) first.push({ rgb: [182, 188, 132] });
  for (let i = 0; i < 20; i++) first.push({ rgb: [205, 205, 205] });
  for (let i = 0; i < 3; i++) first.push({ rgb: [229, 118, 83] });
  const baseline = paletteReport(first);
  assert.equal(baseline.status, 'ok');

  /** @type {any[]} */
  const second = [];
  for (let i = 0; i < 20; i++) second.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) second.push({ rgb: [182, 188, 132] });
  for (let i = 0; i < 20; i++) second.push({ rgb: [225, 225, 203] });
  for (let i = 0; i < 3; i++) second.push({ rgb: [229, 118, 83] });
  const out = paletteReport(second, baseline);
  assert.equal(out.status, 'drift');
  assert.ok(out.drift.rim > 24);
});

test('paletteReport: a shifted base or pin drifts too', function () {
  /** @type {any[]} */
  const first = [];
  for (let i = 0; i < 20; i++) first.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) first.push({ rgb: [182, 188, 132] });
  for (let i = 0; i < 20; i++) first.push({ rgb: [205, 205, 205] });
  for (let i = 0; i < 3; i++) first.push({ rgb: [229, 118, 83] });
  const baseline = paletteReport(first);
  assert.equal(baseline.status, 'ok');

  /** @type {any[]} */
  const baseMoved = [];
  for (let i = 0; i < 20; i++) baseMoved.push({ rgb: [165, 150, 111] });
  for (let i = 0; i < 20; i++) baseMoved.push({ rgb: [182, 188, 132] });
  for (let i = 0; i < 20; i++) baseMoved.push({ rgb: [205, 205, 205] });
  for (let i = 0; i < 3; i++) baseMoved.push({ rgb: [229, 118, 83] });
  const baseOut = paletteReport(baseMoved, baseline);
  assert.equal(baseOut.status, 'drift');
  assert.ok(baseOut.drift.base > 24);

  /** @type {any[]} */
  const pinMoved = [];
  for (let i = 0; i < 20; i++) pinMoved.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) pinMoved.push({ rgb: [182, 188, 132] });
  for (let i = 0; i < 20; i++) pinMoved.push({ rgb: [205, 205, 205] });
  for (let i = 0; i < 3; i++) pinMoved.push({ rgb: [250, 139, 104] });
  const pinOut = paletteReport(pinMoved, baseline);
  assert.equal(pinOut.status, 'drift');
  assert.ok(pinOut.drift.pin > 24);
});

test('paletteReport: a missing pin is weak even with the other channels', function () {
  /** @type {any[]} */
  const samples = [];
  for (let i = 0; i < 20; i++) samples.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) samples.push({ rgb: [182, 188, 132] });
  for (let i = 0; i < 20; i++) samples.push({ rgb: [205, 205, 205] });
  const out = paletteReport(samples);
  assert.equal(out.status, 'weak');
  assert.match(out.advice, /pin/);
  assert.equal(out.baseline, false, 'a weak verdict does not record a baseline');
});

test('paletteReport: no samples is no-dial, partial coverage is weak', function () {
  const none = paletteReport([]);
  assert.equal(none.status, 'no-dial');
  assert.equal(none.samples, 0);
  assert.equal(none.baseline, false, 'an empty attempt did not record a baseline');

  /** @type {any[]} */
  const weak = [];
  for (let i = 0; i < 30; i++) weak.push({ rgb: [142, 138, 111] });
  for (let i = 0; i < 20; i++) weak.push({ rgb: [205, 205, 205] });
  for (let i = 0; i < 2; i++) weak.push({ rgb: [182, 188, 132] });
  const out = paletteReport(weak);
  assert.equal(out.status, 'weak');
  assert.ok(out.palette.wedge.share < 0.04);
});

test('paletteReport: unknown colours are unreadable', function () {
  /** @type {any[]} */
  const samples = [];
  for (let i = 0; i < 20; i++) samples.push({ rgb: [10, 10, 10] });
  const out = paletteReport(samples);
  assert.equal(out.status, 'unreadable');
  assert.equal(out.classified, 0);
  assert.equal(out.baseline, false, 'an unreadable verdict does not record a baseline');
  assert.ok(out.thresholds && out.drift, 'the unreadable verdict is structured');
});

test('paletteReport: transparent and malformed samples are ignored without mutation', function () {
  const input = deepFreeze([
    { rgb: [182, 188, 132], a: 255 },
    { rgb: [182, 188, 132], a: 0 },
    { rgb: [NaN, 1, 2] },
    { rgb: null },
    null,
  ]);
  const out = paletteReport(input);
  assert.equal(out.status, 'unreadable');
  assert.equal(out.samples, 1);
});

test('detector-health thresholds have one shared module-scope owner', function () {
  assert.equal(healthApi.DRIFT_RGB, healthApi.THRESHOLDS.driftRgb);
  assert.equal(healthApi.MIN_SAMPLES, healthApi.THRESHOLDS.minSamples);
  assert.equal(healthApi.MIN_CHANNEL_SHARE, healthApi.THRESHOLDS.minChannelShare);
  assert.equal(healthApi.BLIND_MS, healthApi.THRESHOLDS.blindMs);
  assert.equal(healthApi.BLIND_REPAIR_MS, healthApi.THRESHOLDS.blindRepairMs);
  assert.equal(healthApi.health.thresholds, undefined, 'no hidden property on health');
  assert.equal(healthApi.inputKey.thresholds, undefined, 'no hidden property on inputKey');
  assert.equal(healthApi.classify.thresholds, undefined, 'no hidden property on classify');
  assert.equal(paletteReport.thresholds, undefined, 'no hidden property on paletteReport');
  assert.deepEqual(healthApi.THRESHOLDS, {
    blindMs: 45000,
    blindRepairMs: 180000,
    driftRgb: 24,
    minSamples: 12,
    minChannelShare: 0.04,
  });
  assert.ok(Object.isFrozen(healthApi.THRESHOLDS));
  const out = paletteReport([]);
  assert.deepEqual(out.thresholds, healthApi.THRESHOLDS, 'paletteReport copies the shared table');
  assert.notEqual(out.thresholds, healthApi.THRESHOLDS, 'callers get their own thresholds object');
});

test('the health script shares its frozen threshold owner without a secondary global', function () {
  const vm = require('node:vm');
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const src = readFileSync(join(__dirname, '..', 'src', 'detector-health.js'), 'utf8');
  const root = {};
  root.globalThis = root;
  vm.createContext(root);
  vm.runInContext(src, root);
  assert.ok(root.AutoFishDetectorHealth, 'the health API global is set');
  assert.equal(root.AutoFishDetectorThresholds, undefined, 'no secondary threshold global is created');
  assert.equal(vm.runInContext('detectorHealthThresholds', root), root.AutoFishDetectorHealth.THRESHOLDS,
    'the module-scope owner is the same object as the exported THRESHOLDS table');
  assert.ok(Object.isFrozen(vm.runInContext('detectorHealthThresholds', root)), 'the shared owner stays frozen');
});
