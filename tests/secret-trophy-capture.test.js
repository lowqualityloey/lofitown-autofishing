'use strict';
/**
 * Secret trophy card capture (TASK-2026-12-25-secret-trophy-card-capture) — TDD tests.
 *
 * T1 / BEHAVIOR-secret-trophy-card-capture-001: the optional card-node presence probe.
 * The probe lives inside autofish.js (it ships as one injected file), so it is marked with
 * sentinels and extracted here, like the timing and capture sections in the other tests.
 * The probe is a presence and lifetime hint only. It never feeds the crop box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const SRC = readFileSync(join(__dirname, '..', 'autofish.js'), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));

const PROBE_START = '  /* ------------------------------------------------- card node probe ---- */';
const PROBE_END = '  /* --------------------------------------------- end card node probe ---- */';

function probeSection() {
  const start = SRC.indexOf(PROBE_START);
  const end = SRC.indexOf(PROBE_END, start + 1);
  assert.ok(start >= 0 && end > start, 'the card-node probe section has stable sentinels');
  return SRC.slice(start, end);
}

/**
 * A fake UI stage shaped like the live game: castUI.container sits under the UI container, and
 * the catch card is a direct child of that UI container with zIndex 11 and a pointer cursor.
 * Its first child is the card AnimatedSprite; the card text nodes are added later.
 */
function fakeUi() {
  const ui = { name: 'uiContainer', destroyed: false, visible: true, children: [] };
  const castC = { name: 'castUI.container', destroyed: false, visible: true, parent: ui };
  ui.children.push(castC);
  const fm = { name: 'FishingManager', destroyed: false, castUI: { container: castC } };
  const anim = { name: 'card-animated-sprite', currentFrame: 0, parent: null };
  const card = {
    name: 'card', zIndex: 11, cursor: 'pointer', destroyed: false, visible: true, parent: ui,
    children: [anim],
  };
  anim.parent = card;
  return { ui, castC, fm, card, anim };
}

/** Compile the probe section alone against a fake game, clock and F. */
function loadProbe(opts) {
  const o = opts || {};
  const clock = o.clock || { t: 1000 };
  const holder = o.holder || { fm: o.fm };
  const F = o.F || {};
  const game = 'game' in o ? o.game : {};
  const sandbox = {
    F,
    now: () => clock.t,
    castGame: () => game,
    fishingManager: () => holder.fm,
  };
  vm.runInNewContext(probeSection() + '\nthis.api = { cardNodeState, resetCardNodeWindow };', sandbox);
  assert.equal(typeof sandbox.api.cardNodeState, 'function', 'cardNodeState is exported');
  assert.equal(typeof sandbox.api.resetCardNodeWindow, 'function', 'resetCardNodeWindow is exported');
  return {
    state: (pixelCard) => sandbox.api.cardNodeState(pixelCard),
    resetWindow: () => sandbox.api.resetCardNodeWindow(),
    clock,
    F,
    holder,
  };
}

function pick(st) {
  return { available: st.available, everSeen: st.everSeen, present: st.present };
}

test('the probe reports a present card with its frame, child count and lifetime, then its gone time', () => {
  const chain = fakeUi();
  const { state, clock } = loadProbe({ fm: chain.fm });

  clock.t = 4000;
  let st = state();
  assert.equal(st.available, true, 'a readable UI chain is available');
  assert.equal(st.present, false, 'no card child yet');
  assert.equal(st.everSeen, false, 'never matched a real card');
  assert.equal(st.animFrame, -1);
  assert.equal(st.childCount, 0);
  assert.equal(st.firstSeenAt, 0);
  assert.equal(st.lastSeenAt, 0);
  assert.equal(st.goneAt, 0);

  // The card node appears with its AnimatedSprite only (white-flash phase, before the text).
  chain.ui.children.push(chain.card);
  clock.t = 5000;
  st = state();
  assert.equal(st.available, true);
  assert.equal(st.present, true, 'the zIndex 11 pointer child is the card node');
  assert.equal(st.childCount, 1, 'only the animated sprite is attached before text');
  assert.equal(st.animFrame, 0);
  assert.equal(st.firstSeenAt, 5000);
  assert.equal(st.lastSeenAt, 5000);
  assert.equal(st.goneAt, 0);

  // Text and art arrive: the child count grows and the animation advances.
  chain.card.children.push({}, {}, {}, {}, {}, {}, {}, {});
  chain.anim.currentFrame = 14;
  clock.t = 5500;
  st = state();
  assert.equal(st.present, true);
  assert.equal(st.childCount, 9, 'the live post-text child count is 9');
  assert.equal(st.animFrame, 14, 'the AnimatedSprite frame is reported');
  assert.equal(st.firstSeenAt, 5000, 'the first sighting is kept for the window');
  assert.equal(st.lastSeenAt, 5500, 'the last sighting follows the card');

  // The game dismisses the card: the node is destroyed and leaves the UI container.
  chain.card.destroyed = true;
  chain.ui.children = chain.ui.children.filter((c) => c !== chain.card);
  clock.t = 6000;
  st = state();
  assert.equal(st.available, true, 'the chain is still readable');
  assert.equal(st.present, false, 'the destroyed card is gone');
  assert.equal(st.firstSeenAt, 5000);
  assert.equal(st.lastSeenAt, 5500, 'the last sighting is not overwritten after it leaves');
  assert.equal(st.goneAt, 6000, 'the gone time is stamped when the card leaves');
  assert.equal(st.childCount, 0);
  assert.equal(st.animFrame, -1);

  clock.t = 6500;
  st = state();
  assert.equal(st.goneAt, 6000, 'the gone time is stamped once and kept on later ticks');
  assert.equal(st.lastSeenAt, 5500, 'the last sighting is not overwritten after it leaves');
});

test('the probe contract carries no geometry and never reads node bounds or the crop box', () => {
  const chain = fakeUi();
  chain.ui.children.push(chain.card);
  const { state } = loadProbe({ fm: chain.fm });
  const st = state();
  assert.deepEqual(
    Object.keys(st).sort(),
    ['animFrame', 'available', 'childCount', 'everSeen', 'firstSeenAt', 'goneAt', 'lastSeenAt', 'present'],
    'the probe returns only the presence and lifetime contract'
  );
  assert.equal('bounds' in st, false, 'node bounds are never part of the probe contract');
  const section = probeSection();
  assert.doesNotMatch(
    section,
    /getBounds|cardBox|lastCardRect|innerCardBox|padCardBox/,
    'the probe never reads node bounds or crop geometry'
  );
});

test('a hidden, destroyed or non-card child is not reported as the card node', () => {
  const chain = fakeUi();
  chain.ui.children.push(
    { name: 'not-card-cursor', zIndex: 11, cursor: 'default', destroyed: false, visible: true, parent: chain.ui, children: [] },
    { name: 'not-card-z', zIndex: 5, cursor: 'pointer', destroyed: false, visible: true, parent: chain.ui, children: [] }
  );
  const { state, clock } = loadProbe({ fm: chain.fm });
  clock.t = 2000;
  assert.equal(state().present, false, 'no child has both zIndex 11 and a pointer cursor');

  chain.card.visible = false;
  chain.ui.children.push(chain.card);
  clock.t = 2100;
  assert.equal(state().present, false, 'a hidden card node is not present');

  chain.card.visible = true;
  chain.card.destroyed = true;
  clock.t = 2200;
  assert.equal(state().present, false, 'a destroyed card node still in the child list is not present');

  chain.card.destroyed = false;
  chain.card.parent = { name: 'some-other-container' };
  clock.t = 2300;
  assert.equal(state().present, false, 'a child pointing at another parent is ignored');
});

test('the probe climbs past a nested castUI container to the UI container that holds the card', () => {
  const chain = fakeUi();
  chain.ui.children = [];
  const wrap = { name: 'castWrap', destroyed: false, visible: true, parent: chain.ui, children: [chain.castC] };
  chain.castC.parent = wrap;
  chain.ui.children.push(wrap, chain.card);
  const { state } = loadProbe({ fm: chain.fm });
  const st = state();
  assert.equal(st.available, true);
  assert.equal(st.present, true, 'the card node is found above the nested castUI chain');
  assert.equal(st.childCount, 1);
});

test('a missing chain, a wrong container or a throwing getter makes the probe unavailable without throwing', () => {
  const clock = { t: 3000 };

  let probe = loadProbe({ game: null, fm: null, clock });
  assert.deepEqual(
    pick(probe.state()),
    { available: false, everSeen: false, present: false },
    'no game and no manager is unavailable'
  );

  for (const fm of [
    { castUI: null },
    { castUI: {} },
    { castUI: { container: null } },
    { castUI: { container: { parent: null } } },
  ]) {
    probe = loadProbe({ fm, clock });
    const st = probe.state();
    assert.equal(st.available, false, 'an unusable chain is unavailable');
    assert.equal(st.present, false);
    assert.equal(st.everSeen, false);
    assert.doesNotThrow(() => probe.state(true));
  }

  const throwingManager = { get castUI() { throw new Error('castUI gone'); } };
  probe = loadProbe({ fm: throwingManager, clock });
  assert.doesNotThrow(() => probe.state());
  assert.equal(probe.state().available, false, 'a throwing castUI getter is contained');

  const throwingParent = { get parent() { throw new Error('parent gone'); } };
  probe = loadProbe({ fm: { castUI: { container: throwingParent } }, clock });
  assert.doesNotThrow(() => probe.state());
  assert.equal(probe.state().available, false, 'a throwing parent getter is contained');
});

test('everSeen turns true only when the card node and a strict pixel card are present on the same tick', () => {
  const chain = fakeUi();
  chain.ui.children.push(chain.card);
  const { state, clock } = loadProbe({ fm: chain.fm });

  clock.t = 7000;
  assert.equal(state().everSeen, false, 'a present card node alone does not validate the probe');
  assert.equal(state(false).everSeen, false, 'an unvalidated pixel tick does not validate the probe');
  assert.equal(state(true).everSeen, true, 'a strict pixel card with the node present validates the probe');

  chain.card.destroyed = true;
  chain.ui.children = chain.ui.children.filter((c) => c !== chain.card);
  clock.t = 7100;
  const after = state(false);
  assert.equal(after.present, false);
  assert.equal(after.everSeen, true, 'validation is session-scoped and stays after the card leaves');

  const empty = fakeUi();
  const second = loadProbe({ fm: empty.fm });
  assert.equal(second.state(true).everSeen, false, 'a pixel-only tick cannot validate an absent node');
});

test('the probe re-finds the card node after a scene rebuild replaces the manager chain', () => {
  const holder = { fm: null };
  const first = fakeUi();
  first.ui.children.push(first.card);
  holder.fm = first.fm;
  const probe = loadProbe({ holder });

  probe.clock.t = 8000;
  assert.equal(probe.state().present, true, 'the first scene card is seen');

  // A scene rebuild gives a new manager, a new UI container and a new card node.
  first.card.destroyed = true;
  first.ui.children = first.ui.children.filter((c) => c !== first.card);
  const second = fakeUi();
  second.anim.currentFrame = 3;
  second.ui.children.push(second.card);
  holder.fm = second.fm;

  probe.clock.t = 9000;
  let st = probe.state();
  assert.equal(st.available, true);
  assert.equal(st.present, true, 'the card in the new scene is seen through the new chain');
  assert.equal(st.animFrame, 3, 'the new card frame is reported, not the old one');

  // A repeat tick keeps the cached new root usable.
  probe.clock.t = 9100;
  st = probe.state();
  assert.equal(st.present, true);
  assert.equal(st.lastSeenAt, 9100);
});

test('a card seen at time zero keeps its first sighting and still gets its gone time', () => {
  const early = fakeUi();
  early.ui.children.push(early.card);
  const first = loadProbe({ fm: early.fm });

  first.clock.t = 0;
  let st = first.state();
  assert.equal(st.present, true);
  assert.equal(st.firstSeenAt, 0);
  assert.equal(st.lastSeenAt, 0);

  first.clock.t = 50;
  st = first.state();
  assert.equal(st.firstSeenAt, 0, 'time zero stays the first sighting');
  assert.equal(st.lastSeenAt, 50);

  // A second card whose only sighting is at time zero must still get a gone time.
  const only = fakeUi();
  only.ui.children.push(only.card);
  const second = loadProbe({ fm: only.fm });
  second.clock.t = 0;
  assert.equal(second.state().present, true);

  only.card.destroyed = true;
  only.ui.children = only.ui.children.filter((c) => c !== only.card);
  second.clock.t = 120;
  st = second.state();
  assert.equal(st.present, false);
  assert.equal(st.firstSeenAt, 0, 'time zero remains the first sighting');
  assert.equal(st.lastSeenAt, 0, 'the only sighting was at time zero');
  assert.equal(st.goneAt, 120, 'a last sighting at time zero still gets a gone time');

  second.clock.t = 200;
  assert.equal(second.state().goneAt, 120, 'the gone time is stamped once');
});

test('resetCardNodeWindow starts a new window timeline but keeps everSeen', () => {
  const chain = fakeUi();
  chain.ui.children.push(chain.card);
  const probe = loadProbe({ fm: chain.fm });

  probe.clock.t = 1000;
  probe.state(true);
  probe.clock.t = 1100;
  let st = probe.state();
  assert.equal(st.everSeen, true);
  assert.equal(st.firstSeenAt, 1000);
  assert.equal(st.lastSeenAt, 1100);

  probe.resetWindow();
  st = probe.state();
  assert.equal(st.everSeen, true, 'everSeen stays session-scoped across windows');
  assert.equal(st.present, true, 'the card is still found through the cached container');
  assert.equal(st.firstSeenAt, 1100, 'the new window starts at the next tick');
  assert.equal(st.lastSeenAt, 1100);
  assert.equal(st.goneAt, 0);

  chain.card.destroyed = true;
  chain.ui.children = chain.ui.children.filter((c) => c !== chain.card);
  probe.clock.t = 1200;
  probe.resetWindow();
  st = probe.state();
  assert.deepEqual(
    { present: st.present, everSeen: st.everSeen, firstSeenAt: st.firstSeenAt, lastSeenAt: st.lastSeenAt, goneAt: st.goneAt },
    { present: false, everSeen: true, firstSeenAt: 0, lastSeenAt: 0, goneAt: 0 },
    'a reset after the card leaves clears the timeline without clearing everSeen'
  );
});

/* ---------------------------------------------- T2-T6 test seams ---- */
const ACTOR_START = '  /* ------------------------------------------------- actor input evidence ---- */';
const ACTOR_END = '  /* --------------------------------------------- end actor input evidence ---- */';
const RIM_MARK = '  /* --------------------------------------------------------- rim mask ---- */';

function actorSection() {
  const start = SRC.indexOf(ACTOR_START);
  const end = SRC.indexOf(ACTOR_END, start + 1);
  assert.ok(start >= 0 && end > start, 'the actor input evidence section has stable sentinels');
  return SRC.slice(start, end);
}

function loadActor() {
  const clock = { t: 1000 };
  const listeners = {};
  const added = [];
  const removed = [];
  const fakeWindow = {
    addEventListener(type, fn, opt) { added.push({ type, opt }); (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn, opt) { removed.push({ type, opt }); if (listeners[type]) listeners[type] = listeners[type].filter((f) => f !== fn); },
  };
  const F = { cardNodeFirstAt: 777 };
  const sandbox = {
    F, window: fakeWindow, now: () => clock.t,
    resetCardNodeWindow: () => { F.cardNodeFirstAt = null; F.cardNodeLastAt = null; F.cardNodeGoneAt = null; },
  };
  vm.runInNewContext(actorSection() + '\nthis.api = { inputEvidence, noteAutoInput, openInputWindow, closeInputWindow };', sandbox);
  return {
    F, clock, listeners, added, removed, api: sandbox.api,
    dispatch(type, ev) { for (const fn of (listeners[type] || []).slice()) fn(ev); },
  };
}

test('actor input evidence records AutoFish input and trusted pointer/Space only inside the window', () => {
  const a = loadActor();
  assert.deepEqual(Object.keys(a.api.inputEvidence()).sort(),
    ['lastSpaceAt', 'lastTapAt', 'trustedPointerAt', 'trustedSpaceAt'], 'evidence has only the four timestamps');

  a.clock.t = 1100; a.api.noteAutoInput('tap');
  a.clock.t = 1200; a.api.noteAutoInput('space');
  a.clock.t = 1250; a.api.noteAutoInput('other');
  assert.equal(a.api.inputEvidence().lastTapAt, 1100, 'tap records the AutoFish time');
  assert.equal(a.api.inputEvidence().lastSpaceAt, 1200, 'space records the AutoFish time');

  a.clock.t = 2000;
  a.api.openInputWindow();
  assert.deepEqual(plain(a.api.inputEvidence()), { lastTapAt: 0, lastSpaceAt: 0, trustedPointerAt: 0, trustedSpaceAt: 0 },
    'a new pending window starts with zero timestamps');
  assert.equal(a.F.cardNodeFirstAt, null, 'the card-node window timeline starts fresh');
  assert.equal(a.F.inputWindowOpen, true);
  assert.deepEqual(a.added.map((e) => e.type).sort(), ['keydown', 'pointerdown'], 'one passive listener per event type');
  for (const e of a.added) {
    assert.equal(e.opt.capture, true, 'the listener observes the capture phase');
    assert.equal(e.opt.passive, true, 'the listener never blocks input');
  }
  a.api.openInputWindow();
  assert.equal(a.added.length, 2, 'an open window does not add a second listener');

  a.clock.t = 2100; a.dispatch('pointerdown', { isTrusted: true });
  a.clock.t = 2200; a.dispatch('pointerdown', { isTrusted: false });
  a.clock.t = 2250; a.dispatch('keydown', { isTrusted: true, key: 'a', code: 'KeyA' });
  a.clock.t = 2300; a.dispatch('keydown', { isTrusted: true, key: ' ', code: 'Space' });
  a.clock.t = 2400; a.dispatch('keydown', { isTrusted: false, key: ' ', code: 'Space' });
  assert.deepEqual(plain(a.api.inputEvidence()),
    { lastTapAt: 0, lastSpaceAt: 0, trustedPointerAt: 2100, trustedSpaceAt: 2300 },
    'only trusted pointerdown and Space keydown are recorded; untrusted and other keys are ignored');
  for (const v of Object.values(a.api.inputEvidence())) assert.equal(typeof v, 'number', 'no key or text is stored');

  a.clock.t = 2500;
  a.api.closeInputWindow();
  assert.equal(a.F.inputWindowOpen, false);
  assert.deepEqual(a.removed.map((e) => e.type).sort(), ['keydown', 'pointerdown'], 'both listeners are removed');
  a.clock.t = 2600; a.dispatch('pointerdown', { isTrusted: true });
  assert.equal(a.api.inputEvidence().trustedPointerAt, 2100, 'recorded times stay readable after close');
  a.api.closeInputWindow();
  assert.equal(a.removed.length, 2, 'closing twice does not remove again');
});

test('the actor window, slot cleanup, loop wiring and attempt-loss reference are wired in source', () => {
  const tapBody = SRC.slice(SRC.indexOf('  function tap(x, y) {'), SRC.indexOf('  function space(where) {'));
  assert.match(tapBody, /noteAutoInput\('tap'\);\s*el\.dispatchEvent\(new PointerEvent\('pointerdown'/, 'tap records its own time before dispatch');
  const spaceBody = SRC.slice(SRC.indexOf('  function space(where) {'), SRC.indexOf(ACTOR_START));
  assert.match(spaceBody, /noteAutoInput\('space'\);/, 'space records its own time');
  const clearBody = SRC.slice(SRC.indexOf('  function clearPendingWin() {'), SRC.indexOf('  /* ------------------------- in-place recovery'));
  assert.match(clearBody, /closeInputWindow\(\);/, 'a resolved pending catch closes the actor window');
  const loopIoBody = SRC.slice(SRC.indexOf('  const loopIo = {'), SRC.indexOf('  function step() {'));
  assert.match(loopIoBody, /\bopenInputWindow,/, 'loopIo opens the actor window on a new pending catch');
  assert.match(loopIoBody, /scanCardNode: \(\) => \{ try \{ cardNodeState\(false\); \} catch \(e\) \{\} \},/, 'loopIo scans the card node each pending frame');
  const resolveBody = SRC.slice(SRC.indexOf('  function resolveAttempt(verdict, t, why) {'), SRC.indexOf('  /* ------------------------------------------------------- reporting ----- */'));
  assert.match(resolveBody, /const lostDiag = verdict === 'lost' && typeof noteAttemptLostDiag === 'function' \? noteAttemptLostDiag\(\) : null;/, 'a lost attempt writes the pre-text diagnostic reference');
  assert.match(resolveBody, /trophyDiag: lostDiag,/, 'the attempt-loss log carries the reference');
  assert.match(resolveBody, /trophyDiag: lostDiag, at: t \}/, 'the persistent lastAttemptLoss carries the reference');
  assert.match(SRC, /trophyDiag: \(F\.trophyDiagRing \|\| \[\]\)\.slice\(\),/, 'status exposes the bounded diagnostics ring');
  const startBody = SRC.slice(SRC.indexOf('  F.start = function (opts) {'), SRC.indexOf('  F.stop = function () {'));
  assert.match(startBody, /F\.trophySlot = null;/, 'start drops any stored slot frame');
  assert.match(startBody, /F\.trophyDiagRing = \[\];/, 'start clears the diagnostics ring');
  assert.match(startBody, /try \{ closeInputWindow\(\); \} catch \(e\) \{\}/, 'start removes any leftover actor listener');
  const stopBody = SRC.slice(SRC.indexOf('  F.stop = function () {'), SRC.indexOf('  F.pause = function () {'));
  assert.match(stopBody, /F\.trophySlot = null;/, 'stop drops any stored slot frame');
  assert.match(stopBody, /try \{ closeInputWindow\(\); \} catch \(e\) \{\}/, 'stop removes the actor listener');
  const loopSrc = readFileSync(join(__dirname, '..', 'src', 'loop.js'), 'utf8');
  const closeDialBody = loopSrc.slice(loopSrc.indexOf('  function closeDial(F, t, ring, io) {'), loopSrc.indexOf('  /**\n   * Advance the bot state machine by one frame'));
  assert.match(closeDialBody, /F\.pendingWin = rec;\s*if \(io && io\.openInputWindow\) io\.openInputWindow\(\);/, 'a new pending catch opens the actor window');
  assert.match(loopSrc, /if \(awaitingCard && o\.scanCardNode\) o\.scanCardNode\(\);/, 'the loop scans the card node across the pending window');
  const guardAt = loopSrc.indexOf('if (F.trophyWaitAt) return;');
  const cardOverDialAt = loopSrc.indexOf('// 0b. A catch card that lands while the next dial is already locked');
  const bubbleAt = loopSrc.indexOf('// 1. a bubble is always the next thing to press');
  assert.ok(guardAt > cardOverDialAt && guardAt < bubbleAt, 'the trophy hold guard sits before bubble, cast-retry and dial input');
});

