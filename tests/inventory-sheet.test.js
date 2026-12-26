'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const Sheet = require('../src/inventory-sheet.js');
const PANEL = fs.readFileSync(path.join(ROOT, 'panel.js'), 'utf8');

test('the inventory sheet module owns its CSS, paging limits and factory', () => {
  assert.equal(typeof Sheet.create, 'function');
  assert.equal(Sheet.PAGE, 80);
  assert.equal(Sheet.CAP, 500);
  for (const rule of ['.inv-sheet{', '.inv-panel{', '.inv-progress-card{', '.inv-review{', '@media (max-width:620px){.inv-toolbar']) {
    assert.ok(Sheet.CSS.includes(rule), 'module CSS contains ' + rule);
  }
  for (const rule of ['.inv-sheet .hide{display:none}', '.inv-list.inv-grid{', '.inv-view-btn[aria-pressed="true"]{', '.inv-grid .inv-row{']) {
    assert.ok(Sheet.CSS.includes(rule), 'module CSS contains ' + rule);
  }
  assert.ok(!Sheet.CSS.includes('.trophy-lightbox'), 'panel lightbox CSS stays in panel.js');
  assert.ok(!/(^|\n)\s*\.hide\{display:none\}/.test(Sheet.CSS), 'shared hide utility stays in panel.js');
});

test('inventory grid rows size to their content and controls have explicit focus and color-scheme rules', () => {
  const gridRule = Sheet.CSS.split('\n').find((line) => line.includes('.inv-list.inv-grid{')) || '';
  assert.ok(gridRule.includes('grid-auto-rows:max-content'), 'grid auto rows follow the tallest card instead of a fixed row track');
  assert.ok(!/\.inv-list\.inv-grid\{[^}]*grid-auto-rows:\s*(auto|[0-9]+px)/.test(gridRule), 'the grid never pins rows to a fixed pixel track');
  for (const rule of [
    '.inv-sheet{', 'color-scheme:dark',
    '.inv-search-field{position:relative;', '.inv-search-icon{',
    '.inv-grid .inv-badges{', '.inv-grid .inv-meta{display:flex;flex-direction:column;align-items:stretch;gap:2px;',
    '.inv-grid .inv-m-row{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 6px;',
    '.inv-grid .inv-m-quality{flex:0 1 auto;min-width:0;white-space:nowrap}',
    '.inv-grid .inv-m-date{flex:none;margin-left:auto;text-align:right;white-space:nowrap;',
    '.inv-grid .inv-m-weight{flex:none;text-align:left;white-space:nowrap}',
    '.inv-grid .inv-m-coins{flex:none;margin-left:auto;text-align:right;',
    '.inv-m-row{display:contents}', '.inv-meta .inv-m-date{order:5}',
    '.inv-sheet button:focus-visible', '.inv-sheet input[type="checkbox"]{accent-color:#5ad18b',
    '.inv-btn-icon{', '.inv-hint{display:flex;', 'minmax(160px,1fr)',
  ]) {
    assert.ok(Sheet.CSS.includes(rule), 'sheet CSS contains ' + rule);
  }
  assert.ok(Sheet.CSS.includes('.inv-controls-row{display:flex;'), 'selection and view controls share one row');
  assert.ok(!/\.inv-grid \.inv-m-quality\{[^}]*text-overflow:ellipsis/.test(Sheet.CSS), 'grid quality never uses an ellipsis fallback');
  assert.ok(Sheet.CSS.includes('@media (max-width:480px){.inv-grid .inv-row{padding:8px 7px}.inv-grid .inv-m-row{gap:2px 3px}'), 'narrow grid cards tighten padding and row gap instead of dropping quality');
});

test('create returns the sheet API without touching the DOM', () => {
  // create() only wires closures; the panel calls buildRow() and buildSheet() during build().
  let touched = false;
  const api = Sheet.create({
    root: {}, window: {}, document: {},
    el: () => { touched = true; return {}; },
    icon: () => { touched = true; return {}; },
  });
  for (const name of ['buildRow', 'buildSheet', 'open', 'close', 'state', 'onGuard', 'dispose']) {
    assert.equal(typeof api[name], 'function', 'create returns ' + name);
  }
  assert.equal(api.onGuard(true), undefined);
  assert.equal(api.onGuard(false), undefined);
  assert.equal(api.dispose(), undefined);
  assert.equal(touched, false, 'no DOM work happens before buildRow/buildSheet');
});

test('panel.js delegates the inventory sheet, progress card and styles to the module', () => {
  assert.match(PANEL, /window\.AutoFishInventorySheet/);
  assert.match(PANEL, /Sheet\.create\(\{/);
  assert.match(PANEL, /invSheetApi\.buildRow\(\)/);
  assert.match(PANEL, /invSheetApi\.buildSheet\(\)/);
  assert.match(PANEL, /style\.textContent = CSS \+ \(Sheet && Sheet\.CSS \? '\\n' \+ Sheet\.CSS : ''\);/);
  assert.ok(!PANEL.includes('AutoFishInventorySheet is not loaded'), 'a missing module does not throw during build');
  for (const moved of ['function invRefreshData', 'function invOpenSheet', 'function invShowProgress', 'function invHandleKey', "'.inv-sheet{"]) {
    assert.ok(!PANEL.includes(moved), 'panel.js no longer carries ' + moved);
  }
});
