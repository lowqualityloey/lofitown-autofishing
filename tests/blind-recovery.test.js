/*
 * blind-recovery.test.js — the 3.9.95 repair decision.
 *
 * The 2026-12-06 screenshot was a no-catch retry window, not a frozen panel, but the warning was
 * still copy-only: the run could stay blind through the 10-minute ladder. These tests pin the new
 * health-owned path: eligibility, the 2/hour gate, the detector-blind stop, the panel-error arm and
 * the manual reload. The browser navigation itself cannot run in node; every test drives the real
 * decision function with a stubbed page and asserts what it asked the page to do.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const SESSION = require('../session.js');
const T = 1_800_000_000_000;
const receiptHooks = {
  recordReceiptReload: function () {},
  amendReceiptReload: function () {},
  persistReceiptDraft: function () {},
};

function slice(startMarker, endMarker) {
  const start = PANEL.indexOf(startMarker);
  const end = PANEL.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, startMarker + ' has stable boundaries');
  return PANEL.slice(start, end);
}

const ELIGIBLE = slice('function repairHold(status)', '/** The bounded reload gate');
const LADDER = slice('function softEscape()', '/** The bounded reload gate');
const REPAIR = slice('function attemptRepairReload(', 'function manualReloadGame(');
const BREAKER = {
  REPAIR_BREAKER_KEY: 'autofish:repair-breaker:v1',
  REPAIR_BREAKER_MS: 10 * 60 * 1000,
  SOFT_REPAIR_WAIT_MS: 2000,
  softRepair: null,
  document: { visibilityState: 'visible' },
  fishingVisibleNow: function () { return true; },
  gameReadable: function () { return true; },
  promptOnScreen: function () { return false; },
  repairHold: function () { return false; },
  dialRecoveryFinding: function () { return null; },
  markPanelDirty: function () {},
  fish: function () { return null; }
};

function eligibleSandbox(over) {
  const sandbox = {
      ...receiptHooks,
    document: { visibilityState: 'visible' },
    fishingVisibleNow: function () { return sandbox.document.visibilityState === 'visible'; },
    state: { phase: 'running', pauseReason: null, stallExhausted: false },
    focusOn: false,
    inFocusSession: function () { return false; },
    detectorHealthNow: function () { return null; }
  };
  Object.assign(sandbox, over || {});
  vm.runInNewContext(ELIGIBLE + '\nthis.hold = repairHold; this.blind = blindRepairEligible; this.panel = panelErrorEligible;', sandbox);
  return sandbox;
}

test('blind repair eligibility is visible, active, seated and hold-free', () => {
  const s = eligibleSandbox();
  const running = { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  assert.equal(s.blind(running), true, 'a visible running seated detector is repairable');
  assert.equal(s.blind(Object.assign({}, running, { running: false })), false, 'a stopped core is not a blind reload');
  assert.equal(s.blind(Object.assign({}, running, { stalled: true })), false, 'a stalled loop owns its own repair');
  assert.equal(eligibleSandbox({ document: { visibilityState: 'hidden' } }).blind(running), false, 'a hidden tab is not blind');
  assert.equal(eligibleSandbox({ document: { visibilityState: 'hidden' }, fishingVisibleNow: function () { return true; } }).blind(running), true, 'a hidden tab kept alive by PiP is still eligible');
  for (const key of ['needsSeat', 'typing', 'profileOpen', 'playerBlocked']) {
    assert.equal(s.blind(Object.assign({}, running, { [key]: true })), false, key + ' is a hold');
  }
  assert.equal(s.blind(Object.assign({}, running, { gift: { open: true } })), false, 'an open gift is a hold');
  assert.equal(eligibleSandbox({ focusOn: true }).blind(running), false, 'focus mode is a hold');
  assert.equal(eligibleSandbox({ inFocusSession: function () { return true; } }).blind(running), false, 'a focus session is a hold');
});

test('a dial-recovery finding blocks the blind reload at any active phase', () => {
  const finding = { code: 'dial-recovery-failed', channel: 'dial' };
  const s = eligibleSandbox({
    detectorHealthNow: function () { return { state: 'degraded', findings: [finding] }; }
  });
  const running = { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  assert.equal(s.blind(running), false, 'a view-scale failure must not reload the page');
  s.state = { phase: 'paused', pauseReason: 'no-catch', stallExhausted: false };
  assert.equal(s.blind(running), false, 'the no-catch repair must not reload on the same finding');
  s.state = { phase: 'paused', pauseReason: 'cast-stall', stallExhausted: false };
  assert.equal(s.blind(running), false, 'the cast-stall repair must not reload on the same finding');
});

test('three failed dial recalibrations stop with detector and never navigate', () => {
  const calls = { reloads: 0, stops: [], banners: [] };
  const sandbox = {
    state: { phase: 'running', pauseReason: null },
    document: { visibilityState: 'visible' },
    fishingVisibleNow: function () { return true; },
    gameReadable: function () { return true; },
    repairHold: function () { return false; },
    detectorHealthNow: function () {
      return { state: 'degraded', findings: [{ code: 'dial-recovery-failed', channel: 'dial' }] };
    },
    fish: function () { return { recalibrateDial: function () { return { ok: false, fails: 4, tries: 4, lastR: 200 }; } }; },
    dialRecalAt: 0,
    dialRecalFails: 0,
    banner: '',
    markPanelDirty: function () {},
    dispatch: function (fact) { calls.stops.push(fact); },
    guardDiag: function () { return {}; },
    Date: { now: function () { return T; } },
    window: { location: { reload: function () { calls.reloads += 1; } } }
  };
  const source = slice('function promptOnScreen(status)', '/** Running with a live detector');
  vm.runInNewContext(source + '\nthis.run = maybeRecalibrateDial;', sandbox);
  const status = { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  assert.equal(sandbox.run(status, T), true, 'the first failed attempt is handled');
  assert.equal(sandbox.run(status, T + 9_999), false, 'the 10 s throttle suppresses a second attempt');
  assert.equal(sandbox.run(status, T + 10_000), true, 'the second attempt runs');
  assert.equal(sandbox.run(status, T + 20_000), true, 'the third attempt runs');
  assert.equal(calls.stops.length, 1, 'the third failure stops the run once');
  assert.equal(calls.stops[0].reason, 'detector');
  assert.match(sandbox.banner, /dial not found at this view size/);
  assert.equal(calls.reloads, 0, 'no page navigation for a view-scale mismatch');
  // A prompt on screen is not a missing dial: the failure count resets and the stop is dropped.
  const promptStatus = Object.assign({}, status, { sinceBubbleMs: 1200 });
  assert.equal(sandbox.run(promptStatus, T + 30_000), false, 'a prompt suppresses recalibration');
  assert.equal(calls.stops.length, 1, 'a prompt must not add a detector stop');
  assert.equal(sandbox.dialRecalFails, 0, 'the prompt resets the failure count');
});

test('a recalibration with no dial on screen is a wait, not a third strike', () => {
  const calls = { stops: [] };
  const sandbox = {
    state: { phase: 'running', pauseReason: null },
    document: { visibilityState: 'visible' },
    fishingVisibleNow: function () { return true; },
    gameReadable: function () { return true; },
    repairHold: function () { return false; },
    detectorHealthNow: function () {
      return { state: 'degraded', findings: [{ code: 'dial-recovery-failed', channel: 'dial' }] };
    },
    fish: function () { return { recalibrateDial: function () { return { ok: false, noTarget: true, fails: 4, tries: 4, lastR: 200 }; } }; },
    dialRecalAt: 0,
    dialRecalFails: 0,
    banner: '',
    markPanelDirty: function () {},
    dispatch: function (fact) { calls.stops.push(fact); },
    guardDiag: function () { return {}; },
    Date: { now: function () { return T; } },
    window: { location: { reload: function () {} } }
  };
  const source = slice('function promptOnScreen(status)', '/** Running with a live detector');
  vm.runInNewContext(source + '\nthis.run = maybeRecalibrateDial;', sandbox);
  const status = { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  assert.equal(sandbox.run(status, T), false, 'a no-target read is not a handled failure');
  assert.equal(sandbox.run(status, T + 10_000), false);
  assert.equal(sandbox.run(status, T + 20_000), false);
  assert.equal(calls.stops.length, 0, 'a normal bite wait must never stop the run');
  assert.equal(sandbox.dialRecalFails, 0, 'no strike is spent when no dial is present');
  assert.equal(sandbox.banner, '', 'no false view-size banner');
});

test('a page with no readable game is not a blind detector', () => {
  // Live 2026-12-07: an instance mounted while the game was still loading read nothing for three
  // minutes, repaired the page, and the reloaded page walked the character to the return seat. A
  // page with no game object has nothing to read, so silence there is the page, not the detector.
  const running = { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  const noGame = eligibleSandbox({
    window: { __fish: { hasGame: function () { return false; } } },
    activePhase: function () { return true; }
  });
  assert.equal(noGame.blind(running), false, 'no readable game means no blind repair');
  assert.equal(noGame.panel(running), true, 'a panel error still owns its own repair on such a page');
  const noCore = eligibleSandbox({ window: {} });
  assert.equal(noCore.blind(running), true, 'an absent core is not evidence of a missing game');
  const withGame = eligibleSandbox({ window: { __fish: { hasGame: function () { return true; } } } });
  assert.equal(withGame.blind(running), true, 'a readable game keeps the repair eligible');
});

test('the health timer repairs a paused no-catch run with a live or stopped core', () => {
  const cases = [
    { label: 'stopped core', running: false, paused: false, runAgeMs: null, sinceBubbleMs: null, sinceDialMs: null },
    { label: 'live held core', running: true, paused: true, runAgeMs: 240_000, sinceBubbleMs: 240_000, sinceDialMs: 240_000 }
  ];
  for (const c of cases) {
    const calls = { reloads: 0, stops: [], beats: [], records: [], writes: [] };
    const status = {
      running: c.running, paused: c.paused, stalled: false, needsSeat: false, typing: false, profileOpen: false,
      playerBlocked: false, gift: { open: false }, sinceBubbleMs: c.sinceBubbleMs, sinceDialMs: c.sinceDialMs,
      runAgeMs: c.runAgeMs
    };
          let clock = T;
      const sandbox = {
      ...receiptHooks,
      window: {
        AutoFishSession: SESSION,
        location: { reload: function () { calls.reloads += 1; } }
      },
      state: {
        phase: 'paused', pauseReason: 'no-catch', retries: 2, stallExhausted: false,
        startedAt: T - 240_000, blindPauseMs: 0
      },
      document: { visibilityState: 'visible' },
      fishingVisibleNow: function () { return true; },
      pipActiveNow: function () { return false; },
      syncPipState: function () {},
      fish: function () { return { status: function () { return status; } }; },
      focusOn: false,
      inFocusSession: function () { return false; },
      noteTickError: function () {},
      lastTickAt: 0,
      TICK_GUARD_MS: 5000,
      autoReloadAt: 0,
      banner: '',
      blindReloadBlocked: false,
      tickErrors: 0,
      lastTickError: '',
      autoRecoverOn: function () { return true; },
      repairGate: function () { return { allow: true, times: [T] }; },
      readJSON: function () { return []; },
      writeJSON: function (key, value) { calls.writes.push({ key: key, value: value }); },
      writeRepairHeartbeat: function (why) { calls.beats.push(why); },
      recordBlindReload: function (why, outcome, statusArg, ms) { calls.records.push({ why: why, outcome: outcome, ms: ms }); },
      dispatch: function (fact) { calls.stops.push(fact); },
      guardDiag: function () { return {}; },
      Date: { now: function () { return clock; } },
      softRepair: null,
      REPAIR_BREAKER_KEY: 'autofish:repair-breaker:v1',
      REPAIR_BREAKER_MS: 10 * 60 * 1000,
      SOFT_REPAIR_WAIT_MS: 2000,
      RELOAD_GUARD_KEY: 'autofish:reload-guard:v1'
    };
    vm.runInNewContext(
      ELIGIBLE + '\n' + slice('function blindFacts(', 'function blindDiag(') + '\n' +
        slice('function maybeAutoReloadBlind(', 'function maybeAutoReloadPanelError(') + '\n' +
        REPAIR + '\n' +
        slice('function health()', 'var preStatus = null') +
        '\nthis.health = health; this.facts = blindFacts;',
      sandbox
    );
    assert.equal(sandbox.facts(status).running, c.running, c.label + ' running is reported honestly');
    assert.equal(sandbox.facts(status).runAgeMs, c.runAgeMs, c.label + ' run-age is reported honestly');
    assert.doesNotThrow(() => sandbox.health(), 'the guard timer owns the repair');
    assert.equal(calls.reloads, 0, c.label + ' arms the soft ladder first');
    clock = T + 2001;
    assert.doesNotThrow(() => sandbox.health(), 'the ladder finishes on the next guard tick');
    assert.equal(calls.reloads, 1, c.label + ' reloads once');
    assert.deepEqual(calls.beats, ['detector-blind'], c.label + ' asks for a detector-blind continuation');
    assert.deepEqual(calls.records, [{ why: 'detector-blind', outcome: 'reloaded', ms: 240_000 }]);
  }
});

test('a retryable no-catch or cast-stall pause stays eligible, a user pause does not', () => {
  const s = eligibleSandbox();
  const status = { running: false, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  s.state = { phase: 'paused', pauseReason: 'no-catch', stallExhausted: false };
  assert.equal(s.blind(status), true, 'the no-catch pause is where the blind ladder must be cut');
  assert.equal(s.blind(Object.assign({}, status, { running: true, paused: true })), true,
    'the normal pauseCore state reports running:true; phase and pauseReason decide eligibility');
  s.state = { phase: 'paused', pauseReason: 'cast-stall', stallExhausted: false };
  assert.equal(s.blind(Object.assign({}, status, { running: true, stalled: true })), true, 'a retryable cast-stall pause is eligible');
  s.state = { phase: 'paused', pauseReason: 'cast-stall', stallExhausted: true };
  assert.equal(s.blind(Object.assign({}, status, { running: true, stalled: true })), false, 'the spent cast repair owns the hand-off');
  s.state = { phase: 'paused', pauseReason: 'user', stallExhausted: false };
  assert.equal(s.blind(status), false, 'a user pause is never reloaded');
});

function blindHarness(over) {
  const calls = { reloads: 0, stops: [], beats: [], records: [], writes: [] };
  const sandbox = {
      ...receiptHooks,
    ...BREAKER,
    window: {
      AutoFishSession: {
        blindWarning: function () { return 180_000; },
        reloadGate: function () { return { allow: true, times: [T] }; }
      },
      location: { reload: function () { calls.reloads += 1; } }
    },
    state: { phase: 'running', pauseReason: null, retries: 1, stallExhausted: false },
    autoReloadAt: 0,
    banner: '',
    blindReloadBlocked: false,
    tickErrors: 2,
    lastTickError: 'tick: boom',
    autoRecoverOn: function () { return true; },
    blindRepairEligible: function () { return true; },
    blindFacts: function () { return { phase: 'running', sinceBubbleMs: 180_000, sinceDialMs: 200_000, runAgeMs: 200_000 }; },
    repairGate: function () { return { allow: true, times: [T] }; },
    readJSON: function () { return []; },
    writeJSON: function (key, value) { calls.writes.push({ key: key, value: value }); },
    writeRepairHeartbeat: function (why) { calls.beats.push(why); },
    recordBlindReload: function (why, outcome, status, ms) { calls.records.push({ why: why, outcome: outcome, ms: ms }); },
    dispatch: function (fact) { calls.stops.push(fact); },
    guardDiag: function () { return {}; },
    Date: { now: function () { return T; } },
    RELOAD_GUARD_KEY: 'autofish:reload-guard:v1',
    setTimeout: function () { return 0; }
  };
  Object.assign(sandbox, over || {});
  vm.runInNewContext(
    LADDER + '\n' +
      slice('function maybeAutoReloadBlind(', 'function maybeAutoReloadPanelError(') +
      '\n' + REPAIR +
      '\nthis.run = maybeAutoReloadBlind; this.soft = softRepairTick; this.queue = queueRepairReload; this.cancel = cancelSoftRepair;',
    sandbox
  );
  return {
    calls: calls,
    sandbox: sandbox,
    run: function () {
      const status = sandbox.state && sandbox.state.status || { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
      const handled = sandbox.run(status, T);
      if (handled && sandbox.soft) sandbox.soft(status, T + 2001);
      return handled;
    }
  };
}

test('the 3-minute blind repair reloads once and writes the continuation heartbeat', () => {
  const h = blindHarness();
  assert.equal(h.run(), true, 'the repair handled the warning');
  assert.equal(h.calls.reloads, 1, 'exactly one navigation request');
  assert.deepEqual(h.calls.beats, ['detector-blind'], 'the heartbeat names the repair');
  assert.equal(h.sandbox.banner, '', 'a successful request does not leave a warning banner');
  assert.deepEqual(h.calls.records, [{ why: 'detector-blind', outcome: 'reloaded', ms: 180_000 }]);
  const gateWrites = h.calls.writes.filter((w) => w.key === 'autofish:reload-guard:v1');
  assert.equal(gateWrites.length, 1, 'the gate ledger is written once');
  assert.equal(h.calls.writes.filter((w) => w.key === 'autofish:reload-guard:v1').length, 1);
  assert.equal(h.calls.stops.length, 0, 'a reload is not a stop');
  assert.equal(h.sandbox.blindReloadBlocked, true, 'a second health tick cannot double-reload');
});

test('the soft ladder waits, presses Escape, recalibrates and only then reloads', () => {
  const seen = { escape: 0, recal: 0 };
  const h = blindHarness({
    fish: function () {
      return {
        softEscape: function () { seen.escape += 1; return true; },
        recalibrateDial: function () { seen.recal += 1; return { ok: false, lastR: 200 }; }
      };
    }
  });
  const status = { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  assert.equal(h.sandbox.run(status, T), true, 'the repair is queued');
  assert.equal(seen.escape, 0, 'nothing is pressed during the short wait');
  assert.equal(seen.recal, 0, 'no recalibration runs during the short wait');
  h.sandbox.soft(status, T + 1500);
  assert.equal(seen.escape, 0, 'the ladder is still waiting at 1.5 s');
  h.sandbox.soft(status, T + 2001);
  assert.equal(seen.escape, 1, 'Escape is pressed after the wait and before any reload');
  assert.equal(seen.recal, 1, 'one forced dial recalibration runs after Escape');
  assert.equal(h.calls.reloads, 1, 'the still-blind page then reloads');
});

test('the soft ladder aborts on a prompt, a seat hold or a successful recalibration', () => {
  const prompt = blindHarness({ promptOnScreen: function () { return true; } });
  prompt.run();
  assert.equal(prompt.calls.reloads, 0, 'a visible prompt is not a reload');
  assert.equal(prompt.calls.stops.length, 0);

  const seated = blindHarness({ repairHold: function () { return true; } });
  seated.run();
  assert.equal(seated.calls.reloads, 0, 'a seat hold is not a reload');

  const fixed = blindHarness({
    fish: function () {
      return { softEscape: function () {}, recalibrateDial: function () { return { ok: true, lastR: 200 }; } };
    }
  });
  fixed.run();
  assert.equal(fixed.calls.reloads, 0, 'a dial found by the ladder keeps the page');
  assert.match(fixed.sandbox.banner, /dial found at this view size/);
});

test('the ladder does not reload when the detector recovers during the wait', () => {
  let blind = 180_000;
  const h = blindHarness({
    window: {
      AutoFishSession: { blindWarning: () => blind, reloadGate: () => ({ allow: true, times: [T] }) },
      location: { reload: function () { h.calls.reloads += 1; } }
    },
    blindFacts: function () { return { phase: 'running' }; }
  });
  const status = { running: true, stalled: false, needsSeat: false, typing: false, profileOpen: false, playerBlocked: false, gift: { open: false } };
  assert.equal(h.sandbox.run(status, T), true, 'the blind repair is queued');
  blind = null;
  h.sandbox.soft(status, T + 2001);
  assert.equal(h.calls.reloads, 0, 'a detector that recovered keeps the page');
  assert.match(h.sandbox.banner, /detector recovered/);
});

test('the repair breaker expires after ten minutes', () => {
  const box = {
    readJSON: function () { return { why: 'detector-blind', at: T }; },
    writeJSON: function () {},
    REPAIR_BREAKER_KEY: 'autofish:repair-breaker:v1',
    REPAIR_BREAKER_MS: 10 * 60 * 1000,
    localStorage: { removeItem: function () {} },
    SOFT_REPAIR_WAIT_MS: 2000
  };
  vm.runInNewContext(LADDER + '\nthis.tripped = repairBreakerTripped;', box);
  assert.equal(box.tripped('detector-blind', T + 600_000), true, 'the same cause inside ten minutes trips');
  assert.equal(box.tripped('detector-blind', T + 600_001), false, 'the record expires after ten minutes');
  assert.equal(box.tripped('panel-error', T + 1000), false, 'a different cause does not trip');
});

test('a reload that cannot navigate puts the gate back', () => {
  const h = blindHarness({
    window: {
      AutoFishSession: {
        blindWarning: function () { return 180_000; },
        reloadGate: function () { return { allow: true, times: [T] }; }
      },
      location: { reload: function () { throw new Error('blocked'); } }
    }
  });
  assert.equal(h.run(), true, 'the failed navigation is handled');
  assert.deepEqual(h.calls.records.map((r) => r.outcome), ['reloaded', 'reload-failed']);
  const gateWrites = h.calls.writes.filter((w) => w.key === 'autofish:reload-guard:v1');
  assert.equal(gateWrites.length, 2, 'the gate is written and then restored');
  assert.deepEqual(gateWrites[0].value, [T]);
  assert.deepEqual(gateWrites[1].value, [], 'the failed reload did not spend a gate slot');
  assert.equal(h.calls.stops.length, 1, 'the run still stops when the page cannot reload');
  assert.equal(h.calls.stops[0].reason, 'detector-blind');
});

test('a refused gate stops with detector-blind instead of running on', () => {
  let gateCalls = 0;
  const h = blindHarness({
    repairGate: function () { gateCalls += 1; return { allow: false, times: [] }; }
  });
  assert.equal(h.run(), true, 'the refusal is a handled decision');
  assert.equal(gateCalls, 1);
  assert.equal(h.calls.reloads, 0, 'no page navigation');
  assert.equal(h.calls.beats.length, 0, 'no continuation heartbeat for a refused repair');
  assert.equal(h.calls.stops.length, 1, 'the run is stopped');
  assert.equal(h.calls.stops[0].type, 'stop');
  assert.equal(h.calls.stops[0].reason, 'detector-blind');
  assert.match(h.sandbox.banner, /auto-reload limit reached/);
  assert.deepEqual(h.calls.records, [{ why: 'detector-blind', outcome: 'refused', ms: 180_000 }]);
  assert.equal(h.sandbox.blindReloadBlocked, true, 'a refused repair still latches the arm');

  const stopThrow = blindHarness({
    repairGate: function () { return { allow: false, times: [] }; },
    dispatch: function () { throw new Error('stop failed'); }
  });
  assert.throws(() => stopThrow.run(), /stop failed/);
  assert.equal(stopThrow.sandbox.blindReloadBlocked, true, 'the latch is set before a throwing stop');

  const beatThrow = blindHarness({
    writeRepairHeartbeat: function () { throw new Error('heartbeat failed'); }
  });
  assert.throws(() => beatThrow.run(), /heartbeat failed/);
  assert.equal(beatThrow.sandbox.blindReloadBlocked, true, 'the latch is set before a throwing heartbeat');
});

test('auto-recover off and a hold suppress the blind repair without stopping', () => {
  const off = blindHarness({ autoRecoverOn: function () { return false; } });
  assert.equal(off.run(), false);
  assert.equal(off.calls.reloads + off.calls.stops.length, 0, 'off is a manual decision, not a repair');

  const held = blindHarness({ blindRepairEligible: function () { return false; } });
  assert.equal(held.run(), false);
  assert.equal(held.calls.reloads + held.calls.stops.length, 0, 'a hold keeps the run');
});

test('a stop, a new start, or Auto-off cancels a queued soft repair', () => {
  const h = blindHarness();
  assert.equal(h.sandbox.queue('detector-blind', {}, T, 180_000, function () {}), 'wait', 'the repair queues');
  assert.ok(h.sandbox.softRepair, 'the queue is armed');
  assert.equal(h.sandbox.cancel(), true, 'the cancel reports that it removed the queue');
  assert.equal(h.sandbox.softRepair, null, 'the queue is gone');
  assert.equal(h.sandbox.banner, '', 'the checking banner is cleared');
  assert.equal(h.sandbox.soft({}, T + 2001), false, 'the ladder has nothing to run');
  assert.equal(h.calls.reloads, 0, 'no reload after a cancel');

  const off = blindHarness();
  off.sandbox.queue('panel-error', {}, T, null, null);
  off.sandbox.autoRecoverOn = function () { return false; };
  assert.equal(off.sandbox.soft({}, T + 2001), false, 'Auto-off stops the ladder');
  assert.equal(off.sandbox.softRepair, null, 'Auto-off drops the queue');
  assert.equal(off.calls.reloads, 0, 'Auto-off never reloads');
});

test('a user pause or a focus hold cancels a queued soft repair and never reloads', () => {
  const held = blindHarness({ state: { phase: 'paused', pauseReason: 'user', retries: 1, stallExhausted: false } });
  assert.equal(held.sandbox.queue('detector-blind', {}, T, 180_000, null), 'wait', 'the repair queues before the pause');
  assert.equal(held.sandbox.soft({}, T + 2001), false, 'the ladder refuses to run under a user pause');
  assert.equal(held.calls.reloads, 0, 'no reload under a user pause');
  assert.equal(held.sandbox.softRepair, null, 'the queue is dropped');
  assert.equal(held.sandbox.banner, '', 'the checking banner is cleared');

  const focus = blindHarness({ state: { phase: 'paused', pauseReason: 'focus', retries: 1, stallExhausted: false } });
  focus.sandbox.queue('panel-error', {}, T, null, null);
  assert.equal(focus.sandbox.soft({}, T + 2001), false, 'a focus hold cancels the ladder too');
  assert.equal(focus.calls.reloads, 0, 'no reload under a focus hold');

  const idle = blindHarness({ state: { phase: 'idle', pauseReason: null, retries: 0, stallExhausted: false } });
  idle.sandbox.queue('panel-error', {}, T, null, null);
  assert.equal(idle.sandbox.soft({}, T + 2001), false, 'an idle panel never reloads');
  assert.equal(idle.calls.reloads, 0);
});

test('the stop, start and Auto-recover paths call the queue cancel', () => {
  const start = slice('startCore: function (a) {', 'stopCore:');
  assert.match(start, /cancelSoftRepair\(\)/, 'a new core cancels the old page repair');
  const stop = slice('stopCore: function () {', 'pauseCore:');
  assert.match(stop, /cancelSoftRepair\(\)/, 'a stop cancels the repair before the core stops');
  const pause = slice('pauseCore: function () {', 'resumeCore:');
  assert.match(pause, /cancelSoftRepair\(\)/, 'a pause cancels the queued repair');
  assert.match(pause, /holdPausedReturn\(\)/, 'a pause stops the return walk');
  const resume = slice('resumeCore: function () {', 'holdCasts:');
  assert.match(resume, /rearmPausedReturn\(\)/, 'resume re-arms the walk the pause stopped');
  const dispatch = slice('function dispatch(fact)', '/* -------------------------------------------------------- wake lock');
  assert.match(dispatch, /fact\.type === 'start'[\s\S]*?cancelSoftRepair\(\)/, 'an accepted waiting start cancels it');
  const toggle = slice('recoverToggle.addEventListener', 'seatSelect.addEventListener');
  assert.match(toggle, /cancelSoftRepair\(\)/, 'turning Auto-recover off cancels it');
  const tick = slice('function softRepairTick(', 'function repairBreakerTripped(');
  assert.match(tick, /!autoRecoverOn\(\)/, 'the ladder also refuses to run with Auto-recover off');
});

const PANEL_ERROR = slice('function maybeAutoReloadPanelError(', 'function manualReloadGame(');

test('both repair arms share one reload transaction', () => {
  assert.equal((PANEL.match(/function runRepairReload\(/g) || []).length, 1, 'one shared helper');
  assert.equal((PANEL.match(/function attemptRepairReload\(/g) || []).length, 1, 'one shared reload transaction');
  assert.match(slice('function maybeAutoReloadBlind(', 'function maybeAutoReloadPanelError('), /queueRepairReload\('detector-blind'/, 'the blind arm queues it behind the soft ladder');
  assert.match(PANEL_ERROR, /queueRepairReload\('panel-error'/, 'the panel-error arm queues it behind the soft ladder');
  assert.equal((PANEL.match(/var priorGateTimes/g) || []).length, 1, 'the gate rollback lives in one place');
  assert.equal((REPAIR.match(/window\.location\.reload\(\)/g) || []).length, 1, 'one navigation call in the shared helper');
  const stall = slice('function stallRepairReload(', 'function manualReloadGame(');
  assert.match(stall, /attemptRepairReload\('cast-stall'/, 'cast-stall uses the shared helper');
  assert.doesNotMatch(stall, /\.reload\(\)/, 'cast-stall does not navigate on its own');
  const manual = slice('function manualReloadGame()', 'function fillProfiles(');
  assert.match(manual, /attemptRepairReload\('manual'/, 'manual reload uses the shared helper');
  assert.doesNotMatch(manual, /\.reload\(\)/, 'manual reload does not navigate on its own');
  assert.match(REPAIR, /writeRepairHeartbeat\(why\)/, 'the helper writes the continuation marker through one call');
});

function panelHarness(over) {
  const calls = { reloads: 0, stops: [], beats: [], records: [], writes: [] };
  const sandbox = {
      ...receiptHooks,
    ...BREAKER,
    gameReadable: function () { return true; },
    repairHold: function () { return false; },
    dialRecoveryFinding: function () { return null; },
    window: {
      AutoFishSession: { reloadGate: function () { return { allow: true, times: [T] }; } },
      location: { reload: function () { calls.reloads += 1; } }
    },
    state: { phase: 'running', pauseReason: null, retries: 0 },
    autoReloadAt: 0,
    banner: '',
    tickErrors: 1,
    healthTickErrors: 0,
    panelErrorChecks: 0,
    lastTickAt: T - 1_000,
    TICK_GUARD_MS: 5_000,
    autoRecoverOn: function () { return true; },
    panelErrorEligible: function () { return true; },
    repairGate: function () { return { allow: true, times: [T] }; },
    readJSON: function () { return []; },
    writeJSON: function (key, value) { calls.writes.push({ key: key, value: value }); },
    writeRepairHeartbeat: function (why) { calls.beats.push(why); },
    recordBlindReload: function (why, outcome) { calls.records.push({ why: why, outcome: outcome }); },
    dispatch: function (fact) { calls.stops.push(fact); },
    guardDiag: function () { return {}; },
    Date: { now: function () { return T; } },
    RELOAD_GUARD_KEY: 'autofish:reload-guard:v1'
  };
  Object.assign(sandbox, over || {});
  vm.runInNewContext(LADDER + '\n' + PANEL_ERROR + '\nthis.run = maybeAutoReloadPanelError; this.soft = softRepairTick;', sandbox);
  return {
    calls: calls,
    sandbox: sandbox,
    run: function (status, at) {
      const handled = sandbox.run(status, at);
      if (handled && sandbox.soft) sandbox.soft(status, (at || T) + 2001);
      return handled;
    }
  };
}

test('a transient panel error does not reload; three failing checks do', () => {
  const h = panelHarness();
  const status = {};
  assert.equal(h.run(status, T), false, 'the first growing check only counts');
  assert.equal(h.calls.reloads, 0);
  h.sandbox.tickErrors = 2;
  assert.equal(h.run(status, T), false, 'the second growing check only counts');
  assert.equal(h.calls.reloads, 0);
  h.sandbox.tickErrors = 3;
  assert.equal(h.run(status, T), true, 'the third consecutive failure repairs');
  assert.equal(h.calls.reloads, 1);
  assert.deepEqual(h.calls.beats, ['panel-error']);
  assert.deepEqual(h.calls.records, [{ why: 'panel-error', outcome: 'reloaded' }]);
  assert.equal(h.calls.stops.length, 0);
});

test('one transient throw followed by the same error count does not reload', () => {
  const h = panelHarness({ tickErrors: 1, healthTickErrors: 0 });
  assert.equal(h.run({}, T), false, 'the first growth only counts');
  assert.equal(h.run({}, T), false, 'the same count is not still growing');
  assert.equal(h.run({}, T), false, 'three constant checks are not a repair');
  assert.equal(h.calls.reloads, 0, 'a transient throw never reloads a healthy run');
});

test('a quiet tick resets the panel-error count; a dead tick loop reloads after three checks', () => {
  const quiet = panelHarness();
  quiet.run({}, T);
  quiet.sandbox.tickErrors = 0;
  quiet.sandbox.healthTickErrors = 0;
  quiet.run({}, T);
  assert.equal(quiet.sandbox.panelErrorChecks, 0, 'a clean check clears the consecutive count');

  const dead = panelHarness({ tickErrors: 0, healthTickErrors: 0, lastTickAt: T - 16_000 });
  assert.equal(dead.run({}, T), false);
  assert.equal(dead.run({}, T), false);
  assert.equal(dead.run({}, T), true, 'a tick loop dead for three guard intervals reopens the page');
  assert.equal(dead.calls.reloads, 1);
});

test('a panel-error reload that cannot navigate puts the gate back', () => {
  const h = panelHarness({
    window: {
      AutoFishSession: { reloadGate: function () { return { allow: true, times: [T] }; } },
      location: { reload: function () { throw new Error('blocked'); } }
    }
  });
  h.sandbox.tickErrors = 1;
  h.run({}, T);
  h.sandbox.tickErrors = 2;
  h.run({}, T);
  h.sandbox.tickErrors = 3;
  assert.equal(h.run({}, T), true);
  assert.deepEqual(h.calls.records.map((r) => r.outcome), ['reloaded', 'reload-failed']);
  const gateWrites = h.calls.writes.filter((w) => w.key === 'autofish:reload-guard:v1');
  assert.deepEqual(gateWrites.map((w) => w.value), [[T], []], 'the failed navigation returns the gate slot');
  assert.equal(h.calls.stops.length, 1);
  assert.equal(h.calls.stops[0].reason, 'panel-error');
});

test('a refused panel-error gate stops with panel-error', () => {
  const h = panelHarness({
    repairGate: function () { return { allow: false, times: [] }; }
  });
  h.sandbox.tickErrors = 1;
  h.run({}, T);
  h.sandbox.tickErrors = 2;
  h.run({}, T);
  h.sandbox.tickErrors = 3;
  assert.equal(h.run({}, T), true);
  assert.equal(h.calls.reloads, 0);
  assert.equal(h.calls.stops.length, 1);
  assert.equal(h.calls.stops[0].reason, 'panel-error');
  assert.deepEqual(h.calls.records, [{ why: 'panel-error', outcome: 'refused' }]);
});

const MANUAL = slice('function attemptRepairReload(', 'function fillProfiles(');

test('manual Reload game writes a continuation heartbeat and never consumes the gate', () => {
  const calls = { reloads: 0, beats: [], records: [], writes: [] };
  const sandbox = {
      ...receiptHooks,
    window: { location: { reload: function () { calls.reloads += 1; } } },
    state: { phase: 'running', pauseReason: null, retries: 0 },
    autoReloadAt: 0,
    banner: '',
    tickErrors: 0,
    lastTickError: '',
    recordBlindReload: function (why, outcome) { calls.records.push({ why: why, outcome: outcome }); },
    writeRepairHeartbeat: function (why) { calls.beats.push(why); },
    writeJSON: function (key, value) { calls.writes.push({ key: key, value: value }); },
    Date: { now: function () { return T; } },
    render: function () {},
    markPanelDirty: function () {}
  };
  vm.runInNewContext(MANUAL + '\nthis.run = manualReloadGame;', sandbox);
  sandbox.run();
  assert.equal(calls.reloads, 1, 'the page is reloaded');
  assert.deepEqual(calls.beats, ['manual']);
  assert.deepEqual(calls.records, [{ why: 'manual', outcome: 'reloaded' }]);
  assert.equal(calls.writes.length, 0, 'the manual path never reads or writes the reload gate');
});

test('manual Reload game records a failed navigation honestly', () => {
  const calls = { records: [] };
  const sandbox = {
      ...receiptHooks,
    window: { location: { reload: function () { throw new Error('blocked'); } } },
    state: { phase: 'running', pauseReason: null, retries: 0 },
    autoReloadAt: 0,
    banner: '',
    recordBlindReload: function (why, outcome) { calls.records.push({ why: why, outcome: outcome }); },
    writeRepairHeartbeat: function () {},
    Date: { now: function () { return T; } },
    render: function () {},
    markPanelDirty: function () {}
  };
  vm.runInNewContext(MANUAL + '\nthis.run = manualReloadGame;', sandbox);
  sandbox.run();
  assert.deepEqual(calls.records.map((r) => r.outcome), ['reloaded', 'reload-failed'], 'the catch overwrites the optimistic outcome');
  assert.match(sandbox.banner, /page would not reload/);
});

test('restoreBlindReload recovers a saved decision and rejects junk', () => {
  const source = slice('function restoreBlindReload(', 'function recordBlindReload(');
  const record = { why: 'detector-blind', outcome: 'reloaded', at: T };
  const saved = { lastBlindReload: null, BLIND_RELOAD_KEY: 'autofish:blind-reload:v1', readJSON: function () { return record; } };
  vm.runInNewContext(source + '\nthis.run = restoreBlindReload;', saved);
  saved.run();
  assert.equal(saved.lastBlindReload, record, 'the saved repair is restored on mount');

  const junk = { lastBlindReload: null, BLIND_RELOAD_KEY: 'autofish:blind-reload:v1', readJSON: function () { return 'not-an-object'; } };
  vm.runInNewContext(source + '\nthis.run = restoreBlindReload;', junk);
  junk.run();
  assert.equal(junk.lastBlindReload, null, 'a malformed record is ignored');
});

test('recordBlindReload persists the last decision for the reloaded page', () => {
  const writes = [];
  const sandbox = {
      ...receiptHooks,
    lastBlindReload: null,
    state: { phase: 'running', pauseReason: null, retries: 2 },
    tickErrors: 3,
    lastTickError: 'tick: boom',
    blindFacts: function () { return { sinceBubbleMs: 180000, sinceDialMs: 200000 }; },
    writeJSON: function (key, value) { writes.push({ key: key, value: value }); },
    Date: { now: function () { return T; } },
    BLIND_RELOAD_KEY: 'autofish:blind-reload:v1'
  };
  const source = slice('function recordBlindReload(', 'function maybeAutoReloadBlind(');
  vm.runInNewContext(source + '\nthis.run = recordBlindReload;', sandbox);
  sandbox.run('detector-blind', 'reloaded', {}, 180000);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].key, 'autofish:blind-reload:v1');
  assert.equal(writes[0].value.outcome, 'reloaded');
  assert.equal(writes[0].value.sinceBubbleMs, 180000);
  assert.equal(writes[0].value.lastTickError, 'tick: boom');
});

test('health runs the blind repair before a tick that would throw', () => {
  const calls = { blind: 0, tick: 0, errors: 0 };
  const sandbox = {
      ...receiptHooks,
    state: { phase: 'running' },
    Date: { now: function () { return T; } },
    fish: function () { return { status: function () { return {}; } }; },
    maybeAutoReloadBlind: function () { calls.blind += 1; return true; },
    tick: function () { calls.tick += 1; throw new Error('tick went boom'); },
    noteTickError: function () { calls.errors += 1; },
    document: { visibilityState: 'visible' },
    fishingVisibleNow: function () { return true; },
    syncPipState: function () {},
    lastTickAt: 0,
    TICK_GUARD_MS: 5000,
    window: {}
  };
  const health = slice('function health()', 'var preStatus = null');
  vm.runInNewContext(health + '\nthis.run = health;', sandbox);
  assert.doesNotThrow(() => sandbox.run(), 'the guard timer survives the throwing tick');
  assert.equal(calls.blind, 1, 'the blind repair ran');
  assert.equal(calls.tick, 0, 'a repair that owns the frame never enters tick');

  const fallback = {
    state: { phase: 'running' },
    Date: { now: function () { return T; } },
    fish: function () { return { status: function () { return {}; } }; },
    maybeAutoReloadBlind: function () { return false; },
    tick: function () { calls.tick += 1; throw new Error('tick went boom'); },
    noteTickError: function () { calls.errors += 1; },
    document: { visibilityState: 'visible' },
    fishingVisibleNow: function () { return true; },
    syncPipState: function () {},
    lastTickAt: T - 6000,
    TICK_GUARD_MS: 5000,
    window: {}
  };
  vm.runInNewContext(health + '\nthis.run = health;', fallback);
  assert.doesNotThrow(() => fallback.run(), 'a throwing tick is caught by the health watchdog');
  assert.equal(calls.tick, 1, 'the silent re-entry was attempted');
  assert.equal(calls.errors, 1, 'the throw was recorded before re-entry');
});

test('health wiring keeps the blind check first and the panel check last', () => {
  const health = slice('function health()', 'var preStatus = null');
  const blindAt = health.indexOf('maybeAutoReloadBlind(status, now)');
  const tickAt = health.indexOf('tick();', blindAt);
  assert.ok(blindAt > 0, 'health owns the blind check');
  assert.ok(tickAt > blindAt, 'the blind check runs first');
  const recalAt = health.indexOf('maybeRecalibrateDial(status, now)');
  assert.ok(recalAt > 0 && recalAt < blindAt, 'the dial recalibration runs before the blind repair');
  assert.ok(health.indexOf('maybeAutoReloadPanelError') > tickAt, 'the panel-error arm sees the tick errors');
  assert.match(PANEL, /autoReloadWhy: why/, 'the repair heartbeat names its reason');
  assert.match(PANEL, /returnSpot: returnSpotPref/, 'the repair heartbeat returns to the selected seat');
  assert.ok(PANEL.includes('autoReloadWhy === \'detector-blind\''), 'the reloaded page recognizes the blind repair');
  assert.ok(PANEL.includes('autoReloadWhy === \'panel-error\''), 'the reloaded page recognizes the panel repair');
  assert.ok(PANEL.includes('autoReloadWhy === \'manual\''), 'the reloaded page recognizes the manual reload');
});

test('a panel error is surfaced above the blind note and exposes a manual action', () => {
  assert.match(PANEL, /\(panelErrorVisible \? banner : ''\) \|\| blindNote/, 'the panel-error line outranks blind');
  assert.match(PANEL, /else if \(panelErrorVisible\) ui\.banner\.className = 'banner panel-error'/, 'it has its own error colour');
  assert.ok(PANEL.includes("reloadBar: reloadBarEl, reloadGame: reloadGameBtn"), 'the reload bar is wired');
  assert.ok(PANEL.includes("reloadGameBtn.addEventListener('click', manualReloadGame)"), 'the button owns the manual path');
  assert.ok(PANEL.includes('lastBlindReload: lastBlindReload'), 'the repair evidence rides guard()');
  assert.ok(PANEL.includes('blindReload: lastBlindReload'), 'the repair evidence rides exportDiag()');
  assert.ok(PANEL.includes("window.__panel.lastBlindReload = function () { return lastBlindReload; }"), 'the live evidence is callable');
});
