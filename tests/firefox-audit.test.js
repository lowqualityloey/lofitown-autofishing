'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const audit = require('../scripts/firefox-audit.js');

test('firefox-audit parses the documented probe, viewport and soak flags', () => {
  const probe = audit.parseArgs(['--url', 'ws://127.0.0.1:9229', '--state', '', '--mode', 'probe',
    '--seconds', '20', '--windows', '3', '--out', 'docs/perf/firefox-real-running.json']);
  assert.equal(probe.url, 'ws://127.0.0.1:9229');
  assert.equal(probe.state, '');
  assert.equal(probe.mode, 'probe');
  assert.equal(probe.seconds, 20);
  assert.equal(probe.windows, 3);
  const soak = audit.parseArgs(['--mode', 'soak', '--soak-minutes', '30', '--sample-seconds', '60',
    '--warmup-seconds', '300', '--viewport', '1459x954']);
  assert.equal(soak.mode, 'soak');
  assert.equal(soak.soakMinutes, 30);
  assert.equal(soak.sampleSeconds, 60);
  assert.equal(soak.warmupSeconds, 300);
  assert.deepEqual(soak.viewport, { width: 1459, height: 954 });
  assert.throws(() => audit.parseArgs(['--viewport', 'full']), /1459x954/);
  assert.throws(() => audit.parseArgs(['--mode', 'unknown']), /probe, fixed, or soak/);
});

test('firefox-audit resolves the WebDriver BiDi /session endpoint', () => {
  assert.equal(audit.resolveWs('ws://127.0.0.1:9229'), 'ws://127.0.0.1:9229/session');
  assert.equal(audit.resolveWs('ws://127.0.0.1:9229/'), 'ws://127.0.0.1:9229/session');
  assert.equal(audit.resolveWs('ws://127.0.0.1:9229/session'), 'ws://127.0.0.1:9229/session');
});

test('firefox-audit summary counts frames and windows separately', () => {
  const sample = {
    at: '2026-12-16T00:00:00.000Z',
    focus: true,
    visibility: 'visible',
    version: '3.9.117',
    doctor: { severity: 'ok', verdict: 'fishing' },
    guard: { tickErrors: 0 },
    perf: {
      snapshot: { cacheHits: 20, realReads: 3 },
      bubbleScan: { reasons: { cast: 4, reel: 0, box: 2, band: 1, alt: 0, anywhere: 0, miss: 1 } },
    },
    raf: { frames: 100, fps: 50, p50: 7, p95: 20, worst: 140, over33: 4, over50: 2, over120: 1 },
  };
  const summary = audit.summarize([sample, Object.assign({}, sample, {
    raf: { frames: 90, fps: 60, p50: 7, p95: 14, worst: 21, over33: 0, over50: 0, over120: 0 },
  })]);
  assert.equal(summary.windows, 2);
  assert.equal(summary.framesTotal, 190);
  assert.equal(summary.framesOver33ms, 4, 'frame counts are summed, not window counts');
  assert.equal(summary.framesOver120ms, 1);
  assert.equal(summary.windowsWorstOver33ms, 1, 'one window had a worst frame above 33 ms');
  assert.equal(summary.windowsWorstOver120ms, 1);
  assert.equal(summary.tickErrorsMax, 0);
  assert.equal(summary.highSeverityDoctor, 0);
  assert.equal(summary.rows[0].snapshotCacheHits, 20);
  assert.equal(summary.rows[0].bubbleReasons.cast, 4);
});
