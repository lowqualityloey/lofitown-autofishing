#!/usr/bin/env node
// @ts-check
/**
 * Fresh-profile install check for the published userscript.
 *
 * The release checklist has one step no unit test can cover: a browser with no AutoFish installed
 * opens the stable URL, Tampermonkey installs the newest build, and the panel mounts on
 * app.lofi.town. Doing that by hand in a brand-new profile is slow and easy to skip, so this
 * script does it end to end:
 *
 *   - provisions Chrome for Testing (never the everyday Chrome profile) and unpacks the store
 *     Tampermonkey CRX into a cache outside the repository;
 *   - launches it headless with a throwaway profile, so the check cannot touch the user's browser;
 *   - turns on the Chrome 138+ per-extension "Allow User Scripts" toggle on chrome://extensions;
 *   - opens the install URL, accepts Tampermonkey's install prompt only if the page advertises the
 *     expected version and the stable @updateURL, and then visits app.lofi.town;
 *   - reports the version the page itself runs (`__fish.version`), whether the panel mounted, the
 *     panel's box, and `__panel.guard()`'s tick errors.
 *
 * Defaults target the current release from package.json, so a release check is one command:
 *
 *   node scripts/fresh-profile-check.js
 *
 * For an older build (to prove the update path or a backfilled check):
 *
 *   node scripts/fresh-profile-check.js --version 3.9.83 \
 *     --url https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/download/v3.9.83/autofish.user.js
 *
 * To prove an installed build updates itself from the stable URL, install that build first and let
 * the same profile take the stable URL as an update:
 *
 *   node scripts/fresh-profile-check.js --update-from 3.9.108
 *
 * By default that update is driven through Tampermonkey's install page for the stable URL. To
 * instead fire Tampermonkey's own background update alarm in its service worker, and wait for the
 * extension to install the new build on its own:
 *
 *   node scripts/fresh-profile-check.js --update-from 3.9.108 --background
 *
 * The background mode moves the `suc` alarm's next run to now; the download, version compare and
 * automatic install are still Tampermonkey's. It shows what an hourly alarm tick does, not a
 * 24-hour wait.
 *
 * Requirements: Node 18+ (global fetch and WebSocket) and `unzip` on PATH (Git Bash provides it on
 * Windows; pass --chrome and --extension to skip provisioning entirely). The first run downloads
 * Chrome for Testing (~215 MB) and Tampermonkey (~2 MB) into the cache; later runs reuse them.
 * Nothing is written inside the repository except this file's own source.
 */
'use strict';
const { execFileSync } = require('child_process');
const childProcess = /** @type {any} */ (require('child_process'));
const PLATFORM = /** @type {any} */ (process).platform;
const ARCH = /** @type {any} */ (process).arch;
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PKG = require(path.join(ROOT, 'package.json'));
const STABLE_URL = 'https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js';
// Pinned so a run is reproducible; pass --chrome to use another build. Matches the Chrome for
// Testing used for the 3.9.77/3.9.78/3.9.84 manual checks.
const CFT_VERSION = '158.0.8127.88';
const TM_CRX_ID = 'dhdgffkkebhmkfjojejmpbldmpobfkfo';

const args = parseArgs(process.argv.slice(2));
const EXPECTED = String(args.version || PKG.version);
const INSTALL_URL = String(args.url || STABLE_URL);
const UPDATE_FROM = args['update-from'] ? String(args['update-from']) : '';
const OLD_URL = String(args['old-url'] ||
  'https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/download/v' + UPDATE_FROM + '/autofish.user.js');
if (UPDATE_FROM && !/^\d+\.\d+\.\d+$/.test(UPDATE_FROM)) throw new Error('--update-from must be x.y.z');
const TIMEOUT_MS = Number(args.timeout || 60) * 1000;
const CACHE = path.resolve(String(args.cache || defaultCache()));
const CHROME = args.chrome ? path.resolve(String(args.chrome)) : null;
const EXTENSION = args.extension ? path.resolve(String(args.extension)) : null;
const KEEP = !!args.keep;
const HEADED = !!args.headed;
const JSON_OUT = !!args.json;
const BACKGROUND = !!args.background;
if (BACKGROUND && !UPDATE_FROM) throw new Error('--background needs --update-from x.y.z');

if (args.help) {
  process.stdout.write(`Usage: node scripts/fresh-profile-check.js [options]

  --url <url>         userscript URL to install (default: the stable mirror URL)
  --version <x.y.z>   version the install page and the page runtime must report
                      (default: package.json version, ${PKG.version})
  --update-from <x.y.z>  install that older build first, then update it from the stable URL
  --old-url <url>     where to install the older build from (default: its versioned mirror URL)
  --background        fire Tampermonkey's own update alarm instead of its install page
                      (needs --update-from)
  --chrome <path>     Chrome/Chromium binary to use instead of the cached Chrome for Testing
  --extension <dir>   unpacked Tampermonkey directory instead of the cached store CRX
  --cache <dir>       artifact/profile cache (default: ${defaultCache()})
  --keep              keep the temporary profile (printed in the report)
  --headed            show the browser window
  --timeout <sec>     per-step timeout in seconds (default 60)
  --json              print only the machine-readable report
  -h, --help          this text
`);
  process.exit(0);
}

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {Record<string, string|boolean>} */
  const out = {};
  const takesValue = new Set(['url', 'version', 'update-from', 'old-url', 'chrome', 'extension', 'cache', 'timeout']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') { out.help = true; continue; }
    if (!arg.startsWith('--')) throw new Error('unknown argument: ' + arg);
    const key = arg.slice(2);
    if (takesValue.has(key)) {
      const next = argv[++i];
      if (!next || next.startsWith('--')) throw new Error('missing value for --' + key);
      out[key] = next;
    } else {
      out[key] = true;
    }
  }
  return out;
}

function defaultCache() {
  if (process.env.AUTOFISH_FRESH_CACHE) return process.env.AUTOFISH_FRESH_CACHE;
  const home = os.homedir();
  if (PLATFORM === 'win32' && process.env.LOCALAPPDATA) {
    return path.join(String(process.env.LOCALAPPDATA), 'autofish-fresh-check');
  }
  if (PLATFORM === 'darwin') return path.join(home, 'Library', 'Caches', 'autofish-fresh-check');
  return path.join(String(process.env.XDG_CACHE_HOME || path.join(home, '.cache')), 'autofish-fresh-check');
}

const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {string} message */
function log(message) {
  if (!JSON_OUT) process.stdout.write(message + '\n');
}

/**
 * Poll until `fn` returns truthy. Resolves with that value.
 * @template T
 * @param {() => T|Promise<T>} fn
 * @param {number} timeoutMs
 * @param {string} what
 * @returns {Promise<T>}
 */
async function waitFor(fn, timeoutMs, what) {
  const start = Date.now();
  /** @type {any} */
  let lastError = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(200);
  }
  const detail = lastError ? ': ' + (lastError instanceof Error ? lastError.message : String(lastError)) : '';
  throw new Error('timed out waiting for ' + what + detail);
}

/**
 * @param {string} url
 * @param {string} dest
 */
async function download(url, dest) {
  log('  downloading ' + url);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error('download failed: HTTP ' + res.status + ' for ' + url);
  if (!res.body) throw new Error('download failed: empty body for ' + url);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  const stream = require('stream');
  await new Promise((resolve, reject) => {
    stream.Readable.fromWeb(res.body).pipe(out);
    out.on('finish', resolve);
    out.on('error', reject);
  });
  fs.rmSync(dest, { force: true });
  fs.renameSync(tmp, dest);
}

/** @param {string} zip @param {string} dest */
function unzip(zip, dest) {
  fs.mkdirSync(dest, { recursive: true });
  try {
    execFileSync('unzip', ['-q', '-o', zip, '-d', dest], { stdio: 'pipe' });
  } catch (err) {
    const e = /** @type {any} */ (err);
    if (e.code === 'ENOENT' && PLATFORM === 'win32') {
      // Git Bash ships unzip, but a plain PowerShell/cmd PATH usually does not; Expand-Archive
      // is always present on supported Windows versions.
      const quote = (/** @type {string} */ p) => p.replace(/'/g, "''");
      execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        "Expand-Archive -LiteralPath '" + quote(zip) + "' -DestinationPath '" + quote(dest) + "' -Force",
      ], { stdio: 'pipe' });
      return;
    }
    if (e.code === 'ENOENT') {
      throw new Error('unzip not found on PATH; install it, or pass --chrome/--extension with already-unpacked builds');
    }
    throw new Error('unzip failed for ' + zip + ': ' + String(e.stderr || e.message).trim());
  }
}

/** @returns {{ platform: string, executable: string }} */
function chromeTarget() {
  if (PLATFORM === 'win32') return { platform: 'win64', executable: path.join(CACHE, 'chrome', 'chrome-win64', 'chrome.exe') };
  if (PLATFORM === 'darwin') {
    const arch = ARCH === 'arm64' ? 'mac-arm64' : 'mac-x64';
    return { platform: arch, executable: path.join(CACHE, 'chrome', arch, 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing') };
  }
  return { platform: 'linux64', executable: path.join(CACHE, 'chrome', 'chrome-linux64', 'chrome') };
}

/** @returns {Promise<string>} */
async function ensureChrome() {
  if (CHROME) {
    if (!fs.existsSync(CHROME)) throw new Error('--chrome not found: ' + CHROME);
    return CHROME;
  }
  const target = chromeTarget();
  if (fs.existsSync(target.executable)) return target.executable;
  const zip = path.join(CACHE, 'chrome-' + target.platform + '-' + CFT_VERSION + '.zip');
  if (!fs.existsSync(zip)) {
    await download('https://storage.googleapis.com/chrome-for-testing-public/' + CFT_VERSION + '/' + target.platform + '/chrome-' + target.platform + '.zip', zip);
  }
  log('  unpacking Chrome for Testing ' + CFT_VERSION);
  unzip(zip, path.join(CACHE, 'chrome'));
  if (!fs.existsSync(target.executable)) throw new Error('Chrome for Testing unpacked without ' + target.executable);
  return target.executable;
}

/**
 * CRX3 is a 12-byte header followed by a protobuf header and then the plain ZIP. Strip to the ZIP
 * magic so any unzip tool can open it.
 * @param {string} crxPath
 * @param {string} zipPath
 */
function crxToZip(crxPath, zipPath) {
  const buf = fs.readFileSync(crxPath);
  if (buf.subarray(0, 4).toString() !== 'Cr24') throw new Error('not a CRX: ' + crxPath);
  const version = buf.readUInt32LE(4);
  if (version !== 3) throw new Error('unsupported CRX version ' + version + ' (expected CRX3)');
  const headerSize = buf.readUInt32LE(8);
  const start = 12 + headerSize;
  if (buf.subarray(start, start + 2).toString('hex') !== '504b') throw new Error('CRX payload is not a ZIP: ' + crxPath);
  fs.writeFileSync(zipPath, buf.subarray(start));
}

/** @returns {Promise<string>} unpacked extension directory */
async function ensureTampermonkey() {
  if (EXTENSION) {
    if (!fs.existsSync(path.join(EXTENSION, 'manifest.json'))) throw new Error('--extension has no manifest.json: ' + EXTENSION);
    return EXTENSION;
  }
  const dir = path.join(CACHE, 'tm');
  if (fs.existsSync(path.join(dir, 'manifest.json'))) return dir;
  const crx = path.join(CACHE, 'tampermonkey.crx');
  if (!fs.existsSync(crx)) {
    const url = 'https://clients2.google.com/service/update2/crx?response=redirect&prodversion=' + CFT_VERSION +
      '&acceptformat=crx3&x=id%3D' + TM_CRX_ID + '%26uc';
    await download(url, crx);
  }
  const zip = path.join(CACHE, 'tampermonkey.zip');
  crxToZip(crx, zip);
  const staging = path.join(CACHE, 'tm.new');
  fs.rmSync(staging, { recursive: true, force: true });
  log('  unpacking Tampermonkey');
  unzip(zip, staging);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(staging, dir);
  return dir;
}

/** @param {any} stream */
function capture(stream) {
  /** @type {string[]} */
  const chunks = [];
  if (stream) stream.on('data', (c) => chunks.push(String(c)));
  return () => chunks.join('');
}

class CDP {
  /** @param {string} url */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const entry = /** @type {{resolve: (v: any) => void, reject: (e: Error) => void}} */ (this.pending.get(msg.id));
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(msg.error.message + (msg.error.data ? ' — ' + msg.error.data : '')));
        else entry.resolve(msg.result);
      }
    });
  }
  /**
   * @param {string} method
   * @param {Record<string, unknown>} [params]
   * @param {string} [sessionId]
   */
  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

/**
 * @param {CDP} cdp
 * @param {string} sessionId
 * @param {() => unknown} fn
 */
async function evaluate(cdp, sessionId, fn) {
  const expression = '(' + fn.toString() + ')()';
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (result.exceptionDetails) {
    throw new Error('page evaluation failed: ' + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
  }
  return result.result ? result.result.value : undefined;
}

/**
 * @param {CDP} cdp
 * @param {string} targetId
 * @param {boolean} [withPage]
 */
async function attach(cdp, targetId, withPage = false) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Runtime.enable', {}, sessionId);
  if (withPage) await cdp.send('Page.enable', {}, sessionId);
  return sessionId;
}

/** @param {CDP} cdp */
async function targets(cdp) {
  const { targetInfos } = await cdp.send('Target.getTargets');
  return /** @type {Array<{targetId: string, type: string, url: string}>} */ (targetInfos);
}

async function main() {
  const started = Date.now();
  fs.mkdirSync(CACHE, { recursive: true });
  if (!JSON_OUT) log('AutoFish fresh-profile check — expected ' + EXPECTED);

  const chrome = await ensureChrome();
  const extensionDir = await ensureTampermonkey();
  const tmManifest = JSON.parse(fs.readFileSync(path.join(extensionDir, 'manifest.json'), 'utf8'));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'autofish-fresh-'));
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
  // Developer mode is off by default; it makes the extension cards and the per-extension toggle
  // visible. The Allow User Scripts toggle itself is still clicked below.
  fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify({ extensions: { ui: { developer_mode: true } } }));

  const launchArgs = [
    '--headless=new',
    '--no-sandbox', // disposable profile under automation; avoids Chrome's sandbox/executable ACL issue on Windows
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--window-size=1280,900',
    '--remote-debugging-port=0',
    '--remote-allow-origins=*',
    '--user-data-dir=' + profile,
    '--load-extension=' + extensionDir,
    'about:blank',
  ];
  if (HEADED) {
    launchArgs.splice(launchArgs.indexOf('--headless=new'), 1);
  }
  const browser = childProcess.spawn(chrome, launchArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  const stderr = capture(browser.stderr);

  const report = {
    expectedVersion: EXPECTED,
    installUrl: INSTALL_URL,
    chrome,
    extension: { path: extensionDir, version: tmManifest.version, id: '' },
    profile,
    userScriptsEnabled: false,
    installPage: { version: '', updateUrlStable: false },
    update: UPDATE_FROM ? { from: UPDATE_FROM, url: OLD_URL, via: BACKGROUND ? 'background-alarm' : 'install-page',
      promptVersion: '', stableUpdateUrl: false, installedVersion: '', updatePromptVersion: '',
      alarm: null, installedVersionAfter: '' } : null,
    app: { url: '', version: '', mounted: false, guard: null, panel: null },
    ok: false,
    elapsedMs: 0,
  };

  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    await waitFor(() => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8'), 30000, 'Chrome DevToolsActivePort');
    const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
    const cdp = new CDP('ws://127.0.0.1:' + port + wsPath);
    await cdp.ready;

    const initial = await targets(cdp);
    const pageTarget = initial.find((t) => t.type === 'page' && t.url === 'about:blank') || initial.find((t) => t.type === 'page');
    if (!pageTarget) throw new Error('Chrome started without a page target');
    const page = await attach(cdp, pageTarget.targetId, true);

    await cdp.send('Page.navigate', { url: 'chrome://extensions-internals/' }, page);
    const internals = await waitFor(async () => {
      try {
        const text = await evaluate(cdp, page, () => document.body.innerText);
        return text && text.trim().startsWith('[') ? JSON.parse(text) : null;
      } catch { return null; }
    }, 15000, 'chrome://extensions-internals');
    const normalize = (/** @type {string} */ p) => String(p || '').replace(/\//g, '\\').toLowerCase();
    const tmInfo = internals.find((/** @type {any} */ e) => normalize(e.path) === normalize(extensionDir)) || internals.find((/** @type {any} */ e) => e.name === 'Tampermonkey');
    if (!tmInfo) throw new Error('Tampermonkey is not loaded from ' + extensionDir);
    report.extension.id = tmInfo.id;
    if (!JSON_OUT) log('  extension   Tampermonkey ' + tmManifest.version + ' (' + tmInfo.id + ')');

    await cdp.send('Page.navigate', { url: 'chrome://extensions/?id=' + tmInfo.id }, page);
    const toggled = await waitFor(async () => {
      return evaluate(cdp, page, () => {
        const manager = /** @type {any} */ (document.querySelector('extensions-manager'));
        const detail = manager && manager.shadowRoot && manager.shadowRoot.querySelector('extensions-detail-view');
        const row = detail && detail.shadowRoot && detail.shadowRoot.querySelector('#allow-user-scripts');
        const toggle = row && row.shadowRoot && row.shadowRoot.querySelector('cr-toggle');
        if (!toggle) return null;
        if (!toggle.checked) toggle.click();
        return { checked: !!toggle.checked };
      });
    }, 20000, 'the Allow User Scripts toggle');
    report.userScriptsEnabled = !!toggled.checked;
    if (!report.userScriptsEnabled) throw new Error('Allow User Scripts did not switch on');
    if (!JSON_OUT) log('  permission  Allow User Scripts on');
    // The toggle reloads the extension; a tab opened in that window misses its install interception
    // and lands on the generic tampermonkey.net placeholder instead of the prompt.
    await sleep(3000);

    /**
     * Open one userscript URL, read Tampermonkey's prompt, accept it, and close its tab.
     * @param {string} url
     * @param {string} expected
     * @param {string} label
     */
    async function installFrom(url, expected, label) {
      await cdp.send('Target.createTarget', { url });
      const ask = await waitFor(async () => {
        const list = await targets(cdp);
        return list.find((t) => t.type === 'page' && t.url.includes('/ask.html') && t.url.includes(tmInfo.id));
      }, TIMEOUT_MS, 'the Tampermonkey install prompt');
      if (!ask) throw new Error('Tampermonkey did not open an install prompt');
      const askPage = await attach(cdp, ask.targetId, true);
      await waitFor(async () => {
        return evaluate(cdp, askPage, () => {
          return !!document.querySelector('input.button.install');
        });
      }, TIMEOUT_MS, 'the install button');
      // The page paints the button before it finishes the metadata block; reading innerText too
      // early loses the @updateURL line and looks like a build without a stable update URL.
      const readPrompt = () => evaluate(cdp, askPage, () => document.body.innerText || '');
      const detailed = await waitFor(async () => {
        const text = await readPrompt();
        return text.includes(STABLE_URL) ? text : null;
      }, 10000, 'the install prompt to show its update URL').catch(() => null);
      const prompt = { text: detailed || await readPrompt() };
      // The prompt also prints Tampermonkey's own version, so key off the script name / @version.
      const versionMatch = prompt.text.match(/(?:AutoFish|@version)\s*v?(\d+\.\d+\.\d+)/i);
      const advertised = versionMatch ? versionMatch[1] : '';
      const stableUpdateUrl = prompt.text.includes(STABLE_URL);
      if (!JSON_OUT) {
        log('  ' + label.padEnd(12) + url);
        log('              prompt advertises ' + (advertised || '?') + '; stable @updateURL ' + (stableUpdateUrl ? 'present' : 'MISSING'));
      }
      if (advertised !== expected) throw new Error('install prompt advertises ' + (advertised || 'no version') + ', expected ' + expected);
      await evaluate(cdp, askPage, () => {
        const button = /** @type {any} */ (document.querySelector('input.button.install'));
        button.click();
      });

      await waitFor(async () => {
        const list = await targets(cdp);
        return !list.some((t) => t.targetId === ask.targetId && t.url.includes('/ask.html'));
      }, 30000, 'the install prompt to close').catch(() => null);
      await cdp.send('Target.closeTarget', { targetId: ask.targetId }).catch(() => null);
      return { advertised, stableUpdateUrl };
    }

    const readApp = () => evaluate(cdp, page, () => {
      const w = /** @type {any} */ (window);
      const host = document.querySelector('#autofish-panel');
      const rect = host ? host.getBoundingClientRect() : null;
      return {
        url: location.href,
        version: w.__fish && w.__fish.version,
        mounted: !!(w.__panel && w.__panel.mounted),
        guard: w.__panel && w.__panel.guard ? w.__panel.guard() : null,
        panel: rect ? { width: Math.round(rect.width), height: Math.round(rect.height) } : null,
      };
    });

    /** Load app.lofi.town and wait until it runs `expected` with a mounted panel. */
    async function openApp(expected) {
      await cdp.send('Page.navigate', { url: 'https://app.lofi.town/' }, page);
      // app.lofi.town can finish a client-side redirect after the userscript first mounts; require the
      // same version and mount across a short window so a reload cannot hand us a half-initialized page.
      const live = await waitFor(async () => {
        const before = await readApp();
        if (!before.version || !before.mounted) return null;
        await sleep(1200);
        const after = await readApp();
        return after.version === before.version && after.mounted ? after : null;
      }, TIMEOUT_MS, 'app.lofi.town to run and mount the userscript');
      report.app = live;
      if (live.version !== expected) throw new Error('page reports ' + live.version + ', expected ' + expected);
      return live;
    }

    if (UPDATE_FROM) {
      // A normal install as it stood on that release: the versioned asset it shipped with.
      const update = /** @type {any} */ (report.update);
      const old = await installFrom(OLD_URL, UPDATE_FROM, 'old install');
      update.promptVersion = old.advertised;
      update.stableUpdateUrl = old.stableUpdateUrl;
      if (!old.stableUpdateUrl) throw new Error(UPDATE_FROM + ' does not carry the stable @updateURL, so it cannot update from it');
      const before = await openApp(UPDATE_FROM);
      update.installedVersion = before.version;
      if (!JSON_OUT) log('              ' + before.version + ' runs on the page with a mounted panel');

      /** Find and attach Tampermonkey's service worker (it can restart, so never cache this). */
      const worker = async () => {
        const target = await waitFor(async () => {
          const list = await targets(cdp);
          return list.find((t) => t.type === 'service_worker' && t.url.includes(tmInfo.id));
        }, TIMEOUT_MS, 'the Tampermonkey service worker');
        if (!target) throw new Error('Tampermonkey service worker not found');
        return attach(cdp, target.targetId);
      };
      /** Version of the installed AutoFish source in Tampermonkey's storage, or null. */
      const storedVersion = async () => {
        const session = await worker();
        return evaluate(cdp, session, () => {
          const area = /** @type {any} */ (chrome).storage.local;
          return area.get(null).then((items) => {
            for (const value of Object.values(items)) {
              const v = /** @type {any} */ (value);
              const src = v && v.value;
              if (typeof src === 'string' && src.includes('@name') && src.includes('AutoFish')) {
                const match = src.match(/@version\s+(\d+\.\d+\.\d+)/);
                if (match) return match[1];
              }
            }
            return null;
          });
        });
      };

      if (BACKGROUND) {
        // Tampermonkey schedules its updater as a periodic `suc` alarm. Its state storage names the
        // alarm; move that alarm's next run to now and let the worker do the rest.
        const session = await worker();
        const state = await evaluate(cdp, session, () => {
          const area = /** @type {any} */ (chrome).storage.session;
          return area.get(null);
        });
        const entry = Object.entries(state || {}).find(([key, value]) => {
          const v = /** @type {any} */ (value);
          return key.startsWith('alarms.stateStorage.') && v && v.type === 'suc';
        });
        if (!entry) throw new Error('Tampermonkey has no suc update alarm to fire');
        const name = entry[0].replace('alarms.stateStorage.', '');
        const idle = await evaluate(cdp, session, () => new Promise((resolve) => {
          /** @type {any} */ (chrome).idle.queryState(15, resolve);
        }));
        if (idle === 'active') throw new Error('the browser is in use, so Tampermonkey defers its background update');
        const firedAt = Date.now();
        await cdp.send('Runtime.evaluate', {
          expression: 'chrome.alarms.create(' + JSON.stringify(name) + ', { when: ' + (firedAt + 1000) + ' })',
          returnByValue: true,
        }, session);
        update.alarm = { name, type: 'suc', idle, firedAt: new Date(firedAt).toISOString() };
        if (!JSON_OUT) log('              fired Tampermonkey alarm ' + name + ' (suc, browser ' + idle + ')');
        const installed = await waitFor(async () => {
          const version = await storedVersion();
          return version === EXPECTED ? version : null;
        }, TIMEOUT_MS, 'Tampermonkey to install ' + EXPECTED + ' from its own update alarm');
        update.installedVersionAfter = installed;
        if (!JSON_OUT) log('              Tampermonkey storage now holds ' + installed + '; no install page was opened');
      } else {
        // The same profile now takes the stable URL, which serves the current build.
        const updated = await installFrom(INSTALL_URL, EXPECTED, 'update');
        update.updatePromptVersion = updated.advertised;
        update.installedVersionAfter = EXPECTED;
        if (!JSON_OUT) log('              update accepted; reloading the page');
        await cdp.send('Page.navigate', { url: 'about:blank' }, page);
        await sleep(500);
      }
    } else {
      const first = await installFrom(INSTALL_URL, EXPECTED, 'install');
      report.installPage.version = first.advertised;
      report.installPage.updateUrlStable = first.stableUpdateUrl;
    }

    const state = await openApp(EXPECTED);

    const tickErrors = state.guard && typeof state.guard.tickErrors === 'number' ? state.guard.tickErrors : null;
    if (!state.mounted) throw new Error('the panel did not mount on app.lofi.town');
    if (tickErrors !== 0) throw new Error('__panel.guard() reports ' + tickErrors + ' tick error(s)');
    report.ok = true;

    if (!JSON_OUT) {
      log('  page        ' + state.url);
      log('              __fish.version ' + state.version + ', __panel.mounted ' + state.mounted +
        ', guard ' + (tickErrors === 0 ? '0 errors' : tickErrors + ' errors') +
        (state.panel ? ', panel ' + state.panel.width + '×' + state.panel.height + ' px' : ''));
    }
    try { await cdp.send('Browser.close'); } catch {}
    browser.kill();
    await sleep(800);
  } catch (err) {
    report.error = err instanceof Error ? err.message : String(err);
    if (!JSON_OUT) {
      log('  result      FAIL — ' + report.error);
      const tail = stderr().trim().split('\n').slice(-6).join('\n');
      if (tail) log('  chrome log  ' + tail.replace(/\n/g, '\n              '));
    }
    try { browser.kill(); } catch {}
  } finally {
    if (!KEEP) {
      await sleep(300);
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
    }
    report.elapsedMs = Date.now() - started;
  }

  if (JSON_OUT) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    log('  result      ' + (report.ok ? 'PASS' : 'FAIL') + ' in ' + (report.elapsedMs / 1000).toFixed(1) + 's');
    if (KEEP) log('  profile     ' + profile);
  }
  process.exitCode = report.ok ? 0 : 1;
}

main().catch((err) => {
  process.stderr.write((err instanceof Error ? err.stack || err.message : String(err)) + '\n');
  process.exitCode = 1;
});
