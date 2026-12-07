/*
 * face-seat.test.js — the re-seat decision, driven for real.
 *
 * tests/watchdog.test.js pins the same four rules as behaviour; this file runs the function itself
 * in a VM against a stubbed seat. What it must never do again: stand up a character that already has
 * water or a prompt under it, walk a dry seat twice in the same direction, or take a direction (or a
 * seat label) from a route that has finished (live 2026-12-07: the blind ArrowUp walked the character
 * up the map and re-seated it dry, three times).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { seatSandbox, SPOT } = require('./face-seat-harness');

test('a seat already on water is never stood up', () => {
  const s = seatSandbox({ water: true, facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), false, 'water true means the animation read is not evidence');
  assert.equal(s.holds.length, 0, 'no hold is dispatched');
  assert.equal(s.timers.length, 0, 'no re-sit is scheduled');
  assert.equal(s.F.faceTries, 0, 'nothing is consumed');
});

test('a cast prompt already on screen means the seat is fine', () => {
  const s = seatSandbox({ water: false, prompt: true, facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), false, 'the prompt is the seat working, not the animation');
  assert.equal(s.holds.length, 0);
  assert.equal(s.timers.length, 0);
  assert.equal(s.F.faceTries, 0);
});

test('a dry wrong-facing seat gets one 600 ms step toward the water, a re-sit and a read-back', () => {
  const s = seatSandbox({ water: [false, true], facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), true, 'a dry wrong-facing seat is the one case this may touch');
  assert.deepEqual(s.holds, [{ key: 'ArrowUp', ms: 600 }], 'the ladder starts at the calibrated shoreline');
  assert.equal(s.F.faceTries, 1, 'the attempt is recorded');
  assert.deepEqual(s.F.faceTried, ['ArrowUp'], 'the direction is recorded, so it cannot repeat');
  assert.equal(s.F.faceHoldUntil, 12200, 'blind casts are skipped until the seat is read back');
  assert.equal(s.timers.length, 2, 'one re-sit and one read-back are scheduled');
  assert.equal(s.timers[0].at, 800, 'the click comes after the character stands');
  assert.equal(s.timers[1].at, 1700, 'the read-back comes after the click');
  s.advance(800);
  assert.equal(s.clicks.length, 1, 'the seat is clicked exactly once');
  assert.equal(s.clicks[0].label, 'Sit in a portable seat', 'the portable seat is the target');
  s.advance(900);
  assert.ok(s.logs.some((l) => l.msg === 'face shore ok'), 'water after the re-sit closes the episode');
  assert.equal(s.F.faceTries, 0, 'a recovered seat hands the attempt budget back');
  assert.equal(s.F.faceTried.length, 0, 'and forgets which directions it tried');
});

test('a seat that stays dry is tried once more in a different direction, never the same key', () => {
  const s = seatSandbox({ water: [false, false, false, false], facing: 'sit_right' });
  assert.equal(s.faceSeat(10000), true);
  s.advance(800);
  s.advance(900);
  assert.ok(s.logs.some((l) => l.msg === 'face shore dry' && l.extra.dir === 'ArrowUp'));
  assert.equal(s.F.needsSeat, false, 'one dry answer is not the end of the episode');
  assert.equal(s.faceSeat(12000), false, 'the 5 s cooldown still holds');
  assert.equal(s.faceSeat(20000), true, 'a second, different direction is allowed');
  assert.deepEqual(s.holds[1], { key: 'ArrowLeft', ms: 600 }, 'the next untried direction, not ArrowUp again');
  assert.ok(!s.holds.some((h) => h.key === 'ArrowUp' && h !== s.holds[0]), 'ArrowUp is never dispatched twice');
});

test('a seat dry after both directions ends in the named seat pause, not another walk', () => {
  const s = seatSandbox({ water: [false, false, false, false], facing: 'sit_right' });
  s.faceSeat(10000);
  s.advance(800); s.advance(900);
  s.faceSeat(20000);
  s.advance(800); s.advance(900);
  assert.equal(s.F.needsSeat, true, 'the chair goes to the seat pause');
  const pause = s.logs.find((l) => l.msg === 'needs a seat');
  assert.ok(pause, 'the pause is logged by name');
  assert.equal(pause.extra.why, 're-seat exhausted');
  assert.equal(s.faceSeat(60000), false, 'no third attempt, however late the tick');
  assert.equal(s.faceSeat(600000), false);
  assert.equal(s.holds.length, 2, 'two holds for the whole episode');
});

test('a live route may supply its own face key', () => {
  const s = seatSandbox({
    water: false, facing: 'sit_right',
    travel: { spot: SPOT.id, state: { step: 'walkUp' } },
    spotOf: () => Object.assign({}, SPOT, { faceKey: 'ArrowRight' }),
  });
  assert.equal(s.faceDirection(), 'ArrowRight', 'the route that walked here knows its shoreline');
});

test('a finished route supplies no face key and no seat label', () => {
  for (const step of ['done', 'failed']) {
    const s = seatSandbox({
      water: false, facing: 'sit_right',
      travel: { spot: SPOT.id, state: { step: step } },
      spotOf: () => Object.assign({}, SPOT, { faceKey: 'ArrowRight', seatLabel: 'Stale seat' }),
    });
    assert.equal(s.faceDirection(), 'ArrowUp', step + ' steers nothing: the ladder decides');
    assert.equal(s.faceSeat(10000), true);
    s.advance(800);
    assert.equal(s.clicks[0].label, 'Sit in a portable seat', step + ' supplies no stale seat label');
    assert.deepEqual(s.holds, [{ key: 'ArrowUp', ms: 600 }]);
  }
});

test('the 5 s gate defers the attempt without spending it', () => {
  const s = seatSandbox({ water: false, facing: 'sit_right', lastFaceAt: 9000 });
  assert.equal(s.faceSeat(10000), false, 'a recent attempt is still in its cooldown');
  assert.equal(s.holds.length, 0);
  assert.equal(s.F.faceTries, 0);
  assert.equal(s.faceSeat(14001), true, 'the gate opens 5 s after the last attempt');
  assert.equal(s.holds.length, 1);
});

test('an armed route owns the seat while it runs', () => {
  const s = seatSandbox({ water: false, facing: 'sit_right', travel: { spot: SPOT.id, state: { step: 'walkUp' } } });
  assert.equal(s.faceSeat(10000), false, 'the route is already seating the character');
  assert.equal(s.holds.length, 0);
  assert.equal(s.timers.length, 0);
});

test('an unreadable facing or an unseated character is left alone', () => {
  const blind = seatSandbox({ water: false, facing: null, tries: 1 });
  assert.equal(blind.faceSeat(10000), false, 'no facing read is not evidence of a wrong seat');
  assert.equal(blind.F.faceTries, 0, 'and the next seat gets its attempt back');
  const unseated = seatSandbox({ water: false, facing: 'sit_right', seated: false });
  assert.equal(unseated.faceSeat(10000), false, 'the seat watchdog owns an unseated character');
  assert.equal(unseated.holds.length, 0);
});

test('a dry seat that re-sits sit_up still gets its second direction (live 2026-12-07)', () => {
  // The ladder starts at ArrowUp, so the first re-sit always faces up. Treating that animation as
  // "already at the water" discarded the episode: live, the run stopped after `face shore dry` and
  // the loop only retried casts. The water read, not the animation, decides.
  const s = seatSandbox({ water: [false, false, false, false], facing: ['sit_right', 'sit_up'] });
  assert.equal(s.faceSeat(10000), true, 'first attempt: the seat is dry');
  s.advance(800); s.advance(900);
  assert.ok(s.logs.some((l) => l.msg === 'face shore dry' && l.extra.dir === 'ArrowUp'));
  assert.equal(s.F.faceTries, 1);
  assert.equal(s.faceSeat(20000), true, 'sit_up after a dry re-sit is not the end of the episode');
  assert.deepEqual(s.holds[1], { key: 'ArrowLeft', ms: 600 }, 'the second direction is different');
  s.advance(800); s.advance(900);
  assert.equal(s.F.needsSeat, true, 'the named pause closes the episode');
  const pause = s.logs.find((l) => l.msg === 'needs a seat');
  assert.equal(pause.extra.why, 're-seat exhausted');
  assert.equal(s.holds.length, 2, 'never a third walk');
});

test('a stopped or paused core never touches the seat, before or after the re-sit', () => {
  const stopped = seatSandbox({ water: false, facing: 'sit_right', running: false });
  assert.equal(stopped.faceSeat(10000), false);
  const paused = seatSandbox({ water: false, facing: 'sit_right', paused: true });
  assert.equal(paused.faceSeat(10000), false);
  assert.equal(stopped.holds.length + paused.holds.length, 0);

  // A Stop between the hold and the click must not click the seat, and must not claim a seat pause.
  const mid = seatSandbox({ water: [false, false], facing: 'sit_right' });
  assert.equal(mid.faceSeat(10000), true);
  mid.F.running = false;
  mid.advance(800);
  assert.equal(mid.clicks.length, 0, 'a stopped core does not re-sit');
  mid.advance(900);
  assert.equal(mid.F.needsSeat, false, 'a stopped core is not a missing chair');
});
