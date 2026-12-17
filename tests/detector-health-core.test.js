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
const HEALTH_SOURCE = fs.readFileSync(path.join(ROOT, 'src', 'detector-health.js'), 'utf8');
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
    realVisible: function () { return sandbox.document.visibilityState === 'visible'; },
    pipActive: function () { return false; },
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
      if (angle > 2.4 && angle < 2.7) return sandbox.paletteMode === 'weak' ? [142, 138, 111, 255] : [229, 118, 83, 255];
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

  sandbox.paletteMode = 'weak';
  const weak = await sandbox.calibrate();
  assert.equal(weak.analysis.status, 'weak');
  assert.equal(weak.baseline, false);
  assert.equal(weak.analysis.baseline, false);
  assert.equal(sandbox.baseline().status, 'ok', 'a weak attempt never replaces the baseline');
  assert.equal(sandbox.last().status, 'weak');
  sandbox.paletteMode = 'ok';

  sandbox.readUI = function () { return null; };
  const failed = await sandbox.calibrate();
  assert.equal(failed.analysis.status, 'unreadable');
  assert.ok(failed.analysis.thresholds, 'a read failure keeps the normal analysis shape');
  assert.deepEqual(failed.analysis.drift, { wedge: null, base: null, rim: null, pin: null });
  assert.equal(failed.analysis.baseline, false);
  assert.equal(failed.baseline, false);
  assert.equal(sandbox.last().status, 'unreadable');
  assert.equal(sandbox.baseline().status, 'ok', 'an unreadable attempt keeps the baseline');

  F.lockDial = function () { return null; };
  const noDial = await sandbox.calibrate();
  assert.equal(noDial.analysis.status, 'no-dial');
  assert.equal(noDial.analysis.samples, 0);
  assert.equal(noDial.baseline, false);
  assert.equal(sandbox.last().status, 'no-dial');
  assert.ok(noDial.analysis.thresholds, 'a no-dial attempt keeps the structured analysis shape');
  assert.match(noDial.analysis.advice, /idle or hidden/i);
  assert.equal(sandbox.baseline().status, 'ok', 'a no-dial attempt keeps the baseline');
});

function makeCalibrateHarness(opts) {
  opts = opts || {};
  const g = { cx: 100, cy: 100, R: 70, width: 44 };
  const F = Object.assign({ hint: { x: 100, y: 100 }, lockDial: function () { return g; } }, opts.F || {});
  const withModule = opts.module !== false;
  const sandbox = Object.assign({
    F: F,
    paletteMode: opts.paletteMode || 'ok',
    detectorHealthApi: opts.health || HEALTH,
    requestAnimationFrame: function (fn) { return fn(); },
    readUI: function () { return {}; },
    PX: function (r, x, y) {
      const dx = x - 100, dy = y - 100;
      const radius = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dx, -dy);
      if (radius > 55) return [205, 205, 205, 255];
      if (angle > -0.6 && angle < 0.6) return sandbox.paletteMode === 'drift' ? [198, 205, 148, 255] : [182, 188, 132, 255];
      if (angle > 2.4 && angle < 2.7) return sandbox.paletteMode === 'weak' ? [142, 138, 111, 255] : [229, 118, 83, 255];
      return [142, 138, 111, 255];
    },
  }, opts.globals || {});
  // Run the real health module in this VM scope first, like the bundled core order, so its
  // top-level shared threshold owner is a real lexical binding for F.calibrate. The module's
  // browser global is then removed: the reduced API tests below have no public health global.
  const helpers = vm.runInNewContext(
    '(function () {\n' +
    (withModule ? HEALTH_SOURCE + '\n' : '') +
    'let calibrationBaseline = null;\nlet lastCalibration = null;\n' +
    slice('F.calibrate = function ()', '/* Wrap the finished detectors last') +
    '\nreturn {\n' +
    '  calibrate: function () { return F.calibrate(); },\n' +
    '  baseline: function () { return calibrationBaseline; },\n' +
    '  last: function () { return lastCalibration; },\n' +
    '};\n})()',
    sandbox
  );
  if (withModule) delete sandbox.AutoFishDetectorHealth;
  Object.assign(sandbox, helpers);
  return { sandbox, F, g };
}

test('F.calibrate sets the baseline only on the first valid ok verdict', async () => {
  const h = makeCalibrateHarness({ paletteMode: 'weak' });
  const weak = await h.sandbox.calibrate();
  assert.equal(weak.analysis.status, 'weak');
  assert.equal(weak.baseline, false);
  assert.equal(h.sandbox.baseline(), null, 'a weak first attempt does not become the baseline');
  h.sandbox.paletteMode = 'ok';
  const first = await h.sandbox.calibrate();
  assert.equal(first.analysis.status, 'ok');
  assert.equal(first.baseline, true);
  assert.ok(first.analysis.thresholds, 'an ok verdict has the structured thresholds');
  assert.deepEqual(first.analysis.drift, { wedge: null, base: null, rim: null, pin: null });
  assert.equal(h.sandbox.baseline().status, 'ok');
  const second = await h.sandbox.calibrate();
  assert.equal(second.analysis.status, 'ok');
  assert.equal(second.baseline, false, 'a second ok is not a new baseline');
  assert.equal(h.sandbox.baseline(), first.analysis, 'the first ok stays the baseline');
  h.sandbox.paletteMode = 'drift';
  const drift = await h.sandbox.calibrate();
  assert.equal(drift.analysis.status, 'drift');
  assert.equal(drift.baseline, false);
  assert.equal(h.sandbox.baseline(), first.analysis);
});

test('F.calibrate converts reader, lock, and analysis failures into structured verdicts', async () => {
  const cases = [
    ['lockDial throws', { F: { lockDial: function () { throw new Error('lock boom'); } } }, 'no-dial'],
    ['readUI throws', { globals: { readUI: function () { throw new Error('read boom'); } } }, 'unreadable'],
    ['PX throws', { globals: { PX: function () { throw new Error('px boom'); } } }, 'unreadable'],
    ['palette report throws', {
      health: { paletteReport: function () { throw new Error('report boom'); } },
    }, 'unreadable'],
    ['palette report missing', {
      health: {},
    }, 'unavailable'],
    ['no hint', { F: { hint: null } }, 'no-dial'],
  ];
  for (const [name, opts, status] of cases) {
    const h = makeCalibrateHarness(opts);
    const out = await h.sandbox.calibrate();
    assert.equal(out.analysis.status, status, name + ' has a structured verdict');
    assert.equal(out.baseline, false, name + ' is not a baseline');
    assert.ok(out.analysis.thresholds || out.analysis.status === 'unavailable', name + ' keeps the normal analysis shape');
    assert.equal(out.analysis.drift.wedge, null, name + ' has the drift shape');
    assert.equal(out.analysis.drift.base, null, name + ' has the drift shape');
    assert.equal(out.analysis.drift.rim, null, name + ' has the drift shape');
    assert.equal(out.analysis.drift.pin, null, name + ' has the drift shape');
    assert.equal(h.sandbox.last(), out.analysis, name + ' updates lastCalibration');
    assert.equal(h.sandbox.baseline(), null, name + ' does not create a baseline');
  }
  const h = makeCalibrateHarness();
  const base = await h.sandbox.calibrate();
  assert.equal(base.baseline, true);
  h.sandbox.readUI = function () { return null; };
  const failed = await h.sandbox.calibrate();
  assert.equal(failed.analysis.status, 'unreadable');
  assert.equal(h.sandbox.baseline(), base.analysis, 'a read failure keeps the existing baseline');
  h.sandbox.readUI = function () { return {}; };
  h.F.lockDial = function () { throw new Error('boom'); };
  const locked = await h.sandbox.calibrate();
  assert.equal(locked.analysis.status, 'no-dial');
  assert.equal(h.sandbox.baseline(), base.analysis, 'a lock failure keeps the existing baseline');
});

test('F.calibration exposes the last structured verdict without mutating calibration state', () => {
  const F = {
    stats: {}, opts: {},
    widthReport: function () { return []; },
    bandReport: function () { return []; },
    rarityReport: function () { return []; },
    accuracy: function () { return {}; },
  };
  const verdict = { status: 'weak', advice: 'weak verdict', baseline: false, thresholds: {}, palette: null, drift: { wedge: null, base: null, rim: null, pin: null } };
  const sandbox = { F: F, lastCalibration: verdict };
  vm.runInNewContext(
    slice('F.calibration = function ()', 'F.detectorHealth = function') + '\nthis.read = function () { return F.calibration(); };',
    sandbox
  );
  const out = sandbox.read();
  assert.equal(out.detector.lastCalibration, verdict);
  assert.equal(out.detector.lastCalibration.status, 'weak');
});

test('F.detectorHealth carries a no-dial calibration verdict without degrading health', () => {
  const F = {
    running: true, paused: false, startedAt: 100000, lastBubbleAt: 97000, geoAt: 96000,
    stalled: false, hidden: false, needsSeat: false, giftOpen: false, giftBlocked: false,
    typing: false, resultMissing: false, cardWait: null,
    profileOpen: function () { return false; }, travelActive: function () { return false; },
    perf: function () { return { readback: { health: { ui: { path: 'gl', fails: 0, permanent: false, reason: null }, snapshot: { path: 'gl', fails: 0, permanent: false, reason: null } }, calls: 0, gl: 0, canvas2d: 0 }, snapshot: { gl: 0, canvas2d: 0 } }; },
    doctor: function () { return { verdict: 'fishing', severity: 'none', action: 'none' }; },
  };
  const sandbox = {
    F: F,
    detectorStats: {
      prompt: { hits: 0, confirmed: 0, refused: 0, glyphRefused: 0, tagBlocked: 0, lastPath: null },
      dial: { attempts: 0, hits: 0, memoHits: 0, samples: 0, invalid: 0, lastInvalid: null, anywhereTries: 0, anywhereFails: 0, lastR: null, lastAt: null, lastFailAt: null },
      card: { checks: 0, gateHits: 0, boxHits: 0, shapeHits: 0, parseFails: 0, parseFailStreak: 0, lastParseWhy: null, textFallbacks: 0 },
    },
    detectorHealthApi: HEALTH,
    lastCalibration: { status: 'no-dial', advice: 'idle or hidden', baseline: false, thresholds: {}, drift: { wedge: null, base: null, rim: null, pin: null } },
    viewScaleNow: function () { return 3; },
    now: function () { return 100000; },
    document: { visibilityState: 'visible' },
    realVisible: function () { return sandbox.document.visibilityState === 'visible'; },
    pipActive: function () { return false; },
  };
  vm.runInNewContext(slice('F.detectorHealth = function (opts)', '/** Apply numeric timing knobs') + '\nthis.read = function () { return F.detectorHealth({ phase: "running" }); };', sandbox);
  const report = sandbox.read();
  assert.equal(report.state, 'healthy');
  assert.equal(report.calibration.status, 'no-dial');
  assert.equal(report.calibration.advice, 'idle or hidden');
});

test('F.calibrate fallback thresholds reuse the detector-health owner', async () => {
  const health = Object.assign({}, HEALTH, {
    paletteReport: function () { throw new Error('report boom'); },
  });
  const h = makeCalibrateHarness({ health });
  const out = await h.sandbox.calibrate();
  assert.equal(out.analysis.status, 'unreadable');
  assert.deepEqual(Object.assign({}, out.analysis.thresholds), HEALTH.THRESHOLDS);
  assert.notEqual(out.analysis.thresholds, HEALTH.THRESHOLDS, 'fallback returns a fresh copy');
  const src = slice('F.calibrate = function ()', '/* Wrap the finished detectors last');
  assert.ok(!/45000|180000|driftRgb:\s*24|minSamples:\s*12|minChannelShare:\s*0\.04/.test(src),
    'the fallback must not repeat detector-health threshold literals');
});

test('F.calibrate fallback keeps the numeric thresholds with a reduced health API and no paletteReport', async () => {
  // Exact degraded contract: only the health API is present, it lacks THRESHOLDS and
  // paletteReport, and there is no threshold global in the sandbox. The module-scope owner
  // declared by src/detector-health.js is the single owner of every number.
  assert.equal(HEALTH.DRIFT_RGB, HEALTH.THRESHOLDS.driftRgb);
  assert.equal(HEALTH.MIN_SAMPLES, HEALTH.THRESHOLDS.minSamples);
  assert.equal(HEALTH.MIN_CHANNEL_SHARE, HEALTH.THRESHOLDS.minChannelShare);
  assert.equal(HEALTH.BLIND_MS, HEALTH.THRESHOLDS.blindMs);
  assert.equal(HEALTH.BLIND_REPAIR_MS, HEALTH.THRESHOLDS.blindRepairMs);
  assert.ok(Object.isFrozen(HEALTH.THRESHOLDS), 'the shared owner table stays frozen');
  const degraded = Object.assign({}, HEALTH);
  delete degraded.THRESHOLDS;
  delete degraded.paletteReport;
  const h = makeCalibrateHarness({ health: degraded });
  assert.equal(h.sandbox.window, undefined, 'no window global exists');
  assert.equal(h.sandbox.AutoFishDetectorThresholds, undefined, 'no secondary threshold global exists');
  const out = await h.sandbox.calibrate();
  assert.equal(out.analysis.status, 'unavailable', 'missing paletteReport returns the structured unavailable verdict');
  const oldInline = {
    blindMs: 45000,
    blindRepairMs: 180000,
    driftRgb: 24,
    minSamples: 12,
    minChannelShare: 0.04,
  };
  for (const key of Object.keys(oldInline)) {
    assert.equal(out.analysis.thresholds[key], oldInline[key], key + ' equals the old inline numeric literal');
    assert.equal(out.analysis.thresholds[key], HEALTH.THRESHOLDS[key], key + ' equals the shared frozen table');
  }
  assert.deepEqual(Object.assign({}, out.analysis.thresholds), oldInline, 'every threshold field matches');
  assert.deepEqual(Object.keys(out.analysis.thresholds).sort(), Object.keys(HEALTH.THRESHOLDS).sort(), 'the set is non-empty and complete');
  assert.notEqual(out.analysis.thresholds, HEALTH.THRESHOLDS, 'the fallback returns a fresh copy');
  out.analysis.thresholds.driftRgb = 999;
  assert.equal(HEALTH.THRESHOLDS.driftRgb, 24, 'a fallback copy cannot mutate the shared owner');

  // Method-only reduced API: only the real health/inputKey functions remain, with no THRESHOLDS,
  // paletteReport, exported constants, hidden method property, or public global of any kind.
  const methodOnly = { health: HEALTH.health, inputKey: HEALTH.inputKey };
  assert.equal(methodOnly.THRESHOLDS, undefined);
  assert.equal(methodOnly.paletteReport, undefined);
  const methods = makeCalibrateHarness({ health: methodOnly });
  assert.equal(methods.sandbox.window, undefined, 'no window global exists for the method-only API');
  assert.equal(methods.sandbox.AutoFishDetectorThresholds, undefined, 'no threshold global exists');
  const methodOut = await methods.sandbox.calibrate();
  assert.equal(methodOut.analysis.status, 'unavailable');
  for (const key of Object.keys(oldInline)) {
    assert.equal(methodOut.analysis.thresholds[key], HEALTH.THRESHOLDS[key], 'method-only fallback ' + key + ' equals the shared table');
  }
  assert.deepEqual(Object.assign({}, methodOut.analysis.thresholds), HEALTH.THRESHOLDS,
    'a method-only health API still resolves every shared threshold field, never {}');
  assert.notEqual(methodOut.analysis.thresholds, HEALTH.THRESHOLDS, 'still a fresh copy');
  assert.ok(Object.isFrozen(HEALTH.THRESHOLDS));

  // Same reduced API with paletteReport present but throwing and no thresholds property: the
  // unreadable branch must also resolve the shared constants without any global.
  const throwing = Object.assign({}, HEALTH);
  delete throwing.THRESHOLDS;
  throwing.paletteReport = function () { throw new Error('report boom'); };
  const unreadable = makeCalibrateHarness({ health: throwing });
  const unreadableOut = await unreadable.sandbox.calibrate();
  assert.equal(unreadableOut.analysis.status, 'unreadable');
  assert.deepEqual(Object.assign({}, unreadableOut.analysis.thresholds), HEALTH.THRESHOLDS,
    'the unreadable fallback keeps the shared thresholds without a global or paletteReport.thresholds');
  assert.notEqual(unreadableOut.analysis.thresholds, HEALTH.THRESHOLDS, 'still a fresh copy');
  assert.equal(unreadable.sandbox.window, undefined, 'no window global exists');
  assert.equal(unreadable.sandbox.AutoFishDetectorThresholds, undefined, 'no secondary threshold global exists');
});

test('F.calibrate resolves the shared frozen thresholds for bound, wrapped and stub method-only APIs', async () => {
  const stubs = {
    health: function () { return { state: 'healthy' }; },
    inputKey: function () { return 'stub-key'; },
  };
  const cases = [
    ['bound', { health: HEALTH.health.bind(HEALTH), inputKey: HEALTH.inputKey.bind(HEALTH) }],
    ['wrapped', { health: function (facts) { return HEALTH.health(facts); }, inputKey: function (facts) { return HEALTH.inputKey(facts); } }],
    ['stub', stubs],
  ];
  for (const [name, api] of cases) {
    assert.deepEqual(Object.keys(api).sort(), ['health', 'inputKey'], name + ': only core methods exist');
    assert.equal(api.THRESHOLDS, undefined, name + ': no THRESHOLDS property');
    assert.equal(api.paletteReport, undefined, name + ': no paletteReport method');
    assert.equal(api.health.thresholds, undefined, name + ': health carries no hidden .thresholds property');
    assert.equal(api.inputKey.thresholds, undefined, name + ': inputKey carries no hidden .thresholds property');
    const h = makeCalibrateHarness({ health: api });
    assert.equal(h.sandbox.window, undefined, name + ': no window global exists');
    assert.equal(h.sandbox.AutoFishDetectorHealth, undefined, name + ': no public health API global exists');
    assert.equal(h.sandbox.AutoFishDetectorThresholds, undefined, name + ': no threshold global exists');
    const out = await h.sandbox.calibrate();
    assert.equal(out.analysis.status, 'unavailable', name + ': missing paletteReport returns the structured verdict');
    assert.notEqual(out.analysis.thresholds, undefined, name + ': thresholds are not undefined');
    assert.notEqual(out.analysis.thresholds, null, name + ': thresholds are not null');
    assert.deepEqual(Object.assign({}, out.analysis.thresholds), HEALTH.THRESHOLDS,
      name + ': every shared threshold field equals src/detector-health.js THRESHOLDS');
    assert.deepEqual(Object.keys(out.analysis.thresholds).sort(), Object.keys(HEALTH.THRESHOLDS).sort(),
      name + ': the full five-field threshold set is present, never {}');
    assert.notEqual(out.analysis.thresholds, HEALTH.THRESHOLDS, name + ': fallback returns a fresh copy');
    out.analysis.thresholds.driftRgb = 999;
    assert.equal(HEALTH.THRESHOLDS.driftRgb, 24, name + ': the shared frozen owner is untouched');
  }
  // With no health module/owner and no global at all, calibration fails loudly instead of resolving {}.
  const missing = makeCalibrateHarness({ health: stubs, module: false });
  await assert.rejects(() => missing.sandbox.calibrate(), /threshold table unavailable/);
});

test('the real health module and autofish.js in one production scope resolve the shared threshold owner', async () => {
  const { JSDOM } = require('jsdom');
  const build = require('../build-userscript.js');
  const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
  const stubs = {
    health: function () { return { state: 'healthy' }; },
    inputKey: function () { return 'stub-key'; },
  };
  const cases = [
    ['real', { health: HEALTH.health, inputKey: HEALTH.inputKey }],
    ['bound', { health: HEALTH.health.bind(HEALTH), inputKey: HEALTH.inputKey.bind(HEALTH) }],
    ['wrapped', { health: function (facts) { return HEALTH.health(facts); }, inputKey: function (facts) { return HEALTH.inputKey(facts); } }],
    ['stub', stubs],
  ];
  assert.ok(!HEALTH_SOURCE.includes('AutoFishDetectorThresholds'), 'the health module defines no secondary threshold global');
  assert.ok(!HEALTH_SOURCE.includes("'thresholds'"), 'the health module attaches no hidden method thresholds property');
  assert.ok(!CORE.includes('AutoFishDetectorThresholds'), 'the core does not rely on the removed threshold global');
  assert.ok(!CORE.includes('paletteReport.thresholds'), 'the core does not rely on a hidden paletteReport thresholds property');
  for (const [name, api] of cases) {
    assert.deepEqual(Object.keys(api).sort(), ['health', 'inputKey'], name + ': only core methods exist');
    assert.equal(api.THRESHOLDS, undefined, name + ': no THRESHOLDS property');
    assert.equal(api.health.thresholds, undefined, name + ': health has no hidden .thresholds property');
    assert.equal(api.inputKey.thresholds, undefined, name + ': inputKey has no hidden .thresholds property');
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
      url: 'https://app.lofi.town/', pretendToBeVisual: true, runScripts: 'outside-only',
    });
    try {
      const ctx = dom.getInternalVMContext();
      vm.runInContext(read('src/detector-health.js'), ctx, { filename: 'src/detector-health.js' });
      assert.ok(dom.window.AutoFishDetectorHealth, name + ': the real health module loaded');
      assert.equal(dom.window.AutoFishDetectorThresholds, undefined, name + ': no secondary threshold global exists');
      dom.window.AutoFishDetectorHealth = api;
      for (const file of build.CORE_MODULES) {
        if (file === 'src/detector-health.js') continue;
        vm.runInContext(read(file), ctx, { filename: file });
      }
      vm.runInContext(read('autofish.js'), ctx, { filename: 'autofish.js' });
      const fish = dom.window.__fish;
      assert.ok(fish && typeof fish.calibrate === 'function', name + ': the real core installed');
      assert.equal(dom.window.AutoFishDetectorHealth, api, name + ': the loaded health API is the reduced API');
      assert.equal(dom.window.AutoFishDetectorThresholds, undefined, name + ': no threshold global exists');
      const out = await fish.calibrate();
      assert.equal(out.analysis.status, 'unavailable', name + ': missing paletteReport returns the structured unavailable verdict');
      assert.notEqual(out.analysis.thresholds, undefined, name + ': thresholds are not undefined');
      assert.notEqual(out.analysis.thresholds, null, name + ': thresholds are not null');
      assert.deepEqual(Object.assign({}, out.analysis.thresholds), HEALTH.THRESHOLDS,
        name + ': all five production threshold fields equal the frozen shared table');
      assert.deepEqual(Object.keys(out.analysis.thresholds).sort(), Object.keys(HEALTH.THRESHOLDS).sort(),
        name + ': the production threshold set is complete, never {}');
      assert.notEqual(out.analysis.thresholds, HEALTH.THRESHOLDS, name + ': fallback returns a fresh copy');
      out.analysis.thresholds.driftRgb = 999;
      assert.equal(HEALTH.THRESHOLDS.driftRgb, 24, name + ': the frozen shared owner is untouched');
    } finally {
      dom.window.close();
    }
  }
  // The wrapped production bundle (build() output) keeps the same shared lexical owner even
  // after its loaded health API is reduced in place to the core methods with no properties.
  const bundleDom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://app.lofi.town/', pretendToBeVisual: true, runScripts: 'outside-only',
  });
  try {
    bundleDom.window.fetch = async () => ({ ok: false, json: async () => ({}), text: async () => '' });
    bundleDom.window.matchMedia = () => ({
      matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
    });
    bundleDom.window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    const ctx = bundleDom.getInternalVMContext();
    vm.runInContext(build.build(), ctx, { filename: 'dist/autofish.user.js' });
    const fish = bundleDom.window.__fish;
    assert.ok(fish && typeof fish.calibrate === 'function', 'the wrapped production bundle installed the real core');
    const api = bundleDom.window.AutoFishDetectorHealth;
    assert.ok(api && api.THRESHOLDS, 'the real bundle loaded the full health API first');
    const owned = api.THRESHOLDS;
    for (const key of ['THRESHOLDS', 'paletteReport', 'classify', 'BLIND_MS', 'BLIND_REPAIR_MS',
      'WARMUP_MS', 'DRIFT_RGB', 'MIN_SAMPLES', 'MIN_CHANNEL_SHARE', 'PALETTE']) delete api[key];
    assert.deepEqual(Object.keys(api).sort(), ['health', 'inputKey'], 'bundle API reduced to method-only');
    assert.equal(api.health.thresholds, undefined, 'bundle health has no hidden .thresholds');
    assert.equal(api.inputKey.thresholds, undefined, 'bundle inputKey has no hidden .thresholds');
    assert.equal(bundleDom.window.AutoFishDetectorThresholds, undefined, 'the bundle creates no threshold global');
    const bundleOut = await fish.calibrate();
    assert.equal(bundleOut.analysis.status, 'unavailable', 'reduced bundle API returns the structured unavailable verdict');
    assert.deepEqual(Object.assign({}, bundleOut.analysis.thresholds), HEALTH.THRESHOLDS,
      'the wrapped production bundle resolves every frozen threshold field through its own shared owner');
    assert.deepEqual(Object.assign({}, bundleOut.analysis.thresholds), Object.assign({}, owned),
      'the bundle fallback equals the bundle module table');
    assert.notEqual(bundleOut.analysis.thresholds, owned, 'bundle fallback returns a fresh copy');
    assert.ok(Object.isFrozen(owned), 'the bundle module table stays frozen');
  } finally {
    bundleDom.window.close();
  }
  // The real production scope without the health module fails loudly instead of resolving {}.
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://app.lofi.town/', pretendToBeVisual: true, runScripts: 'outside-only',
  });
  try {
    const ctx = dom.getInternalVMContext();
    for (const file of build.CORE_MODULES) {
      if (file === 'src/detector-health.js') continue;
      vm.runInContext(read(file), ctx, { filename: file });
    }
    vm.runInContext(read('autofish.js'), ctx, { filename: 'autofish.js' });
    await assert.rejects(() => dom.window.__fish.calibrate(), /threshold table unavailable/);
  } finally {
    dom.window.close();
  }
});

test('F.healthKey and F.perfKey are cheap raw-input keys that never call perf/doctor/health', () => {
  const Vision = require('../src/vision.js');
  const Diagnostics = require('../src/diagnostics.js');
  let t = 1000000;
  const detectorStats = {
    prompt: { hits: 0, confirmed: 0, refused: 0, glyphRefused: 0, tagBlocked: 0, lastPath: null },
    dial: { attempts: 0, hits: 0, memoHits: 0, samples: 0, invalid: 0, lastInvalid: null, anywhereTries: 0, anywhereFails: 0, lastR: null, lastAt: null, lastFailAt: null },
    card: { checks: 0, gateHits: 0, boxHits: 0, shapeHits: 0, parseFails: 0, parseFailStreak: 0, lastParseWhy: null, textFallbacks: 0 },
  };
  const perf = {
    gaps: [16, 17], gapsRev: 2, n: 2, startedAt: 1000, stoppedAt: 0,
    snap: 0, snapGL: 0, snap2d: 0, readN: 0, read2d: 0, allocMB: 0, ltMax: 0, ltRing: [],
    bubble: 0, lock: 0, card: 0,
  };
  const F = {
    running: true, paused: false, hidden: false, stalled: false, needsSeat: false,
    giftOpen: false, giftBlocked: false, typing: false, resultMissing: false, cardWait: true,
    startedAt: 999000, lastBubbleAt: 999000, geoAt: 999000, lastTickAt: 999000,
    _postRender: true, bubblePrev: null,
    profileOpen: function () { return false; }, travelActive: function () { return false; },
    stats: {
      attempts: 2, presses: 2, caught: 2, lost: 0, pressAccepted: 2, pressRejected: 0, holdPassesMax: 0,
      pressVerdicts: {
        observed: { accepted: 2, rejected: 0 },
        assumed: { accepted: 0, rejected: 0 },
        timing: { accepted: 0, rejected: 0 },
      },
    },
    widths: { narrow: { band: 'narrow', attempts: 2, caught: 1 } },
    perf: function () { throw new Error('healthKey must not call F.perf'); },
    accuracy: function () { throw new Error('perfKey must not call F.accuracy'); },
    doctor: function () { throw new Error('healthKey must not call F.doctor'); },
  };
  const sandbox = {
    F: F, detectorStats: detectorStats, perf: perf,
    now: function () { return t; },
    doctor: Diagnostics.doctor,
    detectorHealthApi: Object.assign({}, HEALTH, {
      health: function () { throw new Error('healthKey must not call health()'); },
    }),
    lastCalibration: { status: 'ok', advice: 'palette matches the reference dial; no retune needed' },
    viewScaleNow: function () { return 3; },
    document: { visibilityState: 'visible' },
    realVisible: function () { return sandbox.document.visibilityState === 'visible'; },
    pipActive: function () { return false; },
    readbackStatus: Vision.readbackStatus,
    uiCssSize: function () { return null; },
    uiCanvas: {}, glCtx: {}, sgl: {},
    glHealth: Vision.createReadbackState(),
    sglHealth: Vision.createReadbackState(),
    scaledHealth: Vision.createReadbackState(),
  };
  vm.runInNewContext([
    slice('function doctorInputs(', '\n  F.doctor = function'),
    slice('F.healthKey = function (opts)', '\n  /**\n   * Read-only health projection'),
    slice('F.perfKey = function ()', '\n  /**\n   * Frame budget and per-detector cost'),
    'this.healthKey = F.healthKey; this.perfKey = F.perfKey;',
  ].join('\n'), sandbox);
  const opts = { phase: 'running', pauseReason: null, pauseMs: 0 };
  const baseHealth = sandbox.healthKey(opts);
  const basePerf = sandbox.perfKey();
  assert.equal(typeof baseHealth, 'string');
  assert.equal(typeof basePerf, 'string');
  assert.equal(sandbox.healthKey(opts), baseHealth, 'unchanged raw inputs keep the same health key');
  assert.equal(sandbox.perfKey(), basePerf, 'unchanged raw inputs keep the same perf key');

  t += 100;
  assert.equal(sandbox.healthKey(opts), baseHealth, 'a sub-second age change with the same displayed second keeps the key');
  t += 500;
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'a changed silence second changes the health key');
  t -= 600;

  detectorStats.prompt.hits = 9;
  detectorStats.prompt.confirmed = 20;
  detectorStats.prompt.glyphRefused = 2;
  detectorStats.prompt.tagBlocked = 2;
  detectorStats.prompt.refused = 2;
  detectorStats.dial.attempts = 4;
  detectorStats.dial.hits = 3;
  detectorStats.dial.memoHits = 2;
  detectorStats.dial.anywhereTries = 5;
  detectorStats.dial.anywhereFails = 2;
  detectorStats.card.checks = 5;
  detectorStats.card.gateHits = 1;
  detectorStats.card.boxHits = 4;
  detectorStats.card.shapeHits = 7;
  detectorStats.card.parseFails = 3;
  detectorStats.card.textFallbacks = 4;
  assert.equal(sandbox.healthKey(opts), baseHealth, 'irrelevant cumulative counters that cannot change the display keep the key');
  detectorStats.prompt.confirmed = 0;
  detectorStats.prompt.glyphRefused = 0;
  detectorStats.prompt.tagBlocked = 0;
  detectorStats.prompt.refused = 0;
  detectorStats.dial.hits = 0;
  detectorStats.dial.anywhereTries = 0;
  detectorStats.dial.anywhereFails = 0;
  detectorStats.card.boxHits = 0;
  detectorStats.card.shapeHits = 0;
  detectorStats.card.parseFails = 0;
  detectorStats.card.textFallbacks = 0;
  detectorStats.dial.invalid = 4;
  assert.equal(sandbox.healthKey(opts), baseHealth, 'an invalid count below the finding boundary keeps the key');
  detectorStats.dial.samples = 6;
  detectorStats.dial.lastInvalid = 'jump';
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'a displayed dial-invalid finding changes the health key');
  detectorStats.dial.samples = 0;
  detectorStats.dial.invalid = 0;
  detectorStats.dial.lastInvalid = null;
  F.lastBubbleAt = 999000;
  F.lastBubbleAt = 949000;
  F.geoAt = 949000;
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'a changed signal age changes the health key');
  F.lastBubbleAt = 999000;
  F.geoAt = 999000;
  sandbox.lastCalibration.status = 'drift';
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'a changed calibration verdict changes the health key');
  sandbox.lastCalibration.status = 'ok';
  sandbox.lastCalibration.advice = 'different advice';
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'a changed calibration advice changes the health key');
  sandbox.lastCalibration.advice = 'palette matches the reference dial; no retune needed';
  // Readback: transient retry cooldown, permanent failure and recovery each change the state.
  sandbox.glHealth.off = true; sandbox.glHealth.reason = 'boom'; sandbox.glHealth.retryAt = t + 5000;
  const retryKey = sandbox.healthKey(opts);
  assert.notEqual(retryKey, baseHealth, 'a transient readback retry state changes the health key');
  assert.match(retryKey, /rb=canvas2d,false,gl,false,true/);
  sandbox.glHealth.permanent = true; sandbox.glHealth.retryAt = 0;
  const permanentKey = sandbox.healthKey(opts);
  assert.notEqual(permanentKey, retryKey, 'permanent readback changes the key from a transient retry');
  assert.match(permanentKey, /rb=canvas2d,true,gl,false,true/);
  assert.match(permanentKey, /find=true,/);
  sandbox.glHealth.off = false; sandbox.glHealth.permanent = false; sandbox.glHealth.reason = null;
  assert.equal(sandbox.healthKey(opts), baseHealth, 'readback recovery returns to the base key');
  sandbox.sglHealth.off = true; sandbox.sglHealth.reason = 'snap boom';
  const snapRetry = sandbox.healthKey(opts);
  assert.notEqual(snapRetry, baseHealth, 'a snapshot readback retry changes the health key');
  assert.match(snapRetry, /rb=gl,false,canvas2d,false,true/);
  sandbox.sglHealth.off = false; sandbox.sglHealth.reason = null;
  assert.equal(sandbox.healthKey(opts), baseHealth);
  var realVisibleBase = sandbox.realVisible;
  sandbox.realVisible = function () { return false; };
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'a hidden page changes the health key');
  sandbox.pipActive = function () { return true; };
  const pipHiddenKey = sandbox.healthKey(opts);
  assert.notEqual(pipHiddenKey, baseHealth, 'a hidden page with PiP open is not the hidden hold');
  F.pipSlow = true;
  const pipSlowKey = sandbox.healthKey(opts);
  assert.notEqual(pipSlowKey, pipHiddenKey, 'a slow PiP stream changes the health key');
  assert.match(pipSlowKey, /doc=pip-slow\|warn\|/, 'the slow PiP verdict reaches the key');
  F.pipSlow = false;
  sandbox.realVisible = realVisibleBase;
  sandbox.pipActive = function () { return false; };

  // Doctor verdict transitions: warming, waiting-bite, detector-blind and frame-stalls.
  F.lastBubbleAt = null; F.geoAt = null; F.startedAt = 999000;
  const warmingKey = sandbox.healthKey(opts);
  assert.match(warmingKey, /doc=warming\|/, 'a fresh run without signals reports warming');
  assert.notEqual(warmingKey, baseHealth, 'the warming verdict changes the health key');
  F.lastBubbleAt = 999000; F.geoAt = null;
  const waitingKey = sandbox.healthKey(opts);
  assert.match(waitingKey, /doc=waiting-bite\|/, 'a recent prompt without a dial reports waiting-bite');
  assert.notEqual(waitingKey, warmingKey, 'the waiting-bite verdict changes the key from warming');
  F.lastBubbleAt = null; F.geoAt = null; F.startedAt = 900000;
  const blindKey = sandbox.healthKey(opts);
  assert.match(blindKey, /doc=detector-blind\|/, 'a run with 45 s of no signals reports detector-blind');
  assert.notEqual(blindKey, warmingKey, 'the detector-blind verdict changes the key from warming');
  F.lastBubbleAt = 999000; F.geoAt = 999000; F.startedAt = 999000;
  assert.equal(sandbox.healthKey(opts), baseHealth, 'restored signals return to the base key');
  perf.ltRing = [{ t: 999000, ms: 120 }, { t: 999000, ms: 100 }]; perf.ltMax = 120;
  assert.equal(sandbox.healthKey(opts), baseHealth, 'two long tasks below the count threshold do not change the key');
  perf.ltRing.push({ t: 999000, ms: 100 });
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'three long tasks with a 100 ms max trigger frame-stalls and change the key');
  assert.match(sandbox.healthKey(opts), /doc=frame-stalls\|warn\|/);
  perf.ltMax = 99;
  assert.equal(sandbox.healthKey(opts), baseHealth, 'three long tasks below the 100 ms max threshold keep the base key');
  perf.ltMax = 120; perf.ltRing = [];
  assert.equal(sandbox.healthKey(opts), baseHealth);

  // blockedUntil changes the doctor verdict while active and returns to base at the boundary.
  F.bubblePrev = { blockedUntil: t + 5000 };
  const blockedKey = sandbox.healthKey(opts);
  assert.match(blockedKey, /doc=nearby-player\|warn\|/, 'an active blockedUntil reports nearby-player');
  assert.notEqual(blockedKey, baseHealth, 'an active blockedUntil changes the health key');
  F.bubblePrev = { blockedUntil: t };
  assert.equal(sandbox.healthKey(opts), baseHealth, 'blockedUntil at the boundary no longer blocks');
  F.bubblePrev = null;

  // pauseReason and pauseMs are part of the display-relevant facts.
  const pauseA = sandbox.healthKey({ phase: 'paused', pauseReason: 'no-catch', pauseMs: 0 });
  const pauseB = sandbox.healthKey({ phase: 'paused', pauseReason: 'cast-stall', pauseMs: 0 });
  assert.notEqual(pauseA, pauseB, 'a changed opts.pauseReason changes the health key');
  F.startedAt = 900000; F.lastBubbleAt = 960000; F.geoAt = null;
  const noCredit = sandbox.healthKey({ phase: 'paused', pauseReason: 'no-catch', pauseMs: 0 });
  const credited = sandbox.healthKey({ phase: 'paused', pauseReason: 'no-catch', pauseMs: 15000 });
  assert.notEqual(credited, noCredit, 'a changed opts.pauseMs changes the credited silence and the health key');
  assert.match(noCredit, /ages=100,40,n,40/);
  assert.match(credited, /ages=100,40,n,25/);
  F.startedAt = 999000; F.lastBubbleAt = 999000; F.geoAt = 999000;
  assert.equal(sandbox.healthKey(opts), baseHealth);

  F.lastTickAt = 900000;
  assert.notEqual(sandbox.healthKey(opts), baseHealth, 'a changed doctor verdict changes the health key');
  F.lastTickAt = 999000;
  // Raw counters that cannot change the Perf row's displayed values keep the key.
  F.stats.pressAccepted = 10;
  F.stats.attempts = 9;
  F.stats.presses = 9;
  perf.n += 1;
  perf.gapsRev += 1;
  assert.equal(sandbox.perfKey(), basePerf, 'raw press/attempt counters and frame revisions that do not change displayed text keep the perf key');
  F.stats.pressAccepted = 2;
  F.stats.attempts = 2;
  F.stats.presses = 2;
  // A changed gap value changes the displayed fps/percentiles/worst and the key.
  const gap0 = perf.gaps[0];
  perf.gaps[0] = 30;
  assert.notEqual(sandbox.perfKey(), basePerf, 'a changed frame gap value changes the perf key');
  perf.gaps[0] = gap0;
  assert.equal(sandbox.perfKey(), basePerf);
  // Displayed accuracy values change the key; sub-display raw changes do not.
  F.stats.caught = 3;
  assert.notEqual(sandbox.perfKey(), basePerf, 'a changed caught count changes the perf key');
  F.stats.caught = 2;
  F.stats.pressVerdicts.observed.accepted = 1;
  assert.notEqual(sandbox.perfKey(), basePerf, 'a changed landed-press count changes the perf key');
  F.stats.pressVerdicts.observed.accepted = 2;
  F.widths.narrow.caught = 0;
  assert.notEqual(sandbox.perfKey(), basePerf, 'a changed narrow-dial count changes the perf key');
  F.widths.narrow.caught = 1;
  assert.equal(sandbox.perfKey(), basePerf);
  // Rates are keyed on the whole-ms value renderPerf displays, not tenths or uptime stamps.
  perf.startedAt = 990000;
  perf.snap = 124;
  const rateKey = sandbox.perfKey();
  perf.snap = 121;
  assert.equal(sandbox.perfKey(), rateKey, 'a sub-whole-ms rate change keeps the perf key');
  perf.snap = 130;
  assert.notEqual(sandbox.perfKey(), rateKey, 'a rounded whole-ms rate change changes the perf key');
  const runningRateKey = sandbox.perfKey();
  perf.stoppedAt = 997000;
  F.running = false;
  assert.notEqual(sandbox.perfKey(), runningRateKey, 'stopping shortens uptime and changes the displayed rounded rate');
});
