'use strict';
/**
 * Document PiP keeps a hidden tab rendering while its small always-on-top window stays open.
 * These tests cover the one shared visibility helper, the input/frame guards, the low-fps/stall
 * rule, and the diagnostics that must still report the real hidden state.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const DetectorHealth = require('../src/detector-health.js');
const Diagnostics = require('../src/diagnostics.js');
const Session = require('../session.js');

function coreHelperSandbox() {
  const start = CORE.indexOf('  const PIP_MIN_FPS = 15;');
  const end = CORE.indexOf('  const { doctor', start);
  assert.ok(start >= 0 && end > start, 'PiP helper block is present');
  const sandbox = {
    F: {},
    window: { documentPictureInPicture: null },
    document: { visibilityState: 'visible' },
  };
  vm.runInNewContext(
    CORE.slice(start, end) + '\nthis.api = { pipWindow, pipActive, realVisible, fishingVisible };',
    sandbox
  );
  return sandbox;
}

test('fishingVisible truth table: visible, hidden, PiP open, slow and stalled', () => {
  const s = coreHelperSandbox();
  const pipWin = { closed: false };
  s.window.documentPictureInPicture = { window: pipWin };
  s.document.visibilityState = 'visible';
  assert.equal(s.api.realVisible(), true);
  assert.equal(s.api.pipActive(), true);
  assert.equal(s.api.fishingVisible(), true, 'visible is always fishing-visible');

  s.document.visibilityState = 'hidden';
  assert.equal(s.api.realVisible(), false);
  assert.equal(s.api.fishingVisible(), true, 'hidden + open PiP is fishing-visible');

  s.F.pipSlow = true;
  assert.equal(s.api.fishingVisible(), false, 'a slow PiP stream is not fishing-visible');
  s.F.pipSlow = false;
  s.F.stalled = true;
  assert.equal(s.api.fishingVisible(), false, 'a stalled PiP stream is not fishing-visible');
  s.F.stalled = false;

  pipWin.closed = true;
  assert.equal(s.api.pipActive(), false, 'a closed PiP window is not active');
  assert.equal(s.api.fishingVisible(), false, 'hidden without PiP is not fishing-visible');

  s.window.documentPictureInPicture = null;
  assert.equal(s.api.pipActive(), false);
  assert.equal(s.api.fishingVisible(), false);
  s.document.visibilityState = 'visible';
  assert.equal(s.api.fishingVisible(), true, 'visible without PiP is still fishing-visible');
});

function inputSandbox() {
  const start = CORE.indexOf('  F.pressElement = function');
  const end = CORE.indexOf('  /* ----------------------------------------------------------- gift', start);
  assert.ok(start >= 0 && end > start, 'input guard block is present');
  const sandbox = {
    F: {},
    document: { visibilityState: 'hidden' },
    visible: true,
    fishingVisible: function () { return sandbox.visible; },
    PointerEvent: function (type, init) { return { type: type, init: init }; },
    MouseEvent: function (type, init) { return { type: type, init: init }; },
  };
  vm.runInNewContext(
    CORE.slice(start, end) + '\nthis.api = { pressElement: F.pressElement, clickElement: F.clickElement };',
    sandbox
  );
  return sandbox;
}

function fakeEl() {
  const events = [];
  return {
    events: events,
    isConnected: true,
    dispatchEvent: function (ev) { events.push(ev.type); return true; },
    getBoundingClientRect: function () { return { left: 10, top: 20, width: 100, height: 30 }; },
    getClientRects: function () { return [{}]; },
  };
}

test('input guards accept hidden+PiP and refuse a hidden tab without PiP', () => {
  const s = inputSandbox();
  const el = fakeEl();
  s.visible = false;
  assert.equal(s.api.pressElement(el), false, 'a hidden tab without PiP refuses the press');
  assert.equal(s.api.clickElement(el), false, 'a hidden tab without PiP refuses the click');
  assert.deepEqual(el.events, [], 'no pointer event is dispatched while refused');

  s.visible = true;
  assert.equal(s.api.pressElement(el), true, 'hidden+PiP accepts the press');
  assert.ok(el.events.includes('pointerdown'), 'the press dispatches the pointer sequence');
  const el2 = fakeEl();
  assert.equal(s.api.clickElement(el2), true, 'hidden+PiP accepts the click');
  assert.ok(el2.events.includes('click'), 'the click dispatches the MouseEvent');
  assert.equal(s.document.visibilityState, 'hidden', 'the guard never spoofs document.visibilityState');
});

function stallSandbox() {
  const helperStart = CORE.indexOf('  const PIP_MIN_FPS = 15;');
  const helperEnd = CORE.indexOf('  const { doctor', helperStart);
  const stallStart = CORE.indexOf('  const STALL_MS = 2000;');
  const stallEnd = CORE.indexOf('  /** @type {LoopIo} */', stallStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, 'PiP helpers are present');
  assert.ok(stallStart >= 0 && stallEnd > stallStart, 'checkStall is present');
  const sandbox = {
    F: { running: true, stats: { frames: 0 }, lastTickAt: 1000, _postRender: true, _postAt: 1000 },
    window: { documentPictureInPicture: null },
    document: { visibilityState: 'visible' },
    now: function () { return sandbox.t; },
    t: 1000,
    L: function (msg, extra) { sandbox.logs.push({ msg: msg, extra: extra }); },
    logs: [],
    installPostRender: function () {},
    cancelAnimationFrame: function () {},
    requestAnimationFrame: function () { return 1; },
    loop: function () {},
  };
  vm.runInNewContext(
    CORE.slice(helperStart, helperEnd) + '\n' + CORE.slice(stallStart, stallEnd) +
    '\nthis.check = checkStall; this.fishingVisible = fishingVisible;',
    sandbox
  );
  return sandbox;
}

test('the PiP low-fps guard counts step frames, does not trip at 31 fps, and trips on slow or stalled frames', () => {
  const s = stallSandbox();
  s.document.visibilityState = 'hidden';
  s.window.documentPictureInPicture = null;
  s.F.lastTickAt = 0;
  s.check();
  assert.ok(!s.F.stalled, 'a hidden tab without PiP is not a stall');
  assert.equal(s.F.stats.stalls, undefined, 'no stall is counted while hidden without PiP');

  s.window.documentPictureInPicture = { window: { closed: false } };
  s.t = 1000;
  s.F.lastTickAt = 1000;
  s.F.pipWindowStart = 0;
  s.F.stats.frames = 0;
  s.check();
  s.F.stats.frames = 155; // 31 step frames over 5 s
  s.F.lastTickAt = 6000;
  s.t = 6000;
  s.check();
  assert.equal(s.F.pipSlow, false, '31 fps is above the 15 fps floor');
  assert.ok(!s.F.stalled, '31 fps is not a stall');
  assert.equal(s.fishingVisible(), true, 'a healthy hidden PiP tab is fishing-visible');

  s.F.stats.frames = 155 + 50; // 10 fps over the next 5 s
  s.F.lastTickAt = 11000;
  s.t = 11000;
  s.check();
  assert.equal(s.F.pipSlow, true, '10 step frames per second trips the low-fps guard');
  assert.equal(s.fishingVisible(), false, 'a slow PiP stream is not fishing-visible');

  s.F.stats.frames = 205 + 155; // recovery at 31 fps over the next 5 s
  s.F.lastTickAt = 16000;
  s.t = 16000;
  s.check();
  assert.equal(s.F.pipSlow, false, 'a recovered PiP stream clears the low-fps guard');
  assert.equal(s.fishingVisible(), true);

  s.F.lastTickAt = 16000;
  s.t = 19000; // no step for 3 s: the existing STALL_MS rule owns this
  s.check();
  assert.equal(s.F.stalled, true, 'a tick older than STALL_MS trips the existing stall flag');
  assert.equal(s.fishingVisible(), false, 'a stalled PiP stream is not fishing-visible');

  s.document.visibilityState = 'visible';
  s.window.documentPictureInPicture = null;
  s.F.lastTickAt = s.t;
  s.check();
  assert.equal(s.F.pipSlow, false, 'returning to a visible tab clears pipSlow');
  assert.equal(s.F.stalled, false, 'a fresh tick clears the stall');
  assert.equal(s.fishingVisible(), true);
});

test('the low-fps guard reads step frames from F.stats.frames, not rAF ticks', () => {
  const loopStart = CORE.indexOf('  function loop() {');
  const loopEnd = CORE.indexOf('  /**\n   * A stolen animation frame', loopStart);
  assert.ok(loopStart >= 0 && loopEnd > loopStart, 'loop() is present');
  const loop = CORE.slice(loopStart, loopEnd);
  assert.doesNotMatch(loop, /pipFrames|pipActive/, 'the rAF loop does not count frames for the PiP guard');
  const stallStart = CORE.indexOf('  function checkStall() {');
  const stallEnd = CORE.indexOf('  /** @type {LoopIo} */', stallStart);
  assert.ok(stallStart >= 0 && stallEnd > stallStart, 'checkStall() is present');
  assert.match(CORE.slice(stallStart, stallEnd), /F\.stats\.frames/, 'checkStall counts actual bot step frames');
});

test('every visibility guard uses the shared fishingVisible helper', () => {
  const readGift = CORE.slice(CORE.indexOf('  F.readGift = function'), CORE.indexOf('  /* No movement keys'));
  assert.match(readGift, /hidden: !fishingVisible\(\)/, 'gift reads use the shared helper');
  assert.match(CORE, /isVisible: fishingVisible,/, 'the loop IO uses the shared helper');
  assert.match(CORE, /if \(!fishingVisible\(\)\) return false;/, 'element input uses the shared helper');

  const autoClaim = PANEL.slice(PANEL.indexOf('function autoClaimPass'), PANEL.indexOf('function exportClaimState'));
  assert.match(autoClaim, /if \(!fishingVisibleNow\(\)\)/, 'auto-claim uses the shared helper');
  assert.doesNotMatch(autoClaim, /document\.visibilityState/, 'auto-claim never reads raw visibility');

  const repair = PANEL.slice(PANEL.indexOf('function maybeRecalibrateDial'), PANEL.indexOf('function gameReadable'));
  assert.match(repair, /fishingVisibleNow\(\)/, 'blind repair uses the shared helper');
  assert.doesNotMatch(repair, /document\.visibilityState/, 'blind repair never reads raw visibility');

  const ladder = PANEL.slice(PANEL.indexOf('function softRepairTick'), PANEL.indexOf('function repairBreakerTripped'));
  assert.match(ladder, /fishingVisibleNow\(\)/, 'the soft repair ladder uses the shared helper');
  assert.doesNotMatch(ladder, /document\.visibilityState/, 'the soft repair ladder never reads raw visibility');

  const health = PANEL.slice(PANEL.indexOf('function health()'), PANEL.indexOf('var preStatus = null'));
  assert.match(health, /fishingVisibleNow\(\)/, 'the watchdog uses the shared helper');
  assert.doesNotMatch(health, /document\.visibilityState/, 'the watchdog never reads raw visibility');

  const tickOnce = PANEL.slice(PANEL.indexOf('function tickOnce(tp)'), PANEL.indexOf('/* ------------------------------------------------------------- mount'));
  assert.match(tickOnce, /visible: fishingVisibleNow\(\)/, 'tick facts use the shared helper');
  assert.doesNotMatch(tickOnce, /document\.visibilityState/, 'tick facts never read raw visibility');
});

test('detector health and doctor treat hidden+PiP as active but still report hidden', () => {
  const base = {
    at: 100000, phase: 'running', pauseReason: null, running: true, paused: false,
    visible: false, hidden: true, pipActive: true, stalled: false,
    sincePromptMs: 1000, sinceDialMs: 1000, runAgeMs: 10000, pauseMs: 0,
    prompt: {}, dial: {}, card: {},
    readback: {
      ui: { path: 'gl', fails: 0, permanent: false, reason: null },
      snapshot: { path: 'gl', fails: 0, permanent: false, reason: null },
    },
    doctor: {}, calibration: null,
  };
  const pip = DetectorHealth.health(base);
  assert.equal(pip.active, true, 'hidden+PiP is active');
  assert.notEqual(pip.hold, 'hidden', 'hidden+PiP is not held as hidden');
  assert.equal(pip.visible, false, 'the report still says the page is not visible');
  assert.equal(pip.hidden, true, 'the report still says hidden');
  assert.equal(pip.pipActive, true, 'pipActive is reported separately');

  const hidden = DetectorHealth.health(Object.assign({}, base, { pipActive: false }));
  assert.equal(hidden.active, false);
  assert.equal(hidden.hold, 'hidden');
  assert.equal(hidden.hidden, true);
  assert.equal(hidden.pipActive, false);

  const slow = DetectorHealth.health(Object.assign({}, base, { pipSlow: true }));
  assert.equal(slow.state, 'degraded', 'a slow PiP stream is not healthy');
  assert.equal(slow.reason, 'pip-slow');
  assert.equal(slow.pipSlow, true);
  assert.ok(slow.findings.some((x) => x.code === 'pip-slow'), 'the finding names the slow PiP stream');
  const visibleSlow = DetectorHealth.health(Object.assign({}, base, { visible: true, hidden: false, pipSlow: true }));
  assert.equal(visibleSlow.state, 'healthy', 'a stale pipSlow on a visible tab does not degrade health');
  assert.notEqual(
    DetectorHealth.inputKey(Object.assign({}, base, { pipSlow: true })),
    DetectorHealth.inputKey(base),
    'pipSlow changes the health key'
  );

  const doc = {
    running: true, hidden: true, pipActive: true, postRender: true,
    snapshot: { gl: 1 }, readback: {}, longtasks: {}, worstFrameMs: 0,
  };
  assert.notEqual(Diagnostics.doctor(doc).verdict, 'page-hidden', 'doctor ignores hidden when PiP is active');
  assert.equal(Diagnostics.doctor(Object.assign({}, doc, { pipActive: false })).verdict, 'page-hidden');
  const slowDoc = Diagnostics.doctor(Object.assign({}, doc, { pipSlow: true }));
  assert.equal(slowDoc.verdict, 'pip-slow', 'doctor reports a slow PiP stream');
  assert.equal(slowDoc.severity, 'warn');
  const visibleSlowDoc = Diagnostics.doctor(Object.assign({}, doc, { hidden: false, pipSlow: true }));
  assert.notEqual(visibleSlowDoc.verdict, 'pip-slow', 'doctor ignores pipSlow when the tab is visible');
});

test('blind silence uses fishingVisible when present', () => {
  const base = {
    phase: 'running', running: true, stalled: false, visible: false,
    fishingVisible: true, pipActive: true, sinceBubbleMs: 5000, sinceDialMs: 5000,
    runAgeMs: 10000, pauseMs: 0, now: 10000, startedAt: 0,
  };
  assert.equal(Session.blindSilence(base), 5000, 'hidden+PiP keeps the blind clock running');
  assert.equal(Session.blindSilence(Object.assign({}, base, { fishingVisible: false })), null);
  assert.equal(Session.blindSilence(Object.assign({}, base, { fishingVisible: undefined })), null,
    'an older fact shape falls back to real visibility');
});

function approx(actual, expected, eps = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= eps, actual + ' should be about ' + expected);
}

/** Values built inside a vm context have that context's prototypes; compare them as plain data. */
function plain(x) {
  return JSON.parse(JSON.stringify(x));
}

function previewSandbox(opts = {}) {
  const start = CORE.indexOf('  /* ---- PiP live preview (mirror of the game canvas)');
  const end = CORE.indexOf('  /* ---- PiP live preview end', start);
  assert.ok(start >= 0 && end > start, 'PiP live preview block is present');
  const noWorld = opts.world === null;
  const world = noWorld ? null : (opts.world || {
    name: 'world', width: 1600, height: 900, isConnected: true,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 900 }),
  });
  const overlay = opts.overlay === null ? null : (opts.overlay || {
    name: 'overlay', width: 1600, height: 900, isConnected: true,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 900 }),
  });
  const canvases = opts.canvases || (noWorld ? [] : [world, overlay].concat(opts.extras || []));
  const draws = [];
  const clears = [];
  const ctx = {
    clearRect: function (x, y, w, h) { clears.push([x, y, w, h]); },
    drawImage: function () { draws.push(Array.prototype.slice.call(arguments)); },
  };
  const target = {
    width: opts.targetW || 360, height: opts.targetH || 200,
    getContext: function () { return ctx; },
  };
  const F = opts.F || {
    running: false, paused: true,
    geo: { cx: 800, cy: 450 }, lastBubble: null, hint: null,
  };
  const sandbox = {
    F,
    window: noWorld ? {} : { __PIXI_DEVTOOLS__: { app: { renderer: { canvas: world } } } },
    document: { querySelectorAll: () => canvases },
    uiCanvas: opts.uiCanvas !== undefined ? opts.uiCanvas : overlay,
    now: () => sandbox.t,
    t: opts.t || 1000,
    surfaces: () => {},
    installPostRender: function () {
      sandbox.installs++;
      if (opts.hook === false) return false;
      F._postRender = true;
      return true;
    },
    setInterval: () => 1,
    clearInterval: () => { sandbox.clearedIntervals++; },
    installs: 0,
    clearedIntervals: 0,
  };
  vm.runInNewContext(
    CORE.slice(start, end) + '\nthis.api = { pipFocusCrop, pipFitRect, pipLayerDraw, pipTick, pipSceneNow };',
    sandbox
  );
  return { sandbox, F, target, ctx, draws, clears, world, overlay, canvases };
}

test('PiP crop helpers keep the dial/prompt readable and map split layers without stretching', () => {
  const s = previewSandbox();
  const api = s.sandbox.api;
  const centered = api.pipFocusCrop(1000, 600, 360, 200, 0.5, 0.5);
  approx(centered.w, 648);
  approx(centered.h, 360);
  approx(centered.x, 176);
  approx(centered.y, 120);
  approx(centered.w / centered.h, 360 / 200, 1e-9);

  const topLeft = api.pipFocusCrop(1000, 600, 360, 200, 0, 0);
  assert.equal(topLeft.x, 0);
  assert.equal(topLeft.y, 0);
  const bottomRight = api.pipFocusCrop(1000, 600, 360, 200, 1, 1);
  approx(bottomRight.x, 352);
  approx(bottomRight.y, 240);

  const smallBoard = api.pipFocusCrop(400, 300, 360, 200, 0.5, 0.5);
  approx(smallBoard.w, 400);
  approx(smallBoard.h, 400 / 1.8);
  assert.equal(smallBoard.x, 0);
  approx(smallBoard.y, 150 - (400 / 1.8) / 2);
  assert.ok(smallBoard.w <= 400 && smallBoard.h <= 300, 'the crop never exceeds the board');

  const fourByThree = api.pipFocusCrop(1000, 800, 320, 240, 0.5, 0.5);
  approx(fourByThree.w, 520);
  approx(fourByThree.h, 390);
  approx(fourByThree.x, 240);
  approx(fourByThree.y, 205);
  approx(fourByThree.w / fourByThree.h, 320 / 240, 1e-9);

  const fit = api.pipFitRect(1600, 900, 360, 200);
  approx(fit.w, 1600 * (200 / 900));
  approx(fit.h, 200);
  approx(fit.x, (360 - 1600 * (200 / 900)) / 2);
  approx(fit.y, 0);
  const square = api.pipFitRect(1600, 900, 300, 300);
  approx(square.w, 300);
  approx(square.h, 900 * (300 / 1600));
  approx(square.x, 0);
  approx(square.y, (300 - 900 * (300 / 1600)) / 2);
  assert.deepEqual(plain(api.pipFitRect(0, 0, 300, 200)), { x: 0, y: 0, w: 300, h: 200 });

  const worldLayer = { x: 0, y: 0, w: 1000, h: 600, width: 2000, height: 1200 };
  const worldMap = api.pipLayerDraw({ x: 100, y: 50, w: 400, h: 300 }, { x: 0, y: 0, w: 360, h: 270 }, worldLayer);
  assert.deepEqual(plain(worldMap), { sx: 200, sy: 100, sw: 800, sh: 600, dx: 0, dy: 0, dw: 360, dh: 270 });

  const splitLayer = { x: 100, y: 200, w: 300, h: 200, width: 600, height: 400 };
  const splitMap = api.pipLayerDraw({ x: 100, y: 50, w: 400, h: 300 }, { x: 0, y: 0, w: 360, h: 270 }, splitLayer);
  assert.deepEqual(plain(splitMap), { sx: 0, sy: 0, sw: 600, sh: 300, dx: 0, dy: 135, dw: 270, dh: 135 });

  assert.equal(api.pipLayerDraw({ x: 100, y: 50, w: 400, h: 300 }, { x: 0, y: 0, w: 360, h: 270 }, { x: 700, y: 0, w: 200, h: 200, width: 200, height: 200 }), null, 'a layer outside the crop is skipped');
  assert.equal(api.pipLayerDraw({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 100, h: 100, width: 0, height: 0 }), null);
});

test('PiP preview mirrors composed canvases while idle or paused, throttles to 20 fps, and switches Focus/Full', () => {
  const zero = { width: 0, height: 0, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) };
  const detached = { width: 800, height: 600, isConnected: false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  // Hidden and detached canvases are present in the DOM order; they must be skipped.
  const s2 = previewSandbox({ extras: [zero, detached] });
  assert.equal(s2.F.running, false);
  assert.equal(s2.F.paused, true);
  assert.equal(s2.F.setPipPreview(s2.target, { mode: 'focus' }), true, 'preview attaches from a readable canvas');
  assert.equal(s2.sandbox.installs, 1, 'the render hook is installed lazily when PiP opens');
  assert.equal(s2.F._postRender, true);
  assert.equal(typeof s2.F._pipTick, 'function');
  assert.equal(s2.F.pipPreviewStats().ready, false, 'no frame is claimed before the first tick');

  s2.F._pipTick();
  assert.equal(s2.draws.length, 2, 'world and separate overlay canvases are both composed');
  assert.deepEqual(s2.clears[0], [0, 0, 360, 200], 'the previous frame is cleared first');
  assert.equal(s2.draws[0][0], s2.world);
  for (const [i, v] of [476, 270, 648, 360, 0, 0, 360, 200].entries()) approx(s2.draws[0][i + 1], v);
  assert.equal(s2.draws[1][0], s2.overlay, 'the overlay is drawn after the world canvas');
  let st = s2.F.pipPreviewStats();
  assert.equal(st.active, true);
  assert.equal(st.ready, true);
  assert.equal(st.mode, 'focus');
  assert.equal(st.frames, 1);
  assert.equal(st.draws, 1);
  assert.equal(st.skipped, 0);
  assert.equal(st.layers, 2);
  assert.equal(st.lastError, '');
  assert.equal(st.target.w, 360);
  assert.equal(st.target.h, 200);
  assert.equal(st.fpsCap, 20);
  assert.deepEqual(plain(st.crop), { x: 476, y: 270, w: 648, h: 360 });
  assert.deepEqual(plain(st.dest), { x: 0, y: 0, w: 360, h: 200 });
  assert.deepEqual(plain(st.board), { w: 1600, h: 900 });
  assert.deepEqual(plain(st.focus), { fx: 0.5, fy: 0.5 });

  s2.F._pipTick();
  assert.equal(s2.F.pipPreviewStats().skipped, 1, 'a draw inside the 50 ms window is skipped');
  assert.equal(s2.draws.length, 2);
  s2.sandbox.t = 1049;
  s2.F._pipTick();
  assert.equal(s2.F.pipPreviewStats().skipped, 2);
  s2.sandbox.t = 1050;
  s2.F._pipTick();
  st = s2.F.pipPreviewStats();
  assert.equal(st.frames, 2);
  assert.equal(st.draws, 2);
  assert.equal(s2.draws.length, 4);
  assert.equal(s2.F.running, false, 'mirroring does not require a running bot');

  assert.equal(s2.F.setPipPreviewMode('full'), 'full');
  s2.sandbox.t = 1100;
  s2.F._pipTick();
  st = s2.F.pipPreviewStats();
  assert.equal(st.mode, 'full');
  assert.deepEqual(plain(st.crop), { x: 0, y: 0, w: 1600, h: 900 });
  // Stats round geometry to two decimals; the draw args below carry the unrounded values.
  approx(st.dest.x, (360 - 1600 * (200 / 900)) / 2, 0.01);
  approx(st.dest.y, 0, 0.01);
  approx(st.dest.w, 1600 * (200 / 900), 0.01);
  approx(st.dest.h, 200, 0.01);
  const fullWorld = s2.draws[s2.draws.length - 2];
  assert.equal(fullWorld[0], s2.world);
  for (const [i, v] of [0, 0, 1600, 900].entries()) approx(fullWorld[i + 1], v);
  approx(fullWorld[7], 1600 * (200 / 900));
  approx(fullWorld[8], 200);

  s2.F.setPipPreviewMode('focus');
  s2.F.geo = null;
  s2.F.lastBubble = { cx: 600, cy: 500 };
  s2.sandbox.t = 1200;
  s2.F._pipTick();
  st = s2.F.pipPreviewStats();
  assert.deepEqual(plain(st.crop), { x: 276, y: 369, w: 648, h: 360 }, 'the prompt bubble centers the action crop, with the dial 49 px below it');
  approx(st.focus.fx, 0.375);
  approx(st.focus.fy, 0.61);
  s2.F.lastBubble = null;
  s2.sandbox.t = 1300;
  s2.F._pipTick();
  assert.deepEqual(plain(s2.F.pipPreviewStats().crop), { x: 276, y: 369, w: 648, h: 360 }, 'the last action stays centered when no prompt is visible');

  const drawsBeforeClear = s2.draws.length;
  s2.F.clearPipPreview();
  assert.equal(s2.F._pipTick, null, 'clearing removes the render-wrapper preview sink');
  assert.equal(s2.F.pipPreviewStats().active, false);
  assert.equal(s2.F.pipPreviewStats().ready, false);
  assert.equal(s2.F.pipPreviewStats().frames, 0);
  assert.equal(s2.draws.length, drawsBeforeClear, 'no preview draw runs after clear');
});

test('PiP focus crop frames the open catch card in full, scaled for device pixels, then returns to dial focus', () => {
  const s = previewSandbox();
  s.F.geo = { cx: 800, cy: 450 };
  s.F.lastBubble = { cx: 600, cy: 500 };
  assert.equal(s.F.setPipPreview(s.target, { mode: 'focus' }), true);
  s.F.lastCardRect = { x: 600, y: 250, w: 300, h: 420 };
  s.F._pipTick();
  let st = s.F.pipPreviewStats();
  // dest 360x200 -> aspect 1.8; card fit is 332x452, so the crop height is 452 and width 813.6.
  approx(st.crop.h, 452, 0.01);
  approx(st.crop.w, 452 * 1.8, 0.01);
  approx(st.crop.x, 343.2, 0.01);
  approx(st.crop.y, 234, 0.01);
  approx(st.focus.fx, 750 / 1600, 0.0001);
  approx(st.focus.fy, 460 / 900, 0.0001);
  assert.ok(st.crop.x <= 600 && st.crop.x + st.crop.w >= 900, 'the card is inside the crop horizontally');
  assert.ok(st.crop.y <= 250 && st.crop.y + st.crop.h >= 670, 'the card is inside the crop vertically');
  assert.equal(s.draws.length, 2, 'both layers still compose at the card focus');

  // A HiDPI UI canvas keeps lastCardRect in device pixels; the card still frames the same CSS box.
  const hidpiOverlay = { width: 3200, height: 1800, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 900 }) };
  const hd = previewSandbox({ uiCanvas: hidpiOverlay, F: { running: false, geo: null, lastBubble: null, hint: null } });
  assert.equal(hd.F.setPipPreview(hd.target, { mode: 'focus' }), true);
  hd.F.lastCardRect = { x: 1200, y: 500, w: 600, h: 840 };
  hd.F._pipTick();
  st = hd.F.pipPreviewStats();
  assert.deepEqual(plain(st.crop), { x: 343.2, y: 234, w: 813.6, h: 452 }, 'device-space card coordinates scale to CSS before the crop');
  approx(st.focus.fx, 750 / 1600, 0.0001);
  approx(st.focus.fy, 460 / 900, 0.0001);

  s.F.lastCardRect = null;
  s.sandbox.t = 1100;
  s.F._pipTick();
  st = s.F.pipPreviewStats();
  const firstBack = plain(st.crop);
  assert.ok(firstBack.x > 343.2 && firstBack.x < 476, 'the card-to-dial pan eases instead of snapping');
  assert.ok(firstBack.w > 648 && firstBack.w < 813.6, 'the zoom out eases instead of snapping');
  for (let i = 0; i < 24; i++) { s.sandbox.t += 50; s.F._pipTick(); }
  st = s.F.pipPreviewStats();
  assert.ok(st.crop.w >= 648 - 0.01 && st.crop.w <= 648 + 8.01, 'the dial zoom settles within the width dead zone');
  approx(st.crop.h, st.crop.w / 1.8, 0.01);
  assert.ok(st.crop.x >= 476 - 16.01 && st.crop.x <= 476, 'the dial crop settles within the x dead zone');
  assert.ok(st.crop.y >= 270 - 14.01 && st.crop.y <= 270, 'the dial crop settles within the y dead zone');
  approx(st.focus.fx, 0.5, 0.022);
  approx(st.focus.fy, 0.5, 0.022);
});

test('PiP focus camera holds still inside its dead zone and eases big pans and card zooms', () => {
  const s = previewSandbox();
  s.F.geo = { cx: 800, cy: 450 };
  s.F.lastBubble = null;
  assert.equal(s.F.setPipPreview(s.target, { mode: 'focus' }), true);
  s.F._pipTick();
  const base = plain(s.F.pipPreviewStats().crop);
  assert.deepEqual(base, { x: 476, y: 270, w: 648, h: 360 });

  // Prompt bob (12 px) and dial jitter (10 px x / 8 px y) inside the dead zone never move the crop.
  s.F.geo = null;
  s.F.lastBubble = { cx: 800, cy: 401 };
  s.sandbox.t += 50;
  s.F._pipTick();
  s.F.lastBubble = { cx: 800, cy: 413 };
  s.sandbox.t += 50;
  s.F._pipTick();
  s.F.geo = { cx: 810, cy: 458 };
  s.sandbox.t += 50;
  s.F._pipTick();
  s.F.geo = { cx: 800, cy: 450 };
  s.sandbox.t += 50;
  s.F._pipTick();
  let st = s.F.pipPreviewStats();
  assert.deepEqual(plain(st.crop), base, 'jitter inside the dead zone holds the crop still');
  assert.deepEqual(plain(st.cam), { x: 476, y: 270, w: 648 });

  // A big pan eases over several frames instead of jumping in one.
  s.F.lastBubble = { cx: 1200, cy: 300 };
  s.F.geo = null;
  s.sandbox.t += 50;
  s.F._pipTick();
  const first = plain(s.F.pipPreviewStats().crop);
  const targetX = 1200 - 324, targetY = 300 + 49 - 180; // dial 49 px below the prompt, crop 648x360
  assert.ok(first.x > base.x && first.x < targetX, 'the pan starts toward the prompt');
  assert.ok(first.y < base.y && first.y > targetY, 'the crop eases vertically');
  assert.ok(targetX - first.x > 20, 'the first frame covers only part of the pan');
  assert.equal(first.w, base.w, 'a pan alone does not zoom');
  approx(first.h, 360);
  for (let i = 0; i < 24; i++) { s.sandbox.t += 50; s.F._pipTick(); }
  st = s.F.pipPreviewStats();
  assert.ok(targetX - st.crop.x >= -0.01 && targetX - st.crop.x <= 16.01, 'the settled pan stops within the x dead zone');
  assert.ok(st.crop.y - targetY >= -0.01 && st.crop.y - targetY <= 14.01, 'the settled pan stops within the y dead zone');
  approx(st.crop.w, 648, 0.01);
  approx(st.crop.h, 360, 0.01);
  approx(st.crop.w / st.crop.h, 1.8, 1e-3);

  // Opening the catch card zooms and pans smoothly and settles with the card inside its padded fit.
  s.F.lastCardRect = { x: 600, y: 250, w: 300, h: 420 };
  s.sandbox.t += 50;
  s.F._pipTick();
  const opened = plain(s.F.pipPreviewStats().crop);
  assert.ok(opened.w > 648 && opened.w < 813.6, 'the card zoom starts part-way');
  assert.ok(opened.h < 452 && opened.h > 360, 'height follows the eased width');
  approx(opened.w / opened.h, 1.8, 1e-3, 'aspect stays fixed while zooming');
  for (let i = 0; i < 24; i++) { s.sandbox.t += 50; s.F._pipTick(); }
  st = s.F.pipPreviewStats();
  assert.ok(st.crop.x <= 600 && st.crop.x + st.crop.w >= 900, 'the settled card crop holds the card horizontally');
  assert.ok(st.crop.y <= 250 && st.crop.y + st.crop.h >= 670, 'the settled card crop holds the card vertically');
  assert.ok(st.crop.w >= 813.6 - 4.01 && st.crop.w <= 813.6 + 0.01, 'the card zoom settles within the card dead zone');
  assert.ok(Math.abs(st.crop.x - 343.2) <= 4.01, 'card x within the card dead zone');
  assert.ok(Math.abs(st.crop.y - 234) <= 4.01, 'card y within the card dead zone');
  approx(st.crop.w / st.crop.h, 1.8, 1e-3, 'the settled card crop keeps the preview aspect');

  // A PiP resize that changes the preview aspect keeps the eased crop inside the board.
  s.target.width = 300; s.target.height = 300;
  s.sandbox.t += 50;
  s.F._pipTick();
  st = s.F.pipPreviewStats();
  approx(st.crop.w / st.crop.h, 1, 1e-3, 'the crop follows the new preview aspect');
  assert.ok(st.crop.x >= -0.01 && st.crop.y >= -0.01, 'the resized crop starts inside the board');
  assert.ok(st.crop.x + st.crop.w <= 1600.01 && st.crop.y + st.crop.h <= 900.01, 'no strip past the board edge after an aspect change');
  s.target.width = 360; s.target.height = 200;

  // Switching view resets the camera, so the first frame snaps to the target again.
  s.F.lastCardRect = null;
  s.F.geo = { cx: 800, cy: 450 };
  assert.equal(s.F.setPipPreviewMode('full'), 'full');
  assert.equal(s.F.setPipPreviewMode('focus'), 'focus');
  s.sandbox.t += 50;
  s.F._pipTick();
  st = s.F.pipPreviewStats();
  assert.deepEqual(plain(st.crop), { x: 476, y: 270, w: 648, h: 360 }, 'the first focus frame after a view switch snaps to the target');
});

test('PiP preview falls back to viewport center and reports no readable canvas cleanly', () => {
  const center = previewSandbox({ F: { running: false, geo: null, lastBubble: null, hint: null } });
  assert.equal(center.F.setPipPreview(center.target), true, 'a readable canvas attaches even with no focus geometry');
  center.F._pipTick();
  let st = center.F.pipPreviewStats();
  assert.equal(st.ready, true);
  assert.deepEqual(plain(st.focus), { fx: 0.5, fy: 0.5 });
  assert.deepEqual(plain(st.crop), { x: 476, y: 270, w: 648, h: 360 });

  const hint = previewSandbox({ F: { running: false, geo: null, lastBubble: null, hint: { x: 1200, y: 700 } } });
  assert.equal(hint.F.setPipPreview(hint.target), true);
  hint.F._pipTick();
  st = hint.F.pipPreviewStats();
  assert.deepEqual(plain(st.crop), { x: 876, y: 520, w: 648, h: 360 }, 'the hint location is the last focus fallback');

  const none = previewSandbox({ world: null, uiCanvas: null, hook: false, F: {} });
  assert.equal(none.F.setPipPreview(none.target), false, 'no canvas and no hook refuses preview');
  assert.equal(none.F._pipTick, null);
  assert.equal(none.F.pipPreviewStats().active, false);
  assert.equal(none.F.pipPreviewStats().ready, false);
  assert.ok(none.sandbox.clearedIntervals >= 1, 'the retry timer is cleared when attach fails');

  const hookOnly = previewSandbox({ world: null, uiCanvas: null, F: {} });
  assert.equal(hookOnly.F.setPipPreview(hookOnly.target), true, 'an installed render hook waits for the first canvas');
  hookOnly.F._pipTick();
  st = hookOnly.F.pipPreviewStats();
  assert.equal(st.active, true);
  assert.equal(st.ready, false, 'no canvas is not reported as a live frame');
  assert.equal(st.empty, 1);
  assert.equal(st.lastError, 'no-game-canvas');
  hookOnly.F.clearPipPreview();
  assert.equal(hookOnly.F._pipTick, null);

  // Before surfaces()/Pixi metadata exist, the fallback DOM scan keeps only display-sized
  // canvases: lofi.town's many 48x64 icon canvases must not be composed over the world.
  const fullWorld = { name: 'scan-world', width: 1454, height: 944, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1454, height: 944 }) };
  const fullOverlay = { name: 'scan-overlay', width: 1454, height: 944, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1454, height: 944 }) };
  const icon = { name: 'icon', width: 48, height: 64, isConnected: true, getBoundingClientRect: () => ({ left: 10, top: 10, width: 48, height: 64 }) };
  const scan = previewSandbox({ world: null, overlay: null, uiCanvas: null, canvases: [fullWorld, icon, fullOverlay], F: { running: false, geo: { cx: 727, cy: 472 }, lastBubble: null, hint: null } });
  assert.equal(scan.F.setPipPreview(scan.target), true, 'the fallback scan attaches from full-size canvases');
  scan.F._pipTick();
  st = scan.F.pipPreviewStats();
  assert.equal(st.layers, 2, 'only the full-size game layers are mirrored');
  assert.equal(scan.draws.length, 2, 'the 48x64 icon canvas is never drawn');
  assert.equal(scan.draws[0][0], fullWorld);
  assert.equal(scan.draws[1][0], fullOverlay);
  assert.deepEqual(plain(st.board), { w: 1454, h: 944 });
});

test('PiP preview ignores an icon canvas chosen as uiCanvas and never builds a scene from icons alone', () => {
  const icon = {
    name: 'icon', width: 48, height: 64, isConnected: true,
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 48, height: 64 }),
  };
  const withWorld = previewSandbox({ uiCanvas: icon });
  assert.equal(withWorld.F.setPipPreview(withWorld.target), true);
  withWorld.F._pipTick();
  let st = withWorld.F.pipPreviewStats();
  assert.equal(st.layers, 1, 'the icon is not composed over the world canvas');
  assert.equal(withWorld.draws.length, 1);
  assert.equal(withWorld.draws[0][0], withWorld.world);
  assert.deepEqual(plain(st.board), { w: 1600, h: 900 });
  withWorld.F.clearPipPreview();

  const fullWorld = { name: 'scan-world', width: 1454, height: 944, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1454, height: 944 }) };
  const fullOverlay = { name: 'scan-overlay', width: 1454, height: 944, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1454, height: 944 }) };
  const scan = previewSandbox({ world: null, uiCanvas: icon, canvases: [fullWorld, icon, fullOverlay], F: { running: false, geo: { cx: 727, cy: 472 }, lastBubble: null, hint: null } });
  assert.equal(scan.F.setPipPreview(scan.target), true, 'a tiny uiCanvas does not block the DOM scan');
  scan.F._pipTick();
  st = scan.F.pipPreviewStats();
  assert.equal(st.layers, 2);
  assert.equal(scan.draws.length, 2);
  assert.equal(scan.draws[0][0], fullWorld);
  assert.equal(scan.draws[1][0], fullOverlay);
  assert.deepEqual(plain(st.board), { w: 1454, h: 944 });
  scan.F.clearPipPreview();

  const onlyIcons = previewSandbox({ world: null, uiCanvas: icon, canvases: [icon], hook: false, F: { running: false } });
  assert.equal(onlyIcons.F.setPipPreview(onlyIcons.target), false, 'icon-only canvases are not a readable game scene');
  assert.equal(onlyIcons.F.pipPreviewStats().active, false);
  assert.equal(onlyIcons.F._pipTick, null);
});
