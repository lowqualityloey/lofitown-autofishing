'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const evidence = require('../scripts/live-evidence.js');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'live-evidence.js');
// The stub page reports the version of the build under test, so a version bump cannot break it.
const PKG_VERSION = require('../package.json').version;
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const NOTE = 'Part of the art at the game-view edge was cut; the card frame is complete.';
const STUB_SERVER_MODE = process.argv.includes('--stub-server');
const runTest = STUB_SERVER_MODE ? () => {} : test;

function runCli(args, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

// ---------------------------------------------------------------------------
// Minimal CDP stub: HTTP /json/version + WebSocket CDP responses.

function wsAccept(key) {
  return crypto.createHash('sha1').update(String(key) + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}

function wsFrame(payload, opcode = 1) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  let header;
  if (body.length < 126) {
    header = Buffer.from([0x80 | opcode, body.length]);
  } else if (body.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(body.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(body.length), 2);
  }
  return Buffer.concat([header, body]);
}

function readWsFrame(buf) {
  if (buf.length < 2) return null;
  const b0 = buf[0], b1 = buf[1];
  const fin = !!(b0 & 0x80), opcode = b0 & 0x0f;
  const masked = !!(b1 & 0x80);
  let len = b1 & 0x7f;
  let off = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); off = 4; }
  else if (len === 127) {
    if (buf.length < 10) return null;
    const big = buf.readBigUInt64BE(2);
    if (big > BigInt(64 * 1024 * 1024)) throw new Error('stub WebSocket frame too large');
    len = Number(big); off = 10;
  }
  let mask = null;
  if (masked) { if (buf.length < off + 4) return null; mask = buf.subarray(off, off + 4); off += 4; }
  if (buf.length < off + len) return null;
  const payload = Buffer.from(buf.subarray(off, off + len));
  if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
  return { fin, opcode, payload, total: off + len };
}

function newStubState() {
  return {
    version: PKG_VERSION,
    panelMounted: true,
    panelPhase: 'running',
    running: true,
    paused: false,
    startedAt: 1797473489438,
    diagExpanded: false,
    calls: 4,
    failControlInject: false,
    failControlWindow: false,
    live: {
      startedAt: 1797473489438, phase: 'running', mode: 'flow', minutes: 10, fishingMs: 600000,
      catches: 12, catchCount: 12, todayMs: 1800000, pauseReason: null, tabId: 'tab-stub', returnSpot: 'vivid-swamp-marlins-rear', at: Date.now()
    }
  };
}

function statusObj(state) {
  return {
    running: state.running, paused: state.paused, catchCount: state.running ? 12 : 0, flow: false, phase: null,
    pauseReason: null, stopReason: null, resultMissing: false, stalled: false,
    travel: { spot: 'vivid-swamp-marlins-rear', label: 'Vivid Swamp seat', phase: 'done', reason: null, elapsedMs: 36022, actions: 16, lastAction: 'done' },
    gift: { stage: null, revealTapped: 0, ignored: null, events: [] },
    accuracy: { caught: state.running ? 12 : 0, attempts: state.running ? 14 : 0 }, todayMs: state.running ? 1800000 : 0,
    fishingMs: state.running ? 600000 : 0
  };
}

function guardObj() {
  return { lastTickAt: Date.now(), tickErrors: 0, lastTickError: '', zombieRevives: 0, lastBlindReload: null };
}

function travelObj() {
  return { spot: 'vivid-swamp-marlins-rear', label: 'Vivid Swamp seat', phase: 'done', reason: null, elapsedMs: 36022, actions: 16, lastAction: 'done' };
}

function exportDiagObj() {
  return {
    guard: guardObj(), blind: { phase: 'running', pauseReason: null, silenceMs: null, warning: false },
    stall: null, gift: null, travel: travelObj(), blindReload: null, pipActive: false, pipSlow: false
  };
}

function tickPerfObj(calls, paints, skips) {
  return {
    calls, p50: 1.1, p95: 3.1, worst: 3.4, last: 1.2, paints, skips, ring: [3.4, 1.1, 1.2],
    phases: {
      focus: { totalMs: 0.2, avgMs: 0.01, share: 0.002 }, heal: { totalMs: 0.2, avgMs: 0.01, share: 0.002 },
      status: { totalMs: 1.2, avgMs: 0.06, share: 0.012 }, dispatch: { totalMs: 1.2, avgMs: 0.06, share: 0.012 },
      stall: { totalMs: 0.1, avgMs: 0.005, share: 0.001 }, diag: { totalMs: 0, avgMs: 0, share: 0 },
      heartbeat: { totalMs: 0.2, avgMs: 0.01, share: 0.002 }, render: { totalMs: 70, avgMs: 3.5, share: 0.92 }
    },
    renderPhases: {
      status: { totalMs: 1, avgPerPaintMs: 0.05 }, controls: { totalMs: 1, avgPerPaintMs: 0.05 },
      log: { totalMs: 1, avgPerPaintMs: 0.05 }, perf: { totalMs: 1, avgPerPaintMs: 0.05 },
      diag: { totalMs: 1, avgPerPaintMs: 0.05 }, receipt: { totalMs: 1, avgPerPaintMs: 0.05 },
      banner: { totalMs: 1, avgPerPaintMs: 0.05 }, layout: { totalMs: 1, avgPerPaintMs: 0.05 }
    }
  };
}

function perfObj() {
  return {
    fps: 140, frames: 1000, p50: 7, p95: 11, worst: 30, uptimeMs: 600000,
    rates: {
      snapshot: { callsPerSec: 20, msPerCall: 0.8, msPerSec: 16, share: 0.02 },
      findBubble: { callsPerSec: 15, msPerCall: 0.5, msPerSec: 7.5, share: 0.01 },
      lockDial: { callsPerSec: 7, msPerCall: 2, msPerSec: 14, share: 0.02 },
      sample: { callsPerSec: 12, msPerCall: 1.5, msPerSec: 18, share: 0.02 },
      findCatch: { callsPerSec: 9, msPerCall: 0.2, msPerSec: 1.8, share: 0.002 }
    },
    snapshot: { gl: 5000, canvas2d: 0, cacheHits: 10000, realReads: 5000 },
    snapshotPhases: {
      samples: 1000, draw: { ms: 100, msPerCall: 0.1 }, upload: { ms: 100, msPerCall: 0.1 },
      read: { ms: 2000, msPerCall: 2 }, compare: { ms: 1, msPerCall: 0 }
    },
    readback: {
      calls: 5000, gl: 5000, canvas2d: 0, mb: 1000, allocMB: 0, allocMBPerSec: 0, bufferMB: 2.6, readScale: 1,
      detector: { w: 1170, h: 874 }, health: { ui: { path: 'gl', reason: null }, snapshot: { path: 'gl', reason: null } }
    },
    bubbleScan: {
      finds: 500, snapshotCalls: 400, bandHits: 0, bandMisses: 300, rotations: 250, fallbackGated: 50,
      throttleExits: 25, pixelReuse: 100, checkedScans: 400, altProbes: 20, altDenseRejects: 18, gateHits: 6, boxMisses: 2,
      reasons: { cast: 50, reel: 30, box: 0, band: 0, alt: 0, anywhere: 0, miss: 400 }
    },
    lockPhases: {
      memoTries: 140, memo: { ms: 0, msPerCall: 0, pct: 0, hits: 0, skipped: 140, cold: 140 },
      grab: { ms: 210, msPerCall: 1.5, pct: 75 }, mask: { ms: 14, msPerCall: 0.1, pct: 5 },
      scan: { ms: 42, msPerCall: 0.3, pct: 15 }, refine: { ms: 14, msPerCall: 0.1, pct: 5 }
    },
    scanCompiled: true
  };
}

function panelStateObj(state) {
  return { phase: state.panelPhase, mode: 'flow', startedAt: state.startedAt, banner: null, bannerTone: null };
}

function missionsObj() {
  return {
    daily: { scope: 'daily', countdown: '10h', count: 3, missions: [{ objective: 'Catch 5 fish', progress: 5, complete: true, reward: 100 }] },
    weekly: null
  };
}

function claimObj() { return { pref: false, lastPass: null, log: [] }; }

function trophiesObj() {
  return {
    available: true, exists: true, count: 2,
    records: [
      {
        id: '1797470000000:real1', at: 1797470000000, profile: 'default', species: 'Oh Boy Thats A Big Bass', rarity: 'Epic',
        quality: 100, weight: 42.5, value: 1000, shiny: false, golden: false, captureClipped: false, captureArtClipped: true,
        captureFallback: false, captureMeta: { encoded: 376, output: 376, clipped: false, artClipped: true, crop: { x: 0, y: 0, w: 376, h: 540 } },
        captureError: null, keep: true, blobBytes: 12345, blobType: 'image/png', blobSha256: 'a'.repeat(64)
      },
      {
        id: '1797470000001:real2', at: 1797470000001, profile: 'default', species: 'Pinecone Fish', rarity: 'Rare',
        quality: 100, weight: 12.1, value: 400, shiny: true, golden: false, captureClipped: false, captureArtClipped: false,
        captureFallback: false, captureMeta: { encoded: 376, output: 376, clipped: false, artClipped: false, crop: { x: 0, y: 0, w: 376, h: 540 } },
        captureError: null, keep: false, blobBytes: 23456, blobType: 'image/png', blobSha256: 'b'.repeat(64)
      }
    ]
  };
}

function prefsObj() { return { continueAfterReload: 'ask', autoRecover: true, focusMode: false, mode: 'flow' }; }

function storageMap() {
  return {
    'autofish.prefs': JSON.stringify(prefsObj()),
    'autofish:budget:v1:default': JSON.stringify({ startedAt: 1797473489438, todayMs: 1800000 }),
    'autofish:repair-breaker:v1': JSON.stringify({ why: 'detector-blind', at: Date.now() }),
    'autofish.reload-guard:v1': JSON.stringify([Date.now() - 1000])
  };
}

function snapshotPage(state) {
  return {
    at: new Date().toISOString(), href: 'https://app.lofi.town/?stub=1', title: 'lofi.town', userAgent: 'StubChrome/155',
    version: state.version, viewport: { w: 1170, h: 874, dpr: 1 }, focus: true, visibility: 'visible',
    navType: 'reload', discarded: false, panelMounted: state.panelMounted, overlay: 0,
    canvases: [{ w: 1170, h: 874, cssW: 1170, cssH: 874 }, { w: 1170, h: 874, cssW: 1170, cssH: 874 }],
    status: statusObj(state), doctor: { verdict: 'fishing', severity: 'ok', findings: [] }, perf: perfObj(),
    tickPerf: tickPerfObj(state.calls || 4, 10, 3), guard: guardObj(), panelState: panelStateObj(state),
    healthState: { state: 'waiting', reason: 'waiting-bite', severity: 'ok', raw: {} }, exportDiag: exportDiagObj(),
    prefs: prefsObj(), live: state.live, storage: storageMap(), sessionStorage: { 'autofish.reloads.v1': '[]' },
    log: { overview: { species: 135, total: 232, percent: 58 }, rows: [], source: 'game-cache' },
    species: { source: 'game-cache', completion: { seen: 135, total: 232, percent: 58 } },
    lastExternalReload: { at: Date.now(), navType: 'reload', discarded: false, owned: true, resumed: true, reason: 'resumed' },
    lastBlindReload: null, lastReceipt: { startedAt: state.startedAt, caught: 12 }, receiptsCount: 3, travel: travelObj(),
    trophyFit: { scale: 1, natural: { w: 376, h: 540 }, stage: { w: 517.4, h: 646.8 } },
    trophyLayout: {
      open: false, lightbox: false, stage: { x: 326, y: 113, w: 517.4, h: 646.8 },
      shot: { x: 428, y: 194.5, w: 314, h: 393 }, img: { x: 428, y: 194.5, w: 314, h: 393 }
    },
    missions: missionsObj(), claim: claimObj(),
    runSummary: {
      version: state.version, profile: 'default', run: { attempts: 14, caught: 12 }, opts: {}, doctor: { verdict: 'fishing' },
      guard: guardObj(), blind: { phase: 'running', pauseReason: null, silenceMs: null, warning: false }, diagError: null,
      travel: travelObj(), presses: { total: 14 }, prediction: { total: 14 }, missions: missionsObj(), claim: claimObj(),
      pipActive: false, pipSlow: false, attemptsCount: 14, pressLogCount: 14
    },
    trophies: trophiesObj()
  };
}

function screenshotPage(state) {
  const s = snapshotPage(state);
  return {
    at: s.at, href: s.href, title: s.title, userAgent: s.userAgent, version: s.version, viewport: s.viewport,
    focus: s.focus, visibility: s.visibility, navType: s.navType, discarded: s.discarded, panelMounted: s.panelMounted,
    overlay: s.overlay, status: s.status, guard: s.guard, panelState: s.panelState, exportDiag: s.exportDiag, live: s.live
  };
}

function a2Window(state) {
  const now = new Date().toISOString();
  return {
    wall: now, capturedAt: now, ticksElapsedMs: 20000, version: state.version,
    viewport: { w: 1170, h: 874, dpr: 1 }, preFocus: { focus: true, visibility: 'visible' },
    focus: true, visibility: 'visible', guard: guardObj(), exportDiag: exportDiagObj(), status: statusObj(state),
    panelState: panelStateObj(state), live: state.live, healthState: { state: 'waiting', reason: 'waiting-bite', severity: 'ok' },
    overlay: 0, canvases: [{ w: 1170, h: 874, cssW: 1170, cssH: 874 }], tickPerf: tickPerfObj(20, 20, 0),
    monitor: { pollCount: 200, focusFalsePolls: 0, focusLostDuring: 0, visibilityBadPolls: 0, events: [] }
  };
}

function a3Window(state) {
  const now = new Date().toISOString();
  const control = state.version === '3.9.93';
  const perf = perfObj();
  const before = perfObj();
  before.snapshotPhases = control
    ? { samples: 900, draw: { ms: 50, msPerCall: 0.05 }, upload: { ms: 50, msPerCall: 0.05 }, read: { ms: 900, msPerCall: 1 }, compare: { ms: 1, msPerCall: 0 } }
    : { samples: 900, draw: { ms: 70, msPerCall: 0.07 }, upload: { ms: 70, msPerCall: 0.07 }, read: { ms: 1460, msPerCall: 1.6 }, compare: { ms: 1, msPerCall: 0 } };
  if (control) {
    before.snapshot = { gl: 34, canvas2d: 0 };
    perf.snapshot = { gl: 399, canvas2d: 0 };
    before.readback = Object.assign({}, perf.readback, { calls: 57, gl: 57 });
  }
  const promptBase = { method: 'game FishingManager CAST!/REEL! sprite visible vs first non-null findBubble return', episodes: 2, detected: 2, missed: 0, missedPromptRate: 0 };
  return {
    wall: now, capturedAt: now, seconds: 20, version: state.version, viewport: { w: 1170, h: 874, dpr: 1 },
    preFocus: { focus: true, visibility: 'visible' }, focus: true, visibility: 'visible',
    focusMonitor: { pollCount: 200, focusFalsePolls: 0, refocusCount: 0, visibilityBadPolls: 0, events: [] },
    table: {
      findBubble: { calls: control ? 300 : 200, ms: control ? 300 : 100, callsPerSec: control ? 15 : 10, msPerCall: control ? 1 : 0.5, msPerSec: control ? 15 : 5, share: 0.02, worstMs: 2 },
      findCatch: { calls: 180, ms: 36, callsPerSec: 9, msPerCall: 0.2, msPerSec: 1.8, share: 0.002, worstMs: 0.5 },
      lockDial: { calls: 140, ms: 280, callsPerSec: 7, msPerCall: 2, msPerSec: 14, share: 0.02, worstMs: 5 },
      sample: { calls: 240, ms: 360, callsPerSec: 12, msPerCall: 1.5, msPerSec: 18, share: 0.02, worstMs: 4 }
    },
    raf: { frames: 2800, fps: 140, p50: 7, p95: control ? 12 : 11, worst: 30, over33: 0, over50: 0, over120: 0 },
    perfBefore: before, perfAfter: perf, snapshot: perf.snapshot, snapshotPhases: perf.snapshotPhases,
    readback: perf.readback, bubbleScan: perf.bubbleScan,
    snapshotDelta: control ? null : { cacheHits: 200, realReads: 50 },
    bubbleScanDelta: control ? null : { finds: 120, snapshotCalls: 100, throttleExits: 5, pixelReuse: 20, checkedScans: 100, altProbes: 6, altDenseRejects: 6, gateHits: 3, boxMisses: 1, reasons: { cast: 10, reel: 5, box: 0, band: 0, alt: 0, anywhere: 0, miss: 100 }, cacheHits: 200, realReads: 50 },
    readbackDelta: { calls: 80, gl: 80, canvas2d: 0 },
    pixelReadbacksPerSec: control ? { fullRes: 4, snapshot: null, total: null } : { fullRes: 4, snapshot: 2.5, total: 6.5 },
    promptDetection: Object.assign(promptBase, control
      ? { latencyMs: { samples: 2, p50: 16, p95: 28, worst: 28 }, latencySamplesMs: [16, 28] }
      : { latencyMs: { samples: 2, p50: 12, p95: 24, worst: 24 }, latencySamplesMs: [12, 24] }),
    perfRates: perf.rates, status: statusObj(state), panelState: panelStateObj(state), guard: guardObj(),
    exportDiag: control ? null : exportDiagObj(), panelPipActive: false,
    live: state.live, overlay: 0, canvases: [{ w: 1170, h: 874, cssW: 1170, cssH: 874 }]
  };
}

function stubProfile() {
  const nodes = [
    { id: 1, callFrame: { functionName: '(root)', url: '' }, hitCount: 0 },
    { id: 2, callFrame: { functionName: 'F.findBubble', url: 'chrome-extension://stub/userscript.html?name=lofi.town-AutoFish.user.js' }, hitCount: 60 },
    { id: 3, callFrame: { functionName: 'readPixels', url: '' }, hitCount: 30 },
    { id: 4, callFrame: { functionName: 'gameTick', url: 'https://app.lofi.town/chunk.js' }, hitCount: 2910 }
  ];
  const samples = [], timeDeltas = [];
  for (let i = 0; i < 3000; i++) { samples.push(i < 60 ? 2 : i < 90 ? 3 : 4); timeDeltas.push(20000); }
  return { nodes, startTime: 0, endTime: 60000000, samples, timeDeltas };
}

function panelTree(state) {
  const info = new Map();
  const attrs = (obj) => Object.entries(obj).flatMap(([k, v]) => [k, String(v)]);
  const text = (id, value) => ({ nodeId: id, nodeType: 3, nodeName: '#text', nodeValue: value, children: [] });
  const el = (id, tag, attrObj, children, meta) => {
    if (meta) info.set(id, meta);
    return { nodeId: id, nodeType: 1, nodeName: tag.toUpperCase(), localName: tag, attributes: attrs(attrObj), children: children || [] };
  };
  const base = (tag, cls, meta = {}) => Object.assign({
    tag, cls, text: '', title: null, ariaLabel: null, ariaExpanded: null, role: null, hidden: false, disabled: false,
    value: null, options: null, animationName: 'none', backgroundPosition: '0% 0px', backgroundSize: 'auto',
    naturalWidth: null, naturalHeight: null, rect: { x: 10, y: 10, w: 100, h: 20 }
  }, meta);
  const children = [
    el(10, 'div', { class: 'banner', role: 'status' }, [text(11, 'stub banner')], base('DIV', 'banner', { text: 'stub banner', role: 'status', rect: { x: 10, y: 10, w: 240, h: 28 } })),
    el(20, 'div', { class: 'inline-prompt hide' }, [
      el(21, 'div', { class: 'inline-prompt-msg' }, [text(22, 'Flow was interrupted by a reload with 10 min and 12 catches. Continue where it left off, or start a fresh run?')],
        base('DIV', 'inline-prompt-msg', { hidden: true, text: 'Flow was interrupted by a reload with 10 min and 12 catches. Continue where it left off, or start a fresh run?' })),
      el(23, 'button', { class: 'inline-prompt-btn ok', role: 'button' }, [text(24, 'Continue Flow')],
        base('BUTTON', 'inline-prompt-btn ok', { hidden: true, text: 'Continue Flow', role: 'button' })),
      el(25, 'button', { class: 'inline-prompt-btn', role: 'button' }, [text(26, 'Start fresh')],
        base('BUTTON', 'inline-prompt-btn', { hidden: true, text: 'Start fresh', role: 'button' })),
      el(27, 'div', { class: 'inline-prompt-acts' }, [], base('DIV', 'inline-prompt-acts', { hidden: true }))
    ], base('DIV', 'inline-prompt hide', { hidden: true, text: 'Flow was interrupted by a reload with 10 min and 12 catches. Continue where it left off, or start a fresh run? Continue Flow Start fresh' })),
    el(30, 'div', { class: 'perfbox', role: 'button', 'aria-expanded': state.diagExpanded ? 'true' : 'false' }, [text(31, 'No frames measured yet')],
      base('DIV', 'perfbox', { role: 'button', text: 'No frames measured yet', ariaExpanded: state.diagExpanded ? 'true' : 'false', rect: { x: 10, y: 50, w: 240, h: 40 } })),
    el(40, 'span', { class: 'trophy-badge', title: NOTE }, [text(41, 'Art trimmed')],
      base('SPAN', 'trophy-badge', { text: 'Art trimmed', title: NOTE, rect: { x: 20, y: 100, w: 70, h: 16 } })),
    el(50, 'div', { class: 'trophy-lb-clipped-note' }, [text(51, NOTE)],
      base('DIV', 'trophy-lb-clipped-note', { text: NOTE, rect: { x: 400, y: 600, w: 360, h: 18 } })),
    el(60, 'span', { class: 'trophy-star' }, [text(61, '')],
      base('SPAN', 'trophy-star', { animationName: 'trophy-star-twinkle', backgroundPosition: '-20px 0px', backgroundSize: '700% 100%', rect: { x: 450, y: 220, w: 20, h: 20 } })),
    el(70, 'img', { class: 'trophy-lb-img', alt: 'Oh Boy Thats A Big Bass catch card' }, [],
      base('IMG', 'trophy-lb-img', { naturalWidth: 376, naturalHeight: 540, rect: { x: 428, y: 194.5, w: 314, h: 393 } })),
    el(80, 'button', { class: 'trophy-lb-download', 'aria-label': 'Download this trophy card’s full art as a PNG' }, [text(81, 'Download art')],
      base('BUTTON', 'trophy-lb-download', { text: 'Download art', ariaLabel: 'Download this trophy card’s full art as a PNG', rect: { x: 500, y: 605, w: 90, h: 28 } })),
    el(90, 'button', { class: 'trophy-lb-close', 'aria-label': 'Close trophy preview' }, [text(91, 'Close')],
      base('BUTTON', 'trophy-lb-close', { text: 'Close', ariaLabel: 'Close trophy preview', rect: { x: 600, y: 605, w: 60, h: 28 } })),
    el(100, 'select', { class: 'sel', 'aria-label': 'Continue after reload' }, [],
      base('SELECT', 'sel', {
        value: 'ask', ariaLabel: 'Continue after reload', rect: { x: 10, y: 670, w: 200, h: 24 },
        options: [
          { value: 'off', text: 'Off — end the run', selected: false },
          { value: 'ask', text: 'Ask — offer the run back', selected: true },
          { value: 'auto', text: 'Auto — continue at once', selected: false }
        ]
      }))
  ];
  const shadow = { nodeId: 2, nodeType: 11, nodeName: '#document-fragment', children };
  const host = { nodeId: 1, nodeType: 1, nodeName: 'DIV', attributes: attrs({ id: 'autofish-panel', class: 'af-panel' }), children: [], shadowRoots: [shadow] };
  return { host, info };
}

function axTree() {
  return {
    nodes: [
      { nodeId: 1, ignored: false, role: { value: 'button' }, name: { value: 'Continue Flow' }, backendDOMNodeId: 23 },
      { nodeId: 2, ignored: false, role: { value: 'button' }, name: { value: 'Download art' }, description: { value: 'Download this trophy card’s full art as a PNG' } },
      { nodeId: 3, ignored: false, role: { value: 'heading' }, name: { value: 'Trophy catch card preview' } },
      { nodeId: 4, ignored: false, role: { value: 'StaticText' }, name: { value: NOTE } },
      { nodeId: 5, ignored: true, role: { value: 'none' }, name: { value: '' } }
    ]
  };
}

function handleEvaluate(s, state) {
  // Full candidate/user-script injection sources can contain panel code and strings
  // that collide with the smaller evaluate handlers, so detect them first.
  const injected = s.match(/const F = \{ version: ['"]([^'"]+)['"] \}/);
  if (injected && s.length > 1000) {
    if (injected[1] === '3.9.93' && state.failControlInject) {
      state.failControlInject = false;
      return { exceptionDetails: { text: 'stub control injection failure' } };
    }
    state.version = injected[1]; state.panelMounted = true; state.panelPhase = 'running'; state.running = true; state.paused = false; state.calls = 4;
    return { result: { type: 'undefined' } };
  }
  // Snapshot body owns readTrophies(); check before the generic bodies.
  if (s.includes('async function readTrophies()') && s.includes('runSummary: exportRun')) {
    return { result: { type: 'string', value: JSON.stringify(snapshotPage(state)) } };
  }
  if (s.includes('const out = {') && s.includes('return window.__fish.status();')) {
    return { result: { type: 'string', value: JSON.stringify(screenshotPage(state)) } };
  }
  if (s.includes("const rows = ['findBubble', 'findCatch', 'lockDial', 'sample'];")) {
    if (state.failControlWindow && state.version === '3.9.93') {
      return { exceptionDetails: { text: 'stub control window failure' } };
    }
    return { result: { type: 'string', value: JSON.stringify(a3Window(state)) } };
  }
  if (s.includes('focusLostDuring') && s.includes('tickPerf: tp')) {
    return { result: { type: 'string', value: JSON.stringify(a2Window(state)) } };
  }
  if (s.includes('timeout waiting for idle ticks')) {
    const m = s.match(/const target = (\d+);/);
    const target = m ? Number(m[1]) : 6;
    const body = {
      at: new Date().toISOString(), tickPerf: tickPerfObj(target, 10, 5), panelState: { phase: 'idle', mode: 'flow', startedAt: null, banner: null, bannerTone: null },
      guard: guardObj(), focus: true, visibility: 'visible', overlay: 0
    };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  if (s.includes('const tp = P.tickPerf ? P.tickPerf() : null;')) {
    const body = {
      at: new Date().toISOString(), version: state.version, status: Object.assign(statusObj(state), { running: false, paused: false, catchCount: 0 }),
      panelState: { phase: 'idle', mode: 'flow', startedAt: null, banner: null, bannerTone: null },
      tickPerf: tickPerfObj(4, 10, 3), focus: true, visibility: 'visible', guard: guardObj(), overlay: 0,
      viewport: { w: 1170, h: 874, dpr: 1 }, live: null
    };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  if (s.includes('const ps = P && P.state ?') && s.includes('const st = F && F.status ?')) {
    const body = {
      at: new Date().toISOString(), focus: true, visibility: 'visible', navType: 'reload', discarded: false,
      panelMounted: state.panelMounted, overlay: 0, status: statusObj(state), panelState: panelStateObj(state),
      guard: guardObj(), health: { state: 'waiting', reason: 'waiting-bite', severity: 'ok' }, live: state.live
    };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  if (s.includes('browseros-agent-overlay') && s.includes('__afEvidenceOverlayObserver')) {
    const disconnected = s.includes('obs.disconnect');
    return { result: { type: 'string', value: JSON.stringify(disconnected ? { disconnected: false, overlay: 0 } : { before: 0, after: 0, installed: false }) } };
  }
  if (s.includes('JSON.stringify({focus:document.hasFocus(),visibility:document.visibilityState})')) {
    return { result: { type: 'string', value: JSON.stringify({ focus: true, visibility: 'visible' }) } };
  }
  if (s.includes('JSON.stringify(window.__panel.state ? window.__panel.state() : null)')) {
    return { result: { type: 'string', value: JSON.stringify(panelStateObj(state)) } };
  }
  if (s.includes('mounted: !!(window.__panel && window.__panel.mounted),') && s.includes('calls: window.__panel && window.__panel.tickPerf')) {
    const body = { mounted: state.panelMounted, calls: state.calls, running: state.running, paused: state.paused, catchCount: state.running ? 12 : 0, startedAt: state.startedAt, phase: state.panelPhase };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  if (s.includes('catchCount: window.__fish && window.__fish.status ? window.__fish.status().catchCount : null,')) {
    const body = { catchCount: state.running ? 12 : 0, running: state.running, paused: state.paused, startedAt: state.startedAt };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  if (s.includes('calls:window.__panel.tickPerf().calls')) {
    return { result: { type: 'string', value: JSON.stringify({ calls: state.calls, focus: true, visibility: 'visible' }) } };
  }
  if (s.includes('window.__panel.tickPerf ? window.__panel.tickPerf().calls : null')) {
    return { result: { type: 'number', value: state.calls } };
  }
  if (s.includes("localStorage.getItem('autofish.live')") && s.includes('JSON.stringify((()=>{try{')) {
    return { result: { type: 'string', value: JSON.stringify(state.live) } };
  }
  if (s.includes('const before = { running: !!F.running') && s.includes('if (!F.running && typeof F.start')) {
    const body = {
      before: { running: false, paused: false, catchCount: 0 },
      started: { running: true, paused: false, catchCount: 0 },
      panelMounted: state.panelMounted, panelPhase: state.panelPhase
    };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  // injectDist's after-state and injectControlCore's after-state both begin with version,
  // but only injectDist includes startedAt; check it first.
  if (s.includes('startedAt: window.__panel.state ? window.__panel.state().startedAt : null,')) {
    const body = {
      version: state.version, mounted: state.panelMounted, running: state.running, paused: state.paused, startedAt: state.startedAt,
      live: state.live, status: statusObj(state), panelState: panelStateObj(state), guard: guardObj()
    };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  if (s.includes('version: window.__fish.version,') && s.includes('running: !!(window.__fish.status && window.__fish.status().running),')) {
    const body = {
      version: state.version, running: state.running, paused: state.paused, catchCount: state.running ? 1 : 0,
      panelMounted: state.panelMounted, panelState: panelStateObj(state), live: state.live, guard: guardObj()
    };
    return { result: { type: 'string', value: JSON.stringify(body) } };
  }
  if (s.includes('window.__fish ? window.__fish.version : null')) {
    return { result: { type: 'string', value: state.version } };
  }
  if (s.startsWith('!!')) {
    if (s.includes('tickPerf().calls >= 2')) {
      state.calls = Math.max(state.calls, 2);
      return { result: { type: 'boolean', value: state.panelMounted && state.calls >= 2 } };
    }
    const versionMatch = s.match(/window\.__fish\.version === "([^"]+)"/);
    if (versionMatch) return { result: { type: 'boolean', value: state.version === versionMatch[1] } };
    if (s.includes('window.__fish.status().running')) return { result: { type: 'boolean', value: state.running } };
    if (s.includes('window.__panel && window.__panel.mounted')) return { result: { type: 'boolean', value: state.panelMounted } };
    return { result: { type: 'boolean', value: true } };
  }
  if (s.startsWith('window.__panelSrc = ')) return { result: { type: 'boolean', value: true } };
  if (s.includes('(0,eval)(window.__panelSrc)')) {
    state.panelMounted = true; state.panelPhase = 'running'; state.calls = 0; state.diagExpanded = false;
    return { result: { type: 'boolean', value: true } };
  }
  if (s.includes("autofish.reloads.v1") && s.includes('removeItem')) {
    return { result: { type: 'string', value: JSON.stringify({ key: 'autofish.reloads.v1', hadValue: true, cleared: true }) } };
  }
  if (s.includes('P.unmount') && s.includes('#autofish-panel')) {
    state.panelMounted = false; state.calls = 0; state.diagExpanded = false;
    return { result: { type: 'boolean', value: true } };
  }
  if (s.includes("document.querySelector('#autofish-panel')")) {
    return { result: { type: 'object', objectId: 'host' } };
  }
  throw new Error('stub unhandled Runtime.evaluate: ' + s.replace(/\s+/g, ' ').slice(0, 180));
}

function handleCallFunctionOn(params, tree, state) {
  const objectId = String(params.objectId || '');
  const fn = String(params.functionDeclaration || '');
  const id = objectId.startsWith('node-') ? Number(objectId.slice(5)) : null;
  const meta = id != null ? tree.info.get(id) : null;
  if (!meta) return { result: { type: 'undefined' } };
  if (fn.includes('getBoundingClientRect')) {
    const copy = Object.assign({}, meta);
    if (id === 30) { copy.ariaExpanded = state.diagExpanded ? 'true' : 'false'; copy.text = 'No frames measured yet'; }
    return { result: { type: 'object', value: copy } };
  }
  if (fn.includes('this.click()') && fn.includes('aria-expanded')) {
    const before = state.diagExpanded ? 'true' : 'false';
    state.diagExpanded = !state.diagExpanded;
    const after = state.diagExpanded ? 'true' : 'false';
    return { result: { type: 'object', value: { before, after, textBefore: 'Diagnostics stub', textAfter: 'Diagnostics stub expanded' } } };
  }
  if (fn.includes('this.click()')) {
    if (id === 23) { state.running = true; state.paused = false; state.panelPhase = 'running'; }
    return { result: { type: 'string', value: meta.text || '' } };
  }
  return { result: { type: 'undefined' } };
}

function handleCdp(msg, state) {
  const method = msg.method || '';
  const params = msg.params || {};
  switch (method) {
    case 'Target.getTargets':
      return { result: { targetInfos: [{ targetId: 'page-stub', type: 'page', url: 'https://app.lofi.town/?stub=1', title: 'lofi.town' }] } };
    case 'Target.attachToTarget': return { result: { sessionId: 'stub-session' } };
    case 'Target.detachFromTarget': return { result: {} };
    case 'Runtime.enable': case 'Page.enable': case 'DOM.enable': case 'Accessibility.enable':
    case 'Profiler.enable': case 'Profiler.disable': case 'Profiler.setSamplingInterval': case 'Profiler.start':
    case 'Page.bringToFront': case 'Emulation.setDeviceMetricsOverride': case 'Emulation.clearDeviceMetricsOverride':
      return { result: {} };
    case 'Runtime.evaluate': return { result: handleEvaluate(String(params.expression || ''), state) };
    case 'Page.captureScreenshot': return { result: { data: PNG_1X1 } };
    case 'Accessibility.getFullAXTree': return { result: axTree() };
    case 'DOM.describeNode': {
      const tree = panelTree(state);
      return { result: { node: tree.host } };
    }
    case 'DOM.resolveNode': {
      if (params.nodeId != null) {
        const tree = panelTree(state);
        if (!tree.info.has(Number(params.nodeId)) && params.nodeId !== 1) return { error: { code: -32000, message: 'stub node not found: ' + params.nodeId } };
        return { result: { object: { objectId: 'node-' + params.nodeId } } };
      }
      if (params.backendNodeId != null) return { result: { object: { objectId: 'node-23' } } };
      return { error: { code: -32000, message: 'stub resolveNode needs nodeId' } };
    }
    case 'Runtime.callFunctionOn': {
      const tree = panelTree(state);
      return { result: handleCallFunctionOn(params, tree, state) };
    }
    case 'Profiler.stop': return { result: { profile: stubProfile() } };
    default:
      return { error: { code: -32601, message: 'stub does not implement ' + method } };
  }
}

function startStub() {
  const state = newStubState();
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    if (req.url === '/json/version') {
      const port = server.address().port;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ Browser: 'StubCDP/1.0', webSocketDebuggerUrl: 'ws://127.0.0.1:' + port + '/devtools/browser/stub' }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('stub: not found');
  });
  server.on('upgrade', (req, socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    const key = req.headers['sec-websocket-key'];
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + wsAccept(key) + '\r\n\r\n');
    let buffer = Buffer.alloc(0);
    let fragments = [];
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        let frame;
        try { frame = readWsFrame(buffer); } catch (e) { socket.destroy(); return; }
        if (!frame) return;
        buffer = buffer.subarray(frame.total);
        if (frame.opcode === 8) { socket.end(); return; }
        if (frame.opcode === 9) { socket.write(wsFrame(frame.payload, 10)); continue; }
        if (frame.opcode === 1 || frame.opcode === 0) {
          fragments.push(frame.payload);
          if (!frame.fin) continue;
          const text = Buffer.concat(fragments).toString('utf8');
          fragments = [];
          let msg;
          try { msg = JSON.parse(text); } catch (e) { continue; }
          const handled = handleCdp(msg, state);
          const response = Object.assign({ id: msg.id }, msg.sessionId ? { sessionId: msg.sessionId } : {}, handled);
          try { socket.write(wsFrame(JSON.stringify(response))); } catch (e) {}
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        port, state, url: 'http://127.0.0.1:' + port,
        close: () => new Promise((done) => {
          for (const s of sockets) { try { s.destroy(); } catch (e) {} }
          server.close(() => done());
        })
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Unit tests for pure helpers.

runTest('live-evidence parses the documented W1/W2 flags and screenshot proof flag', () => {
  const snap = evidence.parseArgs(['snapshot', '--out', 'a.json', '--front', '--item', 'L-02', '--label', 'fresh', '--proves', 'Ask selected']);
  assert.equal(snap._[0], 'snapshot');
  assert.equal(snap.out, 'a.json');
  assert.equal(snap.front, true);
  assert.equal(snap.item, 'L-02');
  assert.equal(snap.proves, 'Ask selected');
  const a2 = evidence.parseArgs(['w1-a2', '--prefix', 'docs/perf/x', '--view', '1170x874', '--dpr', '1', '--ticks', '20', '--windows', '3', '--retries', '2']);
  assert.equal(a2.prefix, 'docs/perf/x');
  assert.equal(a2.view, '1170x874');
  assert.equal(a2.ticks, '20');
  assert.equal(a2.retries, '2');
  const a3 = evidence.parseArgs(['w1-a3', '--prefix', 'docs/perf/x', '--profile-seconds', '60', '--control-tag', 'v3.9.93']);
  assert.equal(a3.profileSeconds, '60');
  assert.equal(a3.controlTag, 'v3.9.93');
  const a3b = evidence.parseArgs(['w1-a3', '--min-windows', '2', '--max-windows', '6', '--min-episodes', '3', '--retries', '2']);
  assert.equal(a3b.minWindows, '2');
  assert.equal(a3b.maxWindows, '6');
  assert.equal(a3b.minEpisodes, '3');
  assert.equal(a3b.retries, '2');
  assert.throws(() => evidence.parseArgs(['snapshot', '--out']), /needs a value/);
});

runTest('live-evidence profile summary reports detector self-share and clean focus', async () => {
  const profile = {
    startTime: 0, endTime: 1000, samples: [1, 2, 3], timeDeltas: [600, 300, 100],
    nodes: [
      { id: 1, callFrame: { functionName: 'F.findBubble', url: 'chrome-extension://x/userscript.html?name=lofi.town-AutoFish.user.js' } },
      { id: 2, callFrame: { functionName: 'readPixels', url: '' } },
      { id: 3, callFrame: { functionName: 'gameTick', url: 'https://app.lofi.town/chunk.js' } }
    ]
  };
  const meta = {
    capturedAt: '2026-12-18T00:00:00.000Z', version: PKG_VERSION, build: null, url: 'https://app.lofi.town/', userAgent: 'test',
    viewport: { w: 1170, h: 874, dpr: 1 }, requestedSeconds: 60, elapsedWallMs: 60000,
    pre: { ok: true }, post: { ok: true }, rawProfileFile: 'raw.json', rawProfileBytes: 100,
    focusCheck: {
      before: { focus: true, visibility: 'visible' }, after: { focus: true, visibility: 'visible' },
      visibilityBefore: 'visible', visibilityAfter: 'visible', startFocusOk: true, endFocusOk: true,
      refocusCount: 0, focusFalsePolls: 0, visibilityBadPolls: 0, refocusEvents: []
    }
  };
  const summary = await evidence.summarizeProfile(profile, meta);
  assert.equal(summary.totalSelfMs, 1);
  assert.equal(summary.detectorReSelfMs, 0.9);
  assert.equal(summary.detectorReShareOfSamples, 0.9);
  assert.equal(summary.withinDetectorBudget15, false);
  assert.equal(summary.clean, true);
  assert.equal(summary.focusGapsZero, true);
  const lossy = await evidence.summarizeProfile(profile, Object.assign({}, meta, {
    focusCheck: Object.assign({}, meta.focusCheck, { refocusCount: 1, focusFalsePolls: 1 })
  }));
  assert.equal(lossy.clean, false);
  assert.equal(lossy.focusGapsZero, false);
});

runTest('live-evidence A3 window pickPerf keeps lockPhases, scanCompiled and uptimeMs', () => {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  const m = src.match(/const pickPerf = \(p\) => p \? \{[\s\S]*?\} : null;/);
  assert.ok(m, 'A3 window body contains pickPerf');
  const pickPerf = new Function('return (' + m[0].slice('const pickPerf = '.length).replace(/;$/, '') + ');')();
  const perf = {
    snapshot: { cacheHits: 1 }, snapshotPhases: { samples: 1 }, readback: { calls: 1 }, bubbleScan: { finds: 1 }, rates: { lockDial: {} },
    lockPhases: { memoTries: 4, grab: { ms: 2, msPerCall: 0.5, pct: 50 }, scan: { ms: 2, msPerCall: 0.5, pct: 50 } },
    scanCompiled: true, uptimeMs: 12345,
    fps: 140, p50: 7, p95: 12, worst: 30, frames: 99, longtasks: { total: 0 }
  };
  const picked = pickPerf(perf);
  assert.deepEqual(picked.lockPhases, perf.lockPhases);
  assert.equal(picked.scanCompiled, true);
  assert.equal(picked.uptimeMs, 12345);
  assert.equal('frames' in picked, false);
  assert.equal('longtasks' in picked, false);
  assert.equal(pickPerf(null), null);
});

runTest('live-evidence Option B helpers compute per-window ms/s, pool sides, and guard n/a counters', () => {
  const phases = (draw, upload, read) => ({ samples: 900, draw: { ms: draw }, upload: { ms: upload }, read: { ms: read }, compare: { ms: 1 } });
  const mk = (over = {}) => Object.assign({
    seconds: 20,
    table: { findBubble: { ms: 100, calls: 200 }, lockDial: { ms: 280 } },
    perfBefore: { snapshotPhases: phases(70, 70, 1460) },
    perfAfter: { snapshotPhases: phases(100, 100, 2000) },
    readbackDelta: { calls: 80, gl: 80, canvas2d: 0 },
    snapshotDelta: { cacheHits: 200, realReads: 50 },
    bubbleScanDelta: { finds: 10, cacheHits: 200, realReads: 50, reasons: { cast: 2 } },
    promptDetection: { episodes: 2, detected: 2, missed: 0, missedPromptRate: 0, latencySamplesMs: [12, 24] }
  }, over);
  // Candidate phases go 1601 -> 2201 ms (delta 600 ms = 30 ms/s); control 1001 -> 2201 (1200 ms = 60 ms/s).
  const candWin = mk();
  const ctrlWin = mk({
    table: { findBubble: { ms: 300, calls: 300 }, lockDial: { ms: 280 } },
    perfBefore: { snapshotPhases: phases(50, 50, 900) }, perfAfter: { snapshotPhases: phases(100, 100, 2000) },
    snapshotDelta: null, bubbleScanDelta: null,
    promptDetection: { episodes: 2, detected: 2, missed: 0, missedPromptRate: 0, latencySamplesMs: [16, 28] }
  });
  const m = evidence.a3WindowMetrics(candWin);
  assert.equal(m.findBubbleMsPerSec, 5);
  assert.equal(m.snapshotMsPerSec, 30);
  assert.equal(evidence.a3WindowMetrics(ctrlWin).snapshotMsPerSec, 60);
  const cand = evidence.poolA3Side([candWin, candWin]);
  const ctrl = evidence.poolA3Side([ctrlWin, ctrlWin]);
  assert.equal(cand.windows, 2);
  assert.equal(cand.seconds, 40);
  assert.equal(cand.findBubbleMsPerSec, 5);
  assert.equal(cand.findBubbleMsPerCall, 0.5);
  assert.equal(cand.snapshotMsPerSec, 30);
  assert.equal(cand.lockDialMsPerSec, 14);
  assert.deepEqual(cand.pixelReadbacksPerSec, { fullRes: 4, snapshot: 2.5, total: 6.5 });
  assert.deepEqual(ctrl.pixelReadbacksPerSec, { fullRes: 4, snapshot: null, total: null });
  assert.equal(ctrl.snapshotMsPerSec, 60);
  assert.equal(ctrl.bubbleScanRealReadsPerSec, null);
  assert.equal(cand.bubbleScanRealReadsPerSec, 2.5);
  assert.equal(cand.promptDetection.episodes, 4);
  assert.equal(cand.promptDetection.latencyMs.samples, 4);
  assert.equal(cand.promptDetection.latencyMs.p50, 12);
  assert.equal(cand.promptDetection.latencyMs.p95, 24);
  assert.equal(ctrl.promptDetection.latencyMs.p95, 28);
  assert.deepEqual(evidence.sumA3Delta([candWin, candWin], 'snapshotDelta'), { cacheHits: 400, realReads: 100 });
  assert.equal(evidence.sumA3Delta([ctrlWin, ctrlWin], 'snapshotDelta'), null);
  assert.deepEqual(evidence.sumA3Delta([candWin, candWin], 'bubbleScanDelta'), { finds: 20, cacheHits: 400, realReads: 100, reasons: { cast: 4 } });
  const chk = evidence.a3GateChecks(cand, ctrl, { minWindows: 2, minEpisodes: 3 });
  for (const key of ['gateLower40', 'gateFindBubbleMsPerSec40', 'gateSnapshotMsPerSec40', 'gateReadbacksNotHigher', 'gatePromptParity', 'gateQualityDemonstrated', 'gateMinWindowsPerSide', 'gateLockDialWithin20']) {
    assert.equal(chk[key], true, key);
  }
  const clone = (obj) => JSON.parse(JSON.stringify(obj));
  const lowEp = clone(cand); lowEp.promptDetection.episodes = 2;
  assert.equal(evidence.a3GateChecks(lowEp, ctrl, { minWindows: 2, minEpisodes: 3 }).gateQualityDemonstrated, false);
  assert.equal(evidence.a3GateChecks(lowEp, ctrl, { minWindows: 2, minEpisodes: 3 }).gatePromptParity, false);
  const notDemo = evidence.a3GateChecks(lowEp, ctrl, { minWindows: 2, minEpisodes: 3 });
  assert.equal(notDemo.gateQualityDemonstrated, false);
  // Floors cannot be lowered below 2 windows and 3 episodes per side.
  assert.equal(evidence.a3GateChecks(lowEp, ctrl, { minWindows: 2, minEpisodes: 1 }).gateQualityDemonstrated, false);
  const oneWin = evidence.poolA3Side([candWin]);
  assert.equal(evidence.a3GateChecks(oneWin, ctrl, { minWindows: 1, minEpisodes: 1 }).gateMinWindowsPerSide, false);
  const badMiss = clone(cand); badMiss.promptDetection.missedPromptRate = ctrl.promptDetection.missedPromptRate + 0.0201;
  assert.equal(evidence.a3GateChecks(badMiss, ctrl).gatePromptParity, false);
  const edgeMiss = clone(cand); edgeMiss.promptDetection.missedPromptRate = ctrl.promptDetection.missedPromptRate + 0.02;
  assert.equal(evidence.a3GateChecks(edgeMiss, ctrl).gatePromptParity, true);
  const badLat = clone(cand); badLat.promptDetection.latencyMs.p95 = ctrl.promptDetection.latencyMs.p95 + 90.01;
  assert.equal(evidence.a3GateChecks(badLat, ctrl).gatePromptParity, false);
  const edgeLat = clone(cand); edgeLat.promptDetection.latencyMs.p95 = ctrl.promptDetection.latencyMs.p95 + 90;
  assert.equal(evidence.a3GateChecks(edgeLat, ctrl).gatePromptParity, true);
  const slow = clone(cand); slow.findBubbleMsPerSec = 9.01;
  assert.equal(evidence.a3GateChecks(slow, ctrl).gateFindBubbleMsPerSec40, false);
  const snapSlow = clone(cand); snapSlow.snapshotMsPerSec = 36.01;
  assert.equal(evidence.a3GateChecks(snapSlow, ctrl).gateSnapshotMsPerSec40, false);
  const rbHigh = clone(cand); rbHigh.pixelReadbacksPerSec.fullRes = 4.01;
  assert.equal(evidence.a3GateChecks(rbHigh, ctrl).gateReadbacksNotHigher, false);
  const lockOff = clone(cand); lockOff.lockDialMsPerSec = 17;
  assert.equal(evidence.a3GateChecks(lockOff, ctrl).gateLockDialWithin20, false);
  const noPhases = evidence.poolA3Side([mk({ perfBefore: null, perfAfter: null })]);
  assert.equal(noPhases.snapshotMsPerSec, null);
  assert.equal(evidence.a3GateChecks(noPhases, ctrl).gateSnapshotMsPerSec40, false);
  const noReadbacks = evidence.poolA3Side([mk({ snapshotDelta: null })]);
  assert.deepEqual(noReadbacks.pixelReadbacksPerSec, { fullRes: 4, snapshot: null, total: null });
  const opts = { expectedVersion: PKG_VERSION, viewport: { w: 1170, h: 874, dpr: 1 }, liveStartAt: 1000 };
  const okWin = Object.assign(mk({}), {
    version: PKG_VERSION, preFocus: { focus: true, visibility: 'visible' }, focus: true, visibility: 'visible',
    focusMonitor: { focusFalsePolls: 0, visibilityBadPolls: 0 }, exportDiag: { pipActive: false },
    guard: { tickErrors: 0 }, overlay: 0, status: { running: true, paused: false }, viewport: { w: 1170, h: 874, dpr: 1 }, live: { startedAt: 1000 }
  });
  assert.deepEqual(evidence.a3WindowRejectReasons(okWin, opts), []);
  // Control v3.9.93 has no exportDiag; the panel PiP probe keeps the PiP-off check valid.
  assert.deepEqual(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { exportDiag: null, panelPipActive: false }), opts), []);
  assert.ok(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { exportDiag: null, panelPipActive: true }), opts).includes('pip-not-off'));
  assert.ok(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { exportDiag: null, panelPipActive: null }), opts).includes('pip-not-off'));
  assert.ok(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { focus: false }), opts).includes('focus-false-at-end'));
  assert.ok(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { live: { startedAt: 2 } }), opts).includes('live-run-changed'));
  assert.ok(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { status: { running: false, paused: false } }), opts).includes('run-not-running'));
  assert.ok(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { snapshotDelta: null }), { expectedVersion: PKG_VERSION }).includes('missing-snapshot-phases') === false);
  assert.ok(evidence.a3WindowRejectReasons(Object.assign({}, okWin, { perfBefore: null, perfAfter: null }), opts).includes('missing-snapshot-phases'));
});

runTest('live-evidence reads PNG dimensions and writes sha256sum -c format over PNGs only', () => {
  const head = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(1170, 16);
  head.writeUInt32BE(874, 20);
  assert.deepEqual(evidence.pngSize(head), { width: 1170, height: 874 });
  assert.deepEqual(evidence.pngSize(Buffer.from('nope')), { width: null, height: null });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'af-evidence-'));
  try {
    fs.writeFileSync(path.join(dir, 'b.png'), Buffer.from('b'));
    fs.writeFileSync(path.join(dir, 'a.png'), Buffer.from('a'));
    fs.writeFileSync(path.join(dir, 'sidecar.json'), '{}');
    const result = evidence.updateSha256Sums(dir);
    assert.equal(result.count, 2);
    const sums = fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trim().split('\n');
    assert.equal(sums.length, 2);
    assert.match(sums[0], /^[0-9a-f]{64}  a\.png$/);
    assert.match(sums[1], /^[0-9a-f]{64}  b\.png$/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// End-to-end CLI tests against the CDP stub.

async function withStub(fn) {
  const stub = await startStub();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'af-live-evidence-'));
  try { return await fn(stub, dir); }
  finally {
    await stub.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

runTest('live-evidence probe, snapshot, screenshot and watch run end to end against the CDP stub', async () => {
  await withStub(async (stub, dir) => {
    const probe = await runCli(['probe', '--cdp', stub.url]);
    assert.equal(probe.code, 0, probe.stderr);
    const probeOut = JSON.parse(probe.stdout);
    assert.equal(probeOut.version, PKG_VERSION);
    assert.equal(probeOut.panelMounted, true);
    assert.equal(probeOut.guardTickErrors, 0);

    const snapFile = path.join(dir, 'snap.json');
    const snap = await runCli(['snapshot', '--cdp', stub.url, '--front', '--item', 'L-10', '--label', 'art-trimmed', '--note', 'stub note', '--out', snapFile]);
    assert.equal(snap.code, 0, snap.stderr);
    const snapJson = JSON.parse(fs.readFileSync(snapFile, 'utf8'));
    for (const key of ['harness', 'capturedAt', 'build', 'version', 'viewport', 'focus', 'visibility', 'navType', 'discarded', 'panelMounted', 'overlay', 'status', 'doctor', 'perf', 'tickPerf', 'guard', 'panelState', 'banner', 'inlinePrompt', 'controls', 'healthState', 'exportDiag', 'prefs', 'live', 'storage', 'sessionStorage', 'log', 'species', 'lastExternalReload', 'lastBlindReload', 'lastReceipt', 'receiptsCount', 'travel', 'trophyFit', 'trophyLayout', 'missions', 'claim', 'runSummary', 'trophies', 'ui', 'ax', 'item', 'label', 'note', 'file']) {
      assert.ok(key in snapJson, 'snapshot missing ' + key);
    }
    assert.equal(snapJson.build.matches, true);
    assert.equal(snapJson.trophies.count, 2);
    assert.equal(snapJson.trophies.records[0].captureArtClipped, true);
    assert.equal(snapJson.ui.summary.billyOverlays, 0);
    assert.equal(snapJson.ui.summary.badges[0].text, 'Art trimmed');
    assert.equal(snapJson.ui.summary.clippedNotes[0].text, NOTE);
    assert.equal(snapJson.ui.summary.stars[0].animationName, 'trophy-star-twinkle');
    assert.equal(snapJson.ui.summary.images[0].naturalWidth, 376);
    assert.equal(snapJson.controls.selects[0].value, 'ask');
    assert.equal(snapJson.inlinePrompt, null);
    assert.equal(snapJson.banner.text, 'stub banner');

    const pngFile = path.join(dir, 'images', 'shot.png');
    const shot = await runCli(['screenshot', '--cdp', stub.url, '--item', 'L-10', '--label', 'viewer', '--proves', 'Art trimmed badge and note', '--out', pngFile]);
    assert.equal(shot.code, 0, shot.stderr);
    assert.ok(fs.existsSync(pngFile));
    const sidecar = JSON.parse(fs.readFileSync(pngFile.replace(/\.png$/, '.json'), 'utf8'));
    for (const key of ['file', 'basename', 'sha256', 'bytes', 'pngWidth', 'pngHeight', 'capturedAt', 'label', 'item', 'note', 'whatItProves', 'url', 'title', 'userAgent', 'version', 'build', 'viewport', 'dpr', 'focus', 'visibility', 'navType', 'discarded', 'panelMounted', 'overlay', 'status', 'guard', 'exportDiag', 'panelState', 'live', 'banner', 'inlinePrompt', 'controls', 'ui', 'sidecar']) {
      assert.ok(key in sidecar, 'sidecar missing ' + key);
    }
    assert.equal(sidecar.whatItProves, 'Art trimmed badge and note');
    assert.equal(sidecar.pngWidth, 1);
    assert.equal(sidecar.pngHeight, 1);
    const sums = fs.readFileSync(path.join(dir, 'images', 'SHA256SUMS'), 'utf8').trim().split('\n');
    assert.equal(sums.length, 1);
    assert.equal(sums[0], evidence.sha256(fs.readFileSync(pngFile)) + '  shot.png');

    const watchFile = path.join(dir, 'watch.json');
    const watch = await runCli(['watch', '--cdp', stub.url, '--front', '--seconds', '1', '--interval', '100', '--item', 'SessionB', '--label', 'stub', '--out', watchFile]);
    assert.equal(watch.code, 0, watch.stderr);
    const watchJson = JSON.parse(fs.readFileSync(watchFile, 'utf8'));
    for (const key of ['harness', 'startedAt', 'endedAt', 'requestedSeconds', 'intervalMs', 'base', 'samples', 'changes', 'summary', 'file']) {
      assert.ok(key in watchJson, 'watch missing ' + key);
    }
    assert.ok(watchJson.samples.length >= 5);
    for (const key of ['at', 'focus', 'visibility', 'navType', 'discarded', 'panelMounted', 'overlay', 'brief', 'guard', 'health', 'live', 'axText']) {
      assert.ok(key in watchJson.samples[0], 'watch sample missing ' + key);
    }
    for (const key of ['running', 'paused', 'catchCount', 'resultMissing', 'phase', 'mode', 'stopReason', 'livePhase', 'livePauseReason', 'gift', 'tickErrors', 'lastExternalReload']) {
      assert.ok(key in watchJson.samples[0].brief, 'watch brief missing ' + key);
    }
    assert.ok(watchJson.summary.sampleCount >= 5);
  });
});

runTest('live-evidence w1-idle and w1-a2 run end to end against the CDP stub', async () => {
  await withStub(async (stub, dir) => {
    const idleFile = path.join(dir, 'w1-idle.json');
    const idle = await runCli(['w1-idle', '--cdp', stub.url, '--front', '--out', idleFile]);
    assert.equal(idle.code, 0, idle.stderr);
    const idleJson = JSON.parse(fs.readFileSync(idleFile, 'utf8'));
    for (const key of ['harness', 'capturedAt', 'version', 'build', 'viewport', 'url', 'focus', 'visibility', 'visibilityAfter', 'before', 'after', 'delta', 'checks', 'guard', 'overlayBefore', 'overlayAfter', 'status', 'panelState', 'live', 'file']) {
      assert.ok(key in idleJson, 'idle missing ' + key);
    }
    assert.equal(idleJson.delta.calls, 2);
    assert.equal(idleJson.delta.paints, 0);
    assert.equal(idleJson.delta.renderMs, 0);
    assert.equal(idleJson.checks.callsAdvanced, true);
    assert.equal(idleJson.checks.paintsFlat, true);
    assert.equal(idleJson.checks.renderFlat, true);
    assert.equal(idleJson.checks.skipsAdvanced, true);
    assert.equal(idleJson.checks.guardClean, true);
    assert.equal(idleJson.checks.overlayZero, true);
    assert.equal(idleJson.checks.focusedAndVisible, true);

    const prefix = path.join(dir, 'a2');
    const a2 = await runCli(['w1-a2', '--cdp', stub.url, '--front', '--view', '1170x874', '--dpr', '1', '--windows', '3', '--ticks', '20', '--retries', '2', '--prefix', prefix]);
    assert.equal(a2.code, 0, a2.stderr);
    for (let w = 1; w <= 3; w++) {
      const win = JSON.parse(fs.readFileSync(prefix + '-a2-tick-window-' + w + '.json', 'utf8'));
      for (const key of ['attempt', 'window', 'accepted', 'rejectionReasons', 'wall', 'capturedAt', 'version', 'build', 'url', 'viewport', 'focus', 'visibility', 'preFocus', 'guard', 'exportDiag', 'status', 'panelState', 'live', 'healthState', 'overlay', 'overlayStrip', 'canvases', 'tickPerf', 'callsAtDiagOpen', 'openedAtCalls', 'preDiag', 'diagClicked', 'diagLineBefore', 'diagLineAfter', 'diagError', 'remount', 'panelSrc', 'panelSrcSha', 'pollCount', 'focusFalsePolls', 'refocusCount', 'focusLostDuring', 'visibilityBadPolls', 'monitorEvents', 'banner', 'inlinePrompt', 'controls', 'ui', 'file']) {
        assert.ok(key in win, 'a2 window missing ' + key);
      }
      assert.equal(win.tickPerf.calls, 20);
      assert.equal(win.tickPerf.p95, 3.1);
      assert.equal(win.diagLineAfter, 'Diagnostics [expanded] aria-expanded=true');
      assert.equal(win.guard.tickErrors, 0);
      assert.equal(win.exportDiag.pipActive, false);
      assert.deepEqual(Object.keys(win.tickPerf.renderPhases).sort(), ['banner', 'controls', 'diag', 'layout', 'log', 'perf', 'receipt', 'status']);
      assert.equal(win.ui.summary.perfboxes[0].ariaExpanded, 'true');
      assert.equal(win.remount.stormCleared, true, 'the remount cleared the test tab storm key');
      assert.deepEqual(win.remount.storm, { key: 'autofish.reloads.v1', hadValue: true, cleared: true });
    }
    const all = JSON.parse(fs.readFileSync(prefix + '-a2-all.json', 'utf8'));
    for (const key of ['harness', 'capturedAt', 'version', 'build', 'url', 'requested', 'viewportOverride', 'panelSrc', 'overlayStrip', 'attempts', 'windows', 'checks', 'file']) {
      assert.ok(key in all, 'a2-all missing ' + key);
    }
    assert.equal(all.windows.length, 3);
    assert.equal(all.checks.allWindowsAccepted, true);
    assert.equal(all.checks.allCalls20, true);
    assert.equal(all.checks.allP95AtMost4, true);
    assert.equal(all.checks.allGuardZero, true);
    assert.equal(all.checks.allOverlayZero, true);
    assert.equal(all.checks.allFocused, true);
    assert.equal(all.checks.allVisible, true);
    assert.equal(all.checks.allDiagnosticsOpen, true);
    assert.equal(all.checks.allPipOff, true);
    assert.equal(all.checks.renderPhasesPresent, true);
    assert.equal(all.checks.allRemountsContinued, true);
    const retries = JSON.parse(fs.readFileSync(prefix + '-a2-retries.json', 'utf8'));
    assert.equal(retries.totalAttempts, 3);
    assert.equal(retries.acceptedWindows.length, 3);
    assert.equal(retries.rejectedAttempts.length, 0);
  });
});

runTest('live-evidence w1-a3 runs Option B alternating windows, pooled compare, restores and profile end to end against the CDP stub', async () => {
  await withStub(async (stub, dir) => {
    const prefix = path.join(dir, 'a3');
    // Out-of-range flags must clamp to the Option B floors/cap: 2 windows min, 6 max, 3 episodes min.
    const result = await runCli(['w1-a3', '--cdp', stub.url, '--front', '--view', '1170x874', '--dpr', '1', '--seconds', '2', '--profile-seconds', '5', '--control-tag', 'v3.9.93', '--prefix', prefix, '--min-windows', '1', '--max-windows', '9', '--min-episodes', '1', '--retries', '2'], 45000);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(stub.state.version, PKG_VERSION, 'candidate restored after the last control round');
    const cand1 = JSON.parse(fs.readFileSync(prefix + '-a3-candidate-window-1.json', 'utf8'));
    const cand2 = JSON.parse(fs.readFileSync(prefix + '-a3-candidate-window-2.json', 'utf8'));
    const ctrl1 = JSON.parse(fs.readFileSync(prefix + '-a3-control-3.9.93-window-1.json', 'utf8'));
    const ctrl2 = JSON.parse(fs.readFileSync(prefix + '-a3-control-3.9.93-window-2.json', 'utf8'));
    const compare = JSON.parse(fs.readFileSync(prefix + '-a3-compare.json', 'utf8'));
    const restore1 = JSON.parse(fs.readFileSync(prefix + '-a3-control-restore-1.json', 'utf8'));
    const restore2 = JSON.parse(fs.readFileSync(prefix + '-a3-control-restore-2.json', 'utf8'));
    const restore = JSON.parse(fs.readFileSync(prefix + '-a3-control-restore.json', 'utf8'));
    const profile = JSON.parse(fs.readFileSync(prefix + '-a3-profile-5s.json', 'utf8'));
    const rawProfile = JSON.parse(fs.readFileSync(prefix + '-a3-profile-raw.json', 'utf8'));
    assert.equal(fs.existsSync(prefix + '-a3-candidate-window-3.json'), false);
    assert.equal(fs.existsSync(prefix + '-a3-control-3.9.93-window-3.json'), false);
    assert.deepEqual(compare.windowOrder.map((w) => w.side + w.round), ['candidate1', 'control1', 'candidate2', 'control2']);
    assert.equal(compare.design.rule, 'option-b');
    assert.equal(compare.design.stoppedReason, 'min-windows-and-episodes-reached');
    assert.equal(compare.design.windowSecondsRequested, 2);
    assert.equal(compare.design.minWindowsPerSide, 2);
    assert.equal(compare.design.maxWindowsPerSide, 6);
    assert.equal(compare.design.minPromptEpisodesPerSide, 3);
    assert.equal(compare.rejected.length, 0);
    const cand = cand1;
    const ctrl = ctrl1;
    for (const key of ['version', 'build', 'url', 'userAgent', 'windowSecsRequested', 'seconds', 'wall', 'capturedAt', 'preFocus', 'focus', 'visibility', 'table', 'raf', 'perfBefore', 'perfAfter', 'snapshot', 'snapshotPhases', 'readback', 'bubbleScan', 'snapshotDelta', 'bubbleScanDelta', 'readbackDelta', 'pixelReadbacksPerSec', 'promptDetection', 'perfRates', 'status', 'panelState', 'guard', 'exportDiag', 'panelPipActive', 'live', 'overlay', 'canvases', 'focusMonitor', 'file', 'round', 'attempt', 'findBubbleMsPerSec', 'snapshotMsPerSec']) {
      assert.ok(key in cand, 'candidate window missing ' + key);
    }
    for (const key of ['version', 'build', 'control', 'source', 'url', 'userAgent', 'windowSecsRequested', 'seconds', 'wall', 'capturedAt', 'preFocus', 'focus', 'visibility', 'table', 'raf', 'perfBefore', 'perfAfter', 'snapshot', 'snapshotPhases', 'readback', 'bubbleScan', 'snapshotDelta', 'bubbleScanDelta', 'readbackDelta', 'pixelReadbacksPerSec', 'promptDetection', 'perfRates', 'status', 'panelState', 'guard', 'exportDiag', 'panelPipActive', 'live', 'overlay', 'canvases', 'focusMonitor', 'candidateLivePreserved', 'injected', 'file', 'round', 'attempt', 'findBubbleMsPerSec', 'snapshotMsPerSec']) {
      assert.ok(key in ctrl, 'control window missing ' + key);
    }
    assert.equal(cand.panelPipActive, false);
    assert.equal(ctrl.exportDiag, null);
    assert.equal(ctrl.panelPipActive, false);
    for (const w of [cand, ctrl]) {
      for (const snap of [w.perfBefore, w.perfAfter]) {
        assert.equal(snap.uptimeMs, 600000);
        assert.equal(snap.scanCompiled, true);
        assert.equal(snap.lockPhases.grab.msPerCall, 1.5);
        assert.equal(snap.lockPhases.scan.msPerCall, 0.3);
      }
    }
    assert.equal(cand.round, 1);
    assert.equal(cand.attempt, 1);
    assert.equal(cand.findBubbleMsPerSec, 5);
    assert.equal(cand.snapshotMsPerSec, 30);
    assert.equal(cand.promptDetection.missedPromptRate, 0);
    assert.equal(cand.promptDetection.latencyMs.samples, 2);
    assert.deepEqual(cand.promptDetection.latencySamplesMs, [12, 24]);
    assert.equal(cand.pixelReadbacksPerSec.total, 6.5);
    assert.equal(cand.bubbleScanDelta.altDenseRejects, 6);
    assert.equal(cand.version, PKG_VERSION);
    assert.equal(ctrl.version, '3.9.93');
    assert.equal(ctrl.control.bytes, 400134);
    assert.equal(ctrl.control.sha256, '65ac6987a03dc25628e741b58b855d30da3c804262b54a39fc19387bc5eb3d79');
    assert.equal(ctrl.table.findBubble.msPerCall, 1);
    assert.equal(ctrl.findBubbleMsPerSec, 15);
    assert.equal(ctrl.snapshotMsPerSec, 60);
    assert.equal(ctrl.snapshotDelta, null);
    assert.equal(ctrl.pixelReadbacksPerSec.snapshot, null);
    assert.equal(ctrl.bubbleScanDelta, null);
    assert.equal(cand2.version, PKG_VERSION);
    assert.equal(ctrl2.version, '3.9.93');
    assert.equal(cand2.round, 2);
    assert.equal(ctrl2.round, 2);
    for (const key of ['comparison', 'checks', 'files', 'candidateFocusMonitor', 'controlFocusMonitor', 'windowOrder', 'attempts', 'rejected', 'design', 'file']) {
      assert.ok(key in compare, 'compare missing ' + key);
    }
    assert.deepEqual(compare.files.candidate, [cand1.file, cand2.file]);
    assert.deepEqual(compare.files.control, [ctrl1.file, ctrl2.file]);
    assert.deepEqual(compare.files.restores, [restore1.file, restore2.file]);
    assert.equal(compare.files.restore, restore.file);
    assert.equal(compare.comparison.candidateMsPerCall, 0.5);
    assert.equal(compare.comparison.controlMsPerCall, 1);
    assert.equal(compare.comparison.lowerPct, 50);
    assert.equal(compare.comparison.candidateFindBubbleMsPerSec, 5);
    assert.equal(compare.comparison.controlFindBubbleMsPerSec, 15);
    assert.equal(compare.comparison.findBubbleMsPerSecLowerPct, 66.67);
    assert.equal(compare.comparison.candidateBubbleScanRealReadsPerSec, 2.5);
    assert.equal(compare.comparison.controlBubbleScanRealReadsPerSec, null);
    assert.equal(compare.design.viewport.w, 1170);
    assert.equal(compare.design.viewport.dpr, 1);
    assert.equal(compare.comparison.candidateSnapshotMsPerSec, 30);
    assert.equal(compare.comparison.controlSnapshotMsPerSec, 60);
    assert.equal(compare.comparison.snapshotMsPerSecLowerPct, 50);
    assert.equal(compare.comparison.candidateLockDialMsPerSec, 14);
    assert.equal(compare.comparison.controlLockDialMsPerSec, 14);
    assert.deepEqual(compare.comparison.candidatePixelReadbacksPerSec, { fullRes: 4, snapshot: 2.5, total: 6.5 });
    assert.deepEqual(compare.comparison.controlPixelReadbacksPerSec, { fullRes: 4, snapshot: null, total: null });
    assert.deepEqual(compare.comparison.candidateSnapshotDelta, { cacheHits: 400, realReads: 100 });
    assert.equal(compare.comparison.controlSnapshotDelta, null);
    assert.equal(compare.comparison.controlBubbleScanDelta, null);
    assert.equal(compare.comparison.candidateBubbleScanDelta.altDenseRejects, 12);
    assert.equal(compare.comparison.candidatePromptDetection.episodes, 4);
    assert.equal(compare.comparison.controlPromptDetection.episodes, 4);
    assert.equal(compare.comparison.candidatePromptDetection.missedPromptRate, 0);
    assert.equal(compare.comparison.candidatePromptDetection.latencyMs.samples, 4);
    assert.equal(compare.comparison.candidatePromptDetection.latencyMs.p95, 24);
    assert.equal(compare.comparison.controlPromptDetection.latencyMs.p95, 28);
    assert.deepEqual(compare.comparison.windowsPerSide, { candidate: 2, control: 2 });
    assert.equal(compare.checks.sameLiveRun, true);
    assert.equal(compare.checks.candidateFocusedBeforeAndAfter, true);
    assert.equal(compare.checks.candidatePipOff, true);
    assert.equal(compare.checks.controlFocusedBeforeAndAfter, true);
    assert.equal(compare.checks.controlPipOff, true);
    assert.equal(compare.checks.restoreRunning, true);
    assert.equal(compare.checks.gateLower40, true);
    assert.equal(compare.checks.gateFindBubbleMsPerSec40, true);
    assert.equal(compare.checks.gateSnapshotMsPerSec40, true);
    assert.equal(compare.checks.gateReadbacksNotHigher, true);
    assert.equal(compare.checks.gatePromptParity, true);
    assert.equal(compare.checks.gateQualityDemonstrated, true);
    assert.equal(compare.checks.gateMinWindowsPerSide, true);
    assert.equal(compare.checks.gateLockDialWithin20, true);
    for (const key of ['version', 'build', 'mountMs', 'continued', 'running', 'paused', 'startedAtBefore', 'startedAtAfter', 'liveStartPreserved', 'status', 'panelState', 'guard', 'exportDiag', 'live', 'lastExternalReload', 'healthState', 'panelMounted', 'focus', 'visibility', 'file', 'round', 'storm', 'stormCleared']) {
      assert.ok(key in restore, 'restore missing ' + key);
    }
    assert.equal(restore.version, PKG_VERSION);
    assert.equal(restore.running, true);
    assert.equal(restore.liveStartPreserved, true);
    assert.equal(restore.stormCleared, true);
    assert.equal(restore1.stormCleared, true);
    assert.equal(restore2.stormCleared, true);
    assert.equal(restore.round, 2);
    for (const key of ['version', 'build', 'url', 'viewport', 'samplingIntervalUs', 'samples', 'totalSelfMs', 'detectorReSelfMs', 'detectorReShareOfSamples', 'detectorBudgetShare', 'withinDetectorBudget15', 'detectorFunctions', 'userscriptFunctions', 'urls', 'topFunctions', 'pre', 'post', 'focusCheck', 'focusGapsZero', 'clean', 'rawProfileFile', 'rawProfileBytes', 'file']) {
      assert.ok(key in profile, 'profile missing ' + key);
    }
    assert.equal(profile.clean, true);
    assert.equal(profile.focusGapsZero, true);
    assert.equal(profile.focusCheck.focusFalsePolls, 0);
    assert.equal(profile.withinDetectorBudget15, true);
    assert.equal(profile.samples, 3000);
    for (const key of ['profile', 'focusCheck', 'version', 'harness']) assert.ok(key in rawProfile, 'raw profile missing ' + key);

    const badView = await runCli(['w1-a3', '--cdp', stub.url, '--view', '1000x800', '--dpr', '1', '--prefix', path.join(dir, 'a3-view')]);
    assert.equal(badView.code, 1);
    assert.match(badView.stderr, /viewport is 1170x874 dpr 1, expected 1000x800 dpr 1/);
  });
});

runTest('live-evidence w1-a3 restores the candidate when control injection or the control window aborts', async () => {
  await withStub(async (stub, dir) => {
    const baseArgs = ['w1-a3', '--cdp', stub.url, '--front', '--view', '1170x874', '--dpr', '1', '--seconds', '2', '--profile-seconds', '5', '--min-windows', '2', '--max-windows', '2', '--min-episodes', '3'];

    // Control injection throws after the candidate window: the tab must go back to the candidate.
    const prefix1 = path.join(dir, 'a3-abort-inject');
    stub.state.failControlInject = true;
    const injectFail = await runCli(baseArgs.concat(['--prefix', prefix1, '--retries', '0']), 45000);
    assert.equal(injectFail.code, 1);
    assert.match(injectFail.stderr, /control core injection failed: stub control injection failure/);
    assert.equal(stub.state.version, PKG_VERSION, 'candidate restored after control injection failure');
    const abort1 = JSON.parse(fs.readFileSync(prefix1 + '-a3-control-restore-abort.json', 'utf8'));
    assert.equal(abort1.version, PKG_VERSION);
    assert.equal(abort1.running, true);
    assert.equal(abort1.round, 1);
    assert.match(String(abort1.abort), /control core injection failed: stub control injection failure/);
    assert.equal(abort1.stormCleared, true);
    assert.equal(abort1.liveStartPreserved, true);
    assert.equal(fs.existsSync(prefix1 + '-a3-compare.json'), false);
    assert.equal(fs.existsSync(prefix1 + '-a3-profile-5s.json'), false);
    assert.equal(JSON.parse(fs.readFileSync(prefix1 + '-a3-candidate-window-1.json', 'utf8')).version, PKG_VERSION);

    // The control window throws on every attempt (retries exhausted): the tab must go back to the candidate.
    const prefix2 = path.join(dir, 'a3-abort-window');
    stub.state.failControlWindow = true;
    const winFail = await runCli(baseArgs.concat(['--prefix', prefix2, '--retries', '1']), 45000);
    assert.equal(winFail.code, 1);
    assert.match(winFail.stderr, /A3 control window round 1 rejected after 2 attempts: error:stub control window failure/);
    assert.equal(stub.state.version, PKG_VERSION, 'candidate restored after control window abort');
    const abort2 = JSON.parse(fs.readFileSync(prefix2 + '-a3-control-restore-abort.json', 'utf8'));
    assert.equal(abort2.version, PKG_VERSION);
    assert.equal(abort2.running, true);
    assert.equal(abort2.round, 1);
    assert.match(String(abort2.abort), /control window round 1 rejected after 2 attempts/);
    assert.equal(abort2.stormCleared, true);
    assert.equal(abort2.liveStartPreserved, true);
    assert.equal(fs.existsSync(prefix2 + '-a3-compare.json'), false);
    const failed = JSON.parse(fs.readFileSync(prefix2 + '-a3-control-3.9.93-window-1-attempt1-failed.json', 'utf8'));
    assert.equal(failed.accepted, false);
    assert.deepEqual(failed.rejectionReasons, ['error:stub control window failure', 'no-window']);
  });
});

runTest('live-evidence gives a clean precondition message when CDP is unreachable', async () => {
  const result = await runCli(['probe', '--cdp', 'http://127.0.0.1:1']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /cannot reach CDP/);
  assert.match(result.stderr, /no live check ran/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

// Manual stub mode for the seven-command verification: node tests/live-evidence.test.js --stub-server
if (require.main === module && STUB_SERVER_MODE) {
  startStub().then((stub) => {
    process.stdout.write('STUB_CDP=' + stub.url + '\n');
    const stop = async () => { await stub.close(); process.exit(0); };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
  });
}
