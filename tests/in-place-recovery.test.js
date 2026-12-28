/* in-place-recovery.test.js — in-place stuck-catch recovery (spec 2026-12-20).
 *
 * The pure half is `src/diagnostics.js` with plain fixtures: reading the game's input lock, the
 * rolling cap, the nine guards that must all hold before the core may call the game's no-result
 * handler, the verification, and the facts the latch records. The call site in `autofish.js` is
 * compiled out of the core and run against a fake game and a hand-moved clock. Nothing here
 * touches a real game.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const LOOP = require('../src/loop.js');

const {
  gameResultLock, gameStuckState, inPlaceUnlockGate, inPlaceUnlockDue, inPlaceUnlockVerified,
  createResultMissing,
} = require('../src/diagnostics.js');

const REASON = 'waiting-for-result';
const T = 10_000;

/** A stand-in for the game's FishingManager in the stuck state the 2026-12-20 incident showed. */
function manager(over) {
  return Object.assign({
    destroyed: false,
    input: { disableInputEvents: new Set([REASON]) },
    onFishingResult() {},
    isFishing: false,
    canCatchFish: false,
    currentFish: { name: 'Walleye', rarityTier: 'Uncommon' },
    currentChallenge: 'a7d14e462c058f94a6539a304575970c',
  }, over || {});
}

/** The core's state once the result-missing latch has fired for a winning catch. */
function latched(over) {
  return Object.assign({
    opts: { inPlaceRecover: true },
    resultMissing: true, geo: null,
    pendingWin: { verdict: 'hit', closedAt: 1000 },
    attempt: { n: 72, presses: 5, dials: 1, dialHits: 1 },
  }, over || {});
}

const stuck = gameStuckState(manager());

test('gameResultLock copies the game lock and keeps no reference to it', () => {
  const set = new Set(['chat', REASON]);
  const lock = gameResultLock({ input: { disableInputEvents: set } });
  assert.deepEqual(lock, { reasons: ['chat', REASON], held: true });
  set.add('later');
  assert.deepEqual(lock.reasons, ['chat', REASON], 'the copy does not change with the game');
  assert.deepEqual(gameResultLock({ input: { disableInputEvents: new Set(['chat']) } }), { reasons: ['chat'], held: false });
});

test('gameResultLock is null when the lock cannot be read', () => {
  assert.equal(gameResultLock(null), null);
  assert.equal(gameResultLock({}), null, 'no input manager');
  assert.equal(gameResultLock({ input: {} }), null, 'no lock set');
  assert.equal(gameResultLock({ input: { disableInputEvents: { has: () => false } } }), null, 'has() alone is not a lock');
  assert.equal(gameResultLock({ input: { disableInputEvents: 3 } }), null);
});

test('gameStuckState reports the game as plain data and never invents a flag', () => {
  assert.deepEqual(stuck, {
    manager: true, prompt: false, lock: [REASON], held: true, hasHandler: true,
    isFishing: false, canCatch: false, fish: 'Walleye', rarity: 'Uncommon', challenge: 'a7d14e46',
  });
  assert.equal(gameStuckState(manager(), true).prompt, true, 'a prompt on screen is part of the state');
  assert.deepEqual(gameStuckState(null), {
    manager: false, prompt: false, lock: null, held: false, hasHandler: false,
    isFishing: null, canCatch: null, fish: null, rarity: null, challenge: null,
  }, 'no manager is reported, not guessed');
  assert.equal(gameStuckState(manager({ destroyed: true })).manager, false, 'a destroyed manager is no manager');
  const sparse = gameStuckState(manager({
    isFishing: 1, canCatchFish: undefined, currentFish: null, currentChallenge: '', onFishingResult: 'renamed',
  }));
  assert.deepEqual(
    [sparse.manager, sparse.isFishing, sparse.canCatch, sparse.fish, sparse.rarity, sparse.challenge, sparse.hasHandler],
    [true, null, null, null, null, null, false],
    'a flag the game does not expose stays null, and a renamed handler is not a handler');
});

test('the cap allows three calls in a rolling hour and refuses the fourth', () => {
  const HOUR = 60 * 60 * 1000;
  let gate = inPlaceUnlockGate([], 0);
  assert.deepEqual(gate, { allow: true, times: [0] });
  gate = inPlaceUnlockGate(gate.times, 1000);
  gate = inPlaceUnlockGate(gate.times, 2000);
  assert.deepEqual(gate, { allow: true, times: [0, 1000, 2000] });
  assert.deepEqual(inPlaceUnlockGate(gate.times, 3000), { allow: false, times: [0, 1000, 2000] }, 'the fourth is refused and nothing is recorded');
  assert.deepEqual(inPlaceUnlockGate(gate.times, HOUR), { allow: true, times: [1000, 2000, HOUR] }, 'a stamp exactly one window old has aged out');
  assert.deepEqual(inPlaceUnlockGate(null, 5), { allow: true, times: [5] }, 'no history is an empty one');
  assert.deepEqual(inPlaceUnlockGate(['x', 1, Number.NaN], 2), { allow: true, times: [1, 2] }, 'non-numbers are dropped');
});

test('inPlaceUnlockDue refuses, guard by guard, until every one holds', () => {
  assert.deepEqual(inPlaceUnlockDue(latched({ opts: {} }), undefined, T), { ok: false, why: 'off' },
    'off is answered before the game is even looked at');
  assert.equal(inPlaceUnlockDue(latched({ opts: { inPlaceRecover: false } }), stuck, T).why, 'off');
  assert.equal(inPlaceUnlockDue(latched({ opts: { inPlaceRecover: 'yes' } }), stuck, T).why, 'off', 'only true is on');
  assert.equal(inPlaceUnlockDue(latched({ resultMissing: false }), stuck, T).why, 'not-latched');
  assert.equal(inPlaceUnlockDue(latched({ pendingWin: null }), stuck, T).why, 'not-latched');
  assert.equal(inPlaceUnlockDue(latched({ pendingWin: { verdict: 'miss', closedAt: 1000 } }), stuck, T).why, 'not-latched');
  assert.equal(inPlaceUnlockDue(latched({ pendingWin: { verdict: 'hit', closedAt: 1000, shapeSeen: true } }), stuck, T).why, 'not-latched');
  assert.equal(inPlaceUnlockDue(latched({ pendingWin: { verdict: 'hit', closedAt: 1000, landed: true } }), stuck, T).why, 'not-latched');
  assert.equal(inPlaceUnlockDue(latched({ pendingWin: { verdict: 'hit', closedAt: null } }), stuck, T).why, 'not-latched');
  assert.equal(inPlaceUnlockDue(latched({ attempt: { n: 72, presses: 0, dialHits: 0 } }), stuck, T).why, 'not-latched');
  assert.equal(inPlaceUnlockDue(latched({ geo: { cx: 1, cy: 1, R: 80 } }), stuck, T).why, 'busy', 'a live dial is not a stuck catch');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(manager(), true), T).why, 'busy', 'a prompt on screen means the game answered');
  assert.equal(inPlaceUnlockDue(latched(), null, T).why, 'no-manager');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(null), T).why, 'no-manager');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(manager({ input: null })), T).why, 'lock-unreadable');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(manager({ input: { disableInputEvents: new Set() } })), T).why, 'lock-absent');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(manager({ isFishing: true })), T).why, 'game-fishing');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(manager({ canCatchFish: true })), T).why, 'game-fishing');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(manager({ isFishing: undefined })), T).why, 'game-fishing',
    'an unknown flag is not a pass');
  assert.equal(inPlaceUnlockDue(latched(), gameStuckState(manager({ onFishingResult: undefined })), T).why, 'no-handler');
  assert.equal(inPlaceUnlockDue(latched({ inPlaceUnlockAttempt: { n: 72, at: 9000, reasons: [REASON] } }), stuck, T).why, 'already-tried',
    'one call per catch');
  assert.equal(inPlaceUnlockDue(latched({ inPlaceUnlockAttempt: { n: 71, at: 9000, reasons: [REASON] } }), stuck, T).ok, true,
    'an earlier catch does not block this one');
  assert.equal(inPlaceUnlockDue(latched({ inPlaceUnlockTimes: [T - 1, T - 2, T - 3] }), stuck, T).why, 'cap');
  assert.deepEqual(inPlaceUnlockDue(latched({ inPlaceUnlockTimes: [T - 1] }), stuck, T), { ok: true, why: null, times: [T - 1, T] },
    'every guard held, and the call is booked into the cap');
});

test('a recovery needs both the lock gone and the cast prompt back', () => {
  assert.equal(inPlaceUnlockVerified({ held: false }, true), true);
  assert.equal(inPlaceUnlockVerified({ held: true }, true), false, 'the lock is still up');
  assert.equal(inPlaceUnlockVerified({ held: false }, false), false, 'no prompt to tap');
  assert.equal(inPlaceUnlockVerified(null, true), false, 'an unreadable lock proves nothing');
});

test('the latch evidence records what the game and the loop reported', () => {
  const F = {
    attempt: { n: 72, presses: 5, dials: 1, dialHits: 1, startedAt: 2986395.6 },
    pendingWin: { closedAt: 2987739.3 },
    gameStuck: gameStuckState(manager()),
    lastDialCause: { tap: false, space: false, unknown: true, at: 0, dialAt: 2986395.6, kind: 'unknown' },
    lastReelAt: 2955000,
  };
  assert.equal(createResultMissing(F, function () {}).mark(2995741, 'test'), true);
  const ev = F.lastResultMissing;
  assert.deepEqual(
    { lock: ev.lock, isFishing: ev.isFishing, canCatch: ev.canCatch, fish: ev.fish, rarity: ev.rarity,
      challenge: ev.challenge, dialCause: ev.dialCause, sinceReelMs: ev.sinceReelMs },
    { lock: [REASON], isFishing: false, canCatch: false, fish: 'Walleye', rarity: 'Uncommon',
      challenge: 'a7d14e46', dialCause: 'unknown', sinceReelMs: 40741 });
  assert.notEqual(ev.lock, F.gameStuck.lock, 'not the same array');
  ev.lock.push('mutated');
  assert.deepEqual(F.gameStuck.lock, [REASON], 'the evidence owns its copy of the lock');
});

test('the latch evidence is null, not invented, when nothing was read', () => {
  const fresh = () => ({ attempt: { n: 1, startedAt: 5 }, pendingWin: { closedAt: 1000 } });
  const none = fresh();
  createResultMissing(none, function () {}).mark(9002, 'test');
  assert.deepEqual(
    [none.lastResultMissing.lock, none.lastResultMissing.isFishing, none.lastResultMissing.canCatch, none.lastResultMissing.fish,
      none.lastResultMissing.rarity, none.lastResultMissing.challenge, none.lastResultMissing.dialCause, none.lastResultMissing.sinceReelMs],
    [null, null, null, null, null, null, null, null]);

  // A dial cause from an earlier catch is not this catch's; a REEL sighting is reported with its age.
  const other = fresh();
  other.lastDialCause = { kind: 'tap', dialAt: 999_000 };
  other.lastReelAt = 8900.4;
  createResultMissing(other, function () {}).mark(9002, 'test');
  assert.equal(other.lastResultMissing.dialCause, null);
  assert.equal(other.lastResultMissing.sinceReelMs, 102);
});

/* The call site itself. `inPlaceUnlock` lives in autofish.js, so it is compiled out of the core
 * with every collaborator passed in: a fake game, a clock the test moves by hand and the real
 * pure functions. This is the only place the fallback path (a failed verification) is executed. */

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const RECOVER = (game) => { game.set.clear(); game.prompt = true; };
const UNLOCK_ONLY = (game) => { game.set.clear(); };

/** Compile the core's `inPlaceUnlock` with its collaborators as parameters. */
function compileInPlaceUnlock(env) {
  const at = CORE.indexOf('function inPlaceUnlock(t) {');
  assert.ok(at >= 0, 'inPlaceUnlock is in the core');
  const end = CORE.indexOf('\n  }', at);
  const names = ['F', 'now', 'L', 'stuckManager', 'gameResultLock', 'inPlaceUnlockVerified',
    'castPromptBubble', 'setTimeout', 'clearTimeout', 'IN_PLACE_UNLOCK_VERIFY_MS', 'IN_PLACE_UNLOCK_POLL_MS'];
  return new Function(...names, CORE.slice(at, end + 4) + '\nreturn inPlaceUnlock;')(
    env.F, () => env.clock, env.log, () => env.game.fm, gameResultLock, inPlaceUnlockVerified,
    () => (env.game.prompt ? { cx: 810, cy: 358 } : null),
    (fn, ms) => { env.timers.push({ at: env.clock + ms, fn }); return env.timers.length; },
    (id) => { if (env.timers[id - 1]) env.timers[id - 1].fn = null; },
    2000, 250,
  );
}

/** The core at the moment the loop decided: catch 72 latched, 8 s after its dial closed. */
function callSite(behaviour) {
  const env = { clock: 17000, timers: [], logs: [], game: null };
  env.log = (msg, extra) => env.logs.push({ msg, extra });
  const set = new Set([REASON]);
  env.game = {
    set, prompt: false, calls: [],
    fm: {
      input: { disableInputEvents: set },
      onFishingResult(arg) { env.game.calls.push(arg); behaviour(env.game); },
    },
  };
  env.F = {
    inPlaceUnlockAttempt: { n: 72, at: 17000, reasons: [REASON] },
    pendingWin: { verdict: 'hit', closedAt: 9000 },
    resultMissing: true,
    stats: {},
    lastResultMissing: { n: 72, parseWhy: 'empty' },
  };
  env.unlock = compileInPlaceUnlock(env);
  env.run = () => {
    env.unlock(17000);
    // Move the clock through every verification poll the call site asked for.
    for (let guard = 0; env.timers.length && guard < 40; guard++) poll(env);
  };
  return env;
}

function poll(env) {
  const next = env.timers.shift();
  env.clock = next.at;
  if (next.fn) next.fn();
}

test('the call site recovers the game when the lock lifts and the prompt returns at once', () => {
  const env = callSite(RECOVER);
  env.run();
  assert.deepEqual(env.game.calls, [null], 'the handler is called once, with the no-result argument');
  assert.deepEqual(env.F.lastInPlaceUnlock, { n: 72, at: 17000, heldMs: 8000, verifyMs: 0, ok: true, why: null });
  assert.deepEqual(env.F.stats, { inPlaceUnlocks: 1 });
  assert.deepEqual([env.F.lastResultMissing.recovered, env.F.lastResultMissing.recoverMs, env.F.lastResultMissing.recoverWhy],
    ['in-place', 0, null], 'the outcome rides on the latch evidence for the hold line and the receipt');
  assert.deepEqual(env.logs.map((l) => l.msg), ['in-place unlock call', 'in-place unlock']);
  assert.equal(env.F.inPlaceUnlockBusy, false, 'the call site is free for the next catch');
  assert.ok(!env.F.inPlaceWatch, 'and left no watch behind');
  assert.equal(env.timers.length, 0, 'nothing is pending');
});

test('the call site keeps watching for a prompt that comes a moment later', () => {
  const env = callSite(UNLOCK_ONLY);
  env.unlock(17000);
  assert.equal(env.F.lastInPlaceUnlock, undefined, 'no verdict yet');
  assert.equal(env.timers.length, 1, 'one verification poll is pending');
  poll(env);
  assert.equal(env.timers.length, 1, 'and another, because the prompt is still missing');
  env.game.prompt = true;
  poll(env);
  assert.equal(env.F.lastInPlaceUnlock.ok, true);
  assert.equal(env.F.lastInPlaceUnlock.verifyMs, 500);
  assert.equal(env.timers.length, 0);
});

test('a game that stays locked is a logged failure that leaves everything else alone', () => {
  const env = callSite(() => {});
  env.run();
  assert.deepEqual(env.game.calls, [null], 'the one call was made');
  assert.equal(env.F.lastInPlaceUnlock.ok, false);
  assert.equal(env.F.lastInPlaceUnlock.why, 'lock-held');
  assert.equal(env.F.lastInPlaceUnlock.verifyMs, 2000, 'the watch gives up at its bound');
  assert.deepEqual(env.F.stats, { inPlaceUnlockFails: 1 });
  assert.deepEqual([env.F.lastResultMissing.recovered, env.F.lastResultMissing.recoverMs, env.F.lastResultMissing.recoverWhy],
    [null, 2000, 'lock-held'], 'the failure is on the evidence too, with its reason');
  assert.deepEqual(env.logs.map((l) => l.msg), ['in-place unlock call', 'in-place unlock failed']);
  assert.equal(env.F.resultMissing, true, 'the latch is not this function\'s to clear');
  assert.equal(env.F.inPlaceUnlockAttempt.n, 72, 'and the catch stays marked as tried');
  assert.equal(env.timers.length, 0);
});

test('a lock that lifts without a prompt is a failure too', () => {
  const env = callSite(UNLOCK_ONLY);
  env.run();
  assert.equal(env.F.lastInPlaceUnlock.ok, false);
  assert.equal(env.F.lastInPlaceUnlock.why, 'no-prompt');
  assert.deepEqual(env.F.stats, { inPlaceUnlockFails: 1 });
});

test('a game that moved on, or a handler that throws, is never forced', () => {
  const moved = callSite(RECOVER);
  moved.game.set.clear();                       // the lock lifted before the call site ran
  moved.F.lastResultMissing = { n: 71, parseWhy: 'empty' };   // and the kept evidence is another catch's
  moved.run();
  assert.deepEqual(moved.game.calls, [], 'no call');
  assert.equal(moved.F.lastInPlaceUnlock.why, 'changed-before-call');
  assert.deepEqual(moved.logs.map((l) => l.msg), ['in-place unlock failed']);
  assert.deepEqual(moved.F.lastResultMissing, { n: 71, parseWhy: 'empty' }, 'evidence of another catch is not touched');

  const threw = callSite(() => { throw new Error('boom'); });
  threw.run();
  assert.deepEqual(threw.game.calls, [null]);
  assert.equal(threw.F.lastInPlaceUnlock.why, 'threw: boom');
  assert.equal(threw.F.lastInPlaceUnlock.ok, false);
  assert.deepEqual(threw.F.stats, { inPlaceUnlockFails: 1 });
  assert.equal(threw.F.inPlaceUnlockBusy, false);
});

test('the call site will not run twice at once', () => {
  const env = callSite(RECOVER);
  env.F.inPlaceUnlockBusy = true;
  env.run();
  assert.deepEqual(env.game.calls, [], 'a busy call site does nothing');
  assert.deepEqual(env.logs, []);
});

test('a catch that got the in-place call is never latched again', () => {
  // Live 2026-12-20: after a verified call the cast prompt cleared the latch, and the same win
  // raised it again on the next tick without a prompt. The run stayed held until the next bite.
  const { resultMissingDue } = require('../src/diagnostics.js');
  const due = (over) => resultMissingDue(latched(Object.assign({ resultMissing: false }, over || {})), T);
  assert.equal(due(), true, 'eight seconds after the dial closed, with no card, the latch is due');
  assert.equal(due({ inPlaceUnlockAttempt: { n: 72, at: 9_000, reasons: [REASON] } }), false,
    'not for the catch that was offered the call');
  assert.equal(due({ inPlaceUnlockAttempt: { n: 71, at: 9_000, reasons: [REASON] } }), true,
    'an earlier catch\'s call does not cover this one');
  assert.equal(due({ inPlaceUnlockAttempt: { n: 72, at: 9_000, reasons: [REASON] }, attempt: { n: 73, presses: 5, dials: 1, dialHits: 1 } }), true,
    'the next catch latches as before');
});

test('a fresh core start clears the previous in-place watch and unlock result', () => {
  const start = CORE.slice(CORE.indexOf('F.start = function'), CORE.indexOf('F.stop = function'));
  assert.match(start, /if \(F\.inPlaceWatch\) \{ clearTimeout\(F\.inPlaceWatch\.timer\); F\.inPlaceWatch = null; \}/,
    'a pending verification watch from the old run is cancelled');
  assert.match(start, /F\.lastInPlaceUnlock = null;/, 'the previous run unlock verdict does not describe the new run');
  assert.match(start, /F\.inPlaceUnlockBusy = false;/, 'the call site is free');
});

test('the loop skips step 3c after the same catch already unlocked, without a spurious refusal log', () => {
  const logs = [];
  let calls = 0;
  const F = {
    running: true, paused: false, hidden: false,
    opts: { maxMinutes: 0, inPlaceRecover: true, resultMissingMs: 8000 },
    stats: {}, startedAt: 0, lastTickAt: 0, lastPress: 0, lastBubbleAt: 0, lastBubble: null,
    pendingWin: { verdict: 'hit', closedAt: 1000 }, attempt: { n: 72, presses: 5, dials: 1, dialHits: 1 },
    resultMissing: true, resultMissingAttempt: { n: 72 }, resultMissingAt: 9000,
    inPlaceUnlockAttempt: { n: 72, at: 9000, reasons: [REASON] }, gameStuck: null,
    needsSeat: false, giftOpen: false, giftBlocked: false, nextBubbleAt: 0, cardUntil: 0,
  };
  const io = {
    isVisible: () => true, now: () => 10_000,
    findBubble: () => null, findCatch: () => null, tryClearGift: () => false,
    tap: () => true, space: () => true,
    clearResultMissing: () => {}, markResultMissing: () => {},
    resolveAttempt: () => null, startAttempt: () => null, bubbleConfirmed: () => true,
    noteBubbleTap: () => {}, noteRefusedBubble: () => {},
    log: (msg, extra) => logs.push({ msg, extra }),
    inPlaceUnlock: () => { calls++; },
    gameStuckState: () => ({ manager: true, prompt: false, lock: [REASON], held: true, hasHandler: true, isFishing: false, canCatch: false }),
  };
  LOOP.stepFrame(F, 10_000, io);
  assert.equal(calls, 0, 'the same catch is not called twice');
  assert.ok(!logs.some((l) => /in-place unlock/.test(l.msg)), 'no already-tried refusal is logged after success');
});
