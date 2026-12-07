'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'autofish.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'panel.js'), 'utf8');
const HEALTH = fs.readFileSync(path.join(ROOT, 'src', 'detector-health.js'), 'utf8');
const DIAGNOSTICS = fs.readFileSync(path.join(ROOT, 'src', 'diagnostics.js'), 'utf8');
const BUILD = fs.readFileSync(path.join(ROOT, 'build-userscript.js'), 'utf8');

test('the health module is pure: no DOM, storage, timers or network', () => {
  for (const token of ['document', 'localStorage', 'sessionStorage', 'fetch(', 'XMLHttpRequest',
    'setInterval', 'setTimeout', 'requestAnimationFrame', 'performance.now']) {
    assert.ok(!HEALTH.includes(token), 'detector-health.js must not use ' + token);
  }
});

test('the build loads detector-health before the core consumes it', () => {
  const modules = BUILD.slice(BUILD.indexOf('CORE_MODULES'), BUILD.indexOf('const PARTS'));
  assert.match(modules, /'src\/detector-health\.js'/);
  assert.ok(modules.indexOf("'src/detector-health.js'") < modules.indexOf("'src/diagnostics.js'"));
});

test('detector health is read-only and never runs in the tick', () => {
  const start = PANEL.indexOf('function tickOnce(');
  const tick = PANEL.slice(start, PANEL.indexOf('function onVisible(', start));
  assert.ok(tick.length > 0);
  assert.ok(!tick.includes('detectorHealth'), 'tickOnce must not compute health');
  assert.ok(!tick.includes('detectorLine'), 'tickOnce must not paint the detector line');
  assert.match(PANEL, /function refreshDetectorHealth\(/);
  assert.match(PANEL, /function renderDetectorHealth\(/);
});

test('a health category transition queues exactly one paint', () => {
  const src = PANEL.slice(PANEL.indexOf('var detectorPaintKey'), PANEL.indexOf('function health()'));
  let t = 6000;
  let paints = 0;
  const health = {
    state: 'healthy',
    channels: {
      prompt: { state: 'ok' }, dial: { state: 'ok' }, card: { state: 'unknown' },
      readback: { state: 'ok' },
    },
    calibration: null,
  };
  const sandbox = {
    state: { phase: 'running' },
    Date: { now: () => t },
    detectorHealthNow: () => health,
    markPanelDirty: () => { paints++; },
  };
  vm.runInNewContext(src + '\nthis.refresh = refreshDetectorHealth;', sandbox);
  sandbox.refresh();
  assert.equal(paints, 1, 'the first observed category queues one paint');
  t = 7000;
  sandbox.refresh();
  assert.equal(paints, 1, 'the five-second gate does not repaint an unchanged category');
  health.state = 'degraded';
  t = 13000;
  sandbox.refresh();
  assert.equal(paints, 2, 'a category change queues exactly one new paint');
  sandbox.refresh();
  assert.equal(paints, 2, 'the same category at the same moment is not painted twice');
});

test('the detector predicates, seven-pixel pin and 45 s doctor boundary are untouched', () => {
  assert.match(CORE, /const GRN = \(c\) => \{\n    if \(c\[3\] <= 60\) return false;\n    const w = d2\(c, WEDGE_RGB\);\n    return w < 1100 && w \* 1\.8 < d2\(c, BASE_RGB\);/);
  assert.match(CORE, /const PIN = \(c\) => c\[3\] > 60 && c\[0\] > 185 && c\[1\] > 85 && c\[1\] < 165/);
  assert.match(CORE, /const RIM = \(c\) => c\[3\] > 60 && SA\(c\) <= 22 && LU\(c\) >= 158 && LU\(c\) <= 246/);
  assert.match(DIAGNOSTICS, /st\.runAgeMs != null && st\.runAgeMs >= 0 && st\.runAgeMs < 45000/);
});

test('calibration analysis adds no tune call and no persistent key', () => {
  const calibrate = CORE.slice(CORE.indexOf('F.calibrate = function'), CORE.indexOf('/* Wrap the finished detectors last'));
  assert.ok(calibrate.includes('paletteReport'));
  assert.match(calibrate, /if \(analysis\.status === 'ok' && !prior\) calibrationBaseline = analysis;/,
    'only a readable explicit calibration becomes the baseline');
  assert.ok(!calibrate.includes('F.tune'));
  assert.ok(!calibrate.includes('localStorage'));
  assert.ok(!calibrate.includes('fetch('));
  assert.ok(!CORE.includes('autofish:detector'));
});

test('the core exposes the read-only health entry point', () => {
  assert.match(CORE, /F\.detectorHealth = function \(opts\)/);
  assert.match(CORE, /const p = F\.perf\(\);/);
  assert.match(CORE, /const d = F\.doctor\(p\);/);
  assert.match(CORE, /detectorStats\.card\.parseFailStreak = 0/);
  assert.match(CORE, /calibrationBaseline = null;/);
  assert.match(CORE, /resetPerf\(\);\n    resetDetectorStats\(\);/);
  assert.match(CORE, /clearResultMissing\('stop'\);\n    resetDetectorStats\(\);/);
  assert.match(CORE, /prompt: Object\.assign\(\{\}, detectorStats\.prompt\)/);
  assert.match(CORE, /calibration: lastCalibration/);
  assert.match(CORE, /detector: \{ lastCalibration: lastCalibration \|\| null \}/);
});
