'use strict';
/**
 * Gift-box gate: a white OPEN! bubble is not a cast prompt and not a chair problem.
 *
 * The world half is pixel evidence (saturated purple/cream glyphs in a wide short bubble); the
 * claim half is DOM evidence (a visible gift dialog and an exact Claim control whose text proves a
 * Town Key). Both halves fail closed. The core methods are executed from autofish.js so this suite
 * covers the shipped algorithm, not a second copy of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const LOOP_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'loop.js'), 'utf8');
const SESSION = require('../session.js');
const GIFT = require('../src/gift.js');
const VISION = require('../src/vision.js');
const D = require('../src/diagnostics.js');
const LOOP = require('../src/loop.js');

const T0 = 1_800_000_000_000;
const tick = (state, at, over) => SESSION.reduce(state, Object.assign({ type: 'tick', at, visible: true, catches: 0, errors: 0, todayMs: 0 }, over || {}));

/* ---- a minimal DOM with only the parts readGiftDialog uses ------------------------------- */

/** @param {Record<string, any>} [over] */
function style(over) {
  return Object.assign({ display: 'block', visibility: 'visible', opacity: '1', position: 'fixed', zIndex: '50' }, over || {});
}

/**
 * @param {{ text?: string, className?: string, hidden?: boolean, style?: Record<string, any> }} [o]
 */
function makeEl(o) {
  const cfg = o || {};
  const el = {
    className: cfg.className || '',
    innerText: cfg.text || '',
    textContent: cfg.text || '',
    parentElement: null,
    ownerDocument: null,
    isConnected: true,
    _style: style(cfg.style),
    _hidden: !!cfg.hidden,
    getClientRects() { return this._hidden ? [] : [{}]; },
    getBoundingClientRect() { return { left: 10, top: 20, width: 120, height: 32 }; },
    closest() { return null; },
    querySelectorAll() { return []; },
    getAttribute() { return null; },
  };
  return el;
}

/**
 * @param {ReturnType<typeof makeEl>[]} roots
 * @param {ReturnType<typeof makeEl>[]} [buttons]
 */
function makeDoc(roots, buttons) {
  const doc = {
    visibilityState: 'visible',
    documentElement: {},
    defaultView: { getComputedStyle(el) { return el._style || style(); } },
    getElementById() { return null; },
    querySelectorAll(sel) {
      if (sel.indexOf('[role="dialog"]') >= 0) return roots || [];
      if (sel === 'button') return buttons || [];
      return [];
    },
  };
  for (const el of (roots || []).concat(buttons || [])) el.ownerDocument = doc;
  return doc;
}

/** A visible gift claim dialog: title text plus its exact button labels. */
function giftDialog(text, labels, over) {
  const root = makeEl({ text: text, className: 'cozy-giftbox-scroll', style: over });
  const buttons = (labels || []).map((label) => makeEl({ text: label }));
  root.querySelectorAll = (sel) => (sel.indexOf('button') >= 0 ? buttons : []);
  return { doc: makeDoc([root]), root, buttons };
}

/* ---- pure classifier and planner --------------------------------------------------------- */

test('only a wide/short bubble with saturated ink is a gift prompt', () => {
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.18, colored: 0.08 }), 'gift');
  assert.equal(GIFT.classifyPrompt({ w: 70, h: 28, glyph: false, gdark: 0.265, colored: 0 }), 'name-tag');
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.002, colored: 0 }), 'cast');
  assert.equal(GIFT.classifyPrompt({ w: 108, h: 50, glyph: true, gdark: 0.002 }), 'cast', 'a missing colored metric must not guess gift');
  assert.equal(GIFT.classifyPrompt({ w: 360, h: 260, glyph: true, gdark: 0.2, colored: 0.2 }), 'cast', 'a card is not a prompt');
});

test('the glyph metric separates neutral tag ink from the purple gift ink', () => {
  const W = 108, H = 50;
  const paint = (rgb) => {
    const d = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 12; y < 30; y++) {
      for (let x = 10; x < 90; x++) {
        const i = (y * W + x) * 4;
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = rgb[3];
      }
    }
    return d;
  };
  const neutral = VISION.glyphMetrics(paint([40, 40, 40, 255]), W, 0, W, 0, H);
  const purple = VISION.glyphMetrics(paint([96, 58, 132, 255]), W, 0, W, 0, H);
  assert.ok(neutral.colored < 0.001, 'neutral ink has no colored share: ' + neutral.colored);
  assert.ok(purple.colored > 0.1, 'purple OPEN! ink is colored: ' + purple.colored);
});

test('the DOM reader returns a Town Key dialog and its exact Claim control', () => {
  const { doc, buttons } = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const read = GIFT.readGiftDialog(doc);
  assert.ok(read && read.visible);
  assert.equal(read.townKey, true);
  assert.equal(read.claim, buttons[0]);
  assert.equal(read.profile, false);
  assert.equal(read.upsell, false);
  assert.equal(GIFT.planGiftClear({ dialog: read, now: T0, tries: 0 }).action, 'click-claim');
});

test('a gift dialog without a Town Key is blocked, never auto-claimed', () => {
  const { doc } = giftDialog('Gift box — a rare fish lure', ['Claim gift box']);
  const read = GIFT.readGiftDialog(doc);
  const plan = GIFT.planGiftClear({ dialog: read, now: T0, tries: 0 });
  assert.equal(read.townKey, false);
  assert.equal(plan.action, 'blocked');
  assert.equal(plan.reason, 'claim-not-town-key');
});

test('paid, profile and Cozier dialogs stand down before any gift control is considered', () => {
  const paid = GIFT.readGiftDialog(giftDialog('Cozier gift box — subscribe for $4.99', ['Claim gift box']).doc);
  assert.equal(paid.paid, true);
  assert.equal(GIFT.planGiftClear({ dialog: paid, now: T0 }).reason, 'paid-dialog');
  const profile = GIFT.readGiftDialog(giftDialog('Gift box — Player profile — Send DM', ['Claim gift box']).doc);
  assert.equal(profile.profile, true);
  assert.equal(GIFT.planGiftClear({ dialog: profile, now: T0 }).action, 'none');
  const upsell = GIFT.readGiftDialog(giftDialog('Gift box — Fish while you focus with Cozier', ['Claim gift box']).doc);
  assert.equal(upsell.upsell, true);
  assert.equal(GIFT.planGiftClear({ dialog: upsell, now: T0 }).action, 'none');
});

test('an invisible or foreign dialog is not read as a gift', () => {
  const hidden = giftDialog('Town Key gift', ['Claim gift box'], { display: 'none' });
  assert.equal(GIFT.readGiftDialog(hidden.doc), null);
  const none = giftDialog('Daily quests', ['Claim']).doc;
  assert.equal(GIFT.readGiftDialog(none), null);
});

test('the open prompt is tapped at most three times, with a settle delay', () => {
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0, tries: 0 }).action, 'tap-prompt');
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0 + 1000, tries: 1, lastActAt: T0 }).action, 'wait');
  assert.equal(GIFT.planGiftClear({ prompt: { kind: 'gift' }, now: T0, tries: 3 }).reason, 'open-attempts');
  assert.equal(GIFT.planGiftClear({ hidden: true, prompt: { kind: 'gift' } }).action, 'none');
});

/* ---- the shipped core methods, executed from autofish.js --------------------------------- */

/** Slice one `F.method = function (...) { ... };` block out of the core. */
function method(name) {
  const start = CORE.indexOf('  F.' + name + ' = function (');
  assert.ok(start >= 0, name + ' is missing from the core');
  const end = CORE.indexOf('\n  };', start);
  assert.ok(end > start, name + ' has no closing brace');
  return CORE.slice(start, end + 5);
}

function emptyGift() {
  return {
    stage: 'none', since: 0, tries: 0, claimTries: 0, lastActAt: 0,
    candidate: null, candidateAt: 0, clean: 0, blocked: false, blockedReason: '',
    refusedAt: 0, refusedSeenAt: 0, dialogKey: '', lastDialog: null, lastDomAt: 0,
  };
}

function coreHarness(doc, clock) {
  const taps = [], clicks = [], logs = [];
  const F = {
    running: true, paused: false, needsSeat: false, giftOpen: false, giftBlocked: false,
    gift: emptyGift(),
    opts: { giftOpenGapMs: 0, giftOpenTries: 3, giftPromptFreshMs: 2500, giftUnreadableMs: 5000 },
    profileOpen() { return false; },
    pressElement(el) { clicks.push(el); return true; },
    clickElement(el) { clicks.push(el); return true; },
  };
  const ctx = {
    F,
    document: doc,
    now: () => clock.t,
    tap: (x, y) => { taps.push({ x, y }); return true; },
    L: (msg, extra) => logs.push({ msg, extra }),
    readGiftDialog: GIFT.readGiftDialog,
    planGiftClear: GIFT.planGiftClear,
    emptyGiftState: emptyGift,
  };
  const src = ['readGift', 'tryClearGift', 'noteGiftPrompt', 'noteRefusedBubble', 'clearGift'].map(method).join('\n');
  vm.runInNewContext(src + '\nthis.api = { readGift: F.readGift, tryClearGift: F.tryClearGift, noteGiftPrompt: F.noteGiftPrompt, noteRefusedBubble: F.noteRefusedBubble, clearGift: F.clearGift };', ctx);
  return { F, api: ctx.api, taps, clicks, logs };
}

test('the real core opens the prompt, claims one Town Key, and releases the hold', () => {
  const live = giftDialog('Starter gift — a Town Key for your town', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2, via: 'box' };

  assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
  assert.equal(h.taps.length, 1, 'the prompt is tapped once');
  assert.equal(h.F.giftOpen, true);
  assert.equal(h.F.gift.stage, 'prompt');

  // The dialog is now up. A Town Key is the only claim this path may press.
  clock.t = 1100;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 1, 'one exact Claim control, once');
  assert.equal(h.F.gift.stage, 'claim');
  assert.equal(h.F.giftBlocked, false);

  // The dialog closes; after the settle window the hold clears and normal fishing can resume.
  live.doc.querySelectorAll = () => [];
  clock.t = 2200;
  assert.equal(h.api.tryClearGift(clock.t), false);
  assert.equal(h.F.giftOpen, false);
  assert.equal(h.F.gift.stage, 'none');
  assert.equal(h.clicks.length, 1, 'a stale dialog is never clicked twice');
});

test('the real core holds a non-Town-Key gift without clicking its Claim', () => {
  const live = giftDialog('Gift box — a rare fish lure', ['Claim gift box']);
  const clock = { t: 1000 };
  const h = coreHarness(live.doc, clock);
  h.api.noteGiftPrompt({ kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);
  assert.equal(h.api.tryClearGift(1100), true);
  assert.equal(h.clicks.length, 0, 'no click without a proven Town Key');
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'claim-not-town-key');

  // More frames with the same unsafe dialog send no input.
  clock.t = 5000;
  assert.equal(h.api.tryClearGift(clock.t), true);
  assert.equal(h.clicks.length, 0);
});

test('three open taps bound the prompt; a fourth frame sends nothing', () => {
  const clock = { t: 3000 };
  const h = coreHarness(makeDoc([]), clock);
  h.F.opts.giftOpenGapMs = 1500;
  const prompt = { kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 };
  for (let i = 0; i < 3; i++) {
    clock.t = 3000 + i * 1600;
    assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
  }
  assert.equal(h.taps.length, 3);
  clock.t = 3000 + 3 * 1600;
  assert.equal(h.api.noteGiftPrompt(prompt, clock.t), true);
  assert.equal(h.taps.length, 3, 'the fourth sighting is a hold, not a tap');
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'open-attempts');
});

test('the real core refuses to click a paid or profile dialog', () => {
  for (const [text, reason] of [
    ['Cozier gift box — subscribe for $4.99', 'paid-dialog'],
    ['Gift box — Player profile — Send DM', 'profile-dialog'],
  ]) {
    const live = giftDialog(text, ['Claim gift box']);
    const clock = { t: 1000 };
    const h = coreHarness(live.doc, clock);
    h.api.noteGiftPrompt({ kind: 'gift', cx: 100, cy: 200, w: 108, h: 50, colored: 0.08, gdark: 0.2 }, 1000);
    const acted = h.api.tryClearGift(1100);
    assert.equal(h.clicks.length, 0, text + ' must not be clicked');
    if (reason === 'paid-dialog') {
      assert.equal(h.F.gift.blockedReason, 'paid-dialog');
    } else {
      assert.equal(acted, true, 'a profile dialog blocks the water, not just the claim');
      assert.equal(h.F.gift.blocked, false, 'the profile hold owns the pause');
    }
  }
});

test('an unreadable white bubble holds after five seconds and stays held while it is seen', () => {
  const clock = { t: 1000 };
  const h = coreHarness(makeDoc([]), clock);
  const tag = { glyph: false, via: 'box', w: 70, h: 28 };
  h.api.noteRefusedBubble(tag, 1000);
  h.api.noteRefusedBubble(tag, 4000);
  assert.equal(h.F.giftBlocked, false, 'five seconds have not elapsed yet');
  h.api.noteRefusedBubble(tag, 6001);
  assert.equal(h.F.giftBlocked, true);
  assert.equal(h.F.gift.blockedReason, 'prompt-unreadable');
  assert.equal(h.F.giftOpen, true);
});

test('loop order: a gift prompt is handled before any cast, and giftOpen blocks the water', () => {
  const calls = [];
  function makeCore() {
    return {
      running: true, paused: false, hidden: false, opts: { maxMinutes: 0, bubbleDebounceMs: 0, lossGraceMs: 2500, castRungResetMs: 10000 },
      stats: {}, startedAt: 0, lastTickAt: 0, lastPress: 0, lastBubbleAt: 0, lastBubble: null,
      pendingWin: null, attempt: null, geo: null, cardWait: null, textCardAt: 0, lastCard: 0, cardScan: 0,
      needsSeat: true, giftOpen: true, giftBlocked: false,
      bubbleMiss: 0, bubblePrev: null, dialAnyFail: 0, dialAnyAt: 0,
    };
  }
  const io = {
    isVisible: () => true,
    findBubble: () => { calls.push('findBubble'); return { cx: 100, cy: 200, w: 108, h: 50, via: 'box', kind: 'cast', glyph: true }; },
    tryClearGift: () => { calls.push('tryClearGift'); return false; },
    noteGiftPrompt: () => { calls.push('noteGiftPrompt'); return false; },
    noteRefusedBubble: () => calls.push('noteRefusedBubble'),
    tap: () => { calls.push('tap'); return true; },
    space: () => { calls.push('space'); return true; },
    clearResultMissing: () => {},
    markResultMissing: () => {},
    resolveAttempt: () => null,
    startAttempt: () => null,
    bubbleConfirmed: () => true,
    noteBubbleTap: () => {},
    log: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const F = makeCore();
  LOOP.stepFrame(F, 1000, io);
  assert.deepEqual(calls, ['tryClearGift', 'findBubble', 'noteGiftPrompt'], 'no cast path while a gift is known');
  assert.equal(F.stats.bubbles || 0, 0);
  assert.equal(F.needsSeat, true, 'a gift must not pretend the character is seated');

  calls.length = 0;
  F.giftOpen = false;
  F.needsSeat = true;
  LOOP.stepFrame(F, 2000, io);
  assert.ok(calls.includes('tap'), 'a normal cast prompt still taps');
  assert.equal(F.needsSeat, false, 'a real cast prompt is proof of a seat');
});

test('loop order: an acted-on claim prevents the bubble scan and all casting input', () => {
  const calls = [];
  const F = {
    running: true, paused: false, hidden: false, opts: { maxMinutes: 0 },
    stats: {}, startedAt: 0, lastTickAt: 0, lastPress: 0, lastBubbleAt: 0,
    pendingWin: null, attempt: null, geo: null, giftOpen: true, giftBlocked: false, needsSeat: true,
  };
  LOOP.stepFrame(F, 1000, {
    isVisible: () => true,
    tryClearGift: () => { calls.push('clear'); return true; },
    findBubble: () => { calls.push('bubble'); return null; },
    tap: () => { calls.push('tap'); return true; },
    space: () => { calls.push('space'); return true; },
    clearResultMissing: () => {}, markResultMissing: () => {},
    resolveAttempt: () => null, startAttempt: () => null,
    bubbleConfirmed: () => true, noteBubbleTap: () => {}, noteGiftPrompt: () => false,
    noteRefusedBubble: () => {}, log: () => {},
  });
  assert.deepEqual(calls, ['clear']);
  assert.equal(F.stats.bubbles || 0, 0);
});

/* ---- session hold ------------------------------------------------------------------------ */

test('a gift box pauses the clock, outranks the seat fact, and releases its hold when cleared', () => {
  let { state } = SESSION.reduce(SESSION.createState(), { type: 'start', at: T0 });
  ({ state } = tick(state, T0 + 60_000));
  assert.equal(state.fishingMs, 60_000);
  const r = tick(state, T0 + 120_000, { gift: true, seat: true });
  assert.equal(r.state.phase, 'paused');
  assert.equal(r.state.pauseReason, 'gift', 'the gift outranks the seat watchdog');
  assert.equal(r.state.fishingMs, 60_000, 'the gift wait burns no fishing time');
  assert.deepEqual(r.actions.map(a => a.type), ['holdCasts', 'persist']);
  assert.deepEqual(r.actions[0], { type: 'holdCasts', on: true });

  const later = tick(r.state, T0 + 20 * 60_000, { gift: true, seat: true });
  assert.equal(later.state.phase, 'paused');
  assert.equal(later.state.fishingMs, 60_000, 'twenty minutes on the box add nothing');

  const back = tick(later.state, T0 + 21 * 60_000, { gift: false, seat: true });
  assert.equal(back.state.phase, 'running');
  assert.equal(back.state.pauseReason, null);
  assert.deepEqual(back.actions[0], { type: 'holdCasts', on: false }, 'clearing the gift frees the casts');
  const seated = tick(back.state, T0 + 22 * 60_000, { gift: false, seat: false });
  assert.equal(seated.state.fishingMs, 120_000, 'fishing time resumes after the box');
});

test('a gift that never clears stops as gift-blocked after thirty minutes', () => {
  let { state } = SESSION.reduce(SESSION.createState(), { type: 'start', at: T0 });
  const held = tick(state, T0 + 1000, { gift: true });
  assert.equal(held.state.pauseReason, 'gift');
  const capped = tick(held.state, T0 + 1000 + 30 * 60_000 + 1, { gift: true });
  assert.equal(capped.state.phase, 'cooldown');
  assert.equal(capped.state.stopReason, 'gift-blocked');
  assert.ok(capped.actions.some(a => a.type === 'stopCore'));
});

test('a focus hold takes over a gift and releases the gift cast hold', () => {
  let { state } = SESSION.reduce(SESSION.createState(), { type: 'start', at: T0 });
  const held = tick(state, T0 + 1000, { gift: true });
  const focus = tick(held.state, T0 + 2000, { gift: true, focus: true });
  assert.equal(focus.state.pauseReason, 'focus');
  assert.deepEqual(focus.actions[0], { type: 'holdCasts', on: false });
  assert.ok(!focus.actions.some(a => a.type === 'resumeCore'));
});

/* ---- panel and doctor -------------------------------------------------------------------- */

test('doctor names the gift before it names a generic pause or a missing seat', () => {
  const base = {
    running: true, paused: false, hidden: false, stalled: false, postRender: true,
    snapshot: { gl: 100, canvas2d: 0 }, readback: { canvas2d: 0 }, longtasks: { inLast10s: 0, maxMs: 10 },
    worstFrameMs: 50, needsSeat: true, sincePromptMs: 5000, sinceDialMs: 60000,
    accepted: 0, rejected: 0, dials: 0, held: 0, forced: 0, holdPassesMax: 0,
  };
  assert.equal(D.doctor(Object.assign({}, base, { giftOpen: true, giftStage: 'prompt' })).verdict, 'gift-clearing');
  assert.equal(D.doctor(Object.assign({}, base, { giftOpen: true, giftBlocked: true, giftStage: 'blocked' })).verdict, 'gift-blocked');
  assert.equal(D.doctor(base).verdict, 'not-seated');
});

test('the panel carries the gift fact, suppresses the chair note, and shows its own banner', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
  const block = src.slice(src.indexOf('function seatNoteFor('), src.indexOf('function render()'));
  const sandbox = {};
  vm.runInNewContext(block + '\nthis.seatNoteFor = seatNoteFor; this.giftNoteFor = giftNoteFor;', sandbox);
  const gift = { gift: { open: true, stage: 'blocked', blocked: true, reason: 'claim-not-town-key' }, needsSeat: true, giftBlocked: true };
  assert.equal(sandbox.seatNoteFor(gift, 'running', false), '', 'a gift must not show the chair note');
  assert.match(sandbox.giftNoteFor(gift, 'running', false), /claim it yourself/);
  assert.match(sandbox.giftNoteFor({ gift: { open: true, stage: 'claim', blocked: false } }, 'paused', false), /claiming the Town Key/);
  assert.equal(sandbox.giftNoteFor(gift, 'running', true), '', 'focus owns the banner');
  assert.equal(sandbox.giftNoteFor({ gift: { open: false } }, 'running', false), '');

  assert.ok(src.includes('giftNote || seatNote'), 'the gift note outranks the chair note');
  assert.ok(src.includes('host.dataset.gift = \'1\''), 'the gift state is observable outside the closed root');
  assert.ok(src.includes('gift: !!(status && status.giftOpen)'), 'the live reducer tick carries the gift fact');
  assert.match(src, /\.banner\.gift\{/, 'the gift banner has its own style');
});

test('the core never returns a gift candidate through the generic cast gate', () => {
  assert.match(CORE, /b\.kind = typeof classifyGiftPrompt === 'function' \? classifyGiftPrompt\(b\) : 'unknown';/);
  assert.match(CORE, /F\.noteGiftPrompt = function \(b, t\)/);
  assert.match(CORE, /F\.tryClearGift = function \(t\)/);
  assert.match(CORE, /F\.noteRefusedBubble = function \(b, t\)/);
  assert.match(LOOP_SRC, /if \(tryClearGift\(t\)\) return;/);
  assert.match(LOOP_SRC, /if \(b && noteGiftPrompt\(b, t\)\) return;/);
  assert.match(LOOP_SRC, /if \(F\.giftOpen\) return;/);
});
