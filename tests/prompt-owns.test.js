'use strict';

// A prompt on screen owns the loop. The panel must not end a run on a detector, stall, blind or
// crash stop while the core can see (or just saw) a CAST!/REEL! prompt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');

test('a prompt sighting blocks every detector, stall and threat stop', () => {
  assert.match(SRC, /function promptOnScreen\(status\)/);
  assert.match(SRC, /f\.findBubble\(\)\) return true/);
  assert.match(SRC, /status\.sinceBubbleMs < 60000/);
  assert.match(SRC, /function promptBlocksStop\(reason\)/);
  for (const reason of ['detector', 'cast-stall', 'no-catch', 'core-crash', 'player-block', 'profile-open', 'result-missing']) {
    assert.ok(SRC.includes("reason === '" + reason + "'"), 'promptBlocksStop must cover ' + reason);
  }
  assert.match(SRC, /fact\.type === 'stop' && promptBlocksStop\(fact\.reason\) && promptOnScreen/);
});

test('the prompt guard resumes a paused run instead of stopping', () => {
  const dispatch = SRC.slice(SRC.indexOf('function dispatch(fact)'), SRC.indexOf('/* -------------------------------------------------------- wake lock'));
  assert.match(dispatch, /state\.phase === 'paused'\) dispatch\(\{ type: 'resume'/);
  assert.match(dispatch, /prompt visible — waiting for the dial/);
  const stall = SRC.slice(SRC.indexOf('stallExhausted: function ()'), SRC.indexOf('wakeLock: function ()'));
  assert.match(stall, /promptOnScreen/);
  assert.match(stall, /type: 'resume'/);
  assert.match(stall, /prompt visible — waiting for the dial/);
});

test('the prompt guard blocks blind and panel-error repairs, and recalibration failures', () => {
  const finite = SRC.slice(SRC.indexOf('function maybeRecalibrateDial'), SRC.indexOf('function blindRepairEligible'));
  assert.match(finite, /promptOnScreen\(status\)\) \{ dialRecalFails = 0; return false; \}/);
  const blind = SRC.slice(SRC.indexOf('function blindRepairEligible'), SRC.indexOf('function panelErrorEligible'));
  assert.match(blind, /promptOnScreen\(status\)\) return false/);
  const panelError = SRC.slice(SRC.indexOf('function panelErrorEligible'), SRC.indexOf('function gameReadable'));
  assert.match(panelError, /promptOnScreen/);
});
