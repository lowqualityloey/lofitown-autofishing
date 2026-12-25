'use strict';
/**
 * Deterministic multi-frame headless simulator driving src/loop.js (`stepFrame`) across
 * live-regression timelines without a browser, WebGL canvas, or DOM timers.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const { stepFrame } = require('../src/loop.js');
const { createResultMissing } = require('../src/diagnostics.js');
const { seatPromptBox } = require('../src/vision.js');

function createHarness(optsOver) {
  let simNow = 1000;
  let nextTimerId = 1;
  const timers = new Map();
  const logs = [];
  const taps = [];
  const spaces = [];
  let bubblePrev = null;

  const opts = Object.assign({
    press: true,
    pressWith: 'pointer',
    maxMinutes: 60,
    leadMs: 25,
    midDeg: 6,
    marginDeg: 4,
    horizonMs: 40,
    schedHorizonMs: 40,
    replanMs: 8,
    dialCheckMs: 200,
    pressGapMs: 100,
    pressGraceMs: 250,
    rearmAcceptedMs: 600,
    maxPressPerDial: 30,
    maxRejectedPerDial: 5,
    relockGraceMs: 450,
    hitMs: 1500,
    skipMs: 300,
    ghostCooldownMs: 2000,
    bubbleDebounceMs: 600,
    castRungResetMs: 10000,
    castRetryMs: 2000,
    seatHoldRetryMs: 60000,
    seatWatchdogMs: 5000,
    resultMissingMs: 8000,
    lossGraceMs: 2500,
    lossCardHoldMs: 8000,
    attemptIdleMs: 25000,
    fastFirstPress: true,
  }, optsOver || {});

  const F = {
    version: 'sim',
    running: true,
    paused: false,
    hidden: false,
    hiddenPauses: 0,
    startedAt: 1000,
    lastTickAt: 0,
    lastPress: 0,
    lastCard: 0,
    lastBubble: null,
    lastBubbleAt: 0,
    lastCastTry: 0,
    lastDialCheck: 0,
    geo: null,
    geoAt: 0,
    lastGeo: null,
    hint: { x: 840, y: 411 },
    bad: 0,
    armed: false,
    pend: null,
    pressesThisDial: 0,
    pressStamp: null,
    pressWait: null,
    pressProbe: null,
    pressLog: [],
    predProbe: null,
    predLog: [],
    dialBlinks: 0,
    dialRejected: 0,
    dialLastPress: null,
    dialMaxOmega: 0,
    dialTravel: 0,
    dialPrevDelta: null,
    dialAnyFail: 0,
    dialAnyAt: 0,
    dialArm: null,
    armCfg: null,
    outcomes: [],
    attempts: [],
    attempt: null,
    pendingWin: null,
    cardWait: null,
    cardScan: 0,
    cardUntil: 0,
    lastCardRect: null,
    needsSeat: false,
    castHold: false,
    castHoldAt: 0,
    resultMissing: false,
    resultMissingAt: null,
    resultMissingAttempt: null,
    bubblePrev: null,
    bubbleMiss: 0,
    stallRetry: 0,
    lastRung: 0,
    lastBubbleCause: null,
    lastDialCause: null,
    acceptedAt: null,
    txtAt: 0,
    parseWhy: null,
    sweep: {},
    opts,
    stats: {
      frames: 0, dials: 0, dialsClosed: 0, hits: 0, misses: 0, ghosts: 0,
      skipped: 0, stalled: 0, noPress: 0, presses: 0, pressAccepted: 0,
      pressRejected: 0, attempts: 0, caught: 0, lost: 0, wins: 0, losses: 0,
      bubbles: 0, castRetries: 0, cards: 0, shapeHits: 0, cardWaits: 0,
      textGaps: 0, narrowHolds: 0, firstPressHeld: 0, firstPressForced: 0,
      firstPressHeldForced: 0, locksDisarmed: 0, resultMissing: 0, seatVerified: 0, seatProbes: 0,
    },
    stop() { F.running = false; },
  };

  const log = (msg, extra) => logs.push({ t: simNow, msg, extra: extra || {} });
  const rm = createResultMissing(F, log);

  const state = {
    catchResult: null,
    recordVerdict: 'logged',
    bubbleResult: null,
    dialLockResult: null,
    dialSampleFn: null,
  };

  const io = {
    isVisible: () => true,
    now: () => simNow,
    stop: () => { F.running = false; },
    findCatch: () => state.catchResult,
    recordCatch: () => state.recordVerdict,
    findBubble: () => state.bubbleResult,
    lockDial: () => state.dialLockResult,
    dialAnywhere: () => null,
    sample: (geo) => (state.dialSampleFn ? state.dialSampleFn(geo, simNow) : null),
    captureTextCursor: () => { F.txtAt = simNow; },
    tap: (x, y) => { taps.push({ t: simNow, x, y }); return true; },
    space: (target) => { spaces.push({ t: simNow, target }); return true; },
    clearPendingWin: () => { F.pendingWin = null; },
    startAttempt: (t) => {
      F.attempt = {
        n: F.stats.attempts + 1, startedAt: t, touched: t,
        presses: 0, dials: 0, skipped: 0, maxOmega: 0,
        pressAccepted: 0, pressRejected: 0, dialHits: 0, dialMisses: 0,
        widthSum: 0, widthN: 0, maxWidth: 0, minWidth: 0,
      };
      return F.attempt;
    },
    resolveAttempt: (verdict, t, why) => {
      const a = F.attempt;
      if (!a) return null;
      F.attempt = null;
      a.verdict = verdict;
      a.why = why || null;
      a.ms = t - a.startedAt;
      F.stats.attempts++;
      F.stats[verdict === 'caught' ? 'caught' : 'lost']++;
      F.attempts.push(a);
      return a;
    },
    bubbleConfirmed: (b, t) => {
      if (!b || b.via === 'anywhere' || b.glyph === false) return false;
      const same = !!bubblePrev && Math.abs(bubblePrev.x - b.cx) <= 12 &&
        Math.abs(bubblePrev.y - b.cy) <= 12 && (t - bubblePrev.at) <= 2000;
      bubblePrev = { x: b.cx, y: b.cy, at: t, n: same ? bubblePrev.n + 1 : 1 };
      F.bubblePrev = bubblePrev;
      return bubblePrev.n >= 2;
    },
    noteBubbleTap: () => {},
    sameDial: (a, b) => !!(a && b && a.cx === b.cx && a.cy === b.cy && a.R === b.R),
    saveDialMemory: () => true,
    tryEscapeProfile: () => {},
    clearResultMissing: (why) => rm.clear(why),
    markResultMissing: (t, why) => rm.mark(t, why),
    log,
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { at: simNow + ms, fn });
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); },
  };

  function stepAt(t) {
    simNow = t;
    for (const [id, entry] of [...timers.entries()]) {
      if (entry.at <= t) {
        timers.delete(id);
        entry.fn();
      }
    }
    stepFrame(F, t, io);
  }

  return { F, io, state, logs, taps, spaces, stepAt };
}

test('simulator 1: >90 deg spawn jump after doPress stays locked and re-arms before planPress', () => {
  const sim = createHarness();
  sim.state.dialLockResult = { cx: 840, cy: 411, R: 96, width: 90 };

  // Frame 1: lock dial and open gate
  sim.stepAt(1300);
  assert.ok(sim.F.geo, 'dial should lock');
  assert.equal(sim.F.armed, true);

  // Frame 2: first triangle is inside acceptance window -> immediate press 1
  sim.state.dialSampleFn = (geo, t) => {
    if (t === 1450) {
      geo._mid = 4;
      geo._hist = [{ t: 1450, mid: 4 }];
      return { valid: true, ring: 0.95, tracked: true, t: 1450, mid: 4, delta: -4, width: 90, omega: 200 };
    }
    // Frame 3 (150 ms later): predicted delta would be -4 + 200*0.15 = +26 deg.
    // Spawn jumps -120 deg away (delta = -94 deg -> |wrap(-94 - 26)| = 120 deg > 25 deg),
    // wait: land inside window at delta = -10 and mid jumped >90 deg -> check >25 jump + inside win!
    // Wait: width jump (90 -> 75) ALSO proves new spawn, OR jump from delta -4 to delta -30 => |-30 - 26| = 56 > 25 deg,
    // and width = 90 -> win = 41 -> |-30| <= 41!
    return { valid: true, ring: 0.96, tracked: true, t: 1600, mid: 130, delta: -30, width: 90, omega: 200 };
  };

  sim.stepAt(1450);
  assert.equal(sim.F.pressesThisDial, 1, 'press 1 fired');
  assert.equal(sim.F.geo._mid, null, 'doPress cleared _mid to allow >90 deg spawns');
  assert.equal(sim.F.geo._hist.length, 0, 'doPress cleared rotation history');
  assert.equal(sim.F.armed, false, 'gate disarmed until new spawn proven');
  assert.equal(sim.taps.length, 1);

  // Frame 3: >90 deg jump (mid 4 -> 130, delta diff 56 deg > 25) settles press 1 as accepted,
  // re-arms BEFORE planPress, and fires press 2 on the same frame.
  sim.stepAt(1600);
  assert.equal(sim.F.stats.pressAccepted, 1, 'press 1 settled as accepted');
  assert.equal(sim.F.pressesThisDial, 2, 're-armed and pressed again on the same frame');
  assert.equal(sim.taps.length, 2);
});

test('simulator 2: catch card overlapping locked dial holds fire, clears on expiry, and dismisses cleanly', () => {
  const sim = createHarness();
  sim.F.geo = { cx: 840, cy: 411, R: 96, width: 90, _travel: 0 };
  sim.F.geoAt = 1000;
  sim.F.armed = true;
  sim.F.pendingWin = { closedAt: 900, presses: 1, verdict: 'hit' };

  const cardObj = { cx: 800, cy: 500, w: 300, h: 410, via: 'shape', frac: 0.18 };
  sim.state.catchResult = cardObj;
  sim.state.dialSampleFn = () => ({
    valid: true, ring: 0.95, tracked: true, t: 1200, mid: 0, delta: 0, width: 90, omega: 0,
  });

  // Frame 1: branch 0b detects card over locked dial, sets cardUntil and holds fire
  sim.stepAt(1200);
  assert.equal(sim.F.cardUntil, 3400, 'cardUntil set to t + 2200');
  assert.deepEqual(sim.F.lastCardRect, { x: 650, y: 295, w: 300, h: 410 });
  assert.equal(sim.taps.length, 0, 'must hold fire while catch card covers dial');

  // Frame 2: still under cardUntil hold -> still no press
  sim.stepAt(1500);
  assert.equal(sim.taps.length, 0, 'still holding fire during cardUntil');

  // Dial disappears (4 bad samples close the dial)
  sim.state.dialSampleFn = () => ({ valid: false, ring: 0.1 });
  sim.stepAt(1700);
  sim.stepAt(1720);
  sim.stepAt(1740);
  sim.stepAt(1760);
  assert.equal(sim.F.geo, null, 'dial closed after blink/miss frames');

  // Card dismissal after card throttle window (lastCard = 0, t > 1500)
  sim.stepAt(2800);
  assert.equal(sim.taps.length, 1, 'card tapped once dial cleared');
  assert.deepEqual(sim.taps[0], { t: 2800, x: 800, y: 500 });
  assert.equal(sim.F.cardUntil, 0, 'cardUntil cleared after dismissal');
  assert.equal(sim.F.lastCardRect, null, 'lastCardRect cleared');
  assert.equal(sim.F.stats.cards, 1);
});

test('simulator 3: off-center seat prompt needs two silent windows, respects seatHold, probes once, and recovers', () => {
  const sim = createHarness();
  sim.F.startedAt = 1000;
  sim.io.seatState = () => null;

  // Before seatWatchdogMs (5000ms): still waiting
  sim.stepAt(5000);
  assert.equal(sim.F.needsSeat, false);

  // Past seatWatchdogMs: the first window only probes
  sim.stepAt(6500);
  assert.equal(sim.F.needsSeat, false);
  assert.ok(sim.logs.some((l) => l.msg === 'seat probe'));

  // A second full window without a prompt claims the chair
  sim.stepAt(12000);
  assert.equal(sim.F.needsSeat, true);
  assert.ok(sim.logs.some((l) => l.msg === 'needs a seat'));

  // Session applies seatHold; normal 2000ms retries stay suppressed
  sim.F.castHold = true;
  sim.F.castHoldAt = 12000;
  sim.F.lastCastTry = 12000;
  const spacesBefore = sim.spaces.length;
  sim.stepAt(20000);
  sim.stepAt(30000);
  assert.equal(sim.spaces.length, spacesBefore, 'castRetryMs must not fire while seatHold is active');

  // Past seatHoldRetryMs (60000ms): seatProbe fires once
  sim.stepAt(73000);
  assert.equal(sim.spaces.length, spacesBefore + 1, 'seatProbe fires once after interval');
  assert.equal(sim.logs[sim.logs.length - 1].msg, 'cast retry');
  assert.equal(sim.logs[sim.logs.length - 1].extra.seatHold, true);

  // Prompt returns at off-center pier seat (box verified)
  const seatBox = seatPromptBox({ cx: 610, cy: 633, R: 90 }, 1620, 1031);
  assert.ok(seatBox && seatBox.x <= 610 && seatBox.x + seatBox.w >= 610);
  sim.state.bubbleResult = { cx: 610, cy: 580, n: 60, via: 'box', glyph: true, gdark: 0.002, gsoft: 0.17 };

  sim.stepAt(74000); // sighting 1: not yet confirmed, moves hint
  assert.equal(sim.F.needsSeat, false, 'prompt clears needsSeat');
  assert.deepEqual(sim.F.hint, { x: 610, y: 633 }, 'hint follows off-center prompt');
  assert.equal(sim.taps.length, 0, 'first sighting does not tap yet');

  sim.stepAt(74700); // sighting 2 (> bubbleDebounceMs): confirmed and tapped
  assert.equal(sim.taps.length, 1);
  assert.deepEqual(sim.taps[0], { t: 74700, x: 610, y: 580 });
});

test('simulator 14: a cast-stall hold still sees and takes a late prompt', () => {
  // 3.9.87: the cast-stall pause keeps the core alive with casts held, so the prompt the retry is
  // waiting for can arrive during the 60 s wait. Measured live 2026-12-01 (3.9.85): a REEL! prompt
  // was on screen while the panel said "cast stalled - retrying" over a stopped core.
  const sim = createHarness();
  sim.F.startedAt = 1000;
  sim.F.castHold = true;          // the session's holdCasts(true)
  sim.F.castHoldAt = 1000;
  sim.F.lastCastTry = 1000;
  sim.stepAt(3000);
  sim.stepAt(4000);
  assert.equal(sim.spaces.length, 0, 'the hold keeps the line out of the water');

  sim.state.bubbleResult = { cx: 840, cy: 400, w: 110, h: 50, n: 60, via: 'box', glyph: true, gdark: 0.002, gsoft: 0.17 };
  sim.stepAt(5000);              // sighting 1: confirmed on the next window
  assert.equal(sim.taps.length, 0);
  sim.stepAt(5700);              // sighting 2 (> bubbleDebounceMs): tapped while casts are held
  assert.equal(sim.taps.length, 1, 'the late prompt is taken during the stall hold');
  assert.deepEqual(sim.taps[0], { t: 5700, x: 840, y: 400 });
});

test('simulator 10: the live 30-press-miss silence stays seated when the game verifies the chair', () => {
  const sim = createHarness({ seatWatchdogMs: 5000, castRetryMs: 2000 });
  sim.F.startedAt = 1000;
  sim.F.lastPress = 1000;
  sim.F.pendingWin = { closedAt: 1000, presses: 30, verdict: 'miss' };
  sim.io.seatState = () => true;

  // The game is silent for two minutes after the miss: no prompt, no dial, retries unanswered.
  for (let t = 2000; t <= 122000; t += 1000) sim.stepAt(t);
  assert.equal(sim.F.needsSeat, false, 'a verified seat is never called missing');
  assert.ok(sim.F.stats.seatVerified > 0, 'the game was asked and answered seated');
  assert.ok(sim.spaces.length > 0, 'cast retries kept running instead of a one-minute probe');

  // The game answers again: the prompt is taken without a paused session.
  sim.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
  sim.stepAt(123000);
  sim.stepAt(124000);
  assert.ok(sim.taps.length > 0, 'the prompt starts the next cast');
  assert.equal(sim.F.needsSeat, false);
});

test('simulator 11: an unreadable seat takes two silent probe windows before the hold', () => {
  const sim = createHarness({ seatWatchdogMs: 5000 });
  sim.F.startedAt = 1000;
  sim.io.seatState = () => null;

  sim.stepAt(7000);                     // idle 6000: first window
  assert.equal(sim.F.needsSeat, false, 'the first window only probes');
  assert.ok(sim.F.seatProbeAt);
  assert.ok(sim.F.stats.seatProbes >= 1);
  sim.stepAt(12000);                    // idle 5000 from the probe: not yet
  assert.equal(sim.F.needsSeat, false);
  sim.stepAt(13000);                    // idle 6000: the second window failed
  assert.equal(sim.F.needsSeat, true);
  assert.ok(sim.logs.some((l) => l.msg === 'needs a seat' && /two probe/.test(l.extra.why || '')));
});

test('simulator 12: a game that cannot be read falls back to two windows, not a first-window hold', () => {
  const sim = createHarness({ seatWatchdogMs: 5000 });
  sim.F.startedAt = 1000;
  // no seatState io and no game: the loop must use the two-probe rule, not claim the chair
  sim.stepAt(7000);
  assert.equal(sim.F.needsSeat, false);
  assert.ok(sim.F.seatProbeAt);
  sim.stepAt(13000);
  assert.equal(sim.F.needsSeat, true);
  assert.ok(sim.logs.some((l) => l.msg === 'needs a seat' && /two probe/.test(l.extra.why || '')));
});

test('simulator 4: maxPressPerDial (30), maxRejectedPerDial (5), and resultMissingDue latch', () => {
  // 4a. maxPressPerDial = 30 blocks 31st press even on a proven spawn
  const sim = createHarness();
  sim.F.geo = { cx: 840, cy: 411, R: 96, width: 90, _travel: 0 };
  sim.F.geoAt = 1000;
  sim.F.lastPress = 1000;
  sim.F.pressesThisDial = 30;
  sim.F.armed = false;
  sim.F.pressStamp = { delta: 0, width: 90, t: 1000 };
  sim.state.dialSampleFn = () => ({
    valid: true, ring: 0.95, tracked: true, t: 1500, mid: 120, delta: 0, width: 45, omega: 100,
  });
  sim.stepAt(1500);
  assert.equal(sim.F.armed, false, 'rearmReady blocks press #31 at maxPressPerDial=30');
  assert.equal(sim.taps.length, 0);

  // 4b. maxRejectedPerDial = 5 blocks re-arm even when acceptedAt fallback is recent
  const rejSim = createHarness();
  rejSim.F.geo = { cx: 840, cy: 411, R: 96, width: 90, _travel: 0 };
  rejSim.F.geoAt = 1000;
  rejSim.F.lastPress = 1000;
  rejSim.F.pressesThisDial = 3;
  rejSim.F.dialRejected = 5;
  rejSim.F.acceptedAt = 1400; // within rearmAcceptedMs=600
  rejSim.F.armed = false;
  rejSim.state.dialSampleFn = () => ({
    valid: true, ring: 0.95, tracked: true, t: 1500, mid: 120, delta: 0, width: 45, omega: 100,
  });
  rejSim.stepAt(1500);
  assert.equal(rejSim.F.armed, false, '5 consecutive rejected presses block re-arm');

  // 4c. resultMissingDue latches when pendingWin outlives resultMissingMs (8000ms) without card or prompt
  const latchSim = createHarness();
  latchSim.F.startedAt = 1000;
  latchSim.F.attempt = { n: 1, startedAt: 1000, touched: 1000, presses: 1, dials: 1, dialHits: 1 };
  latchSim.F.pendingWin = { closedAt: 1000, presses: 1, verdict: 'hit' };
  latchSim.stepAt(5000);
  assert.equal(latchSim.F.resultMissing, false, 'not yet past resultMissingMs=8000');
  const spacesBeforeLatch = latchSim.spaces.length;

  latchSim.stepAt(10500);
  latchSim.stepAt(13500);
  assert.equal(latchSim.F.resultMissing, true, 'latches resultMissing after resultMissingMs');
  assert.equal(latchSim.F.resultMissingAttempt.n, 1);
  assert.equal(latchSim.F.needsSeat, false, 'resultMissing suppresses needsSeat');
  assert.equal(latchSim.spaces.length, spacesBeforeLatch, 'resultMissing suppresses cast retries');

  // A late prompt clears the latch
  latchSim.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
  latchSim.stepAt(14500);
  assert.equal(latchSim.F.resultMissing, false, 'late cast prompt clears resultMissing');
});

test('simulator 13: a card that lands 12 s after the dial is dismissed once and the run keeps going', () => {
  const sim = createHarness();
  sim.F.startedAt = 1000;
  sim.F.attempt = { n: 1, startedAt: 1000, touched: 1000, presses: 1, dials: 1, dialHits: 1 };
  sim.F.pendingWin = { closedAt: 1000, presses: 1, verdict: 'hit' };

  sim.stepAt(10500);
  assert.equal(sim.F.resultMissing, true, 'the game did not answer within resultMissingMs');
  assert.equal(sim.F.stats.cards, 0, 'no card yet');

  // The card draws 12 s after the dial closed - 4 s after the latch. A stopped core would miss it;
  // the held-but-watching core reads it, clears the latch and the run continues.
  sim.state.catchResult = { cx: 840, cy: 411, w: 366, h: 406, frac: 0.31, via: 'box' };
  sim.stepAt(13000);
  assert.equal(sim.F.resultMissing, false, 'the late card clears the latch');
  assert.equal(sim.F.stats.cards, 1, 'and is dismissed exactly once');
  assert.ok(sim.logs.some((l) => l.msg === 'result missing cleared' && l.extra.why === 'catch card'));
  assert.equal(sim.F.running, true, 'the run keeps going');
  assert.equal(sim.F.castHold, false, 'with casts free');

  sim.stepAt(13100);
  assert.equal(sim.F.stats.cards, 1, 'the same card is not dismissed twice');
});

test('simulator 5: maxMinutes 0 (Flow mode) runs past 15h without timeout while maxMinutes > 0 stops', () => {
  const flowSim = createHarness({ maxMinutes: 0 });
  flowSim.F.startedAt = 1000;
  flowSim.stepAt(1000 + 15 * 3600_000);
  assert.equal(flowSim.F.running, true, 'maxMinutes: 0 never triggers timeout stop');

  const timedSim = createHarness({ maxMinutes: 1 });
  timedSim.F.startedAt = 1000;
  timedSim.stepAt(1000 + 65_000);
  assert.equal(timedSim.F.running, false, 'maxMinutes > 0 stops once elapsed');
  assert.ok(timedSim.logs.some((l) => l.msg === 'maxMinutes'));
});

test('simulator 6: a prompt while a catch card is pending waits for the card instead of calling lost', () => {
  const sim = createHarness();
  sim.F.startedAt = 1000;
  sim.F.attempt = { n: 1, startedAt: 1000, touched: 1000, presses: 30, dials: 1, dialHits: 1 };
  sim.F.pendingWin = { closedAt: 1000, presses: 30, verdict: 'hit' };

  // First sighting of a prompt on frame t=1800 while awaitingCard is true: confirmed is false
  sim.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
  sim.stepAt(1800);
  assert.equal(sim.F.attempt.pendingLoss, undefined, 'an unconfirmed 1-frame flash does not arm pendingLoss');
  assert.equal(sim.F.stats.lost, 0, 'no false cast-prompt loss counted');

  // Confirmed at 3600 past lossGraceMs: the loss is armed but held while the card is pending
  sim.stepAt(3600);
  assert.equal(sim.F.stats.lost, 0, 'a confirmed prompt alone does not outrank a pending card');
  assert.ok(sim.F.attempt.pendingLoss, 'the loss waits for the card window');

  // The slow card lands: the 30-press dial is a catch, not a miss
  sim.state.bubbleResult = null;
  sim.state.catchResult = { cx: 800, cy: 500, w: 320, h: 400, frac: 0.96, via: 'shape' };
  sim.io.recordCatch = () => { sim.io.resolveAttempt('caught', 4200, null); return 'logged'; };
  sim.stepAt(4200);
  assert.equal(sim.F.stats.caught, 1, 'the slow successful catch counts as caught');
  assert.equal(sim.F.stats.lost, 0, 'and never as a cast-prompt loss');
  assert.equal(sim.F.attempt, null);
  assert.ok(sim.F.stats.cards >= 1, 'the card was dismissed as usual');
});

test('simulator 6b: a prompt with no card still resolves lost once the card window closes', () => {
  const sim = createHarness({ lossCardHoldMs: 3000 });
  sim.F.startedAt = 1000;
  sim.F.attempt = { n: 1, startedAt: 1000, touched: 1000, presses: 4, dials: 1, dialHits: 1 };
  sim.F.pendingWin = { closedAt: 1000, presses: 4, verdict: 'hit' };
  sim.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
  sim.stepAt(1800);
  sim.stepAt(3600);
  assert.ok(sim.F.attempt && sim.F.attempt.pendingLoss, 'loss armed at the confirmed prompt');
  sim.stepAt(6700);
  assert.equal(sim.F.attempt, null, 'a real miss is still resolved after the bounded wait');
  assert.equal(sim.F.stats.lost, 1);
  assert.equal(sim.F.attempts[0].why, 'cast prompt');
});

test('simulator 6c: the recorded 30-press timeline is caught when the card lands 4 s after the prompt', () => {
  const sim = createHarness();
  sim.F.startedAt = 1000;
  sim.F.attempt = { n: 1, startedAt: 1000, touched: 1000, presses: 30, dials: 1, dialHits: 0, dialMisses: 1 };
  sim.F.pendingWin = { closedAt: 1000, presses: 30, verdict: 'miss' };
  sim.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };

  // The prompt returns at 1.5 s and is confirmed at 1.6 s; the loss grace then expires at 4.1 s
  sim.stepAt(1500);
  sim.stepAt(1600);
  assert.ok(sim.F.attempt && sim.F.attempt.pendingLoss, 'loss armed while the card is pending');
  sim.stepAt(4200);
  assert.equal(sim.F.stats.lost, 0, 'the loss window is still holding at 2.6 s');

  // The card only appears at 5.5 s, the same 4 s delay as the recorded live loss
  sim.state.catchResult = { cx: 800, cy: 500, w: 320, h: 400, frac: 0.96, via: 'shape' };
  sim.io.recordCatch = () => { sim.io.resolveAttempt('caught', 5500, null); return 'logged'; };
  sim.stepAt(5500);
  assert.equal(sim.F.stats.caught, 1, 'the slow card is the recorded catch');
  assert.equal(sim.F.stats.lost, 0, 'the 30-press dial is not a miss');
  assert.equal(sim.F.attempt, null);
});

test('simulator 9: a focused text field is typing, not a missing seat', () => {
  const sim = createHarness({ seatWatchdogMs: 1000, castRetryMs: 2000 });
  sim.F.startedAt = 1000;
  let typing = true;
  sim.io.typingFocus = () => typing;

  sim.stepAt(1200);
  assert.equal(sim.F.typing, true, 'the focused field is reported as typing');
  sim.stepAt(12000);
  assert.equal(sim.F.needsSeat, false, 'silence while typing never becomes a seat loss');
  assert.equal(sim.spaces.length, 0, 'no synthetic Space while a field has focus');
  assert.equal(sim.taps.length, 0, 'no taps while a field has focus');

  typing = false;
  sim.stepAt(12100);
  assert.equal(sim.F.typing, false);
  assert.equal(sim.F.needsSeat, false, 'blur does not immediately claim a lost seat');
  assert.equal(sim.spaces.length, 1, 'casting resumes on the first frame after focus leaves');
});

test('simulator 7: trophy-wait holds catch dismissal until settled without incrementing textGaps', () => {
  const sim = createHarness();
  sim.F.startedAt = 1000;
  sim.F.pendingWin = { closedAt: 1000, presses: 1, verdict: 'hit' };
  sim.state.catchResult = { cx: 800, cy: 500, w: 320, h: 400, frac: 0.96, via: 'shape' };
  sim.state.recordVerdict = 'trophy-wait';

  sim.stepAt(1600);
  assert.equal(sim.taps.length, 0, 'does not dismiss white-flash trophy card early');
  assert.equal(sim.F.stats.cards, 0);
  assert.equal(sim.F.stats.textGaps, 0, 'trophy-wait never increments textGaps');
  assert.equal(sim.F.stats.cardWaits, 1);

  sim.state.recordVerdict = 'logged';
  sim.stepAt(1700);
  assert.equal(sim.taps.length, 1, 'dismisses card once settled and logged');
  assert.equal(sim.F.stats.cards, 1);
  assert.equal(sim.F.stats.textGaps, 0);
});

test('simulator 7b: a pending trophy capture retry holds the card and runs in the loop post-render tick', () => {
  const sim = createHarness();
  sim.F.opts.castRetryMs = 1;
  sim.F.startedAt = 1000;
  sim.F.pendingWin = { closedAt: 1000, presses: 1, verdict: 'hit' };
  sim.state.catchResult = { cx: 800, cy: 500, w: 320, h: 400, frac: 0.96, via: 'shape' };
  let retryAt = null;
  let laterCapture = 0;
  sim.io.recordCatch = () => {
    sim.F.trophyRetryPending = true;
    sim.F.trophyRetryAt = 1600 + 180;
    sim.F.trophyRetryDue = () => { retryAt = sim.io.now(); sim.F.trophyRetryPending = false; };
    return 'logged';
  };

  sim.stepAt(1600);
  assert.equal(sim.taps.length, 0, 'the loop does not dismiss the card while the retry is pending');
  assert.equal(sim.spaces.length, 0, 'no cast retry fires while the card is held');
  assert.equal(sim.F.trophyRetryPending, true, 'recordCatch armed the retry hold');
  assert.equal(sim.F.stats.cards, 1, 'the held card is counted once');
  assert.ok(sim.logs.some((l) => l.msg === 'catch card held for trophy retry'), 'the hold is logged');
  assert.equal(retryAt, null, 'the retry does not run on the timeout frame');

  sim.F.pendingWin = null;              // recordCatch cleared the attempt before the retry
  sim.stepAt(1700);
  assert.equal(retryAt, null, 'the retry waits for its 180 ms deadline');
  assert.equal(sim.taps.length, 0, 'later frames stay frozen for the 180 ms retry');
  assert.equal(sim.spaces.length, 0, 'frozen frames never cast over the held card');
  assert.equal(sim.F.stats.cards, 1, 'the card is not logged again');

  sim.stepAt(1780);
  assert.equal(retryAt, 1780, 'the retry runs on the first frame at or after 180 ms, inside stepFrame');
  assert.equal(sim.F.trophyRetryPending, false, 'the retry clears the hold');
  assert.equal(sim.taps.length, 0, 'the loop does not tap; finish owns the dismissal after the retry');
  assert.equal(sim.F.stats.cards, 1);
});

test('simulator 7c: a trophy wait holds all prompt, cast-retry and dial input', () => {
  const sim = createHarness();
  sim.F.opts.castRetryMs = 1;
  sim.F.startedAt = 1000;
  sim.F.lastPress = 1000;
  sim.F.pendingWin = { closedAt: 1000, presses: 1, verdict: 'hit' };
  sim.F.trophyWaitAt = 1100;
  sim.state.bubbleResult = { cx: 840, cy: 411, w: 108, h: 50, via: 'box', glyph: true, n: 1, confirmed: true };
  sim.state.dialLockResult = { cx: 840, cy: 411, R: 96, width: 90 };
  sim.state.dialSampleFn = () => ({ valid: true, ring: 0.95, tracked: true, t: 1450, mid: 4, delta: -4, width: 90, omega: 200 });

  for (let t = 1300; t <= 1900; t += 100) sim.stepAt(t);
  assert.equal(sim.taps.length, 0, 'no bubble tap or dial press while a trophy wait is active');
  assert.equal(sim.spaces.length, 0, 'no cast Space while a trophy wait is active');
  assert.equal(sim.F.geo, null, 'the dial is not locked during the hold');
  assert.equal(sim.F.stats.castRetries, 0, 'no cast retry during the hold');

  // The retry hold freezes the loop the same way: a visible prompt is not tapped.
  sim.F.trophyWaitAt = 0;
  sim.F.trophyRetryPending = true;
  sim.F.trophyRetryAt = 99999;
  sim.stepAt(2000);
  sim.stepAt(2100);
  assert.equal(sim.taps.length, 0, 'a prompt appearing during the retry hold is not tapped');
  assert.equal(sim.spaces.length, 0, 'the retry hold sends no Space');
  sim.F.trophyRetryPending = false;

  // Once the wait ends, the card branch still logs the catch and dismisses the card.
  sim.state.catchResult = { cx: 800, cy: 500, w: 320, h: 400, frac: 0.96, via: 'shape' };
  sim.state.recordVerdict = 'logged';
  sim.stepAt(2200);
  assert.equal(sim.taps.length, 1, 'the card branch still dismisses a logged card');
});

test('simulator 8: text-fallback catch card rescues missed visual cards and blocks castRetry dismissal', () => {
  const sim = createHarness();
  sim.F.opts.castRetryMs = 5000;
  sim.F.startedAt = 1000;
  sim.F.lastPress = 1000;
  sim.F.attempt = { n: 64, startedAt: 1000, touched: 1000, presses: 7, dials: 2, dialHits: 2 };
  sim.F.pendingWin = { closedAt: 1200, presses: 7, verdict: 'hit' };

  // Visual findCatch() returns null (e.g. heavily illustrated Megalodon card), while fallbackCatchCard holds text grace
  sim.state.catchResult = null;
  let fallbackCalls = 0;
  const simIoCard = { cx: 801, cy: 452, w: 390, h: 472, frac: 1, via: 'text' };

  // Inject fallbackCatchCard on a custom step call sequence via stepFrame + F.textCardAt
  const { stepFrame } = require('../src/loop.js');
  const spacesBefore = sim.spaces.length;
  sim.F.textCardAt = 6000;
  sim.stepAt(6100);
  assert.equal(sim.spaces.length, spacesBefore, 'castRetry must not fire Space while textCardAt holds an unlogged card');

  // Once fallbackCatchCard supplies the centered card after grace, stepFrame logs and dismisses it cleanly
  stepFrame(sim.F, 6300, {
    isVisible: () => true,
    now: () => 6300,
    findCatch: () => null,
    fallbackCatchCard: () => { fallbackCalls++; return simIoCard; },
    findBubble: () => null,
    recordCatch: () => 'logged',
    tap: (x, y) => { sim.taps.push({ t: 6300, x, y }); return true; },
    space: (t) => { sim.spaces.push({ t: 6300, target: t }); return true; },
    log: (msg, extra) => sim.logs.push({ t: 6300, msg, extra }),
    clearPendingWin: () => { sim.F.pendingWin = null; },
    startAttempt: () => {},
    resolveAttempt: () => {},
    sameDial: () => false,
    saveDialMemory: () => true,
    tryEscapeProfile: () => {},
  });
  assert.equal(fallbackCalls, 1);
  assert.equal(sim.taps.length, 1);
  assert.deepEqual(sim.taps[0], { t: 6300, x: 801, y: 452 });
  assert.equal(sim.F.textCardAt, 0, 'clears textCardAt after fallback card dismissal');
});

test('simulator 11: a travelling run takes no casts and never claims a missing seat', () => {
  const sim = createHarness({ castRetryMs: 1000, seatWatchdogMs: 2000, seatHoldRetryMs: 3000 });
  sim.io.traveling = () => true;
  sim.state.bubbleResult = { cx: 840, cy: 411, w: 108, h: 50, via: 'box', glyph: true, n: 1, confirmed: true };
  sim.state.dialLockResult = { cx: 840, cy: 411, R: 96, width: 90 };

  for (let t = 1300; t <= 50000; t += 500) sim.stepAt(t);

  assert.equal(sim.taps.length, 0, 'no prompt taps while travelling');
  assert.equal(sim.spaces.length, 0, 'no cast retries while travelling');
  assert.equal(sim.F.geo, null, 'no dial is locked while travelling');
  assert.equal(sim.F.needsSeat, false, 'the seat watchdog cannot claim a chair mid-walk');
  assert.ok(sim.F.stats.travelFrames > 10, 'frames are still counted, so the loop watchdog stays quiet');
});

test('idle prompt scans back off to 20 Hz then 5 Hz, and a visible prompt is read every frame', () => {
  const sim = createHarness();
  const times = [];
  sim.io.findBubble = () => { times.push(sim.io.now()); return sim.state.bubbleResult; };
  [1000, 1025, 1049, 1050, 1075, 1100].forEach((t) => sim.stepAt(t));
  assert.deepEqual(times, [1000, 1050, 1100], 'an empty scene is scanned at most every 50 ms');

  times.length = 0;
  [20000, 20100, 20199].forEach((t) => sim.stepAt(t));
  assert.deepEqual(times, [20000], 'after five quiet seconds the scan waits 200 ms');

  sim.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
  [20200, 20210, 20220].forEach((t) => sim.stepAt(t));
  assert.deepEqual(times, [20000, 20200, 20210, 20220], 'the prompt is read again on the very next frame');
});

test('simulator: a latched catch gets the in-place call once, and only with the switch on', () => {
  const { gameStuckState } = require('../src/diagnostics.js');
  const manager = (over) => Object.assign({
    input: { disableInputEvents: new Set(['waiting-for-result']) },
    onFishingResult() {}, isFishing: false, canCatchFish: false,
    currentFish: { name: 'Walleye', rarityTier: 'Uncommon' }, currentChallenge: 'a7d14e462c058f94',
  }, over || {});
  const stuck = gameStuckState(manager());
  const said = (sim, msg) => sim.logs.filter((l) => l.msg === msg);

  /** A core whose first catch was won 1 s in and has produced no card and no prompt since. */
  function latched(optsOver) {
    const sim = createHarness(optsOver);
    sim.F.startedAt = 1000;
    sim.F.attempt = { n: 1, startedAt: 1000, touched: 1000, presses: 1, dials: 1, dialHits: 1 };
    sim.F.pendingWin = { closedAt: 1000, presses: 1, verdict: 'hit' };
    sim.calls = [];
    sim.reads = 0;
    sim.io.gameStuckState = () => { sim.reads++; return stuck; };
    sim.io.inPlaceUnlock = (t) => { sim.calls.push(t); };
    return sim;
  }

  // Off: the game is read once for the latch evidence, and never called.
  const off = latched();
  off.stepAt(8500);
  assert.equal(off.F.resultMissing, false, 'not latched yet');
  assert.equal(off.reads, 0, 'the game is not read before the latch');
  assert.equal(off.calls.length, 0);
  off.stepAt(10500);
  assert.equal(off.F.resultMissing, true);
  assert.deepEqual(off.F.resultMissingAttempt.lock, ['waiting-for-result'], 'the evidence records the measured lock');
  assert.equal(off.F.resultMissingAttempt.fish, 'Walleye');
  assert.equal(off.calls.length, 0, 'the switch is off');
  assert.equal(said(off, 'in-place unlock refused').length, 0, 'and nothing about a call is logged');
  off.stepAt(11500);
  assert.equal(off.reads, 1, 'off means exactly the one read that feeds the evidence');

  // On: the call happens in the tick the latch fires, once, and is booked into the cap.
  const on = latched({ inPlaceRecover: true });
  on.stepAt(8500);
  assert.equal(on.calls.length, 0);
  assert.equal(on.reads, 0);
  on.stepAt(10500);
  assert.deepEqual(on.calls, [10500], 'the same tick as the latch');
  assert.deepEqual(on.F.inPlaceUnlockAttempt, { n: 1, at: 10500, reasons: ['waiting-for-result'] });
  assert.deepEqual(on.F.inPlaceUnlockTimes, [10500]);
  assert.deepEqual(on.F.resultMissingAttempt.lock, ['waiting-for-result'], 'the evidence is read with the switch on too');
  on.stepAt(11500);
  on.stepAt(12500);
  assert.equal(on.calls.length, 1, 'never a second call for the same catch');
  assert.deepEqual(on.F.inPlaceUnlockTimes, [10500], 'and the cap is not charged again');
  assert.deepEqual(said(on, 'in-place unlock refused').map((l) => [l.extra.attempt, l.extra.why]), [[1, 'already-tried']],
    'the refused second call is logged once, with its reason (spec AC-02)');

  // The cast prompt the game shows afterwards clears the latch through the existing path.
  on.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
  on.stepAt(13500);
  assert.equal(on.F.resultMissing, false, 'a prompt clears resultMissing as it always did');
  on.stepAt(14200);   // prompt taps are debounced (600 ms here) and need a second confirmed sighting
  assert.equal(on.taps.length, 1, 'and the prompt is tapped');
  assert.equal(on.calls.length, 1);

  // A guard that fails leaves the latch alone and says why, once per catch and reason.
  const free = latched({ inPlaceRecover: true });
  free.io.gameStuckState = () => gameStuckState(manager({ input: { disableInputEvents: new Set() } }));
  [10500, 11500, 12500].forEach((t) => free.stepAt(t));
  assert.equal(free.calls.length, 0, 'no lock, no call');
  assert.equal(free.F.resultMissing, true, 'the latch stays');
  assert.deepEqual(said(free, 'in-place unlock refused').map((l) => [l.extra.attempt, l.extra.why]), [[1, 'lock-absent']]);

  // The cap is a guard like any other.
  const capped = latched({ inPlaceRecover: true });
  capped.F.inPlaceUnlockTimes = [10499, 10498, 10497];
  capped.stepAt(10500);
  assert.equal(capped.calls.length, 0);
  assert.deepEqual(said(capped, 'in-place unlock cap').map((l) => [l.extra.attempt, l.extra.why]), [[1, 'cap']],
    'the cap is logged on its own line (spec AC-05)');
  assert.equal(said(capped, 'in-place unlock refused').length, 0);
});

test('simulator: after the in-place call the hold does not come back while the line waits for a bite', () => {
  // Live 2026-12-20: the cast prompt cleared the latch and the same win raised it again, so the run
  // stayed held until the next bite.
  const { gameStuckState } = require('../src/diagnostics.js');
  const stuck = gameStuckState({
    destroyed: false, input: { disableInputEvents: new Set(['waiting-for-result']) }, onFishingResult() {},
    isFishing: false, canCatchFish: false, currentFish: { name: 'Walleye', rarityTier: 'Uncommon' }, currentChallenge: 'a7d14e462c058f94',
  });
  const sim = createHarness({ inPlaceRecover: true });
  sim.F.startedAt = 1000;
  sim.F.attempt = { n: 1, startedAt: 1000, touched: 1000, presses: 1, dials: 1, dialHits: 1 };
  sim.F.pendingWin = { closedAt: 1000, presses: 1, verdict: 'hit' };
  const calls = [];
  sim.io.gameStuckState = () => stuck;
  sim.io.inPlaceUnlock = (t) => { calls.push(t); };
  const said = (msg) => sim.logs.filter((l) => l.msg === msg);

  sim.stepAt(10500);   // the latch, and the call in the same tick
  assert.equal(sim.F.resultMissing, true);
  assert.deepEqual(calls, [10500]);
  assert.equal(said('result missing').length, 1);

  sim.state.bubbleResult = { cx: 810, cy: 358, n: 60, via: 'box', glyph: true };
  sim.stepAt(13500);   // the cast prompt the game shows after the call
  assert.equal(sim.F.resultMissing, false, 'a prompt clears the latch');
  sim.stepAt(14200);   // the tap (prompt taps are debounced)
  assert.equal(sim.taps.length, 1);
  assert.equal(said('result missing').length, 1, 'clearing it did not mark it again');

  sim.state.bubbleResult = null;   // the prompt is gone: the line is out and the game is quiet
  [16000, 20000, 26000, 40000, 71000].forEach((t) => sim.stepAt(t));
  assert.equal(sim.F.resultMissing, false, 'the hold does not come back while the line waits for a bite');
  assert.equal(said('result missing').length, 1, 'one mark for the whole catch');
  assert.equal(calls.length, 1, 'and still one call');
});
