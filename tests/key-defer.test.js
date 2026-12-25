'use strict';
/**
 * The game ignores a synthetic Space while the post-render hook is on the stack. `space()` must
 * dispatch the key pair from a normal task, or a post-catch REEL! prompt stays stuck.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const CORE = readFileSync(join(__dirname, '..', 'autofish.js'), 'utf8');

 test('cast retries use both targets and dial presses use document', () => {
  assert.match(CORE, /spaceTarget: \['window', 'document'\]/);
  assert.match(CORE, /spaceTargetDial: 'document'/);
  const LOOP = readFileSync(join(__dirname, '..', 'src', 'loop.js'), 'utf8');
  assert.match(LOOP, /space\(F\.opts\.spaceTargetDial/);
});
const START = CORE.indexOf('  function space(where) {');
const END = CORE.indexOf('  /**\n   * D2 (TASK-2026-11-28', START);
const SOURCE = CORE.slice(START, END);

function harness() {
  const events = [];
  const timers = [];
  const sandbox = {
    window: {
      __PIXI_DEVTOOLS__: null,
      dispatchEvent(e) { events.push(e); return true; },
    },
    document: { body: null, dispatchEvent(e) { events.push(e); return true; } },
    gameCanvas: { dispatchEvent() { return true; } },
    KeyboardEvent: class KeyboardEvent {
      constructor(type, init) {
        this.type = type;
        this.key = init.key;
        this.code = init.code;
        this.keyCode = init.keyCode;
        this.defaultPrevented = false;
      }
    },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    F: {}, now: () => 1234,
  };
  vm.runInNewContext(SOURCE + '\nthis.space = space;', sandbox);
  return { space: sandbox.space, events, timers };
}

test('space sends the key pair after the current task, not inside the render hook', () => {
  const h = harness();
  assert.equal(h.space(['window', 'document']), true);
  assert.equal(h.events.length, 0, 'nothing is sent synchronously');
  assert.equal(h.timers.length, 1, 'one normal task is queued');
  h.timers[0]();
  assert.deepEqual(h.events.map((e) => e.type), ['keydown', 'keyup', 'keydown', 'keyup']);
  assert.equal(h.events[0].key, ' ');
  assert.equal(h.events[0].code, 'Space');
  assert.equal(h.events[0].keyCode, 32);
  assert.equal(h.events[0].which, 32);
});
