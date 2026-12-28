'use strict';
/**
 * The return-walk adapter reports whether the page can act so the planner waits for the tab
 * instead of clicking Play while hidden (the core's click guard would refuse the click anyway).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'autofish.js'), 'utf8');
const START = CORE.indexOf('  /** Fresh observations for the planner.');
const END = CORE.indexOf('  /** The armed spot, or null');
assert.ok(START > 0 && END > START, 'travelObserve source boundaries are stable');
const SLICE = CORE.slice(START, END);

function observe(visible, travel) {
  const sandbox = {
    Travel: { spotOf: function () { return { zoneLabel: 'Vivid Swamp' }; } },
    F: {
      travel: travel === false ? null : { spot: 'vivid-swamp-marlins-rear' },
      seatState: function () { return true; },
      findBubble: function () { return false; },
      playerPos: function () { return { x: 465, y: 300 }; },
      sceneName: function () { return 'fishing'; },
    },
    travelSpot: function () { return { zoneLabel: 'Vivid Swamp' }; },
    travelLabel: function () { return null; },
    travelButton: function (name) {
      if (name === 'Play') return {};
      if (name === 'World Map') return {};
      return null;
    },
    travelCameraLeft: function () { return 279; },
    travelFps: function () { return 60; },
    fishingVisible: function () { return visible; },
  };
  vm.runInNewContext(SLICE + '\nthis.api = { travelObserve: travelObserve };', sandbox);
  return sandbox.api.travelObserve();
}

test('travelObserve reports visibility so a hidden tab waits before Play', () => {
  const hidden = observe(false);
  assert.equal(hidden.visible, false);
  assert.equal(hidden.playVisible, true, 'the Play button can still be in the DOM while hidden');

  const shown = observe(true);
  assert.equal(shown.visible, true);
  assert.equal(shown.playVisible, true);

  const off = observe(false, false);
  assert.equal(off.visible, false, 'the no-route default also reports the visibility predicate');
});
