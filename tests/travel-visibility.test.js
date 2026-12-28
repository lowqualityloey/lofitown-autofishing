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

function observe(visible, travel, tileOnly) {
  const sandbox = {
    Travel: { spotOf: function () { return { zoneLabel: tileOnly ? 'Fishing Pier' : 'Vivid Swamp', scene: 'fishing' }; } },
    F: {
      travel: travel === false ? null : { spot: 'vivid-swamp-marlins-rear' },
      seatState: function () { return true; },
      findBubble: function () { return false; },
      playerPos: function () { return { x: 465, y: 300 }; },
      sceneName: function () { return 'fishing'; },
    },
    travelSpot: function () { return tileOnly ? { zoneLabel: 'Fishing Pier', scene: 'fishing' } : { zoneLabel: 'Vivid Swamp' }; },
    travelLabel: function () { return null; },
    travelTile: function (sceneId) { return tileOnly && sceneId === 'fishing' ? {} : null; },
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

  const tile = observe(true, true, true);
  assert.equal(tile.mapOpen, true, 'a scene-id tile alone opens the map observation even without its visible label');
});

test('the visibility handler pushes a mid-route planner tick when the tab goes hidden', () => {
  const PANEL = fs.readFileSync(path.join(__dirname, '..', 'panel.js'), 'utf8');
  const vis = PANEL.slice(PANEL.indexOf('function onVisible()'), PANEL.indexOf('function mountAdoption'));
  assert.match(vis, /if \(hiddenAt != null\) \{\s+try \{ var tf = fish\(\); if \(tf && tf\.travelStep\) tf\.travelStep\(\); \} catch \(e\) \{\}\s+\}/,
    'hidden event records route hiddenAt so the return tick shifts the caps');
});
