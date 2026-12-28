'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/presence.js');

const base = {
  scene: 'winter-cottage',
  sceneLabel: 'Winter Cottage',
  phase: 'running',
  pauseReason: null,
  mode: 'flow',
  fishingMs: 21 * 60000,
  durationMs: 60 * 60000,
  catchCount: 39,
  startedAt: 1798358182435,
  cooldownUntil: null,
  traveling: false,
  travelLabel: null,
  now: 1798359000000
};

test('flow run shows zone, elapsed minutes, catches and a whole-second start timestamp', () => {
  const a = P.activity(base);
  assert.deepEqual(a, { details: 'Fishing · Winter Cottage', state: 'Flow · 21 min · 39 caught', start: 1798358182 });
  assert.ok(Number.isInteger(a.start));
});

test('timed run shows the remaining budget, not elapsed time', () => {
  const a = P.activity(Object.assign({}, base, { mode: 'timed', durationMs: 60 * 60000, fishingMs: 33 * 60000, catchCount: 12 }));
  assert.equal(a.details, 'Fishing · Winter Cottage');
  assert.equal(a.state, 'Timed · 27 min left · 12 caught');
  assert.equal(a.start, 1798358182);
});

test('a fresh run says <1 min instead of 0 min and never negative remaining time', () => {
  assert.equal(P.activity(Object.assign({}, base, { fishingMs: 15000 })).state, 'Flow · <1 min · 39 caught');
  assert.equal(
    P.activity(Object.assign({}, base, { mode: 'timed', fishingMs: 70 * 60000, durationMs: 60 * 60000 })).state,
    'Timed · <1 min left · 39 caught'
  );
});

test('focus session shows the focus copy and no timer', () => {
  const a = P.activity(Object.assign({}, base, { phase: 'paused', pauseReason: 'focus' }));
  assert.deepEqual(a, { details: 'Focus session · Winter Cottage', state: 'Fishing paused until the session ends' });
  assert.equal('start' in a, false);
});

test('each known pause reason has honest plain-language copy and no timer', () => {
  const expected = {
    hidden: 'Tab hidden',
    seat: 'Character standing',
    gift: 'Gift box open',
    'result-missing': 'Waiting for the game result',
    'cast-stall': 'Cast stalled',
    'no-catch': 'No bite for 10 min',
    'player-block': 'Player in the way',
    'profile-open': 'Player profile open',
    'game-inventory': 'Town Almanac open',
    user: 'Paused by you'
  };
  for (const [reason, label] of Object.entries(expected)) {
    const a = P.activity(Object.assign({}, base, { phase: 'paused', pauseReason: reason }));
    assert.equal(a.details, 'Paused · Winter Cottage', reason);
    assert.equal(a.state, label, reason);
    assert.equal('start' in a, false, reason + ' has no timer');
  }
});

test('unknown and missing pause reasons are humanized rather than dropped', () => {
  assert.equal(P.activity(Object.assign({}, base, { phase: 'paused', pauseReason: 'new-reducer_reason' })).state, 'New reducer reason');
  assert.equal(P.activity(Object.assign({}, base, { phase: 'paused', pauseReason: null })).state, 'Paused by you');
  assert.equal(P.pauseLabel(''), 'Paused');
});

test('travel uses the route label and never shows a timer', () => {
  const a = P.activity(Object.assign({}, base, { traveling: true, travelLabel: 'last seat in Winter Cottage', phase: 'paused', pauseReason: 'user' }));
  assert.deepEqual(a, { details: 'Walking to last seat in Winter Cottage', state: 'AutoFish is on its way' });
  const bare = P.activity(Object.assign({}, base, { traveling: true, travelLabel: null }));
  assert.equal(bare.details, 'Walking to the fishing seat');
});

test('waiting, cooldown and idle states read naturally and carry no start timestamp', () => {
  const waiting = P.activity(Object.assign({}, base, { phase: 'waiting' }));
  assert.deepEqual(waiting, { details: 'Waiting · Winter Cottage', state: 'Waiting for the next time window' });
  const cooling = P.activity(Object.assign({}, base, { phase: 'cooldown', cooldownUntil: base.now + 12.2 * 60000 }));
  assert.deepEqual(cooling, { details: 'Cooling down · Winter Cottage', state: 'Next run in 13 min' });
  const coolZero = P.activity(Object.assign({}, base, { phase: 'cooldown', cooldownUntil: base.now - 5 }));
  assert.equal(coolZero.state, 'AutoFish is cooling down');
  const idle = P.activity(Object.assign({}, base, { phase: 'idle', catchCount: 0 }));
  assert.deepEqual(idle, { details: 'At Winter Cottage', state: 'AutoFish idle' });
});

test('zone falls back to the raw scene id, then to lofi.town', () => {
  assert.equal(P.activity(Object.assign({}, base, { sceneLabel: '', scene: 'some-place' })).details, 'Fishing · some-place');
  assert.equal(P.activity(Object.assign({}, base, { sceneLabel: null, scene: null, phase: 'idle' })).details, 'At lofi.town');
});

test('details and state are clipped to Discord\'s 128-character limit', () => {
  const longZone = 'Z'.repeat(300);
  const a = P.activity(Object.assign({}, base, { sceneLabel: longZone }));
  assert.equal(a.details.length, 128);
  assert.ok(a.details.endsWith('…'));
  const longState = P.clip('  a\n\n  b  ' + 'x'.repeat(200));
  assert.equal(longState.length, 128);
});

test('activity output never carries profile, character, coordinates or species fields', () => {
  const snap = Object.assign({}, base, {
    profile: 'nepchur', character: 'Nep', x: 374.33, y: 605.83, species: 'Marlin', token: 'secret'
  });
  const a = P.activity(snap);
  assert.deepEqual(Object.keys(a).sort(), ['details', 'start', 'state']);
  const text = JSON.stringify(a).toLowerCase();
  for (const leak of ['nepchur', 'marlin', 'secret', '374', '605']) assert.equal(text.includes(leak), false, 'no ' + leak);
});

test('null input returns null and signature is stable across equal text', () => {
  assert.equal(P.activity(null), null);
  assert.equal(P.activity(undefined), null);
  const a = P.activity(base);
  const b = P.activity(Object.assign({}, base, { now: base.now + 5000 }));
  assert.equal(P.signature(a), P.signature(b));
  assert.notEqual(P.signature(a), P.signature(Object.assign({}, a, { catchCount: 39, state: 'Flow · 22 min · 39 caught' })));
  assert.equal(P.signature(null), '');
  for (const value of [a.details, a.state]) assert.ok(value.length >= 2 && value.length <= P.LIMIT);
});
