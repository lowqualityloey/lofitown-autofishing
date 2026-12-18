'use strict';

/**
 * Proves the trophy drawer and catch-log display do not retain removed DOM nodes.
 *
 * The probe runs in a child Node process with `--expose-gc`, because the normal test process has
 * no exposed collector. It holds WeakRefs to every node in each trophy-row subtree removed by
 * close/rebuild and every log text node replaced by a re-render, forces GC, and reports whether
 * they were reclaimed. A control object must be collected first, so a probe that never collected
 * anything cannot pass.
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
const TROPHY_CAP = Number((PANEL.match(/var TROPHY_CAP = (\d+);/) || [])[1]);
assert.ok(Number.isFinite(TROPHY_CAP) && TROPHY_CAP > 0, 'panel.js declares TROPHY_CAP');
const SEEDED = TROPHY_CAP + 20;

test('trophy drawer close/rebuild and log text replacement release every probed removed node to GC', { timeout: 120000 }, () => {
  const probe = path.join(__dirname, 'fixtures', 'trophy-retention-probe.js');
  const run = spawnSync(process.execPath, ['--expose-gc', probe], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
    timeout: 90000,
    env: Object.assign({}, process.env, { NODE_OPTIONS: '' }),
  });

  const output = String(run.stdout || '') + String(run.stderr || '');
  const line = String(run.stdout || '').split(/\r?\n/).find((row) => row.startsWith('PROBE_RESULT '));
  assert.ok(line, 'the probe must print a PROBE_RESULT line; output:\n' + output);
  const result = JSON.parse(line.slice('PROBE_RESULT '.length));

  assert.equal(result.gcExposed, true, 'the child must run with a real exposed GC');
  assert.equal(result.controlCollected, true, 'the forced GC must collect the control object before target nodes are judged');
  assert.equal(result.retainedControlAlive, true, 'a deliberately retained node must survive, proving the probe detects retention');
  assert.match(result.log.summary, /^all 60\b/, 'the log display renders the full 60-catch aggregate while the row list is capped');
  assert.equal(result.trophy.seeded, SEEDED, 'the store held ' + SEEDED + ' cards before the panel pruned it');
  assert.equal(result.trophy.rendered, TROPHY_CAP, SEEDED + ' seeded cards render exactly the ' + TROPHY_CAP + '-row cap');
  assert.equal(result.trophy.seeded - result.trophy.rendered, 20, '20 over-cap cards are truncated before they become rows');
  assert.equal(result.trophy.cycles, 3);
  assert.equal(result.trophy.rowsProbed, result.trophy.cycles * result.trophy.rendered, 'every close/rebuild cycle holds each removed row root');
  assert.ok(result.trophy.descendantsProbed > 0, 'each removed row subtree contributes descendant elements/text nodes');
  assert.equal(result.trophy.probed, result.trophy.rowsProbed + result.trophy.descendantsProbed);
  assert.equal(result.trophy.reclaimed, result.trophy.probed,
    'every removed trophy row root and descendant must be reclaimed; retained nodes are a real leak');
  assert.equal(result.log.cycles, 3);
  assert.equal(result.log.probed, result.log.cycles * 2, 'each log re-render holds the removed total and last-catch text nodes');
  assert.equal(result.log.reclaimed, result.log.probed,
    'every replaced log text node must be reclaimed');
  assert.equal(result.attachedAfterClose, 0, 'the closed drawer keeps no attached row nodes');
  assert.equal(result.ok, true, 'probe failures: ' + JSON.stringify(result.failures || []));
  assert.equal(run.status, 0, 'the child probe exits 0 only when every check passes');
});
