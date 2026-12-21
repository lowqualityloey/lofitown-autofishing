#!/usr/bin/env node
// @ts-check
/**
 * Repeatable local evidence capture for the 3.9.125 W1 speed matrix and W2 field-watch.
 *
 * It talks to an already-running Chrome/Chromium tab through the DevTools Protocol (CDP), so the
 * browser must expose a debug port and the game tab must be open with AutoFish mounted. It never
 * starts a browser, never installs the script, never writes game state, and never judges a gate.
 * Every file says what was observed; the dated review note decides pass, hold or retry.
 *
 *   node scripts/live-evidence.js probe
 *   node scripts/live-evidence.js w1-idle --out docs/perf/2026-12-18-3.9.124-w1-idle.json
 *   node scripts/live-evidence.js w1-a2 --prefix docs/perf/2026-12-18-3.9.124
 *   node scripts/live-evidence.js w1-a3 --prefix docs/perf/2026-12-18-3.9.124
 *   node scripts/live-evidence.js snapshot --item L-02 --label after --out docs/perf/...json
 *   node scripts/live-evidence.js screenshot --item L-05 --label prompt --out docs/images/live/2026-12-18/...png
 *   node scripts/live-evidence.js watch --seconds 60 --out docs/perf/...json
 *
 * W1 A2, W1 A3 and the 60 s profile remount or inject the shipped panel/build to measure it. Run
 * them only while the owner can leave the tab focused and untouched. W2 commands are read-only:
 * the owner performs every game click and the harness records the page, closed shadow UI, AX
 * names, storage and trophy store at that moment.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const HARNESS = 'live-evidence/1';
const INTEREST_CLASSES = new Set([
  'banner', 'inline-prompt', 'inline-prompt-msg', 'inline-prompt-actions', 'inline-prompt-btns',
  'trophy-badge', 'trophy-lb-clipped-note', 'trophy-lb-billy-overlay', 'trophy-lb', 'trophy-star',
  'trophy-lb-img', 'trophy-lb-missing', 'trophy-lb-foot', 'trophy-lb-hint', 'trophy-lb-download',
  'trophy-lb-keep', 'trophy-lb-close', 'trophy-lb-card', 'trophy-lb-meta', 'trophy-lb-actions',
  'trophy-empty', 'trophy-more', 'trophy-count', 'trophy-filter', 'trophy-search',
  'gift-skip', 'gift-dialog', 'gift-card', 'gift-claim', 'mission-card', 'mission-claim',
  'missions-claim', 'claim-btn', 'perfbox', 'notify', 'toast', 'prompt', 'prompt-actions',
  'modal', 'modal-card', 'card', 'receipt-head', 'trophy-head', 'trophies-head'
]);
const DETECTOR_NAMES = new Set([
  'readPixels', 'flipRows', 'F.lockDial', 'bubbleGate', 'readUI', 'F.detectorHealth',
  'renderDetectorHealth', 'detectorRead', 'F.findBubble'
]);
const CONTINUE_LABELS = ['Continue Flow', 'Continue Timed', 'Continue'];

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function rel(file) { return path.relative(ROOT, path.resolve(file)).replace(/\\/g, '/'); }
function ensureDir(file) { fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); }
function writeJson(file, value) {
  ensureDir(file);
  fs.writeFileSync(path.resolve(file), JSON.stringify(value, null, 2) + '\n');
  return rel(file);
}
function todayUtc() { return new Date().toISOString().slice(0, 10); }
function stamp() { return new Date().toISOString(); }
function round(n, digits = 2) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return n;
  const p = Math.pow(10, digits);
  return Math.round(n * p) / p;
}

function parseArgs(argv) {
  /** @type {Record<string, any>} */
  const out = { _: [] };
  const valueFlags = new Set([
    'cdp', 'match', 'date', 'out', 'prefix', 'label', 'item', 'note', 'panel',
    'view', 'dpr', 'ticks', 'windows', 'retries', 'seconds', 'interval', 'controlTag',
    'profileSeconds', 'proves', 'minWindows', 'maxWindows', 'minEpisodes'
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (valueFlags.has(key)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error('--' + arg.slice(2) + ' needs a value');
      out[key] = argv[++i];
    } else {
      out[key] = true;
    }
  }
  return out;
}

function usage() {
  return [
    'Usage: node scripts/live-evidence.js <command> [options]',
    '',
    'Read W2 / checks (no page mutation):',
    '  probe                         print the CDP tab, build, version, focus and guard state',
    '  snapshot --out FILE           raw page + closed-shadow UI + AX + storage + trophy JSON',
    '  screenshot --out FILE.png     PNG + sidecar FILE.json + update SHA256SUMS in the folder',
    '  watch --out FILE              timeline of status/panel/AX changes for an event window',
    '',
    'W1 measurements (these remount or inject the measured build; owner tab must be focused):',
    '  w1-idle --out FILE            two idle ticks: calls advance, paints and render stay flat',
    '  w1-a2 --prefix PATH           three fresh 20-tick A2 windows + -a2-all/-a2-retries JSON',
    '  w1-a3 --prefix PATH           Option B: alternating candidate/control 20 s windows, restores, 60 s profile',
    '',
    'Common flags: --cdp http://127.0.0.1:9110 (or ws://...), --match app.lofi.town, --front',
    '              --date YYYY-MM-DD, --label TEXT, --item ID, --note TEXT, --proves TEXT',
    'Watch flags:  --seconds 60, --interval 500',
    'W1 flags: --panel panel.js, --view 1170x874, --dpr 1, --ticks 20, --windows 3, --retries 2,',
    '          --profile-seconds 60, --control-tag v3.9.93, --min-windows 2, --max-windows 6 (cap 6),',
    '          --min-episodes 3 (floor 3), --allow-panel-mismatch, --set-viewport'
  ].join('\n');
}

class CDP {
  /** @param {string} url */
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.nextId = 1;
    /** @type {Map<number, {resolve: Function, reject: Function}>} */
    this.pending = new Map();
  }
  async connect() {
    /** @type {any} */
    const WS = /** @type {any} */ (globalThis).WebSocket;
    if (!WS) throw new Error('global WebSocket is missing; use Node 22+');
    this.ws = new WS(this.url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP connect timeout: ' + this.url)), 10000);
      this.ws.addEventListener('open', () => { clearTimeout(timer); resolve(undefined); }, { once: true });
      this.ws.addEventListener('error', (e) => { clearTimeout(timer); reject(new Error('CDP connect failed: ' + (e && e.message || this.url))); }, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(String(event.data)); } catch (e) { return; }
      if (!msg || typeof msg.id !== 'number') return;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else p.resolve(msg.result || {});
    });
    this.ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('CDP socket closed'));
      this.pending.clear();
    });
  }
  /** @param {string} method @param {any} [params] @param {string} [sessionId] */
  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error('CDP timeout: ' + method));
      }, 45000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); }
      });
      try { this.ws.send(JSON.stringify(msg)); } catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }
  close() { try { if (this.ws) this.ws.close(); } catch (e) {} }
}

function firstLine(value) {
  return String(value == null ? '' : value).split('\n')[0].replace(/^Uncaught\s+/, '').trim();
}

async function resolveCdpWs(raw) {
  const value = String(raw || 'http://127.0.0.1:9110');
  if (/^wss?:\/\//i.test(value)) return value;
  const base = value.replace(/\/+$/, '');
  let res;
  try {
    res = await fetch(base + '/json/version');
  } catch (e) {
    const why = e && e.cause && e.cause.code ? e.cause.code : (e && e.message || 'request failed');
    throw new Error('cannot reach CDP at ' + base + ' (' + why + '); start a debuggable Chrome/Chromium tab with the game open, or pass --cdp; no live check ran and no evidence was written');
  }
  if (!res.ok) throw new Error('CDP /json/version returned HTTP ' + res.status + ' at ' + base + '; check --cdp; no live check ran');
  /** @type {any} */
  const info = await res.json();
  if (!info.webSocketDebuggerUrl) throw new Error('CDP /json/version has no webSocketDebuggerUrl at ' + base + '; check --cdp; no live check ran');
  return info.webSocketDebuggerUrl;
}

async function openSession(args) {
  const ws = await resolveCdpWs(args.cdp || 'http://127.0.0.1:9110');
  const cdp = new CDP(ws);
  await cdp.connect();
  const listed = await cdp.send('Target.getTargets');
  const pages = (listed.targetInfos || []).filter((t) => t.type === 'page');
  const match = String(args.match || 'app.lofi.town');
  const target = pages.find((t) => String(t.url || '').includes(match)) ||
    pages.find((t) => /app\.lofi\.town/i.test(String(t.url || '')));
  if (!target) {
    cdp.close();
    const urls = pages.map((p) => p.url || '(blank)').join(', ');
    throw new Error('no tab matching "' + match + '" on ' + ws + '; pages: ' + (urls || 'none'));
  }
  const attached = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  const sessionId = attached.sessionId;
  if (!sessionId) throw new Error('Target.attachToTarget returned no sessionId');
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('DOM.enable', {}, sessionId);
  await cdp.send('Accessibility.enable', {}, sessionId);
  return { cdp, sessionId, targetId: target.targetId, targetUrl: target.url || '' };
}

function closeSession(session) {
  try { session.cdp.send('Target.detachFromTarget', { sessionId: session.sessionId }).catch(() => {}); } catch (e) {}
  try { session.cdp.close(); } catch (e) {}
}

async function evalValue(session, expression, awaitPromise = false) {
  const res = await session.cdp.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise, userGesture: false
  }, session.sessionId);
  if (res.exceptionDetails) {
    const ex = res.exceptionDetails.exception;
    throw new Error(firstLine((ex && (ex.description || ex.value)) || res.exceptionDetails.text || 'page evaluation failed'));
  }
  return res.result ? res.result.value : undefined;
}

async function evalJsonAsync(session, body) {
  const expression = '(async () => {\n' + body + '\n})()';
  const value = await evalValue(session, expression, true);
  if (typeof value === 'string') return JSON.parse(value);
  return value;
}

async function bringToFront(session) {
  await session.cdp.send('Page.bringToFront', {}, session.sessionId);
  await sleep(350);
}

async function focusState(session) {
  const raw = await evalValue(session,
    "JSON.stringify({focus:document.hasFocus(),visibility:document.visibilityState})");
  return JSON.parse(raw);
}

async function waitFor(session, expression, timeoutMs, what) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await evalValue(session, expression)) return Date.now() - started;
    await sleep(50);
  }
  throw new Error('timeout waiting for ' + what + ' (' + timeoutMs + ' ms)');
}

function readBuild() {
  const pkgPath = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const distPath = path.join(ROOT, 'dist', 'autofish.user.js');
  /** @type {any} */
  let dist = null;
  if (fs.existsSync(distPath)) {
    const buf = fs.readFileSync(distPath);
    const text = buf.toString('utf8');
    const m = text.match(/^\/\/ @version\s+(\S+)/m);
    dist = {
      path: rel(distPath),
      bytes: buf.length,
      sha256: sha256(buf),
      headerVersion: m ? m[1] : null
    };
  }
  return { packageVersion: pkg.version, dist };
}

function buildCompare(pageVersion, build) {
  const dist = build.dist;
  return {
    pageVersion,
    localDist: dist,
    matches: !!(dist && dist.headerVersion === pageVersion && pageVersion === build.packageVersion),
    control: null
  };
}

async function axDigest(session) {
  const res = await session.cdp.send('Accessibility.getFullAXTree', {}, session.sessionId);
  const rows = [];
  for (const node of res.nodes || []) {
    if (node.ignored) continue;
    const role = node.role && node.role.value || '';
    const name = node.name && node.name.value || '';
    const description = node.description && node.description.value || '';
    if (!name && !description) continue;
    rows.push({ role, name, description });
  }
  return rows.slice(0, 500);
}

function attrMap(attrs) {
  /** @type {Record<string, string>} */
  const out = {};
  if (!Array.isArray(attrs)) return out;
  for (let i = 0; i + 1 < attrs.length; i += 2) out[String(attrs[i])] = String(attrs[i + 1]);
  return out;
}

function flattenDom(node, out = []) {
  if (!node) return out;
  out.push(node);
  for (const child of node.children || []) flattenDom(child, out);
  for (const shadow of node.shadowRoots || []) flattenDom(shadow, out);
  if (node.contentDocument) flattenDom(node.contentDocument, out);
  return out;
}

function nodeText(node) {
  if (!node) return '';
  if (node.nodeType === 3) return String(node.nodeValue || '');
  let text = '';
  for (const child of node.children || []) text += ' ' + nodeText(child);
  for (const shadow of node.shadowRoots || []) text += ' ' + nodeText(shadow);
  return text.replace(/\s+/g, ' ').trim();
}

async function panelDomTree(session) {
  const host = await session.cdp.send('Runtime.evaluate', {
    expression: "document.querySelector('#autofish-panel')", returnByValue: false
  }, session.sessionId);
  const objectId = host.result && host.result.objectId;
  if (!objectId) return [];
  const desc = await session.cdp.send('DOM.describeNode', {
    objectId, depth: -1, pierce: true
  }, session.sessionId);
  return flattenDom(desc.node);
}

async function resolveNodeObject(session, nodeId, backendNodeId) {
  // Nodes inside the panel's closed shadow root report nodeId 0 on live Chrome/BrowserOS;
  // backendNodeId still resolves them. Prefer it, then fall back to nodeId.
  if (backendNodeId) {
    try {
      const res = await session.cdp.send('DOM.resolveNode', { backendNodeId }, session.sessionId);
      if (res.object && res.object.objectId) return res.object.objectId;
    } catch (e) { /* stale or unsupported backend id; try nodeId */ }
  }
  if (!nodeId) return null;
  const res = await session.cdp.send('DOM.resolveNode', { nodeId }, session.sessionId);
  return res.object && res.object.objectId || null;
}

async function elementInfo(session, nodeId, backendNodeId) {
  const objectId = await resolveNodeObject(session, nodeId, backendNodeId);
  if (!objectId) return null;
  const res = await session.cdp.send('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration: `function () {
      var r = this.getBoundingClientRect();
      var cs = getComputedStyle(this);
      var txt = (this.innerText || this.textContent || '').replace(/\\s+/g, ' ').trim();
      return {
        tag: this.tagName,
        cls: typeof this.className === 'string' ? this.className : '',
        text: txt.slice(0, 500),
        title: this.title || null,
        ariaLabel: this.getAttribute('aria-label'),
        ariaExpanded: this.getAttribute('aria-expanded'),
        role: this.getAttribute('role'),
        hidden: !!(this.hidden || cs.display === 'none' || cs.visibility === 'hidden' || (r.width === 0 && r.height === 0)),
        disabled: !!this.disabled,
        value: this.tagName === 'SELECT' || this.tagName === 'INPUT' ? this.value : null,
        options: this.tagName === 'SELECT' ? Array.from(this.options).map(function (o) { return { value: o.value, text: o.text, selected: o.selected }; }) : null,
        animationName: cs.animationName || null,
        backgroundPosition: cs.backgroundPosition || null,
        backgroundSize: cs.backgroundSize || null,
        naturalWidth: this.tagName === 'IMG' ? (this.naturalWidth || 0) : null,
        naturalHeight: this.tagName === 'IMG' ? (this.naturalHeight || 0) : null,
        rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }
      };
    }`,
    returnByValue: true
  }, session.sessionId);
  return res.result && res.result.value || null;
}

function summarizeUiElements(elements) {
  const has = (e, token) => typeof e.cls === 'string' && e.cls.split(/\s+/).includes(token);
  const visible = elements.filter((e) => !e.hidden);
  const pick = (e) => ({ cls: e.cls, text: e.text, title: e.title, ariaLabel: e.ariaLabel, hidden: e.hidden });
  return {
    visibleCount: visible.length,
    badges: visible.filter((e) => has(e, 'trophy-badge')).map(pick),
    clippedNotes: visible.filter((e) => has(e, 'trophy-lb-clipped-note')).map(pick),
    billyOverlays: elements.filter((e) => has(e, 'trophy-lb-billy-overlay') || /billy-overlay/.test(e.cls || '')).length,
    stars: visible.filter((e) => has(e, 'trophy-star')).map((e) => ({
      cls: e.cls, rect: e.rect, animationName: e.animationName, backgroundPosition: e.backgroundPosition, backgroundSize: e.backgroundSize
    })),
    images: visible.filter((e) => has(e, 'trophy-lb-img')).map((e) => ({
      cls: e.cls, rect: e.rect, naturalWidth: e.naturalWidth, naturalHeight: e.naturalHeight,
      animationName: e.animationName
    })),
    downloadButtons: visible.filter((e) => has(e, 'trophy-lb-download')).map((e) => ({
      cls: e.cls, text: e.text, ariaLabel: e.ariaLabel, disabled: e.disabled, rect: e.rect
    })),
    perfboxes: visible.filter((e) => has(e, 'perfbox')).map((e) => ({
      cls: e.cls, ariaExpanded: e.ariaExpanded, rect: e.rect, text: (e.text || '').slice(0, 180)
    })),
    selectValues: visible.filter((e) => e.tag === 'SELECT').map((e) => ({
      cls: e.cls, value: e.value, options: e.options, ariaLabel: e.ariaLabel
    })),
    banners: visible.filter((e) => has(e, 'banner')).map(pick),
    prompts: visible.filter((e) => /inline-prompt/.test(e.cls || '') && !/inline-prompt-(msg|acts|btns|btn|in|actions)/.test(e.cls || '')).map(pick)
  };
}

async function shadowProbe(session) {
  const flat = await panelDomTree(session);
  if (!flat.length) return { found: false, elements: [], summary: summarizeUiElements([]) };
  const elements = [];
  for (const node of flat) {
    if (node.nodeType !== 1) continue;
    const attrs = attrMap(node.attributes);
    const cls = String(attrs.class || '');
    const tokens = cls.split(/\s+/).filter(Boolean);
    const isSelect = String(node.nodeName || '').toUpperCase() === 'SELECT';
    const interesting = isSelect || tokens.some((t) => INTEREST_CLASSES.has(t) ||
      /(^|-)banner($|-)|inline-prompt|trophy-badge|trophy-lb-(clipped-note|billy-overlay|download|foot|img|missing|hint|keep|close|card|meta|actions)|trophy-star|perfbox/.test(t));
    if (!interesting) continue;
    try {
      const info = await elementInfo(session, node.nodeId, node.backendNodeId);
      if (info) elements.push(info);
    } catch (e) { /* a detached node is not evidence */ }
    if (elements.length >= 160) break;
  }
  return { found: true, elements, summary: summarizeUiElements(elements) };
}

async function clickShadowButton(session, labels) {
  const flat = await panelDomTree(session);
  for (const node of flat) {
    if (node.nodeType !== 1) continue;
    const attrs = attrMap(node.attributes);
    const name = String(node.nodeName || '').toUpperCase();
    if (name !== 'BUTTON' && attrs.role !== 'button') continue;
    const text = nodeText(node);
    if (!text || !labels.some((label) => text === label || text.includes(label))) continue;
    let objectId = null;
    /** @type {any} */
    let res = null;
    try {
      objectId = await resolveNodeObject(session, node.nodeId, node.backendNodeId);
      if (!objectId) continue;
      res = await session.cdp.send('Runtime.callFunctionOn', {
        objectId,
        functionDeclaration: 'function () { this.click(); return (this.innerText || this.textContent || "").replace(/\\s+/g," ").trim(); }',
        returnByValue: true
      }, session.sessionId);
    } catch (e) { continue; /* node replaced between tree read and resolve */ }
    return { found: true, text: (res && res.result && res.result.value) || text, via: 'dom' };
  }
  try {
    const tree = await session.cdp.send('Accessibility.getFullAXTree', {}, session.sessionId);
    for (const node of tree.nodes || []) {
      if (node.ignored) continue;
      const role = node.role && node.role.value;
      const name = node.name && node.name.value || '';
      if (role !== 'button' || !labels.some((label) => name === label || name.includes(label))) continue;
      const backendDOMNodeId = node.backendDOMNodeId;
      if (!backendDOMNodeId) continue;
      const resolved = await session.cdp.send('DOM.resolveNode', { backendNodeId: backendDOMNodeId }, session.sessionId);
      const objectId = resolved.object && resolved.object.objectId;
      if (!objectId) continue;
      await session.cdp.send('Runtime.callFunctionOn', {
        objectId, functionDeclaration: 'function () { this.click(); return true; }', returnByValue: true
      }, session.sessionId);
      return { found: true, text: name, via: 'ax' };
    }
  } catch (e) { /* fall through */ }
  return { found: false, text: null, via: null };
}

async function clickPerfBox(session) {
  // The live panel can replace its closed-shadow subtree between describeNode and
  // resolveNode; retry with a fresh tree instead of aborting the whole A2 run.
  for (let attempt = 0; attempt < 5; attempt++) {
    const flat = await panelDomTree(session);
    for (const node of flat) {
      if (node.nodeType !== 1) continue;
      const attrs = attrMap(node.attributes);
      const cls = String(attrs.class || '').split(/\s+/);
      if (!cls.includes('perfbox')) continue;
      try {
        const objectId = await resolveNodeObject(session, node.nodeId, node.backendNodeId);
        if (!objectId) continue;
        const res = await session.cdp.send('Runtime.callFunctionOn', {
          objectId,
          functionDeclaration: `function () {
            var before = this.getAttribute('aria-expanded');
            var textBefore = (this.innerText || this.textContent || '').replace(/\\s+/g, ' ').trim();
            this.click();
            var after = this.getAttribute('aria-expanded');
            var textAfter = (this.innerText || this.textContent || '').replace(/\\s+/g, ' ').trim();
            return { before: before, after: after, textBefore: textBefore, textAfter: textAfter };
          }`,
          returnByValue: true
        }, session.sessionId);
        return Object.assign({ found: true }, res.result && res.result.value || {});
      } catch (e) { /* detached/mid-render node; retry with a fresh tree */ }
    }
    await sleep(40);
  }
  return { found: false, error: 'Diagnostics .perfbox not found in #autofish-panel' };
}

const SNAP_BODY = `
  const F = window.__fish;
  const P = window.__panel;
  if (!F) throw new Error('window.__fish is missing; open app.lofi.town with AutoFish installed');
  if (!P) throw new Error('window.__panel is missing; AutoFish panel is not mounted on this tab');
  const safe = (fn, fallback) => { try { return fn(); } catch (e) { return fallback; } };
  const parse = (raw, fallback) => { try { return raw == null ? fallback : JSON.parse(raw); } catch (e) { return fallback; } };
  const readLS = (key, fallback) => parse(safe(() => localStorage.getItem(key), null), fallback);
  const storage = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.indexOf('autofish') === 0) storage[key] = localStorage.getItem(key);
    }
  } catch (e) { storage.__error = String(e && e.message || e); }
  const sessionMap = {};
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key && key.indexOf('autofish') === 0) sessionMap[key] = sessionStorage.getItem(key);
    }
  } catch (e) { sessionMap.__error = String(e && e.message || e); }
  async function readTrophies() {
    if (typeof indexedDB === 'undefined') return { available: false, error: 'no indexedDB', count: 0, records: [] };
    let names = null;
    try { if (indexedDB.databases) names = await indexedDB.databases(); } catch (e) {}
    if (Array.isArray(names) && !names.some((d) => d && d.name === 'autofish:trophies:v1')) {
      return { available: true, exists: false, count: 0, records: [] };
    }
    return await new Promise((resolve) => {
      let req;
      try { req = indexedDB.open('autofish:trophies:v1'); }
      catch (e) { resolve({ available: true, error: String(e && e.message || e), count: 0, records: [] }); return; }
      let aborted = false;
      req.onupgradeneeded = () => { aborted = true; try { req.transaction.abort(); } catch (e) {} };
      req.onerror = () => resolve({ available: true, error: String(req.error && req.error.message || 'open failed'), count: 0, records: [] });
      req.onblocked = () => resolve({ available: true, error: 'open blocked', count: 0, records: [] });
      req.onsuccess = () => {
        const db = req.result;
        if (aborted) { try { db.close(); } catch (e) {} resolve({ available: true, exists: false, count: 0, records: [] }); return; }
        // v2 keeps cards in two stores: 'cards' (24h rolling) and 'kept' (unlimited). Read both.
        const storeNames = ['cards'];
        try { if (db.objectStoreNames && db.objectStoreNames.contains('kept')) storeNames.push('kept'); } catch (e) {}
        let tx;
        try { tx = db.transaction(storeNames, 'readonly'); } catch (e) { try { db.close(); } catch (x) {} resolve({ available: true, error: String(e && e.message || e), count: 0, records: [] }); return; }
        Promise.all(storeNames.map((name) => new Promise((done) => {
          try {
            const req = tx.objectStore(name).getAll();
            req.onsuccess = () => done(Array.isArray(req.result) ? req.result.slice() : []);
            req.onerror = () => done([]);
          } catch (e) { done([]); }
        }))).then(async (sets) => {
          const rows = [];
          for (const set of sets) for (const row of set) rows.push(row);
          rows.sort((a, b) => (b && b.at || 0) - (a && a.at || 0));
          const records = [];
          for (const r of rows) {
            let blobBytes = 0, blobSha256 = null, blobType = null;
            if (r && r.blob) {
              blobBytes = r.blob.size || 0; blobType = r.blob.type || null;
              try {
                const buf = await r.blob.arrayBuffer();
                const dig = await crypto.subtle.digest('SHA-256', buf);
                blobSha256 = Array.from(new Uint8Array(dig)).map((x) => x.toString(16).padStart(2, '0')).join('');
              } catch (e) {}
            }
            const copy = {};
            if (r) for (const k of Object.keys(r)) if (k !== 'blob') copy[k] = r[k];
            copy.blobBytes = blobBytes; copy.blobType = blobType; copy.blobSha256 = blobSha256;
            records.push(copy);
          }
          try { db.close(); } catch (e) {}
          resolve({ available: true, exists: true, count: records.length, records });
        }).catch((e) => {
          try { db.close(); } catch (x) {}
          resolve({ available: true, error: String(e && e.message || 'getAll failed'), count: 0, records: [] });
        });
      };
    });
  }
  const trophies = await readTrophies();
  const nav = (performance.getEntriesByType('navigation') || [])[0] || null;
  const exportRun = (() => {
    try {
      if (typeof F.exportRun !== 'function') return null;
      const ex = parse(F.exportRun(), null);
      if (!ex) return null;
      return {
        version: ex.version, profile: ex.profile, run: ex.run, opts: ex.opts,
        doctor: ex.doctor, guard: ex.guard, blind: ex.blind,
        diagError: ex.diagError, travel: ex.travel,
        presses: ex.presses, prediction: ex.prediction,
        missions: ex.missions, claim: ex.claim,
        pipActive: ex.pipActive, pipSlow: ex.pipSlow,
        attemptsCount: Array.isArray(ex.attempts) ? ex.attempts.length : null,
        pressLogCount: Array.isArray(ex.pressLog) ? ex.pressLog.length : null
      };
    } catch (e) { return { error: String(e && e.message || e) }; }
  })();
  const status = safe(() => F.status(), null);
  const health = (() => {
    try {
      if (typeof F.detectorHealth !== 'function') return null;
      const h = F.detectorHealth();
      return h ? { state: h.state || h.verdict || null, reason: h.reason || null, severity: h.severity || null, raw: h } : null;
    } catch (e) { return { error: String(e && e.message || e) }; }
  })();
  const out = {
    at: new Date().toISOString(),
    href: location.href,
    title: document.title,
    userAgent: navigator.userAgent,
    version: F.version,
    viewport: { w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1 },
    focus: document.hasFocus(),
    visibility: document.visibilityState,
    navType: nav && nav.type || null,
    discarded: document.wasDiscarded === true,
    panelMounted: !!(P && P.mounted),
    overlay: document.querySelectorAll('browseros-agent-overlay').length,
    canvases: Array.from(document.querySelectorAll('canvas')).map((c) => {
      const r = c.getBoundingClientRect();
      return { w: c.width, h: c.height, cssW: +r.width.toFixed(1), cssH: +r.height.toFixed(1) };
    }),
    status,
    doctor: safe(() => F.doctor(), null),
    perf: safe(() => F.perf(), null),
    tickPerf: safe(() => P && P.tickPerf ? P.tickPerf() : null, null),
    guard: safe(() => P && P.guard ? P.guard() : null, null),
    panelState: safe(() => P && P.state ? P.state() : null, null),
    healthState: health,
    exportDiag: safe(() => F && typeof F.exportDiag === 'function' ? F.exportDiag() : null, null),
    prefs: readLS('autofish.prefs', safe(() => P && P.prefs ? P.prefs() : null, null)),
    live: readLS('autofish.live', null),
    storage,
    sessionStorage: sessionMap,
    log: safe(() => F.log(), null),
    species: safe(() => P && P.species ? P.species() : null, null),
    lastExternalReload: safe(() => P && P.lastExternalReload ? P.lastExternalReload() : null, null),
    lastBlindReload: safe(() => P && P.lastBlindReload ? P.lastBlindReload() : null, null),
    lastReceipt: safe(() => P && P.lastReceipt ? P.lastReceipt() : null, null),
    receiptsCount: safe(() => P && P.receipts ? P.receipts().length : null, null),
    travel: safe(() => F.travelState ? F.travelState() : null, null),
    trophyFit: safe(() => P && P.lastTrophyFit ? P.lastTrophyFit : null, null),
    trophyLayout: safe(() => P && P.trophyLayout ? P.trophyLayout() : null, null),
    missions: safe(() => F.exportMissions ? F.exportMissions() : null, null),
    claim: safe(() => F.exportClaimState ? F.exportClaimState() : null, null),
    runSummary: exportRun,
    trophies
  };
  return JSON.stringify(out);
`;

function attachPanelBanner(snapshot) {
  const elements = snapshot.ui && snapshot.ui.elements || [];
  const visible = elements.filter((e) => !e.hidden);
  const banner = visible.find((e) => /\bbanner\b/.test(e.cls) && e.text);
  const prompt = visible.find((e) => /inline-prompt/.test(e.cls) && !/inline-prompt-(msg|actions|btns)/.test(e.cls) && e.text) ||
    visible.find((e) => /inline-prompt-msg/.test(e.cls) && e.text);
  if (snapshot.panelState && typeof snapshot.panelState === 'object') {
    snapshot.panelState.banner = banner ? banner.text : null;
    snapshot.panelState.bannerTone = null;
  }
  snapshot.banner = banner ? { text: banner.text, cls: banner.cls, hidden: false } : null;
  snapshot.inlinePrompt = prompt ? { text: prompt.text, cls: prompt.cls } : null;
  const selects = elements.filter((e) => e.tag === 'SELECT').map((e) => ({
    cls: e.cls, value: e.value, options: e.options, ariaLabel: e.ariaLabel, title: e.title, hidden: e.hidden
  }));
  snapshot.controls = { selects };
  return snapshot;
}

async function captureSnapshot(session, opts = {}) {
  const page = await evalJsonAsync(session, SNAP_BODY);
  const ui = await shadowProbe(session);
  const ax = opts.ax === false ? [] : await axDigest(session);
  const build = readBuild();
  const snapshot = Object.assign({
    harness: HARNESS,
    capturedAt: page.at,
    build: buildCompare(page.version, build)
  }, page, { ui, ax });
  delete snapshot.at;
  return attachPanelBanner(snapshot);
}

const SCREENSHOT_PAGE_BODY = `
  const out = {
    at: new Date().toISOString(), href: location.href, title: document.title,
    userAgent: navigator.userAgent, version: window.__fish ? window.__fish.version : null,
    viewport: { w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1 },
    focus: document.hasFocus(), visibility: document.visibilityState,
    navType: ((performance.getEntriesByType('navigation') || [])[0] || {}).type || null,
    discarded: document.wasDiscarded === true,
    panelMounted: !!(window.__panel && window.__panel.mounted),
    overlay: document.querySelectorAll('browseros-agent-overlay').length,
    status: (() => { try { return window.__fish.status(); } catch (e) { return null; } })(),
    guard: (() => { try { return window.__panel && window.__panel.guard ? window.__panel.guard() : null; } catch (e) { return null; } })(),
    panelState: (() => { try { return window.__panel && window.__panel.state ? window.__panel.state() : null; } catch (e) { return null; } })(),
    exportDiag: (() => { try { return window.__fish && window.__fish.exportDiag ? window.__fish.exportDiag() : null; } catch (e) { return null; } })(),
    live: (() => { try { return JSON.parse(localStorage.getItem('autofish.live')); } catch (e) { return null; } })()
  };
  return JSON.stringify(out);
`;

function pngSize(buf) {
  if (!buf || buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return { width: null, height: null };
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function updateSha256Sums(dir) {
  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.png')).sort();
  const lines = files.map((f) => sha256(fs.readFileSync(path.join(dir, f))) + '  ' + f);
  fs.writeFileSync(path.join(dir, 'SHA256SUMS'), lines.join('\n') + (lines.length ? '\n' : ''));
  return { file: rel(path.join(dir, 'SHA256SUMS')), count: lines.length };
}

async function cmdProbe(args) {
  const session = await openSession(args);
  try {
    /** @type {any} */
    const page = await evalJsonAsync(session, SNAP_BODY);
    const build = readBuild();
    const brief = {
      harness: HARNESS,
      at: stamp(),
      cdpTarget: session.targetUrl,
      build: buildCompare(page.version, build),
      version: page.version,
      href: page.href,
      viewport: page.viewport,
      focus: page.focus,
      visibility: page.visibility,
      navType: page.navType,
      discarded: page.discarded,
      panelMounted: page.panelMounted,
      overlay: page.overlay,
      statusBrief: page.status ? {
        running: page.status.running, paused: page.status.paused, catchCount: page.status.catchCount,
        phase: page.status.phase, resultMissing: page.status.resultMissing,
        giftOpen: page.status.giftOpen, giftBlocked: page.status.giftBlocked
      } : null,
      panelPhase: page.panelState && page.panelState.phase,
      guardTickErrors: page.guard && page.guard.tickErrors,
      livePhase: page.live && page.live.phase,
      trophies: page.trophies && page.trophies.count
    };
    if (args.out) { brief.file = rel(args.out); writeJson(args.out, brief); }
    process.stdout.write(JSON.stringify(brief, null, 2) + '\n');
  } finally { closeSession(session); }
}

async function cmdSnapshot(args) {
  if (!args.out) throw new Error('snapshot needs --out FILE');
  const session = await openSession(args);
  try {
    if (args.front) await bringToFront(session);
    const snapshot = await captureSnapshot(session);
    snapshot.item = args.item || null;
    snapshot.label = args.label || null;
    snapshot.note = args.note || null;
    snapshot.file = rel(args.out);
    writeJson(args.out, snapshot);
    process.stdout.write(JSON.stringify({
      file: snapshot.file, version: snapshot.version, focus: snapshot.focus,
      visibility: snapshot.visibility, panelMounted: snapshot.panelMounted,
      guardTickErrors: snapshot.guard && snapshot.guard.tickErrors,
      overlay: snapshot.overlay, trophies: snapshot.trophies && snapshot.trophies.count,
      uiElements: snapshot.ui && snapshot.ui.elements.length, axNodes: snapshot.ax.length
    }, null, 2) + '\n');
  } finally { closeSession(session); }
}

async function cmdScreenshot(args) {
  const date = args.date || todayUtc();
  const versionGuess = readBuild().packageVersion;
  const out = args.out || path.join('docs', 'images', 'live', date,
    date + '-' + versionGuess + '-' + (args.item || 'field') + '-' + (args.label || 'shot') + '.png');
  const outAbs = path.resolve(out);
  if (!outAbs.toLowerCase().endsWith('.png')) throw new Error('screenshot --out must end in .png');
  ensureDir(outAbs);
  const session = await openSession(args);
  try {
    await bringToFront(session);
    const page = JSON.parse(await evalValue(session, '(async () => {\n' + SCREENSHOT_PAGE_BODY + '\n})()', true));
    const ui = await shadowProbe(session);
    const shot = await session.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }, session.sessionId);
    const buf = Buffer.from(shot.data, 'base64');
    fs.writeFileSync(outAbs, buf);
    const size = pngSize(buf);
    const build = readBuild();
    const snapshot = attachPanelBanner({ panelState: page.panelState, ui });
    const sidecar = {
      harness: HARNESS,
      file: rel(outAbs),
      basename: path.basename(outAbs),
      sha256: sha256(buf),
      bytes: buf.length,
      pngWidth: size.width,
      pngHeight: size.height,
      capturedAt: page.at,
      label: args.label || null,
      item: args.item || null,
      note: args.note || null,
      whatItProves: args.proves || null,
      url: page.href,
      title: page.title,
      userAgent: page.userAgent,
      version: page.version,
      build: buildCompare(page.version, build),
      viewport: page.viewport,
      dpr: page.viewport.dpr,
      focus: page.focus,
      visibility: page.visibility,
      navType: page.navType,
      discarded: page.discarded,
      panelMounted: page.panelMounted,
      overlay: page.overlay,
      status: page.status,
      guard: page.guard,
      exportDiag: page.exportDiag,
      panelState: snapshot.panelState,
      live: page.live,
      banner: snapshot.banner,
      inlinePrompt: snapshot.inlinePrompt,
      controls: snapshot.controls,
      ui
    };
    const sidecarPath = outAbs.replace(/\.png$/i, '.json');
    sidecar.sidecar = rel(sidecarPath);
    writeJson(sidecarPath, sidecar);
    const sums = updateSha256Sums(path.dirname(outAbs));
    process.stdout.write(JSON.stringify({
      file: sidecar.file, sidecar: sidecar.sidecar, sha256: sidecar.sha256,
      bytes: sidecar.bytes, png: size, sums: sums.file, sumsCount: sums.count
    }, null, 2) + '\n');
  } finally { closeSession(session); }
}

async function cmdWatch(args) {
  const out = args.out || path.join('docs', 'perf', (args.date || todayUtc()) + '-' + readBuild().packageVersion + '-field-watch.json');
  const seconds = Math.max(1, Number(args.seconds || 60));
  const interval = Math.max(100, Number(args.interval || 500));
  const session = await openSession(args);
  const startedAt = stamp();
  const started = Date.now();
  /** @type {any[]} */
  const samples = [];
  /** @type {any[]} */
  const changes = [];
  let lastSig = '';
  /** @type {any} */
  let base = null;
  /** @type {any} */
  let file = null;
  const save = (done) => {
    const payload = {
      harness: HARNESS,
      startedAt,
      endedAt: done ? stamp() : null,
      requestedSeconds: seconds,
      intervalMs: interval,
      item: args.item || null,
      label: args.label || null,
      note: args.note || null,
      base,
      samples,
      changes,
      summary: {
        sampleCount: samples.length,
        changeCount: changes.length,
        focusFalse: samples.filter((s) => !s.focus).length,
        visibilityBad: samples.filter((s) => s.visibility !== 'visible').length,
        tickErrorsMax: Math.max(0, ...samples.map((s) => s.guard && s.guard.tickErrors || 0)),
        version: base && base.version || null,
        finalBrief: samples.length ? samples[samples.length - 1].brief : null
      }
    };
    payload.file = rel(out);
    writeJson(out, payload);
    file = payload.file;
  };
  try {
    if (args.front) await bringToFront(session);
    base = await captureSnapshot(session, { ax: false });
    save(false);
    while (Date.now() - started < seconds * 1000) {
      const raw = await evalValue(session, `(async () => {
        const F = window.__fish, P = window.__panel;
        const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
        const st = F && F.status ? (() => { try { return F.status(); } catch (e) { return null; } })() : null;
        const ps = P && P.state ? (() => { try { return P.state(); } catch (e) { return null; } })() : null;
        const g = P && P.guard ? (() => { try { return P.guard(); } catch (e) { return null; } })() : null;
        const h = F && F.detectorHealth ? (() => { try { const x = F.detectorHealth(); return x ? { state: x.state || x.verdict || null, reason: x.reason || null, severity: x.severity || null } : null; } catch (e) { return null; } })() : null;
        return JSON.stringify({
          at: new Date().toISOString(),
          focus: document.hasFocus(), visibility: document.visibilityState,
          navType: ((performance.getEntriesByType('navigation') || [])[0] || {}).type || null,
          discarded: document.wasDiscarded === true,
          panelMounted: !!(P && P.mounted), overlay: document.querySelectorAll('browseros-agent-overlay').length,
          status: st, panelState: ps, guard: g, health: h, live: read('autofish.live')
        });
      })()`, true);
      const snap = JSON.parse(raw);
      const ax = /** @type {any[]} */ (await axDigest(session));
      const axText = ax.map((x) => (x.role ? x.role + ': ' : '') + x.name + (x.description ? ' — ' + x.description : '')).slice(0, 160);
      const brief = {
        running: snap.status && snap.status.running, paused: snap.status && snap.status.paused,
        catchCount: snap.status && snap.status.catchCount, resultMissing: snap.status && snap.status.resultMissing,
        phase: snap.panelState && snap.panelState.phase, mode: snap.panelState && snap.panelState.mode,
        stopReason: snap.status && snap.status.stopReason, livePhase: snap.live && snap.live.phase,
        livePauseReason: snap.live && snap.live.pauseReason, gift: snap.status && snap.status.gift || null,
        tickErrors: snap.guard && snap.guard.tickErrors,
        lastExternalReload: snap.guard && snap.guard.lastExternalReload || null
      };
      const sig = JSON.stringify({ brief, axText });
      /** @type {any} */
      const sample = {
        at: snap.at, focus: snap.focus, visibility: snap.visibility, navType: snap.navType,
        discarded: snap.discarded, panelMounted: snap.panelMounted, overlay: snap.overlay,
        brief, guard: snap.guard, health: snap.health, live: snap.live, axText
      };
      samples.push(sample);
      if (sig !== lastSig) {
        lastSig = sig;
        changes.push({ at: snap.at, brief, axText });
      }
      if (samples.length % 4 === 0) save(false);
      const remaining = seconds * 1000 - (Date.now() - started);
      if (remaining <= 0) break;
      await sleep(Math.min(interval, remaining));
    }
    save(true);
    process.stdout.write(JSON.stringify({
      file, seconds, samples: samples.length, changes: changes.length,
      focusFalse: samples.filter((s) => !s.focus).length,
      visibilityBad: samples.filter((s) => s.visibility !== 'visible').length
    }, null, 2) + '\n');
  } finally { closeSession(session); }
}

async function ensureOverlayStrip(session) {
  // eslint-disable-next-line no-unused-vars
  const raw = await evalValue(session, `(() => {
    const count = () => document.querySelectorAll('browseros-agent-overlay').length;
    const before = count();
    if (!before) return JSON.stringify({ before: 0, after: 0, installed: false });
    const kill = () => { document.querySelectorAll('browseros-agent-overlay').forEach((n) => { try { n.remove(); } catch (e) {} }); };
    kill();
    if (!window.__afEvidenceOverlayObserver) {
      const obs = new MutationObserver(kill);
      obs.observe(document.documentElement, { childList: true, subtree: true });
      window.__afEvidenceOverlayObserver = obs;
    }
    return JSON.stringify({ before, after: count(), installed: true });
  })()`);
  return JSON.parse(raw);
}

async function cleanupOverlayStrip(session) {
  return JSON.parse(await evalValue(session, `(() => {
    const obs = window.__afEvidenceOverlayObserver;
    if (obs) { try { obs.disconnect(); } catch (e) {} delete window.__afEvidenceOverlayObserver; }
    return JSON.stringify({ disconnected: !!obs, overlay: document.querySelectorAll('browseros-agent-overlay').length });
  })()`));
}

async function cmdW1Idle(args) {
  const out = args.out || path.join('docs', 'perf', (args.date || todayUtc()) + '-' + readBuild().packageVersion + '-w1-idle.json');
  const ticks = Math.max(1, Number(args.ticks || 2));
  const session = await openSession(args);
  try {
    if (args.front) await bringToFront(session);
    const pre = await evalJsonAsync(session, `
      const P = window.__panel, F = window.__fish;
      if (!P || !P.mounted) throw new Error('panel is not mounted');
      const st = P.state ? P.state() : null;
      const fs = F.status ? F.status() : null;
      const tp = P.tickPerf ? P.tickPerf() : null;
      return JSON.stringify({
        at: new Date().toISOString(), version: F.version, status: fs, panelState: st,
        tickPerf: tp, focus: document.hasFocus(), visibility: document.visibilityState,
        guard: P.guard ? P.guard() : null, overlay: document.querySelectorAll('browseros-agent-overlay').length,
        viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1 },
        live: (() => { try { return JSON.parse(localStorage.getItem('autofish.live')); } catch (e) { return null; } })()
      });
    `);
    if (!pre.tickPerf) throw new Error('panel.tickPerf is missing; this page cannot capture the idle tick check');
    if (!pre.panelState || pre.panelState.phase !== 'idle' || (pre.status && pre.status.running)) {
      throw new Error('w1-idle needs an idle panel (the bot is running/paused); stop the run in the UI and retry; this probe does not stop or start a run');
    }
    const startCalls = pre.tickPerf.calls;
    const desired = startCalls + ticks;
    const body = await evalJsonAsync(session, `
      const P = window.__panel;
      const target = ${desired};
      const t0 = performance.now();
      await new Promise((resolve, reject) => {
        const poll = () => {
          const tp = P.tickPerf();
          if (tp.calls >= target) return resolve();
          if (performance.now() - t0 > 15000) return reject(new Error('timeout waiting for idle ticks'));
          setTimeout(poll, 25);
        };
        poll();
      });
      const tp = P.tickPerf();
      return JSON.stringify({
        at: new Date().toISOString(), tickPerf: tp,
        panelState: P.state ? P.state() : null, guard: P.guard ? P.guard() : null,
        focus: document.hasFocus(), visibility: document.visibilityState,
        overlay: document.querySelectorAll('browseros-agent-overlay').length
      });
    `);
    const before = pre.tickPerf;
    const after = body.tickPerf;
    const rp = before.renderPhases || {};
    const rp2 = after.renderPhases || {};
    const renderTotalBefore = Object.values(rp).reduce((n, x) => n + (x && x.totalMs || 0), 0);
    const renderTotalAfter = Object.values(rp2).reduce((n, x) => n + (x && x.totalMs || 0), 0);
    const delta = {
      calls: after.calls - before.calls,
      paints: after.paints - before.paints,
      skips: after.skips - before.skips,
      renderMs: round(renderTotalAfter - renderTotalBefore, 3),
      ticksRequested: ticks
    };
    const build = readBuild();
    /** @type {any} */
    const result = {
      harness: HARNESS,
      capturedAt: body.at,
      item: 'W1-idle',
      note: args.note || null,
      version: pre.version,
      build: buildCompare(pre.version, build),
      viewport: body.viewport || pre.viewport,
      url: session.targetUrl,
      focus: pre.focus && body.focus,
      visibility: pre.visibility,
      visibilityAfter: body.visibility,
      before,
      after,
      delta,
      checks: {
        callsAdvanced: delta.calls >= ticks,
        paintsFlat: delta.paints === 0,
        renderFlat: Math.abs(delta.renderMs) < 0.05 && !!(before.renderPhases && after.renderPhases),
        skipsAdvanced: delta.skips > 0,
        guardClean: !!(body.guard && body.guard.tickErrors === 0),
        overlayZero: body.overlay === 0 && pre.overlay === 0,
        focusedAndVisible: !!(pre.focus && body.focus && pre.visibility === 'visible' && body.visibility === 'visible')
      },
      guard: body.guard,
      overlayBefore: pre.overlay,
      overlayAfter: body.overlay,
      status: pre.status,
      panelState: body.panelState,
      live: pre.live,
      file: null
    };
    result.file = rel(out);
    writeJson(out, result);
    process.stdout.write(JSON.stringify({
      file: result.file, version: result.version, delta, checks: result.checks,
      beforeCalls: before.calls, afterCalls: after.calls
    }, null, 2) + '\n');
  } finally { closeSession(session); }
}

// ------------------------------ W1 A2 ------------------------------

async function waitPanelReady(session) {
  await waitFor(session, '!!(window.__panel && window.__panel.mounted)', 8000, 'panel mount');
  await sleep(250);
  let cont = { found: false, text: null };
  const st = await evalValue(session, 'JSON.stringify(window.__panel.state ? window.__panel.state() : null)');
  const ps = st ? JSON.parse(st) : null;
  if (!ps || ps.phase !== 'running') {
    cont = await clickShadowButton(session, CONTINUE_LABELS);
    if (cont.found) await sleep(350);
  }
  return cont;
}

/** Clear only the test tab's own storm counter (3 auto-continues per 10 minutes,
 * sessionStorage autofish.reloads.v1); the panel's cap in panel.js is kept as is. Used before
 * A2 remounts and A3 candidate restores so earlier attempts do not stop the run later. */
async function clearStormKey(session) {
  return JSON.parse(await evalValue(session, `(() => {
    const key = 'autofish.reloads.v1';
    try {
      const s = window.sessionStorage;
      const raw = s ? s.getItem(key) : null;
      if (s) s.removeItem(key);
      return JSON.stringify({ key, hadValue: raw != null, cleared: !!(s && s.getItem(key) == null) });
    } catch (e) {
      return JSON.stringify({ key, hadValue: false, cleared: false, error: String(e && e.message || e) });
    }
  })()`));
}

async function remountPanel(session, panelSrc) {
  // Clear only the test tab's own storm counter before the remount; the panel's cap is unchanged.
  const storm = await clearStormKey(session);
  const before = JSON.parse(await evalValue(session, `JSON.stringify({
    catchCount: window.__fish && window.__fish.status ? window.__fish.status().catchCount : null,
    running: !!(window.__fish && window.__fish.status && window.__fish.status().running),
    paused: !!(window.__fish && window.__fish.status && window.__fish.status().paused),
    startedAt: window.__panel && window.__panel.state && window.__panel.state().startedAt || null
  })`));
  await evalValue(session, `(() => {
    const P = window.__panel;
    try { if (P && P.mounted && P.unmount) P.unmount(); } catch (e) {}
    document.querySelectorAll('#autofish-panel').forEach((n) => { try { n.remove(); } catch (e) {} });
    return true;
  })()`);
  await sleep(120);
  const t0 = Date.now();
  await evalValue(session, '(0,eval)(window.__panelSrc)');
  const cont = await waitPanelReady(session);
  const mountMs = Date.now() - t0;
  const after = JSON.parse(await evalValue(session, `JSON.stringify({
    mounted: !!(window.__panel && window.__panel.mounted),
    calls: window.__panel && window.__panel.tickPerf ? window.__panel.tickPerf().calls : null,
    running: !!(window.__fish && window.__fish.status && window.__fish.status().running),
    paused: !!(window.__fish && window.__fish.status && window.__fish.status().paused),
    catchCount: window.__fish && window.__fish.status ? window.__fish.status().catchCount : null,
    startedAt: window.__panel && window.__panel.state && window.__panel.state().startedAt || null,
    phase: window.__panel && window.__panel.state ? window.__panel.state().phase : null
  })`));
  return { before, mountMs, mounted: after.mounted, callsAtMount: after.calls, afterMountStatus: after,
    continued: cont.found, continueButton: cont.text, srcChars: panelSrc.length,
    stormCleared: storm.cleared === true, storm };
}

async function collectA2Window(session, opts) {
  const target = opts.ticks;
  const body = await evalJsonAsync(session, `
    const F = window.__fish, P = window.__panel;
    if (!F || !P || !P.mounted) throw new Error('panel/core not mounted');
    if (!P.tickPerf) throw new Error('panel.tickPerf is missing');
    const target = ${target};
    const startWall = new Date().toISOString();
    const startHr = performance.now();
    const mon = { pollCount: 0, focusFalsePolls: 0, focusLostDuring: 0, visibilityBadPolls: 0, events: [] };
    let lastFocus = true;
    const iv = setInterval(() => {
      mon.pollCount++;
      const f = document.hasFocus(), v = document.visibilityState;
      if (!f) {
        mon.focusFalsePolls++; mon.focusLostDuring++;
        if (lastFocus) mon.events.push({ atWall: new Date().toISOString(), calls: P.tickPerf().calls });
        lastFocus = false;
      } else lastFocus = true;
      if (v !== 'visible') mon.visibilityBadPolls++;
    }, 100);
    await new Promise((resolve, reject) => {
      const t0 = performance.now();
      const poll = () => {
        let tp;
        try { tp = P.tickPerf(); } catch (e) { return reject(e); }
        if (tp.calls >= target) return resolve();
        if (performance.now() - t0 > 35000) return reject(new Error('timeout waiting for tick calls ' + target));
        setTimeout(poll, 25);
      };
      poll();
    });
    clearInterval(iv);
    const tp = P.tickPerf();
    const status = F.status ? F.status() : null;
    const panelState = P.state ? P.state() : null;
    const guard = P.guard ? P.guard() : null;
    const exportDiag = (() => { try { return F.exportDiag ? F.exportDiag() : null; } catch (e) { return null; } })();
    const health = F.detectorHealth ? (() => { try { const h = F.detectorHealth(); return h ? { state: h.state || h.verdict || null, reason: h.reason || null, severity: h.severity || null } : null; } catch (e) { return { error: String(e && e.message || e) }; } })() : null;
    const live = (() => { try { return JSON.parse(localStorage.getItem('autofish.live')); } catch (e) { return null; } })();
    return JSON.stringify({
      wall: startWall, capturedAt: new Date().toISOString(),
      ticksElapsedMs: +(performance.now() - startHr).toFixed(1),
      version: F.version,
      viewport: { w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1 },
      focus: document.hasFocus(), visibility: document.visibilityState,
      guard, exportDiag, status, panelState, live, healthState: health,
      overlay: document.querySelectorAll('browseros-agent-overlay').length,
      canvases: Array.from(document.querySelectorAll('canvas')).map((c) => { const r = c.getBoundingClientRect(); return { w: c.width, h: c.height, cssW: +r.width.toFixed(1), cssH: +r.height.toFixed(1) }; }),
      tickPerf: tp,
      monitor: mon
    });
  `);
  return body;
}

async function cmdW1A2(args) {
  const build = readBuild();
  const date = args.date || todayUtc();
  const prefix = args.prefix || path.join('docs', 'perf', date + '-' + build.packageVersion);
  const panelPath = path.resolve(args.panel || path.join(ROOT, 'panel.js'));
  const panelSrc = fs.readFileSync(panelPath, 'utf8');
  const panelInfo = { path: rel(panelPath), bytes: Buffer.byteLength(panelSrc), sha256: sha256(Buffer.from(panelSrc, 'utf8')), chars: panelSrc.length };
  const wantW = args.view ? Number(String(args.view).split('x')[0]) : 1170;
  const wantH = args.view ? Number(String(args.view).split('x')[1]) : 874;
  const wantDpr = Number(args.dpr || 1);
  const ticks = Math.max(2, Number(args.ticks || 20));
  const windowsWanted = Math.max(1, Number(args.windows || 3));
  const maxRetries = Math.max(0, Number(args.retries || 2));
  const session = await openSession(args);
  let overrideApplied = false;
  let overlay = { before: 0, after: 0, installed: false };
  try {
    const base = await evalJsonAsync(session, SNAP_BODY);
    if (base.version !== build.packageVersion && !args.allowPanelMismatch) {
      throw new Error('page version ' + base.version + ' does not match package.json ' + build.packageVersion +
        '; A2 remounts local panel.js, so install the matching build or pass --allow-panel-mismatch only with a recorded reason');
    }
    if (args.view && (base.viewport.w !== wantW || base.viewport.h !== wantH || base.viewport.dpr !== wantDpr)) {
      if (!args.setViewport) {
        throw new Error('viewport is ' + base.viewport.w + 'x' + base.viewport.h + ' dpr ' + base.viewport.dpr +
          ', expected ' + wantW + 'x' + wantH + ' dpr ' + wantDpr + '; resize the window or pass --set-viewport (recorded in JSON)');
      }
      await session.cdp.send('Emulation.setDeviceMetricsOverride', {
        width: wantW, height: wantH, deviceScaleFactor: wantDpr, mobile: false
      }, session.sessionId);
      overrideApplied = true;
      await sleep(400);
    }
    if (args.front) await bringToFront(session);
    overlay = await ensureOverlayStrip(session);
    await evalValue(session, 'window.__panelSrc = ' + JSON.stringify(panelSrc) + '; true');
    /** @type {any[]} */
    const attempts = [];
    /** @type {any[]} */
    const accepted = [];
    for (let w = 1; w <= windowsWanted; w++) {
      for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
        if (args.front) await bringToFront(session);
        await sleep(250);
        const preFocus = await focusState(session);
        const remount = await remountPanel(session, panelSrc);
        await waitFor(session, '!!(window.__panel && window.__panel.tickPerf && window.__panel.tickPerf().calls >= 2)', 5000, 'first A2 ticks');
        const preDiag = JSON.parse(await evalValue(session, 'JSON.stringify({calls:window.__panel.tickPerf().calls, focus:document.hasFocus(), visibility:document.visibilityState})'));
        const diag = await clickPerfBox(session);
        const callsAtDiagOpen = await evalValue(session, 'window.__panel.tickPerf ? window.__panel.tickPerf().calls : null');
        /** @type {any} */
        let values = null;
        /** @type {any} */
        let error = null;
        try { values = await collectA2Window(session, { ticks }); }
        catch (e) { error = String(e && e.message || e); }
        const ui = await shadowProbe(session);
        /** @type {any} */
        let record;
        if (values) {
          values.ui = ui;
          attachPanelBanner(values);
          record = {
            attempt,
            harness: HARNESS,
            wall: values.wall,
            capturedAt: values.capturedAt,
            version: values.version,
            build: buildCompare(values.version, build),
            url: session.targetUrl,
            viewport: values.viewport,
            focus: values.focus,
            visibility: values.visibility,
            preFocus,
            guard: values.guard,
            exportDiag: values.exportDiag,
            status: values.status,
            panelState: values.panelState,
            banner: values.banner,
            inlinePrompt: values.inlinePrompt,
            controls: values.controls,
            live: values.live,
            healthState: values.healthState,
            overlay: values.overlay,
            overlayStrip: overlay,
            canvases: values.canvases,
            ticksElapsedMs: values.ticksElapsedMs,
            tickPerf: values.tickPerf,
            callsAtDiagOpen,
            openedAtCalls: preDiag.calls,
            preDiag,
            remount,
            panelSrc: panelInfo,
            panelSrcSha: { chars: panelSrc.length, sha: panelInfo.sha256 },
            diagClicked: diag.found ? 1 : 0,
            diagLineBefore: diag.found ? ('Diagnostics [' + (diag.before === 'true' ? 'expanded' : 'collapsed') + '] aria-expanded=' + diag.before) : null,
            diagLineAfter: diag.found ? ('Diagnostics [' + (diag.after === 'true' ? 'expanded' : 'collapsed') + '] aria-expanded=' + diag.after) : null,
            diagError: diag.found ? (diag.after === 'true' ? null : 'perfbox did not expand') : diag.error,
            before: remount.before,
            pollCount: values.monitor.pollCount,
            focusFalsePolls: values.monitor.focusFalsePolls,
            refocusCount: 0,
            focusLostDuring: values.monitor.focusLostDuring,
            visibilityBadPolls: values.monitor.visibilityBadPolls,
            refocusEvents: [],
            monitorEvents: values.monitor.events,
            ui
          };
        } else {
          record = { attempt, at: stamp(), error, remount, preFocus, diag, panelSrc: panelInfo };
        }
        /** @type {string[]} */
        const reasons = [];
        if (error) reasons.push('error:' + error);
        if (!values) reasons.push('no-window');
        if (values) {
          if (!remount.mounted) reasons.push('panel-not-mounted');
          if (!diag.found || diag.after !== 'true') reasons.push('diagnostics-not-expanded');
          if (values.tickPerf.calls !== ticks) reasons.push('calls-' + values.tickPerf.calls + '-not-' + ticks);
          if (!values.focus) reasons.push('focus-false-at-end');
          if (values.visibility !== 'visible') reasons.push('visibility-' + values.visibility);
          if (!preFocus.focus) reasons.push('focus-false-at-start');
          if (!preFocus.visibility || preFocus.visibility !== 'visible') reasons.push('visibility-start-' + preFocus.visibility);
          if (!preDiag.focus) reasons.push('focus-false-before-diagnostics');
          if (preDiag.visibility !== 'visible') reasons.push('visibility-before-diagnostics');
          if (!values.exportDiag || values.exportDiag.pipActive !== false) reasons.push('pip-not-off');
          if (values.monitor.focusFalsePolls > 0 || values.monitor.visibilityBadPolls > 0) reasons.push('focus-or-visibility-lost-during-window');
          if (!(values.guard && values.guard.tickErrors === 0)) reasons.push('tick-errors');
          if (values.overlay !== 0) reasons.push('overlay-' + values.overlay);
          if (values.viewport.w !== wantW || values.viewport.h !== wantH || values.viewport.dpr !== wantDpr) reasons.push('viewport-mismatch');
          if (!(values.status && values.status.running)) reasons.push('run-not-running');
          if (remount.afterMountStatus && remount.afterMountStatus.running !== true) reasons.push('remount-not-running');
        }
        const attemptRow = {
          window: w, attempt, accepted: reasons.length === 0, reasons,
          stormCleared: remount.stormCleared === true,
          wall: record.wall || null, calls: values && values.tickPerf.calls,
          p95: values && values.tickPerf.p95, focus: values && values.focus,
          visibility: values && values.visibility,
          focusFalsePolls: values && values.monitor.focusFalsePolls,
          tickErrors: values && values.guard && values.guard.tickErrors,
          overlay: values && values.overlay,
          diagExpanded: diag.found ? diag.after === 'true' : false,
          remountContinued: remount.continued, remountRunning: !!(remount.afterMountStatus && remount.afterMountStatus.running)
        };
        attempts.push(attemptRow);
        record.accepted = attemptRow.accepted;
        record.rejectionReasons = reasons;
        if (attemptRow.accepted) {
          const winFile = prefix + '-a2-tick-window-' + w + '.json';
          record.window = w;
          record.file = rel(winFile);
          writeJson(winFile, record);
          accepted.push(record);
          process.stdout.write('[w1-a2] window ' + w + '/' + windowsWanted + ' accepted: p95 ' + record.tickPerf.p95 +
            ' ms, worst ' + record.tickPerf.worst + ' ms, calls ' + record.tickPerf.calls +
            ', continued ' + remount.continued + '\n');
          break;
        }
        process.stdout.write('[w1-a2] window ' + w + ' attempt ' + attempt + ' rejected: ' + reasons.join(', ') + '\n');
        if (attempt === maxRetries + 1) {
          record.window = w;
          record.file = rel(prefix + '-a2-tick-window-' + w + '-failed.json');
          writeJson(prefix + '-a2-tick-window-' + w + '-failed.json', record);
        }
      }
    }
    const all = {
      harness: HARNESS,
      capturedAt: stamp(),
      item: 'W1-A2',
      note: args.note || null,
      version: build.packageVersion,
      build: buildCompare(build.packageVersion, build),
      url: session.targetUrl,
      requested: { windows: windowsWanted, ticks, viewport: { w: wantW, h: wantH, dpr: wantDpr }, retries: maxRetries },
      viewportOverride: overrideApplied,
      panelSrc: panelInfo,
      overlayStrip: overlay,
      attempts,
      windows: accepted,
      checks: {
        allWindowsAccepted: accepted.length === windowsWanted,
        allCalls20: accepted.length > 0 && accepted.every((r) => r.tickPerf.calls === ticks),
        allP95AtMost4: accepted.length > 0 && accepted.every((r) => r.tickPerf.p95 <= 4),
        allGuardZero: accepted.length > 0 && accepted.every((r) => r.guard && r.guard.tickErrors === 0),
        allOverlayZero: accepted.length > 0 && accepted.every((r) => r.overlay === 0),
        allFocused: accepted.length > 0 && accepted.every((r) => r.focus && r.preFocus.focus && r.focusFalsePolls === 0),
        allVisible: accepted.length > 0 && accepted.every((r) => r.visibility === 'visible' && r.visibilityBadPolls === 0),
        allDiagnosticsOpen: accepted.length > 0 && accepted.every((r) => r.diagLineAfter && r.diagLineAfter.includes('expanded') && r.diagLineAfter.includes('aria-expanded=true')),
        allPipOff: accepted.length > 0 && accepted.every((r) => r.exportDiag && r.exportDiag.pipActive === false),
        renderPhasesPresent: accepted.length > 0 && accepted.every((r) => r.tickPerf && r.tickPerf.renderPhases && Object.keys(r.tickPerf.renderPhases).length >= 8),
        allRemountsContinued: accepted.length > 0 && accepted.every((r) => r.remount && r.remount.afterMountStatus && r.remount.afterMountStatus.running === true)
      }
    };
    all.file = rel(prefix + '-a2-all.json');
    writeJson(prefix + '-a2-all.json', all);
    const retries = {
      harness: HARNESS, capturedAt: stamp(), item: 'W1-A2', prefix,
      attempts,
      acceptedWindows: accepted.map((r) => ({ window: r.window, file: r.file })),
      totalAttempts: attempts.length,
      rejectedAttempts: attempts.filter((a) => !a.accepted)
    };
    retries.file = rel(prefix + '-a2-retries.json');
    writeJson(prefix + '-a2-retries.json', retries);
    process.stdout.write(JSON.stringify({
      file: all.file, retries: retries.file, windows: accepted.map((r) => r.file),
      checks: all.checks, totalAttempts: attempts.length
    }, null, 2) + '\n');
    if (accepted.length !== windowsWanted) process.exitCode = 2;
  } finally {
    try { await cleanupOverlayStrip(session); } catch (e) {}
    if (overrideApplied) {
      try { await session.cdp.send('Emulation.clearDeviceMetricsOverride', {}, session.sessionId); } catch (e) {}
    }
    closeSession(session);
  }
}

// ------------------------------ W1 A3 ------------------------------

const A3_WINDOW_BODY = (seconds) => `
  const F = window.__fish;
  if (!F) throw new Error('window.__fish is missing');
  // Independent prompt truth for latency/missed-prompt measurement: the game's own visible
  // FishingManager CAST!/REEL! sprite, read from the live object graph (no canvas reads).
  let truthFm = null, truthLookupAt = 0;
  function findTruthFm() {
    if (truthFm && !truthFm.destroyed && truthFm.castUI) return truthFm;
    truthFm = null;
    if (F.fishingMgr && !F.fishingMgr.destroyed && F.fishingMgr.castUI) { truthFm = F.fishingMgr; return truthFm; }
    const nowMs = performance.now();
    if (nowMs < truthLookupAt) return null;
    truthLookupAt = nowMs + 1000;
    try {
      const body = document.body; if (!body) return null;
      let key = null; const ks = Object.keys(body);
      for (let i = 0; i < ks.length; i++) if (ks[i].indexOf('__reactFiber$') === 0) { key = ks[i]; break; }
      if (!key) return null;
      let root = body[key], up = 0;
      while (root && root.return && up++ < 100) root = root.return;
      const stack = root ? [root] : []; let n = 0, game = null;
      while (stack.length && !game && n++ < 5000) {
        const f = stack.pop();
        if (f.child) stack.push(f.child);
        if (f.sibling) stack.push(f.sibling);
        for (let h = f.memoizedState, j = 0; h && j < 40; h = h.next, j++) {
          const s = h.memoizedState;
          const o = s && typeof s === 'object' && s.current ? s.current : s;
          if (o && typeof o === 'object' && o.localPlayer) { game = o; break; }
        }
      }
      if (game && game.gameObjects) truthFm = game.gameObjects.find((o) => o && o.name === 'FishingManager') || null;
    } catch (e) { truthFm = null; }
    return truthFm;
  }
  function spriteVisible(root, re) {
    if (!root || !root.visible) return false;
    const stack = [root]; let n = 0;
    while (stack.length && n++ < 400) {
      const node = stack.pop();
      const tex = node.texture && (node.texture.label || (node.texture.textureCacheIds && node.texture.textureCacheIds[0]));
      if (re.test(String(tex || ''))) {
        let p = node;
        while (p) { if (!p.visible) return false; if (p === root) return true; p = p.parent; }
      }
      const kids = node.children;
      if (kids) for (let i = 0; i < kids.length; i++) stack.push(kids[i]);
    }
    return false;
  }
  function truthNow() {
    const fm = findTruthFm();
    if (!fm) return false;
    try {
      const c = fm.castUI && fm.castUI.container;
      if (c && c.visible && spriteVisible(c, /cast_button/i)) return true;
      const sp = fm.reelButton && fm.reelButton.sprite;
      if (sp && sp.visible) {
        let p = sp;
        while (p) { if (!p.visible) return false; p = p.parent; }
        const tex = sp.texture && (sp.texture.label || (sp.texture.textureCacheIds && sp.texture.textureCacheIds[0]));
        if (/reel_button/i.test(String(tex || ''))) return true;
      }
    } catch (e) {}
    return false;
  }
  const truth = { active: false, since: 0, episodes: 0, detected: 0, missed: 0, latencies: [], episodeDetected: false };
  function sampleTruth(at) {
    let vis = false;
    try { vis = truthNow(); } catch (e) { vis = false; }
    if (vis && !truth.active) { truth.active = true; truth.since = at; truth.episodes++; truth.episodeDetected = false; }
    else if (!vis && truth.active) { truth.active = false; if (!truth.episodeDetected) truth.missed++; }
    return vis;
  }
  const rows = ['findBubble', 'findCatch', 'lockDial', 'sample'];
  const orig = {}, acc = {};
  for (const key of rows) {
    if (typeof F[key] !== 'function') throw new Error('F.' + key + ' is missing');
    orig[key] = F[key];
    acc[key] = { calls: 0, ms: 0, worst: 0 };
    F[key] = function () {
      const t0 = performance.now();
      if (key === 'findBubble') sampleTruth(t0);
      try {
        const result = orig[key].apply(this, arguments);
        if (key === 'findBubble' && result && truth.active && !truth.episodeDetected) {
          truth.episodeDetected = true;
          truth.detected++;
          truth.latencies.push(Math.max(0, performance.now() - truth.since));
        }
        return result;
      }
      finally {
        const dt = performance.now() - t0;
        acc[key].calls++; acc[key].ms += dt;
        if (dt > acc[key].worst) acc[key].worst = dt;
      }
    };
  }
  const snapStart = F.perf ? F.perf() : null;
  const startWall = new Date().toISOString();
  const focusStart = { focus: document.hasFocus(), visibility: document.visibilityState };
  const t0 = performance.now();
  const gaps = [];
  let last = performance.now();
  let frames = 0, over33 = 0, over50 = 0, over120 = 0, rafId = 0;
  const tick = (now) => {
    const gap = now - last; last = now; frames++;
    gaps.push(gap);
    if (gaps.length > 1200) gaps.shift();
    if (gap > 33) over33++; if (gap > 50) over50++; if (gap > 120) over120++;
    sampleTruth(performance.now());
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
  await new Promise((resolve) => setTimeout(resolve, ${Math.round(seconds * 1000)}));
  cancelAnimationFrame(rafId);
  const secondsActual = (performance.now() - t0) / 1000;
  for (const key of rows) F[key] = orig[key];
  if (truth.active && !truth.episodeDetected) truth.missed++;
  truth.active = false;
  const truthLat = truth.latencies.slice().sort((a, b) => a - b);
  const truthPct = (p) => truthLat.length ? +truthLat[Math.min(truthLat.length - 1, Math.max(0, Math.ceil(truthLat.length * p) - 1))].toFixed(2) : null;
  const promptDetection = {
    method: 'game FishingManager CAST!/REEL! sprite visible vs first non-null findBubble return',
    episodes: truth.episodes,
    detected: truth.detected,
    missed: truth.missed,
    missedPromptRate: truth.episodes ? +(truth.missed / truth.episodes).toFixed(4) : null,
    latencyMs: { samples: truthLat.length, p50: truthPct(0.5), p95: truthPct(0.95), worst: truthLat.length ? +truthLat[truthLat.length - 1].toFixed(2) : null },
    latencySamplesMs: truth.latencies.map((v) => +v.toFixed(2)),
  };
  const sorted = gaps.slice().sort((a, b) => a - b);
  const pct = (p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))] : 0;
  const table = {};
  for (const key of rows) {
    const a = acc[key];
    table[key] = {
      calls: a.calls, ms: +a.ms.toFixed(2), callsPerSec: +(a.calls / secondsActual).toFixed(2),
      msPerCall: +(a.calls ? a.ms / a.calls : 0).toFixed(4),
      msPerSec: +(a.ms / secondsActual).toFixed(2),
      share: +(a.ms / (secondsActual * 1000)).toFixed(4), worstMs: +a.worst.toFixed(3)
    };
  }
  const perfAfter = F.perf ? F.perf() : null;
  const st = F.status ? F.status() : null;
  const ps = window.__panel && window.__panel.state ? window.__panel.state() : null;
  const guard = window.__panel && window.__panel.guard ? window.__panel.guard() : null;
  const exportDiag = (() => { try { return F.exportDiag ? F.exportDiag() : null; } catch (e) { return null; } })();
  // v3.9.93 has no F.exportDiag; the mounted panel's pipActive() stays valid across core injection.
  const panelPipActive = (() => {
    try {
      const P = window.__panel;
      return P && typeof P.pipActive === 'function' ? !!P.pipActive() : null;
    } catch (e) { return null; }
  })();
  const live = (() => { try { return JSON.parse(localStorage.getItem('autofish.live')); } catch (e) { return null; } })();
  const pickPerf = (p) => p ? {
    snapshot: p.snapshot, snapshotPhases: p.snapshotPhases, readback: p.readback, bubbleScan: p.bubbleScan, rates: p.rates,
    lockPhases: p.lockPhases, scanCompiled: p.scanCompiled, uptimeMs: p.uptimeMs,
    fps: p.fps, p50: p.p50, p95: p.p95, worst: p.worst
  } : null;
  const beforeP = pickPerf(snapStart), afterP = pickPerf(perfAfter);
  const snapCounters = (p) => !!(p && p.snapshot && typeof p.snapshot.cacheHits === 'number' && typeof p.snapshot.realReads === 'number');
  const deltaSnap = snapCounters(beforeP) && snapCounters(afterP) ? {
    cacheHits: afterP.snapshot.cacheHits - beforeP.snapshot.cacheHits,
    realReads: afterP.snapshot.realReads - beforeP.snapshot.realReads
  } : null;
  const numDelta = (a, b, key) => (a && b && typeof a[key] === 'number' && typeof b[key] === 'number') ? b[key] - a[key] : null;
  const deltaScan = beforeP && afterP && beforeP.bubbleScan && afterP.bubbleScan ? {
    finds: (afterP.bubbleScan.finds || 0) - (beforeP.bubbleScan.finds || 0),
    snapshotCalls: (afterP.bubbleScan.snapshotCalls || 0) - (beforeP.bubbleScan.snapshotCalls || 0),
    throttleExits: numDelta(beforeP.bubbleScan, afterP.bubbleScan, 'throttleExits'),
    pixelReuse: numDelta(beforeP.bubbleScan, afterP.bubbleScan, 'pixelReuse'),
    checkedScans: numDelta(beforeP.bubbleScan, afterP.bubbleScan, 'checkedScans'),
    altProbes: numDelta(beforeP.bubbleScan, afterP.bubbleScan, 'altProbes'),
    altDenseRejects: numDelta(beforeP.bubbleScan, afterP.bubbleScan, 'altDenseRejects'),
    gateHits: numDelta(beforeP.bubbleScan, afterP.bubbleScan, 'gateHits'),
    boxMisses: numDelta(beforeP.bubbleScan, afterP.bubbleScan, 'boxMisses'),
    reasons: Object.fromEntries(Object.keys(afterP.bubbleScan.reasons || {}).map((k) => [k, (afterP.bubbleScan.reasons[k] || 0) - ((beforeP.bubbleScan.reasons || {})[k] || 0)])),
    cacheHits: deltaSnap ? deltaSnap.cacheHits : null,
    realReads: deltaSnap ? deltaSnap.realReads : null
  } : null;
  const deltaReadback = beforeP && afterP && beforeP.readback && afterP.readback ? {
    calls: numDelta(beforeP.readback, afterP.readback, 'calls'),
    gl: numDelta(beforeP.readback, afterP.readback, 'gl'),
    canvas2d: numDelta(beforeP.readback, afterP.readback, 'canvas2d'),
  } : null;
  const pixelReadbacksPerSec = {
    fullRes: deltaReadback && deltaReadback.calls != null ? +(deltaReadback.calls / secondsActual).toFixed(2) : null,
    snapshot: deltaSnap && deltaSnap.realReads != null ? +(deltaSnap.realReads / secondsActual).toFixed(2) : null,
    total: deltaReadback && deltaReadback.calls != null && deltaSnap && deltaSnap.realReads != null
      ? +((deltaReadback.calls + deltaSnap.realReads) / secondsActual).toFixed(2) : null,
  };
  return JSON.stringify({
    wall: startWall, capturedAt: new Date().toISOString(), seconds: +secondsActual.toFixed(3),
    version: F.version,
    viewport: { w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1 },
    preFocus: focusStart, focus: document.hasFocus(), visibility: document.visibilityState,
    table,
    raf: { frames, fps: +(frames / secondsActual).toFixed(2), p50: +pct(0.5).toFixed(2), p95: +pct(0.95).toFixed(2), worst: +Math.max(0, ...gaps).toFixed(2), over33, over50, over120 },
    perfBefore: beforeP, perfAfter: afterP,
    snapshot: afterP && afterP.snapshot || null, snapshotPhases: afterP && afterP.snapshotPhases || null,
    readback: afterP && afterP.readback || null, bubbleScan: afterP && afterP.bubbleScan || null,
    snapshotDelta: deltaSnap, bubbleScanDelta: deltaScan, readbackDelta: deltaReadback,
    pixelReadbacksPerSec, promptDetection, perfRates: afterP && afterP.rates || null,
    status: st, panelState: ps, guard, exportDiag, panelPipActive, live,
    overlay: document.querySelectorAll('browseros-agent-overlay').length,
    canvases: Array.from(document.querySelectorAll('canvas')).map((c) => { const r = c.getBoundingClientRect(); return { w: c.width, h: c.height, cssW: +r.width.toFixed(1), cssH: +r.height.toFixed(1) }; })
  });
`;

/** Sum of the windowed snapshot phases in ms, or null when a phase counter is absent. */
function snapshotPhasesTotalMs(perf) {
  const sp = perf && perf.snapshotPhases;
  if (!sp) return null;
  let total = 0;
  for (const key of ['draw', 'upload', 'read', 'compare']) {
    const ms = sp[key] && sp[key].ms;
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
    total += ms;
  }
  return total;
}

/** Per-window Option B metrics: 20 s table ms/s and the snapshotPhases delta ms/s. */
function a3WindowMetrics(win) {
  const seconds = Number(win && win.seconds);
  const okSec = Number.isFinite(seconds) && seconds > 0;
  const fb = win && win.table && win.table.findBubble;
  const fbMs = fb && typeof fb.ms === 'number' && Number.isFinite(fb.ms) ? fb.ms : null;
  const findBubbleMsPerSec = okSec && fbMs != null ? round(fbMs / seconds, 2) : null;
  const before = snapshotPhasesTotalMs(win && win.perfBefore);
  const after = snapshotPhasesTotalMs(win && win.perfAfter);
  const snapshotPhasesDeltaMs = okSec && before != null && after != null ? round(after - before, 2) : null;
  const snapshotMsPerSec = okSec && snapshotPhasesDeltaMs != null ? round(snapshotPhasesDeltaMs / seconds, 2) : null;
  return { seconds: okSec ? seconds : null, findBubbleMsPerSec, snapshotMsPerSec, snapshotPhasesDeltaMs };
}

function a3Percentile(sorted, p) {
  if (!sorted.length) return null;
  return +sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))].toFixed(2);
}

/** Pooled prompt detection across accepted windows; latency p95 comes from raw per-episode samples. */
function poolPromptDetection(windows) {
  let episodes = 0, detected = 0, missed = 0;
  const lat = [];
  let complete = true;
  for (const w of windows || []) {
    const pd = w && w.promptDetection;
    if (!pd) { complete = false; continue; }
    episodes += Number(pd.episodes) || 0;
    detected += Number(pd.detected) || 0;
    missed += Number(pd.missed) || 0;
    if (Array.isArray(pd.latencySamplesMs)) {
      for (const v of pd.latencySamplesMs) if (typeof v === 'number' && Number.isFinite(v)) lat.push(v);
    }
  }
  const sorted = lat.slice().sort((a, b) => a - b);
  return {
    method: 'pooled over accepted windows (game CAST!/REEL! sprite vs first non-null findBubble return)',
    complete,
    episodes, detected, missed,
    missedPromptRate: episodes ? round(missed / episodes, 4) : null,
    latencyMs: {
      samples: sorted.length,
      p50: a3Percentile(sorted, 0.5),
      p95: a3Percentile(sorted, 0.95),
      worst: sorted.length ? +sorted[sorted.length - 1].toFixed(2) : null
    }
  };
}

function sumA3Delta(windows, key) {
  const rows = (windows || []).map((w) => w && w[key]);
  if (!rows.length || rows.some((r) => !r)) return null;
  const out = {};
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  for (const k of keys) {
    if (k === 'reasons') {
      const reasons = {};
      const rkeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r.reasons || {}))));
      for (const rk of rkeys) reasons[rk] = rows.reduce((s, r) => s + (Number(r.reasons && r.reasons[rk]) || 0), 0);
      out.reasons = reasons;
    } else if (rows.every((r) => typeof r[k] === 'number')) {
      out[k] = rows.reduce((s, r) => s + r[k], 0);
    }
  }
  return out;
}

/** Pooled Option B metrics for one side across its accepted windows. */
function poolA3Side(windows) {
  const list = (windows || []).filter(Boolean);
  const n = list.length;
  const seconds = round(list.reduce((s, w) => s + (Number(w.seconds) > 0 ? Number(w.seconds) : 0), 0), 3);
  const fbMs = list.reduce((s, w) => s + (Number(w.table && w.table.findBubble && w.table.findBubble.ms) || 0), 0);
  const fbCalls = list.reduce((s, w) => s + (Number(w.table && w.table.findBubble && w.table.findBubble.calls) || 0), 0);
  const lockMs = list.reduce((s, w) => s + (Number(w.table && w.table.lockDial && w.table.lockDial.ms) || 0), 0);
  const metrics = list.map((w) => a3WindowMetrics(w));
  const snapDelta = n && metrics.every((m) => m.snapshotPhasesDeltaMs != null) ? metrics.reduce((s, m) => s + m.snapshotPhasesDeltaMs, 0) : null;
  const readbackCalls = n && list.every((w) => w.readbackDelta && typeof w.readbackDelta.calls === 'number') ? list.reduce((s, w) => s + w.readbackDelta.calls, 0) : null;
  const realReads = n && list.every((w) => w.snapshotDelta && typeof w.snapshotDelta.realReads === 'number') ? list.reduce((s, w) => s + w.snapshotDelta.realReads, 0) : null;
  const scanRealReads = n && list.every((w) => w.bubbleScanDelta && typeof w.bubbleScanDelta.realReads === 'number') ? list.reduce((s, w) => s + w.bubbleScanDelta.realReads, 0) : null;
  const fullRes = readbackCalls != null && seconds > 0 ? round(readbackCalls / seconds, 2) : null;
  const snapshotReads = realReads != null && seconds > 0 ? round(realReads / seconds, 2) : null;
  const bubbleScanReads = scanRealReads != null && seconds > 0 ? round(scanRealReads / seconds, 2) : null;
  return {
    windows: n,
    seconds,
    findBubbleMsPerSec: seconds > 0 ? round(fbMs / seconds, 2) : null,
    findBubbleMs: round(fbMs, 2),
    findBubbleCalls: fbCalls,
    findBubbleCallsPerSec: seconds > 0 ? round(fbCalls / seconds, 2) : null,
    findBubbleMsPerCall: fbCalls > 0 ? round(fbMs / fbCalls, 4) : null,
    snapshotMsPerSec: snapDelta != null && seconds > 0 ? round(snapDelta / seconds, 2) : null,
    snapshotPhasesDeltaMs: snapDelta != null ? round(snapDelta, 2) : null,
    lockDialMsPerSec: seconds > 0 ? round(lockMs / seconds, 2) : null,
    pixelReadbacksPerSec: {
      fullRes,
      snapshot: snapshotReads,
      total: fullRes != null && snapshotReads != null ? round(fullRes + snapshotReads, 2) : null
    },
    bubbleScanRealReadsPerSec: bubbleScanReads,
    promptDetection: poolPromptDetection(list)
  };
}

function a3LowerPct(cand, ctrl) {
  return typeof cand === 'number' && typeof ctrl === 'number' && ctrl > 0 ? round((1 - cand / ctrl) * 100, 2) : null;
}

/** Option B gate checks over the pooled sides (C1-C4; C5 is the 60 s profile). */
function a3GateChecks(cand, ctrl, opts = {}) {
  // Option B floors: at least 2 accepted windows and 3 prompt episodes per side.
  const minWindows = Math.max(2, Number(opts.minWindows || 2) || 2);
  const minEpisodes = Math.max(3, Number(opts.minEpisodes || 3) || 3);
  const fbLowerPct = a3LowerPct(cand.findBubbleMsPerSec, ctrl.findBubbleMsPerSec);
  const snapLowerPct = a3LowerPct(cand.snapshotMsPerSec, ctrl.snapshotMsPerSec);
  const msPerCallLowerPct = a3LowerPct(cand.findBubbleMsPerCall, ctrl.findBubbleMsPerCall);
  const cpd = cand.promptDetection || {};
  const kpd = ctrl.promptDetection || {};
  const qualityDemonstrated = !!(cpd.complete && kpd.complete && cpd.episodes >= minEpisodes && kpd.episodes >= minEpisodes);
  const promptParity = !!(qualityDemonstrated &&
    cpd.missedPromptRate != null && kpd.missedPromptRate != null &&
    cpd.latencyMs && kpd.latencyMs && cpd.latencyMs.p95 != null && kpd.latencyMs.p95 != null &&
    cpd.missedPromptRate <= kpd.missedPromptRate + 0.02 &&
    cpd.latencyMs.p95 <= kpd.latencyMs.p95 + 90);
  const readbacksNotHigher = !!(cand.pixelReadbacksPerSec.fullRes != null && ctrl.pixelReadbacksPerSec.fullRes != null &&
    cand.pixelReadbacksPerSec.fullRes <= ctrl.pixelReadbacksPerSec.fullRes);
  const lockDialWithin20 = !!(cand.lockDialMsPerSec != null && ctrl.lockDialMsPerSec != null && ctrl.lockDialMsPerSec > 0 &&
    cand.lockDialMsPerSec >= ctrl.lockDialMsPerSec * 0.8 && cand.lockDialMsPerSec <= ctrl.lockDialMsPerSec * 1.2);
  return {
    gateLower40: msPerCallLowerPct != null && msPerCallLowerPct >= 40,
    gateFindBubbleMsPerSec40: fbLowerPct != null && fbLowerPct >= 40,
    gateSnapshotMsPerSec40: snapLowerPct != null && snapLowerPct >= 40,
    gateReadbacksNotHigher: readbacksNotHigher,
    gatePromptParity: promptParity,
    gateQualityDemonstrated: qualityDemonstrated,
    gateMinWindowsPerSide: (cand.windows || 0) >= minWindows && (ctrl.windows || 0) >= minWindows,
    gateLockDialWithin20: lockDialWithin20
  };
}

/** PiP is off when no probe reports it on and the panel probe (or exportDiag fallback) says off. */
function a3PipOff(win) {
  if (!win) return false;
  if (win.panelPipActive === true) return false;
  if (win.exportDiag && win.exportDiag.pipActive === true) return false;
  if (win.panelPipActive === false) return true;
  return !!(win.exportDiag && win.exportDiag.pipActive === false);
}

/** Rejection reasons for one A3 window; empty means accepted. */
function a3WindowRejectReasons(win, opts) {
  const reasons = [];
  if (!win) return ['no-window'];
  if (win.version !== opts.expectedVersion) reasons.push('version-' + win.version + '-not-' + opts.expectedVersion);
  const pre = win.preFocus || {};
  if (pre.focus !== true) reasons.push('focus-false-at-start');
  if (pre.visibility !== 'visible') reasons.push('visibility-' + pre.visibility + '-at-start');
  if (win.focus !== true) reasons.push('focus-false-at-end');
  if (win.visibility !== 'visible') reasons.push('visibility-' + win.visibility + '-at-end');
  const fm = win.focusMonitor || {};
  if ((fm.focusFalsePolls || 0) > 0 || (fm.visibilityBadPolls || 0) > 0) reasons.push('focus-or-visibility-lost-during-window');
  if (!a3PipOff(win)) reasons.push('pip-not-off');
  if (!(win.guard && win.guard.tickErrors === 0)) reasons.push('tick-errors');
  if (win.overlay !== 0) reasons.push('overlay-' + win.overlay);
  if (!(win.status && win.status.running)) reasons.push('run-not-running');
  if (win.status && win.status.paused) reasons.push('run-paused');
  if (opts.viewport && !(win.viewport && win.viewport.w === opts.viewport.w && win.viewport.h === opts.viewport.h && win.viewport.dpr === opts.viewport.dpr)) reasons.push('viewport-mismatch');
  if (opts.liveStartAt != null) {
    if (!(win.live && win.live.startedAt === opts.liveStartAt)) reasons.push('live-run-changed');
  } else if (!(win.live && win.live.startedAt != null)) {
    reasons.push('live-run-missing');
  }
  if (!(win.table && win.table.findBubble && typeof win.table.findBubble.ms === 'number')) reasons.push('missing-findBubble-table');
  const metrics = a3WindowMetrics(win);
  if (metrics.seconds == null) reasons.push('missing-seconds');
  if (metrics.snapshotMsPerSec == null) reasons.push('missing-snapshot-phases');
  return reasons;
}

async function runMonitoredWindow(session, seconds) {
  /** @type {any} */
  const state = { done: false, refocusCount: 0, focusFalsePolls: 0, visibilityBadPolls: 0, events: [] };
  /** @type {any} */
  let failure = null;
  // Catch the rejection inside then: a failed window must not surface as an unhandled rejection
  // while the focus monitor sleeps, or the caller could never restore the candidate.
  const promise = evalJsonAsync(session, A3_WINDOW_BODY(seconds)).then((values) => {
    state.done = true;
    return values;
  }, (e) => {
    state.done = true;
    failure = e;
    return null;
  });
  while (!state.done) {
    await sleep(150);
    if (state.done) break;
    try {
      const f = await focusState(session);
      if (!f.focus) {
        state.focusFalsePolls++;
        const ev = { atWall: stamp(), restored: false };
        await session.cdp.send('Page.bringToFront', {}, session.sessionId);
        await sleep(120);
        const after = await focusState(session);
        ev.restored = !!after.focus;
        state.refocusCount++;
        state.events.push(ev);
      }
      if (f.visibility !== 'visible') state.visibilityBadPolls++;
    } catch (e) { /* window may have just ended */ }
  }
  const values = await promise;
  if (failure) throw failure;
  return Object.assign(values, {
    focusMonitor: {
      refocusCount: state.refocusCount,
      focusFalsePolls: state.focusFalsePolls,
      visibilityBadPolls: state.visibilityBadPolls,
      refocusEvents: state.events
    }
  });
}

function gitShow(refPath) {
  return execFileSync('git', ['show', refPath], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

const CONTROL_FILES = [
  'src/diagnostics.js', 'src/ledger.js', 'src/vision.js', 'src/timing.js',
  'src/loop.js', 'src/missions.js', 'src/gift.js', 'src/trophystar.js', 'autofish.js'
];

/** Reproducible v3.9.93 control core from the git tag, matching the 3.9.120 A3 control. */
function buildControlCore(tag) {
  const version = String(tag).replace(/^v/, '');
  const parts = CONTROL_FILES.map((f) => gitShow(tag + ':' + f));
  const marker = "const F = { version: 'dev' }";
  const last = parts.length - 1;
  if (parts[last].indexOf(marker) < 0) throw new Error(tag + ':autofish.js no longer has ' + marker);
  parts[last] = parts[last].replace(marker, "const F = { version: '" + version + "' }");
  const source = parts.join('\n');
  const buf = Buffer.from(source, 'utf8');
  const modules = {};
  CONTROL_FILES.forEach((f, i) => {
    const b = Buffer.from(parts[i], 'utf8');
    modules[f] = { bytes: b.length, sha256: sha256(b) };
  });
  return { source, info: { tag, version, bytes: buf.length, sha256: sha256(buf), modules } };
}

/** Replace only the core; the current panel stays mounted and keeps its guard/UI state. */
async function injectControlCore(session, source, expectedVersion) {
  const liveBefore = JSON.parse(await evalValue(session, "JSON.stringify((()=>{try{return JSON.parse(localStorage.getItem('autofish.live'))}catch(e){return null}})())"));
  const res = await session.cdp.send('Runtime.evaluate', {
    expression: source, returnByValue: false, awaitPromise: false, userGesture: false
  }, session.sessionId);
  if (res.exceptionDetails) {
    const ex = res.exceptionDetails.exception;
    throw new Error('control core injection failed: ' + firstLine((ex && (ex.description || ex.value)) || res.exceptionDetails.text));
  }
  await waitFor(session, '!!(window.__fish && window.__fish.version === ' + JSON.stringify(expectedVersion) + ')', 8000, 'control core install');
  await sleep(120);
  const start = JSON.parse(await evalValue(session, `JSON.stringify((() => {
    const F = window.__fish, P = window.__panel;
    const before = { running: !!F.running, paused: !!F.paused, catchCount: F.status ? F.status().catchCount : null };
    if (!F.running && typeof F.start === 'function') F.start();
    return { before, started: { running: !!F.running, paused: !!F.paused, catchCount: F.status ? F.status().catchCount : null },
      panelMounted: !!(P && P.mounted), panelPhase: P && P.state ? P.state().phase : null };
  })())`));
  await waitFor(session, '!!(window.__fish && window.__fish.status && window.__fish.status().running)', 5000, 'control core running');
  await sleep(600);
  const after = JSON.parse(await evalValue(session, `JSON.stringify({
    version: window.__fish.version,
    running: !!(window.__fish.status && window.__fish.status().running),
    paused: !!(window.__fish.status && window.__fish.status().paused),
    catchCount: window.__fish.status ? window.__fish.status().catchCount : null,
    panelMounted: !!(window.__panel && window.__panel.mounted),
    panelState: window.__panel && window.__panel.state ? window.__panel.state() : null,
    live: (() => { try { return JSON.parse(localStorage.getItem('autofish.live')); } catch (e) { return null; } })(),
    guard: window.__panel && window.__panel.guard ? window.__panel.guard() : null
  })`));
  return { before: start.before, start, after, liveBefore, continueButton: null, mountMs: null };
}

async function injectDist(session, source, expectedVersion) {
  const beforeLive = JSON.parse(await evalValue(session, "JSON.stringify((()=>{try{return JSON.parse(localStorage.getItem('autofish.live'))}catch(e){return null}})())"));
  await evalValue(session, `(() => {
    const P = window.__panel;
    try { if (P && P.mounted && P.unmount) P.unmount(); } catch (e) {}
    document.querySelectorAll('#autofish-panel, #autofish-chip').forEach((n) => { try { n.remove(); } catch (e) {} });
    try { delete window.__panel; } catch (e) { window.__panel = undefined; }
    try { delete window.__autofishInstalled; } catch (e) { window.__autofishInstalled = false; }
    try { delete window.__panelSrc; } catch (e) {}
    return true;
  })()`);
  await sleep(150);
  const t0 = Date.now();
  const res = await session.cdp.send('Runtime.evaluate', {
    expression: source, returnByValue: false, awaitPromise: false, userGesture: false
  }, session.sessionId);
  if (res.exceptionDetails) {
    const ex = res.exceptionDetails.exception;
    throw new Error('build injection failed: ' + firstLine((ex && (ex.description || ex.value)) || res.exceptionDetails.text));
  }
  await waitFor(session, '!!(window.__fish && window.__panel && window.__panel.mounted)', 12000, 'injected build mount');
  const version = await evalValue(session, 'window.__fish ? window.__fish.version : null');
  if (expectedVersion && version !== expectedVersion) throw new Error('injected version ' + version + ' != ' + expectedVersion);
  await sleep(300);
  const cont = await clickShadowButton(session, CONTINUE_LABELS);
  const runWaitStart = Date.now();
  while (Date.now() - runWaitStart < 6000) {
    const ok = await evalValue(session, '!!(window.__fish && window.__fish.status && window.__fish.status().running)');
    if (ok) break;
    if (!cont.found && Date.now() - runWaitStart > 1200) {
      const again = await clickShadowButton(session, CONTINUE_LABELS);
      if (again.found) cont.found = true;
    }
    await sleep(150);
  }
  const after = JSON.parse(await evalValue(session, `JSON.stringify({
    version: window.__fish.version,
    mounted: !!(window.__panel && window.__panel.mounted),
    running: !!(window.__fish.status && window.__fish.status().running),
    paused: !!(window.__fish.status && window.__fish.status().paused),
    startedAt: window.__panel.state ? window.__panel.state().startedAt : null,
    live: (() => { try { return JSON.parse(localStorage.getItem('autofish.live')); } catch (e) { return null; } })(),
    status: window.__fish.status ? window.__fish.status() : null,
    panelState: window.__panel.state ? window.__panel.state() : null,
    guard: window.__panel.guard ? window.__panel.guard() : null
  })`));
  return { beforeLive, after, mountMs: Date.now() - t0, continued: cont.found, continueButton: cont.text };
}

async function summarizeProfile(profile, meta) {
  const nodes = new Map();
  for (const n of profile.nodes || []) nodes.set(n.id, n);
  const self = new Map();
  const samples = Array.isArray(profile.samples) ? profile.samples : [];
  const deltas = Array.isArray(profile.timeDeltas) ? profile.timeDeltas : [];
  let totalUs = 0;
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i];
    const dt = Number(deltas[i] || 0);
    if (dt > 0) totalUs += dt;
    const node = nodes.get(id);
    if (!node) continue;
    const cf = node.callFrame || {};
    const key = (cf.functionName || '(anonymous)') + ' @ ' + (cf.url || '(no-url)');
    let row = self.get(key);
    if (!row) {
      row = { label: key, functionName: cf.functionName || '(anonymous)', url: cf.url || '(no-url)', selfMs: 0, selfSamples: 0 };
      self.set(key, row);
    }
    row.selfMs += dt / 1000;
    row.selfSamples++;
  }
  const rawAll = Array.from(self.values()).sort((a, b) => b.selfMs - a.selfMs);
  const all = rawAll.map((r) => Object.assign({}, r, { selfMs: round(r.selfMs, 2) }));
  const totalSelfMs = round(totalUs / 1000, 3);
  const detectorRaw = rawAll.filter((r) => DETECTOR_NAMES.has(r.functionName));
  const detectorReSelfMs = round(detectorRaw.reduce((n, r) => n + r.selfMs, 0), 2);
  const detectorRows = detectorRaw.map((r) => Object.assign({}, r, { selfMs: round(r.selfMs, 2) }));
  const userscriptRows = all.filter((r) => /userscript|chrome-extension|AutoFish/i.test(r.url));
  const urlMap = new Map();
  for (const r of rawAll) urlMap.set(r.url, (urlMap.get(r.url) || 0) + r.selfMs);
  const urls = Array.from(urlMap.entries()).map(([url, ms]) => ({ url, selfMs: round(ms, 2), share: totalSelfMs ? round(ms / totalSelfMs, 4) : 0 }))
    .sort((a, b) => b.selfMs - a.selfMs).slice(0, 15);
  const profileMs = round(((Number(profile.endTime || 0) - Number(profile.startTime || 0)) / 1000), 2);
  return {
    harness: HARNESS,
    capturedAt: meta.capturedAt,
    item: 'W1-A3-profile-' + meta.requestedSeconds + 's',
    version: meta.version,
    build: meta.build,
    url: meta.url,
    userAgent: meta.userAgent,
    viewport: meta.viewport,
    dpr: meta.viewport && meta.viewport.dpr,
    profileSecondsRequested: meta.requestedSeconds,
    profileDurationMs: profileMs,
    elapsedWallMs: meta.elapsedWallMs,
    samplingIntervalUs: 1000,
    samples: samples.length,
    totalSelfMs,
    profileStartTime: profile.startTime,
    profileEndTime: profile.endTime,
    detectorNames: Array.from(DETECTOR_NAMES),
    detectorReSelfMs,
    detectorReShareOfSamples: totalSelfMs ? round(detectorReSelfMs / totalSelfMs, 4) : 0,
    detectorBudgetShare: 0.15,
    withinDetectorBudget15: totalSelfMs ? (detectorReSelfMs / totalSelfMs) <= 0.15 : false,
    detectorFunctions: detectorRows.slice(0, 30),
    userscriptFunctions: userscriptRows.slice(0, 30),
    urls,
    topFunctions: all.slice(0, 25),
    pre: meta.pre,
    post: meta.post,
    focusCheck: meta.focusCheck,
    rawProfileFile: meta.rawProfileFile,
    rawProfileBytes: meta.rawProfileBytes,
    focusGapsZero: !!meta.focusCheck && meta.focusCheck.focusFalsePolls === 0,
    clean: !!(meta.focusCheck && meta.focusCheck.before && meta.focusCheck.after &&
      meta.focusCheck.visibilityBefore === 'visible' && meta.focusCheck.visibilityAfter === 'visible' &&
      meta.focusCheck.focusFalsePolls === 0 && meta.focusCheck.visibilityBadPolls === 0 &&
      meta.focusCheck.startFocusOk && meta.focusCheck.endFocusOk),
    file: null
  };
}

async function runProfile(session, args, prefix, version, build) {
  if (args.front) await bringToFront(session);
  await sleep(500);
  const seconds = Math.max(5, Number(args.profileSeconds || 60));
  const preSnap = await captureSnapshot(session, { ax: false });
  const before = await focusState(session);
  const startFocusOk = !!before.focus;
  let refocusCount = 0, focusFalsePolls = 0, visibilityBadPolls = 0;
  const events = [];
  const profiler = session.cdp;
  await profiler.send('Profiler.enable', {}, session.sessionId);
  await profiler.send('Profiler.setSamplingInterval', { interval: 1000 }, session.sessionId);
  const startedAt = stamp();
  await profiler.send('Profiler.start', {}, session.sessionId);
  const t0 = Date.now();
  const timer = setInterval(() => {}, 1000);
  try {
    while (Date.now() - t0 < seconds * 1000) {
      await sleep(200);
      try {
        const f = await focusState(session);
        if (!f.focus) {
          focusFalsePolls++;
          const ev = { atWall: stamp(), elapsedMs: Date.now() - t0, restored: false };
          await profiler.send('Page.bringToFront', {}, session.sessionId);
          await sleep(120);
          const after = await focusState(session);
          ev.restored = !!after.focus;
          refocusCount++;
          events.push(ev);
        }
        if (f.visibility !== 'visible') visibilityBadPolls++;
      } catch (e) {}
    }
  } finally { clearInterval(timer); }
  const elapsedWallMs = Date.now() - t0;
  const stopped = await profiler.send('Profiler.stop', {}, session.sessionId);
  const profile = stopped.profile;
  await profiler.send('Profiler.disable', {}, session.sessionId).catch(() => {});
  const after = await focusState(session);
  const endFocusOk = !!after.focus;
  if (!after.focus) {
    focusFalsePolls++;
    events.push({ atWall: stamp(), elapsedMs: elapsedWallMs, restored: false, atEnd: true });
  }
  const postSnap = await captureSnapshot(session, { ax: false });
  const rawProfilePath = prefix + '-a3-profile-raw.json';
  const rawFile = rel(rawProfilePath);
  writeJson(rawProfilePath, {
    harness: HARNESS, capturedAt: stamp(), version, focusCheck: { before, after, refocusCount, focusFalsePolls }, profile
  });
  const focusCheck = {
    before, after,
    visibilityBefore: before.visibility, visibilityAfter: after.visibility,
    startFocusOk, endFocusOk,
    refocusCount, focusFalsePolls, visibilityBadPolls,
    refocusEvents: events
  };
  const pick = (s) => ({
    at: s.capturedAt, version: s.version, focus: s.focus, visibility: s.visibility,
    status: s.status, panelState: s.panelState, guard: s.guard, exportDiag: s.exportDiag, live: s.live,
    perf: s.perf, healthState: s.healthState
  });
  const summary = await summarizeProfile(profile, {
    capturedAt: stamp(), version, build, url: session.targetUrl, userAgent: postSnap.userAgent,
    viewport: postSnap.viewport, requestedSeconds: seconds, elapsedWallMs,
    pre: pick(preSnap), post: pick(postSnap), focusCheck,
    rawProfileFile: rawFile, rawProfileBytes: JSON.stringify(profile).length
  });
  summary.startedAt = startedAt;
  // Keep the full pre/post snapshot out of the raw profile JSON but keep the reviewable summary.
  const summaryPath = prefix + '-a3-profile-' + seconds + 's.json';
  summary.file = rel(summaryPath);
  writeJson(summaryPath, summary);
  return summary;
}

async function cmdW1A3(args) {
  const build = readBuild();
  const date = args.date || todayUtc();
  const prefix = args.prefix || path.join('docs', 'perf', date + '-' + build.packageVersion);
  const controlTag = args.controlTag || 'v3.9.93';
  const seconds = Math.max(2, Number(args.seconds || 20));
  const minWindows = Math.min(6, Math.max(2, Number(args.minWindows || 2) || 2));
  const maxWindows = Math.min(6, Math.max(minWindows, Number(args.maxWindows || 6) || 6));
  const minEpisodes = Math.max(3, Number(args.minEpisodes || 3) || 3);
  const maxRetries = Math.max(0, Number(args.retries || 2));
  const wantW = args.view ? Number(String(args.view).split('x')[0]) : 1170;
  const wantH = args.view ? Number(String(args.view).split('x')[1]) : 874;
  const wantDpr = Number(args.dpr || 1);
  const session = await openSession(args);
  let overlay = { before: 0, after: 0, installed: false };
  try {
    const pageBase = await captureSnapshot(session, { ax: false });
    const viewportBase = pageBase.viewport || null;
    if (!viewportBase || viewportBase.w !== wantW || viewportBase.h !== wantH || viewportBase.dpr !== wantDpr) {
      throw new Error('viewport is ' + (viewportBase ? viewportBase.w + 'x' + viewportBase.h + ' dpr ' + viewportBase.dpr : 'missing') +
        ', expected ' + wantW + 'x' + wantH + ' dpr ' + wantDpr + ' for A3 Option B; resize the window, then rerun w1-a3');
    }
    if (pageBase.version !== build.packageVersion && !args.allowPanelMismatch) {
      throw new Error('page version ' + pageBase.version + ' does not match package.json ' + build.packageVersion + '; install the matching candidate build first');
    }
    if (!pageBase.panelMounted) throw new Error('panel is not mounted; cannot compare A3');
    const controlCore = buildControlCore(controlTag);
    const controlSrc = controlCore.source;
    const controlVersion = controlCore.info.version;
    const controlInfo = controlCore.info;
    const candidateSrc = fs.readFileSync(path.join(ROOT, 'dist', 'autofish.user.js'), 'utf8');
    if (args.front) await bringToFront(session);
    overlay = await ensureOverlayStrip(session);
    await sleep(500);

    let liveStartAt = pageBase.live && pageBase.live.startedAt != null ? pageBase.live.startedAt : null;
    /** @type {any[]} */ const candidateWindows = [];
    /** @type {any[]} */ const controlWindows = [];
    /** @type {any[]} */ const controlInjects = [];
    /** @type {any[]} */ const restores = [];
    /** @type {any[]} */ const attempts = [];
    /** @type {any[]} */ const rejected = [];
    /** @type {any[]} */ const windowOrder = [];
    /** @type {string | null} */ let stoppedReason = null;

    /**
     * Restore the candidate build from local dist. Runs after each control window and again from
     * the abort path when control injection or the control window throws.
     * @param {number} round
     * @param {{ abort?: string | null, file?: string }} [opts]
     */
    const writeRestore = async (round, opts = {}) => {
      const abort = opts.abort || null;
      const restorePath = opts.file || (prefix + '-a3-control-restore-' + round + '.json');
      process.stdout.write('[w1-a3] restoring candidate from local dist/autofish.user.js (' +
        (abort ? 'after abort: ' + abort : 'round ' + round) + ')\n');
      const restoreStart = JSON.parse(await evalValue(session, "JSON.stringify((()=>{try{return JSON.parse(localStorage.getItem('autofish.live'))}catch(e){return null}})())"));
      const storm = await clearStormKey(session);
      let restoreInjected;
      try {
        restoreInjected = await injectDist(session, candidateSrc, build.packageVersion);
      } catch (e) {
        throw new Error('candidate restore failed: ' + (e && e.message || e) + ' — reload the game page and reinstall the candidate before continuing');
      }
      if (args.front) await bringToFront(session);
      await sleep(500);
      if (!restoreInjected.after.running) {
        throw new Error('candidate restored but the run is not running; set Continue after reload to Auto/Ask and continue the run, then rerun w1-a3');
      }
      const restoreGuard = await captureSnapshot(session, { ax: false });
      const restore = {
        harness: HARNESS, item: 'W1-A3-restore', round, capturedAt: stamp(), version: restoreGuard.version,
        build: buildCompare(restoreGuard.version, build), url: session.targetUrl,
        mountMs: restoreInjected.mountMs, continued: restoreInjected.continued, continueButton: restoreInjected.continueButton,
        running: restoreInjected.after.running, paused: restoreInjected.after.paused,
        startedAtBefore: restoreStart && restoreStart.startedAt || null,
        startedAtAfter: restoreInjected.after.live && restoreInjected.after.live.startedAt || null,
        liveStartPreserved: !!(restoreStart && restoreInjected.after.live && restoreStart.startedAt === restoreInjected.after.live.startedAt),
        stormCleared: storm.cleared === true, storm, abort,
        status: restoreGuard.status, panelState: restoreGuard.panelState, guard: restoreGuard.guard,
        exportDiag: restoreGuard.exportDiag, live: restoreGuard.live,
        lastExternalReload: restoreGuard.lastExternalReload, healthState: restoreGuard.healthState,
        panelMounted: restoreGuard.panelMounted, focus: restoreGuard.focus, visibility: restoreGuard.visibility,
        file: null
      };
      restore.file = rel(restorePath);
      writeJson(restorePath, restore);
      return restore;
    };

    /** Best-effort candidate restore on abort; never throws so the original error is kept. */
    const abortRestore = async (round, reason) => {
      const abortPath = prefix + '-a3-control-restore-abort.json';
      try {
        const restore = await writeRestore(round, { abort: reason, file: abortPath });
        process.stdout.write('[w1-a3] candidate restored after abort: ' + restore.file + '\n');
        return restore;
      } catch (e) {
        const message = String(e && e.message || e);
        process.stderr.write('[w1-a3] ABORT RESTORE FAILED: ' + message +
          ' — the live tab may not be back on the candidate; reload the game page and reinstall the candidate\n');
        const record = {
          harness: HARNESS, item: 'W1-A3-restore-abort', round, capturedAt: stamp(),
          abort: reason || null, restoreFailed: true, error: message, file: null
        };
        record.file = rel(abortPath);
        try { writeJson(abortPath, record); }
        catch (we) { process.stderr.write('[w1-a3] could not write abort restore record: ' + String(we && we.message || we) + '\n'); }
        return null;
      }
    };

    const runWindow = async (side, round, expectedVersion, controlInjected) => {
      const basePath = side === 'candidate' ? prefix + '-a3-candidate-window-' + round : prefix + '-a3-control-' + controlVersion + '-window-' + round;
      const item = side === 'candidate' ? 'W1-A3-candidate' : 'W1-A3-control-' + controlTag;
      for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
        if (args.front) await bringToFront(session);
        /** @type {any} */ let raw = null;
        /** @type {string | null} */ let error = null;
        try { raw = await runMonitoredWindow(session, seconds); } catch (e) { error = String(e && e.message || e); }
        const reasons = [];
        if (error) reasons.push('error:' + error);
        if (!raw) reasons.push('no-window');
        const reject = raw ? a3WindowRejectReasons(raw, { expectedVersion, viewport: viewportBase, liveStartAt }) : [];
        const allReasons = Array.from(new Set(reasons.concat(reject)));
        const row = {
          side, round, attempt, accepted: allReasons.length === 0, reasons: allReasons,
          file: null, seconds: raw && raw.seconds, p95: raw && raw.raf && raw.raf.p95, error: error || null
        };
        if (allReasons.length) {
          const failPath = basePath + '-attempt' + attempt + '-failed.json';
          row.file = rel(failPath);
          writeJson(failPath, Object.assign({
            harness: HARNESS, item, round, attempt, accepted: false, rejectionReasons: allReasons, error: error || null
          }, raw || {}, { file: row.file }));
          attempts.push(row);
          rejected.push(row);
          process.stdout.write('[w1-a3] ' + side + ' round ' + round + ' attempt ' + attempt + ' rejected: ' + allReasons.join(', ') + '\n');
          if (attempt === maxRetries + 1) {
            throw new Error('A3 ' + side + ' window round ' + round + ' rejected after ' + attempt + ' attempts: ' + allReasons.join(', '));
          }
          await sleep(400);
          continue;
        }
        if (liveStartAt == null && raw.live && raw.live.startedAt != null) liveStartAt = raw.live.startedAt;
        const metrics = a3WindowMetrics(raw);
        const meta = {
          harness: HARNESS, item, round, attempt, version: raw.version,
          build: buildCompare(raw.version, build), url: session.targetUrl, userAgent: pageBase.userAgent,
          windowSecsRequested: seconds, overlayStrip: overlay,
          findBubbleMsPerSec: metrics.findBubbleMsPerSec, snapshotMsPerSec: metrics.snapshotMsPerSec,
          file: null
        };
        if (side === 'control' && controlInjected) {
          Object.assign(meta, {
            control: controlInfo, source: { control: controlInfo },
            injected: {
              before: controlInjected.before, started: controlInjected.start.started,
              after: controlInjected.after,
              liveStartedAtBefore: controlInjected.liveBefore && controlInjected.liveBefore.startedAt || null,
              liveStartedAtAfter: controlInjected.after.live && controlInjected.after.live.startedAt || null
            },
            candidateLivePreserved: !!(controlInjected.liveBefore && controlInjected.after.live && controlInjected.liveBefore.startedAt === controlInjected.after.live.startedAt)
          });
        }
        const record = Object.assign(meta, raw);
        record.round = round;
        record.attempt = attempt;
        const recordPath = basePath + '.json';
        record.file = rel(recordPath);
        writeJson(recordPath, record);
        row.file = record.file;
        attempts.push(row);
        windowOrder.push({
          side, round, attempt, file: record.file, seconds: record.seconds,
          findBubbleMsPerSec: record.findBubbleMsPerSec, snapshotMsPerSec: record.snapshotMsPerSec,
          p95: record.raf && record.raf.p95, promptEpisodes: record.promptDetection && record.promptDetection.episodes
        });
        process.stdout.write('[w1-a3] ' + side + ' round ' + round + ' accepted: findBubble ' + record.findBubbleMsPerSec + ' ms/s, snapshot ' + record.snapshotMsPerSec + ' ms/s\n');
        return record;
      }
      throw new Error('A3 ' + side + ' window round ' + round + ' produced no window');
    };

    for (let round = 1; round <= maxWindows; round++) {
      const cand = await runWindow('candidate', round, build.packageVersion, null);
      candidateWindows.push(cand);

      // From control injection until the candidate restore succeeds the tab may run the control
      // core; any abort in this span must restore the candidate before the error propagates.
      try {
        process.stdout.write('[w1-a3] injecting control core ' + controlTag + ' (round ' + round + ')\n');
        const controlInjected = await injectControlCore(session, controlSrc, controlVersion);
        controlInjects.push(controlInjected);
        if (!controlInjected.after.running) {
          throw new Error('control ' + controlTag + ' core did not reach running: ' + JSON.stringify(controlInjected.after));
        }
        if (args.front) await bringToFront(session);
        await sleep(800);
        const ctrl = await runWindow('control', round, controlVersion, controlInjected);
        controlWindows.push(ctrl);

        const restore = await writeRestore(round);
        restores.push(restore);
      } catch (e) {
        const reason = String(e && e.message || e);
        process.stdout.write('[w1-a3] abort during control round ' + round + ': ' + reason + '; restoring candidate\n');
        await abortRestore(round, reason);
        throw e;
      }

      const candPoolNow = poolA3Side(candidateWindows);
      const ctrlPoolNow = poolA3Side(controlWindows);
      const candEpisodes = candPoolNow.promptDetection.episodes;
      const ctrlEpisodes = ctrlPoolNow.promptDetection.episodes;
      if (round >= minWindows && candEpisodes >= minEpisodes && ctrlEpisodes >= minEpisodes) {
        stoppedReason = 'min-windows-and-episodes-reached';
        break;
      }
      if (round >= maxWindows) {
        stoppedReason = 'max-windows-reached';
        break;
      }
    }

    const last = restores[restores.length - 1];
    const finalRestorePath = prefix + '-a3-control-restore.json';
    const finalRestore = Object.assign({}, last, { file: rel(finalRestorePath) });
    writeJson(finalRestorePath, finalRestore);

    const candPool = poolA3Side(candidateWindows);
    const ctrlPool = poolA3Side(controlWindows);
    const gateChecks = a3GateChecks(candPool, ctrlPool, { minWindows, minEpisodes });
    const candidateMsPerCall = candPool.findBubbleMsPerCall;
    const controlMsPerCall = ctrlPool.findBubbleMsPerCall;
    const comparison = {
      candidateMsPerCall,
      controlMsPerCall,
      lowerPct: a3LowerPct(candidateMsPerCall, controlMsPerCall),
      controlThresholdPct: 40,
      callsPerSec: { candidate: candPool.findBubbleCallsPerSec, control: ctrlPool.findBubbleCallsPerSec },
      candidateFindBubbleMsPerSec: candPool.findBubbleMsPerSec,
      controlFindBubbleMsPerSec: ctrlPool.findBubbleMsPerSec,
      findBubbleMsPerSecLowerPct: a3LowerPct(candPool.findBubbleMsPerSec, ctrlPool.findBubbleMsPerSec),
      candidateSnapshotMsPerSec: candPool.snapshotMsPerSec,
      controlSnapshotMsPerSec: ctrlPool.snapshotMsPerSec,
      snapshotMsPerSecLowerPct: a3LowerPct(candPool.snapshotMsPerSec, ctrlPool.snapshotMsPerSec),
      candidateLockDialMsPerSec: candPool.lockDialMsPerSec,
      controlLockDialMsPerSec: ctrlPool.lockDialMsPerSec,
      candidatePixelReadbacksPerSec: candPool.pixelReadbacksPerSec,
      controlPixelReadbacksPerSec: ctrlPool.pixelReadbacksPerSec,
      candidateBubbleScanRealReadsPerSec: candPool.bubbleScanRealReadsPerSec,
      controlBubbleScanRealReadsPerSec: ctrlPool.bubbleScanRealReadsPerSec,
      candidatePromptDetection: candPool.promptDetection,
      controlPromptDetection: ctrlPool.promptDetection,
      candidateBubbleScanDelta: sumA3Delta(candidateWindows, 'bubbleScanDelta'),
      controlBubbleScanDelta: sumA3Delta(controlWindows, 'bubbleScanDelta'),
      candidateSnapshotDelta: sumA3Delta(candidateWindows, 'snapshotDelta'),
      controlSnapshotDelta: sumA3Delta(controlWindows, 'snapshotDelta'),
      candidateReadbackDelta: sumA3Delta(candidateWindows, 'readbackDelta'),
      controlReadbackDelta: sumA3Delta(controlWindows, 'readbackDelta'),
      candidatePerfRates: candidateWindows.length ? candidateWindows[candidateWindows.length - 1].perfRates : null,
      controlPerfRates: controlWindows.length ? controlWindows[controlWindows.length - 1].perfRates : null,
      windowsPerSide: { candidate: candidateWindows.length, control: controlWindows.length }
    };
    const allWindows = candidateWindows.concat(controlWindows);
    const liveBaseline = liveStartAt;
    const windowsSameRun = liveBaseline != null && allWindows.length > 0 && allWindows.every((w) => w.live && w.live.startedAt === liveBaseline);
    const controlsSameRun = controlInjects.length === controlWindows.length && controlInjects.every((c) =>
      c.liveBefore && c.after.live && c.liveBefore.startedAt === liveBaseline && c.after.live.startedAt === liveBaseline);
    const restoresSameRun = restores.length > 0 && restores.every((r) => r.liveStartPreserved && r.startedAtBefore === liveBaseline && r.startedAtAfter === liveBaseline);
    const focusClean = (w) => !!(w.preFocus && w.preFocus.focus && w.focus && w.preFocus.visibility === 'visible' && w.visibility === 'visible' &&
      w.focusMonitor && w.focusMonitor.focusFalsePolls === 0 && w.focusMonitor.visibilityBadPolls === 0);
    const mergeMonitor = (windows) => ({
      refocusCount: windows.reduce((s, w) => s + ((w.focusMonitor && w.focusMonitor.refocusCount) || 0), 0),
      focusFalsePolls: windows.reduce((s, w) => s + ((w.focusMonitor && w.focusMonitor.focusFalsePolls) || 0), 0),
      visibilityBadPolls: windows.reduce((s, w) => s + ((w.focusMonitor && w.focusMonitor.visibilityBadPolls) || 0), 0),
      perWindow: windows.map((w) => Object.assign({ round: w.round }, w.focusMonitor || {}))
    });
    const compare = {
      harness: HARNESS, capturedAt: stamp(), item: 'W1-A3',
      note: args.note || null, version: build.packageVersion,
      build: buildCompare(build.packageVersion, build), control: controlInfo,
      design: {
        rule: 'option-b', windowSecondsRequested: seconds, minWindowsPerSide: minWindows,
        maxWindowsPerSide: maxWindows, minPromptEpisodesPerSide: minEpisodes, retries: maxRetries,
        viewport: { w: wantW, h: wantH, dpr: wantDpr },
        stoppedReason, liveStartedAt: liveBaseline
      },
      files: {
        candidate: candidateWindows.map((w) => w.file),
        control: controlWindows.map((w) => w.file),
        restore: finalRestore.file,
        restores: restores.map((r) => r.file)
      },
      windowOrder,
      attempts,
      rejected,
      comparison,
      checks: Object.assign({
        sameLiveRun: !!(windowsSameRun && controlsSameRun && restoresSameRun),
        candidateFocusedBeforeAndAfter: candidateWindows.length > 0 && candidateWindows.every(focusClean),
        candidatePipOff: candidateWindows.length > 0 && candidateWindows.every(a3PipOff),
        controlFocusedBeforeAndAfter: controlWindows.length > 0 && controlWindows.every(focusClean),
        controlPipOff: controlWindows.length > 0 && controlWindows.every(a3PipOff),
        restoreRunning: restores.length > 0 && restores.every((r) => r.running && r.panelMounted && r.version === build.packageVersion && a3PipOff(r))
      }, gateChecks),
      candidateFocusMonitor: mergeMonitor(candidateWindows),
      controlFocusMonitor: mergeMonitor(controlWindows),
      file: null
    };
    compare.file = rel(prefix + '-a3-compare.json');
    writeJson(prefix + '-a3-compare.json', compare);
    process.stdout.write(JSON.stringify({
      compare: compare.file,
      candidate: candidateWindows.map((w) => w.file),
      control: controlWindows.map((w) => w.file),
      restore: finalRestore.file,
      restores: restores.map((r) => r.file),
      windowsPerSide: { candidate: candidateWindows.length, control: controlWindows.length },
      stoppedReason,
      checks: compare.checks,
      lowerPct: comparison.lowerPct,
      findBubbleMsPerSecLowerPct: comparison.findBubbleMsPerSecLowerPct,
      snapshotMsPerSecLowerPct: comparison.snapshotMsPerSecLowerPct
    }, null, 2) + '\n');

    const profileSeconds = Math.max(5, Number(args.profileSeconds || 60));
    process.stdout.write('[w1-a3] ' + profileSeconds + ' s clean profile\n');
    const profile = await runProfile(session, args, prefix, build.packageVersion, buildCompare(build.packageVersion, build));
    process.stdout.write(JSON.stringify({
      profile: profile.file, rawProfile: profile.rawProfileFile,
      clean: profile.clean, detectorReSelfMs: profile.detectorReSelfMs,
      detectorReShareOfSamples: profile.detectorReShareOfSamples,
      focusCheck: { startFocusOk: profile.focusCheck.startFocusOk, endFocusOk: profile.focusCheck.endFocusOk,
        focusFalsePolls: profile.focusCheck.focusFalsePolls, refocusCount: profile.focusCheck.refocusCount }
    }, null, 2) + '\n');
    if (!profile.clean) process.exitCode = 2;
  } finally {
    try { await cleanupOverlayStrip(session); } catch (e) {}
    closeSession(session);
  }
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  const args = parsed.args || parsed;
  const cmd = parsed.cmd || args._[0];
  if (!cmd || cmd === 'help' || args.help) { process.stdout.write(usage() + '\n'); return; }
  if (cmd === 'probe') return cmdProbe(args);
  if (cmd === 'snapshot') return cmdSnapshot(args);
  if (cmd === 'screenshot') return cmdScreenshot(args);
  if (cmd === 'watch') return cmdWatch(args);
  if (cmd === 'w1-idle') return cmdW1Idle(args);
  if (cmd === 'w1-a2') return cmdW1A2(args);
  if (cmd === 'w1-a3') return cmdW1A3(args);
  throw new Error('unknown command "' + cmd + '"; run: node scripts/live-evidence.js help');
}

if (require.main === module) {
  main().catch((err) => {
    const text = process.env.LIVE_EVIDENCE_DEBUG === '1' ? (err && err.stack || err) : firstLine(err && err.message || err);
    process.stderr.write('[live-evidence] ' + text + '\n');
    process.exitCode = 1;
  });
}

module.exports = {
  HARNESS, parseArgs, summarizeProfile, sha256, updateSha256Sums, buildControlCore,
  DETECTOR_NAMES, pngSize, a3WindowMetrics, poolPromptDetection, poolA3Side, a3GateChecks,
  sumA3Delta, a3WindowRejectReasons
};
