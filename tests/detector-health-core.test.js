'use strict';

// The pure health/palette tests prove the maths. These wrapper tests compile the actual core
// functions with a minimal fish snapshot, so the wiring (counters, perf snapshot reuse, calibration
// baseline, reset) is exercised too; the jsdom panel test cannot do that because it uses a mocked
// fish object. They are source-sliced wrapper tests, not a built-core end-to-end run.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'autofish.js'), 'utf8');
const HEALTH = require('../src/detector-health.js');

function slice(from, to) {
  const a = CORE.indexOf(from);
  const b = CORE.indexOf(to, a);
  assert.ok(a >= 0, from + ' is missing');
  assert.ok(b > a, to + ' is missing after ' + from);
  return CORE.slice(a, b);
}

test('F.detectorHealth projects the real counters through one perf snapshot', () => {
  const t = 100000;
  const stats = {
    prompt: { hits: 2, confirmed: 2, refused: 0, glyphRefused: 0, tagBlocked: 0, lastPath: 'box' },
    dial: { attempts: 2, hits: 1, memoHits: 0, samples: 2, invalid: 0, lastInvalid: null, anywhereTries: 0, anywhereFails: 0, lastR: 200, lastAt: 97000, lastFailAt: 96000 },
    card: { checks: 2, gateHits: 1, boxHits: 0, shapeHits: 0, parseFails: 0, parseFailStreak: 0, lastParseWhy: null, textFallbacks: 0 },
  };
  const before = JSON.stringify(stats);
  const calls = { perf: 0, doctor: 0 };
  const F = {
    running: true,
    paused: false,
    startedAt: t - 60000,
    lastBubbleAt: t - 3000,
    geoAt: t - 4000,
    stalled: false,
    hidden: false,
    needsSeat: false,
    giftOpen: false,
    giftBlocked: false,
    typing: false,
    resultMissing: false,
    cardWait: null,
    profileOpen: function () { return false; },
    travelActive: function () { return false; },
    perf: function () {
      calls.perf++;
      return {
        readback: {
          health: {
            ui: { path: 'gl', fails: 0, permanent: false, reason: null },
            snapshot: { path: 'gl', fails: 0, permanent: false, reason: null },
          },
          calls: 7,
          gl: 6,
          canvas2d: 1,
        },
        snapshot: { gl: 5, canvas2d: 2 },
      };
    },
    doctor: function (perfReport) {
      calls.doctor++;
      assert.ok(perfReport && perfReport.readback, 'doctor reuses the perf snapshot');
      return { verdict: 'fishing', severity: 'none', action: 'none' };
    },
  };
  const sandbox = {
    F: F,
    detectorStats: stats,
    lastCalibration: null,
    detectorHealthApi: HEALTH,
    viewScaleNow: function () { return 3; },
    now: function () { return t; },
    document: { visibilityState: 'visible' },
  };
  vm.runInNewContext(slice('F.detectorHealth = function (opts)', '/** Apply numeric timing knobs') +
    '\nthis.read = function () { return F.detectorHealth({ phase: "running" }); };', sandbox);
  const report = sandbox.read();
  assert.equal(report.state, 'healthy');
  assert.equal(report.channels.prompt.state, 'ok');
  assert.equal(report.channels.dial.state, 'ok');
  assert.equal(report.channels.dial.lastR, 200, 'the wrapper carries the last good radius');
  assert.equal(report.channels.dial.lastAt, 97000);
  assert.equal(report.channels.dial.lastFailAt, 96000, 'the wrapper carries the current recovery failure');
  assert.equal(report.viewScale, 3, 'the wrapper carries the game stage scale');
  assert.equal(report.channels.readback.state, 'ok');
  assert.equal(report.channels.readback.calls, 7);
  assert.equal(report.channels.readback.gl, 6);
  assert.equal(report.channels.readback.canvas2d, 1);
  assert.equal(report.channels.readback.fallbacks, 1);
  assert.equal(report.channels.readback.snapshotGl, 5);
  assert.equal(report.channels.readback.snapshotCanvas2d, 2);
  assert.equal(report.channels.readback.snapshotFallbacks, 2);
  assert.equal(calls.perf, 1, 'the wrapper takes one perf snapshot');
  assert.equal(calls.doctor, 1, 'the wrapper asks the doctor once');
  assert.equal(JSON.stringify(stats), before, 'reading health does not mutate counters');
});

test('a real dial lock clears the current recovery failure and records the radius', () => {
  const source = CORE.slice(CORE.indexOf('function noteDialHit('), CORE.indexOf('/* ---- timing core', CORE.indexOf('function noteDialHit(')));
  const stats = { dial: {
    attempts: 9, hits: 0, memoHits: 0, samples: 9, invalid: 0, lastInvalid: 'no-pin',
    anywhereTries: 7, anywhereFails: 5, lastR: null, lastAt: null, lastFailAt: 1230,
  } };
  const sandbox = { detectorStats: stats };
  vm.runInNewContext(source + '\nthis.hit = noteDialHit;', sandbox);
  sandbox.hit({ R: 200.4 }, 1234.6);
  assert.equal(stats.dial.hits, 1);
  assert.equal(stats.dial.anywhereTries, 0, 'a hit makes the old recovery failures history');
  assert.equal(stats.dial.anywhereFails, 0);
  assert.equal(stats.dial.lastInvalid, null, 'the old invalid reason no longer describes the dial');
  assert.equal(stats.dial.lastR, 200);
  assert.equal(stats.dial.lastAt, 1235);
  assert.equal(stats.dial.lastFailAt, null, 'a real lock clears the failure timestamp');
});

test('the Start/Stop reset clears counters and the calibration baseline', () => {
  const src = CORE.slice(CORE.indexOf('function emptyDetectorStats()'), CORE.indexOf('function notePromptSighting('));
  const sandbox = {};
  vm.runInNewContext(src +
    '\nthis.seed = function () {' +
    ' detectorStats.prompt.hits = 9; lastCalibration = { status: "ok" }; calibrationBaseline = { status: "ok" };' +
    ' };' +
    '\nthis.reset = resetDetectorStats;' +
    '\nthis.get = function () { return { stats: detectorStats, last: lastCalibration, baseline: calibrationBaseline }; };', sandbox);
  sandbox.seed();
  assert.equal(sandbox.get().stats.prompt.hits, 9);
  assert.ok(sandbox.get().baseline);
  sandbox.reset();
  assert.equal(sandbox.get().stats.prompt.hits, 0);
  assert.equal(sandbox.get().last, null);
  assert.equal(sandbox.get().baseline, null);
});

test('F.calibrate records one baseline, then reports drift without tuning', async () => {
  const g = { cx: 100, cy: 100, R: 70, width: 44 };
  const F = {
    hint: { x: 100, y: 100 },
    lockDial: function () { return g; },
  };
  const sandbox = {
    F: F,
    paletteMode: 'ok',
    detectorHealthApi: HEALTH,
    calibrationBaseline: null,
    lastCalibration: null,
    requestAnimationFrame: function (fn) { return fn(); },
    readUI: function () { return {}; },
    PX: function (r, x, y) {
      const dx = x - 100, dy = y - 100;
      const radius = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dx, -dy);
      if (radius > 55) return [205, 205, 205, 255];
      if (angle > -0.6 && angle < 0.6) {
        return sandbox.paletteMode === 'drift' ? [198, 205, 148, 255] : [182, 188, 132, 255];
      }
      if (angle > 2.4 && angle < 2.7) return [229, 118, 83, 255];
      return [142, 138, 111, 255];
    },
  };
  vm.runInNewContext(
    'let calibrationBaseline = null;\nlet lastCalibration = null;\n' +
    slice('F.calibrate = function ()', '/* Wrap the finished detectors last') +
    '\nthis.calibrate = function () { return F.calibrate(); };' +
    '\nthis.baseline = function () { return calibrationBaseline; };' +
    '\nthis.last = function () { return lastCalibration; };',
    sandbox
  );
  const first = await sandbox.calibrate();
  assert.equal(first.analysis.status, 'ok');
  assert.equal(first.baseline, true);
  assert.ok(sandbox.baseline(), 'the first readable palette becomes the baseline');
  assert.equal(sandbox.last().status, 'ok');

  sandbox.paletteMode = 'drift';
  const second = await sandbox.calibrate();
  assert.equal(second.analysis.status, 'drift');
  assert.equal(second.baseline, false);
  assert.ok(second.analysis.drift.wedge > 24);
  assert.equal(sandbox.baseline().status, 'ok', 'a later drift does not replace the baseline');
  assert.equal(sandbox.last().status, 'drift');
  assert.ok(!('tune' in F), 'calibration never calls tune');

  sandbox.readUI = function () { return null; };
  const failed = await sandbox.calibrate();
  assert.equal(failed.analysis.status, 'unreadable');
  assert.ok(failed.analysis.thresholds, 'a read failure keeps the normal analysis shape');
  assert.deepEqual(failed.analysis.drift, { wedge: null, base: null, rim: null, pin: null });
  assert.equal(failed.analysis.baseline, false);

  F.lockDial = function () { return null; };
  const noDial = await sandbox.calibrate();
  assert.equal(noDial.analysis.status, 'no-dial');
  assert.equal(noDial.analysis.samples, 0);
  assert.equal(noDial.baseline, false);
});
