'use strict';
/**
 * Secret trophy card capture (TASK-2026-12-25-secret-trophy-card-capture) — T2-T6 behavior tests.
 *
 * One slot frame, validated card-node gating, actor evidence, failure reasons and diagnostics.
 * The autofish sections are sliced out by sentinels and compiled in a small sandbox with a fake
 * canvas, a fake game UI chain (the real card-node probe) and the real capture encoder.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const T = require('../src/timing.js');
const plain = (v) => JSON.parse(JSON.stringify(v));

const SRC = readFileSync(join(__dirname, '..', 'autofish.js'), 'utf8');
const PROBE_START = '  /* ------------------------------------------------- card node probe ---- */';
const PROBE_END = '  /* --------------------------------------------- end card node probe ---- */';
const ACTOR_START = '  /* ------------------------------------------------- actor input evidence ---- */';
const ACTOR_END = '  /* --------------------------------------------- end actor input evidence ---- */';
const RIM_MARK = '  /* --------------------------------------------------------- rim mask ---- */';

function sliceOf(startMark, endMark) {
  const start = SRC.indexOf(startMark);
  const end = SRC.indexOf(endMark, start + 1);
  assert.ok(start >= 0 && end > start, 'stable sentinels: ' + startMark.slice(2, 40));
  return SRC.slice(start, end);
}

function captureIntegrationSection() {
  return sliceOf('  function pickSettledCardSurface(box, settle) {', RIM_MARK);
}

/** A fake UI stage shaped like the live game: castUI.container under the UI container. */
function fakeUi() {
  const ui = { name: 'uiContainer', destroyed: false, visible: true, children: [] };
  const castC = { name: 'castUI.container', destroyed: false, visible: true, parent: ui };
  ui.children.push(castC);
  const fm = { name: 'FishingManager', destroyed: false, castUI: { container: castC } };
  const anim = { name: 'card-animated-sprite', currentFrame: 0, parent: null };
  const card = { name: 'card', zIndex: 11, cursor: 'pointer', destroyed: false, visible: true, parent: ui, children: [anim] };
  anim.parent = card;
  return { ui, castC, fm, card, anim };
}

function fakeCanvas(encoded) {
  return {
    width: 0, height: 0,
    getContext() {
      return {
        createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
        putImageData() {},
        drawImage() {},
      };
    },
    toBlob(cb, type) { encoded.push(type); cb({ size: 64, type }); },
  };
}

const SECRET_REC = { species: "Devil's Hole Pupfish", rarity: 'Secret', quality: 'Decent', weight: '0.01kg', value: '$1600' };

/**
 * Full integration harness: real card-node probe, real actor window, real slot helpers, real
 * recordCatch and the real captureCardBlob encoder over a mutable fake screen.
 */
function makeCaptureHarness(opts) {
  const o = opts || {};
  const W = o.W || 300, H = o.H || 200;
  const base = o.base || { x: 100, y: 50, w: 100, h: 100 };
  let clock = o.start || 1000;
  let rec = o.rec === undefined ? Object.assign({}, SECRET_REC) : o.rec;
  const screen = { d: new Uint8ClampedArray(W * H * 4), w: W, h: H };
  const pixelReads = [];
  const uiReads = [];
  const logs = [];
  const trophies = [];
  const taps = [];
  const timers = [];
  const encoded = [];
  const prompt = { cast: false };
  const listeners = {};
  const added = [];
  const removed = [];
  const fakeWindow = {
    addEventListener(type, fn, opt) { added.push({ type, opt }); (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn, opt) {
      removed.push({ type, opt });
      if (listeners[type]) listeners[type] = listeners[type].filter((f) => f !== fn);
    },
  };
  const chain = fakeUi();
  const holder = { fm: chain.fm };
  const gameHolder = { game: {} };

  function paintRect(color, x0, y0, w, h) {
    const xs = Math.max(0, Math.round(x0));
    const ys = Math.max(0, Math.round(y0));
    const x1 = Math.min(W, Math.round(x0 + w));
    const y1 = Math.min(H, Math.round(y0 + h));
    for (let y = ys; y < y1; y++) {
      for (let x = xs; x < x1; x++) {
        const i = (y * W + x) * 4;
        screen.d[i] = color[0]; screen.d[i + 1] = color[1]; screen.d[i + 2] = color[2];
        screen.d[i + 3] = color[3] === undefined ? 255 : color[3];
      }
    }
  }
  function clearScreen() { screen.d.fill(0); }
  function paint(name) {
    clearScreen();
    const b = base;
    if (name === 'settled') {
      paintRect([18, 18, 18, 255], b.x, b.y, b.w, b.h);
      const m = Math.max(2, Math.round(Math.min(b.w, b.h) * 0.05));
      paintRect([249, 238, 208, 255], b.x + m, b.y + m, b.w - 2 * m, b.h - 2 * m);
      paintRect([25, 25, 25, 255], b.x + b.w * 0.30, b.y + b.h * 0.32, b.w * 0.40, b.h * 0.10);
      paintRect([25, 25, 25, 255], b.x + b.w * 0.30, b.y + b.h * 0.55, b.w * 0.40, b.h * 0.08);
      paintRect([190, 120, 80, 255], b.x + b.w * 0.28, b.y + b.h * 0.72, b.w * 0.35, b.h * 0.06);
    } else if (name === 'gray') {
      paintRect([150, 150, 150, 255], b.x, b.y, b.w, b.h);
    } else if (name === 'black') {
      paintRect([8, 8, 8, 255], b.x, b.y, b.w, b.h);
    } else if (name === 'flash') {
      paintRect([255, 255, 255, 255], 0, 0, W, H);
    } else if (name === 'prompt') {
      paintRect([255, 255, 255, 255], W * 0.5 - W / 24, H * 0.5 - H / 40, W / 12, H / 20);
    } else if (name === 'dial') {
      paintRect([200, 200, 200, 255], b.x + b.w * 0.2, b.y + b.h * 0.4, b.w * 0.6, b.h * 0.05);
    }
  }
  // Optional WebGL-style shared readback buffer: every read reuses one Uint8Array view, like
  // readUIgl's glBuf. A stored frame that aliases it is overwritten by the next canvas read.
  const sharedBuf = { d: new Uint8Array(W * H * 4) };
  function readShared(x, y, w, h) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(W, Math.round(x + w));
    const y1 = Math.min(H, Math.round(y + h));
    const ww = x1 - x0, hh = y1 - y0;
    if (ww <= 0 || hh <= 0) return null;
    sharedBuf.d.fill(0);
    for (let row = 0; row < hh; row++) {
      const from = ((y0 + row) * W + x0) * 4;
      sharedBuf.d.set(screen.d.subarray(from, from + ww * 4), row * ww * 4);
    }
    return { d: sharedBuf.d.subarray(0, ww * hh * 4), w: ww, h: hh, x: x0, y: y0 };
  }
  function cropFrom(buf, x, y, w, h) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(buf.w, Math.round(x + w));
    const y1 = Math.min(buf.h, Math.round(y + h));
    const ww = x1 - x0, hh = y1 - y0;
    if (ww <= 0 || hh <= 0) return null;
    const d = new Uint8ClampedArray(ww * hh * 4);
    for (let row = 0; row < hh; row++) {
      const from = ((y0 + row) * buf.w + x0) * 4;
      d.set(buf.d.subarray(from, from + ww * 4), row * ww * 4);
    }
    return { d, w: ww, h: hh, x: x0, y: y0 };
  }

  const F = {
    parseCatch: () => rec,
    pendingWin: o.pendingWin === undefined ? { closedAt: 1000, presses: 1, verdict: 'hit' } : o.pendingWin,
    opts: { trophyAnimMs: 450, trophySettleMs: 2500 },
    lastCardRect: base, trophyWaitAt: 0, trophySettledAt: 0, trophyCore: null,
    catches: [], stats: {}, needsSeat: true, txtAt: 0, attempt: null, logUrl: null,
    onCatchCue: () => {}, onCatch: () => {},
    onTrophy: (row, blob, why, meta) => trophies.push({ row, blob, why, meta }),
  };
  const uiCanvas = { width: W, height: H };
  const document = {
    createElement: () => fakeCanvas(encoded),
  };
  const sandbox = {
    F, uiCanvas, gameCanvas: null, logProfile: 'default', document,
    now: () => clock,
    readUIDevice: (x, y, w, h) => { uiReads.push({ x, y, w, h }); return o.sharedBuffer ? readShared(x, y, w, h) : cropFrom(screen, x, y, w, h); },
    readCanvasPixels: (c, x, y, w, h) => { pixelReads.push({ c, x, y, w, h }); return o.sharedBuffer ? readShared(x, y, w, h) : cropFrom(screen, x, y, w, h); },
    innerCardBox: T.innerCardBox, isCardSettled: T.isCardSettled, isCardFramePlausible: T.isCardFramePlausible,
    cardInkMetrics: T.cardInkMetrics, cardFrameSteady: T.cardFrameSteady, fitCardAspect: T.fitCardAspect,
    padCardBox: T.padCardBox, stripCardScrim: T.stripCardScrim, stripCardSpecks: T.stripCardSpecks,
    captureCropTouchesEdge: T.captureCropTouchesEdge,
    isTrophyCatch: (r) => !!(r && (r.rarity === 'Secret' || r.rarity === 'Christmas' || r.rarity === 'Halloween' ||
      r.rarity === 'Epic' || r.rarity === 'Legendary' || r.shiny || r.golden)),
    describeCatch: () => ({ rarity: rec && rec.rarity, shiny: !!(rec && rec.shiny), golden: !!(rec && rec.golden), derived: false }),
    cardBox: () => base,
    L: (msg, extra) => logs.push({ msg, extra }),
    clearPendingWin: () => { F.pendingWin = null; },
    clearResultMissing: () => {}, resolveAttempt: () => {},
    addToLog: () => ({}), loadLedger: () => ({}), trimLog: () => {}, saveLedger: () => true,
    tap: (x, y) => { taps.push({ x, y }); return true; },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    castPromptBubble: () => (prompt.cast ? { kind: 'cast' } : null),
    reelPromptBubble: () => null,
    window: fakeWindow,
    castGame: () => gameHolder.game,
    fishingManager: () => holder.fm,
  };
  const code = sliceOf(PROBE_START, PROBE_END) + '\n' + sliceOf(ACTOR_START, ACTOR_END) + '\n' + captureIntegrationSection() +
    '\nthis.api = { recordCatch: F.recordCatch, openInputWindow, closeInputWindow, inputEvidence, noteAutoInput, noteAttemptLostDiag, exportDiag, pushTrophyDiag, trophyDiagBuild, sampleTrophyFrame, trophyFrame, clearTrophyFrame, trophyGrowth, trophyPadBox, cardNodeState, resetCardNodeWindow, captureCardBlob };';
  vm.runInNewContext(code, sandbox);

  return {
    F, base, W, H, screen, sharedBuf, pixelReads, uiReads, logs, trophies, taps, timers, encoded, prompt, added, removed,
    chain, holder, gameHolder, uiCanvas, sandbox, api: sandbox.api,
    setTime(t) { clock = t; },
    setRec(r) { rec = r; },
    setPrompt(cast) { prompt.cast = !!cast; },
    paint, clearScreen, cropScreen: (x, y, w, h) => cropFrom(screen, x, y, w, h),
    showCard() { chain.card.destroyed = false; chain.ui.children.push(chain.card); },
    removeCard() { chain.card.destroyed = true; chain.ui.children = chain.ui.children.filter((c) => c !== chain.card); },
    dispatch(type, ev) { for (const fn of (listeners[type] || []).slice()) fn(ev); },
    record() { return sandbox.api.recordCatch({ cx: 1, cy: 1, frac: 0.3 }); },
    capture(opts2) {
      let result = null;
      sandbox.api.captureCardBlob({}, uiCanvas, (blob, reason, meta) => { result = { blob, reason, meta }; }, opts2 || {});
      return result;
    },
  };
}

/** Validate the probe with one on-time trophy catch, then reset for the next pending catch. */
function primeValidated(h) {
  h.showCard();
  h.setPrompt(false);
  h.paint('settled');
  h.setTime(1000);
  h.api.openInputWindow();
  assert.equal(h.record(), 'trophy-wait', 'the validation catch starts the steady wait');
  h.setTime(1500);
  assert.equal(h.record(), 'logged', 'the validation catch finishes');
  assert.ok(h.trophies.length === 1 && h.trophies[0].blob, 'the validation catch stores a PNG');
  assert.equal(h.F.cardNodeEverSeen, true, 'the probe is validated for the session');
  h.removeCard();
  h.F.trophyWaitAt = 0; h.F.trophySettledAt = 0; h.F.trophyCore = null;
  h.F.pendingWin = { closedAt: 1600, presses: 1, verdict: 'hit' };
  h.F.trophySlot = null; h.F.trophyDiagRing = []; h.F.lastTrophyDiag = null;
  h.trophies.length = 0; h.logs.length = 0; h.taps.length = 0;
  h.pixelReads.length = 0; h.uiReads.length = 0; h.timers.length = 0;
  h.setTime(1600);
  h.api.openInputWindow();
  return h;
}

/**
 * recordCatch only (no captureCardBlob in scope) with a stubbed encoder and probe, for the
 * encoder-reason pass-through rules.
 */
function makeRecordStubHarness(captureImpl, probe) {
  const clock = { t: 1000 };
  const logs = [];
  const trophies = [];
  const timerCalls = [];
  const box = { x: 10, y: 10, w: 20, h: 20 };
  const F = {
    parseCatch: () => ({ species: 'Narwhal', rarity: 'Christmas', quality: 'Decent', weight: '1kg', value: '$800' }),
    pendingWin: null, opts: { trophyAnimMs: 450, trophySettleMs: 2500 },
    lastCardRect: box, trophyWaitAt: 0, trophySettledAt: 0, trophyCore: null, trophyRetryPending: false,
    catches: [], stats: {}, needsSeat: true, txtAt: 0, attempt: null, logUrl: null,
    onCatchCue: () => {}, onCatch: () => {},
    onTrophy: (row, blob, why, meta) => trophies.push({ row, blob, why, meta }),
  };
  const probeState = probe || { available: true, everSeen: true, present: false, animFrame: -1, childCount: 0, firstSeenAt: 900, lastSeenAt: 950, goneAt: 1000 };
  const sandbox = {
    F, uiCanvas: { width: 100, height: 100 }, gameCanvas: null, logProfile: 'default', now: () => clock.t,
    readUIDevice: () => null, readCanvasPixels: () => null,
    pickSettledCardSurface: () => null,
    innerCardBox: T.innerCardBox, isCardSettled: T.isCardSettled, isCardFramePlausible: T.isCardFramePlausible,
    cardInkMetrics: T.cardInkMetrics, cardFrameSteady: T.cardFrameSteady,
    isTrophyCatch: () => true,
    describeCatch: () => ({ rarity: 'Christmas', shiny: false, golden: false, derived: false }),
    cardBox: () => box,
    cardNodeState: () => probeState,
    inputEvidence: () => ({ lastTapAt: 0, lastSpaceAt: 0, trustedPointerAt: 0, trustedSpaceAt: 0 }),
    closeInputWindow: () => {}, padCardBox: (b) => b, castPromptBubble: () => null, reelPromptBubble: () => null,
    L: (msg, extra) => logs.push({ msg, extra }),
    clearPendingWin: () => { F.pendingWin = null; }, clearResultMissing: () => {}, resolveAttempt: () => {},
    addToLog: () => ({}), loadLedger: () => ({}), trimLog: () => {}, saveLedger: () => true,
    captureCardBlob: captureImpl,
    tap: () => {}, setTimeout: (fn) => { timerCalls.push(fn); return timerCalls.length; }, clearTimeout: () => {},
  };
  const helperFrom = SRC.indexOf('  /** Keep the settle deadline running');
  const helperTo = SRC.indexOf('  /**\n   * Maximum stored capture width', helperFrom);
  const from = SRC.indexOf('  /** Dark Secret/event cards can be almost entirely ink');
  const to = SRC.indexOf(RIM_MARK, from + 1);
  assert.ok(from > 0 && to > from && helperFrom > 0 && helperTo > helperFrom, 'recordCatch has stable sentinels');
  vm.runInNewContext(SRC.slice(helperFrom, helperTo) + SRC.slice(from, to) +
    '\nthis.api = { recordCatch: F.recordCatch, exportDiag, clearTrophyFrame };', sandbox);
  return { F, sandbox, logs, trophies, clock, timerCalls, probe: probeState };
}

/* --------------------------------------------------------------- T3 tests ---- */

test('the diagnostics ring is bounded, additive and carries only the contract fields', () => {
  const HELPERS_START = '  /* ------------------------------------------------- trophy capture helpers ---- */';
  const HELPERS_END = '  /* --------------------------------------------- end trophy capture helpers ---- */';
  const helpers = sliceOf(HELPERS_START, HELPERS_END);
  let clock = 100;
  const F = { trophySlot: null };
  const prompt = { cast: false };
  const sandbox = {
    F, now: () => clock,
    cardNodeState: () => ({ available: true, everSeen: false, present: false, animFrame: -1, childCount: 0, firstSeenAt: 0, lastSeenAt: 0, goneAt: 0 }),
    castPromptBubble: () => (prompt.cast ? { kind: 'cast' } : null),
    reelPromptBubble: () => null,
    inputEvidence: () => ({ lastTapAt: 11, lastSpaceAt: 22, trustedPointerAt: 33, trustedSpaceAt: 44 }),
    closeInputWindow: () => {}, padCardBox: (b) => b, readCanvasPixels: () => null,
  };
  vm.runInNewContext(helpers + '\nthis.api = { trophyDiagBuild, pushTrophyDiag, exportDiag, trophySnapshotDiag };', sandbox);
  const api = sandbox.api;
  for (let i = 0; i < 12; i++) {
    clock = 100 + i;
    api.pushTrophyDiag(api.trophyDiagBuild('capture', i === 0 ? 'inner-not-settled' : null, { species: 'Megalodon', rarity: 'Secret' }, null, null, false).entry);
  }
  const ring = api.exportDiag();
  assert.equal(ring.length, 10, 'the ring keeps at most 10 entries');
  assert.equal(ring[0].reason, null, 'the oldest entries are dropped first');
  assert.equal(ring[9].reason, null);
  assert.equal(ring[ring.length - 1].t, 111, 'the newest entry is last');
  ring.push({ forged: true });
  assert.equal(api.exportDiag().length, 10, 'exportDiag returns a copy');

  prompt.cast = true;
  clock = 500;
  const e = api.trophyDiagBuild('capture', 'card-dismissed-before-settle', { species: 'Megalodon', rarity: 'Secret' }, { opaqueFrac: 0.5 }, null, true).entry;
  assert.deepEqual(Object.keys(e).sort(),
    ['cardNode', 'ink', 'inputs', 'phase', 'promptVisible', 'rarity', 'reason', 'snapshot', 'species', 'surfaceAtEnd', 't'],
    'the entry carries exactly the diagnostics contract');
  assert.deepEqual(Object.keys(e.cardNode).sort(),
    ['animFrame', 'available', 'childCount', 'everSeen', 'firstSeenAt', 'goneAt', 'lastSeenAt', 'mismatch', 'validated'],
    'the card-node timeline is the probe contract plus validated and mismatch');
  assert.deepEqual(Object.keys(e.inputs).sort(), ['lastSpaceAt', 'lastTapAt', 'trustedPointerAt', 'trustedSpaceAt']);
  assert.deepEqual(plain(e.snapshot), { present: false, at: 0, settled: false, nodePresent: false, source: null, ageMs: null });
  assert.equal(e.surfaceAtEnd, 'prompt', 'a visible cast/reel prompt is named, never stored as an error');
  assert.equal(e.promptVisible, true);
  assert.equal(e.t, 500);
  assert.equal(e.cardNode.validated, false, 'an unvalidated probe is never marked validated');
  assert.equal(e.cardNode.mismatch, true);
  assert.deepEqual(plain(e.ink), { opaqueFrac: 0.5 });
  const text = JSON.stringify(e).toLowerCase();
  assert.equal(/key|text|password|token/.test(text.replace(/"[a-z]*at[a-z]*"/g, '')), false, 'no keys, text or PII are stored');
});

test('a pre-text dismissal writes one pre-text diagnostic with timeline and inputs and no capture record', () => {
  const h = makeCaptureHarness({ W: 300, H: 200 });
  h.setTime(1000);
  h.api.openInputWindow();
  h.showCard();
  let st = h.api.cardNodeState(false);
  assert.equal(st.present, true, 'the card node is seen before text parses');
  assert.equal(st.firstSeenAt, 1000);
  h.api.noteAutoInput('tap');
  h.setTime(1050); h.dispatch('pointerdown', { isTrusted: true });
  h.setTime(1100); h.dispatch('keydown', { isTrusted: true, code: 'Space' });
  h.removeCard();
  h.setTime(1200); h.setPrompt(true);
  st = h.api.cardNodeState(false);
  assert.equal(st.present, false);
  assert.equal(st.goneAt, 1200);

  const ref = h.api.noteAttemptLostDiag();
  assert.deepEqual(plain(ref), { t: 1200, reason: 'card-dismissed-before-settle', phase: 'pre-text' });
  assert.equal(h.F.lastTrophyDiag, ref, 'the attempt-loss log reference is kept on F');
  const ring = h.api.exportDiag();
  assert.equal(ring.length, 1, 'one pre-text entry is written');
  const e = ring[0];
  assert.equal(e.phase, 'pre-text');
  assert.equal(e.reason, 'card-dismissed-before-settle');
  assert.equal(e.species, null);
  assert.equal(e.rarity, null);
  assert.equal(e.ink, null);
  assert.equal(e.t, 1200);
  assert.equal(e.surfaceAtEnd, 'prompt');
  assert.equal(e.promptVisible, true);
  assert.equal(e.snapshot.present, false);
  assert.equal(e.cardNode.validated, false, 'no strict pixel card matched before text, so the probe is unvalidated');
  assert.equal(e.cardNode.everSeen, false);
  assert.equal(e.cardNode.firstSeenAt, 1000);
  assert.equal(e.cardNode.lastSeenAt, 1000);
  assert.equal(e.cardNode.goneAt, 1200);
  assert.equal(e.cardNode.animFrame, -1);
  assert.deepEqual(plain(e.inputs), { lastTapAt: 1000, lastSpaceAt: 0, trustedPointerAt: 1050, trustedSpaceAt: 1100 });
  assert.equal(h.F.trophySlot, null);
  assert.equal(h.F.inputWindowOpen, false, 'the actor listener is removed at attempt loss');
  assert.equal(h.trophies.length, 0, 'no trophy record or captureError is created for a catch that did not land');

  // No card-node sighting in the window means no entry.
  h.F.cardNodeFirstAt = null; h.F.cardNodeLastAt = null; h.F.cardNodeGoneAt = null;
  assert.equal(h.api.noteAttemptLostDiag(), null);
  assert.equal(h.api.exportDiag().length, 1, 'no entry without a card-node sighting');
});

/* --------------------------------------------------------------- T4-T6 tests ---- */

test('a settled Secret card capture stores a PNG from the one slot frame and clears it at the end', () => {
  const h = makeCaptureHarness({ W: 300, H: 200, base: { x: 100, y: 50, w: 100, h: 100 } });
  h.paint('settled');
  const inner = T.innerCardBox(h.base, 0.6);
  const innerRaw = h.cropScreen(inner.x, inner.y, inner.w, inner.h);
  const ink = T.cardInkMetrics(innerRaw);
  assert.equal(T.isCardSettled(ink, { minCream: 0.02 }), true, 'the fixture is a settled Secret card frame');
  assert.equal(T.isCardFramePlausible(ink), true, 'the fixture is a plausible card frame');

  h.showCard();
  h.setTime(1000);
  h.api.openInputWindow();
  assert.equal(h.record(), 'trophy-wait', 'the first settled frame only sets the steady reference');
  assert.ok(h.F.trophySlot, 'a slot frame is stored after trophy text parses');
  const slotBox = h.api.trophyPadBox(h.base, 300, 200);
  assert.deepEqual(plain(h.F.trophySlot.box), plain(slotBox), 'the slot stores the full padded card box');
  assert.equal(h.F.trophySlot.canvasW, 300);
  assert.equal(h.F.trophySlot.canvasH, 200);
  assert.equal(h.F.trophySlot.settled, true);
  assert.equal(h.F.trophySlot.nodePresent, true);
  assert.equal(h.F.trophySlot.raw.w * h.F.trophySlot.raw.h * 4, slotBox.w * slotBox.h * 4, 'the slot holds one RGBA crop');
  assert.equal(h.pixelReads.length, 1, 'one full padded slot read on the first tick');
  assert.deepEqual({ x: h.pixelReads[0].x, y: h.pixelReads[0].y, w: h.pixelReads[0].w, h: h.pixelReads[0].h }, plain(slotBox));
  assert.equal(h.uiReads.length, 1, 'the settle probe reads the inner box once');

  h.setTime(1100);
  assert.equal(h.record(), 'trophy-wait', 'a moving hold keeps waiting');
  assert.equal(h.pixelReads.length, 1, 'the slot read is throttled under 143 ms');
  h.setTime(1150);
  assert.equal(h.record(), 'trophy-wait');
  assert.equal(h.pixelReads.length, 2, '150 ms later replaces the one slot');
  assert.equal(h.F.trophySlot.at, 1150, 'the slot time follows the latest sample');

  h.setTime(1500);
  assert.equal(h.record(), 'logged', 'the steady hold and 450 ms reveal wait complete');
  assert.equal(h.trophies.length, 1, 'one trophy result is delivered');
  const t = h.trophies[0];
  assert.ok(t.blob && t.blob.size === 64, 'a PNG is stored');
  assert.equal(t.why, null);
  assert.equal(t.meta.frameSource, 'snapshot', 'the PNG is encoded from the stored slot frame');
  assert.equal(t.meta.settled, true);
  assert.equal(t.meta.fallback, null);
  assert.equal(t.meta.cardNodeSeen, true);
  assert.equal(t.meta.cardNodeMismatch, false);
  assert.equal(t.meta.snapshotAgeMs, 0);
  assert.equal(t.meta.extra, 0, 'the default padded box already holds the card');
  assert.deepEqual(plain(t.meta.box), T.padCardBox(h.base, 300, 200, 0));
  assert.ok(t.meta.box.x <= h.base.x && t.meta.box.y <= h.base.y &&
    t.meta.box.x + t.meta.box.w >= h.base.x + h.base.w &&
    t.meta.box.y + t.meta.box.h >= h.base.y + h.base.h, 'the crop contains the card box');
  assert.equal(h.F.trophySlot, null, 'the slot is cleared at catch end');
  assert.equal(h.F.inputWindowOpen, false, 'the actor listener is removed at catch end');
  assert.equal(h.F.inputListenerOn, false);

  const ring = h.api.exportDiag();
  assert.ok(ring.length >= 1, 'the capture writes a diagnostics entry');
  const e = ring[ring.length - 1];
  assert.equal(e.phase, 'capture');
  assert.equal(e.reason, null);
  assert.equal(e.species, "Devil's Hole Pupfish");
  assert.equal(e.rarity, 'Secret');
  assert.equal(e.snapshot.present, true, 'the diagnostic captured the slot state before it cleared');
  assert.equal(e.cardNode.validated, true);
  assert.equal(e.cardNode.everSeen, true);
  assert.equal(e.cardNode.firstSeenAt, 1000);
  assert.equal(e.inputs.lastTapAt, 0);
  assert.equal(e.surfaceAtEnd, null);
});

test('the slot holds one frame, samples only after settled trophy text, and non-trophy catches never sample', () => {
  const secret = Object.assign({}, SECRET_REC);

  const nonTrophy = makeCaptureHarness({ W: 300, H: 200, rec: { species: 'Minnow', rarity: 'Common', quality: 'Decent', weight: '0.1kg', value: '$5' } });
  nonTrophy.showCard();
  nonTrophy.paint('settled');
  nonTrophy.setTime(1000);
  nonTrophy.api.openInputWindow();
  assert.equal(nonTrophy.record(), 'logged', 'a non-trophy catch logs at once');
  assert.equal(nonTrophy.pixelReads.length, 0, 'non-trophy catches do no extra readback');
  assert.equal(nonTrophy.uiReads.length, 0, 'non-trophy catches do not run the settle probe');
  assert.equal(nonTrophy.F.trophySlot == null, true, 'no slot frame is created for a non-trophy catch');
  assert.equal(nonTrophy.trophies.length, 0, 'no trophy capture runs for a non-trophy catch');
  assert.equal(nonTrophy.api.exportDiag().length, 0);

  const pending = makeCaptureHarness({ W: 300, H: 200, rec: null });
  pending.showCard();
  pending.paint('settled');
  pending.setTime(1000);
  pending.api.openInputWindow();
  assert.equal(pending.record(), 'pending', 'unparsed card text waits');
  assert.equal(pending.pixelReads.length, 0, 'no sample is taken before trophy text parses');
  assert.equal(pending.uiReads.length, 0);
  assert.equal(pending.F.trophySlot == null, true, 'no slot frame exists before trophy text parses');
  pending.setRec(secret);
  pending.setTime(1100);
  assert.equal(pending.record(), 'trophy-wait', 'sampling starts only after text parses');
  assert.ok(pending.F.trophySlot, 'the settled frame is sampled once the trophy text is known');
  assert.equal(pending.pixelReads.length, 1);
});

test('a cleared canvas after the slot sample still stores the card frame as a snapshot', () => {
  const h = makeCaptureHarness({ W: 300, H: 200, base: { x: 100, y: 50, w: 100, h: 100 } });
  h.showCard();
  h.paint('settled');
  h.setTime(1000);
  h.api.openInputWindow();
  assert.equal(h.record(), 'trophy-wait');
  assert.ok(h.F.trophySlot, 'the settled card frame is in the slot while the node is present');
  const slotBox = plain(h.F.trophySlot.box);

  // The card is dismissed and the game draws the CAST prompt over the cleared canvas.
  h.removeCard();
  h.paint('prompt');
  h.setPrompt(true);
  h.setTime(1100);
  assert.equal(h.record(), 'logged', 'the node gone ends the wait at once');
  assert.equal(h.trophies.length, 1);
  const t = h.trophies[0];
  assert.ok(t.blob && t.blob.size > 0, 'the PNG comes from the slot, not the cleared canvas');
  assert.equal(t.why, null);
  assert.equal(t.meta.frameSource, 'snapshot');
  assert.equal(t.meta.snapshotAgeMs, 100, 'the slot age is recorded');
  assert.equal(t.meta.settled, true);
  assert.equal(t.meta.cardNodeSeen, true);
  assert.equal(t.meta.cardNodeMismatch, false);
  assert.ok(t.meta.box.x >= slotBox.x && t.meta.box.y >= slotBox.y &&
    t.meta.box.x + t.meta.box.w <= slotBox.x + slotBox.w &&
    t.meta.box.y + t.meta.box.h <= slotBox.y + slotBox.h, 'the stored crop stays inside the slot frame');
  assert.equal(h.pixelReads.length, 1, 'no live canvas read at encode time');
  assert.equal(h.F.trophySlot, null, 'the slot is cleared at catch end');

  const ring = h.api.exportDiag();
  const e = ring[ring.length - 1];
  assert.equal(e.phase, 'capture');
  assert.equal(e.surfaceAtEnd, 'prompt', 'the prompt at the end is recorded as a diagnostic field');
  assert.equal(e.promptVisible, true);
  assert.equal(e.snapshot.present, true, 'the stored slot is reported before it clears');
  assert.equal(e.snapshot.at, 1000);
  assert.equal(e.cardNode.firstSeenAt, 1000);
  assert.equal(e.cardNode.goneAt, 1100);
  assert.equal(e.cardNode.validated, true);
});

test('a validated card node seen then gone before any usable slot ends in one tick with card-dismissed-before-settle', () => {
  const h = makeCaptureHarness({ W: 300, H: 200 });
  primeValidated(h);
  h.showCard();
  h.paint('flash');
  h.setPrompt(false);
  h.setTime(1700);
  assert.equal(h.record(), 'trophy-wait', 'a white flash fills no slot');
  assert.equal(h.F.trophySlot, null, 'the flash is never accepted as a plausible card frame');

  h.setTime(1710); h.api.noteAutoInput('tap');
  h.setTime(1720); h.dispatch('pointerdown', { isTrusted: true });
  h.setTime(1730); h.dispatch('keydown', { isTrusted: true, code: 'Space' });
  h.removeCard();
  h.paint('prompt');
  h.setPrompt(true);
  h.setTime(1740);
  assert.equal(h.record(), 'logged', 'the wait ends in the same tick the node is destroyed');
  assert.equal(h.F.trophySlot, null, 'no usable slot frame existed');
  assert.equal(h.trophies.length, 1, 'one honest failure result is delivered');
  const t = h.trophies[0];
  assert.equal(t.blob, null, 'no PNG is stored');
  assert.equal(t.why, 'card-dismissed-before-settle');
  assert.equal(h.F.trophyRetryPending, false, 'a gone validated card never retries against the prompt');
  assert.equal(h.timers.length, 0, 'no retry watchdog is armed');
  assert.equal(h.trophies[0].meta, null);

  const ring = h.api.exportDiag();
  const e = ring[ring.length - 1];
  assert.equal(e.phase, 'capture');
  assert.equal(e.reason, 'card-dismissed-before-settle');
  assert.equal(e.species, "Devil's Hole Pupfish");
  assert.equal(e.surfaceAtEnd, 'prompt');
  assert.equal(e.promptVisible, true);
  assert.equal(e.cardNode.available, true);
  assert.equal(e.cardNode.validated, true);
  assert.equal(e.cardNode.everSeen, true);
  assert.equal(e.cardNode.firstSeenAt, 1700);
  assert.equal(e.cardNode.lastSeenAt, 1700);
  assert.equal(e.cardNode.goneAt, 1740);
  assert.equal(e.cardNode.mismatch, false);
  assert.deepEqual(plain(e.inputs), { lastTapAt: 1710, lastSpaceAt: 0, trustedPointerAt: 1720, trustedSpaceAt: 1730 });
  assert.equal(e.snapshot.present, false);
  assert.ok(e.ink, 'the flash ink is kept in the diagnostic entry');
  assert.equal(h.F.inputWindowOpen, false, 'the actor window closes at capture end');
});

test('an unvalidated or unavailable probe keeps the pixel gates and records the measured prompt as surfaceAtEnd', () => {
  const measured = { opaqueFrac: 0.1427, white: 0.546, cream: 0.547, dark: 0.253 };
  assert.equal(T.isCardFramePlausible(measured), false, 'the measured CAST prompt ink fails the plausibility gate');
  assert.equal(T.isCardSettled(measured, { minCream: 0.02 }), false, 'the measured CAST prompt ink fails the Secret settle gate');
  const runPromptCase = (available) => {
    const h = makeCaptureHarness({ W: 300, H: 200 });
    if (!available) h.holder.fm = null;
    h.paint('prompt');
    h.setPrompt(true);
    h.setTime(1000);
    h.api.openInputWindow();
    assert.equal(h.record(), 'trophy-wait', 'a prompt frame starts the settle wait');
    h.setTime(2000);
    assert.equal(h.record(), 'trophy-wait', 'the 2500 ms cap has not expired');
    h.setTime(3500);
    assert.equal(h.record(), 'logged', 'the 2500 ms cap ends the wait');
    assert.equal(h.trophies.length, 0, 'the first attempt is the settlement miss');
    assert.equal(h.F.trophyRetryPending, true, 'the existing one-retry path still runs');
    assert.equal(h.F.trophyRetryAt, 3680, 'the retry waits 180 ms');
    assert.equal(typeof h.F.trophyRetryDue, 'function');
    assert.ok(h.logs.some((l) => l.msg === 'trophy settle timeout' && l.extra && l.extra.reason === 'inner-not-settled' && l.extra.cardNode && l.extra.inputs && l.extra.snapshot && 'surfaceAtEnd' in l.extra), 'the timeout event carries diagnostics and a reason');
    const timeoutLog = h.logs.find((l) => l.msg === 'trophy settle timeout');
    assert.deepEqual(Object.keys(timeoutLog.extra).sort(),
      ['cardNode', 'elapsedMs', 'ink', 'inputs', 'rarity', 'reason', 'snapshot', 'species', 'surfaceAtEnd'],
      'the timeout event keeps its exact diagnostics key set');
    h.setTime(3680);
    h.F.trophyRetryDue();
    assert.equal(h.trophies.length, 1, 'the retry delivers one failure result');
    assert.equal(h.trophies[0].blob, null, 'the measured prompt never produces a PNG');
    assert.equal(h.trophies[0].why, 'inner-not-settled', 'existing gates reject the prompt');
    const failLog = h.logs.find((l) => l.msg === 'trophy capture failed');
    assert.ok(failLog, 'the failed capture logs its evidence');
    assert.deepEqual(Object.keys(failLog.extra).sort(),
      ['cardNode', 'ink', 'inputs', 'promptVisible', 'rarity', 'reason', 'snapshot', 'species', 'surfaceAtEnd'],
      'the capture-failed event keeps its exact diagnostics key set');
    assert.equal(h.F.trophyRetryPending, false);
    assert.equal(h.F.trophySlot, null);
    const ring = h.api.exportDiag();
    const timeout = ring.find((e) => e.phase === 'settle-timeout');
    assert.ok(timeout, 'the timeout writes a ring entry');
    assert.equal(timeout.reason, 'inner-not-settled');
    assert.equal(timeout.surfaceAtEnd, 'prompt');
    assert.equal(timeout.promptVisible, true);
    assert.ok(timeout.ink, 'the timeout entry keeps the ink metrics');
    assert.equal(timeout.cardNode.available, available);
    assert.equal(timeout.cardNode.validated, false);
    assert.equal(timeout.snapshot.present, false);
    const last = ring[ring.length - 1];
    assert.equal(last.phase, 'capture');
    assert.equal(last.reason, 'inner-not-settled');
    assert.equal(last.surfaceAtEnd, 'prompt');
    assert.equal(last.promptVisible, true);
    assert.equal(last.cardNode.available, available);
    assert.equal(last.cardNode.validated, false);
    assert.equal(last.cardNode.everSeen, false);
    return h;
  };
  runPromptCase(true);
  runPromptCase(false);
});

test('a validated card node gone after a plausible unsettled slot frame stores the slot as a flagged fallback', () => {
  const h = makeCaptureHarness({ W: 300, H: 200 });
  primeValidated(h);
  h.showCard();
  h.paint('gray');
  h.setPrompt(false);
  h.setTime(1700);
  assert.equal(h.record(), 'trophy-wait', 'a plausible but unsettled frame only fills the slot');
  assert.ok(h.F.trophySlot, 'the plausible frame is sampled while the validated node is present');
  assert.equal(h.F.trophySlot.settled, false);
  assert.equal(h.F.trophySlot.nodePresent, true);
  assert.equal(h.F.trophySlot.raw.w, h.api.trophyPadBox(h.base, 300, 200).w);
  h.removeCard();
  h.setTime(1800);
  assert.equal(h.record(), 'logged', 'the node gone ends the wait at once');
  assert.equal(h.trophies.length, 1);
  const t = h.trophies[0];
  assert.ok(t.blob && t.blob.size > 0, 'the slot frame is stored even though it never settled');
  assert.equal(t.why, null, 'a flagged fallback is not an error');
  assert.equal(t.meta.frameSource, 'snapshot');
  assert.equal(t.meta.fallback, 'inner-not-settled');
  assert.equal(t.meta.settled, false);
  assert.equal(t.meta.cardNodeSeen, true);
  assert.equal(t.meta.snapshotAgeMs, 100);
  assert.equal(h.F.trophySlot, null);
});

test('a validated probe that never sees the node in the window stores no PNG for gift-box, overlay, dial, flash or hole frames', () => {
  for (const frame of ['flash', 'black', 'gray', 'dial', 'transparent', 'prompt']) {
    const h = makeCaptureHarness({ W: 300, H: 200 });
    primeValidated(h);
    h.paint(frame);
    h.setPrompt(frame === 'prompt');
    h.setTime(1700);
    assert.equal(h.record(), 'trophy-wait', frame + ': a validated probe with no node waits out the cap');
    assert.equal(h.F.trophySlot, null, frame + ': no sample is taken while the validated node is absent');
    h.setTime(4200);
    assert.equal(h.record(), 'logged', frame + ': the cap ends the wait');
    assert.equal(h.trophies.length, 1, frame + ': one result is delivered');
    assert.equal(h.trophies[0].blob, null, frame + ': no PNG is stored');
    assert.equal(h.trophies[0].why, 'no-card-frame', frame + ': the mapped reason names the missing card frame');
    assert.equal(h.F.trophySlot, null, frame + ': the slot stays empty');
    assert.equal(h.F.trophyRetryPending, false, frame + ': a validated absent node never retries');
    assert.equal(h.timers.length, 0, frame + ': no retry watchdog is armed');
    assert.equal(h.pixelReads.length, 0, frame + ': no slot readback happens without a card node');
    const ring = h.api.exportDiag();
    const e = ring[ring.length - 1];
    assert.equal(e.reason, 'no-card-frame');
    assert.equal(e.cardNode.validated, true);
    assert.equal(e.cardNode.everSeen, true);
    assert.equal(e.cardNode.firstSeenAt, 0, frame + ': no node was seen in this window');
    assert.equal(e.snapshot.present, false);
  }
});

test('a validated probe that sees strict card pixels while the node is absent fails closed with cardNodeMismatch', () => {
  // The node was never seen in this trophy window.
  let h = makeCaptureHarness({ W: 300, H: 200 });
  primeValidated(h);
  h.paint('settled');
  h.setPrompt(false);
  h.setTime(1700);
  assert.equal(h.record(), 'trophy-wait', 'a mismatch keeps waiting to the cap to fail closed');
  assert.equal(h.F.trophySlot, null, 'no sample is taken while the validated node is absent');
  h.setTime(4200);
  assert.equal(h.record(), 'logged');
  assert.equal(h.trophies.length, 1);
  assert.equal(h.trophies[0].blob, null, 'strict pixels without the card node store no PNG');
  assert.equal(h.trophies[0].why, 'no-card-frame');
  let e = h.api.exportDiag().slice(-1)[0];
  assert.equal(e.cardNode.mismatch, true, 'the probe/card mismatch is recorded');
  assert.equal(e.cardNode.validated, true);
  assert.equal(e.cardNode.everSeen, true);
  assert.equal(e.cardNode.firstSeenAt, 0, 'no node was seen in this window');
  assert.ok(e.ink, 'the pixel evidence is kept for diagnostics');
  assert.equal(h.F.trophySlot, null);

  // The node was seen, then destroyed, while strict card pixels are still on screen.
  h = makeCaptureHarness({ W: 300, H: 200 });
  primeValidated(h);
  h.showCard();
  h.paint('flash');
  h.setTime(1700);
  assert.equal(h.record(), 'trophy-wait', 'a flash while the node is present fills no slot');
  h.removeCard();
  h.paint('settled');
  h.setTime(1800);
  assert.equal(h.record(), 'logged', 'the mismatch ends the wait in one tick');
  assert.equal(h.trophies[0].blob, null, 'no PNG is stored');
  assert.equal(h.trophies[0].why, 'card-dismissed-before-settle');
  e = h.api.exportDiag().slice(-1)[0];
  assert.equal(e.cardNode.mismatch, true);
  assert.equal(e.cardNode.firstSeenAt, 1700);
  assert.equal(e.cardNode.goneAt, 1800);
  assert.equal(h.F.trophySlot, null);

  // The node was seen, a settled slot was stored, then the node is destroyed while strict
  // card pixels remain: the mismatch drops the stored slot and fails closed with no PNG.
  h = makeCaptureHarness({ W: 300, H: 200 });
  primeValidated(h);
  h.showCard();
  h.paint('settled');
  h.setTime(1700);
  assert.equal(h.record(), 'trophy-wait', 'a settled tick stores a slot while the node is present');
  assert.ok(h.F.trophySlot, 'a slot frame exists before the mismatch');
  h.removeCard();
  h.setTime(1800);
  assert.equal(h.record(), 'logged', 'the mismatch ends the wait in one tick even with a slot');
  assert.equal(h.trophies.length, 1);
  assert.equal(h.trophies[0].blob, null, 'the stored slot is dropped on mismatch; no PNG is stored');
  assert.equal(h.trophies[0].why, 'card-dismissed-before-settle');
  e = h.api.exportDiag().slice(-1)[0];
  assert.equal(e.cardNode.mismatch, true);
  assert.equal(e.snapshot.present, false, 'the dropped slot is not reported as a snapshot');
  assert.ok(e.ink, 'the strict pixel ink is kept for diagnostics');
  assert.equal(h.F.trophySlot, null);
});

test('the slot keeps owned pixels when the WebGL readback buffer is reused', () => {
  const h = makeCaptureHarness({ W: 300, H: 200, sharedBuffer: true });
  const box = h.api.trophyPadBox(h.base, 300, 200);
  const px = (cx, cy) => ((cy - box.y) * box.w + (cx - box.x)) * 4;
  const center = px(h.base.x + h.base.w / 2, h.base.y + h.base.h / 2);
  h.showCard();
  h.paint('settled');
  h.setTime(1000);
  h.api.openInputWindow();
  assert.equal(h.record(), 'trophy-wait');
  const slotRaw = h.F.trophySlot.raw;
  assert.notEqual(slotRaw.d.buffer, h.sharedBuf.d.buffer, 'the slot owns its pixels, not the shared glBuf');
  const before = Array.from(slotRaw.d.slice(center, center + 4));
  assert.equal(before[3], 255, 'the sampled center pixel is opaque card art');

  // The card node is destroyed and the game paints the CAST prompt: the next read overwrites the
  // shared buffer. The stored slot pixels must stay unchanged and still encode as settled.
  h.removeCard();
  h.paint('prompt');
  h.setPrompt(true);
  h.setTime(1100);
  assert.equal(h.record(), 'logged');
  assert.deepEqual(Array.from(slotRaw.d.slice(center, center + 4)), before, 'the slot pixels survive the later read');
  assert.equal(h.trophies.length, 1);
  const t = h.trophies[0];
  assert.ok(t.blob && t.blob.size > 0, 'the PNG comes from the owned slot pixels');
  assert.equal(t.why, null);
  assert.equal(t.meta.frameSource, 'snapshot');
  assert.equal(t.meta.settled, true);
  assert.equal(t.meta.snapshotAgeMs, 100);
  assert.equal(h.pixelReads.length, 1, 'encoding takes no extra live read');
});

test('a completed catch clears the card-node window so a later lost attempt writes no stale pre-text entry', () => {
  const h = makeCaptureHarness({ W: 300, H: 200 });
  h.showCard();
  h.paint('settled');
  h.setTime(1000);
  h.api.openInputWindow();
  assert.equal(h.record(), 'trophy-wait');
  assert.notEqual(h.F.cardNodeFirstAt, null, 'the node timeline was seen in this window');
  h.setTime(1500);
  assert.equal(h.record(), 'logged');
  assert.ok(h.trophies[0].blob);
  assert.equal(h.F.cardNodeFirstAt, null, 'the trophy capture exit clears the node timeline');
  assert.equal(h.F.cardNodeLastAt, null);
  h.removeCard();
  assert.equal(h.api.noteAttemptLostDiag(), null, 'a later lost attempt writes no stale pre-text entry');

  const common = { species: 'Minnow', rarity: 'Common', quality: 'Decent', weight: '0.1kg', value: '$5' };
  const non = makeCaptureHarness({ W: 300, H: 200, rec: common });
  non.showCard();
  non.paint('settled');
  non.setTime(1000);
  non.api.openInputWindow();
  non.api.cardNodeState(false);
  assert.notEqual(non.F.cardNodeFirstAt, null, 'the non-trophy catch saw the node too');
  assert.equal(non.record(), 'logged');
  assert.equal(non.F.cardNodeFirstAt, null, 'a non-trophy catch clears the node timeline');
  non.removeCard();
  assert.equal(non.api.noteAttemptLostDiag(), null, 'a later lost attempt writes no stale pre-text entry');
});

test('an unavailable or unvalidated probe keeps the pixel path and records cardNodeSeen and validated honestly', () => {
  // Probe available but never validated: the settled pixel path still captures.
  let h = makeCaptureHarness({ W: 300, H: 200 });
  h.paint('settled');
  h.setTime(1000);
  h.api.openInputWindow();
  assert.equal(h.record(), 'trophy-wait');
  h.setTime(1500);
  assert.equal(h.record(), 'logged');
  assert.equal(h.trophies.length, 1);
  let t = h.trophies[0];
  assert.ok(t.blob && t.blob.size > 0, 'an unvalidated probe cannot block the pixel path');
  assert.equal(t.why, null);
  assert.equal(t.meta.frameSource, 'snapshot');
  assert.equal(t.meta.cardNodeSeen, false, 'the probe was available but never validated');
  assert.equal(t.meta.cardNodeMismatch, false);
  let e = h.api.exportDiag().slice(-1)[0];
  assert.equal(e.cardNode.available, true);
  assert.equal(e.cardNode.validated, false);
  assert.equal(e.cardNode.everSeen, false);
  assert.equal(e.snapshot.present, true);

  // Probe unavailable: the same pixel path runs and cardNodeSeen is null.
  h = makeCaptureHarness({ W: 300, H: 200 });
  h.holder.fm = null;
  h.paint('settled');
  h.setTime(1000);
  h.api.openInputWindow();
  assert.equal(h.record(), 'trophy-wait');
  assert.ok(h.F.trophySlot, 'the settled pixel path samples even when the probe is unavailable');
  assert.equal(h.F.trophySlot.nodePresent, false);
  h.setTime(1500);
  assert.equal(h.record(), 'logged');
  t = h.trophies[0];
  assert.ok(t.blob && t.blob.size > 0, 'an unavailable probe cannot block the pixel path');
  assert.equal(t.meta.cardNodeSeen, null, 'an unavailable probe is null, not false');
  assert.equal(t.meta.cardNodeMismatch, false);
  e = h.api.exportDiag().slice(-1)[0];
  assert.equal(e.cardNode.available, false);
  assert.equal(e.cardNode.validated, false);
  assert.equal(e.cardNode.everSeen, false);
  assert.equal(e.snapshot.present, true);
});

test('encoder reasons pass through when a slot frame exists; only a gate miss maps to the node reason', () => {
  const slot = {
    raw: { d: new Uint8ClampedArray(2 * 2 * 4), w: 2, h: 2 },
    box: { x: 0, y: 0, w: 2, h: 2 }, canvasW: 100, canvasH: 100, at: 900, settled: true, nodePresent: true,
  };
  let h = makeRecordStubHarness((card, surface, cb) => cb(null, 'post-strip-not-settled', null));
  h.F.trophySlot = slot;
  h.F.cardNodeFirstAt = 900; h.F.cardNodeLastAt = 950; h.F.cardNodeGoneAt = 1000;
  assert.equal(h.sandbox.api.recordCatch({ cx: 1, cy: 1, frac: 0.3 }), 'logged');
  assert.equal(h.trophies.length, 1);
  assert.equal(h.trophies[0].blob, null);
  assert.equal(h.trophies[0].why, 'post-strip-not-settled', 'an encoder reason is not replaced by the node reason');
  assert.equal(h.timerCalls.length, 0, 'an encoder reason is not retried');
  assert.equal(h.F.trophySlot, null, 'the slot is cleared at capture end');

  h = makeRecordStubHarness((card, surface, cb) => cb(null, 'inner-not-settled', null));
  h.F.trophySlot = slot;
  h.F.cardNodeFirstAt = 900; h.F.cardNodeLastAt = 950; h.F.cardNodeGoneAt = 1000;
  assert.equal(h.sandbox.api.recordCatch({ cx: 1, cy: 1, frac: 0.3 }), 'logged');
  assert.equal(h.trophies.length, 1);
  assert.equal(h.trophies[0].why, 'card-dismissed-before-settle', 'a gate miss with a gone validated node maps to the node reason');
  assert.equal(h.F.trophyRetryPending, false, 'a gone validated card never retries');
  assert.equal(h.timerCalls.length, 0);
});

test('the crop stays the card box at two viewport and DPR fixtures and never uses card-node bounds', () => {
  const fixtures = [
    { W: 1170, H: 874, base: { x: 415, y: 180, w: 341, h: 414 } },
    { W: 1620, H: 1031, base: { x: 607, y: 250, w: 366, h: 406 } },
  ];
  for (const fx of fixtures) {
    for (const probeUp of [true, false]) {
      const h = makeCaptureHarness({ W: fx.W, H: fx.H, base: fx.base });
      if (!probeUp) h.holder.fm = null;
      h.paint('settled');
      h.setTime(1000);
      const live = h.capture({ settle: { minCream: 0.02 }, box: fx.base });
      assert.ok(live.blob && live.blob.size > 0, 'the live frame encodes a PNG');
      assert.equal(live.meta.frameSource, 'live');
      assert.equal(live.meta.snapshotAgeMs, 0);
      assert.equal(h.pixelReads.length, 1, 'the live path reads the canvas once');
      assert.deepEqual({ x: h.pixelReads[0].x, y: h.pixelReads[0].y, w: h.pixelReads[0].w, h: h.pixelReads[0].h },
        { x: 0, y: 0, w: fx.W, h: fx.H }, 'the single live read covers the whole canvas');
      assert.deepEqual(plain(live.meta.box), T.padCardBox(fx.base, fx.W, fx.H, live.meta.extra));
      assert.ok(live.meta.box.x <= fx.base.x && live.meta.box.y <= fx.base.y &&
        live.meta.box.x + live.meta.box.w >= fx.base.x + fx.base.w &&
        live.meta.box.y + live.meta.box.h >= fx.base.y + fx.base.h, 'the crop contains the card box');
      assert.ok(live.meta.box.x >= 0 && live.meta.box.y >= 0 &&
        live.meta.box.x + live.meta.box.w <= fx.W && live.meta.box.y + live.meta.box.h <= fx.H, 'the crop stays inside the canvas');
      const fishX0 = fx.base.x + fx.base.w * 0.28;
      const fishX1 = fx.base.x + fx.base.w * 0.63;
      const fishY0 = fx.base.y + fx.base.h * 0.72;
      const fishY1 = fx.base.y + fx.base.h * 0.78;
      const cropX = live.meta.box.x + live.meta.crop.x;
      const cropY = live.meta.box.y + live.meta.crop.y;
      assert.ok(cropX <= fishX0 + 1 && cropY <= fishY0 + 1 &&
        cropX + live.meta.crop.w >= fishX1 - 1 && cropY + live.meta.crop.h >= fishY1 - 1, 'the fish art is inside the crop');

      // The slot frame path: one RGBA crop bounded by the canvas, no live read at encode time.
      const slotBox = plain(h.api.trophyPadBox(fx.base, fx.W, fx.H));
      const raw = h.cropScreen(slotBox.x, slotBox.y, slotBox.w, slotBox.h);
      const slot = { raw, box: slotBox, canvasW: fx.W, canvasH: fx.H, at: 1000, settled: true, nodePresent: probeUp };
      assert.ok(raw.d.length <= fx.W * fx.H * 4, 'the slot is one canvas-bounded RGBA crop');
      if (fx.W === 1170) assert.ok(raw.d.length <= 4100000, 'the live 1170x874 slot stays under 4.1 MB');
      h.pixelReads.length = 0;
      h.setTime(1200);
      const snap = h.capture({ settle: { minCream: 0.02 }, box: fx.base, slot });
      assert.ok(snap.blob && snap.blob.size > 0, 'the slot frame encodes a PNG with no live canvas read');
      assert.equal(snap.meta.frameSource, 'snapshot');
      assert.equal(snap.meta.snapshotAgeMs, 200);
      assert.equal(h.pixelReads.length, 0, 'the slot path never reads the live canvas');
      assert.deepEqual(plain(snap.meta.box), plain(live.meta.box), 'the crop box does not depend on the probe or the frame source');
      assert.deepEqual(plain(snap.meta.crop), plain(live.meta.crop), 'the card crop is the same from the slot frame');
    }
  }
});

test('saveTrophyCard stores the additive capture metadata fields', async () => {
  const panelSrc = readFileSync(join(__dirname, '..', 'panel.js'), 'utf8');
  const start = panelSrc.indexOf('async function saveTrophyCard(');
  const end = panelSrc.indexOf('async function listTrophyCards(', start + 1);
  assert.ok(start >= 0 && end > start, 'the trophy save section has stable sentinels');
  const saved = [];
  const tx = {};
  const sandbox = {
    Date,
    withTrophyStore: async (work) => {
      const pending = work({ put(row) { saved.push(row); } }, tx);
      setImmediate(() => { if (tx.oncomplete) tx.oncomplete(); });
      return pending;
    },
    isTrophyCatchRow: (row) => !!(row && row.species),
    profileName: () => 'default',
    pruneTrophiesInStore: async () => [],
    refreshTrophyCounts: async () => {},
    renderTrophyPop: () => {},
    trophyPopOpen: false,
  };
  vm.runInNewContext(panelSrc.slice(start, end) + '\nthis.api = { saveTrophyCard };', sandbox);
  const baseMeta = {
    source: { x: 1, y: 2, w: 3, h: 4 }, box: { x: 1, y: 2, w: 3, h: 4 }, crop: { x: 0, y: 0, w: 3, h: 4 },
    output: { w: 3, h: 4 }, encoded: { w: 4, h: 5, x: 0, y: 0 }, fallback: null, extra: 0.2,
    clipped: false, artClipped: false, scrubbed: true,
  };
  await sandbox.api.saveTrophyCard(
    { t: 1800000000000, species: 'Megalodon', rarity: 'Secret', weight: '9000 kg', value: '1000' },
    { size: 64 },
    null,
    Object.assign({}, baseMeta, { frameSource: 'snapshot', snapshotAgeMs: 120, cardNodeSeen: true, cardNodeMismatch: false })
  );
  assert.equal(saved.length, 1);
  let rec = saved[0];
  assert.equal(rec.blob.size, 64);
  assert.equal(rec.captureError, null);
  assert.equal(rec.captureMeta.frameSource, 'snapshot');
  assert.equal(rec.captureMeta.snapshotAgeMs, 120);
  assert.equal(rec.captureMeta.cardNodeSeen, true);
  assert.equal(rec.captureMeta.cardNodeMismatch, false);
  assert.equal(rec.captureMeta.clipped, false);

  await sandbox.api.saveTrophyCard(
    { t: 1800000000001, species: 'Megalodon', rarity: 'Secret', weight: '9000 kg', value: '1000' },
    { size: 64 },
    null,
    Object.assign({}, baseMeta, { cardNodeSeen: null, cardNodeMismatch: true })
  );
  rec = saved[1];
  assert.equal(rec.captureMeta.frameSource, null, 'an old meta without frameSource stays valid');
  assert.equal(rec.captureMeta.snapshotAgeMs, null);
  assert.equal(rec.captureMeta.cardNodeSeen, null);
  assert.equal(rec.captureMeta.cardNodeMismatch, true, 'the mismatch flag is stored additively');
});
