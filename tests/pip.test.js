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
