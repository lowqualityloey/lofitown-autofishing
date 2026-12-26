'use strict';

/**
 * Child-process retention probe for the trophy drawer and catch-log display.
 *
 * Run with `node --expose-gc` by tests/trophy-retention.test.js. It mounts the real panel in
 * jsdom, seeds TROPHY_CAP + 20 trophy cards (> TROPHY_CAP), opens/closes/rebuilds the drawer three times, and
 * re-renders the catch log three times while holding WeakRefs to every node in each removed row
 * subtree (row root, elements and text) and every replaced log text node. A control object proves
 * the forced GC actually collects. The result line is JSON.
 *
 * Scope: this probe exercises the real store path, where the trophy store is pruned to TROPHY_CAP
 * before the drawer renders. tests/trophy-render.test.js separately proves the renderer's own
 * `slice(0, TROPHY_CAP)` with TROPHY_CAP + 20 records handed straight to `renderTrophyPop()`.
 */

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const fakeIdb = require('fake-indexeddb');

const ROOT = path.join(__dirname, '..', '..');
const PANEL = fs.readFileSync(path.join(ROOT, 'panel.js'), 'utf8');
const Session = require(path.join(ROOT, 'session.js'));
const Layout = require(path.join(ROOT, 'layout.js'));
const Ledger = require(path.join(ROOT, 'src', 'ledger.js'));
const Missions = require(path.join(ROOT, 'src', 'missions.js'));
const Timing = require(path.join(ROOT, 'src', 'timing.js'));
const Receipt = require(path.join(ROOT, 'src', 'receipt.js'));
const InventorySheet = require(path.join(ROOT, 'src', 'inventory-sheet.js'));

const TROPHY_DB = 'autofish:trophies:v1';
const TROPHY_STORE = 'cards';
const TROPHY_CAP = Number((PANEL.match(/var TROPHY_CAP = (\d+);/) || [])[1]);
const TROPHY_SEEDED = TROPHY_CAP + 20;
const cycles = 3;

const refs = [];
const finalized = new Set();
const registry = new FinalizationRegistry((id) => { finalized.add(id); });
let controlRef = null;
let retainedControl = null;
let retainedRef = null;
let harness = null;
let logBook = null;
let refSeq = 0;

function hold(node, group) {
  const id = group + ':' + (++refSeq);
  refs.push({ id, group, ref: new WeakRef(node) });
  registry.register(node, id);
}

function collectSubtree(node, out) {
  out.push(node);
  for (const child of node.childNodes) collectSubtree(child, out);
}

function holdTrophyItems(list) {
  const items = list.querySelectorAll('.trophy-item');
  let descendants = 0;
  for (let i = 0; i < items.length; i++) {
    const nodes = [];
    collectSubtree(items[i], nodes);
    for (const node of nodes) {
      hold(node, 'trophy');
      if (node !== items[i]) descendants += 1;
    }
  }
  return { rows: items.length, descendants };
}

function holdLogNodes(logBox) {
  const total = logBox.children[1];
  const lastCatch = logBox.children[4];
  if (total && total.firstChild) hold(total.firstChild, 'log-total');
  if (lastCatch && lastCatch.firstChild) hold(lastCatch.firstChild, 'log-last');
}

function makeFish() {
  const status = {
    running: false, paused: false, stalled: false, needsSeat: false,
    giftOpen: false, resultMissing: false, playerBlocked: false, profileOpen: false,
    catchCount: 0,
    stats: { bubbles: 0, dials: 0, casts: 0, catches: 0, errors: 0 },
    accuracy: { pct: 0 }, sinceBubbleMs: null, sinceDialMs: null,
  };
  return {
    version: '3.9.106',
    status: () => Object.assign({}, status),
    log: () => logBook,
    logProfile: () => 'default',
    logProfiles: () => ['default'],
    perf: () => null,
    doctor: () => null,
    accuracy: () => null,
    exportRun: () => null,
    exportDiag: () => null,
    exportMissions: () => null,
    exportClaimState: () => null,
    pressElement: null,
    start() {}, stop() {}, pause() {}, resume() {}, tune() {}, holdCasts() {},
    calibrate() {}, setProfile() {}, onCatch: null, onTrophy: null,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check, label, timeout = 4000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await check();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(10);
  }
  throw new Error('timed out waiting for ' + label + (last instanceof Error ? ': ' + last.message : ''));
}

function buildLogBook() {
  const now = Date.now();
  const book = Ledger.emptyLog(now);
  for (let i = 0; i < 60; i++) {
    Ledger.addToLog(book, Ledger.describeCatch({
      species: 'Probe Fish ' + String(i + 1).padStart(2, '0'),
      rarity: i % 7 === 0 ? 'Epic' : '',
      weight: (i + 1) + '.0 lb',
      value: String(i + 1),
    }), now - i * 1000);
  }
  return Object.assign(Ledger.logSummary(book, now), {
    worklist: Ledger.unknownWorklist(book),
    completion: Ledger.speciesCompletion(book),
  });
}

async function seedTrophies(window, count) {
  const factory = new fakeIdb.IDBFactory();
  window.indexedDB = factory;
  window.IDBKeyRange = fakeIdb.IDBKeyRange;
  const db = await new Promise((resolve, reject) => {
    const req = factory.open(TROPHY_DB, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(TROPHY_STORE, { keyPath: 'id' });
      store.createIndex('at', 'at', { unique: false });
      store.createIndex('profile', 'profile', { unique: false });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const blob = new window.Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
  await new Promise((resolve, reject) => {
    const tx = db.transaction(TROPHY_STORE, 'readwrite');
    const store = tx.objectStore(TROPHY_STORE);
    const now = Date.now();
    for (let i = 0; i < count; i++) {
      store.put({
        id: 'retention-' + String(i).padStart(2, '0'),
        at: now - i * 1000,
        profile: 'default',
        species: 'Probe Fish ' + String(i + 1).padStart(2, '0'),
        rarity: i % 7 === 0 ? 'Epic' : '',
        quality: '',
        weight: (i + 1) + '.0 lb',
        value: String(i + 1),
        shiny: false,
        golden: false,
        blob,
        captureClipped: false,
        captureClean: { scrimPixels: 0, edgeSpecks: 0, removed: 0, scrubbedAt: now },
        captureMeta: null,
        captureError: null,
      });
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

async function countTrophies(window) {
  const db = await new Promise((resolve, reject) => {
    const req = window.indexedDB.open(TROPHY_DB);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const count = await new Promise((resolve, reject) => {
    const tx = db.transaction(TROPHY_STORE, 'readonly');
    const req = tx.objectStore(TROPHY_STORE).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return count;
}

async function mount() {
  const virtualConsole = new VirtualConsole();
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://app.lofi.town/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
    virtualConsole,
  });
  const window = dom.window;
  Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true });
  window.alert = () => {};
  window.confirm = () => false;
  window.open = () => null;
  window.fetch = async () => ({ ok: false, json: async () => ({}), text: async () => '' });
  window.matchMedia = () => ({
    matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  });
  window.URL.createObjectURL = () => 'blob:retention-probe';
  window.URL.revokeObjectURL = () => {};
  window.AutoFishSession = Session;
  window.AutoFishLayout = Layout;
  window.AutoFishLedger = Ledger;
  window.AutoFishMissions = Missions;
  window.AutoFishTiming = Timing;
  window.AutoFishReceipt = Receipt;
  window.AutoFishInventorySheet = InventorySheet;
  window.__fish = makeFish();

  const attachShadow = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (init) {
    return attachShadow.call(this, Object.assign({}, init, { mode: 'open' }));
  };

  await seedTrophies(window, TROPHY_SEEDED);
  const seeded = await countTrophies(window);
  if (seeded !== TROPHY_SEEDED) throw new Error('seeded ' + seeded + ' trophy cards, expected ' + TROPHY_SEEDED);
  window.eval(PANEL);
  const panel = await waitFor(() => window.__panel, 'panel API');
  if (panel.mountError) throw new Error('panel mount failed: ' + panel.mountError);
  const host = await waitFor(() => window.document.getElementById('autofish-panel'), 'panel host');
  await waitFor(() => panel.mounted, 'panel mounted');
  await sleep(30);
  return { dom, window, panel, host, root: host.shadowRoot, seeded };
}

async function drive() {
  harness = await mount();
  const { root } = harness;
  const list = root.querySelector('.trophy-list');
  const pop = root.querySelector('.trophy-pop');
  const bar = root.querySelector('.trophy-bar');
  const close = root.querySelector('[aria-label="Close trophy viewer"]');
  const logBox = root.querySelector('.logbox');
  const logToggle = Array.from(root.querySelector('.loghead').querySelectorAll('button'))
    .find((b) => /^(all|today)$/.test(String(b.textContent || '').trim()));
  if (!list || !pop || !bar || !close || !logBox || !logToggle) throw new Error('drawer or log controls missing');

  let rendered = 0;
  let rows = 0;
  let descendants = 0;
  const logSummaryBefore = logBox.children[1].textContent;
  for (let c = 0; c < cycles; c++) {
    bar.click();
    await waitFor(() => list.querySelectorAll('.trophy-item').length === TROPHY_CAP, 'drawer cycle ' + c + ' rows');
    rendered = list.querySelectorAll('.trophy-item').length;
    const held = holdTrophyItems(list);
    if (held.rows !== rendered) throw new Error('held ' + held.rows + ' of ' + rendered + ' trophy rows');
    rows += held.rows;
    descendants += held.descendants;
    close.click();
    await waitFor(() => pop.classList.contains('hide') && list.querySelectorAll('.trophy-item').length === 0,
      'drawer cycle ' + c + ' close');
  }

  // The log display has no per-catch row list (the catch rows are the trophy cards above); its
  // total/last-catch text nodes are replaced on every render, so hold those removed text nodes.
  for (let c = 0; c < cycles; c++) {
    holdLogNodes(logBox);
    logBook.total += 1;
    if (logBook.last) logBook.last = Object.assign({}, logBook.last, { species: 'Probe Fish ' + (100 + c) });
    logToggle.click();
    await waitFor(() => new RegExp('^all ' + logBook.total + '\\b').test(logBox.children[1].textContent), 'log re-render ' + c);
  }

  if (list.querySelectorAll('.trophy-item').length !== 0) throw new Error('drawer rows still attached after close');
  return { rendered, rows, descendants, attachedAfterClose: list.querySelectorAll('*').length, logSummaryBefore };
}

async function forceGc() {
  // Full collections with yields: finalizers run on the task queue, and a WeakRef must not be
  // dereferenced before the last collection or its target is kept alive for the rest of the turn.
  for (let i = 0; i < 3; i++) {
    global.gc();
    await sleep(60);
  }
  global.gc();
  await sleep(150);
  global.gc();
  await sleep(100);
}

(async () => {
  const result = {
    gcExposed: typeof global.gc === 'function',
    controlCollected: false,
    retainedControlAlive: false,
    trophy: { seeded: 0, rendered: 0, rowsProbed: 0, descendantsProbed: 0, probed: 0, reclaimed: 0, finalized: 0, cycles },
    log: { probed: 0, reclaimed: 0, finalized: 0, cycles, summary: '' },
    attachedAfterClose: null,
    ok: false,
  };
  try {
    if (!result.gcExposed) throw new Error('global.gc is not exposed; run with --expose-gc');
    logBook = buildLogBook();

    let control = { payload: new Uint8Array(1024 * 1024) };
    controlRef = new WeakRef(control);
    registry.register(control, 'control');
    control = null;

    const driven = await drive();
    result.trophy.seeded = harness.seeded;
    result.trophy.rendered = driven.rendered;
    result.trophy.rowsProbed = driven.rows;
    result.trophy.descendantsProbed = driven.descendants;
    result.trophy.probed = driven.rows + driven.descendants;
    result.attachedAfterClose = driven.attachedAfterClose;
    result.log.summary = driven.logSummaryBefore;

    // Negative control: a node held on purpose must survive the same forced collections. This
    // proves the WeakRef checks below can actually observe retention.
    retainedControl = harness.window.document.createElement('div');
    retainedRef = new WeakRef(retainedControl);

    await forceGc();
    result.controlCollected = controlRef.deref() === undefined;
    result.retainedControlAlive = retainedRef.deref() !== undefined;

    const counts = (group) => {
      const rows = refs.filter((r) => r.group === group);
      return { probed: rows.length, reclaimed: rows.filter((r) => r.ref.deref() === undefined).length };
    };
    const trophy = counts('trophy');
    const log = counts('log-total');
    const logLast = counts('log-last');
    result.trophy.probed = trophy.probed;
    result.trophy.reclaimed = trophy.reclaimed;
    result.log.probed = log.probed + logLast.probed;
    result.log.reclaimed = log.reclaimed + logLast.reclaimed;

    await sleep(250);
    result.trophy.finalized = refs.filter((r) => r.group === 'trophy' && finalized.has(r.id)).length;
    result.log.finalized = refs.filter((r) => (r.group === 'log-total' || r.group === 'log-last') && finalized.has(r.id)).length;

    const failures = [];
    if (!result.controlCollected) failures.push('control object was not collected (forced GC ineffective)');
    if (!result.retainedControlAlive) failures.push('deliberately retained node was collected, so the WeakRef checks cannot detect retention');
    if (!/^all 60\b/.test(result.log.summary)) failures.push('log summary did not render the 60-catch total: ' + JSON.stringify(result.log.summary));
    if (result.trophy.rendered !== TROPHY_CAP) failures.push('rendered ' + result.trophy.rendered + ' trophy rows, expected ' + TROPHY_CAP);
    if (result.trophy.rowsProbed !== result.trophy.cycles * result.trophy.rendered) failures.push('expected ' + (result.trophy.cycles * result.trophy.rendered) + ' trophy row refs, got ' + result.trophy.rowsProbed);
    if (result.trophy.descendantsProbed === 0) failures.push('no trophy-row descendant nodes were probed');
    if (result.trophy.probed !== result.trophy.rowsProbed + result.trophy.descendantsProbed) failures.push('trophy ref count does not equal rows + descendants');
    if (result.trophy.reclaimed !== result.trophy.probed) failures.push('retained trophy nodes: ' + (result.trophy.probed - result.trophy.reclaimed));
    if (result.log.reclaimed !== result.log.probed) failures.push('retained log nodes: ' + (result.log.probed - result.log.reclaimed));
    if (result.attachedAfterClose !== 0) failures.push('trophy list still has ' + result.attachedAfterClose + ' attached nodes after close');
    result.ok = failures.length === 0;
    result.failures = failures;
  } catch (e) {
    result.ok = false;
    result.failures = [String((e && e.stack) || e)];
  } finally {
    retainedControl = null;
    try { if (harness && harness.panel) harness.panel.unmount(); } catch (e) {}
    try { if (harness && harness.dom) harness.dom.window.close(); } catch (e) {}
  }
  const line = 'PROBE_RESULT ' + JSON.stringify(result) + '\n';
  process.stdout.write(line, () => process.exit(result.ok ? 0 : 1));
})();
