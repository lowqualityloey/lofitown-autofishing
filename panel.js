// @ts-check
/* panel.js — the AutoFish control panel, injected into the lofi.town page.
 *
 * Loaded by the bookmarklet (or the userscript) from fishserve. It pulls autofish.js, session.js
 * and layout.js from the same server if they are not already on the page, then renders a
 * shadow-DOM HUD that owns the session: start/stop, length, clock window, guards, wake lock.
 *
 * Nothing here talks to the game except through window.__fish.
 */
(function () {
  'use strict';

  if (window.__panel && window.__panel.mounted) return;

  // The server that served this file is the server we talk to. Deriving it from our own
  // <script src> means the bookmarklet can point at any port (WSL forwards Windows localhost
  // into the distro, and 8731 may already be taken on the Windows side).
  // null when the panel was inlined in the userscript: there is no server to talk to, and the
  // session clock must not depend on one. Only the bookmarklet path (a real <script src>) has one.
  var BASE = (function () {
    var s = /** @type {HTMLScriptElement | null} */ (document.currentScript);
    if (s && s.src) { try { return new URL(s.src).origin; } catch (e) { /* fall through */ } }
    return null;
  })();
  var PREF_KEY = 'autofish.prefs';
  var POS_KEY = 'autofish.panel';
  var LIVE_KEY = 'autofish.live';
  // The chip must survive a navigation after a safety stop. The live heartbeat is cleared on
  // idle; this small record keeps the last named stop for the chip without resuming anything.
  var LAST_STOP_KEY = 'autofish.laststop.v1';
  var LAST_STOP_TTL_MS = 24 * 60 * 60 * 1000;
  // The seat an auto-reload returns to. The routine lives in src/travel.js + autofish.js. It is a
  // validated setting, not a constant: '' means Off (no walk), and an unknown id is refused at both
  // ends rather than silently walking to another zone.
  var RETURN_SPOT_DEFAULT = 'vivid-swamp-marlins-rear';
  var returnSpotPref = RETURN_SPOT_DEFAULT;
  var BUDGET_KEY = 'autofish:budget:v1';
  var BUDGET_PREFIX = BUDGET_KEY + ':';
  var UPDATE_CACHE_KEY = 'autofish:update:v1';
  var UPDATE_CHECK_URL = 'https://api.github.com/repos/lowqualityloey/lofitown-autofishing-dist/releases/latest';
  var UPDATE_DOWNLOAD_URL = 'https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/latest/download/autofish.user.js';
  var UPDATE_TTL_MS = 6 * 3600 * 1000;
  var RELOAD_GUARD_KEY = 'autofish:reload-guard:v1';
  var BLIND_RELOAD_KEY = 'autofish:blind-reload:v1';
  var REPAIR_BREAKER_KEY = 'autofish:repair-breaker:v1';
  var REPAIR_BREAKER_MS = 10 * 60 * 1000;
  var SOFT_REPAIR_WAIT_MS = 2000;
  // The Last run row is an aggregate store, not a second attempt log. Five receipts per profile,
  // written on pause/resume/stop/auto-reload transitions only. Same startedAt is one run across
  // any number of repairs, so a reload can never create a duplicate row.
  var RECEIPT_KEY_PREFIX = 'autofish:receipt:v1:';
  var RECEIPT_LIMIT = 5;
  // Keep the live transition buffer as bounded as the persisted copy; a long retry-heavy run must
  // not grow panel memory until it ends.
  var RECEIPT_EVENT_CAP = 80;
  /** @type {any[]} */
  var receiptRows = [];
  /** @type {any | null} */
  var receiptLatest = null;
  var receiptProfile = '';
  /** @type {any[]} */
  var receiptEvents = [];
  /** @type {any | null} */
  var receiptBest = null;
  /** @type {number | null} */
  var receiptRunStartedAt = null;
  /** @type {any | null} */
  var receiptOpenPause = null;
  var receiptBoxOpen = false;
  var speciesBoxOpen = false;
  var receiptStoreError = '';
  var RESULT_MISSING_RELOAD_GRACE_MS = 60000;   // long enough for a held run to recover on its own
  var TROPHY_DB = 'autofish:trophies:v1';
  var TROPHY_DB_VERSION = 2;
  var TROPHY_STORE = 'cards';
  var TROPHY_KEPT_STORE = 'kept';
  var TROPHY_TTL_MS = 24 * 60 * 60 * 1000;
  // Rolling 24h store cap: the single source of truth for pruning, retention text and the render
  // slice. Kept cards live in their own unlimited store, so they never count against this cap.
  var TROPHY_CAP = 250;
  // The kept collection is unbounded; its list renders in lazy pages of this many rows.
  var TROPHY_KEPT_PAGE = 24;
  // The list groups identical species+variant cards as xN, so a handful of copies is enough
  // history. Without this bound one common event fish could fill every slot.
  var TROPHY_GROUP_CAP = 3;
  // Settled cards are about 341 px content wide (357+ px PNGs); pre-settle cards were 203-322 px.
  // Flag only older small PNGs, never a 480 px capped capture.
  var TROPHY_SMALL_CAPTURE_W = 320;
  var TICK_MS = 1000;
  var LB_IDLE_MS = 3000;
  // The 3.9.100 reference card was 372x465 in the 4:5 stage. Every saved card uses that height as
  // its minimum, so a small capture is scaled up instead of staying a postage stamp.
  var TROPHY_CARD_REF_W = 372;
  var TROPHY_CARD_REF_H = 465;
  var LB_BLUR_MS = 1500;
  var FLOW_RESUME_WINDOW_MS = 15 * 60 * 1000;
  var EXTERNAL_RELOAD_WINDOW_MS = 10 * 60 * 1000;
  var EXTERNAL_RELOAD_CAP = 3;
  var TAB_KEY = 'autofish.tab.v1';
  var STORM_KEY = 'autofish.reloads.v1';
  var DEFAULT_CAPTURE_BASE = 'http://127.0.0.1:8731';

  /** @type {SessionState} */
  var state = /** @type {any} */ (null);
  var logScope = 'all';       // the rarity strip shows all-time or today
  var baseTodayMs = 0;        // fishing minutes already logged today before this session
  var budgetAt = 0;           // last periodic write of BUDGET_KEY
  var budgetDay = '';         // the local day BUDGET_KEY belongs to, for a rollover mid-run
  var banner = '';
  var bannerTone = '';        // '' | 'success'
  /** @type {number | null} */
  var bannerTimer = null;
  var clearConfirmUntil = 0;
  /** @type {number | null} */
  var clearConfirmTimer = null;
  var rareChimePref = false;
  var CHIME_TIER_KEYS = ['epic', 'legendary', 'secret', 'golden', 'shiny', 'halloween', 'christmas'];
  var CHIME_TIER_LABELS = {
    epic: 'Epic', legendary: 'Legendary', secret: 'Secret', golden: 'Golden',
    shiny: 'Shiny', halloween: 'Halloween', christmas: 'Christmas'
  };
  // The chips are seven items in a 244 px card. The full name lives in aria-label/title; the
  // visible label is the game's own three-letter tier shorthand, so no chip has to wrap.
  var CHIME_TIER_SHORT = {
    epic: 'EPI', legendary: 'LEG', secret: 'SEC', golden: 'GOL',
    shiny: 'SHI', halloween: 'HAL', christmas: 'CHR'
  };
  /** @type {Record<string, boolean>} */
  var rareChimeTiers = {};
  var rareChimeTiersStored = false;
  /** 60–180 percent. The game's own music is the reason a quiet motif is not a feature. */
  var chimeVolumePref = 100;
  CHIME_TIER_KEYS.forEach(function (kind) { rareChimeTiers[kind] = false; });
  /**
   * Migrate the old single boolean: on meant every motif, off meant silence. A stored tier map
   * wins once the owner has used the new grid.
   * @param {any} rawTiers
   * @param {boolean} legacyOn
   */
  function chimeTierPrefs(rawTiers, legacyOn) {
    var out = {};
    var map = rawTiers && typeof rawTiers === 'object' ? rawTiers : null;
    CHIME_TIER_KEYS.forEach(function (kind) { out[kind] = map ? !!map[kind] : !!legacyOn; });
    return out;
  }
  /** @param {boolean} master @param {Record<string, boolean>} tiers @param {string} kind */
  function chimeAllowed(master, tiers, kind) {
    return !!master && !!(tiers && tiers[kind]);
  }
  /** @type {any} */
  var audioCtx = null;
  /** @type {{ tag: string, url: string, checkedAt: number } | null} */
  var updateInfo = null;
  var updateChecking = false;
  var reloadBlocked = false;   // the 2/hour gate refused the auto-reload for the current hold
  var trophyCounts = { total: 0, missing: 0, Legendary: 0, Secret: 0, variant: 0, kept: 0, recent: 0, cap: TROPHY_CAP, slots: TROPHY_CAP, oldestAt: null, nextExpiryAt: null, evictAt: null };
  var trophyPopOpen = false;
  var trophyKeptLimit = TROPHY_KEPT_PAGE;
  /** @type {{ card: HTMLElement, target: number, finish: () => void } | null} */
  var cardViewAnim = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  var cardViewTimer = null;
  /** True for the first list paint of one open, so rows animate in once and not per keystroke. */
  var trophyListFresh = false;
  var trophyFilter = 'all';
  var trophyQuery = '';
  var trophySort = 'newest';
  /** @type {string[]} */
  var trophyUrls = [];
  /** @type {any[]} */
  var trophyCurrentRows = [];
  var trophyLightboxOpen = false;
  var trophyLightboxSlide = '';
  var trophyLbHintSeen = false;
  /** @type {number | null} */
  var trophyLbHintTimer = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  var trophyLbCloseTimer = null;
  var trophyLightboxIdx = 0;
  var trophyLightboxRenderSeq = 0;
  /** @type {string | null} */
  var trophyLightboxUrl = null;
  /** @type {{ fig?: HTMLElement, img?: HTMLImageElement, missing?: HTMLElement, stage: HTMLElement, rec?: any } | null} */
  var trophyFit = null;
  /** @type {HTMLElement | null} */
  var trophyLightboxReturnEl = null;
  /** @type {number | null} */
  var trophyStatusTimer = null;
  /** @type {number | null} */
  var trophyLbIdleTimer = null;
  var trophyLbHover = false;
  var cleanConfirmUntil = 0;
  /** @type {number | null} */
  var cleanConfirmTimer = null;
  var trophyCleanBusy = false;
  /** @type {number | null} */
  var tickTimer = null;
  /** @type {number | null} */
  var tickStartRaf = null;    // pending first-tick frame; see startTickLoop()
  /** @type {number | null} */
  var placeTimer = null;
  var heartbeatAt = 0;
  var autoReloadAt = 0;       // a repair reload owns the next heartbeat; see writeHeartbeat()
  var diagSent = false;       // one UI frame per session, when a run never sees a prompt
  var diagAt = 0;
  /** @type {number | null} */
  var guardTimer = null;      // its own timer: a throw inside tick() must not also disable the check
  var TICK_GUARD_MS = 5000;
  var lastTickAt = 0;         // when tick() was last entered
  /** @type {number | null} */
  var hiddenAt = null;        // wall clock when the tab went hidden; visibility events survive timer throttling
  var pageHiding = false;     // pagehide/unmount is tearing the panel down; do not open PiP
  var pipOpening = false;     // one Document PiP request is in flight
  /** @type {any} */
  var pipWin = null;          // the Document PiP window, when open
  /** @type {any} */
  var pipEls = null;          // DOM refs inside the PiP window
  var pipNotice = '';         // fallback/error text for the PiP row
  var pipMode = 'focus';      // 'focus' action crop or 'full' view; reset on each open
  var pipFallback = false;    // no readable game canvas: show the status-card layout
  var pipPreviewAttached = false;
  var pipGraceDone = false;   // a live preview frame arrived within the grace window
  var pipToastHidden = false; // the keep-open toast faded after its brief display
  var pipAttachedAt = 0;
  /** @type {any} */
  var pipStats = null;
  var pipCanvasW = 0;
  var pipCanvasH = 0;
  var PIP_FROZEN_MS = 5000;   // a ready preview that draws nothing new for this long is frozen
  var pipFrozen = false;      // preview is ready but has stopped updating
  /** @type {{ draws: number, at: number } | null} */
  var pipDrawSample = null;   // last preview draw counter and its wall-clock sample
  /** @type {{ species: string, rarity: string } | null} */
  var pipLastCatch = null;    // last catch row for the PiP chip and fallback card (memory only)
  var inTick = false;         // true while tick() is running, so PiP close cleanup does not recurse
  var tickErrors = 0;
  var lastTickError = '';
  var zombieRevives = 0;
  // The blind repair owns its own latch: a reload can take several timer ticks to navigate, and
  // the same warning must not dispatch a second stop or a second reload while it is in flight.
  var blindReloadBlocked = false;
  var dialRecalAt = 0;          // last forced dial recalibration (10 s throttle)
  var dialRecalFails = 0;       // consecutive recalibration failures in the current finding
  var continueAfterReload = 'ask';   // Off / Ask / Auto; Ask is the default
  /** @type {any} */
  var softRepair = null;        // the queued repair reload, waiting on the soft ladder
  /** @type {any} */
  var lastBlindReload = null;
  /** @type {any} */
  var lastExternalReload = null;
  /** @type {any} */
  var pendingContinue = null;   // an Ask offer that must survive a second reload
  /** @type {string | null} */
  var pageNavTypeCache = null;
  var healthTickErrors = -1;   // tickErrors seen by the previous health check
  var panelErrorChecks = 0;    // consecutive health checks with a growing error count / dead tick
  /** @type {number[]} */
  var reviveTimes = [];       // rolling window for the crash-loop cap; an accepted Start clears it
  /** @type {StallEvidence | null} */
  var lastStall = null;       // the last paused cast-stall incident, kept after the hold and the stop
  var stallRecordedAt = 0;    // state.pausedAt of the incident already recorded
  /** @type {WakeLockSentinel | null} */
  var wakeSentinel = null;
  /** @type {Point | null} */
  var dragged = null;         // {x, y} once the user moved the panel
  /** @type {any} */
  var dragging = null;
  var placed = false;         // keep a clear position instead of snapping back when a card clears
  var collapsed = false;
  var layoutDirty = true;     // place only when layout, viewport or fishing zone changed
  var lastLayoutViewport = '';
  var lastLayoutZone = '';
  // The owner opened it. The game's zones can leave the layout no room, and that used to collapse
  // the panel again inside the same place() call - a pill that looks clickable and does nothing.
  // An overlapping panel the owner asked for beats a panel that refuses to open.
  var userExpanded = false;
  /** @type {HTMLDivElement | null} */
  var host = null;
  /** @type {ShadowRoot | null} */
  var root = null;
  /** @type {Record<string, any>} */
  var ui = {};

  /* ------------------------------------------------------------- deps ----- */

  /** @param {string} src @returns {Promise<void>} */
  function loadScriptFrom(src) {
    return new Promise(/** @param {(v?: void) => void} res */ function (res, rej) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('cannot load ' + src)); };
      document.head.appendChild(s);
    });
  }

  /** One of our own files, from the server that served this panel. */
  function loadScript(name, url) {
    return loadScriptFrom(BASE + url + '?t=' + Date.now());
  }

  async function deps() {
    if (window.__fish && window.AutoFishSession && window.AutoFishLayout) return;
    if (!BASE) throw new Error('this panel has no server to load its dependencies from');
    if (!window.__fish) await loadScript('autofish', '/autofish.js');
    if (!window.AutoFishSession) await loadScript('session', '/session.js');
    if (!window.AutoFishLayout) await loadScript('layout', '/layout.js');
  }

  /* ------------------------------------------------------------ prefs ----- */

  function readJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v || fallback; } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  /** The travel registry, or {} when this page has no travel module (a bare panel fetch). */
  function travelSpots() {
    try {
      var T = window.AutoFishTravel;
      return (T && T.SPOTS) ? T.SPOTS : {};
    } catch (e) { return {}; }
  }

  /** A known spot, or null. A saved pref or a reload heartbeat is data, not an instruction to walk
   * somewhere else: an unknown id must fail loudly, never fall back to another zone. */
  function resolveReturnSpot(id) {
    var spots = travelSpots();
    return (typeof id === 'string' && id && spots[id]) ? spots[id] : null;
  }

  function loadPrefs() {
    var p = readJSON(PREF_KEY, {});
    var prefs = {};
    prefs.mode = p.mode === 'flow' ? 'flow' : 'timed';
    ['durationMs', 'cooldownMs', 'dailyCapMs'].forEach(function (k) {
      if (typeof p[k] === 'number') prefs[k] = p[k];
    });
    if (p.window && p.window.start && p.window.stop) {
      prefs.window = { on: !!p.window.on, start: p.window.start, stop: p.window.stop };
    }
    // Continue after reload: Off / Ask / Auto. A stored three-way value wins; an older profile
    // maps its on/off toggle to Ask/Off; a fresh profile starts at Ask.
    var cont = p.continueAfterReload;
    if (cont !== 'off' && cont !== 'ask' && cont !== 'auto') {
      cont = Object.prototype.hasOwnProperty.call(p, 'resumeAfterReload')
        ? (p.resumeAfterReload ? 'ask' : 'off')
        : 'ask';
    }
    prefs.continueAfterReload = cont;
    prefs.resumeAfterReload = cont !== 'off';
    prefs.autoRecover = p.autoRecover !== false;   // on by default: a stuck catch has no other exit
    prefs.inPlaceRecover = p.inPlaceRecover === true;   // opt-in (spec 2026-12-20): the one place the bot calls the game
    // '' is a real choice (Off). Any other id must name a spot this build knows; an unknown value
    // is dropped back to the default here rather than walking the character to another zone.
    prefs.returnSpot = p.returnSpot === '' ? '' : (resolveReturnSpot(p.returnSpot) ? p.returnSpot : RETURN_SPOT_DEFAULT);
    var capOn = p.localCapture !== undefined ? !!p.localCapture : !!(p.postCatches || p.overnight);
    prefs.localCapture = capOn;
    prefs.postCatches = capOn;
    prefs.overnight = capOn;
    prefs.hideUpsell = !!p.hideUpsell;
    prefs.focusMode = !!p.focusMode;
    prefs.rareChime = !!p.rareChime;
    prefs.rareChimeTiers = chimeTierPrefs(p.rareChimeTiers, !!p.rareChime);
    prefs.rareChimeTiersStored = !!(p.rareChimeTiers && typeof p.rareChimeTiers === 'object');
    var chimeVol = Number(p.chimeVolume);
    prefs.chimeVolume = isFinite(chimeVol) ? Math.min(180, Math.max(60, Math.round(chimeVol / 5) * 5)) : 100;
    prefs.autoClaim = !!p.autoClaim;
    if (typeof p.overnightBase === 'string') prefs.overnightBase = p.overnightBase;
    if (typeof p.hiddenStopMs === 'number') prefs.hiddenStopMs = p.hiddenStopMs;
    prefs.chain = !!p.chain;
    if (p.profile) prefs.profile = String(p.profile);
    return prefs;
  }

  function savePrefs() {
    if (!window.__panel) window.__panel = {};
    var capOn = !!overnightPref;
    writeJSON(PREF_KEY, {
      mode: state.mode === 'flow' ? 'flow' : 'timed',
      durationMs: state.durationMs,
      cooldownMs: state.cooldownMs,
      dailyCapMs: state.dailyCapMs,
      hiddenStopMs: state.hiddenStopMs,
      chain: !!state.chain,
      window: state.window,
      continueAfterReload: continueAfterReload,
      resumeAfterReload: continueAfterReload !== 'off',
      autoRecover: autoRecoverOn(),
      inPlaceRecover: inPlaceOn(),
      returnSpot: returnSpotPref,
      localCapture: capOn,
      postCatches: capOn,
      overnight: capOn,
      hideUpsell: !!window.__panel.hideUpsell,
      focusMode: !!focusPref,
      rareChime: !!rareChimePref,
      rareChimeTiers: Object.assign({}, rareChimeTiers),
      chimeVolume: chimeVolumePref,
      autoClaim: !!autoClaimPref,
      overnightBase: captureBase || '',
      profile: (window.__fish && window.__fish.logProfile) ? window.__fish.logProfile() : 'default'
    });
  }

  /* ------------------------------------------------------------ budget ---- */
  /*
   * Today's fishing time and the cooldown are local facts, not server facts. They used to live
   * only in memory (cooldown) or only in fishserve's sessions.csv (today's minutes), so a reload
   * reset the cap to zero and skipped the cooldown entirely. The server is still written to, but
   * it is a mirror: the browser now knows the budget with or without it.
   */
  /** The budget follows the profile: two accounts in one browser must not share a daily cap. */
  function profileName() {
    try {
      var f = fish();
      return (f && f.logProfile) ? f.logProfile() : 'default';
    } catch (e) { return 'default'; }
  }

  /* ------------------------------------------------------------ receipts --- */

  /** The pure summarizer. A missing module degrades to no row, never to a page error. */
  function receiptApi() {
    return window.AutoFishReceipt || null;
  }

  function receiptKey(profile) {
    var api = receiptApi();
    if (api && api.keyFor) return api.keyFor(profile || profileName());
    return RECEIPT_KEY_PREFIX + (profile || profileName() || 'default');
  }

  /** Last completed receipt; an open draft is not a last run until it closes. */
  function setReceiptLatestFromRows() {
    receiptLatest = null;
    for (var i = 0; i < receiptRows.length; i++) {
      if (!receiptRows[i].open) { receiptLatest = receiptRows[i]; break; }
    }
  }

  /** Absent, malformed and oversized storage all read as an empty/short list. */
  function loadReceipts(profile) {
    receiptProfile = profile || profileName();
    receiptStoreError = '';
    /** @type {string | null} */
    var raw = null;
    try { raw = localStorage.getItem(receiptKey(receiptProfile)); } catch (e) { receiptStoreError = String((e && e.message) || e); }
    var api = receiptApi();
    receiptRows = api && api.normalizeList ? api.normalizeList(raw, RECEIPT_LIMIT) : [];
    setReceiptLatestFromRows();
  }

  /** Storage may be blocked or full; the panel keeps the in-memory list and says so once in Diagnostics. */
  function saveReceipts() {
    try {
      localStorage.setItem(receiptKey(receiptProfile), JSON.stringify(receiptRows));
      receiptStoreError = '';
      return true;
    } catch (e) {
      receiptStoreError = String((e && e.message) || e);
      return false;
    }
  }

  /** A fish only belongs to this run when it landed after the run's own start. */
  function updateReceiptBest(row) {
    if (!row || !state || !state.startedAt) return;
    var at = typeof row.t === 'number' ? row.t : Date.now();
    if (at < state.startedAt) return;
    var kg = typeof row.weightKg === 'number' && isFinite(row.weightKg) ? row.weightKg : null;
    if (kg == null && window.AutoFishLedger && window.AutoFishLedger.parseWeightKg) {
      try { kg = window.AutoFishLedger.parseWeightKg(row.weight); } catch (e) { kg = null; }
    }
    var api = receiptApi();
    if (!api) return;
    var candidate = {
      species: row.species || 'Unknown', rarity: row.rarity || null,
      weightKg: kg, weight: row.weight || null, at: at
    };
    receiptBest = api.merge(
      { startedAt: state.startedAt, endedAt: at, bestCatch: receiptBest, events: [], reloads: [] },
      { startedAt: state.startedAt, endedAt: at, bestCatch: candidate, events: [], reloads: [] }
    ).bestCatch;
  }

  function receiptExport() {
    try {
      var raw = fish() && fish().exportRun ? fish().exportRun() : null;
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  /** One shape for drafts and finals; the caller decides open/endedAt and the exact fishing time. */
  function buildReceipt(open, endedAt, session) {
    var api = receiptApi();
    if (!api || !api.summarize) return null;
    var exp = receiptExport();
    /** @type {FishStatus | null} */
    var status = null;
    try { status = fish() && fish().status ? fish().status() : null; } catch (e) { status = null; }
    var startedAt = (session && session.startedAt) || receiptRunStartedAt ||
      (exp && exp.startedAt ? Date.parse(exp.startedAt) : null);
    if (!startedAt) return null;
    var r = api.summarize({
      version: (fish() && fish().version) || (exp && exp.version) || null,
      profile: receiptProfile || profileName(),
      export: exp,
      session: {
        startedAt: startedAt,
        fishingMs: session && session.fishingMs != null ? session.fishingMs : 0,
        mode: (session && session.mode) || (state && state.mode),
        stopReason: (session && session.stopReason) || (state && state.stopReason),
      },
      endedAt: endedAt,
      events: receiptEvents.slice(),
      reloads: receiptEvents.filter(function (e) { return e.type === 'reload'; }),
      bestCatch: receiptBest,
      guard: guardDiag(),
      blind: blindDiag(),
      lastBlindReload: lastBlindReload,
      lastStall: lastStall,
      lastResultMissing: receiptHold(status ? (status.resultMissingAttempt || status.lastResultMissing) : null),
      open: !!open,
    });
    if (r) r.profile = receiptProfile || profileName();
    return r;
  }

  function receiptFishingMs(session) {
    var s = session || state;
    if (!s) return 0;
    var ms = typeof s.fishingMs === 'number' ? s.fishingMs : 0;
    if (s.phase === 'running' && s.lastTickAt != null) ms += Math.max(0, Date.now() - s.lastTickAt);
    return Math.max(0, ms);
  }

  function receiptNowSession() {
    return state ? {
      startedAt: state.startedAt, fishingMs: receiptFishingMs(state),
      mode: state.mode, stopReason: state.stopReason
    } : null;
  }

  /** Close the open pause bucket at a transition, never on a tick. */
  function closeReceiptPause(at) {
    if (!receiptOpenPause) return;
    receiptOpenPause.ms = Math.max(0, at - receiptOpenPause.at);
    receiptOpenPause = null;
  }

  function pushReceiptEvent(e) {
    receiptEvents.push(e);
    if (receiptEvents.length > RECEIPT_EVENT_CAP) {
      receiptEvents.splice(0, receiptEvents.length - RECEIPT_EVENT_CAP);
    }
  }

  function recordReceiptPause(at, reason) {
    closeReceiptPause(at);
    receiptOpenPause = { at: at, type: 'pause', reason: reason || 'other' };
    pushReceiptEvent(receiptOpenPause);
  }

  function recordReceiptResume(at) {
    closeReceiptPause(at);
    pushReceiptEvent({ at: at, type: 'resume', reason: null });
  }

  function recordReceiptReload(reason, outcome, continued, at) {
    closeReceiptPause(at);
    pushReceiptEvent({
      at: at || Date.now(), type: 'reload', reason: reason || 'unknown',
      outcome: outcome || 'reloaded', continued: continued !== false
    });
  }

  /** A navigation that throws must not leave the receipt claiming it reloaded. */
  function amendReceiptReload(outcome, continued, at) {
    for (var i = receiptEvents.length - 1; i >= 0; i--) {
      if (receiptEvents[i] && receiptEvents[i].type === 'reload') {
        receiptEvents[i].outcome = outcome;
        receiptEvents[i].continued = continued !== false;
        if (at) receiptEvents[i].at = at;
        break;
      }
    }
  }

  function persistReceiptDraft(at) {
    var api = receiptApi();
    if (!receiptRunStartedAt || !api) return;
    var r = buildReceipt(true, at || Date.now(), receiptNowSession());
    if (!r) return;
    receiptRows = api.upsert(receiptRows, r, RECEIPT_LIMIT);
    setReceiptLatestFromRows();
    saveReceipts();
  }

  function beginReceiptRun(startedAt, at) {
    if (!startedAt || receiptRunStartedAt === startedAt) return;
    /** @type {any} */
    var prior = null;
    for (var i = 0; i < receiptRows.length; i++) if (receiptRows[i].startedAt === startedAt) { prior = receiptRows[i]; break; }
    receiptEvents = prior && Array.isArray(prior.events) ? prior.events.slice() : [];
    receiptBest = prior ? prior.bestCatch : null;
    receiptRunStartedAt = startedAt;
    receiptOpenPause = null;
    // A run that was never resumed is still one stopped run. Close its draft when a new run begins,
    // rather than letting an invisible open row accumulate forever.
    var changed = false;
    for (var j = 0; j < receiptRows.length; j++) {
      if (receiptRows[j].open && receiptRows[j].startedAt !== startedAt) {
        receiptRows[j].open = false;
        receiptRows[j].stopReason = receiptRows[j].stopReason || 'reload';
        // A reload was recorded optimistically before navigation. If the next run has a different
        // start, the restored run did not continue: its last reload must say so, not "same run".
        var priorReloads = receiptRows[j].reloads || [];
        if (priorReloads.length) priorReloads[priorReloads.length - 1].continued = false;
        var priorEvents = receiptRows[j].events || [];
        for (var k = priorEvents.length - 1; k >= 0; k--) {
          if (priorEvents[k] && priorEvents[k].type === 'reload') {
            priorEvents[k].continued = false;
            break;
          }
        }
        changed = true;
      }
    }
    if (changed) saveReceipts();
  }

  /** The reducer says a run ended; the receipt finalizes once, with the exact pre-stop fishing time. */
  function finalizeReceipt(before, after, at) {
    if (!before || !before.startedAt) return;
    if (receiptRunStartedAt !== before.startedAt) beginReceiptRun(before.startedAt, at);
    closeReceiptPause(at);
    pushReceiptEvent({ at: at, type: 'stop', reason: (after && after.stopReason) || before.stopReason || 'user' });
    var fishingMs = receiptFishingMs(before);
    var api = receiptApi();
    if (!api) return;
    var r = buildReceipt(false, at, {
      startedAt: before.startedAt, fishingMs: fishingMs, mode: before.mode,
      stopReason: (after && after.stopReason) || before.stopReason || null
    });
    if (!r) return;
    receiptRows = api.upsert(receiptRows, r, RECEIPT_LIMIT);
    setReceiptLatestFromRows();
    saveReceipts();
    receiptRunStartedAt = null;
    receiptEvents = [];
    receiptBest = null;
    receiptOpenPause = null;
    markPanelDirty();
  }

  /** Observe only real phase changes; this is the one place transitions become receipt work. */
  function observeReceiptTransition(before, after, fact) {
    if (!before || !after) return;
    var at = Number(fact && fact.at) || Date.now();
    var wasActive = before.phase === 'running' || before.phase === 'paused' || before.phase === 'waiting';
    var isActive = after.phase === 'running' || after.phase === 'paused' || after.phase === 'waiting';
    if (after.startedAt && isActive && receiptRunStartedAt !== after.startedAt) {
      beginReceiptRun(after.startedAt, at);
      persistReceiptDraft(at);
    }
    if (wasActive && !isActive) {
      rememberStopReason(after.stopReason, at);
      finalizeReceipt(before, after, at);
      return;
    }
    if (before.phase !== 'paused' && after.phase === 'paused') {
      recordReceiptPause(at, after.pauseReason);
      persistReceiptDraft(at);
    } else if (before.phase === 'paused' && after.phase === 'running') {
      recordReceiptResume(at);
      persistReceiptDraft(at);
    } else if (before.phase === 'paused' && after.phase === 'paused' && before.pauseReason !== after.pauseReason) {
      recordReceiptPause(at, after.pauseReason);
      persistReceiptDraft(at);
    }
  }
  function budgetKey() {
    var p = profileName();
    return p === 'default' ? BUDGET_KEY : BUDGET_PREFIX + p;
  }

  function loadBudget() {
    var b = readJSON(budgetKey(), null) || {};
    var today = dayKey();
    var ms = typeof b.ms === 'number' && isFinite(b.ms) ? b.ms : 0;
    if (b.day && b.day !== today) ms = 0;              // a new day starts at zero
    var cd = typeof b.cooldownUntil === 'number' && b.cooldownUntil > Date.now() ? b.cooldownUntil : null;
    return { day: today, ms: ms, cooldownUntil: cd };
  }

  /** The part of the live session that belongs to the current local day. A run that started before
   * midnight carries the rest; only today's share may spend today's cap or be stored under today. */
  function todaySessionMs() {
    return Math.max(0, (state.fishingMs || 0) - (state.carriedMs || 0));
  }

  function syncBudget() {
    if (!state) return;
    baseTodayMs = state.todayMs || 0;
    writeJSON(budgetKey(), {
      day: dayKey(),
      ms: Math.round((state.todayMs || 0) + todaySessionMs()),
      cooldownUntil: state.phase === 'cooldown' && state.cooldownUntil ? state.cooldownUntil : null
    });
  }

  /* ------------------------------------------------ cozier upsell hider --- */
  /*
   * A free account that joins a focus session gets a full-screen "Fish while you focus with
   * Cozier" modal. It cannot be dismissed — closing it re-mounts it within a second — and its
   * scrim covers the game canvas, so it also swallows every click meant for the water.
   *
   * Hiding it is COSMETIC ONLY. The game itself refuses the cast for a free account in a focus
   * session: measured 2026-10-28, 25+ minutes in-session with the modal hidden, real pointer
   * clicks and Space presses gave 0 dials, while the same bot fished normally outside a session.
   * What this buys is a clear view and working clicks while the session runs; it does not and
   * cannot restore focus fishing.
   *
   * The overlay root is React's own node and may be reused for other modals, so it is tagged only
   * while the upsell's description paragraph is actually on screen, and the tag is dropped again
   * as soon as it is gone. Off by default (pref `hideUpsell`).
   */
  var UPSELL_ID = 'focus-fishing-upgrade-description';
  var UPSELL_ATTR = 'data-autofish-upsell';
  var upsellOn = false;
  /** @type {number | null} */
  var upsellTimer = null;

  function upsellRoot() {
    var desc = document.getElementById(UPSELL_ID);
    if (!desc) return null;
    // display:none from our own tag would empty getClientRects() and make the sweep untag the root
    // it just tagged, i.e. show the modal again every 500 ms. A root we are hiding still counts.
    if (!desc.closest('[' + UPSELL_ATTR + ']') && !desc.getClientRects().length) return null;
    /** @type {HTMLElement | null} */
    var node = desc;
    /** @type {HTMLElement | null} */
    var top = null;
    while (node && node !== document.documentElement) {
      var style = getComputedStyle(node);
      if (style.position === 'fixed' && String(node.className || '').indexOf('inset-0') !== -1) top = node;
      node = node.parentElement;
    }
    return top;
  }

  function sweepUpsell() {
    var target = upsellRoot();
    var marked = document.querySelectorAll('[' + UPSELL_ATTR + ']');
    for (var i = 0; i < marked.length; i++) {
      if (marked[i] !== target) marked[i].removeAttribute(UPSELL_ATTR);
    }
    if (target && !target.hasAttribute(UPSELL_ATTR)) target.setAttribute(UPSELL_ATTR, '');
  }

  function renderUpsellToggle() {
    if (!ui.upsellToggle) return;
    if (ui.upsellToggle.textContent !== (upsellOn ? 'on' : 'off')) ui.upsellToggle.textContent = upsellOn ? 'on' : 'off';
    if (ui.upsellToggle.style.color !== (upsellOn ? '#5ad18b' : '#9aa4ae')) ui.upsellToggle.style.color = upsellOn ? '#5ad18b' : '#9aa4ae';
    if (ui.upsellToggle.getAttribute('aria-pressed') !== (upsellOn ? 'true' : 'false')) ui.upsellToggle.setAttribute('aria-pressed', upsellOn ? 'true' : 'false');
  }

  function setUpsellHidden(on) {
    upsellOn = !!on;
    if (window.__panel) window.__panel.hideUpsell = upsellOn;
    var css = document.getElementById('autofish-upsell-css');
    var marked = document.querySelectorAll('[' + UPSELL_ATTR + ']');
    if (upsellOn) {
      if (!css) {
        css = document.createElement('style');
        css.id = 'autofish-upsell-css';
        css.textContent = '[' + UPSELL_ATTR + ']{display:none!important}';
        document.head.appendChild(css);
      }
      sweepUpsell();
      if (!upsellTimer) upsellTimer = setInterval(sweepUpsell, 500);
    } else {
      if (upsellTimer) { clearInterval(upsellTimer); upsellTimer = null; }
      for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(UPSELL_ATTR);
      if (css) css.remove();
    }
    renderUpsellToggle();
  }

  /* ---------------------------------------------- focus-session notice ---- */
  /*
   * The game publishes the session clock in the page title ("12:34 FOCUS | lofi.town") and drops it
   * when the session ends, so the title is the only signal a page script can see. It matters because
   * focus fishing is a Cozier perk: a free account can join a session and press Start, and the run
   * will look perfectly alive (presses climb, dials do not) while the game refuses every cast. Both
   * the bot and six hand inputs produced 0 dials in 25+ minutes on 2026-10-28.
   *
   * So the panel says it out loud instead of leaving the user to wonder. It does not refuse to
   * start: a Cozier subscriber can fish in a session, and the panel cannot read the account type.
   * The run watchdog already pauses after a run of no catches (pauseReason 'no-catch'), which keeps
   * a gated session from burning the whole budget.
   */
  var FOCUS_NOTE = 'focus session active — focus fishing needs Cozier, casts are refused; "Pause & hide in focus" (Session & guards) pauses the run and hides the prompt';

  function inFocusSession() {
    try { return /\bFOCUS\b/.test(document.title); } catch (e) { return false; }
  }

  /* ---------------------------------------------- focus mode (3.9.34) ---- */
  /*
   * The ask: stop fishing, run a focus session (solo or together), and do not see the REEL!/CAST!
   * bubble until the session ends. Two halves.
   *
   * The pause is exact: a 'focus' pause reason holds the clock and the core, is not retryable, and
   * only the toggle or the session ending lifts it (session.js).
   *
   * The bubble is painted into the game's canvas, so the only way to hide it is to erase its pixels
   * after the game draws them. 3.9.41 tries exactly that: while the hold is engaged the core clears
   * the prompt's rect in its post-render hook (gl scissor + clear), on the prompt's own canvas only.
   * Nothing is drawn over the game. Where the game merges the prompt into the world canvas the core
   * refuses - a clear there would leave a hole in the scenery - and the prompt stays visible, which
   * is the fallback. The hold itself is unchanged by any of this: it pauses, and the mask is only a
   * visual extra that can be dropped without touching the pause.
   */
  var focusOn = false;       // the hold is engaged right now
  var autoClaimPref = false; // D2: opt-in auto-claim of completed quests - off until the owner turns it on
  /** @type {Record<string, boolean>} */
  var claimDone = {};        // objectives already claimed this page-load (dedupe)
  /** @type {{ lastPass: any, log: any[] }} */
  var claimState = { lastPass: null, log: [] };
  /** @type {number | null} */
  var claimTimer = null;     // the 60 s claim scheduler, armed only while the pref is on
  var focusPref = false;     // the user's setting: pause in focus sessions. A session ending releases
                             // the hold; it must never change this, or the next session never engages.
  var focusSawSession = false;

  function renderFocusToggle() {
    if (!ui.focusToggle) return;
    if (ui.focusToggle.textContent !== (focusOn ? 'on' : 'off')) ui.focusToggle.textContent = focusOn ? 'on' : 'off';
    if (ui.focusToggle.style.color !== (focusOn ? '#5ad18b' : '#9aa4ae')) ui.focusToggle.style.color = focusOn ? '#5ad18b' : '#9aa4ae';
    if (ui.focusToggle.getAttribute('aria-pressed') !== (focusOn ? 'true' : 'false')) ui.focusToggle.setAttribute('aria-pressed', focusOn ? 'true' : 'false');
    renderFocusStatus();
  }

  /**
   * Say what the hide half is doing, without pretending. The core reports whether it can act on
   * this game layout at all; a merged world/UI canvas cannot be cleared without punching a hole in
   * the scenery, so the pause stays and the prompt is honestly still visible.
   */
  function renderFocusStatus() {
    if (!ui.focusStatus) return;
    if (!focusOn) {
      if (ui.focusStatus.className !== 'focus-status hide') ui.focusStatus.className = 'focus-status hide';
      if (ui.focusStatus.textContent !== '') ui.focusStatus.textContent = '';
      if (ui.focusStatus.hasAttribute('title')) ui.focusStatus.removeAttribute('title');
      return;
    }
    /** @type {any} */
    var pm = null;
    try { pm = (window.__fish && window.__fish.promptMask) ? window.__fish.promptMask() : null; } catch (e) { pm = null; }
    var line = 'prompt hidden';
    var tone = 'on';
    var title = 'the CAST!/REEL! bubble and the lure/bait icon are cleared on the game\'s sparse UI layer while this hold is on';
    if (pm && pm.reason === 'merged') {
      line = 'prompt visible — merged game layer';
      tone = 'warn';
      title = 'this game layout paints the prompt into the world canvas; hiding it would leave a hole in the scenery, so the pause stays and the prompt remains visible';
    } else if (pm && pm.eligible === false) {
      // The core has not found a usable UI layer yet. That is not proof the game merged its
      // canvases, so say what is actually known instead of claiming a merged layout.
      line = 'waiting for the game UI';
      tone = '';
      title = 'the game\'s UI canvas is not ready; the hold will hide the prompt when it finds one';
    } else if (pm && pm.on && !pm.hidden) {
      // The rects were found but their clear did not take (the canvas refused or threw), so the
      // prompt is still painted. Saying "prompt hidden" here would be a claim the panel cannot back up.
      line = 'prompt visible — the UI clear failed';
      tone = 'warn';
      title = 'the game UI layer was found, but clearing the prompt rects did not take effect; the pause stays and the prompt remains visible';
    } else if (!pm || !(pm.on || (pm.rects && pm.rects.length))) {
      line = 'waiting for the prompt';
      tone = '';
      title = 'the hold will hide the next CAST!/REEL! bubble and any sparse UI element it sees';
    }
    // This node is aria-live. A one-second render with the same state must not replace the text
    // node and make a screen reader announce the unchanged status again.
    if (ui.focusStatus.textContent !== line) ui.focusStatus.textContent = line;
    var nextClass = 'focus-status' + (tone ? ' ' + tone : '');
    if (ui.focusStatus.className !== nextClass) ui.focusStatus.className = nextClass;
    if (ui.focusStatus.title !== title) ui.focusStatus.title = title;
  }

  /* ------------------------------------------------------------- PiP ----- */
  /* Document PiP keeps a hidden tab rendering while its small always-on-top window stays open.
   * The core owns the single fishingVisible() rule; these wrappers only ask it and keep the
   * panel's own UI/cleanup in sync. document.visibilityState is never spoofed.
   *
   * The window shows a live mirror of the game canvases when the core can supply one. A small
   * status chip, an always-visible toolbar (Focus/Full view, Pause/Resume, Stop and Reload game
   * when a hold needs it) and a brief keep-open toast sit over the view; if no game canvas is
   * readable, the old centered status card is the fallback with the same controls. */
  function pipActiveNow() {
    try {
      var f = window.__fish;
      if (f && typeof f.pipActive === 'function') return !!f.pipActive();
    } catch (e) {}
    try {
      var dp = /** @type {any} */ (window).documentPictureInPicture;
      var w = dp && dp.window;
      return !!(w && !w.closed);
    } catch (e) { return false; }
  }

  function fishingVisibleNow() {
    try {
      var f = window.__fish;
      if (f && typeof f.fishingVisible === 'function') return !!f.fishingVisible();
    } catch (e) {}
    return document.visibilityState === 'visible';
  }

  /** Empty when Document PiP can open; otherwise the unsupported-browser message. */
  function pipUnsupportedMessage() {
    /** @type {any} */
    var dp = null;
    try {
      dp = /** @type {any} */ (window).documentPictureInPicture;
      if (dp && typeof dp.requestWindow === 'function') return '';
    } catch (e) {}
    return 'PiP needs desktop Chrome, Edge, or Brave — the Document Picture-in-Picture API is ' +
      (dp ? 'present, but requestWindow is missing' : 'missing') + '. Keep this tab visible.';
  }

  function pipReasonLabel(reason) {
    if (reason === 'result-missing') return 'waiting for game result';
    if (reason === 'cast-stall') return 'cast stalled';
    if (!reason) return '';
    return String(reason);
  }

  function pipPauseReasonText(reason) {
    if (reason === 'hidden') return 'The game tab is hidden — keep this window open';
    if (reason === 'focus') return 'Focus session — use Resume to continue';
    if (reason === 'result-missing') return 'Reload the game tab to clear the stuck catch';
    if (reason === 'cast-stall') return 'Cast stalled — use Resume or reload the game tab';
    return reason ? ('Paused: ' + reason + ' — use Resume to continue') : 'Use Resume to continue';
  }

  /** Run-time text for the PiP chip and card, matching the main panel's left metric. */
  function pipRunText() {
    if (!state) return '';
    if (state.mode === 'flow') {
      if (state.phase === 'running') return minutesText(state.fishingMs || 0) + ' flow';
      if (state.phase === 'paused') return minutesText(state.fishingMs || 0) + ' paused';
      return 'flow';
    }
    if (state.phase === 'running' || state.phase === 'paused') {
      return minutesText(Math.max(0, (state.durationMs || 0) - (state.fishingMs || 0))) + ' left';
    }
    return '';
  }

  /** Catches per hour once the run has at least one minute and one catch; empty otherwise. */
  function pipRateText() {
    if (!state) return '';
    var fishingMs = Number(state.fishingMs) || 0;
    var catches = Number(state.catchCount) || 0;
    if (catches <= 0 || fishingMs < 60000) return '';
    return Math.round(catches * 3600000 / fishingMs) + '/h';
  }

  /** Last catch species and rarity, or empty before the first catch. */
  function pipLastCatchText() {
    if (!pipLastCatch || !pipLastCatch.species) return '';
    return 'Last: ' + pipLastCatch.species + (pipLastCatch.rarity ? ' · ' + pipLastCatch.rarity : '');
  }

  /** Remember one catch row in memory for the PiP chip and fallback card. */
  function pipRememberCatch(row) {
    if (!row || !row.species) return;
    var rarity = row.rarity ? String(row.rarity) : '';
    if (rarity === 'Unknown') rarity = 'rarity unknown';
    pipLastCatch = { species: String(row.species), rarity: rarity };
  }

  /** Seed the last-catch line from the ledger; force refreshes it after a profile switch. */
  function pipSeedLastCatch(force) {
    if (pipLastCatch && !force) return;
    pipLastCatch = null;
    var log = currentLog();
    var last = /** @type {any} */ (log && log.last);
    if (last && last.species) pipRememberCatch({ species: last.species, rarity: last.rarity });
  }

  /** Clear the frozen-preview state on fallback, close or reattach. */
  function resetPipFrozen() {
    pipFrozen = false;
    pipDrawSample = null;
  }

  /**
   * Watch the preview draw counter on the wall clock. A ready preview that has not drawn a new
   * frame for PIP_FROZEN_MS is frozen; a new draw, fallback, close or reattach clears it.
   */
  function updatePipFrozen(st) {
    var nowMs = Date.now();
    if (!pipPreviewAttached || pipFallback || !st || st.active === false || st.ready !== true || typeof st.draws !== 'number') {
      resetPipFrozen();
      return;
    }
    var draws = Number(st.draws) || 0;
    if (!pipDrawSample || draws !== pipDrawSample.draws) {
      pipDrawSample = { draws: draws, at: nowMs };
      pipFrozen = false;
      return;
    }
    if (nowMs - pipDrawSample.at >= PIP_FROZEN_MS) pipFrozen = true;
  }

  /** Shared inputs for the blind/panel-error Reload game hatch (main panel + PiP). */
  function reloadHatchNow(status) {
    /** @type {number | null} */
    var blindMs = null;
    try {
      if (window.AutoFishSession && window.AutoFishSession.blindWarning) {
        blindMs = window.AutoFishSession.blindWarning(blindFacts(status));
      }
    } catch (e) { blindMs = null; }
    var blindNote = blindMs != null
      ? 'detector blind for ' + Math.floor(blindMs / 60000) + ' min — reload the game tab, then sit on a chair by the water'
      : '';
    var panelError = String(banner || '').indexOf('panel error') === 0;
    var phase = state ? state.phase : 'idle';
    var active = phase === 'running' || phase === 'paused';
    return {
      blindMs: blindMs,
      blindNote: blindNote,
      panelError: panelError,
      blindOrError: active && !!(blindNote || panelError),
    };
  }

  /**
   * Why the main panel would offer its Reload game hatch right now, or '' when it would not.
   * A result-missing hold owns its own reload; blind and panel-error holds share manualReloadGame.
   */
  function pipReloadWhy(status) {
    if (!state) return '';
    if (resultMissingNow()) return 'result-missing';
    var hatch = reloadHatchNow(status);
    if (!hatch.blindOrError) return '';
    return hatch.panelError ? 'panel-error' : 'detector-blind';
  }

  function pipContentSize() {
    var w = 0, h = 0;
    try {
      if (pipWin && !pipWin.closed) {
        w = Number(pipWin.innerWidth) || 0;
        h = Number(pipWin.innerHeight) || 0;
        if (!(w > 0) && pipEls && pipEls.stage && pipEls.stage.getBoundingClientRect) {
          var r = pipEls.stage.getBoundingClientRect();
          w = Number(r.width) || 0;
          h = Number(r.height) || 0;
        }
      }
    } catch (e) {}
    return { w: w > 0 ? w : 360, h: h > 0 ? h : 230 };
  }

  /** Size the preview backing store to the window, capped so a large PiP window stays cheap. */
  function resizePipCanvas() {
    if (!pipWin || pipWin.closed || !pipEls || !pipEls.canvas) return;
    var size = pipContentSize();
    var w = size.w, h = size.h;
    var dpr = 1;
    try { dpr = Math.min(1.5, Math.max(1, Number(pipWin.devicePixelRatio) || 1)); } catch (e) {}
    var cw = Math.min(480, Math.max(120, w));
    var ch = Math.max(80, h * (cw / w));
    var bw = Math.max(2, Math.round(cw * dpr));
    var bh = Math.max(2, Math.round(ch * dpr));
    if (pipEls.canvas.width !== bw) pipEls.canvas.width = bw;
    if (pipEls.canvas.height !== bh) pipEls.canvas.height = bh;
    pipCanvasW = bw;
    pipCanvasH = bh;
  }

  /** True when the PiP window itself has focus; the game tab then has none. */
  function pipWindowFocused(win) {
    try {
      var d = win && !win.closed ? win.document : null;
      return !!(d && typeof d.hasFocus === 'function' && d.hasFocus());
    } catch (e) { return false; }
  }

  /** Focus/blur on the PiP window re-render the root class that reveals the controls. */
  function hookPipFocus(win) {
    if (!pipEls || !win) return;
    try {
      pipEls.focusHandler = function () {
        if (pipWin && !pipWin.closed) renderPip();
      };
      win.addEventListener('focus', pipEls.focusHandler);
      win.addEventListener('blur', pipEls.focusHandler);
    } catch (e) {}
  }

  function unhookPipFocus(win) {
    if (!pipEls) return;
    if (pipEls.focusHandler && win && typeof win.removeEventListener === 'function') {
      try {
        win.removeEventListener('focus', pipEls.focusHandler);
        win.removeEventListener('blur', pipEls.focusHandler);
      } catch (e) {}
    }
    pipEls.focusHandler = null;
  }

  /** Filled 24x24 glyphs for the icon-only PiP buttons (plain SVG paths, no dependency). */
  var PIP_ICONS = {
    full: 'M3 3h7v2.4H5.4V10H3V3zm11 0h7v7h-2.4V5.4H14V3zM3 14h2.4v4.6H10V21H3v-7zm15.6 0H21v7h-7v-2.4h4.6V14z',
    focus: 'M3 3h7v2.4H5.4V10H3V3zm11 0h7v7h-2.4V5.4H14V3zM3 14h2.4v4.6H10V21H3v-7zm15.6 0H21v7h-7v-2.4h4.6V14zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zm0 2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z',
    pause: 'M7 5h3.4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm6.6 0H17a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-3.4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
    play: 'M8.2 5.1v13.8a1 1 0 0 0 1.52.85l11-6.9a1 1 0 0 0 0-1.7l-11-6.9a1 1 0 0 0-1.52.85z',
    stop: 'M7.4 5h9.2A2.4 2.4 0 0 1 19 7.4v9.2a2.4 2.4 0 0 1-2.4 2.4H7.4A2.4 2.4 0 0 1 5 16.6V7.4A2.4 2.4 0 0 1 7.4 5z',
    reload: 'M17.6 6.4A8 8 0 1 0 19.9 14h-2.2A6 6 0 1 1 12 6c1.6 0 3.1.65 4.2 1.75L13 11h7V4l-2.4 2.4z',
  };

  /** Swap the button's filled icon when needed and keep its accessible name and tooltip. */
  function setPipButtonIcon(btn, kind, label, title) {
    if (!btn) return;
    if (btn.getAttribute('data-icon') !== kind) {
      var doc = btn.ownerDocument || document;
      while (btn.firstChild) btn.removeChild(btn.firstChild);
      var svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      var path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', PIP_ICONS[kind] || PIP_ICONS.stop);
      svg.appendChild(path);
      btn.appendChild(svg);
      btn.setAttribute('data-icon', kind);
    }
    if (label && btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
    if (title && btn.title !== title) btn.title = title;
  }

  function unhookPipResize(win) {
    if (!pipEls) return;
    if (pipEls.resizeHandler && win && typeof win.removeEventListener === 'function') {
      try { win.removeEventListener('resize', pipEls.resizeHandler); } catch (e) {}
    }
    pipEls.resizeHandler = null;
    if (pipEls.resizeObserver) { try { pipEls.resizeObserver.disconnect(); } catch (e) {} }
    pipEls.resizeObserver = null;
  }

  function hookPipResize(win) {
    if (!pipEls || !win) return;
    try {
      pipEls.resizeHandler = function () { resizePipCanvas(); };
      win.addEventListener('resize', pipEls.resizeHandler);
    } catch (e) {}
    try {
      var RO = win.ResizeObserver || window.ResizeObserver;
      if (RO && pipEls.stage) {
        pipEls.resizeObserver = new RO(function () { resizePipCanvas(); });
        pipEls.resizeObserver.observe(pipEls.stage);
      }
    } catch (e) {}
  }

  function clearPipPreviewInCore() {
    try {
      var f = window.__fish;
      if (f && typeof f.clearPipPreview === 'function') f.clearPipPreview();
    } catch (e) {}
  }

  /** Drop the preview and show the centered status card (no readable game canvas). */
  function usePipFallback(win) {
    unhookPipResize(win);
    pipFallback = true;
    pipPreviewAttached = false;
    pipGraceDone = true;
    pipStats = null;
    resetPipFrozen();
    clearPipPreviewInCore();
  }

  function releasePipPreview(win) {
    unhookPipFocus(win);
    unhookPipResize(win);
    pipPreviewAttached = false;
    pipFallback = false;
    pipGraceDone = false;
    pipToastHidden = false;
    pipAttachedAt = 0;
    pipStats = null;
    resetPipFrozen();
    pipCanvasW = 0;
    pipCanvasH = 0;
    clearPipPreviewInCore();
  }

  function attachPipPreview(win) {
    pipMode = 'focus';
    pipFallback = false;
    pipPreviewAttached = false;
    pipGraceDone = false;
    pipToastHidden = false;
    pipAttachedAt = Date.now();
    pipStats = null;
    resetPipFrozen();
    resizePipCanvas();
    /** @type {any} */
    var f = null;
    try { f = window.__fish; } catch (e) { f = null; }
    if (!f || typeof f.setPipPreview !== 'function') { usePipFallback(win); return; }
    var ok = false;
    try { ok = !!f.setPipPreview(pipEls.canvas, { mode: pipMode }); } catch (e) { ok = false; }
    if (!ok) { usePipFallback(win); return; }
    pipPreviewAttached = true;
    hookPipResize(win);
  }

  function renderPip() {
    if (!pipWin || pipWin.closed || !pipEls) return;
    var phase = state ? state.phase : 'idle';
    var catches = state ? (state.catchCount || 0) : 0;
    var phaseText = 'Phase: ' + phase;
    var catchText = 'Catches: ' + catches;

    /** @type {any} */
    var status = null;
    try {
      /** @type {any} */
      var sf = window.__fish;
      status = sf && typeof sf.status === 'function' ? sf.status() : null;
    } catch (e) { status = null; }
    var slow = !!(status && status.pipSlow);
    var missing = phase === 'paused' && resultMissingNow();
    var reason = (state && state.pauseReason) || (status && status.pauseReason) || '';

    if (pipPreviewAttached && !pipFallback) {
      /** @type {any} */
      var st = null;
      try {
        /** @type {any} */
        var pf = window.__fish;
        st = pf && typeof pf.pipPreviewStats === 'function' ? pf.pipPreviewStats() : null;
      } catch (e) { st = null; }
      pipStats = st || null;
      if (st && st.active === false) usePipFallback(pipWin);
      else if (st && st.ready === true) pipGraceDone = true;
      else if (!pipGraceDone && Date.now() - pipAttachedAt >= 2500) usePipFallback(pipWin);
    }
    updatePipFrozen(pipStats);

    if (!pipFallback && !pipToastHidden && pipAttachedAt && Date.now() - pipAttachedAt >= 6000) {
      pipToastHidden = true;
    }

    var phaseSuffix = slow ? ' · slow PiP'
      : (phase === 'paused' && reason ? ' · ' + pipReasonLabel(reason) : '');
    var chipPhaseText = phaseText + phaseSuffix + (pipFrozen ? ' · preview frozen' : '');
    if (pipEls.chipPhase.textContent !== chipPhaseText) pipEls.chipPhase.textContent = chipPhaseText;
    if (pipEls.chipCatches.textContent !== catchText) pipEls.chipCatches.textContent = catchText;

    var cardPhaseText = phaseText + phaseSuffix;
    if (pipEls.phase.textContent !== cardPhaseText) pipEls.phase.textContent = cardPhaseText;
    if (pipEls.catches.textContent !== catchText) pipEls.catches.textContent = catchText;

    var runText = pipRunText();
    var rateText = pipRateText();
    var metaText = runText && rateText ? runText + ' · ' + rateText : (runText || rateText);
    var lastText = pipLastCatchText();
    var lastColor = '#aab4bf';
    if (pipLastCatch && (pipLastCatch.rarity === 'Legendary' || pipLastCatch.rarity === 'Secret')) {
      lastColor = TIER_COLORS[pipLastCatch.rarity] || lastColor;
    }
    if (pipEls.chipMeta.textContent !== metaText) pipEls.chipMeta.textContent = metaText;
    if (pipEls.cardMeta.textContent !== metaText) pipEls.cardMeta.textContent = metaText;
    if (pipEls.chipLast.textContent !== lastText) pipEls.chipLast.textContent = lastText;
    if (pipEls.cardLast.textContent !== lastText) pipEls.cardLast.textContent = lastText;
    if (pipEls.chipLast.style.color !== lastColor) pipEls.chipLast.style.color = lastColor;
    if (pipEls.cardLast.style.color !== lastColor) pipEls.cardLast.style.color = lastColor;

    var fullNow = pipMode === 'full';
    setPipButtonIcon(pipEls.viewToggle, fullNow ? 'focus' : 'full',
      fullNow ? 'Focus view' : 'Full view',
      fullNow ? 'Switch to the action crop around the dial and prompt' : 'Switch to the full lofi.town view');

    var pausedNow = phase === 'paused';
    var canPause = phase === 'running' || (phase === 'paused' && !missing);
    if (pipEls.pauseBtn.disabled !== !canPause) pipEls.pauseBtn.disabled = !canPause;
    var pauseTitle = missing ? 'Reload the game tab to clear the stuck catch'
      : phase === 'running' ? 'Pause AutoFish'
      : phase === 'paused' ? 'Resume AutoFish'
      : 'Start AutoFish from the main panel first';
    setPipButtonIcon(pipEls.pauseBtn, pausedNow ? 'play' : 'pause', pausedNow ? 'Resume' : 'Pause', pauseTitle);

    var canStop = phase === 'running' || phase === 'paused' || phase === 'waiting';
    if (pipEls.stopBtn.disabled !== !canStop) pipEls.stopBtn.disabled = !canStop;
    var stopTitle = canStop ? 'Stop AutoFish now' : 'Nothing is running';
    setPipButtonIcon(pipEls.stopBtn, 'stop', 'Stop', stopTitle);

    var reloadWhy = pipReloadWhy(status);
    var showReload = !!reloadWhy;
    if (pipEls.reloadBtn.hidden !== !showReload) pipEls.reloadBtn.hidden = !showReload;
    if (pipEls.reloadBtn.disabled !== !showReload) pipEls.reloadBtn.disabled = !showReload;
    var reloadTitle = reloadWhy === 'result-missing'
      ? 'Reload the game page to clear the stuck catch'
      : 'Reload the game page and continue this run';
    setPipButtonIcon(pipEls.reloadBtn, 'reload', 'Reload game', reloadTitle);

    var shadeTitle = '', shadeSub = '';
    if (pipFrozen) {
      shadeTitle = 'Preview frozen';
      shadeSub = 'The game view stopped updating — reload if fishing is stuck';
    } else if (slow) {
      shadeTitle = 'Slow PiP stream';
      shadeSub = 'Fishing holds until the game renders 15 fps or more';
    } else if (phase === 'paused') {
      shadeTitle = missing ? 'Waiting for game result' : 'Paused';
      shadeSub = missing ? 'Reload the game tab to clear the stuck catch' : pipPauseReasonText(reason);
    }
    if (pipEls.shadeTitle.textContent !== shadeTitle) pipEls.shadeTitle.textContent = shadeTitle;
    if (pipEls.shadeSub.textContent !== shadeSub) pipEls.shadeSub.textContent = shadeSub;
    var shadeClass = 'af-pip-shade' + (shadeTitle ? ' show' : '');
    if (pipEls.shade.className !== shadeClass) pipEls.shade.className = shadeClass;

    var dotClass = 'pip-dot' + (slow || pipFrozen || phase === 'paused' ? ' warn' : phase === 'running' ? ' on' : '');
    if (pipEls.dot.className !== dotClass) pipEls.dot.className = dotClass;

    var cls = 'pip-root ' + (pipFallback ? 'fallback' : 'preview');
    if (!pipFallback) {
      if (pipStats && pipStats.ready === true) cls += ' has-frame';
      if (pipToastHidden) cls += ' toast-hide';
      if (slow) cls += ' is-slow';
      if (pipFrozen) cls += ' is-frozen';
      if (phase === 'paused') cls += ' is-paused';
    }
    // Controls reveal on PiP focus (class), hover and focus-within (CSS); hidden otherwise.
    if (pipWindowFocused(pipWin)) cls += ' win-focus';
    if (pipEls.wrap.className !== cls) pipEls.wrap.className = cls;
  }

  function renderPipToggle() {
    if (!ui.pipToggle) return;
    var on = pipActiveNow();
    var text = on ? 'on' : 'off';
    if (ui.pipToggle.textContent !== text) ui.pipToggle.textContent = text;
    var color = on ? '#5ad18b' : '#9aa4ae';
    if (ui.pipToggle.style.color !== color) ui.pipToggle.style.color = color;
    var pressed = on ? 'true' : 'false';
    if (ui.pipToggle.getAttribute('aria-pressed') !== pressed) ui.pipToggle.setAttribute('aria-pressed', pressed);
    if (!ui.pipStatus) return;
    var line = pipNotice || (on ? 'PiP open — stays on when you return to this tab' : '');
    var tone = pipNotice ? 'warn' : (on ? 'on' : '');
    var nextClass = 'pip-status' + (line ? '' : ' hide') + (tone ? ' ' + tone : '');
    if (ui.pipStatus.textContent !== line) ui.pipStatus.textContent = line;
    if (ui.pipStatus.className !== nextClass) ui.pipStatus.className = nextClass;
  }

  function buildPipWindow(win) {
    var d = win.document;
    if (!d) return;
    try { d.title = 'AutoFish PiP'; } catch (e) {}
    var style = d.createElement('style');
    style.textContent = [
      'html,body{margin:0;height:100%;overflow:hidden;background:#0b0f14;color:#e8ecef;font:600 12px/1.35 ui-sans-serif,system-ui,-apple-system,sans-serif}',
      '#af-pip{box-sizing:border-box;position:relative;height:100%;overflow:hidden;background:#0b0f14}',
      '#af-pip.fallback{display:flex;flex-direction:column;justify-content:center;gap:6px;padding:14px 16px 48px;background:#0f1419;font-size:13px}',
      '#af-pip-card{display:flex;flex-direction:column;gap:6px}',
      '#af-pip.preview #af-pip-stage{position:absolute;inset:0;overflow:hidden;border-radius:0;background:#0f1419}',
      '#af-pip.fallback #af-pip-stage,#af-pip.preview #af-pip-card{display:none}',
      '#af-pip-title{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8b95a0}',
      '#af-pip-phase{font-size:18px;color:#f2f6f9}',
      '#af-pip-catches{font-size:13px;color:#aab4bf}',
      '#af-pip-meta,#af-pip-last{font-size:12px;font-weight:500;color:#aab4bf}',
      '#af-pip-note{margin-top:4px;font-size:12px;color:#5ad18b}',
      '#af-pip-sub{font-size:11px;font-weight:500;color:#8b95a0}',
      '#af-pip-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;background:#0f1419;cursor:default}',
      '#af-pip.preview:not(.has-frame) #af-pip-canvas{opacity:0}',
      '#af-pip-waiting{position:absolute;inset:0;z-index:1;display:flex;align-items:center;justify-content:center;color:#aab4bf;font-size:11px;font-weight:500;pointer-events:none}',
      '#af-pip.has-frame #af-pip-waiting{display:none}',
      '#af-pip-chip{position:absolute;top:7px;left:7px;z-index:4;display:flex;flex-direction:column;gap:1px;max-width:calc(100% - 14px);box-sizing:border-box;padding:4px 7px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:rgba(10,14,19,.68);-webkit-backdrop-filter:blur(8px) saturate(1.15);backdrop-filter:blur(8px) saturate(1.15);box-shadow:0 2px 8px rgba(0,0,0,.22);text-shadow:0 1px 1px rgba(0,0,0,.5);font-size:11px;line-height:1.22;color:#f2f6f9;pointer-events:none;transition:background .16s ease}',
      '#af-pip:hover #af-pip-chip{background:rgba(10,14,19,.8)}',
      '#af-pip-chip-row{display:flex;align-items:center;gap:5px;min-width:0}',
      '.pip-dot{flex:none;width:6px;height:6px;border-radius:50%;background:#7c8794}',
      '.pip-dot.on{background:#5ad18b;box-shadow:0 0 0 2px rgba(90,209,139,.18)}',
      '.pip-dot.warn{background:#f2b84b;box-shadow:0 0 0 2px rgba(242,184,75,.18)}',
      '#af-pip-chip-phase{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#af-pip-chip-catches{color:#aab4bf;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#af-pip-chip-catches::before{content:"·";margin-right:4px;color:#7c8794}',
      '#af-pip-chip-meta,#af-pip-chip-last{color:#aab4bf;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#af-pip-chip-meta:empty,#af-pip-chip-last:empty{display:none}',
      '#af-pip-shade{position:absolute;inset:0;z-index:3;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(8,12,16,.38);pointer-events:none;text-align:center}',
      '#af-pip-shade.show{display:flex}',
      '.af-pip-shade-box{padding:10px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:rgba(10,14,19,.8);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:0 6px 20px rgba(0,0,0,.3)}',
      '.af-pip-shade-title{font-size:17px;font-weight:700;color:#f2f6f9}',
      '.af-pip-shade-sub{margin-top:2px;font-size:11px;font-weight:500;color:#c2ccd6}',
      '#af-pip-controls{position:absolute;right:8px;bottom:8px;z-index:7;display:flex;align-items:center;gap:6px;opacity:0;transform:translateY(4px);pointer-events:none;transition:opacity .16s ease,transform .16s ease}',
      '#af-pip.win-focus #af-pip-controls,#af-pip:hover #af-pip-controls,#af-pip:focus-within #af-pip-controls{opacity:1;transform:none;pointer-events:auto}',
      '#af-pip.fallback #af-pip-view-toggle{display:none}',
      '#af-pip-controls button{appearance:none;-webkit-appearance:none;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.2);border-radius:50%;background:rgba(12,17,23,.5);color:#f4f7fa;cursor:pointer;-webkit-backdrop-filter:blur(10px) saturate(1.2);backdrop-filter:blur(10px) saturate(1.2);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 2px 10px rgba(0,0,0,.28);transition:background .14s ease,border-color .14s ease,transform .14s ease}',
      '#af-pip-controls button[hidden]{display:none}',
      '#af-pip-controls button svg{width:15px;height:15px;display:block;fill:currentColor;pointer-events:none}',
      '#af-pip-controls button:hover:not(:disabled){background:rgba(34,44,56,.74);border-color:rgba(255,255,255,.36);transform:translateY(-1px)}',
      '#af-pip-controls button:active:not(:disabled){transform:scale(.94)}',
      '#af-pip-controls button:focus-visible{outline:2px solid #5ad18b;outline-offset:2px}',
      '#af-pip-controls button:disabled{opacity:.38;cursor:default}',
      '#af-pip-reload{color:#ffd98a;background:rgba(46,34,12,.55);border-color:rgba(242,184,75,.45)}',
      '#af-pip-reload:hover:not(:disabled){background:rgba(72,52,18,.74);border-color:rgba(242,184,75,.7)}',
      '#af-pip-toast{position:absolute;left:50%;bottom:44px;z-index:5;transform:translateX(-50%);width:max-content;max-width:calc(100% - 24px);box-sizing:border-box;padding:5px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.08);background:rgba(10,14,19,.78);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);text-align:center;pointer-events:none;opacity:1;transition:opacity .5s ease}',
      '#af-pip.toast-hide #af-pip-toast{opacity:0;visibility:hidden;transition:opacity .5s ease,visibility 0s linear .5s}',
      '#af-pip:hover #af-pip-toast{opacity:0}',
      '.af-pip-toast-note{font-size:11px;font-weight:600;color:#5ad18b}',
      '.af-pip-toast-sub{font-size:11px;font-weight:500;color:#aab4bf}',
      '@media (prefers-reduced-motion:reduce){#af-pip-toast,#af-pip-chip,#af-pip-controls,#af-pip-controls button{transition:none}}'
    ].join('');
    (d.head || d.documentElement).appendChild(style);
    function mk(tag, id, cls, text) {
      var node = d.createElement(tag);
      if (id) node.id = id;
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    }
    var wrap = mk('div', 'af-pip', 'preview');
    var stage = mk('div', 'af-pip-stage');
    var canvas = mk('canvas', 'af-pip-canvas');
    canvas.width = 360; canvas.height = 200;
    canvas.title = 'Live lofi.town game view — view only. Clicks here do not play the game.';
    canvas.setAttribute('aria-label', 'Live lofi.town game view (view only)');
    var waiting = mk('div', 'af-pip-waiting', null, 'Waiting for the game view…');
    var shade = mk('div', 'af-pip-shade');
    shade.setAttribute('role', 'status');
    shade.setAttribute('aria-live', 'polite');
    var shadeBox = mk('div', null, 'af-pip-shade-box');
    var shadeTitle = mk('div', null, 'af-pip-shade-title');
    var shadeSub = mk('div', null, 'af-pip-shade-sub');
    shadeBox.append(shadeTitle, shadeSub);
    shade.appendChild(shadeBox);
    var chip = mk('div', 'af-pip-chip');
    var chipRow = mk('div', null, 'af-pip-chip-row');
    var dot = mk('span', null, 'pip-dot');
    dot.setAttribute('aria-hidden', 'true');
    var chipPhase = mk('span', 'af-pip-chip-phase', null, 'Phase: idle');
    var chipCatches = mk('span', 'af-pip-chip-catches', null, 'Catches: 0');
    chipRow.append(dot, chipPhase, chipCatches);
    var chipMeta = mk('div', 'af-pip-chip-meta');
    var chipLast = mk('div', 'af-pip-chip-last');
    chip.append(chipRow, chipMeta, chipLast);
    var controls = mk('div', 'af-pip-controls');
    var viewToggle = mk('button', 'af-pip-view-toggle');
    viewToggle.type = 'button';
    var pauseBtn = mk('button', 'af-pip-pause');
    pauseBtn.type = 'button';
    var stopBtn = mk('button', 'af-pip-stop');
    stopBtn.type = 'button';
    var reloadBtn = mk('button', 'af-pip-reload');
    reloadBtn.type = 'button';
    reloadBtn.hidden = true;
    reloadBtn.disabled = true;
    controls.append(viewToggle, pauseBtn, stopBtn, reloadBtn);
    setPipButtonIcon(viewToggle, 'full', 'Full view', 'Switch to the full lofi.town view');
    setPipButtonIcon(pauseBtn, 'pause', 'Pause', 'Pause AutoFish');
    setPipButtonIcon(stopBtn, 'stop', 'Stop', 'Stop AutoFish now');
    setPipButtonIcon(reloadBtn, 'reload', 'Reload game', 'Reload the game page and continue this run');
    var toast = mk('div', 'af-pip-toast');
    var toastNote = mk('div', null, 'af-pip-toast-note', 'Keep this window open');
    var toastSub = mk('div', null, 'af-pip-toast-sub', 'Stays on when you return to the game tab');
    toast.append(toastNote, toastSub);
    stage.append(canvas, waiting, shade, chip, toast);
    var card = mk('div', 'af-pip-card');
    var title = mk('div', 'af-pip-title', null, 'AutoFish');
    var phase = mk('div', 'af-pip-phase', null, 'Phase: idle');
    var catches = mk('div', 'af-pip-catches', null, 'Catches: 0');
    var cardMeta = mk('div', 'af-pip-meta');
    var cardLast = mk('div', 'af-pip-last');
    var note = mk('div', 'af-pip-note', null, 'Keep this window open');
    var sub = mk('div', 'af-pip-sub', null, 'Stays on when you return to the game tab');
    card.append(title, phase, catches, cardMeta, cardLast, note, sub);
    wrap.append(stage, card, controls);
    (d.body || d.documentElement).appendChild(wrap);
    pipEls = {
      wrap: wrap, stage: stage, canvas: canvas, waiting: waiting,
      shade: shade, shadeTitle: shadeTitle, shadeSub: shadeSub,
      dot: dot, chipPhase: chipPhase, chipCatches: chipCatches,
      chipMeta: chipMeta, chipLast: chipLast,
      viewToggle: viewToggle, pauseBtn: pauseBtn, stopBtn: stopBtn, reloadBtn: reloadBtn,
      toast: toast, phase: phase, catches: catches, cardMeta: cardMeta, cardLast: cardLast,
      note: note, sub: sub, resizeHandler: null, resizeObserver: null, focusHandler: null,
    };
    hookPipFocus(win);

    viewToggle.addEventListener('click', function () {
      if (pipFallback || !pipPreviewAttached) return;
      pipMode = pipMode === 'full' ? 'focus' : 'full';
      try {
        var f = window.__fish;
        if (f && typeof f.setPipPreviewMode === 'function') f.setPipPreviewMode(pipMode);
      } catch (e) {}
      renderPip();
    });
    pauseBtn.addEventListener('click', function () {
      if (!state) return;
      var at = Date.now();
      if (state.phase === 'running') dispatch({ type: 'pause', at: at });
      else if (state.phase === 'paused') {
        if (resultMissingNow()) return;
        dispatch({ type: 'resume', at: at });
      }
      renderPip();
      markPanelDirty();
    });
    stopBtn.addEventListener('click', function () {
      if (!state) return;
      if (state.phase !== 'running' && state.phase !== 'paused' && state.phase !== 'waiting') return;
      dispatch({ type: 'stop', at: Date.now(), reason: 'user' });
      renderPip();
      markPanelDirty();
    });
    reloadBtn.addEventListener('click', function () {
      if (!state) return;
      /** @type {any} */
      var status = null;
      try {
        var f = window.__fish;
        status = f && typeof f.status === 'function' ? f.status() : null;
      } catch (e) { status = null; }
      var why = pipReloadWhy(status);
      if (!why) return;
      if (why === 'result-missing') reloadStuckCatch();
      else manualReloadGame();
      renderPip();
      markPanelDirty();
    });

    pipSeedLastCatch();
    attachPipPreview(win);
    renderPip();
  }

  function onPipClosed(win) {
    if (!pipWin || (win && win !== pipWin)) return;
    releasePipPreview(win);
    pipWin = null;
    pipEls = null;
    pipNotice = '';
    var hidden = document.visibilityState !== 'visible';
    if (hidden) {
      hiddenAt = Date.now();
      if (!inTick) { try { tick(); } catch (e) {} }
    }
    renderPipToggle();
    if (hidden) {
      banner = 'PiP closed — normal hidden pause is back';
      bannerTone = '';
      markPanelDirty();
    } else {
      showTempBanner('PiP closed — live view off', '', 8000);
    }
  }

  function syncPipState() {
    if (pipWin && !pipActiveNow()) onPipClosed(pipWin);
  }

  function disposePip() {
    var w = pipWin;
    if (w) releasePipPreview(w);
    pipWin = null;
    pipEls = null;
    pipNotice = '';
    if (w) { try { w.close(); } catch (e) {} }
  }

  function pipFail(message) {
    pipOpening = false;
    if (pipWin || pipEls) releasePipPreview(pipWin);
    pipWin = null;
    pipEls = null;
    pipNotice = message;
    banner = message;
    bannerTone = '';
    renderPipToggle();
    markPanelDirty();
  }

  function openPip() {
    if (pipActiveNow() || pipOpening) return;
    var unsupported = pipUnsupportedMessage();
    if (unsupported) {
      pipFail(unsupported);
      return;
    }
    pipNotice = '';
    var dp = /** @type {any} */ (window).documentPictureInPicture;
    var pending;
    pipOpening = true;
    try {
      pending = dp.requestWindow({ width: 360, height: 230 });
    } catch (e) {
      pipFail('PiP could not open — keep this tab visible');
      return;
    }
    Promise.resolve(pending).then(function (win) {
      pipOpening = false;
      if (!win) throw new Error('no PiP window');
      if (pageHiding || pipWin) { try { win.close(); } catch (e) {} return; }
      pipWin = win;
      buildPipWindow(win);
      try { win.addEventListener('pagehide', function () { onPipClosed(win); }); } catch (e) {}
      if (document.visibilityState !== 'visible') hiddenAt = null;
      pipNotice = '';
      renderPip();
      renderPipToggle();
      showTempBanner('PiP open — live game view on; it stays on when you return to this tab', 'success', 8000);
    }).catch(function () {
      pipOpening = false;
      if (!pipWin) pipFail('PiP could not open — keep this tab visible');
    });
  }

  function closePip() {
    var w = pipWin;
    if (!w) {
      try {
        var dp = /** @type {any} */ (window).documentPictureInPicture;
        w = dp && dp.window;
      } catch (e) { w = null; }
    }
    if (!w) return;
    if (!pipWin) pipWin = w;
    try { w.close(); } catch (e) {}
    if (pipWin === w) onPipClosed(w);
  }

  function togglePip() {
    if (pipActiveNow()) closePip();
    else openPip();
  }

  /**
   * Engage or release focus mode. opts.session records that the game's own session drove it, which
   * is what lets its end release the hold; a manual toggle stays until the user turns it off.
   */
  function setFocusMode(on, opts) {
    var o = opts || {};
    on = !!on;
    if (on === focusOn) return;
    focusOn = on;
    if (window.__panel) window.__panel.focusMode = on;
    if (on) {
      focusSawSession = !!o.session;
      if (state.phase === 'running') dispatch({ type: 'pause', at: Date.now(), reason: 'focus' });
      applyPromptMask();
    } else {
      focusSawSession = false;
      clearPromptMask();
      if (state.pauseReason === 'focus') dispatch({ type: 'resume', at: Date.now() });
    }
    renderFocusToggle();
    markPanelDirty();
  }

  /**
   * Called every tick: with the pref on, a session starting engages the hold; a session-driven hold
   * releases when it ends. A manual toggle is left alone in both directions.
   */
  function focusTick() {
    var session = inFocusSession();
    if (focusOn && session) focusSawSession = true;
    if (focusOn && focusSawSession && !session) setFocusMode(false);
    else if (!focusOn && session && focusPref) setFocusMode(true, { session: true });
    // The prompt can appear somewhere else between sessions, so the rect is refreshed every tick
    // while the hold is engaged. No rect (the detector has not seen one) means no mask at all.
    if (focusOn) applyPromptMask();
  }

  /**
   * Ask the core to erase the CAST!/REEL! bubble while the hold is engaged. The rect is the one the
   * detector already reports; the core refuses when the prompt shares the world canvas, because a
   * clear there would punch a hole in the scenery rather than reveal it.
   */
  function applyPromptMask() {
    // The core finds every element on every safe sparse UI layer itself - the prompt bubble and
    // the lure/bait button - so the panel only says "hide it while the hold is engaged", never where
    // it is.
    try { if (window.__fish && window.__fish.setPromptMask) window.__fish.setPromptMask({ resolve: true }); } catch (e) {}
  }

  function clearPromptMask() {
    try { if (window.__fish && window.__fish.setPromptMask) window.__fish.setPromptMask(null); } catch (e) {}
  }

  /* ------------------------------------------------- overnight capture ---- */
  /*
   * The night that died: the sampler was pasted into the console, the page reloaded, and the paste
   * went with it - data/runs jumps from 07:18Z to 15:01Z (2026-11-17), and the page's 250-row store
   * only reached back to 12:12Z, so 7 h 43 m of a 634-attempt run was never written down.
   *
   * So the setting lives here. mount() loads the sampler again whenever the page comes back, and a
   * line under the meters says whether it is armed, how many posts it has made and when it last
   * wrote one: an armed capture whose POSTs fail looks exactly like a quiet night otherwise.
   *
   * The sampler reads the page's __fish.exportRun() and posts back to the origin that served it, so
   * it has to come from that same fishserve. The bookmarklet path already knows the origin (BASE).
   * The inlined userscript has no server of its own, so it is told once and the address is kept
   * with the pref - a reload or a browser restart arms again without asking. The amber status line
   * asks for the address again, for a fishserve that moved.
   */
  var overnightPref = false;
  var captureBase = '';
  var captureState = 'off';     // off | arming | armed | error
  var captureError = '';
  var captureEditReady = false; // the amber line accepts a corrected address
  var captureDashReady = false; // the green armed line opens fishserve /dashboard
  var captureArming = false;    // one load in flight; a tick can ask again while it runs
  var captureRetryAt = 0;       // when the next self-heal attempt is due
  var captureRetries = 0;       // attempts since it was last healthy
  var CAPTURE_BACKOFF = [30000, 60000, 120000, 300000];
  // The sampler posts every five minutes, so two misses mean it is not writing. One constant
  // because the status line and the heal must agree on what "stale" means.
  var CAPTURE_STALE_MS = 11 * 60 * 1000;

  function captureStatus() {
    try { return window.__overnight ? window.__overnight.status() : null; } catch (e) { return null; }
  }

  /** The fishserve origin the sampler comes from, or '' when nothing has ever told this page. */
  function captureServer() {
    var base = String(captureBase || BASE || '').replace(/\/+$/, '');
    return /^https?:\/\/[^/]+:\d+$/.test(base) ? base : '';
  }

  function captureClearBackoff() {
    captureRetryAt = 0;
    captureRetries = 0;
  }

  function captureStale(st) {
    return !!(st && st.last && Date.now() - Date.parse(st.last.at) > CAPTURE_STALE_MS);
  }

  function syncCaptureUrl() {
    if (!window.__panel) window.__panel = {};
    var on = !!overnightPref;
    window.__panel.localCapture = on;
    window.__panel.overnight = on;
    window.__panel.postCatches = on;
    var server = BASE || captureServer();
    var post = (on && server) ? server + '/catch' : null;
    try { if (window.__fish && window.__fish.tune) window.__fish.tune({ logUrl: post }); } catch (e) {}
  }

  async function armOvernight() {
    if (captureArming) return false;     // the heal timer can come due while a load is in flight
    var server = captureServer();
    if (!server) {
      captureState = 'error';
      captureError = 'no address — click Local capture';
      renderCapture();
      return false;
    }
    var live = captureStatus();
    // A remount in the same page (the SPA can drop and rebuild the panel) must not stack a second
    // timer on the same run, and neither must a heal.
    if (live && !live.stopped) {
      captureState = 'armed';
      captureError = '';
      captureClearBackoff();
      renderCapture();
      return true;
    }
    captureArming = true;
    captureState = 'arming';
    captureError = '';
    renderCapture();
    try {
      // The sampler posts back to the origin that served it, not to a guessed port, so a fishserve
      // on another host or port is written where it was loaded from.
      window.__overnightBase = server;
      try {
        await loadScriptFrom(server + '/overnight.js?t=' + Date.now());
      } catch (e) {
        captureState = 'error';
        captureError = 'no answer at ' + server + ' — start "node fishserve.js", then retry; you can leave Local capture off';
        return false;
      }
      if (!captureStatus()) {
        // The sampler throws before it installs itself when __fish.exportRun is missing on the page.
        captureState = 'error';
        captureError = 'the sampler did not start — is the bot loaded on this page?';
        return false;
      }
      captureState = 'armed';
      captureClearBackoff();
      return true;
    } finally {
      captureArming = false;
      renderCapture();   // repaint with the flag down; the tick retries if this failed
    }
  }

  function disarmOvernight() {
    try { if (window.__overnight) window.__overnight.stop(); } catch (e) {}
    window.__overnight = null;
    captureState = 'off';
    captureError = '';
    captureClearBackoff();
    renderCapture();
  }

  /**
   * Show an in-panel Shadow DOM confirmation or text-input bar (replaces blocking OS prompt/confirm).
   * @param {{ msg: string, input?: boolean, value?: string, placeholder?: string, confirmLabel?: string, cancelLabel?: string, extraLabel?: string, danger?: boolean, onOk: (val: string) => void, onCancel?: () => void, onExtra?: () => void }} cfg
   */
  function showInlinePrompt(cfg) {
    if (!ui.inlinePrompt || !ui.inlinePromptMsg || !ui.inlinePromptIn || !ui.inlinePromptOk) return;
    ui.inlinePromptMsg.textContent = cfg.msg;
    ui.inlinePromptIn.classList.toggle('hide', !cfg.input);
    if (cfg.input) {
      ui.inlinePromptIn.value = cfg.value || '';
      ui.inlinePromptIn.placeholder = cfg.placeholder || '';
    }
    ui.inlinePromptOk.textContent = cfg.confirmLabel || 'OK';
    ui.inlinePromptOk.className = 'inline-prompt-btn ' + (cfg.danger ? 'danger' : 'ok');
    if (ui.inlinePromptCancel) ui.inlinePromptCancel.textContent = cfg.cancelLabel || 'Cancel';
    if (ui.inlinePromptExtra) {
      ui.inlinePromptExtra.textContent = cfg.extraLabel || '';
      ui.inlinePromptExtra.classList.toggle('hide', !cfg.extraLabel);
    }
    ui.inlinePromptOnOk = cfg.onOk;
    ui.inlinePromptOnCancel = cfg.onCancel || null;
    ui.inlinePromptOnExtra = cfg.onExtra || null;
    ui.inlinePrompt.classList.remove('hide');
    layoutDirty = true;
    place();
    try {
      if (cfg.input) { ui.inlinePromptIn.focus(); ui.inlinePromptIn.select(); }
      else ui.inlinePromptOk.focus();
    } catch (e) {}
  }

  function hideInlinePrompt() {
    if (!ui.inlinePrompt) return;
    ui.inlinePromptOnOk = null;
    ui.inlinePromptOnCancel = null;
    ui.inlinePromptOnExtra = null;
    ui.inlinePrompt.classList.add('hide');
    layoutDirty = true;
    place();
  }

  /** Ask the optional fishserve whether it is listening before the capture is armed. */
  async function probeCaptureServer(base) {
    if (!/^https?:\/\/[^/]+:\d+$/.test(base)) return false;
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, 2500) : null;
    try {
      var r = await fetch(base + '/overnight.js?probe=' + Date.now(), { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      return !!r.ok;
    } catch (e) {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function openCapturePrompt(onDone) {
    var optional = 'You do not need Node.js to fish. Catch history is already local. The optional CSV/snapshot server needs Node and fishserve.js.';
    function ask(msg, value) {
      showInlinePrompt({
        msg: msg,
        input: true,
        value: value || DEFAULT_CAPTURE_BASE,
        placeholder: DEFAULT_CAPTURE_BASE,
        confirmLabel: 'Connect',
        extraLabel: 'Use default',
        onExtra: function () {
          if (ui.inlinePromptIn) { ui.inlinePromptIn.value = DEFAULT_CAPTURE_BASE; ui.inlinePromptIn.focus(); ui.inlinePromptIn.select(); }
        },
        onOk: async function (typed) {
          var base = String(typed == null ? '' : typed).trim().replace(/\/+$/, '');
          if (!/^https?:\/\/[^/]+:\d+$/.test(base)) {
            ask(optional + '\n\nThat is not a server address. Use a full http://host:PORT address, or leave Local capture off.', base);
            return;
          }
          if (!(await probeCaptureServer(base))) {
            ask('No server answered at ' + base + '. Start "node fishserve.js" in the AutoFish folder, then retry. You can leave Local capture off.\n\n' + optional, base);
            return;
          }
          captureBase = base;
          banner = '';
          onDone(base);
        }
      });
    }
    ask(optional, captureBase || DEFAULT_CAPTURE_BASE);
  }

  function editCaptureAddress() {
    if (BASE) return;                      // a served panel has only the origin that served it
    openCapturePrompt(function () {
      try { if (window.__overnight) window.__overnight.stop(); } catch (e) {}
      window.__overnight = null;
      captureState = 'off';
      captureError = '';
      captureClearBackoff();
      syncCaptureUrl();
      savePrefs();
      armOvernight();
      markPanelDirty();
    });
  }

  /**
   * The pref says on, so the sampler should be posting. When it is not - the script never came back
   * after a reload, fishserve was down when it did, or the last POST failed - fix it here instead of
   * waiting for someone to read a line under the meters at 3 a.m. A missing address is the one
   * exception: only the toggle can supply one, and a prompt nobody is looking at helps no one.
   *
   * A dead sampler is loaded again; a live one that cannot write is nudged with __overnight.now()
   * rather than stacked. Both wait on a backoff stamped before each attempt, so fishserve is asked
   * at most once per step (30 s at first, then 5 m) even while it is down. Called from tick(), not
   * render(): painting the panel must not start network work.
   */
  function healCapture() {
    if (!overnightPref || captureArming) return;
    if (!captureServer()) return;   // only the toggle can supply an address
    var st = captureStatus();
    var why = '';
    if (captureState === 'error') why = 'arm';
    else if (!st || st.stopped) why = 'dead';
    else if (st.lastError) why = 'post';
    else if (captureStale(st)) why = 'stale';
    if (!why) { captureClearBackoff(); return; }
    var now = Date.now();
    if (!captureRetryAt) { captureRetryAt = now + CAPTURE_BACKOFF[0]; return; }
    if (now < captureRetryAt) return;
    captureRetryAt = now + CAPTURE_BACKOFF[Math.min(captureRetries++, CAPTURE_BACKOFF.length - 1)];
    if (why === 'post' || why === 'stale') {
      // Its timer is still running, so forcing one snapshot retries the POST without loading a
      // second sampler over the first.
      try { if (window.__overnight) window.__overnight.now(); } catch (e) {}
      return;
    }
    armOvernight();
  }

  /** Eleven minutes is two missed five-minute posts: armed-but-dead, said out loud. */
  function renderCapture() {
    if (ui.captureToggle) {
      setDomText(ui.captureToggle, overnightPref ? 'on' : 'off');
      setDomColor(ui.captureToggle, overnightPref ? '#5ad18b' : '#9aa4ae');
      setDomAttr(ui.captureToggle, 'aria-pressed', overnightPref ? 'true' : 'false');
    }
    var st = captureStatus();
    var line = '';
    var tone = '';
    var armed = false;
    if (!overnightPref) {
      line = '';
    } else if (captureState === 'arming') {
      line = 'capture: loading the sampler from ' + (captureServer() || '?') + '…';
    } else if (captureState === 'error') {
      line = 'capture: ' + captureError;
      tone = 'warn';
    } else if (!st || st.stopped) {
      line = 'capture: the sampler is not running · re-arming';
      tone = 'warn';
    } else if (st.lastError) {
      line = 'capture armed · ' + st.posts + ' posted · last post failed: ' + st.lastError;
      tone = 'warn';
      armed = true;
    } else if (!st.last) {
      line = 'capture armed · first post in flight';
      tone = 'on';
      armed = true;
    } else {
      line = 'capture armed · ' + st.posts + (st.posts === 1 ? ' post' : ' posts') + ' · last ' +
        clockTime(st.last.at);
      if (captureStale(st)) { line += ' · stale (fishserve gone?)'; tone = 'warn'; }
      else tone = 'on';
      armed = true;
    }
    captureEditReady = !!(overnightPref && !BASE && tone === 'warn');
    captureDashReady = !!(overnightPref && armed && !captureEditReady && captureServer());
    if (captureDashReady) line += ' · ↗ dashboard';
    if (ui.captureLine) {
      setDomText(ui.captureLine, line);
      setDomClass(ui.captureLine, 'capture' + (line ? '' : ' hide') + (tone ? ' ' + tone : ''));
      setDomTitle(ui.captureLine, overnightPref
        ? 'posts __fish.exportRun() to ' + (captureServer() || 'fishserve') + ' every five minutes; data/runs keeps one file per post' +
          (captureRetryAt ? '; retrying on a backoff (30 s to 5 m)' : '') +
          (captureEditReady ? '; click to change the fishserve address' : '') +
          (captureDashReady ? '; click to open overnight dashboard' : '')
        : 'sample this run every five minutes, and load the sampler again after a reload');
      setDomColorProp(ui.captureLine, 'cursor', (captureEditReady || captureDashReady) ? 'pointer' : '');
      if (captureEditReady || captureDashReady) {
        setDomAttr(ui.captureLine, 'role', 'button');
        if (ui.captureLine.tabIndex !== 0) ui.captureLine.tabIndex = 0;
      } else {
        if (ui.captureLine.hasAttribute('role')) ui.captureLine.removeAttribute('role');
        if (ui.captureLine.tabIndex !== -1) ui.captureLine.tabIndex = -1;
      }
    }
    if (host) {
      var captureStateAttr = !overnightPref ? '' : (armed ? (tone === 'warn' ? 'stale' : 'armed') : 'error');
      if (host.dataset.capture !== captureStateAttr) {
        if (!captureStateAttr) delete host.dataset.capture;
        else host.dataset.capture = captureStateAttr;
      }
    }
  }

  /* ------------------------------------------------------------ server ---- */

  function dayKey(d) {
    var p = function (n) { return String(n).padStart(2, '0'); };
    d = d || new Date();
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  async function loadToday() {
    // The local budget already answered; the server is only a mirror and may not exist at all.
    // An inlined userscript has no BASE of its own, so the address the owner gave "Overnight
    // capture" is the one server this page knows - the same fallback postSessionRow uses. Without
    // it the page wrote its session rows and never read them back, so a lost budget reset the day.
    // Rows carry a profile, so ask for this profile's day instead of summing every account.
    var local = baseTodayMs || 0;
    var origin = BASE || captureServer();
    if (!origin) return;
    try {
      var r = await fetch(origin + '/sessions?day=' + dayKey() + '&profile=' + encodeURIComponent(profileName()), { cache: 'no-store' });
      var j = await r.json();
      var server = (j.minutes || 0) * 60000;
      // Whichever knows about more fishing today wins; a failed fetch keeps the local budget.
      baseTodayMs = Math.max(local, server);
    } catch (e) { baseTodayMs = local; }
  }

  function postSessionRow(reason, minutes, catches, startedAt, note) {
    // fishserve is also where the overnight sampler posts. An inlined panel has no BASE of its own,
    // so the address the owner gave the capture is the one server this page knows; without it there
    // is nowhere to log and the local budget has to answer alone.
    var server = BASE || captureServer();
    if (!server) return;
    // Every profile logs its own row: sessions.csv ends with a profile column, so the morning
    // report can bound a named profile's night and loadToday() reads back only this profile.
    try {
      // The caller owns the start time: a reload row has no state.startedAt yet (mount has not run
      // a session), so the old || Date.now() fallback made every interrupted row claim to begin at
      // page load. Measured live 2026-11-21: started_at 05:08:07.212Z, logged 05:08:07.856Z.
      var started = new Date(startedAt || state.startedAt || Date.now()).toISOString();
      fetch(server + '/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ started_at: started, minutes: minutes, catches: catches, reason: reason, profile: profileName(), note: note || '' })
      }).then(function (r) {
        if (!r.ok) {
          banner = 'session log rejected the row';
          markPanelDirty();
        } else if (banner === 'session log offline — the session still works' || banner === 'session log rejected the row') {
          clearBannerState();
          markPanelDirty();
        }
      }).catch(function () { banner = 'session log offline — the session still works'; });
    } catch (e) { banner = 'session log offline — the session still works'; }
  }

  /**
   * Send one PNG of the game's UI layer to the local server. A run that pastes in the game but never
   * reacts is almost always looking at the wrong pixels; with the frame on disk the detector can be
   * corrected from what the game actually drew instead of from guesses.
   */
  function captureDiag(note) {
    if (!BASE) return;                       // no server: nothing to upload to, and no alarm to raise
    try {
      var f = fish();
      if (!f || !f.captureUI) { banner = 'this core cannot grab a frame'; return; }
      f.captureUI();
      setTimeout(function () {
        var shot = f._shot;
        if (typeof shot !== 'string' || shot.indexOf('data:image') !== 0) { banner = 'could not grab a frame to send'; return; }
        fetch(BASE + '/diag', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note: note, png: shot, stats: f.stats, viewport: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio })
        }).then(function (r) { banner = r.ok ? 'sent a game frame to ' + BASE + ' for diagnosis' : 'diagnosis upload was rejected'; })
          .catch(function () { banner = 'diagnosis upload failed (fishserve offline?)'; });
      }, 400);
    } catch (e) { banner = 'diagnosis failed: ' + ((e && e.message) || e); }
  }

  /* ---------------------------------------------------------- actions ----- */

  /** @returns {FishApi} */
  function fish() { return /** @type {FishApi} */ (/** @type {unknown} */ (window.__fish)); }

  /** The session's hold on a result the game never sent. The panel's chip, banner, primary
   * action and reload all key off this one fact: a stale core latch on an idle, seat-paused or
   * finished run is not a held clock, and saying it is was the lie 3.9.85 shipped. The short
   * window before the reducer has seen a new latch keeps Resume; the reducer refuses it with the
   * honest reason, which is a better answer than a reload the button did not name. */
  function resultMissingNow() {
    return !!(state && state.phase === 'paused' && state.pauseReason === 'result-missing');
  }

  /** Auto-recover is on unless the owner turned it off. One owner for that default: the reload,
   * the banner tail, the toggle and the saved pref all read it instead of re-spelling `=== false`. */
  function autoRecoverOn() {
    return !(window.__panel && window.__panel.autoRecover === false);
  }

  /** Off unless the owner turned it on. One owner for that default, the same way as Auto-recover. */
  function inPlaceOn() {
    return !!(window.__panel && window.__panel.inPlaceRecover === true);
  }

  /** Push the in-place preference into the live core. A core without the switch has no tune and is left alone. */
  function tuneInPlace(on) {
    if (window.__fish && window.__fish.tune) window.__fish.tune({ inPlaceRecover: !!on });
  }

  /** The reducer's retry budget, read from its one source so the copy and the behavior cannot
   * disagree about how many attempts a cast stall gets. */
  function stallRetryMax() {
    var api = window.AutoFishSession;
    return api && typeof api.MAX_RETRIES === 'number' && api.MAX_RETRIES > 0 ? api.MAX_RETRIES : 3;
  }

  /** The stall threshold the reducer uses, for the banner copy. */
  function castStallMs() {
    var api = window.AutoFishSession;
    return api && typeof api.CAST_STALL_MS === 'number' && api.CAST_STALL_MS > 0 ? api.CAST_STALL_MS : 90000;
  }

  /** Which build this tab is running. The bundle stamps __fish.version from package.json. */
  function versionLabel() {
    var api = fish();
    var v = api && api.version;
    if (!v) return '';
    return v === 'dev' ? 'dev' : 'v' + v;
  }

  /* --------------------------------------------------- update check badge ---- */

  function parseSemver(v) {
    var m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || '').trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }

  function isNewerVer(remoteTag, localTag) {
    if (!remoteTag || !localTag || localTag === 'dev') return false;
    var r = parseSemver(remoteTag);
    var l = parseSemver(localTag);
    if (!r || !l) return false;
    for (var i = 0; i < 3; i++) {
      if (r[i] > l[i]) return true;
      if (r[i] < l[i]) return false;
    }
    return false;
  }

  var verBadgeCache = '';
  function renderVerBadge() {
    if (!ui.ver) return;
    var api = fish();
    var local = (api && api.version) || '';
    var hasUpdate = !BASE && updateInfo && isNewerVer(updateInfo.tag, local);
    var badgeKey = [local, hasUpdate ? 1 : 0, updateInfo ? updateInfo.tag : '', updateInfo ? updateInfo.url : '', versionLabel()].join('|');
    if (badgeKey === verBadgeCache) return;
    verBadgeCache = badgeKey;
    if (hasUpdate && updateInfo) {
      ui.ver.setAttribute('href', updateInfo.url || UPDATE_DOWNLOAD_URL);
      ui.ver.className = 'ver update';
      ui.ver.title = 'Update available: ' + versionLabel() + ' → ' + updateInfo.tag + ' — opens the install/update page';
      ui.ver.setAttribute('aria-label', 'Update AutoFish from ' + versionLabel() + ' to ' + updateInfo.tag);
      ui.ver.removeAttribute('aria-disabled');
      ui.ver.tabIndex = 0;
      // At 264px a six-character target (for example 3.9.85) pushes the minimize button out of
      // the header. The visible label stays short; the target lives in title/aria-label above.
      if (ui.verLabel) ui.verLabel.textContent = 'Update';
    } else {
      ui.ver.removeAttribute('href');
      ui.ver.className = 'ver';
      ui.ver.title = 'build ' + (local || 'unknown');
      ui.ver.setAttribute('aria-disabled', 'true');
      ui.ver.removeAttribute('aria-label');
      ui.ver.tabIndex = -1;
      if (ui.verLabel) ui.verLabel.textContent = versionLabel();
    }
  }

  async function checkForUpdate(force) {
    if (BASE || updateChecking || typeof fetch !== 'function') return;
    var cached = readJSON(UPDATE_CACHE_KEY, null);
    if (!force && cached && cached.tag && cached.checkedAt && Date.now() - cached.checkedAt < UPDATE_TTL_MS) {
      updateInfo = cached;
      renderVerBadge();
      return;
    }
    updateChecking = true;
    try {
      var res = await fetch(UPDATE_CHECK_URL, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res || !res.ok) return;
      var data = await res.json();
      if (!data || !data.tag_name) return;
      var downloadUrl = UPDATE_DOWNLOAD_URL;
      if (Array.isArray(data.assets)) {
        for (var i = 0; i < data.assets.length; i++) {
          var a = data.assets[i];
          if (a && a.name === 'autofish.user.js' && a.browser_download_url) {
            downloadUrl = a.browser_download_url;
            break;
          }
        }
      }
      updateInfo = { tag: String(data.tag_name), url: downloadUrl, checkedAt: Date.now() };
      writeJSON(UPDATE_CACHE_KEY, updateInfo);
      renderVerBadge();
    } catch (e) { /* network/CSP failures stay quiet */ } finally {
      updateChecking = false;
    }
  }

  /* ---------------------------------------------- Web Audio catch chimes ---- */
  /**
   * One short, soft motif per tier. The old gate sounded on plain Rare and missed Epic; the
   * optional bass/shimmer/partial layers are deliberately quiet. The compressor below is the
   * ceiling, not a loudness feature. Step and tail are seconds; partials are simultaneous overtones.
   * @type {Record<string, {
   *   wave: OscillatorType, notes: number[], step: number, tail: number, gain: number,
   *   cutoff?: number, detune?: number,
   *   bass?: { freq: number, gain: number },
   *   shimmer?: { freq: number, at: number, gain: number },
   *   echo?: { detune: number, gain: number },
   *   partials?: Array<{ mul: number, gain: number, tail?: number }>
   * }>}
   */
  var CHIME_PROFILES = {
    epic:      { wave: 'triangle', notes: [659.25, 987.77], step: 0.10, tail: 0.38, gain: 0.052, cutoff: 5200, shimmer: { freq: 1318.51, at: 0.04, gain: 0.010 } },
    legendary: { wave: 'triangle', notes: [880.00, 1108.73, 1318.51], step: 0.085, tail: 0.55, gain: 0.058, cutoff: 5000, bass: { freq: 440.00, gain: 0.018 } },
    secret:    { wave: 'sine', notes: [587.33, 698.46, 880.00, 1046.50], step: 0.095, tail: 0.50, gain: 0.050, cutoff: 4600 },
    golden:    { wave: 'triangle', notes: [783.99, 987.77, 1174.66], step: 0.075, tail: 0.62, gain: 0.052, cutoff: 5000, bass: { freq: 392.00, gain: 0.018 } },
    shiny:     { wave: 'sine', notes: [1174.66, 1760.00], step: 0.09, tail: 0.30, gain: 0.038, cutoff: 7000, detune: 5, echo: { detune: -5, gain: 0.012 } },
    // A low minor toll with a quiet high shimmer and inharmonic bell partials: haunted, not harsh.
    halloween: {
      wave: 'sine', notes: [329.63, 440.00, 523.25], step: 0.16, tail: 0.68, gain: 0.040, cutoff: 2800,
      bass: { freq: 110.00, gain: 0.012 }, shimmer: { freq: 1046.50, at: 0.12, gain: 0.005 },
      partials: [{ mul: 2.01, gain: 0.006, tail: 0.55 }, { mul: 3.01, gain: 0.003, tail: 0.45 }]
    },
    // A bright E5–C5 doorbell with octave/fifth overtones and a short echo: festive bells.
    christmas: {
      wave: 'sine', notes: [659.25, 523.25], step: 0.20, tail: 0.65, gain: 0.045, cutoff: 6000,
      bass: { freq: 130.81, gain: 0.012 }, echo: { detune: 4, gain: 0.009 },
      partials: [{ mul: 2, gain: 0.007, tail: 0.50 }, { mul: 3, gain: 0.0035, tail: 0.40 }]
    }
  };

  function isEventRarity(rarity) {
    return rarity === 'Halloween' || rarity === 'Christmas';
  }

  /**
   * Which motif a catch earns. Golden and shiny are evaluated before the base tier: the variant
   * is the rare part. Plain Rare/Uncommon/Common stay silent by design.
   * @returns {string | null}
   */
  function chimeKindFor(row) {
    if (!row) return null;
    if (row.golden) return 'golden';
    if (row.rarity === 'Secret') return 'secret';
    if (row.rarity === 'Legendary') return 'legendary';
    if (row.rarity === 'Halloween') return 'halloween';
    if (row.rarity === 'Christmas') return 'christmas';
    if (row.shiny) return 'shiny';
    if (row.rarity === 'Epic') return 'epic';
    return null;
  }

  /** Eviction protection is deliberately narrower than the chime gate: Epics may evict first. */
  function isProtectedTrophyRow(row) {
    if (!row) return false;
    return row.rarity === 'Legendary' || row.rarity === 'Secret' ||
      isEventRarity(row.rarity) || !!row.shiny || !!row.golden;
  }

  function isTrophyCatchRow(row) {
    if (!row) return false;
    return row.rarity === 'Epic' || row.rarity === 'Legendary' || row.rarity === 'Secret' ||
      isEventRarity(row.rarity) || !!row.shiny || !!row.golden;
  }

  /*
   * The alternates. The owner's complaint was measurable in the old profiles: Shiny was the
   * quietest motif in the set (gain 0.038, two short notes, tail 0.30), Epic had no body under it,
   * and Christmas was a soft doorbell rather than bells. These keep the same gentle wave set and
   * low-pass ceiling, and add three things the renderer now supports: a slower attack for a swell,
   * inharmonic strikes for jingle harmonics, and a longer tail where the sound needs to ring.
   */
  var CHIME_PROFILES_ALT = {
    epic: {
      wave: 'triangle', notes: [659.25, 987.77, 1318.51], step: 0.115, tail: 1.10, gain: 0.070, cutoff: 5600,
      attack: 0.055, bass: { freq: 82.41, gain: 0.024 },
      partials: [{ mul: 2, gain: 0.010, tail: 0.80 }, { mul: 3, gain: 0.005, tail: 0.60 }],
      strikes: [{ freq: 2637.02, at: 0.26, tail: 0.34, gain: 0.010, wave: 'sine' }],
    },
    shiny: {
      wave: 'sine', notes: [1318.51, 1760.00, 2637.02], step: 0.075, tail: 0.55, gain: 0.062, cutoff: 9000,
      detune: 4, echo: { detune: -6, gain: 0.020 },
      partials: [{ mul: 2.01, gain: 0.010, tail: 0.60 }, { mul: 2.99, gain: 0.006, tail: 0.45 }, { mul: 4.01, gain: 0.003, tail: 0.35 }],
      shimmer: { freq: 3520.00, at: 0.10, gain: 0.006 },
      strikes: [
        { freq: 3520.00, at: 0.00, tail: 0.18, gain: 0.006, wave: 'sine' },
        { freq: 3520.00, at: 0.19, tail: 0.16, gain: 0.005, wave: 'sine' },
      ],
    },
    christmas: {
      wave: 'sine', notes: [659.25, 523.25], step: 0.22, tail: 0.80, gain: 0.058, cutoff: 7600,
      bass: { freq: 130.81, gain: 0.014 }, echo: { detune: 5, gain: 0.014 },
      partials: [{ mul: 2, gain: 0.010, tail: 0.60 }, { mul: 3, gain: 0.005, tail: 0.45 }],
      // Three jingle bursts of inharmonic high partials, then the warm E5→C5 bell over them.
      strikes: [
        { freq: 2093.00, at: 0.00, tail: 0.16, gain: 0.017, wave: 'sine' },
        { freq: 2637.02, at: 0.045, tail: 0.14, gain: 0.013, wave: 'sine' },
        { freq: 3135.96, at: 0.090, tail: 0.12, gain: 0.009, wave: 'sine' },
        { freq: 2093.00, at: 0.25, tail: 0.16, gain: 0.014, wave: 'sine' },
        { freq: 2637.02, at: 0.295, tail: 0.14, gain: 0.011, wave: 'sine' },
        { freq: 3135.96, at: 0.340, tail: 0.12, gain: 0.008, wave: 'sine' },
        { freq: 2093.00, at: 0.55, tail: 0.16, gain: 0.012, wave: 'sine' },
        { freq: 2637.02, at: 0.595, tail: 0.14, gain: 0.009, wave: 'sine' },
      ],
    },
  };

  /** The permanent voice set: the brighter alternates where they exist, the shipped motif otherwise. */
  function chimeVoice(kind) {
    if (CHIME_PROFILES_ALT[kind]) return CHIME_PROFILES_ALT[kind];
    return CHIME_PROFILES[kind];
  }

  /** Percent into a linear gain, clamped to the shipped range. */
  function chimeVolumeGain() {
    var pct = Number(chimeVolumePref);
    if (!isFinite(pct)) pct = 100;
    return Math.min(1.8, Math.max(0.6, pct / 100));
  }

  function unlockAudio() {
    try {
      var Ctx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended' && audioCtx.resume) audioCtx.resume().catch(function () {});
      return audioCtx;
    } catch (e) { return null; }
  }

  /** @type {GainNode | null} */
  var chimeBus = null;

  /**
   * A single soft ceiling for every motif: a gentle compressor after a master gain. The master
   * carries the owner's volume (60–180%) and the compressor only stops a chord from clipping; its
   * threshold sits above the old −20 dB so a louder voice is not immediately squashed back down.
   * @param {AudioContext} ctx
   * @returns {AudioNode}
   */
  function chimeOutput(ctx) {
    var vol = 0.72 * chimeVolumeGain();
    if (chimeBus) {
      // A volume change while a motif is ringing must not need a new audio graph.
      try { chimeBus.gain.setTargetAtTime(vol, ctx.currentTime, 0.02); }
      catch (e) { try { chimeBus.gain.value = vol; } catch (e2) {} }
      return chimeBus;
    }
    try {
      var master = ctx.createGain();
      master.gain.setValueAtTime(vol, ctx.currentTime);
      try {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, ctx.currentTime);
        comp.knee.setValueAtTime(20, ctx.currentTime);
        comp.ratio.setValueAtTime(2.5, ctx.currentTime);
        comp.attack.setValueAtTime(0.005, ctx.currentTime);
        comp.release.setValueAtTime(0.15, ctx.currentTime);
        master.connect(comp);
        comp.connect(ctx.destination);
      } catch (e) {
        master.connect(ctx.destination);
      }
      chimeBus = master;
      return master;
    } catch (e) {
      return ctx.destination;
    }
  }

  /**
   * @param {AudioContext} ctx
   * @param {AudioNode} out
   * @param {number} freq
   * @param {number} at
   * @param {{ wave: OscillatorType, tail: number, gain: number, cutoff?: number, detune?: number, attack?: number }} opts
   */
  function playChimeTone(ctx, out, freq, at, opts) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.wave;
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, at);
    osc.frequency.setValueAtTime(freq, at);
    /** @type {AudioNode} */
    var source = osc;
    if (opts.cutoff) {
      try {
        var filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(opts.cutoff, at);
        filter.Q.setValueAtTime(0.7, at);
        source.connect(filter);
        source = filter;
      } catch (e) {}
    }
    source.connect(gain);
    gain.connect(out);
    var attackOpt = Number(opts.attack) || 0;
    var attack = attackOpt > 0 ? Math.min(attackOpt, opts.tail * 0.6) : 0.014;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + opts.tail);
    osc.start(at);
    osc.stop(at + opts.tail + 0.03);
  }

  /**
   * @param {string} kind
   * @param {boolean} [force] previews may play before the toggle has been enabled
   */
  function playCatchChime(kind, force) {
    if (!force && !chimeAllowed(rareChimePref, rareChimeTiers, kind)) return;
    var profile = chimeVoice(kind);
    if (!profile) return;
    var ctx = unlockAudio();
    if (!ctx) return;
    try {
      var t = ctx.currentTime;
      var out = chimeOutput(ctx);
      // Bell partials are simultaneous overtones of each note, not extra melody notes. They stay
      // well under the fundamental so a motif reads as a chime rather than an alarm.
      var playNote = function (freq, at, tail, gain, detune) {
        playChimeTone(ctx, out, freq, at, {
          wave: profile.wave, tail: tail, gain: gain,
          cutoff: profile.cutoff, detune: detune, attack: profile.attack
        });
        if (profile.partials) {
          profile.partials.forEach(function (p) {
            playChimeTone(ctx, out, freq * p.mul, at, {
              wave: 'sine', tail: Math.min(tail, p.tail || tail), gain: p.gain,
              cutoff: profile.cutoff, attack: profile.attack
            });
          });
        }
      };
      profile.notes.forEach(function (freq, idx) {
        playNote(freq, t + idx * profile.step, profile.tail, profile.gain, profile.detune);
      });
      var echo = profile.echo;
      if (echo) {
        var echoGain = echo.gain;
        var echoDetune = echo.detune;
        profile.notes.forEach(function (freq, idx) {
          playChimeTone(ctx, out, freq, t + idx * profile.step + 0.008, {
            wave: profile.wave, tail: profile.tail, gain: echoGain,
            cutoff: profile.cutoff, detune: echoDetune
          });
        });
      }
      if (profile.bass) {
        playChimeTone(ctx, out, profile.bass.freq, t, {
          wave: 'sine', tail: profile.tail + 0.08, gain: profile.bass.gain, cutoff: 1600
        });
      }
      if (profile.shimmer) {
        playChimeTone(ctx, out, profile.shimmer.freq, t + profile.shimmer.at, {
          wave: 'sine', tail: 0.24, gain: profile.shimmer.gain, cutoff: 7000
        });
      }
      // Inharmonic jingles: short, fast-decaying partials that read as bells or sleigh bells
      // rather than as extra melody notes. Scheduled after the motif so they sit on top of it.
      if (profile.strikes) {
        profile.strikes.forEach(function (st) {
          playChimeTone(ctx, out, st.freq, t + st.at, {
            wave: st.wave || 'sine', tail: st.tail, gain: st.gain,
            cutoff: profile.cutoff || 7600, attack: 0.004
          });
        });
      }
    } catch (e) {}
  }

  /* --------------------------------------------------- ledger CSV download ---- */

  function clearBannerState() {
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    banner = '';
    bannerTone = '';
  }

  function showTempBanner(msg, tone, ttlMs) {
    clearBannerState();
    banner = msg || '';
    bannerTone = tone || '';
    markPanelDirty();
    if (ttlMs && ttlMs > 0) {
      bannerTimer = setTimeout(function () {
        bannerTimer = null;
        if (banner === msg) {
          clearBannerState();
          // Expiry is not urgent: the next 1 Hz tick sees the cleared banner in its signature
          // and paints it once, instead of adding a second rAF paint inside the same tick.
        }
      }, ttlMs);
    }
  }

  function downloadLedgerCsv() {
    var f = fish();
    var csv = (f && f.logCsv) ? f.logCsv() : '';
    if (!csv || csv.indexOf('\n') < 0) {
      showTempBanner('no catch history to export yet', '', 4000);
      return;
    }
    try {
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'autofish-' + profileName() + '-' + dayKey() + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
      showTempBanner('downloaded ' + a.download, 'success', 4000);
    } catch (e) {
      showTempBanner('CSV download unavailable in this browser', '', 4000);
    }
  }

  /* ----------------------------------------------- IndexedDB trophy viewer ---- */

  /** @returns {Promise<IDBDatabase>} */
  function openTrophyDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
      try {
        var req = indexedDB.open(TROPHY_DB, TROPHY_DB_VERSION);
        req.onupgradeneeded = function () {
          var db = req.result;
          var tx = req.transaction;
          if (!tx) return;
          /**
           * @param {string} name
           * @param {IDBTransaction} upgradeTx
           */
          function ensureStore(name, upgradeTx) {
            if (db.objectStoreNames.contains(name)) return upgradeTx.objectStore(name);
            var store = db.createObjectStore(name, { keyPath: 'id' });
            store.createIndex('at', 'at', { unique: false });
            store.createIndex('profile', 'profile', { unique: false });
            return store;
          }
          var cards = ensureStore(TROPHY_STORE, tx);
          var keptStore = ensureStore(TROPHY_KEPT_STORE, tx);
          // Version 2 moves kept cards out of the 24h store into their own unlimited collection,
          // so they no longer use the rolling-card cap or the 24h TTL.
          var all = cards.getAll();
          all.onsuccess = function () {
            var rows = Array.isArray(all.result) ? all.result : [];
            rows.forEach(function (rec) {
              if (!rec || !rec.keep) return;
              cards.delete(rec.id);
              keptStore.put(rec);
            });
          };
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('idb open error')); };
      } catch (e) { reject(e); }
    });
  }

  /** Kept cards live in their own store; ordinary rolling cards evict before protected ones. */
  function trophyEvictionRank(rec) {
    return rec && isProtectedTrophyRow(rec) ? 1 : 0;
  }

  function trophyEvictionOrder(a, b) {
    var pa = trophyEvictionRank(a), pb = trophyEvictionRank(b);
    if (pa !== pb) return pa - pb;
    return (Number(a && a.at) || 0) - (Number(b && b.at) || 0);
  }

  /** One visual group: the same species, rarity and variant the list renders as one row. */
  function trophyGroupKey(rec) {
    return String((rec && rec.species) || '') + '|' + String((rec && rec.rarity) || '') +
      '|' + (rec && rec.shiny ? 's' : '') + '|' + (rec && rec.golden ? 'g' : '');
  }

  /** Width of the saved PNG from its capture metadata, or 0 when no width was recorded. */
  function trophyCaptureWidth(rec) {
    if (!rec || !rec.captureMeta) return 0;
    var meta = rec.captureMeta;
    var encoded = meta.encoded && Number(meta.encoded.w);
    if (encoded > 0 && isFinite(encoded)) return encoded;
    var output = meta.output && Number(meta.output.w);
    if (output > 0 && isFinite(output)) return output;
    return 0;
  }

  /** An old small PNG from before the settle gate; capped 480 px cards are never small. */
  function isSmallOldTrophy(rec) {
    if (!rec || !rec.blob || rec.captureClipped || rec.captureFallback) return false;
    var w = trophyCaptureWidth(rec);
    return w > 0 && w < TROPHY_SMALL_CAPTURE_W;
  }

  /**
   * Decide which records one trophy write removes, without touching IndexedDB.
   *
   * The rows are the 24h rolling store only; kept cards are in their own store and never pass
   * through this plan. `keepId` is the card this write just captured. It must survive even when
   * every other slot is protection-ranked: with a full store of event cards saved, the newcomer
   * (an ordinary Epic) sorted first and was deleted in the same transaction, which is why the EPI tab stayed
   * empty. Duplicates are thinned only when the store is actually over the cap, so simply
   * opening the viewer never deletes anything.
   * @param {any[]} rows
   * @param {string} prof
   * @param {number} now
   * @param {string} [keepId]
   */
  function trophyPrunePlan(rows, prof, now, keepId) {
    var all = Array.isArray(rows) ? rows.filter(Boolean) : [];
    var target = String(prof || 'default');
    var cutoff = now - TROPHY_TTL_MS;
    /** @type {any[]} */
    var remove = [];
    /** @type {any[]} */
    var kept = [];
    all.forEach(function (rec) {
      // Expiry pruning is scoped to the active profile so a save or list in one profile
      // cannot delete another profile's expired cards.
      if ((rec.profile || 'default') !== target) return;
      if (rec.id === keepId) { kept.push(rec); return; }
      var expired = typeof rec.at !== 'number' || rec.at < cutoff;
      if (expired) { remove.push(rec.id); return; }
      kept.push(rec);
    });
    // A complete, non-fallback capture refreshes an older small copy of the same
    // species/rarity/variant even when the store is below the card cap. A fallback, clipped
    // or small newcomer does not replace anything.
    if (keepId) {
      /** @type {any} */
      var incoming = null;
      for (var ii = 0; ii < all.length; ii++) {
        if (all[ii] && all[ii].id === keepId) { incoming = all[ii]; break; }
      }
      var incomingComplete = !!(incoming && (incoming.profile || 'default') === target && incoming.blob &&
        !incoming.captureClipped && !incoming.captureFallback && !isSmallOldTrophy(incoming));
      if (incomingComplete) {
        var incomingW = trophyCaptureWidth(incoming);
        var incomingGroup = trophyGroupKey(incoming);
        var dropped = {};
        kept.forEach(function (rec) {
          if (!rec || rec.id === keepId) return;
          if ((rec.profile || 'default') !== target) return;
          if (trophyGroupKey(rec) !== incomingGroup) return;
          if (!isSmallOldTrophy(rec)) return;
          var oldW = trophyCaptureWidth(rec);
          if (incomingW && oldW && incomingW <= oldW) return;
          remove.push(rec.id);
          dropped[rec.id] = 1;
        });
        if (remove.length) kept = kept.filter(function (rec) { return !dropped[rec.id]; });
      }
    }
    if (kept.length > TROPHY_CAP) {
      /** @type {Record<string, any[]>} */
      var groups = {};
      kept.forEach(function (rec) {
        var key = trophyGroupKey(rec);
        (groups[key] || (groups[key] = [])).push(rec);
      });
      Object.keys(groups).forEach(function (key) {
        var cards = groups[key];
        var over = cards.length - TROPHY_GROUP_CAP;
        if (over <= 0) return;
        cards.sort(function (a, b) { return (Number(a.at) || 0) - (Number(b.at) || 0); });
        // Thin the oldest copies first; the card being saved is never a thinning victim.
        for (var i = 0; i < cards.length && over > 0; i++) {
          if (cards[i].id === keepId) continue;
          remove.push(cards[i].id);
          over--;
        }
      });
      if (remove.length) {
        var gone = {};
        remove.forEach(function (id) { gone[id] = 1; });
        kept = kept.filter(function (rec) { return !gone[rec.id]; });
      }
    }
    kept.sort(trophyEvictionOrder);
    while (kept.length > TROPHY_CAP) {
      var victim = -1;
      for (var i = 0; i < kept.length; i++) {
        if (kept[i].id !== keepId) { victim = i; break; }
      }
      if (victim < 0) break;
      remove.push(kept.splice(victim, 1)[0].id);
    }
    return { remove: remove, kept: kept };
  }

  /** Count, retention boundary and likely next eviction for the 24h rolling store. */
  function trophyRetention(rows, now) {
    var list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    var missing = 0, oldestAt = null, nextExpiryAt = null;
    list.forEach(function (rec) {
      // A clipped card deliberately has no PNG and renders species art; it is not a
      // missing screenshot that the owner needs to repair.
      if (!rec.blob && !rec.captureClipped) missing++;
      if (typeof rec.at === 'number' && isFinite(rec.at)) {
        if (oldestAt == null || rec.at < oldestAt) oldestAt = rec.at;
        var expiry = rec.at + TROPHY_TTL_MS;
        if (nextExpiryAt == null || expiry < nextExpiryAt) nextExpiryAt = expiry;
      }
    });
    // Predict with the pruner's own plan, not a rank-only sort: a full store of one event fish is
    // trimmed by group first, so naming the oldest ordinary card would name a card that survives.
    // The probe card stands in for the next capture and is excluded from being its own victim.
    /** @type {any} */
    var evictAt = null;
    if (list.length >= TROPHY_CAP) {
      var probe = { id: '__next-capture', at: now, profile: (list[0] && list[0].profile) || 'default', species: '', rarity: '' };
      var plan = trophyPrunePlan(list.concat([probe]), probe.profile, now, probe.id);
      /** @type {Record<string, boolean>} */
      var gone = {};
      plan.remove.forEach(function (id) { gone[id] = true; });
      list.filter(function (rec) { return gone[rec.id]; })
        .sort(function (a, b) { return (Number(a.at) || 0) - (Number(b.at) || 0); })
        .forEach(function (rec) { if (!evictAt) evictAt = rec; });
    }
    return {
      total: list.length,
      cap: TROPHY_CAP,
      slots: Math.max(0, TROPHY_CAP - list.length),
      missing: missing,
      oldestAt: oldestAt,
      nextExpiryAt: nextExpiryAt,
      evictAt: evictAt,
    };
  }

  function trophySpan(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms <= 0) return 'soon';
    var mins = Math.ceil(ms / 60000);
    if (mins < 60) return mins + 'm';
    var hours = Math.floor(mins / 60), rest = mins % 60;
    return hours + 'h' + (rest ? ' ' + rest + 'm' : '');
  }

  function trophyRetentionText(info, now) {
    if (!info || !info.total) return '0/' + TROPHY_CAP + ' saved · cards expire 24h after catch';
    var parts = [info.total + '/' + info.cap + ' saved'];
    if (info.evictAt) parts.push('next capture evicts ' + (info.evictAt.species || 'the oldest'));
    else if (info.slots === 1) parts.push('1 slot left');
    else parts.push(info.slots + ' slots left');
    if (info.nextExpiryAt != null) parts.push('oldest expires in ' + trophySpan(info.nextExpiryAt - now));
    if (info.missing) parts.push(info.missing + ' missing');
    return parts.join(' · ');
  }

  /**
   * Run one IndexedDB readwrite operation across both trophy stores and always close the handle.
   * The facade routes put() by rec.keep and delete() to both stores, so callers need not know
   * which store holds a record. getAll() returns the 24h rolling rows; getAllKept() the kept ones.
   * @template T
   * @param {(store: { getAll: () => IDBRequest, getAllKept: () => IDBRequest, put: (rec: any) => IDBRequest, delete: (id: any) => void }, tx: IDBTransaction) => Promise<T>} work
   * @param {T} fallback
   * @returns {Promise<T>}
   */
  async function withTrophyStore(work, fallback) {
    /** @type {IDBDatabase | null} */
    var db = null;
    try {
      db = await openTrophyDb();
      var tx = db.transaction([TROPHY_STORE, TROPHY_KEPT_STORE], 'readwrite');
      var cards = tx.objectStore(TROPHY_STORE);
      var kept = tx.objectStore(TROPHY_KEPT_STORE);
      var store = {
        getAll: function () { return cards.getAll(); },
        getAllKept: function () { return kept.getAll(); },
        put: function (rec) { return rec && rec.keep ? kept.put(rec) : cards.put(rec); },
        delete: function (id) { cards.delete(id); kept.delete(id); },
      };
      return await work(store, tx);
    } catch (e) {
      return fallback;
    } finally {
      if (db) try { db.close(); } catch (e) {}
    }
  }

  /**
   * Read and prune trophy records synchronously inside one IDBRequest.onsuccess callback so
   * Chromium's IDBTransaction stays active for every store.delete() instead of throwing
   * TransactionInactiveError across Promise microtasks.
   */
  function pruneTrophiesInStore(store, prof, now, keepId) {
    return new Promise(function (resolve) {
      try {
        var r = store.getAll();
        r.onsuccess = function () {
          var all = Array.isArray(r.result) ? r.result : [];
          // This runs on the 24h rolling store only; kept cards live in their own store and
          // never pass through this plan. Ordinary cards evict before protected ones.
          var plan = trophyPrunePlan(all, prof, now, keepId);
          plan.remove.forEach(function (id) {
            if (id == null) return;
            try { store.delete(id); } catch (e) {}
          });
          var rowsForProf = plan.kept.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
          resolve(rowsForProf);
        };
        r.onerror = function () { resolve([]); };
      } catch (e) { resolve([]); }
    });
  }

  async function saveTrophyCard(row, blob, reason, meta) {
    if (!row || !isTrophyCatchRow(row)) return;
    await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      var at = typeof row.t === 'number' ? row.t : Date.now();
      var prof = String(row.profile || profileName() || 'default');
      var clipped = !!(meta && meta.clipped);
      // artClipped means part of the art at the game-view edge was cut; the stored PNG keeps the
      // largest visible crop and complete card frame, so it is not a clipped record.
      var artClipped = !clipped && !!(meta && meta.artClipped);
      // A late capture that passed the plausibility gate keeps its PNG and is flagged so the UI
      // can say the card may be mid-animation. It is not an error: captureError stays null.
      var fallback = meta && meta.fallback ? String(meta.fallback) : null;
      var id = at + ':' + Math.random().toString(36).slice(2, 7);
      store.put({
        id: id,
        at: at,
        profile: prof,
        species: String(row.species || 'Unknown'),
        rarity: String(row.rarity || ''),
        quality: String(row.quality || ''),
        weight: String(row.weight || ''),
        value: String(row.value || ''),
        shiny: !!row.shiny,
        golden: !!row.golden,
        keep: false,
        // A clipped capture keeps its metadata but never stores the cut PNG. The list and
        // lightbox use the species-art fallback, and the cleanup pass has no cut image to keep.
        blob: clipped ? null : (blob || null),
        captureClipped: clipped,
        captureArtClipped: artClipped,
        captureFallback: clipped ? null : fallback,
        captureClean: meta && meta.scrubbed ? {
          scrimPixels: Number(meta.scrimPixels) || 0,
          edgeSpecks: Number(meta.edgeSpecks) || 0,
          removed: Number(meta.removed) || 0,
          scrubbedAt: Date.now(),
        } : null,
        captureMeta: meta ? {
          source: meta.source || null,
          box: meta.box || null,
          crop: meta.crop || null,
          output: meta.output || null,
          encoded: meta.encoded || null,
          fallback: fallback,
          extra: Number(meta.extra) || 0,
          clipped: clipped,
          artClipped: artClipped,
          frameSource: meta.frameSource || null,
          snapshotAgeMs: meta.snapshotAgeMs != null ? (Number(meta.snapshotAgeMs) || 0) : null,
          cardNodeSeen: typeof meta.cardNodeSeen === 'boolean' ? meta.cardNodeSeen : null,
          cardNodeMismatch: !!meta.cardNodeMismatch,
        } : null,
        captureError: clipped ? 'edge-clipped' : ((blob || artClipped) ? null : String(reason || 'no-png')),
      });
      await pruneTrophiesInStore(store, prof, Date.now(), id);
      await txDone;
    }, undefined);
    await refreshTrophyCounts();
    if (trophyPopOpen) renderTrophyPop();
  }

  async function listTrophyCards(prof) {
    var target = String(prof || profileName() || 'default');
    var rows = await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      var found = await pruneTrophiesInStore(store, target, Date.now());
      await txDone;
      return found;
    }, []);
    await markAlreadyScrubbed(rows);
    return rows;
  }

  /** All kept cards for one profile. The kept collection has no 24h TTL and no card cap. */
  async function listKeptTrophyCards(prof) {
    var target = String(prof || profileName() || 'default');
    var rows = await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      var all = await new Promise(function (resolve) {
        try {
          var r = store.getAllKept();
          r.onsuccess = function () { resolve(Array.isArray(r.result) ? r.result : []); };
          r.onerror = function () { resolve([]); };
        } catch (e) { resolve([]); }
      });
      await txDone;
      return all.filter(function (rec) { return rec && (rec.profile || 'default') === target; });
    }, []);
    rows.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
    await markAlreadyScrubbed(rows);
    return rows;
  }

  /** Clear one profile's cards from one collection; 'kept' clears the kept store only. */
  async function clearTrophyCards(prof, scope) {
    var target = String(prof || profileName() || 'default');
    var keptOnly = scope === 'kept';
    await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
      await new Promise(function (resolve) {
        try {
          var r = keptOnly ? store.getAllKept() : store.getAll();
          r.onsuccess = function () {
            var rows = Array.isArray(r.result) ? r.result : [];
            rows.forEach(function (rec) {
              if (rec && (rec.profile || 'default') === target) {
                try { store.delete(rec.id); } catch (e) {}
              }
            });
            resolve(undefined);
          };
          r.onerror = function () { resolve(undefined); };
        } catch (e) { resolve(undefined); }
      });
      await txDone;
    }, undefined);
    await refreshTrophyCounts();
    if (trophyPopOpen) renderTrophyPop();
  }

  async   function resetCleanConfirm() {
    cleanConfirmUntil = 0;
    if (cleanConfirmTimer) { clearTimeout(cleanConfirmTimer); cleanConfirmTimer = null; }
    if (ui.trophyClean) {
      ui.trophyClean.textContent = 'clean';
      ui.trophyClean.classList.remove('armed');
    }
  }

  /** Decode a stored PNG without assuming createImageBitmap exists in every browser. */
  function decodeTrophyImage(blob) {
    return new Promise(function (resolve) {
      function fromElement() {
        if (typeof Image === 'undefined' || typeof URL === 'undefined') return resolve(null);
        var url = URL.createObjectURL(blob);
        var img = new Image();
        img.onload = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(img); };
        img.onerror = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(null); };
        img.src = url;
      }
      try {
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(blob).then(resolve, fromElement);
        } else {
          fromElement();
        }
      } catch (e) {
        fromElement();
      }
    });
  }

  /** Run the same speck cleanup used at capture time over one already-saved PNG. */
  async function cleanTrophyBlob(blob) {
    var timing = window.AutoFishTiming;
    if (!timing || typeof timing.stripCardSpecks !== 'function' || typeof timing.stripCardScrim !== 'function') return null;
    var img = await decodeTrophyImage(blob);
    if (!img) return null;
    try {
      var source = /** @type {any} */ (img);
      var w = source.width || source.naturalWidth || 0;
      var h = source.height || source.naturalHeight || 0;
      if (!w || !h) return null;
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(source, 0, 0, w, h);
      var frame = ctx.getImageData(0, 0, w, h);
      // Saved cards from older builds still carry the enclosed dim-scrim shadow the capture
      // pass now clears, so run the same scrim pass before the speck pass.
      var scrim = timing.stripCardScrim({ d: frame.data, w: w, h: h }, { pad: 8 });
      if (!scrim || !scrim.d || !scrim.w || !scrim.h || !scrim.stats) return null;
      var cleaned = timing.stripCardSpecks({ d: scrim.d, w: scrim.w, h: scrim.h }, { pad: 8, minFrac: 0.01 });
      if (!cleaned || !cleaned.d || !cleaned.w || !cleaned.h || !cleaned.stats) return null;
      var stats = Object.assign({}, cleaned.stats, {
        scrimPixels: (scrim.stats && scrim.stats.scrimPixels) || 0,
      });
      if (!cleaned.stats.removed && !cleaned.stats.edgeSpecks && !stats.scrimPixels) return { skipped: true, stats: stats };
      var out = document.createElement('canvas');
      out.width = cleaned.w;
      out.height = cleaned.h;
      var outCtx = out.getContext('2d');
      if (!outCtx) return null;
      var image = outCtx.createImageData(cleaned.w, cleaned.h);
      image.data.set(cleaned.d);
      outCtx.putImageData(image, 0, 0);
      var nextBlob = await new Promise(function (resolve) {
        try { out.toBlob(resolve, 'image/png'); } catch (e) { resolve(null); }
      });
      if (!nextBlob) return null;
      return { blob: nextBlob, stats: stats, w: cleaned.w, h: cleaned.h };
    } catch (e) {
      return null;
    } finally {
      if (img && typeof img.close === 'function') { try { img.close(); } catch (e) {} }
    }
  }

  /**
   * Backfill the capture-scrub marker for cards saved before it existed.
   *
   * New captures write `captureClean` at save. 3.9.80/3.9.81 already scrubbed at capture but
   * recorded nothing, so they looked legacy to `needsTrophyClean()`. Run the saved-card pass once
   * over an unmarked PNG: no changes means it was already scrubbed, so mark it and stop flagging
   * it. A genuine legacy card still changes, stays eligible for Clean, and carries
   * `scrubCheckedAt` so the list does not decode it again.
   */
  async function markAlreadyScrubbed(rows) {
    if (typeof window === 'undefined' || !window.AutoFishTiming) return;
    var pending = (Array.isArray(rows) ? rows : []).filter(function (rec) {
      return rec && rec.blob && !rec.captureClean && !rec.cleanedAt && !rec.scrubCheckedAt;
    });
    for (var i = 0; i < pending.length; i++) {
      var rec = pending[i];
      /** @type {any} */
      var result = null;
      try { result = await cleanTrophyBlob(rec.blob); } catch (e) { result = null; }
      // An unreadable card keeps no verdict: it stays legacy work and is retried on a later read.
      if (!result) continue;
      rec.scrubCheckedAt = Date.now();
      if (result.skipped) {
        rec.captureClean = {
          scrimPixels: 0, edgeSpecks: 0, removed: 0, backfilled: true,
        };
      }
      await withTrophyStore(async function (store, tx) {
        var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
        store.put(rec);
        await txDone;
      }, undefined);
    }
  }

  /** Cards never cleaned, or cleaned before the attached-edge pass, need one run. */
  function needsTrophyClean(rec) {
    if (!rec || !rec.blob || rec.captureClean) return false;
    return !rec.cleanedAt || !rec.cleanStats ||
      rec.cleanStats.edgeSpecks == null || rec.cleanStats.scrimPixels == null;
  }

  async function cleanSavedTrophies(prof) {
    if (trophyCleanBusy) return;
    trophyCleanBusy = true;
    if (ui.trophyClean) ui.trophyClean.disabled = true;
    try {
      var rows = (await listTrophyCards(prof)).concat(await listKeptTrophyCards(prof));
      // Cards cleaned before the attached-edge pass have stats without edgeSpecks. Include
      // them so the fix can reach the existing store; new-version cleans skip normally.
      var targets = rows.filter(needsTrophyClean);
      if (!targets.length) {
        showTrophyStatus('No saved cards need cleaning.', 4000);
        return;
      }
      var cleaned = 0, already = 0, failed = 0;
      for (var i = 0; i < targets.length; i++) {
        var rec = targets[i];
        showTrophyStatus('cleaning ' + (i + 1) + '/' + targets.length + '…', 0);
        var result = await cleanTrophyBlob(rec.blob);
        if (!result) { failed++; continue; }
        var finished = result;
        if (finished.skipped) {
          await withTrophyStore(async function (store, tx) {
            var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
            store.put(Object.assign({}, rec, { cleanedAt: Date.now(), cleanStats: finished.stats }));
            await txDone;
          }, undefined);
          already++;
          continue;
        }
        await withTrophyStore(async function (store, tx) {
          var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
          store.put(Object.assign({}, rec, {
            backupBlob: rec.backupBlob || rec.blob,
            blob: finished.blob,
            cleanedAt: Date.now(),
            cleanStats: finished.stats,
            captureError: null,
          }));
          await txDone;
        }, undefined);
        cleaned++;
      }
      showTrophyStatus('cleaned ' + cleaned + ' · ' + already + ' already clean · ' + failed + ' failed', 7000);
      await refreshTrophyCounts();
    } finally {
      trophyCleanBusy = false;
      if (ui.trophyClean) ui.trophyClean.disabled = false;
      resetCleanConfirm();
      if (trophyPopOpen) await renderTrophyPop();
    }
  }

  async function restoreTrophyOriginals(prof) {
    if (trophyCleanBusy) return;
    trophyCleanBusy = true;
    if (ui.trophyRestore) ui.trophyRestore.disabled = true;
    try {
      var rows = (await listTrophyCards(prof)).concat(await listKeptTrophyCards(prof));
      var targets = rows.filter(function (r) { return r.backupBlob; });
      if (!targets.length) {
        showTrophyStatus('No original card images to restore.', 4000);
        return;
      }
      await withTrophyStore(async function (store, tx) {
        var txDone = new Promise(function (res) { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
        targets.forEach(function (rec) {
          store.put(Object.assign({}, rec, {
            blob: rec.backupBlob,
            backupBlob: null,
            cleanedAt: null,
            cleanStats: null,
          }));
        });
        await txDone;
      }, undefined);
      showTrophyStatus('restored ' + targets.length + ' original card image' + (targets.length === 1 ? '' : 's') + '.', 6000);
      await refreshTrophyCounts();
    } finally {
      trophyCleanBusy = false;
      if (ui.trophyRestore) ui.trophyRestore.disabled = false;
      if (trophyPopOpen) await renderTrophyPop();
    }
  }

  async function refreshTrophyCounts() {
    var prof = profileName();
    var recent = await listTrophyCards(prof);
    var kept = await listKeptTrophyCards(prof);
    var info = trophyRetention(recent, Date.now());
    var all = recent.concat(kept);
    var next = { total: all.length, missing: 0, Legendary: 0, Secret: 0, variant: 0,
      kept: kept.length, recent: recent.length, cap: info.cap, slots: info.slots,
      oldestAt: info.oldestAt, nextExpiryAt: info.nextExpiryAt, evictAt: info.evictAt, backups: 0 };
    all.forEach(function (r) {
      if (!r.blob && !r.captureClipped) next.missing++;
      if (r.rarity === 'Legendary') next.Legendary++;
      if (r.rarity === 'Secret') next.Secret++;
      if (r.shiny || r.golden) next.variant++;
      if (r.backupBlob) next.backups++;
    });
    trophyCounts = next;
    renderLog();
  }

  function showTrophyStatus(msg, ttlMs) {
    if (!ui.trophyStatus) return;
    ui.trophyStatus.textContent = msg;
    ui.trophyStatus.classList.remove('hide');
    if (trophyStatusTimer) clearTimeout(trophyStatusTimer);
    trophyStatusTimer = null;
    if (ttlMs && ttlMs > 0) {
      trophyStatusTimer = setTimeout(function () {
        if (trophyPopOpen && ui.trophyStatus) ui.trophyStatus.classList.add('hide');
      }, ttlMs);
    }
  }

  async function setTrophyKeep(rec, keep) {
    if (!rec || !rec.id) return;
    var next = !!keep;
    var now = Date.now();
    var expired = typeof rec.at !== 'number' || rec.at < now - TROPHY_TTL_MS;
    // Keep is also available inside a grouped lightbox. The list re-render below resets
    // trophyCurrentRows to the whole filtered set, so hold the open sequence and its index.
    var lightboxRows = trophyLightboxOpen ? trophyCurrentRows.slice() : null;
    var lightboxIdx = trophyLightboxIdx;
    // A rejected write must not paint a Keep state the store does not hold, so report success
    // only when the transaction completes and show an error for a throw or abort.
    var saved = await withTrophyStore(async function (store, tx) {
      var txDone = new Promise(function (res) {
        tx.oncomplete = function () { res(true); };
        tx.onerror = tx.onabort = function () { res(false); };
      });
      // A kept card moves to the unlimited kept store; releasing returns it to the 24h store
      // only while it is still inside the 24h window. Remove it from its old store first.
      store.delete(rec.id);
      if (next) {
        store.put(Object.assign({}, rec, { keep: true }));
      } else if (!expired) {
        store.put(Object.assign({}, rec, { keep: false }));
        await pruneTrophiesInStore(store, String(rec.profile || profileName() || 'default'), now, rec.id);
      }
      return await txDone;
    }, false);
    if (!saved) {
      showTrophyStatus('Could not save Keep — try again.', 5000);
      return;
    }
    rec.keep = next;
    await refreshTrophyCounts();
    if (trophyPopOpen) await renderTrophyPop();
    if (trophyLightboxOpen && lightboxRows) {
      // Keeping or releasing always moves the card out of the open collection, so the fresh
      // list no longer has it. Drop held records that are gone, keep the last valid index and
      // paint the surviving neighbour; close the lightbox when the group is empty.
      var live = {};
      trophyCurrentRows.forEach(function (r) { if (r && r.id != null) live[r.id] = true; });
      var held = lightboxRows.filter(function (r) { return r && live[r.id]; });
      if (!held.length) {
        closeTrophyLightbox();
      } else {
        trophyCurrentRows = held;
        trophyLightboxIdx = Math.max(0, Math.min(lightboxIdx, held.length - 1));
        renderTrophyLightbox();
      }
    }
    showTrophyStatus(next
      ? 'Kept — moved to the kept collection; no 24h expiry and no card cap.'
      : (expired ? 'Kept card released to 24h expiry.' : 'Released — back in the 24h list.'), 5000);
  }

  function revokeTrophyUrls() {
    while (trophyUrls.length) {
      var u = trophyUrls.pop();
      try { if (u) URL.revokeObjectURL(u); } catch (e) {}
    }
  }

  function resetClearConfirm() {
    clearConfirmUntil = 0;
    if (clearConfirmTimer) { clearTimeout(clearConfirmTimer); clearConfirmTimer = null; }
    if (ui.trophyClear) {
      ui.trophyClear.textContent = 'clear';
      ui.trophyClear.classList.remove('armed');
    }
  }

  function revokeLightboxUrl() {
    if (trophyLightboxUrl) {
      try { URL.revokeObjectURL(trophyLightboxUrl); } catch (e) {}
      trophyLightboxUrl = null;
    }
  }

  var FISH_ATLAS_PACKS = [
    { json: 'sheet-fish-standard-0.json', base: 'fish', shiny: 'fish-shiny', ui: 'fish-ui' },
    { json: 'sheet-fish-swamp-0.json', base: 'swamp-fish', shiny: 'swamp-fish-shiny', ui: 'swamp-fish-ui' },
    { json: 'sheet-fish-arctic-0.json', base: 'arctic-fish', shiny: 'arctic-fish-shiny', ui: 'arctic-fish-ui' },
    { json: 'sheet-fish-volcanic-0.json', base: 'volcanic-fish', shiny: 'volcanic-fish-shiny', ui: 'volcanic-fish-ui' }
  ];
  var UI_ATLAS_FRAMES = {
    'fishing-misc/Fish-Tier-Rare': 'ui:tier-rare',
    'fishing-misc/Fish-Tier-Epic': 'ui:tier-epic',
    'fishing-misc/Fish-Tier-Legendary': 'ui:tier-legendary',
    'fishing-misc/Fish-Tier-Secret': 'ui:tier-secret',
    // The game's own sparkle: the exact seven frames its shiny card animates. Keeping all seven
    // means the lightbox can move, not just show a different still.
    'shiny-star/star1': 'ui:star1',
    'shiny-star/star2': 'ui:star2',
    'shiny-star/star3': 'ui:star3',
    'shiny-star/star4': 'ui:star4',
    'shiny-star/star5': 'ui:star5',
    'shiny-star/star6': 'ui:star6',
    'shiny-star/star7': 'ui:star7'
  };
  /** @type {Promise<Record<string, { pngUrl: string, frame: { x: number, y: number, w: number, h: number }, frames: { x: number, y: number, w: number, h: number }[] }>> | null} */
  var fishAtlasPromise = null;
  /** @type {Record<string, Promise<HTMLImageElement | null>>} */
  var fishAtlasImages = {};
  /** @type {Record<string, string>} */
  var fishSpriteCache = {};

  function atlasOrigin() {
    if (typeof location !== 'undefined' && /lofi\.town$/i.test(location.hostname || '')) return location.origin;
    return 'https://app.lofi.town';
  }

  function loadFishAtlas() {
    if (fishAtlasPromise) return fishAtlasPromise;
    fishAtlasPromise = (async function () {
      /** @type {Record<string, { pngUrl: string, frame: { x: number, y: number, w: number, h: number }, frames: { x: number, y: number, w: number, h: number }[] }>} */
      var index = {};
      if (typeof fetch !== 'function') return index;
      var origin = atlasOrigin();
      await Promise.all(FISH_ATLAS_PACKS.map(async function (pack) {
        try {
          var res = await fetch(origin + '/texture-packs/' + pack.json);
          if (!res.ok) return;
          var json = await res.json();
          var fileId = json && json.meta && json.meta.png_file_id;
          var frames = json && json.frames;
          if (!fileId || !frames) return;
          var pngUrl = 'https://utfs.io/a/3c8oj5o1o1/' + fileId;
          // Natural key order keeps numbered frames in order even when the JSON object is not
          // authored that way. The first frame stays the static species sprite used by the list.
          Object.keys(frames).sort(function (a, b) {
            return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
          }).forEach(function (k) {
            var slash = k.indexOf('/');
            if (slash < 0) return;
            var prefix = k.slice(0, slash);
            var kind = prefix === pack.shiny ? 'shiny' : (prefix === pack.base ? 'base' : (prefix === pack.ui ? 'ui' : ''));
            if (!kind) return;
            var rest = k.slice(slash + 1);
            var subSlash = rest.indexOf('/');
            var speciesKey = (subSlash >= 0 ? rest.slice(0, subSlash) : rest).toLowerCase();
            var mapKey = kind + ':' + speciesKey;
            var fr = frames[k] && frames[k].frame;
            if (!fr || !(fr.w > 0) || !(fr.h > 0)) return;
            var slot = index[mapKey];
            if (!slot) {
              index[mapKey] = { pngUrl: pngUrl, frame: fr, frames: [fr] };
            } else if (slot.pngUrl === pngUrl && slot.frames.indexOf(fr) < 0) {
              slot.frames.push(fr);
            }
          });
        } catch (e) {}
      }).concat([(async function () {
        try {
          var res = await fetch(origin + '/texture-packs/sheet-ui-fishing-0.json');
          if (!res.ok) return;
          var json = await res.json();
          var fileId = json && json.meta && json.meta.png_file_id;
          var frames = json && json.frames;
          if (!fileId || !frames) return;
          var pngUrl = 'https://utfs.io/a/3c8oj5o1o1/' + fileId;
          Object.keys(UI_ATLAS_FRAMES).forEach(function (fk) {
            var fr = frames[fk] && frames[fk].frame;
            if (fr && fr.w > 0 && fr.h > 0) index[UI_ATLAS_FRAMES[fk]] = { pngUrl: pngUrl, frame: fr, frames: [fr] };
          });
        } catch (e) {}
      })()]));
      return index;
    })();
    return fishAtlasPromise;
  }

  function loadAtlasImage(url) {
    if (Object.prototype.hasOwnProperty.call(fishAtlasImages, url)) return fishAtlasImages[url];
    fishAtlasImages[url] = new Promise(function (resolve) {
      if (typeof Image === 'undefined') return resolve(null);
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
    return fishAtlasImages[url];
  }

  async function cropAtlasEntry(cacheKey, hit) {
    if (!hit) return null;
    if (fishSpriteCache[cacheKey]) return fishSpriteCache[cacheKey];
    var sheetImg = await loadAtlasImage(hit.pngUrl);
    if (!sheetImg || typeof document === 'undefined') return null;
    try {
      var c = document.createElement('canvas');
      c.width = hit.frame.w;
      c.height = hit.frame.h;
      var ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(sheetImg, hit.frame.x, hit.frame.y, hit.frame.w, hit.frame.h, 0, 0, hit.frame.w, hit.frame.h);
      var url = c.toDataURL('image/png');
      fishSpriteCache[cacheKey] = url;
      return url;
    } catch (e) {
      return null;
    }
  }

  /** @type {Promise<any> | null} */
  var trophyStarAssetsPromise = null;
  /** @type {Record<string, any>} */
  var trophyStarFixes = {};

  /**
   * Crop the seven twinkle frames once: their alpha masks for matching, and one strip data URL for
   * the overlay and for the downloaded still. CORS-clean because the atlas is fetched with
   * crossOrigin='anonymous', the same path the species sprites already use.
   */
  function trophyStarAssets() {
    if (trophyStarAssetsPromise) return trophyStarAssetsPromise;
    trophyStarAssetsPromise = (async function () {
      var lib = window.AutoFishTrophyStar;
      if (!lib || typeof document === 'undefined') return null;
      var atlas = await loadFishAtlas();
      var hits = [];
      for (var i = 1; i <= 7; i++) {
        var hit = atlas['ui:star' + i];
        if (!hit) return null;
        hits.push(hit);
      }
      var sheet = await loadAtlasImage(hits[0].pngUrl);
      if (!sheet) return null;
      // Star5 is one row shorter than its six siblings (20x15 against 20x16). Every frame is
      // cropped into the same 20x16 cell so the union mask and the strip stay on one grid.
      var fw = hits[0].frame.w, fh = hits[0].frame.h;
      var masks = [];
      var bright = 0, brightLuma = -1;
      for (var k = 0; k < hits.length; k++) {
        var fr = hits[k].frame;
        var c = document.createElement('canvas');
        c.width = fw; c.height = fh;
        var cx = c.getContext('2d', { willReadFrequently: true });
        if (!cx) return null;
        cx.drawImage(sheet, fr.x, fr.y, fr.w, fr.h, 0, 0, fr.w, fr.h);
        var pix = cx.getImageData(0, 0, fw, fh).data;
        masks.push(lib.maskFromAlpha(pix, fw, fh));
        // The shipped capture should keep the brightest frame, measured rather than assumed: the
        // seven twinkle frames differ in brightness and the middle index is not the brightest.
        var sum = 0, n = 0;
        for (var p = 0; p < pix.length; p += 4) {
          if (pix[p + 3] < 128) continue;
          sum += 0.2126 * pix[p] + 0.7152 * pix[p + 1] + 0.0722 * pix[p + 2];
          n++;
        }
        var luma = n ? sum / n : 0;
        if (luma > brightLuma) { brightLuma = luma; bright = k; }
      }
      var union = lib.unionMasks(masks);
      if (!union) return null;
      // At the 1024 px capture cap a star can be 20% wide (about 205 px), so a 12x source
      // frame (240 px) covers it without upscaling the strip.
      var scale = 12;
      var strip = document.createElement('canvas');
      strip.width = fw * hits.length * scale;
      strip.height = fh * scale;
      var sctx = strip.getContext('2d');
      if (!sctx) return null;
      sctx.imageSmoothingEnabled = false;
      for (var j = 0; j < hits.length; j++) {
        var f = hits[j].frame;
        sctx.drawImage(sheet, f.x, f.y, f.w, f.h, j * fw * scale, 0, fw * scale, fh * scale);
      }
      return { union: union, strip: strip.toDataURL('image/png'), frames: hits.length, w: fw, h: fh, scale: scale, bright: bright };
    })().catch(function () { return null; });
    return trophyStarAssetsPromise;
  }

  /** @param {Blob} blob */
  async function blobBitmap(blob) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(blob); } catch (e) {}
    }
    if (typeof Image === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(blob);
      var im = new Image();
      im.onload = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(im); };
      im.onerror = function () { try { URL.revokeObjectURL(url); } catch (e) {} resolve(null); };
      im.src = url;
    });
  }

  function trophyStarKey(rec) {
    return [rec && rec.at, rec && rec.species, rec && rec.weight, rec && rec.value, rec && rec.rarity].join('|');
  }

  /**
   * Find and scrub the flat star on a shiny capture. Non-destructive: the stored blob is never
   * rewritten; the corrected pixels live in a canvas and a data URL for this viewing only. A match
   * below the confidence floor returns null, and the caller shows the untouched capture.
   */
  function prepareTrophyStar(rec) {
    var key = trophyStarKey(rec);
    if (Object.prototype.hasOwnProperty.call(trophyStarFixes, key)) return trophyStarFixes[key];
    var keys = Object.keys(trophyStarFixes);
    if (keys.length >= 16) delete trophyStarFixes[keys[0]];
    trophyStarFixes[key] = (async function () {
      var lib = window.AutoFishTrophyStar;
      if (!rec || !rec.shiny || !rec.blob || rec.captureClipped || !lib || typeof document === 'undefined') return null;
      var assets = await trophyStarAssets();
      if (!assets) return null;
      var bitmap = await blobBitmap(rec.blob);
      if (!bitmap) return null;
      var w = bitmap.width, h = bitmap.height;
      if (!w || !h) return null;
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var cx = c.getContext('2d', { willReadFrequently: true });
      if (!cx) return null;
      cx.drawImage(bitmap, 0, 0, w, h);
      var frame;
      try { frame = cx.getImageData(0, 0, w, h); } catch (e) { return null; }
      // A stored capture is at most 1024 px wide and the printed star measures 12–18% of its
      // width (60 px on the 380 px reference card, about 204 px at the 1024 px cap). An earlier
      // 1.8–6% window found only an 8x6 fragment of the real sprite, so the range has to reach a
      // fifth of the card.
      var hit = lib.findStar(frame, assets.union, lib.nameplateBounds(w, h), {
        minWidth: Math.max(11, Math.round(w * 0.03)),
        maxWidth: Math.max(20, Math.round(w * 0.2)),
        steps: 12,
        minScore: 0.72,
      });
      if (!hit) return null;
      var scrubbed = lib.scrubStar(frame, hit, assets.union);
      if (!scrubbed || !scrubbed.filled) return null;
      var out = cx.createImageData(w, h);
      out.data.set(scrubbed.data);
      cx.putImageData(out, 0, 0);
      // Only the encoded copy is kept: sixteen cached canvases would pin ~10 MB for the session.
      return { ok: true, url: c.toDataURL('image/png'), w: w, h: h, hit: hit, assets: assets };
    })().catch(function () { return null; });
    return trophyStarFixes[key];
  }

  /**
   * Swap the capture for its scrubbed copy and sit the animated strip exactly over the old star.
   * Only runs while this render's image is still the one mounted, so a fast next/prev cannot leave
   * a star on the wrong card.
   */
  function mountTrophyStar(img, rec, renderSeq) {
    if (!rec || !rec.shiny) return;
    var run = function () {
      prepareTrophyStar(rec).then(function (fix) {
        if (!trophyLightboxImageCurrent(img, renderSeq)) return;
        if (!fix || !fix.ok) return;                     // low confidence: never a blind overlay
        if (img.src !== fix.url) img.src = fix.url;
        if (ui.trophyLbStar) { try { ui.trophyLbStar.remove(); } catch (e) {} }
        ui.trophyLbStar = null;
        var stage = ui.trophyLbStage;
        if (!stage) return;
        var ir = img.getBoundingClientRect(), sr = stage.getBoundingClientRect();
        if (ir.width < 8 || ir.height < 8) return;
        var star = el('span', 'trophy-star');
        star.setAttribute('aria-hidden', 'true');
        star.style.left = (ir.left - sr.left + (fix.hit.x / fix.w) * ir.width) + 'px';
        star.style.top = (ir.top - sr.top + (fix.hit.y / fix.h) * ir.height) + 'px';
        var starW = Math.max(8, (fix.hit.w / fix.w) * ir.width);
        star.style.width = starW + 'px';
        star.style.height = Math.max(6, (fix.hit.h / fix.h) * ir.height) + 'px';
        // One frame is exactly one element width inside the 7x strip, so pixel offsets keep the
        // twinkle frame-aligned (percentage keyframes drift by up to 0.86 frame across seven steps).
        star.style.setProperty('--star-w', starW + 'px');
        star.style.setProperty('--star-rest', (-(fix.assets.bright || 0) * starW) + 'px');
        star.style.backgroundImage = 'url("' + fix.assets.strip + '")';
        stage.appendChild(star);
        ui.trophyLbStar = star;
      });
    };
    if (img.complete && img.naturalWidth) run();
    else img.addEventListener('load', run, { once: true });
  }

  function trophySpriteQuery(rec) {
    if (!rec || !rec.species || typeof document === 'undefined') return null;
    var raw = String(rec.species);
    var base = raw.replace(/^(Shiny|Golden)\s+/i, '').trim();
    try {
      if (window.AutoFishLedger && window.AutoFishLedger.speciesInfo) {
        var info = window.AutoFishLedger.speciesInfo(raw);
        if (info && info.base) base = info.base;
      }
    } catch (e) {}
    if (!base) return null;
    var cands = [base.toLowerCase()];
    var qm = base.replace(/\?/g, '-questionMark').toLowerCase();
    if (qm !== cands[0]) cands.push(qm);
    return {
      cacheKey: (rec.shiny ? 'shiny:' : 'base:') + base.toLowerCase(),
      cands: cands,
      order: rec.shiny ? ['shiny', 'base', 'ui'] : ['base', 'ui']
    };
  }

  function findTrophyAtlasHit(atlas, query) {
    var order = query.order;
    var cands = query.cands;
    for (var i = 0; i < order.length; i++) {
      for (var j = 0; j < cands.length; j++) {
        var hit = atlas[order[i] + ':' + cands[j]];
        if (hit) return hit;
      }
    }
    return null;
  }

  async function resolveTrophySprite(rec) {
    var query = trophySpriteQuery(rec);
    if (!query) return null;
    if (fishSpriteCache[query.cacheKey]) return fishSpriteCache[query.cacheKey];
    var atlas = await loadFishAtlas();
    return cropAtlasEntry(query.cacheKey, findTrophyAtlasHit(atlas, query));
  }

  /**
   * Contain-fit the saved PNG inside the available stage at its natural size. A saved card is
   * never enlarged: the 2026-12-14 audit found 203x254 and 208x260 Secret captures that the
   * old 465px minimum stretched 1.8x. A card larger than the stage is scaled down, and x/y are
   * the equal margins on each axis. targetH remains part of the call shape for the placeholder.
   */
  function trophyCardFit(stageW, stageH, nw, nh, targetH) {
    if (!(stageW > 0) || !(stageH > 0) || !(nw > 0) || !(nh > 0)) return null;
    var scale = Math.min(stageW / nw, stageH / nh, 1);
    if (!(scale > 0)) return null;
    var w = Math.max(1, Math.round(nw * scale));
    var h = Math.max(1, Math.round(nh * scale));
    var x = Math.max(0, (stageW - w) / 2);
    var y = Math.max(0, (stageH - h) / 2);
    return { w: w, h: h, scale: scale, x: x, y: y, left: x, right: x, top: y, bottom: y };
  }

  /** Size the visible card box to its natural pixels, contained by the stage. */
  function sizeTrophyShot(fig, img, stage, rec) {
    if (!fig || !img || !stage) return;
    trophyFit = { fig: fig, img: img, stage: stage, rec: rec || null };
    var apply = function () {
      var nw = img.naturalWidth || img.width || 0;
      var nh = img.naturalHeight || img.height || 0;
      var r = stage.getBoundingClientRect ? stage.getBoundingClientRect() : null;
      if (!nw || !nh || !r || !r.width || !r.height) return;
      // The clipped-art note is a sibling in the same flex column. Reserve its height before the
      // fit, or the card is squeezed below the target when the note appears.
      var shot = fig.parentNode;
      var note = shot && shot.querySelector ? shot.querySelector('.trophy-lb-clipped-note') : null;
      var availH = Math.max(1, r.height - (note ? (note.offsetHeight || 0) + 8 : 0));
      var targetH = Math.min(nh, availH);
      var fit = trophyCardFit(r.width, availH, nw, nh, targetH);
      if (!fit) return;
      fig.style.width = fit.w + 'px';
      fig.style.height = fit.h + 'px';
      // Small read-only diagnostic for a live card-size check; no state and no storage.
      try {
        if (window.__panel) window.__panel.lastTrophyFit = {
          id: rec && rec.id, nw: nw, nh: nh, targetH: targetH,
          scale: +fit.scale.toFixed(3), w: fig.style.width, h: fig.style.height
        };
      } catch (e) {}
    };
    if (img.complete) apply();
    else img.addEventListener('load', apply, { once: true });
  }

  /** Size the placeholder to the same 4:5, 465px card standard as a saved PNG. */
  function sizeTrophyPlaceholder(node, stage) {
    if (!node || !stage || !stage.getBoundingClientRect) return;
    trophyFit = { missing: node, stage: stage };
    var r = stage.getBoundingClientRect();
    if (!r || !r.width || !r.height) return;
    var targetH = Math.max(1, Math.min(TROPHY_CARD_REF_H, r.height));
    var fit = trophyCardFit(r.width, r.height, TROPHY_CARD_REF_W, TROPHY_CARD_REF_H, targetH);
    if (!fit) return;
    node.style.width = fit.w + 'px';
    node.style.height = fit.h + 'px';
    try {
      if (window.__panel) window.__panel.lastTrophyFit = {
        id: 'missing', nw: 0, nh: 0, targetH: targetH,
        scale: +fit.scale.toFixed(3), w: node.style.width, h: node.style.height, missing: true
      };
    } catch (e) {}
  }

  /** Refit the open card after the window changes size; close clears the detached reference. */
  function refitTrophyShot() {
    if (!trophyFit || !trophyFit.stage) { trophyFit = null; return; }
    if (trophyFit.missing) {
      if (!trophyFit.missing.isConnected) { trophyFit = null; return; }
      sizeTrophyPlaceholder(trophyFit.missing, trophyFit.stage);
      return;
    }
    if (!trophyFit.fig || !trophyFit.fig.isConnected) { trophyFit = null; return; }
    sizeTrophyShot(trophyFit.fig, trophyFit.img, trophyFit.stage, trophyFit.rec);
  }

  function clearTrophyLbIdle() {
    if (trophyLbIdleTimer) {
      clearTimeout(trophyLbIdleTimer);
      trophyLbIdleTimer = null;
    }
  }

  /** One stable filename: species, rarity, and the day the card was caught. */
  function trophyDownloadName(rec, at) {
    var slug = function (text, fallback) {
      var out = String(text == null ? '' : text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      return out || fallback;
    };
    return 'autofish-' + slug(rec && rec.species, 'trophy') + '-' + slug(rec && rec.rarity, 'unknown') + '-' + dayKey(new Date(at || Date.now())) + '.png';
  }

  /** @param {Blob | null} blob @param {any} rec */
  function saveTrophyBlob(blob, rec) {
    if (!blob) return;
    if (typeof URL === 'undefined' || !URL.createObjectURL || !document.body) return;
    var url = URL.createObjectURL(blob);
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = trophyDownloadName(rec, rec.at);
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
    }
  }

  /**
   * Download the card. A shiny card whose star was located is composited with the brightest frame,
   * so the saved PNG matches the lightbox instead of keeping the flat baked star. Everything else
   * saves the stored blob unchanged.
   */
  function downloadTrophyPng(rec) {
    if (!rec || rec.captureClipped || !rec.blob) return;
    if (typeof URL === 'undefined' || !URL.createObjectURL || !document.body) return;
    if (!rec.shiny || typeof window.AutoFishTrophyStar === 'undefined') { saveTrophyBlob(rec.blob, rec); return; }
    prepareTrophyStar(rec).then(function (fix) {
      if (!fix || !fix.ok || typeof document === 'undefined') { saveTrophyBlob(rec.blob, rec); return; }
      try {
        var c = document.createElement('canvas');
        c.width = fix.w; c.height = fix.h;
        var got = c.getContext('2d');
        if (!got) { saveTrophyBlob(rec.blob, rec); return; }
        var dcx = /** @type {CanvasRenderingContext2D} */ (got);
        var done = function (blob) { saveTrophyBlob(blob || rec.blob, rec); };
        var base = new Image();
        base.onload = function () {
          try { dcx.drawImage(base, 0, 0, fix.w, fix.h); } catch (e) {}
          var strip = new Image();
          strip.onload = function () {
            try {
              dcx.imageSmoothingEnabled = false;
              var s = fix.assets.scale;
              var frameIdx = fix.assets.bright || 0;
              dcx.drawImage(strip, frameIdx * fix.assets.w * s, 0, fix.assets.w * s, fix.assets.h * s,
                fix.hit.x, fix.hit.y, fix.hit.w, fix.hit.h);
            } catch (e) {}
            c.toBlob(done, 'image/png');
          };
          strip.onerror = function () { c.toBlob(done, 'image/png'); };
          strip.src = fix.assets.strip;
        };
        base.onerror = function () { saveTrophyBlob(rec.blob, rec); };
        base.src = fix.url;
      } catch (e) {
        saveTrophyBlob(rec.blob, rec);
      }
    }).catch(function () { saveTrophyBlob(rec.blob, rec); });
  }

  /**
   * Hide the nav and the whole dock (Keep, Download, Close) together. A pointer or focus inside
   * the dock keeps it up, and focus moves to the lightbox before anything focused disappears.
   */
  function setTrophyLbChromeHidden(hidden) {
    if (!ui.trophyLightbox) return;
    hidden = !!hidden;
    var active = (root && root.activeElement) || document.activeElement;
    var dockFocused = !!(ui.trophyLbFoot && active && ui.trophyLbFoot.contains(active));
    if (hidden && (trophyLbHover || dockFocused)) {
      armTrophyLbIdle(LB_IDLE_MS);
      return;
    }
    if (hidden && active && (active === ui.trophyLbPrev || active === ui.trophyLbNext || active === ui.trophyLbKeep ||
      active === ui.trophyLbDownload || active === ui.trophyLbClose)) {
      try { ui.trophyLightbox.focus(); } catch (e) {}
    }
    ui.trophyLightbox.classList.toggle('chrome-idle', hidden);
    if (ui.trophyLbPrev) ui.trophyLbPrev.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    if (ui.trophyLbNext) ui.trophyLbNext.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    if (ui.trophyLbFoot) ui.trophyLbFoot.setAttribute('aria-hidden', hidden ? 'true' : 'false');
  }

  function armTrophyLbIdle(ms) {
    clearTrophyLbIdle();
    if (!trophyLightboxOpen) return;
    trophyLbIdleTimer = setTimeout(function () {
      trophyLbIdleTimer = null;
      if (trophyLightboxOpen) setTrophyLbChromeHidden(true);
    }, ms);
  }

  function showTrophyLbChrome() {
    if (!trophyLightboxOpen) return;
    setTrophyLbChromeHidden(false);
    armTrophyLbIdle(LB_IDLE_MS);
  }

  /** A pointer resting on the card or the dock is reading, not idling. */
  function setTrophyLbHover(on) {
    trophyLbHover = !!on;
    if (on) showTrophyLbChrome();
    else if (trophyLightboxOpen) armTrophyLbIdle(LB_IDLE_MS);
  }

  function onPanelBlur() {
    if (trophyLightboxOpen) armTrophyLbIdle(LB_BLUR_MS);
  }

  function onPanelFocus() {
    if (trophyLightboxOpen) showTrophyLbChrome();
  }

  function closeTrophyLightbox() {
    trophyLightboxOpen = false;
    trophyLbHover = false;
    clearTrophyLbIdle();
    if (trophyLbHintTimer) { clearTimeout(trophyLbHintTimer); trophyLbHintTimer = null; }
    if (ui.trophyLbHint) ui.trophyLbHint.classList.add('hide');
    setTrophyLbChromeHidden(false);
    var finish = function () {
      if (trophyLightboxOpen) return;
      revokeLightboxUrl();
      if (ui.trophyLbStage) ui.trophyLbStage.textContent = '';
      trophyFit = null;
      if (ui.trophyLightbox) {
        ui.trophyLightbox.classList.add('hide');
        ui.trophyLightbox.classList.remove('lb-closing', 'lb-opening');
      }
    };
    if (trophyLbCloseTimer) { clearTimeout(trophyLbCloseTimer); trophyLbCloseTimer = null; }
    if (ui.trophyLightbox && !reducedMotion()) {
      ui.trophyLightbox.classList.remove('lb-opening');
      ui.trophyLightbox.classList.add('lb-closing');
      trophyLbCloseTimer = setTimeout(function () {
        trophyLbCloseTimer = null;
        finish();
      }, 180);
    } else {
      finish();
    }
    var target = trophyLightboxReturnEl;
    trophyLightboxReturnEl = null;
    try {
      if (target && target.isConnected) target.focus();
      else if (ui.trophyRowBtn) ui.trophyRowBtn.focus();
    } catch (e) {}
  }

  function trophyMissingDetails(rec, note) {
    var normalized = rec && typeof rec === 'object' ? rec : {};
    var why = normalized.captureError
      ? String(normalized.captureError)
      : (!normalized.blob ? 'Captured before failure reasons were recorded.' : '');
    return { note: note || 'No card screenshot saved', why: why };
  }

  function trophyMissingNode(rec, note) {
    var detail = trophyMissingDetails(rec, note);
    var fallbackEl = el('div', 'trophy-lb-missing');
    fallbackEl.setAttribute('role', 'img');
    fallbackEl.setAttribute('aria-label', (rec && rec.species ? rec.species : 'Trophy') + ' catch card unavailable');
    fallbackEl.appendChild(el('div', 'trophy-lb-missing-label', (rec && rec.species) || 'Trophy'));
    fallbackEl.appendChild(el('div', 'trophy-lb-missing-note', detail.note));
    if (detail.why) fallbackEl.appendChild(el('div', 'trophy-lb-missing-why', detail.why));
    return fallbackEl;
  }

  function trophyMissingThumb(thumb, rec, note) {
    var detail = trophyMissingDetails(rec, note);
    thumb.textContent = '';
    var miss = uiIcon('image_not_supported', 'sm');
    miss.classList.add('trophy-none');
    thumb.appendChild(miss);
    thumb.title = detail.note + (detail.why ? ' · ' + detail.why : '');
  }

  function trophyLightboxImageCurrent(img, renderSeq) {
    return renderSeq === trophyLightboxRenderSeq &&
      trophyLightboxOpen &&
      !!ui.trophyLbStage &&
      !!img &&
      img.isConnected &&
      ui.trophyLbStage.contains(img);
  }

  /** One rarity/variant pill; the Keep and group rows share the color and border treatment. */
  function trophyBadgeNode(text, color, title) {
    var b = el('span', 'trophy-badge', text);
    b.style.color = color;
    b.style.borderColor = color;
    if (title) b.title = title;
    return b;
  }

  function buildTrophyBadges(rec, container) {
    /** @param {string} text @param {string} color @param {string} [title] */
    function addBadge(text, color, title) {
      container.appendChild(trophyBadgeNode(text, color, title));
    }
    if (rec.rarity) addBadge(rec.rarity, TIER_COLORS[rec.rarity] || '#aab4bf');
    if (rec.shiny) addBadge('Shiny', '#8be9fd');
    if (rec.golden) addBadge('Golden', '#ffd970');
    if (rec.keep) addBadge('Kept', '#5ad18b');
    if (rec.captureClipped) addBadge('Art cropped', '#f2c14e');
    if (rec.captureArtClipped) addBadge('Art trimmed', '#f2c14e', 'Part of the art at the game-view edge was cut; the card frame is complete.');
    // A stored card whose settle gate missed but which is still a real frame. The PNG is shown as
    // normal; the badge explains why the card may look mid-animation.
    if (rec.captureFallback) addBadge('Late capture', '#f2c14e', 'Saved after the settle gate timed out; the card may be mid-animation.');
    if (isSmallOldTrophy(rec)) addBadge('Old capture', '#f2c14e', 'Saved before the settle gate; a new catch of this fish replaces this card.');
  }

  /** Paint the stage with the saved catch screenshot, or an honest empty card. */
  function paintTrophyLightboxArt(rec, stage, renderSeq, slide) {
    if (rec.captureClipped || !rec.blob || typeof URL === 'undefined' || !URL.createObjectURL) {
      var missing = trophyMissingNode(rec, rec.captureClipped
        ? 'Card capture reached the screen edge; no screenshot saved.'
        : 'No card screenshot saved.');
      stage.appendChild(missing);
      if (typeof sizeTrophyPlaceholder === 'function') sizeTrophyPlaceholder(missing, stage);
      return;
    }
    var shot = el('div', 'trophy-lb-shot' + (slide ? ' slide-' + slide : ''));
    var fig = el('div', 'trophy-lb-figure');
    var img = document.createElement('img');
    img.className = 'trophy-lb-img';
    trophyLightboxUrl = URL.createObjectURL(rec.blob);
    img.src = trophyLightboxUrl;
    img.alt = rec.species + ' catch card';
    img.onerror = function () {
      // A revoked image can report an error after the lightbox has moved on. Ignore any
      // error that does not belong to the image currently mounted for this render.
      if (!trophyLightboxImageCurrent(img, renderSeq)) return;
      revokeLightboxUrl();
      stage.textContent = '';
      stage.appendChild(trophyMissingNode(rec, 'Card screenshot could not be read.'));
    };
    fig.appendChild(img);
    shot.appendChild(fig);
    if (rec.captureArtClipped) {
      shot.appendChild(el('div', 'trophy-lb-clipped-note', 'Part of the art at the game-view edge was cut; the card frame is complete.'));
    }
    stage.appendChild(shot);
    if (typeof sizeTrophyShot === 'function') sizeTrophyShot(fig, img, stage, rec);
    if (typeof mountTrophyStar === 'function') mountTrophyStar(img, rec, renderSeq);
  }

  /** Update the Keep state, download state, badges and expiry without touching the card image. */
  function renderTrophyLightboxChrome(rec, rows) {
    if (!ui.trophyLightbox || !rec) return;
    if (ui.trophyLbPrev) ui.trophyLbPrev.classList.toggle('hide', rows.length <= 1);
    if (ui.trophyLbNext) ui.trophyLbNext.classList.toggle('hide', rows.length <= 1);
    if (ui.trophyLbKeep) {
      ui.trophyLbKeep.textContent = rec.keep ? 'Kept' : 'Keep';
      ui.trophyLbKeep.setAttribute('aria-pressed', rec.keep ? 'true' : 'false');
      ui.trophyLbKeep.title = rec.keep
        ? 'In the kept collection; no 24h expiry and no card cap. Click to release.'
        : 'Move this card to the kept collection; no 24h expiry and no card cap';
    }
    if (ui.trophyLbDownload) {
      var canDownload = !!(rec.blob && !rec.captureClipped);
      ui.trophyLbDownload.disabled = !canDownload;
      ui.trophyLbDownload.setAttribute('aria-disabled', canDownload ? 'false' : 'true');
      ui.trophyLbDownload.title = canDownload ? 'Download the saved full-art PNG' : 'No saved PNG for this card';
    }
    if (ui.trophyLbMeta) {
      ui.trophyLbMeta.textContent = '';
      var spName = el('b', null, rec.species);
      ui.trophyLbMeta.appendChild(spName);
      var lbBadges = el('div', 'trophy-badges');
      buildTrophyBadges(rec, lbBadges);
      if (lbBadges.childNodes.length) ui.trophyLbMeta.appendChild(lbBadges);
      var expiry = rec.keep ? 'kept · no expiry' : (rec.at ? 'expires in ' + trophySpan(rec.at + TROPHY_TTL_MS - Date.now()) : '');
      var details = [rec.weight, rec.value, rec.at ? clockTime(rec.at) : '', expiry, (trophyLightboxIdx + 1) + ' of ' + rows.length].filter(Boolean);
      details.forEach(function (txt) {
        ui.trophyLbMeta.appendChild(el('span', 'trophy-lb-sep', '·'));
        ui.trophyLbMeta.appendChild(el('span', null, txt));
      });
    }
  }

  function renderTrophyLightbox() {
    if (!ui.trophyLightbox || !trophyLightboxOpen) return;
    var renderSeq = ++trophyLightboxRenderSeq;
    var slide = trophyLightboxSlide;
    trophyLightboxSlide = '';
    var rows = trophyCurrentRows;
    if (!rows.length) { closeTrophyLightbox(); return; }
    if (trophyLightboxIdx < 0) trophyLightboxIdx = rows.length - 1;
    if (trophyLightboxIdx >= rows.length) trophyLightboxIdx = 0;
    var rec = rows[trophyLightboxIdx];
    renderTrophyLightboxChrome(rec, rows);
    if (ui.trophyLbStage) {
      revokeLightboxUrl();
      ui.trophyLbStage.textContent = '';
      ui.trophyLbStar = null;
      paintTrophyLightboxArt(rec, ui.trophyLbStage, renderSeq, slide);
    }
  }

  /**
   * @param {number} idx
   * @param {HTMLElement | null} [trigger]
   */
  function openTrophyLightbox(idx, trigger) {
    if (!trophyCurrentRows.length || !ui.trophyLightbox) return;
    trophyLightboxIdx = idx || 0;
    trophyLightboxOpen = true;
    trophyLbHover = false;
    trophyLightboxReturnEl = trigger || null;
    trophyLightboxSlide = '';
    if (trophyLbCloseTimer) { clearTimeout(trophyLbCloseTimer); trophyLbCloseTimer = null; }
    if (ui.trophyLightbox) ui.trophyLightbox.classList.remove('lb-closing');
    if (ui.trophyLbHint && !trophyLbHintSeen) {
      trophyLbHintSeen = true;
      ui.trophyLbHint.classList.remove('hide');
      if (trophyLbHintTimer) clearTimeout(trophyLbHintTimer);
      trophyLbHintTimer = setTimeout(function () { if (ui.trophyLbHint) ui.trophyLbHint.classList.add('hide'); }, 6000);
    }
    ui.trophyLightbox.classList.remove('hide', 'lb-opening');
    ui.trophyLightbox.classList.add('lb-opening');
    setTrophyLbChromeHidden(false);
    renderTrophyLightbox();
    try { ui.trophyLightbox.focus(); } catch (e) {}
    showTrophyLbChrome();
  }

  /**
   * Swap the card between the run view and the trophy view. The popover fades either way; what
   * used to jump was the card's own height, because `.pop-open` hides the run body in one frame.
   * Freeze the current height, let the caller toggle the view, measure the new height, then animate.
   * Anything without layout (jsdom) or with reduced motion takes the instant path.
   */
  function swapCardView(apply, after) {
    var card = ui.card;
    var done = typeof after === 'function' ? after : function () {};
    // A reopen during the closing fade supersedes that fade instead of stacking two listeners.
    if (cardViewAnim && cardViewAnim.finish) cardViewAnim.finish();
    var startH = card && card.getBoundingClientRect ? card.getBoundingClientRect().height : 0;
    if (!card || !(startH > 0) || reducedMotion() || typeof requestAnimationFrame !== 'function') {
      apply();
      done();
      return;
    }
    if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
      card.removeEventListener('transitionend', onEnd);
      card.classList.remove('view-anim');
      card.style.height = '';
      cardViewAnim = null;
      done();
    }
    function onEnd(e) {
      if (e && (e.target !== card || (e.propertyName && e.propertyName !== 'height'))) return;
      finish();
    }
    card.classList.add('view-anim');
    card.style.height = startH.toFixed(2) + 'px';
    apply();
    card.style.height = 'auto';
    var endH = card.getBoundingClientRect().height;
    card.style.height = startH.toFixed(2) + 'px';
    void card.offsetHeight;
    if (!(endH > 0) || Math.abs(endH - startH) < 1) { finish(); return; }
    cardViewAnim = { card: card, target: endH, finish: finish };
    card.addEventListener('transitionend', onEnd);
    requestAnimationFrame(function () {
      if (finished || !cardViewAnim || cardViewAnim.card !== card) return;
      card.style.height = cardViewAnim.target.toFixed(2) + 'px';
    });
    cardViewTimer = setTimeout(finish, 260);
  }

  /**
   * The trophy list paints after its IndexedDB read, so the first height measurement can be the
   * loading placeholder. Re-aim the running height transition at the real content height instead
   * of letting the card jump a second time.
   */
  function retargetCardView() {
    if (!cardViewAnim) return;
    var view = cardViewAnim;
    var card = view.card;
    var current = card.getBoundingClientRect().height;
    card.style.height = 'auto';
    var target = card.getBoundingClientRect().height;
    card.style.height = current.toFixed(2) + 'px';
    void card.offsetHeight;
    if (!(target > 0)) return;
    view.target = target;
    if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
    cardViewTimer = setTimeout(function () {
      cardViewTimer = null;
      if (cardViewAnim === view) view.finish();
    }, 260);
    requestAnimationFrame(function () {
      if (cardViewAnim !== view) return;
      card.style.height = target.toFixed(2) + 'px';
    });
  }

  function closeTrophyPop() {
    if (trophyLightboxOpen) closeTrophyLightbox();
    trophyPopOpen = false;
    resetClearConfirm();
    resetCleanConfirm();
    // The rows, status and object URLs stay alive until the fade finishes: clearing them first
    // made the closing popover flash empty while it faded.
    var finishClose = function () {
      if (trophyPopOpen) return;
      trophyCurrentRows = [];
      revokeTrophyUrls();
      if (ui.trophyStatus) ui.trophyStatus.classList.add('hide');
      if (ui.trophyList) ui.trophyList.textContent = '';
      if (ui.trophyPop) {
        ui.trophyPop.classList.add('hide');
        ui.trophyPop.classList.remove('closing', 'opening');
      }
      layoutDirty = true;
      place();
    };
    if (ui.trophyPop) {
      ui.trophyPop.classList.remove('opening');
      ui.trophyPop.classList.add('closing');
      swapCardView(function () {
        // The popover becomes an absolute layer over the returning run view while it fades out.
        if (ui.card) ui.card.classList.remove('pop-open');
      }, finishClose);
    } else {
      finishClose();
    }
  }

  function matchesTrophyFilter(rec, filter) {
    if (filter === 'Epic') return rec.rarity === 'Epic';
    if (filter === 'Legendary') return rec.rarity === 'Legendary';
    if (filter === 'Secret') return rec.rarity === 'Secret';
    if (filter === 'event') return isEventRarity(rec.rarity);
    if (filter === 'variant') return !!(rec.shiny || rec.golden);
    return true;
  }

  function trophyFilterCounts(rows) {
    var counts = { all: 0, Epic: 0, Legendary: 0, Secret: 0, event: 0, variant: 0 };
    (Array.isArray(rows) ? rows : []).forEach(function (rec) {
      if (!rec) return;
      counts.all++;
      if (rec.rarity === 'Epic') counts.Epic++;
      if (rec.rarity === 'Legendary') counts.Legendary++;
      if (rec.rarity === 'Secret') counts.Secret++;
      if (isEventRarity(rec.rarity)) counts.event++;
      if (rec.shiny || rec.golden) counts.variant++;
    });
    return counts;
  }

  function trophyFilterName(filter) {
    if (filter === 'Epic') return 'Epic trophy';
    if (filter === 'Legendary') return 'Legendary trophy';
    if (filter === 'Secret') return 'Secret trophy';
    if (filter === 'event') return 'Halloween/Christmas';
    if (filter === 'variant') return 'Shiny or Golden';
    return 'trophy';
  }

  function eventLedgerCounts() {
    var out = { Halloween: 0, Christmas: 0 };
    try {
      /** @type {any} */
      var book = (fish() && fish().log) ? fish().log() : null;
      /** @type {any[]} */
      var rows = (book && Array.isArray(book.byRarity)) ? book.byRarity : [];
      rows.forEach(function (r) {
        if (r && Object.prototype.hasOwnProperty.call(out, r.rarity)) out[r.rarity] = r.n || 0;
      });
      return out;
    } catch (e) {
      return null;
    }
  }

  function trophyEmptyText(filter, ledger) {
    if (filter === 'event') {
      var msg = 'No Halloween/Christmas cards saved in the last 24h. Event card capture starts with this build.';
      if (ledger && (ledger.Halloween || ledger.Christmas)) {
        msg += ' All-time ledger: ' + (ledger.Halloween || 0) + ' Halloween · ' + (ledger.Christmas || 0) + ' Christmas caught.';
      }
      return msg;
    }
    if (filter === 'kept') return 'No kept trophy cards yet. Open a 24h card and press Keep to store it here with no expiry and no card cap.';
    if (filter === 'variant') return 'No Shiny or Golden trophy cards saved in the last 24h.';
    if (filter !== 'all') return 'No ' + trophyFilterName(filter) + ' cards saved in the last 24h.';
    return 'No saved trophy cards in the last 24h. Only Epic, Legendary, Secret, event, Shiny and Golden catches are saved.';
  }

  function trophyWeightKg(rec) {
    var text = String(rec && rec.weight || '');
    try {
      var ledger = window.AutoFishLedger;
      if (ledger && typeof ledger.parseWeightKg === 'function') {
        var parsed = ledger.parseWeightKg(text);
        if (typeof parsed === 'number' && isFinite(parsed)) return parsed;
      }
    } catch (e) {}
    var m = /([0-9]+(?:\.[0-9]+)?)\s*(kg|g|t|lb)\b/i.exec(text);
    if (!m) return -1;
    var n = Number(m[1]);
    var unit = String(m[2]).toLowerCase();
    if (!isFinite(n)) return -1;
    if (unit === 'g') return n / 1000;
    if (unit === 't') return n * 1000;
    if (unit === 'lb') return n * 0.45359237;
    return n;
  }

  function trophyRarityRank(rec) {
    var order = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4, Secret: 5, Halloween: 6, Christmas: 7 };
    return order[rec && rec.rarity] != null ? order[rec.rarity] : -1;
  }

  function trophySortDiff(a, b, sort) {
    var diff = 0;
    if (sort === 'rarity') diff = trophyRarityRank(b) - trophyRarityRank(a);
    else if (sort === 'weight') diff = trophyWeightKg(b) - trophyWeightKg(a);
    else diff = (Number(b && b.at) || 0) - (Number(a && a.at) || 0);
    if (diff) return diff;
    return (Number(b && b.at) || 0) - (Number(a && a.at) || 0);
  }

  function sortTrophyRows(rows, sort) {
    var copy = (Array.isArray(rows) ? rows : []).slice();
    copy.sort(function (a, b) { return trophySortDiff(a, b, sort); });
    return copy;
  }

  function groupTrophyRows(rows, sort) {
    /** @type {any[]} */
    var groups = [];
    var seen = {};
    (Array.isArray(rows) ? rows : []).forEach(function (rec) {
      if (!rec) return;
      var key = String(rec.species || '') + '|' + String(rec.rarity || '') +
        '|' + (rec.shiny ? 'shiny' : '') + '|' + (rec.golden ? 'golden' : '');
      if (!seen[key]) {
        seen[key] = { key: key, records: [], species: rec.species || 'Unknown' };
        groups.push(seen[key]);
      }
      seen[key].records.push(rec);
    });
    groups.forEach(function (group) {
      group.records.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
      group.count = group.records.length;
      group.rec = group.records[0];
    });
    // The row renders group.rec, so a group must be ordered by that visible representative,
    // not by whichever hidden member happened to sort first.
    if (sort) groups.sort(function (a, b) { return trophySortDiff(a.rec, b.rec, sort); });
    return groups;
  }

  /**
   * Paint one trophy-list thumbnail. A clipped record deliberately has no blob, so it must
   * enter the species-sprite branch and still degrade to the shared placeholder if that art fails.
   */
  function paintTrophyThumb(thumb, item, rec) {
    var thumbBroken = false;
    if (rec.blob && !rec.captureClipped && typeof URL !== 'undefined' && URL.createObjectURL) {
      var img = document.createElement('img');
      img.className = 'trophy-img';
      var objUrl = URL.createObjectURL(rec.blob);
      trophyUrls.push(objUrl);
      img.src = objUrl;
      img.alt = '';
      img.onerror = function () {
        thumbBroken = true;
        try { URL.revokeObjectURL(objUrl); } catch (e) {}
        var at = trophyUrls.indexOf(objUrl);
        if (at >= 0) trophyUrls.splice(at, 1);
        if (thumb.isConnected) trophyMissingThumb(thumb, rec, 'Card screenshot could not be read.');
      };
      thumb.appendChild(img);
    } else if (!rec.captureClipped) {
      trophyMissingThumb(thumb, rec, 'No card screenshot saved');
    }
    // 3.9.82 replaced the capture with the species sprite once the game atlas resolved; that is
    // the crisp list thumb the owner asked to keep, and the only image a missing or clipped
    // record has. A failed lookup leaves a readable capture alone instead of blanking it.
    resolveTrophySprite(rec).then(function (spriteUrl) {
      if (!spriteUrl || thumbBroken || !trophyPopOpen || !thumb.isConnected) {
        if (rec.captureClipped && thumb.isConnected) {
          item.title = 'Card art was clipped; species art unavailable.';
          trophyMissingThumb(thumb, rec, 'Card art was clipped; species art unavailable.');
        }
        return;
      }
      thumb.textContent = '';
      var sp = document.createElement('img');
      sp.className = 'trophy-img trophy-sprite';
      sp.src = spriteUrl;
      sp.alt = '';
      sp.onerror = function () {
        if (!trophyPopOpen || !thumb.isConnected || rec.blob) return;
        var note = rec.captureClipped
          ? 'Card art was clipped; species art unavailable.'
          : 'No card screenshot saved; species art unavailable.';
        item.title = note;
        trophyMissingThumb(thumb, rec, note);
      };
      if (rec.captureClipped) item.title = 'Card art was clipped; showing species art instead.';
      else if (!rec.blob) item.title = 'No card screenshot saved; showing species art instead.';
      thumb.appendChild(sp);
    }).catch(function () {
      if (rec.captureClipped && trophyPopOpen && thumb.isConnected) {
        item.title = 'Card art was clipped; species art unavailable.';
        trophyMissingThumb(thumb, rec, 'Card art was clipped; species art unavailable.');
      }
    });
  }

  async function renderTrophyPop() {
    if (!ui.trophyPop || !ui.trophyList || !trophyPopOpen) return;
    var freshRows = trophyListFresh;
    trophyListFresh = false;
    revokeTrophyUrls();
    var viewingKept = trophyFilter === 'kept';
    var trophyHeading = viewingKept
      ? 'Kept trophy cards · ' + profileName()
      : 'Trophy cards · 24h from catch · ' + profileName();
    if (ui.trophyTitle) ui.trophyTitle.textContent = trophyHeading;
    if (ui.trophyPop) ui.trophyPop.setAttribute('aria-label', trophyHeading);
    ui.trophyList.textContent = '';
    ui.trophyList.appendChild(el('div', 'trophy-empty', 'Loading trophy cards…'));
    var allForProf = await listTrophyCards(profileName());
    var keptForProf = await listKeptTrophyCards(profileName());
    var everyRow = allForProf.concat(keptForProf);
    var counts = trophyFilterCounts(allForProf);
    counts.kept = keptForProf.length;
    if (ui.trophyTabs) {
      ui.trophyTabs.forEach(function (btn) {
        var on = btn.dataset.filter === trophyFilter;
        var n = counts[btn.dataset.filter] || 0;
        var label = btn.dataset.label || btn.textContent || 'Trophy';
        btn.textContent = label + ' ' + n;
        btn.setAttribute('aria-label', 'Show ' + label + ' trophy cards (' + n + ')');
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    var info = trophyRetention(allForProf, Date.now());
    var cleanable = everyRow.filter(needsTrophyClean).length;
    var backups = everyRow.filter(function (r) { return r.backupBlob; }).length;
    var missingAll = everyRow.filter(function (r) { return r && !r.blob && !r.captureClipped; }).length;
    var rows = viewingKept ? keptForProf.slice() : allForProf.filter(function (r) {
      return matchesTrophyFilter(r, trophyFilter);
    });
    var query = String(trophyQuery || '').trim().toLowerCase();
    if (query) rows = rows.filter(function (r) { return String(r.species || '').toLowerCase().indexOf(query) >= 0; });
    rows = sortTrophyRows(rows, trophySort);
    // Apply the stored cap again at render time: a legacy/failed-prune store must not grow the
    // 24h row list past it. The kept collection has no cap, so its list pages lazily instead.
    if (!viewingKept) rows = rows.slice(0, TROPHY_CAP);
    var groups = groupTrophyRows(rows, trophySort);
    var keptLimit = Math.max(TROPHY_KEPT_PAGE, trophyKeptLimit || TROPHY_KEPT_PAGE);
    var visibleGroups = viewingKept ? groups.slice(0, keptLimit) : groups;
    var hiddenCards = 0;
    if (viewingKept && groups.length > visibleGroups.length) {
      hiddenCards = groups.slice(visibleGroups.length).reduce(function (n, g) { return n + g.count; }, 0);
    }
    var shownCards = viewingKept ? rows.length - hiddenCards : rows.length;
    if (ui.trophyClear) {
      ui.trophyClear.disabled = viewingKept ? !keptForProf.length : !allForProf.length;
      ui.trophyClear.setAttribute('aria-label', viewingKept ? 'Clear kept trophy cards for this profile' : 'Clear 24-hour trophy cards for this profile');
      ui.trophyClear.title = viewingKept
        ? 'click twice to clear kept cards for this profile'
        : 'click twice to clear 24-hour cards for this profile';
    }
    if (ui.trophyHint) {
      var hintText;
      if (viewingKept) {
        hintText = keptForProf.length + ' kept · no 24h expiry · no card cap' +
          (hiddenCards ? ' · showing ' + shownCards + ' of ' + rows.length : '');
      } else {
        hintText = trophyRetentionText(info, Date.now());
        if (keptForProf.length) hintText += ' · ' + keptForProf.length + ' kept';
      }
      if (cleanable) hintText += ' · ' + cleanable + ' to clean';
      ui.trophyHint.textContent = hintText;
      ui.trophyHint.title = '24h cards expire 24h after their catch time and share a ' + TROPHY_CAP + '-card cap. Kept cards live in their own collection with no expiry and no cap.' +
        (cleanable ? ' · ' + cleanable + ' old card image' + (cleanable === 1 ? '' : 's') + ' can be cleaned; originals are kept.' : '') +
        (missingAll ? ' · ' + missingAll + ' missing screenshot' + (missingAll === 1 ? '' : 's') : '');
    }
    if (ui.trophyClean) {
      ui.trophyClean.disabled = trophyCleanBusy || !cleanable;
      ui.trophyClean.title = cleanable
        ? 'clean ' + cleanable + ' saved card image' + (cleanable === 1 ? '' : 's') + '; originals are kept for restore'
        : 'all saved card images are already clean';
    }
    if (ui.trophyRestore) {
      ui.trophyRestore.disabled = trophyCleanBusy || !backups;
      ui.trophyRestore.title = backups
        ? 'restore ' + backups + ' original card image' + (backups === 1 ? '' : 's')
        : 'no original card images to restore';
    }
    if (!trophyPopOpen || !ui.trophyList) return;
    trophyCurrentRows = rows;
    ui.trophyList.textContent = '';
    if (!rows.length) {
      var empty = query
        ? 'No saved trophy cards match “' + String(trophyQuery || '').trim() + '”.'
        : trophyEmptyText(trophyFilter, eventLedgerCounts());
      ui.trophyList.appendChild(el('div', 'trophy-empty', empty));
      layoutDirty = true;
      place();
      return;
    }
    visibleGroups.forEach(function (group, groupIndex) {
      var rec = group.rec;
      var item = /** @type {HTMLButtonElement} */ (el('button', 'trophy-item'));
      item.type = 'button';
      if (freshRows) {
        item.classList.add('enter');
        var rowDelay = Math.min(groupIndex, 6) * 12;
        if (rowDelay) item.style.animationDelay = rowDelay + 'ms';
      }
      item.setAttribute('aria-label', 'Preview ' + rec.species + (rec.rarity ? ' (' + rec.rarity + ')' : '') + ' catch card' + (group.count > 1 ? '; ' + group.count + ' in this group' : '') + (isSmallOldTrophy(rec) ? '; old capture' : ''));
      item.title = 'Click to view full card preview' + (group.count > 1 ? ' · ' + group.count + ' cards in this group' : '');
      var thumb = el('div', rec.golden ? 'trophy-thumb golden' : 'trophy-thumb');
      paintTrophyThumb(thumb, item, rec);
      item.appendChild(thumb);
      var info = el('div', 'trophy-info');
      info.appendChild(el('div', 'trophy-name', rec.species));
      var badges = el('div', 'trophy-badges');
      buildTrophyBadges(rec, badges);
      if (group.count > 1) badges.appendChild(el('span', 'trophy-badge trophy-count', '×' + group.count));
      if (badges.childNodes.length) info.appendChild(badges);
      var sub = [rec.weight, rec.value, rec.at ? clockTime(rec.at) : ''].filter(Boolean).join(' · ');
      info.appendChild(el('div', 'trophy-sub', sub || 'captured trophy'));
      item.appendChild(info);
      item.addEventListener('click', function () {
        trophyCurrentRows = group.records.slice();
        openTrophyLightbox(0, item);
      });
      ui.trophyList.appendChild(item);
    });
    if (viewingKept && hiddenCards) {
      var more = /** @type {HTMLButtonElement} */ (el('button', 'trophy-more', 'Show more (' + hiddenCards + ' hidden)'));
      more.type = 'button';
      more.setAttribute('aria-label', 'Show more kept trophy cards (' + hiddenCards + ' hidden)');
      more.addEventListener('click', function () {
        trophyKeptLimit = keptLimit + TROPHY_KEPT_PAGE;
        renderTrophyPop();
      });
      ui.trophyList.appendChild(more);
    }
    retargetCardView();
    layoutDirty = true;
    place();
  }

  function openTrophyPop(filter) {
    trophyFilter = filter || 'all';
    trophyPopOpen = true;
    trophyListFresh = true;
    trophyKeptLimit = TROPHY_KEPT_PAGE;
    resetClearConfirm();
    if (ui.trophyStatus) ui.trophyStatus.classList.add('hide');
    swapCardView(function () {
      if (ui.card) ui.card.classList.add('pop-open');
      if (ui.trophyPop) {
        ui.trophyPop.classList.remove('hide', 'closing', 'opening');
        void ui.trophyPop.offsetWidth;
        ui.trophyPop.classList.add('opening');
        try { ui.trophyPop.focus(); } catch (e) {}
      }
    }, function () {
      layoutDirty = true;
      place();
    });
    renderTrophyPop();
  }

  /* ----------------------------------- bounded result-missing auto-reload ---- */

  function maybeAutoReloadResultMissing(status) {
    if (!resultMissingNow()) { reloadBlocked = false; return; }
    if (!autoRecoverOn()) return;
    var now = Date.now();
    // The grace belongs to the latch, not to this panel's tick history: a remount 55 s into a hold
    // must not restart the 60 s. Both sides must be wall clocks: status.resultMissingAt is the
    // core's performance.now() stamp, and comparing it with Date.now() made the grace look already
    // spent (the 3.9.88 audit's ~8 s reload). Prefer the wall stamp written with the latch; an old
    // core falls back to the session's own wall-clock hold time.
    var since = (status && typeof status.resultMissingWallAt === 'number' && status.resultMissingWallAt > 0)
      ? status.resultMissingWallAt
      : (state.resultSince || state.pausedAt || now);
    if (now - since < RESULT_MISSING_RELOAD_GRACE_MS) return;
    var gateFn = window.AutoFishSession && window.AutoFishSession.reloadGate;
    var gate = gateFn ? gateFn(readJSON(RELOAD_GUARD_KEY, []), now) : { allow: false, times: [] };
    if (!gate.allow) { reloadBlocked = true; return; }
    reloadBlocked = false;
    writeJSON(RELOAD_GUARD_KEY, gate.times);
    // Do not post the interrupted row here. The reloaded page owns it: checkInterrupted() either
    // offers Continue Flow (whose final stop row keeps the same run) or posts the one reload row
    // before starting clean. Posting before navigation as well double-counted the run whenever the
    // POST won the race against location.reload().
    writeJSON(LIVE_KEY, Object.assign(liveHeartbeat(), {
      pauseReason: 'result-missing',
      autoReload: true,
      // undefined is dropped by JSON.stringify, so Off writes no field at all.
      returnSpot: returnSpotPref || undefined,
    }));
    recordReceiptReload('result-missing', 'reloaded', true, now);
    persistReceiptDraft(now);
    autoReloadAt = now;
    heartbeatAt = now;
    try { window.location.reload(); } catch (e) {
      amendReceiptReload('reload-failed', false, now);
      persistReceiptDraft(now);
      banner = 'reload the game tab to clear the stuck catch';
    }
  }

  /* ------------------------------------ blind / panel-error repair ---- */

  /** One hold owns the frame: a blind or panel-error reload must not fire under it. */
  function repairHold(status) {
    if (status && (status.needsSeat || status.typing || status.profileOpen || status.gameInventory || status.playerBlocked)) return true;
    if (status && status.gift && status.gift.open) return true;
    return !!(focusOn || inFocusSession());
  }

  /**
   * A prompt sighting owns the loop. The core must tap it and wait for its dial; no detector,
   * stall, blind, crash or threat stop may end this state. A fresh `lastBubbleCause` covers the
   * case where the core saw the prompt a moment ago and the panel's own read is between frames.
   */
  function promptOnScreen(status) {
    try {
      var f = (typeof window !== 'undefined' && window.__fish) || null;
      if (f && typeof f.findBubble === 'function' && f.findBubble()) return true;
    } catch (e) {}
    return !!(status && typeof status.sinceBubbleMs === 'number' && status.sinceBubbleMs < 60000);
  }

  /** A stop that cannot be true while a prompt is on screen. */
  function promptBlocksStop(reason) {
    return reason === 'detector' || reason === 'cast-stall' || reason === 'no-catch' ||
      reason === 'core-crash' || reason === 'player-block' || reason === 'profile-open' ||
      reason === 'game-inventory' || reason === 'result-missing' || reason === 'repair-loop';
  }

  /**
   * The live dial-recovery finding, or null. A dial-recovery failure is a view-scale mismatch,
   * not a blind page: the panel recalibrates instead of reloading.
   */
  function dialRecoveryFinding() {
    try {
      var h = detectorHealthNow();
      var findings = h && h.findings;
      if (!findings) return null;
      for (var i = 0; i < findings.length; i++) {
        if (findings[i] && findings[i].code === 'dial-recovery-failed') return findings[i];
      }
    } catch (e) {}
    return null;
  }

  /**
   * One forced whole-surface dial recalibration, throttled to 10 s. Success keeps the run. Three
   * failures with a green dial on screen stop with `detector` because a reload cannot change the
   * view scale. A no-target read is a bite wait, not a view-scale failure.
   */
  function maybeRecalibrateDial(status, now) {
    var finding = dialRecoveryFinding();
    if (!finding) { dialRecalFails = 0; return false; }
    if (!state || !status) return false;
    if (state.phase !== 'running' && state.phase !== 'paused') return false;
    if (!fishingVisibleNow()) return false;
    if (!gameReadable() || repairHold(status)) return false;
    // A prompt is not a missing dial. Do not spend a recalibration failure while it is visible.
    if (promptOnScreen(status)) { dialRecalFails = 0; return false; }
    now = now || Date.now();
    if (now - dialRecalAt < 10000) return false;
    dialRecalAt = now;
    /** @type {any} */
    var r = null;
    try {
      var f = fish();
      if (f && typeof f.recalibrateDial === 'function') r = f.recalibrateDial();
    } catch (e) { r = null; }
    if (r && r.noTarget) {
      // No green dial was on screen. There is no view-scale evidence, and stopping here turned a
      // normal wait into a false stop. Do not spend a strike; the next dial is the real test.
      dialRecalFails = 0;
      return false;
    }
    if (r && r.ok) {
      dialRecalFails = 0;
      banner = 'dial found at this view size — fishing resumes';
      try { markPanelDirty(); } catch (e) {}
      return true;
    }
    dialRecalFails += 1;
    if (dialRecalFails >= 3) {
      banner = 'dial not found at this view size — stopped; recalibrate or reset the game view';
      dispatch({ type: 'stop', at: now, reason: 'detector', diag: guardDiag() });
    }
    return true;
  }

  /** Running with a live detector, or a retryable detector pause, with no hold in the way. */
  function blindRepairEligible(status) {
    if (!state || !status) return false;
    if (!gameReadable()) return false;
    if (!fishingVisibleNow()) return false;
    if (repairHold(status)) return false;
    if (promptOnScreen(status)) return false;
    // A dial-recovery failure means the widget is too large for the fixed search, not that the
    // page is blind. Reloading cannot fix the view scale; the recalibration path owns this.
    if (dialRecoveryFinding()) return false;
    if (state.phase === 'running') return !!status.running && !status.stalled;
    if (state.phase !== 'paused') return false;
    if (state.pauseReason !== 'no-catch' && state.pauseReason !== 'cast-stall') return false;
    // A spent cast-stall is already owned by the stall repair; a blind reload here would race it.
    if (state.pauseReason === 'cast-stall' && state.stallExhausted) return false;
    return true;
  }

  /** A persistent tick failure is repairable in any active phase except an explicit user hold. */
  function panelErrorEligible(status) {
    if (!state || !activePhase()) return false;
    if (state.phase === 'paused' && state.pauseReason === 'user') return false;
    if (!fishingVisibleNow()) return false;
    if (promptOnScreen(status)) return false;
    return !(status && repairHold(status));
  }

  /** True when the page has a readable game. A page without one (login screen, a reload still
   * loading) has nothing to read, so silence there is not a blind detector: reloading it would only
   * repeat the silence. Live 2026-12-07 that loop dragged a seated character to the return seat. */
  function gameReadable() {
    try {
      var f = (typeof window !== 'undefined' && window.__fish) || null;
      if (!f || !f.hasGame) return true;   // no core to ask: not a reason to block a repair
      return f.hasGame() !== false;
    } catch (e) { return false; }
  }

  /** One Escape press for the pre-reload ladder. It is a hint, never a pause. */
  function softEscape() {
    try {
      var f = fish();
      if (f && typeof f.softEscape === 'function') f.softEscape();
    } catch (e) {}
  }

  /** Queue one repair behind the soft ladder. The first call only arms it. */
  function queueRepairReload(why, status, now, blindMs, onLatch) {
    if (!softRepair || softRepair.why !== why) {
      softRepair = { why: why, at: now, blindMs: blindMs, onLatch: onLatch, tried: false };
      banner = 'checking the game view before a reload';
      try { markPanelDirty(); } catch (e) {}
    }
    return 'wait';
  }

  /** Drop a queued repair: a stop, a new run, or Auto-recover off owns the page again. */
  function cancelSoftRepair() {
    if (!softRepair) return false;
    softRepair = null;
    if (banner === 'checking the game view before a reload') {
      banner = '';
      try { markPanelDirty(); } catch (e) {}
    }
    return true;
  }

  /**
   * The soft ladder before a repair reload: wait 2 s, press Escape, force one dial
   * recalibration, then re-check the seat and prompt. Only a still-missing dial on a readable,
   * visible, hold-free page reaches the reload. A dial-recovery failure never reloads.
   */
  function softRepairTick(status, now) {
    if (!softRepair) return false;
    if (!autoRecoverOn()) { cancelSoftRepair(); return false; }
    now = now || Date.now();
    if (now - softRepair.at < SOFT_REPAIR_WAIT_MS) return true;
    var job = softRepair;
    if (!job.tried) {
      job.tried = true;
      // The plan's order: a short wait, one Escape, then the forced recalibration. Escape is a
      // hint that a dialog or a frozen card is not in the way; it is never a pause.
      softEscape();
      /** @type {any} */
      var r = null;
      try {
        var f = fish();
        if (f && typeof f.recalibrateDial === 'function') r = f.recalibrateDial();
      } catch (e) { r = null; }
      if (r && r.ok) {
        softRepair = null;
        banner = 'dial found at this view size — fishing resumes';
        try { markPanelDirty(); } catch (e) {}
        return true;
      }
    }
    if (!gameReadable() || !fishingVisibleNow() ||
      promptOnScreen(status) || (status && repairHold(status)) || dialRecoveryFinding()) {
      softRepair = null;
      return true;
    }
    // Re-check the actual blind condition. A detector can recover during the wait; the ladder
    // must not reload a page that is no longer blind.
    if (job.why === 'detector-blind') {
      /** @type {any} */
      var session = window.AutoFishSession;
      var hasWarning = !!(session && typeof session.blindWarning === 'function');
      /** @type {number | null} */
      var stillBlind = null;
      try { if (hasWarning) stillBlind = session.blindWarning(blindFacts(status)); } catch (e) { stillBlind = null; }
      if (hasWarning && stillBlind == null) {
        softRepair = null;
        banner = 'detector recovered — no reload';
        try { markPanelDirty(); } catch (e) {}
        return true;
      }
    }
    softRepair = null;
    if (job.why === 'cast-stall') stallRepairReload(now);
    else runRepairReload(job.why, status, job.blindMs, now, job.onLatch);
    return true;
  }

  /** The repair breaker: the same repair twice in ten minutes means the page is not the fault. */
  function repairBreakerTripped(why, now) {
    var rec = readJSON(REPAIR_BREAKER_KEY, null);
    if (!rec || rec.why !== why || typeof rec.at !== 'number') return false;
    return now - rec.at <= REPAIR_BREAKER_MS;
  }
  function noteRepairAttempt(why, now) {
    writeJSON(REPAIR_BREAKER_KEY, { why: why, at: now });
  }
  function clearRepairAttempt(why) {
    var rec = readJSON(REPAIR_BREAKER_KEY, null);
    if (rec && rec.why === why) {
      try { localStorage.removeItem(REPAIR_BREAKER_KEY); } catch (e) {}
    }
  }

  /** The bounded reload gate, with the one shape every repair path uses. */
  function repairGate(now) {
    var gateFn = window.AutoFishSession && window.AutoFishSession.reloadGate;
    return gateFn ? gateFn(readJSON(RELOAD_GUARD_KEY, []), now) : { allow: false, times: [] };
  }

  /** The exact run travels with every repair reload, so the reloaded page can continue it. */
  function writeRepairHeartbeat(why) {
    writeJSON(LIVE_KEY, Object.assign(liveHeartbeat(), {
      pauseReason: why,
      autoReload: true,
      autoReloadWhy: why,
      returnSpot: returnSpotPref || undefined
    }));
  }

  /** Restore the last repair so a page that reloaded can still explain the navigation. */
  function restoreBlindReload() {
    lastBlindReload = readJSON(BLIND_RELOAD_KEY, null);
    if (!lastBlindReload || typeof lastBlindReload !== 'object') lastBlindReload = null;
  }

  /** A compact record of the last repair decision; never a promise that the reload navigated. */
  function recordBlindReload(why, outcome, status, blindMs, extra) {
    var facts = status ? blindFacts(status) : null;
    lastBlindReload = Object.assign({
      at: Date.now(),
      why: why,
      outcome: outcome,
      phase: state ? state.phase : null,
      pauseReason: state ? state.pauseReason : null,
      blindMs: blindMs == null ? null : Math.round(blindMs),
      sinceBubbleMs: facts ? facts.sinceBubbleMs : null,
      sinceDialMs: facts ? facts.sinceDialMs : null,
      tickErrors: tickErrors,
      lastTickError: lastTickError || null,
      retries: state ? (state.retries || 0) : 0
    }, extra || {});
    // Persist the decision before the navigation so the reloaded page can still explain why it
    // reopened. A refused gate or a failed reload overwrites it with the honest outcome.
    writeJSON(BLIND_RELOAD_KEY, lastBlindReload);
  }

  /**
   * The 3-minute blind repair. This is deliberately owned by health(), not the tick loop: a tick
   * that throws must not be able to disable the thing that repairs a blind detector. It runs
   * through the same 2/hour gate as every other reload; a refused gate stops the run instead of
   * leaving it blind forever.
   */
  function maybeAutoReloadBlind(status, now) {
    now = now || Date.now();
    if (!window.AutoFishSession || !state) return false;
    /** @type {number | null} */
    var blindMs = null;
    try {
      if (window.AutoFishSession.blindWarning) blindMs = window.AutoFishSession.blindWarning(blindFacts(status));
    } catch (e) { blindMs = null; }
    if (blindMs == null) { blindReloadBlocked = false; return false; }
    if (!autoRecoverOn() || !blindRepairEligible(status) || blindReloadBlocked) return false;
    if (now - autoReloadAt < 5000) return false;
    queueRepairReload('detector-blind', status, now, blindMs, function () {
      blindReloadBlocked = true;
    });
    return true;
  }

  /**
   * The panel-error safety net. Three consecutive health checks with a growing tick-error count,
   * or a tick loop that has been dead for three guard intervals, reload and continue. A single
   * transient throw is not enough. The H1 investigation suggested this seam; the 2026-12-06
   * screenshot itself is explained by the no-catch retry ladder, so this is a backstop.
   */
  function maybeAutoReloadPanelError(status, now) {
    now = now || Date.now();
    if (!state || !panelErrorEligible(status)) { panelErrorChecks = 0; return false; }
    if (!autoRecoverOn()) { panelErrorChecks = 0; return false; }
    if (now - autoReloadAt < 5000) return false;
    var grew = healthTickErrors >= 0 && tickErrors > healthTickErrors;
    // Advance the baseline every check. Without this, one transient throw stays "growing" on every
    // later check and a healthy run reloads after three intervals.
    healthTickErrors = tickErrors;
    var stale = !!lastTickAt && now - lastTickAt > TICK_GUARD_MS * 3;
    if (!grew && !stale) { panelErrorChecks = 0; return false; }
    panelErrorChecks += 1;
    if (panelErrorChecks < 3) return false;
    panelErrorChecks = 0;
    queueRepairReload('panel-error', status, now);
    return true;
  }

  /** Manual reload for the result-missing hold: records the reload and keeps the draft. */
  function reloadStuckCatch() {
    var at = Date.now();
    recordReceiptReload('result-missing', 'reloaded', true, at);
    persistReceiptDraft(at);
    try { window.location.reload(); } catch (e) {
      amendReceiptReload('reload-failed', false, at);
      persistReceiptDraft(at);
      banner = 'reload the game tab to clear the stuck catch';
      markPanelDirty();
    }
  }

  /**
   * One reload transaction shared by the blind, panel-error, cast-stall and manual paths. The
   * caller owns eligibility, breaker/gate refusal and its own banner/stop wording. This helper
   * owns the repeated gate slot, continuation heartbeat, receipt reload event, navigation and the
   * rollback that keeps a refused navigation from spending a gate slot or a failed-repair mark.
   * @param {string} why
   * @param {number} at
   * @param {{ gated?: boolean, gateTimes?: number[], status?: any, blindMs?: number | null,
   *   onLatch?: (() => void) | null, trackBlind?: boolean, clearBanner?: boolean,
   *   restoreGateOnFailure?: boolean }} [opts]
   */
  function attemptRepairReload(why, at, opts) {
    opts = opts || {};
    var gated = !!opts.gated;
    var status = opts.status || null;
    var blindMs = opts.blindMs == null ? null : opts.blindMs;
    var trackBlind = opts.trackBlind !== false;
    var priorGateTimes = gated ? readJSON(RELOAD_GUARD_KEY, []) : null;
    if (gated) {
      noteRepairAttempt(why, at);
      writeJSON(RELOAD_GUARD_KEY, opts.gateTimes || []);
    }
    if (trackBlind) recordBlindReload(why, 'reloaded', status, blindMs);
    if (opts.onLatch) opts.onLatch();
    if (opts.clearBanner !== false) banner = '';
    autoReloadAt = at;
    heartbeatAt = at;
    writeRepairHeartbeat(why);
    recordReceiptReload(why, 'reloaded', true, at);
    persistReceiptDraft(at);
    try {
      window.location.reload();
      return true;
    } catch (e) {
      if (gated && opts.restoreGateOnFailure !== false) {
        clearRepairAttempt(why);
        writeJSON(RELOAD_GUARD_KEY, priorGateTimes);
      } else if (gated) {
        clearRepairAttempt(why);
      }
      if (trackBlind) recordBlindReload(why, 'reload-failed', status, blindMs);
      amendReceiptReload('reload-failed', false, at);
      persistReceiptDraft(at);
      return false;
    }
  }

  function runRepairReload(why, status, blindMs, now, onLatch) {
    // The same repair twice inside ten minutes is not a page fault any more. Do not spend the
    // second reload; name the outcome and stop.
    if (repairBreakerTripped(why, now)) {
      if (onLatch) onLatch();
      recordBlindReload(why, 'repair-loop', status, blindMs);
      banner = 'repair failed twice; check the game view';
      recordReceiptReload(why, 'repair-loop', false, now);
      dispatch({ type: 'stop', at: now, reason: 'repair-loop', diag: guardDiag() });
      return 'repair-loop';
    }
    var gate = repairGate(now);
    if (!gate.allow) {
      if (onLatch) onLatch();
      recordBlindReload(why, 'refused', status, blindMs);
      banner = why === 'detector-blind'
        ? 'detector blind for ' + Math.floor(blindMs / 60000) + ' min — auto-reload limit reached; reload the game tab'
        : 'panel error persisted — auto-reload limit reached; reload the game tab';
      recordReceiptReload(why, 'refused', false, now);
      dispatch({ type: 'stop', at: now, reason: why, diag: guardDiag() });
      return 'refused';
    }
    var ok = attemptRepairReload(why, now, {
      gated: true,
      gateTimes: gate.times,
      status: status,
      blindMs: blindMs,
      onLatch: onLatch,
      trackBlind: true,
      clearBanner: true,
      restoreGateOnFailure: true,
    });
    if (ok) return 'reloaded';
    banner = why === 'detector-blind'
      ? 'detector blind — the page would not reload; reload the game tab'
      : 'panel error — the page would not reload; reload the game tab';
    dispatch({ type: 'stop', at: now, reason: why, diag: guardDiag() });
    return 'reload-failed';
  }

  /** The spent cast-stall reload, after the soft ladder found a readable, hold-free page. */
  function stallRepairReload(at) {
    var gate = repairGate(at);
    var reloaded = false;
    if (gate.allow) {
      // No row here: this is a repair, not the end of the run. The reloaded page continues the
      // same run, and an interrupted row would count the run twice.
      reloaded = attemptRepairReload('cast-stall', at, {
        gated: true,
        gateTimes: gate.times,
        trackBlind: false,
        clearBanner: true,
        restoreGateOnFailure: false,
      });
      if (reloaded) return;
    }
    // The stop has to carry its own fact: the banner outranks the worded last-stop line, and
    // without the silence it would say "no prompt" while hiding how long that silence was.
    var stalledFor = lastStall && typeof lastStall.sinceBubbleMs === 'number'
      ? ' for ' + Math.max(1, Math.round(lastStall.sinceBubbleMs / 60000)) + ' min'
      : '';
    banner = 'cast stalled — ' + stallRetryMax() + ' retries and still no prompt' + stalledFor + '; reload the game tab';
    dispatch({ type: 'stop', at: at, reason: 'cast-stall' });
  }

  /** The manual escape hatch for the blind/panel-error line. It never consumes the 2/hour gate. */
  function manualReloadGame() {
    if (!state || (state.phase !== 'running' && state.phase !== 'paused')) return;
    var now = Date.now();
    var ok = attemptRepairReload('manual', now, {
      gated: false,
      status: null,
      blindMs: null,
      trackBlind: true,
      clearBanner: false,
      restoreGateOnFailure: false,
    });
    if (!ok) {
      banner = 'the page would not reload; reload the game tab';
      markPanelDirty();
    }
  }

  /** The profile picker: every ledger or budget key that exists, plus the one in use. */
  function fillProfiles() {
    if (!ui.profile) return;
    var f = fish();
    var current = (f && f.logProfile) ? f.logProfile() : 'default';
    var names = [];
    try { names = (f && f.logProfiles) ? f.logProfiles() : []; } catch (e) { names = []; }
    // A profile that has a budget/cooldown but no catch yet has no ledger key, so logProfiles()
    // would drop it as soon as the user switches away. Keep those selectable too.
    try {
      var st = window.localStorage;
      for (var i = 0; i < (st.length || 0); i++) {
        var k = st.key(i);
        if (k && k.indexOf(BUDGET_PREFIX) === 0) {
          var n = k.slice(BUDGET_PREFIX.length);
          if (n && names.indexOf(n) < 0) names.push(n);
        }
      }
    } catch (e) { /* a blocked store simply has no discoverable profiles */ }
    if (names.indexOf('default') < 0) names.unshift('default');
    if (names.indexOf(current) < 0) names.push(current);
    ui.profile.textContent = '';
    names.forEach(function (name) {
      var opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      ui.profile.appendChild(opt);
    });
    ui.profile.value = current;
  }

  function activePhase() {
    return state && (state.phase === 'running' || state.phase === 'paused' || state.phase === 'waiting');
  }

  /**
   * A profile is a history partition, so it owns its day budget and its cooldown too. Switching one
   * mid-session would silently move the cap underneath a live run, so it is only allowed while idle.
   */
  function switchProfile(name) {
    var f = fish();
    if (!f || !f.logProfile) return false;
    if (activePhase()) {
      banner = 'stop the session before switching profiles';
      markPanelDirty();
      return false;
    }
    f.logProfile(name);
    savePrefs();
    var b = loadBudget();
    baseTodayMs = b.ms;
    budgetDay = b.day;
    state.todayMs = b.ms;
    state.fishingMs = 0;
    state.catchCount = 0;
    var flow = state.mode === 'flow';
    state.cooldownUntil = flow ? null : b.cooldownUntil;
    state.phase = (!flow && b.cooldownUntil) ? 'cooldown' : 'idle';
    state.stopReason = null;
    state.pauseReason = null;
    state.startedAt = null;
    state.lastTickAt = null;
    clearLastStop();
    banner = '';
    syncBudget();
    loadReceipts(profileName());
    fillProfiles();
    pipSeedLastCatch(true);
    if (pipWin && !pipWin.closed) renderPip();
    refreshTrophyCounts();
    if (trophyPopOpen) renderTrophyPop();
    renderLog();
    markPanelDirty();
    return true;
  }

  /** @satisfies {Record<SessionAction['type'], (a: any) => void>} */
  var RUNNERS = {
    startCore: function (a) {
      // A new run or a restarted core owns the page. A repair queued for the old page must not
      // navigate under it, and an Ask offer must not outlive the choice.
      cancelSoftRepair();
      clearPendingContinue();
      // A new core has a fresh detector. The watchdog starts it without a reducer action, so clear
      // the old pause credit here rather than carrying it across the restart.
      if (window.AutoFishSession && state && window.AutoFishSession.clearBlindPause) {
        window.AutoFishSession.clearBlindPause(state);
      }
      // A second Start in the same page must see the minutes the first session just logged; the
      // reducer has already reset fishingMs, so the day's total has to come from the store.
      baseTodayMs = loadBudget().ms;
      // A new core owns the next run; the previous stop reason is history, not this run's label.
      clearLastStop();
      // A core restart (including the watchdog's) starts a fresh catch sequence. Pin the session
      // count as its base, or the first tick reports zero and wipes a continued Flow's catches.
      state.baseCatchCount = state.catchCount || 0;
      var server = BASE || captureServer();
      var post = (window.__panel && (window.__panel.localCapture || window.__panel.postCatches) && server) ? server + '/catch' : null;
      fish().start({
        maxMinutes: a.maxMinutes,
        logUrl: post,
      });
      // The core starts with its own default (off). The saved preference follows it in at once.
      // Self-contained on purpose: this runner is compiled and run on its own by a test.
      if (window.__fish && window.__fish.tune) window.__fish.tune({ inPlaceRecover: !!(window.__panel && window.__panel.inPlaceRecover) });
    },
    stopCore: function () {
      cancelSoftRepair();
      clearPendingContinue();
      try { fish().stop(); } catch (e) {}
    },
    pauseCore: function () { try { fish().pause(); } catch (e) {} },
    resumeCore: function () { try { fish().resume(); } catch (e) {} },
    // A seat pause leaves the core running to watch for the prompt. This flag forbids the one act
    // that would destroy what it is watching for: a cast retry that puts a line in the water.
    holdCasts: function (a) { try { fish().holdCasts(!!a.on); } catch (e) {} },
    // The last retry is spent. A reload is the only thing that can repair a cast the game never
    // answered, so it is the same bounded repair as a stuck catch: with Auto-recover on and the
    // 2/hour gate free, the page reloads and the reloaded page continues the same run; otherwise
    // the session ends with a line that says what to do.
    stallExhausted: function () {
      var at = Date.now();
      // A visible or just-seen prompt is the next cast, not an exhausted stall. Resume the prompt
      // path and never end the run on this hand-off.
      if (state && promptOnScreen(fish() && fish().status ? fish().status() : null)) {
        if (state.phase === 'paused') dispatch({ type: 'resume', at: at });
        banner = 'prompt visible — waiting for the dial';
        return;
      }
      // The dial is present but the fixed radius band cannot see it. This is the one repair a
      // reload cannot make: try the view-scale recalibration once, then stop honestly.
      /** @type {any} */
      var dialFinding = null;
      try { if (typeof dialRecoveryFinding === 'function') dialFinding = dialRecoveryFinding(); } catch (e) {}
      if (dialFinding) {
        /** @type {any} */
        var recal = null;
        try {
          recal = (window.__fish && typeof window.__fish.recalibrateDial === 'function')
            ? window.__fish.recalibrateDial() : null;
        } catch (e) { recal = null; }
        if (recal && recal.ok) {
          dispatch({ type: 'resume', at: at });
          banner = 'dial found at this view size — fishing resumes';
          return;
        }
        banner = 'dial not found at this view size — stopped; recalibrate or reset the game view';
        dispatch({ type: 'stop', at: at, reason: 'detector', diag: guardDiag() });
        return;
      }
      if (autoRecoverOn()) {
        // A repeated cast-stall repair is not a page fault. Do not spend the second reload.
        if (repairBreakerTripped('cast-stall', at)) {
          banner = 'repair failed twice; check the game view';
          dispatch({ type: 'stop', at: at, reason: 'repair-loop', diag: guardDiag() });
          return;
        }
        queueRepairReload('cast-stall', fish() && fish().status ? fish().status() : null, at);
        return;
      }
      // The stop has to carry its own fact: the banner outranks the worded last-stop line, and
      // without the silence it would say "no prompt" while hiding how long that silence was.
      var stalledFor = lastStall && typeof lastStall.sinceBubbleMs === 'number'
        ? ' for ' + Math.max(1, Math.round(lastStall.sinceBubbleMs / 60000)) + ' min'
        : '';
      banner = 'cast stalled — ' + stallRetryMax() + ' retries and still no prompt' + stalledFor + '; reload the game tab';
      dispatch({ type: 'stop', at: at, reason: 'cast-stall' });
    },
    wakeLock: function () { acquireWakeLock(); },
    releaseWakeLock: function () { releaseWakeLock(); },
    persist: function () { savePrefs(); writeHeartbeat(); syncBudget(); },
    sessionRow: function (a) { postSessionRow(a.reason, a.minutes, a.catches, undefined, guardNote(a.diag)); },
    refuse: function (a) {
      if (a.reason === 'cooldown') banner = 'cooling down — wait for the timer, or use Start now';
      else if (a.reason === 'result-missing') banner = 'the game has not answered the last catch — reload the game tab to recover';
      else if (a.reason === 'window') banner = 'clock window is closed — start after ' + state.window.start;
      else banner = 'daily cap reached — no more fishing today';
    }
  };

  function apply(actions) {
    (actions || []).forEach(function (a) {
      var run = RUNNERS[a.type];
      if (run) { try { run(a); } catch (e) { banner = 'action ' + a.type + ' failed: ' + e.message; } }
    });
    markPanelDirty();
  }

  function dispatch(fact) {
    // A prompt-visible state owns the loop. Drop a stop that contradicts it, and resume a paused
    // run so the core can tap the prompt and wait for the dial.
    if (fact && fact.type === 'stop' && promptBlocksStop(fact.reason) && promptOnScreen(fish() && fish().status ? fish().status() : null)) {
      if (state && state.phase === 'paused') dispatch({ type: 'resume', at: Date.now() });
      banner = 'prompt visible — waiting for the dial';
      markPanelDirty();
      return { state: state, actions: [] };
    }
    // Only an accepted Start begins a new crash-loop budget. A refused Start during cooldown used
    // to clear the window too, erasing the evidence of the loop that put the session there.
    var startedAt = state.startedAt;
    var out = /** @type {AutoFishSessionApi} */ (window.AutoFishSession).reduce(state, fact);
    // A start that enters waiting has no startCore action, so the dispatch owns this cancel too.
    if (fact.type === 'start' && out.state.startedAt !== startedAt) {
      cancelSoftRepair();
      reviveTimes = [];
    }
    // Clear stale pre-start/reload/info banners when a run explicitly starts, resumes, or is
    // manually stopped by the user; refused actions and programmatic stops keep their alerts.
    var clearsBanner = (fact.type === 'stop' && fact.reason === 'user') ||
      (out.actions || []).some(function (a) { return a.type === 'startCore' || a.type === 'resumeCore'; });
    if (clearsBanner) clearBannerState();
    var receiptBefore = state;
    state = out.state;
    apply(out.actions);
    observeReceiptTransition(receiptBefore, state, fact);
    return out;
  }

  /* -------------------------------------------------------- wake lock ----- */

  async function acquireWakeLock() {
    if (!navigator.wakeLock) { banner = 'this browser cannot hold the screen awake'; return; }
    try {
      wakeSentinel = await navigator.wakeLock.request('screen');
      wakeSentinel.addEventListener('release', function () { wakeSentinel = null; });
    } catch (e) {
      wakeSentinel = null;
      banner = 'screen may sleep — the game freezes when it does';
    }
  }

  function releaseWakeLock() {
    if (wakeSentinel) { try { wakeSentinel.release(); } catch (e) {} wakeSentinel = null; }
  }

  /* --------------------------------------------------------- heartbeat ---- */

  /** The one live-run shape every heartbeat consumer reads. */
  function liveHeartbeat() {
    // The exact run travels with the heartbeat, not just rounded minutes: a Flow reload offers
    // to continue the same run, and "2h 14m" has to mean 2h 14m rather than the nearest hour.
    var tab = tabId();
    return {
      startedAt: state.startedAt,
      phase: state.phase,
      // A result-missing hold is recognisable after an external reload only if the heartbeat keeps
      // why the run paused. Every other paused reason stays refused by externalRun().
      pauseReason: state.pauseReason || undefined,
      mode: state.mode,
      minutes: Math.round(state.fishingMs / 60000),
      fishingMs: state.fishingMs,
      catches: state.catchCount,
      catchCount: state.catchCount,
      // The day's total including this run. A continued run spends the same budget, and the reloaded
      // page must not restart the day from the last 10 s budget write.
      todayMs: (state.todayMs || 0) + todaySessionMs(),
      // The tab id proves ownership across a reload. undefined is dropped by JSON.stringify, so a
      // blocked store writes no field and the page falls back to the legacy path.
      tabId: tab || undefined,
      returnSpot: returnSpotPref || undefined,
      at: Date.now()
    };
  }

  function writeHeartbeat() {
    // The Ask prompt is an offer, not an idle page. Keep it across a second reload until the owner
    // chooses; Continue or Start fresh clears it first.
    if (pendingContinue) { writeJSON(LIVE_KEY, pendingContinue); return; }
    if (state.phase === 'running' || state.phase === 'paused' || state.phase === 'waiting') {
      // A repair reload is the one writer that must win. It is about to navigate, and a periodic or
      // persist heartbeat landing after it would strip autoReload from the saved run - the reloaded
      // page would then post an interrupted row and end the run instead of continuing it.
      if (Date.now() - autoReloadAt < 5000) return;
      writeJSON(LIVE_KEY, liveHeartbeat());
    } else {
      // Every stop owns the clear, including a Timed stop that rests in cooldown: a refused reload
      // must not leave a resumable repair heartbeat for the next page to continue.
      try { localStorage.removeItem(LIVE_KEY); } catch (e) {}
    }
  }

  /** One stable id per tab. It survives a reload but not a new tab; no localStorage. */
  function makeTabId() {
    var id = '';
    try {
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        var a = new Uint8Array(8);
        crypto.getRandomValues(a);
        for (var i = 0; i < a.length; i++) id += (a[i] < 16 ? '0' : '') + a[i].toString(16);
        return 'tab-' + id;
      }
    } catch (e) {}
    return 'tab-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  /** The current tab's id, or null when sessionStorage is unavailable. @returns {string | null} */
  function tabId() {
    try {
      var s = window.sessionStorage;
      if (!s) return null;
      var v = s.getItem(TAB_KEY);
      if (v) return v;
      v = makeTabId();
      s.setItem(TAB_KEY, v);
      return v;
    } catch (e) { return null; }
  }

  /** The navigation type for this page load, in words. */
  function pageNavType() {
    if (pageNavTypeCache !== null) return pageNavTypeCache;
    pageNavTypeCache = 'navigate';
    try {
      var perf = window.performance;
      var navs = perf && perf.getEntriesByType ? perf.getEntriesByType('navigation') : [];
      var nav = navs && navs.length ? /** @type {any} */ (navs[0]) : null;
      if (nav && typeof nav.type === 'string') pageNavTypeCache = nav.type;
      else if (perf && perf.navigation && typeof perf.navigation.type === 'number') {
        pageNavTypeCache = ['navigate', 'reload', 'back_forward'][perf.navigation.type] || 'navigate';
      }
    } catch (e) { pageNavTypeCache = 'navigate'; }
    return pageNavTypeCache;
  }

  /** True only for a browser reload. */
  function isReloadNavigation() { return pageNavType() === 'reload'; }

  /** A tab restore the browser reports as discarded (Ego Lite memory saver). */
  function pageWasDiscarded() {
    try { return !!((/** @type {any} */ (document)) && (/** @type {any} */ (document)).wasDiscarded === true); } catch (e) { return false; }
  }

  /** A heartbeat recent enough to resume. @param {any} live */
  function freshHeartbeat(live) {
    return !!(live && typeof live.at === 'number' && Date.now() - live.at <= FLOW_RESUME_WINDOW_MS);
  }

  /** The last external-reload decision; read-only and memory-only. @param {any} rec */
  function noteExternalReload(rec) {
    lastExternalReload = Object.assign({
      at: Date.now(),
      navType: pageNavType(),
      discarded: pageWasDiscarded(),
      owned: false,
      resumed: false,
      reason: 'unknown'
    }, rec || {});
    return lastExternalReload;
  }

  /** The same-day part of the day's budget. Never charges yesterday to today. @param {any} live */
  function restoreTodayMs(live) {
    if (!live || typeof live.at !== 'number') return;
    if (dayKey(new Date(live.at)) !== dayKey(new Date())) return;
    if (typeof live.todayMs !== 'number' || live.todayMs <= state.todayMs) return;
    state.todayMs = live.todayMs;
    baseTodayMs = Math.max(baseTodayMs, live.todayMs);
  }

  /** Resolve and arm the return walk once; the repair and external branches share it. @param {any} live */
  function armReturnSpot(live) {
    var spotId = live && typeof live.returnSpot === 'string' && live.returnSpot ? live.returnSpot : null;
    var spot = spotId ? resolveReturnSpot(spotId) : null;
    var seated = false;
    try {
      var core = fish();
      seated = !!(core && ((core.seatState && core.seatState() === true) || (core.findBubble && core.findBubble())));
    } catch (e) { seated = false; }
    var armed = false;
    if (spot && !seated) { try { armed = !!(fish() && fish().returnToSpot && fish().returnToSpot(spot.id)); } catch (e) { armed = false; } }
    return { spotId: spotId, spot: spot, seated: seated, armed: armed };
  }

  /** The run this tab owns across reload or restore, or null. The tab id is the ownership proof. */
  function externalRun(live, continueMode) {
    if (!live || live.autoReload === true || continueMode === 'off') return null;
    // Ego Lite reports restores as reload, back_forward or navigate (and some builds fall back to
    // navigate). Any of them can follow an active run in this tab. A reload and a discarded restore
    // are proven; every other restore is offered with Ask and never auto-continues. The tab id and
    // the fresh heartbeat still own the run, so a random page gain cannot pick it up.
    var navType = pageNavType();
    var discarded = pageWasDiscarded();
    var proven = navType === 'reload' || discarded;
    var ask = !(continueMode === 'auto' && proven);
    var tab = tabId();
    if (!tab || !live.tabId || live.tabId !== tab) return null;
    if (!freshHeartbeat(live)) return null;
    // A result-missing hold is an active run waiting on the game, not a user pause. It may be
    // offered back or continued like a running heartbeat.
    var resultMissing = live.phase === 'paused' && live.pauseReason === 'result-missing';
    if (live.phase !== 'running' && live.phase !== 'waiting' && !resultMissing) return null;
    if (typeof live.startedAt !== 'number') return null;
    var fishingMs = typeof live.fishingMs === 'number' ? live.fishingMs
      : (typeof live.minutes === 'number' ? live.minutes * 60000 : null);
    var catchCount = typeof live.catchCount === 'number' ? live.catchCount
      : (typeof live.catches === 'number' ? live.catches : null);
    if (fishingMs == null || catchCount == null) return null;
    return {
      mode: live.mode === 'flow' || live.mode === 'timed' ? live.mode : null,
      startedAt: live.startedAt,
      fishingMs: Math.max(0, fishingMs),
      catchCount: Math.max(0, catchCount),
      todayMs: typeof live.todayMs === 'number' ? live.todayMs : null,
      returnSpot: typeof live.returnSpot === 'string' && live.returnSpot ? live.returnSpot : null,
      resultMissing: resultMissing,
      navType: navType,
      discarded: discarded,
      ask: ask,
      at: live.at
    };
  }

  /** Three continuations per ten minutes in this tab. */
  function externalReloadAllowed(now) {
    try {
      var s = window.sessionStorage;
      if (!s) return { allow: false, reason: 'storage', times: [] };
      var raw = s.getItem(STORM_KEY);
      var times = [];
      try { times = raw ? JSON.parse(raw) : []; } catch (e) { times = []; }
      if (!Array.isArray(times)) times = [];
      times = times.filter(function (t) { return typeof t === 'number' && now - t < EXTERNAL_RELOAD_WINDOW_MS; });
      if (times.length >= EXTERNAL_RELOAD_CAP) {
        s.setItem(STORM_KEY, JSON.stringify(times));
        return { allow: false, reason: 'storm', times: times };
      }
      s.setItem(STORM_KEY, JSON.stringify(times));
      return { allow: true, times: times };
    } catch (e) { return { allow: false, reason: 'storage', times: [] }; }
  }

  /** Count one accepted external continuation. A refused start is not a continuation. */
  function noteExternalContinuation(now) {
    try {
      var s = window.sessionStorage;
      if (!s) return;
      var raw = s.getItem(STORM_KEY);
      var times = [];
      try { times = raw ? JSON.parse(raw) : []; } catch (e) { times = []; }
      if (!Array.isArray(times)) times = [];
      times = times.filter(function (t) { return typeof t === 'number' && now - t < EXTERNAL_RELOAD_WINDOW_MS; });
      times.push(now);
      s.setItem(STORM_KEY, JSON.stringify(times));
    } catch (e) {}
  }

  /** Continue a proven external reload. It never presses and never navigates. */
  function continueExternalRun(live, ext) {
    if (ext.mode) state.mode = ext.mode;
    restoreTodayMs(live);
    var ret = armReturnSpot(live);
    var cont = dispatch({ type: 'start', at: Date.now(), restore: { fishingMs: ext.fishingMs, catchCount: ext.catchCount, startedAt: ext.startedAt } });
    var started = (cont.actions || []).some(function (a) { return a.type === 'startCore'; });
    var accepted = started || state.phase === 'waiting';
    if (!accepted) {
      if (ret.armed) { try { if (fish() && fish().travelCancel) fish().travelCancel('run not continued'); } catch (e) {} }
      postSessionRow('reload', Math.round(ext.fishingMs / 60000), ext.catchCount, ext.startedAt);
      noteExternalReload({ at: ext.at, owned: true, resumed: false, reason: state.phase === 'cooldown' ? 'cooldown' : 'refused' });
      if (state.phase === 'cooldown') return 'session ended by the reload — cooling down';
      if (state.mode !== 'flow' && state.todayMs >= state.dailyCapMs) return 'session ended by the reload — daily cap reached';
      return 'session interrupted by a reload — not resumed';
    }
    noteExternalContinuation(Date.now());
    recordReceiptReload('external', 'reloaded', true, ext.at);
    persistReceiptDraft(Date.now());
    noteExternalReload({ at: ext.at, owned: true, resumed: true, reason: 'resumed' });
    var done = ext.navType === 'reload' ? 'page reloaded externally · run continued' : 'page restored · run continued';
    if (ret.armed && ret.spot) showTempBanner(done + ' · returning to the ' + ret.spot.label, '', 12000);
    else if (ret.spot && ret.seated) showTempBanner(done + ' · already seated — not travelling', 'success', 8000);
    else if (ret.spotId) showTempBanner(done + ' · unknown return seat "' + ret.spotId + '" — not travelling; sit manually', 'warn', 12000);
    else showTempBanner(done, 'success', 8000);
    return state.phase === 'waiting' ? done + ' — waiting for the clock window' : done;
  }

  /** Keep the offered run in the heartbeat while Ask is open, so a later reload can offer it again. */
  function armPendingContinue(live) {
    pendingContinue = Object.assign({}, live, { at: Date.now() });
    writeJSON(LIVE_KEY, pendingContinue);
  }

  function clearPendingContinue() {
    pendingContinue = null;
    try { localStorage.removeItem(LIVE_KEY); } catch (e) {}
  }

  /** Offer a proven external reload back to the owner without posting a row first. */
  function showContinuePrompt(live, ext) {
    var label = ext.mode === 'flow' ? 'Flow' : 'Timed';
    var how = ext.navType === 'reload' ? 'a reload' : 'a page restore';
    armPendingContinue(live);
    showInlinePrompt({
      msg: label + ' was interrupted by ' + how + ' with ' + minutesText(ext.fishingMs) + ' and ' +
        ext.catchCount + ' catches' + (ext.resultMissing ? ' (the game was waiting for a result)' : '') +
        '. Continue where it left off, or start a fresh run?',
      confirmLabel: 'Continue ' + label,
      cancelLabel: 'Start fresh',
      onOk: function () { clearPendingContinue(); continueExternalRun(live, ext); },
      onCancel: function () {
        clearPendingContinue();
        postSessionRow('reload', Math.round(ext.fishingMs / 60000), ext.catchCount, ext.startedAt);
        noteExternalReload({ at: ext.at, owned: true, resumed: false, reason: 'declined' });
        if (state.phase === 'cooldown') return;
        if (state.mode !== 'flow' && state.todayMs >= state.dailyCapMs) return;
        dispatch({ type: 'start', at: Date.now() });
      }
    });
  }

  /** The page is leaving; save the latest state. A repair marker wins for 5 s. */
  function onPageHide() {
    pageHiding = true;
    try { writeHeartbeat(); } catch (e) {}
    disposePip();
  }

  function onPageShow() {
    pageHiding = false;
  }

  function checkInterrupted() {
    var live = readJSON(LIVE_KEY, null);
    if (!live) return '';
    var minutes = typeof live.minutes === 'number' ? live.minutes : 0;
    var catches = typeof live.catches === 'number' ? live.catches : 0;
    var startedAt = typeof live.startedAt === 'number' ? live.startedAt : null;
    var prefs = loadPrefs();
    var continueMode = prefs.continueAfterReload || (prefs.resumeAfterReload ? 'ask' : 'off');
    var resumeOn = continueMode !== 'off';
    var tab = tabId();
    var tagged = !!(live.tabId && typeof live.tabId === 'string');
    var other = !!(tagged && tab && live.tabId !== tab);
    var held = live.phase === 'running' || live.phase === 'waiting' || live.phase === 'paused';

    // A tagged record is never consumed as legacy. Without a readable tab id we cannot prove
    // ownership, so leave it for the tab that can. This is the null-tab ownership rule.
    if (tagged && !tab) {
      noteExternalReload({ at: Date.now(), owned: false, resumed: false, reason: 'unverifiable' });
      return 'tab identity unavailable — saved run not resumed';
    }
    // A fresh record from another tab is live evidence, not an interruption. Leave it alone.
    if (other && held && freshHeartbeat(live)) {
      noteExternalReload({ at: Date.now(), owned: false, resumed: false, reason: 'other-tab' });
      return 'a saved run belongs to another tab — this tab stays idle';
    }
    try { localStorage.removeItem(LIVE_KEY); } catch (e) {}
    // A stale other-tab record is ended honestly, but this tab must not start from it.
    if (other) {
      postSessionRow('reload', minutes, catches, startedAt);
      noteExternalReload({ at: Date.now(), owned: false, resumed: false, reason: 'other-tab-stale' });
      return 'a saved run from another tab ended — this tab did not start';
    }

    // An auto-reload is a repair, not an interruption: it is the same run, so it continues without a
    // question and without a row, in both modes. The reload exists so a stuck catch cannot cost the
    // rest of the session. A refused start (cooldown, cap, window) falls through to the plain
    // interrupted-row path below, which is the honest answer for a run that cannot legally continue.
    if (live.autoReload === true && typeof live.at === 'number' && Date.now() - live.at <= FLOW_RESUME_WINDOW_MS) {
      var heldMs = typeof live.fishingMs === 'number' ? live.fishingMs : minutes * 60000;
      var heldCatches = typeof live.catchCount === 'number' ? live.catchCount : catches;
      // The mode is the run's, not this page's cached setting: a reload must not silently turn a
      // Flow run into a Timed one (or the reverse).
      if (live.mode === 'flow' || live.mode === 'timed') state.mode = live.mode;
      if (typeof live.todayMs === 'number' && live.todayMs > state.todayMs) {
        state.todayMs = live.todayMs;
        baseTodayMs = Math.max(baseTodayMs, live.todayMs);
      }
      // Arm the walk back before the core starts: the first frame after a reload is Main Town,
      // and a cast there is a wasted line plus a 45 s seat watchdog.
      var ret = armReturnSpot(live);
      var spotId = ret.spotId;
      var spot = ret.spot;
      var seated = ret.seated;
      var armed = ret.armed;
      var cont = dispatch({ type: 'start', at: Date.now(), restore: { fishingMs: heldMs, catchCount: heldCatches, startedAt: startedAt } });
      var continued = (cont.actions || []).some(function (a) { return a.type === 'startCore'; });
      if (continued && (state.phase === 'running' || state.phase === 'waiting')) {
        var done = live.autoReloadWhy === 'cast-stall'
          ? 'game reloaded after a stuck cast · run continued'
          : live.autoReloadWhy === 'detector-blind'
            ? 'game reloaded after a blind detector · run continued'
            : live.autoReloadWhy === 'panel-error'
              ? 'game reloaded after a panel error · run continued'
              : live.autoReloadWhy === 'manual'
                ? 'game reloaded manually · run continued'
                : 'game reloaded after a stuck catch · run continued';
        if (armed && spot) showTempBanner(done + ' · returning to the ' + spot.label, '', 12000);
        else if (spot && seated) showTempBanner(done + ' · already seated — not travelling', 'success', 8000);
        else if (spotId) showTempBanner(done + ' · unknown return seat "' + spotId + '" — not travelling; sit manually', 'warn', 12000);
        else showTempBanner(done, 'success', 8000);
        return done;
      }
      if (!continued && armed) { try { if (fish() && fish().travelCancel) fish().travelCancel('run not continued'); } catch (e) {} }
    }

    // A browser reload of a proven active run is the same run, not an interruption. It must carry
    // a matching tab id and a fresh heartbeat; a new tab or a navigation falls through.
    var ext = externalRun(live, continueMode);
    if (ext) {
      var storm = externalReloadAllowed(Date.now());
      if (!storm.allow) {
        postSessionRow('reload', Math.round(ext.fishingMs / 60000), ext.catchCount, ext.startedAt);
        noteExternalReload({ at: ext.at, owned: true, resumed: false, reason: storm.reason || 'storm' });
        return storm.reason === 'storage'
          ? 'tab identity unavailable — saved run not resumed'
          : 'the page reloaded repeatedly — run stopped; reload manually';
      }
      if (!ext.ask) return continueExternalRun(live, ext);
      showContinuePrompt(live, ext);
      return (ext.navType === 'reload' ? 'reload' : 'restore') + ' interrupted — continue or start fresh';
    }

    // Flow has no duration limit, so a reload can cost a multi-hour run. Offer the same run back
    // only while its last heartbeat is recent and the setting is on; a stale or paused run is not
    // silently relabelled as current.
    var freshFlow = resumeOn && live.mode === 'flow' &&
      typeof live.at === 'number' && Date.now() - live.at <= FLOW_RESUME_WINDOW_MS &&
      (live.phase === 'running' || live.autoReload);
    if (freshFlow) {
      var fishingMs = typeof live.fishingMs === 'number' ? live.fishingMs : minutes * 60000;
      var catchCount = typeof live.catchCount === 'number' ? live.catchCount : catches;
      showInlinePrompt({
        msg: 'Flow was interrupted by a reload with ' + minutesText(fishingMs) + ' and ' + catchCount +
          ' catches. Continue where it left off, or start a fresh run?',
        confirmLabel: 'Continue Flow',
        cancelLabel: 'Start fresh',
        onOk: function () {
          var out = dispatch({ type: 'start', at: Date.now(), restore: { fishingMs: fishingMs, catchCount: catchCount, startedAt: startedAt } });
          var accepted = (out.actions || []).some(function (a) { return a.type === 'startCore'; });
          if (accepted && (state.phase === 'running' || state.phase === 'waiting')) {
            showTempBanner('Flow continued · ' + minutesText(fishingMs) + ' · ' + catchCount + ' catches', 'success', 8000);
          }
        },
        onCancel: function () {
          postSessionRow('reload', minutes, catches, startedAt);
          if (state.phase === 'cooldown') return;
          if (state.mode !== 'flow' && state.todayMs >= state.dailyCapMs) return;
          dispatch({ type: 'start', at: Date.now() });
        }
      });
      return 'flow interrupted — continue or start fresh';
    }

    // The row is dated by the session's own start, not by this page load. fishserve buckets a row
    // on localDay(started_at), so an honest start files an overnight record under the day it began
    // and keeps those minutes out of today's cap. The old fallback made every interrupted row claim
    // to start now (live 2026-11-21: started_at 05:08:07.212Z, logged 05:08:07.856Z), which is how
    // a 110 minute night was counted against a 5.4 minute day.
    postSessionRow('reload', minutes, catches, startedAt);
    if (!resumeOn) return 'session interrupted by a reload — not resumed';
    // A hold is explicit: a reload must not turn a paused session into a running one, except a
    // bounded result-missing auto-reload where waiting-for-result forced the pause itself.
    if (live.phase === 'paused' && !live.autoReload) return 'paused session ended by the reload — start again when ready';
    if (state.phase === 'cooldown') return 'session ended by the reload — cooling down';
    if (state.mode !== 'flow' && state.todayMs >= state.dailyCapMs) return 'session ended by the reload — daily cap reached';
    // start() itself honours the clock window: outside it the session waits instead of fishing.
    dispatch({ type: 'start', at: Date.now() });
    return state.phase === 'waiting' ? 'waiting for the clock window after the reload' : 'session resumed after the reload';
  }

  /* -------------------------------------------------------------- DOM ----- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // Lucide static icon paths, ISC licensed. They are inlined so the userscript keeps its
  // offline, zero-dependency contract: no lucide-react, icon font, CDN or runtime package.
  // https://lucide.dev/license
  var UI_ICONS = {
    play_arrow: [['polygon', { points: '6 3 20 12 6 21 6 3' }]],
    pause: [
      ['rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }],
      ['rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }]
    ],
    stop: [['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2' }]],
    refresh: [
      ['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1.06 6.67 2.93L21 8' }],
      ['path', { d: 'M21 3v5h-5' }]
    ],
    schedule: [
      ['circle', { cx: '12', cy: '12', r: '10' }],
      ['polyline', { points: '12 6 12 12 16 14' }]
    ],
    trophy: [
      ['path', { d: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6' }],
      ['path', { d: 'M18 9h1.5a2.5 2.5 0 0 0 0-5H18' }],
      ['path', { d: 'M4 22h16' }],
      ['path', { d: 'M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22' }],
      ['path', { d: 'M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22' }],
      ['path', { d: 'M18 2H6v7a6 6 0 0 0 12 0V2Z' }]
    ],
    fish: [
      ['path', { d: 'M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z' }],
      ['path', { d: 'M18 12v.5' }],
      ['path', { d: 'M16 17.93a9.77 9.77 0 0 1 0-11.86' }],
      ['path', { d: 'M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33' }]
    ],
    download: [
      ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
      ['polyline', { points: '7 10 12 15 17 10' }],
      ['line', { x1: '12', x2: '12', y1: '15', y2: '3' }]
    ],
    tune: [
      ['line', { x1: '21', x2: '14', y1: '4', y2: '4' }],
      ['line', { x1: '10', x2: '3', y1: '4', y2: '4' }],
      ['line', { x1: '21', x2: '12', y1: '12', y2: '12' }],
      ['line', { x1: '8', x2: '3', y1: '12', y2: '12' }],
      ['line', { x1: '21', x2: '16', y1: '20', y2: '20' }],
      ['line', { x1: '12', x2: '3', y1: '20', y2: '20' }],
      ['line', { x1: '14', x2: '14', y1: '2', y2: '6' }],
      ['line', { x1: '8', x2: '8', y1: '10', y2: '14' }],
      ['line', { x1: '16', x2: '16', y1: '18', y2: '22' }]
    ],
    monitor_heart: [['path', { d: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2' }]],
    flag: [
      ['path', { d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z' }],
      ['line', { x1: '4', x2: '4', y1: '22', y2: '15' }]
    ],
    chevron_right: [['path', { d: 'm9 18 6-6-6-6' }]],
    chevron_left: [['path', { d: 'm15 18-6-6 6-6' }]],
    close: [
      ['path', { d: 'M18 6 6 18' }],
      ['path', { d: 'm6 6 12 12' }]
    ],
    remove: [['path', { d: 'M5 12h14' }]],
    image_not_supported: [
      ['line', { x1: '2', x2: '22', y1: '2', y2: '22' }],
      ['path', { d: 'M10.41 10.41a2 2 0 1 1-2.83-2.83' }],
      ['line', { x1: '13.5', x2: '6', y1: '13.5', y2: '21' }],
      ['line', { x1: '18', x2: '21', y1: '12', y2: '15' }],
      ['path', { d: 'M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 1.41-.59' }],
      ['path', { d: 'M21 15V5a2 2 0 0 0-2-2H9' }]
    ]
  };

  /** @param {Element} svg @param {string} name */
  function fillIcon(svg, name) {
    (UI_ICONS[name] || []).forEach(function (def) {
      var node = document.createElementNS('http://www.w3.org/2000/svg', def[0]);
      Object.keys(def[1]).forEach(function (key) { node.setAttribute(key, def[1][key]); });
      svg.appendChild(node);
    });
  }

  /**
   * @param {string} name
   * @param {string} [cls]
   */
  function uiIcon(name, cls) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'msi' + (cls ? ' ' + cls : ''));
    fillIcon(svg, name);
    return svg;
  }

  /**
   * @param {HTMLElement | null} btn
   * @param {string} iconName
   * @param {string} label
   */
  function setButtonAction(btn, iconName, label) {
    if (!btn) return;
    var anyBtn = /** @type {any} */ (btn);
    var key = iconName + '|' + label;
    if (anyBtn.__afAction === key) return;
    anyBtn.__afAction = key;
    var icon = btn.querySelector('.msi');
    if (icon && UI_ICONS[iconName]) {
      while (icon.firstChild) icon.removeChild(icon.firstChild);
      fillIcon(icon, iconName);
    }
    var lab = btn.querySelector('.btn-label');
    if (lab && lab.textContent !== label) lab.textContent = label;
  }

  /**
   * One pointer listener shape for every specular control, one rAF for all of them. Writes only two
   * CSS variables, and only while a pointer is actually over the control.
   */
  var specularQueued = 0;
  /** @type {any} */
  var specularTarget = null;
  /** @type {PointerEvent | null} */
  var specularEvent = null;
  /** @param {PointerEvent} e */
  function specularMove(e) {
    if (typeof requestAnimationFrame !== 'function') return;
    specularTarget = /** @type {any} */ (e.currentTarget);
    specularEvent = e;
    if (specularQueued) return;
    specularQueued = requestAnimationFrame(function () {
      specularQueued = 0;
      var t = specularTarget, ev = specularEvent;
      if (!t || !ev || !t.isConnected) return;
      var r = t.getBoundingClientRect();
      if (!r.width || !r.height) return;
      t.style.setProperty('--mx', (((ev.clientX - r.left) / r.width) * 100).toFixed(1) + '%');
      t.style.setProperty('--my', (((ev.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
    });
  }
  /** @param {HTMLElement | null | undefined} node */
  function wireSpecular(node) {
    if (node) node.addEventListener('pointermove', specularMove, { passive: true });
  }

  var CSS = [
    '/* motion: transitions animate paint properties only (opacity, transform, color, background-color, border-color); the measured accordion height and the animated card-view height are the sole layout exceptions, and visibility is a discrete focus gate */',
    ':host{all:initial;--af-bg:rgba(17,23,28,.82);--af-glass:rgba(17,23,28,.78);--af-glass-strong:rgba(17,23,28,.94);--af-glass-pop:rgba(17,23,28,.82);--af-glass-control:rgba(17,23,28,.72);--af-scrim:rgba(6,10,14,.64);--af-stroke:rgba(255,255,255,.16);--af-surface:rgba(255,255,255,.06);--af-surface-hi:rgba(255,255,255,.11);--af-text:#f0f4f7;--af-muted:#aab6c1;--af-dim:#94a1ac;--af-accent:#5ad18b;--af-warn:#f2c14e;--af-bad:#ff8fa3;--af-gold:#ffd970;--af-sky:#8be9fd;--af-highlight:inset 0 1px 0 rgba(255,255,255,.12);--af-shadow:0 18px 48px rgba(0,0,0,.50);--af-shadow-sm:0 10px 28px rgba(0,0,0,.44);--af-ease:cubic-bezier(.22,1,.36,1);--af-fast:120ms;--af-base:180ms;--af-ctl:transform var(--af-fast) var(--af-ease),background-color var(--af-fast) var(--af-ease),border-color var(--af-fast) var(--af-ease),color var(--af-fast) var(--af-ease),opacity var(--af-fast) var(--af-ease)}',
    '.wrap{position:relative;font:12px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--af-text);user-select:none;-webkit-user-select:none}',
    '.card{position:relative;width:264px;max-width:calc(100vw - 24px);background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.018) 38%,transparent 62%),var(--af-bg);border:1px solid var(--af-stroke);border-radius:16px;box-shadow:var(--af-shadow),var(--af-highlight);backdrop-filter:blur(16px) saturate(1.15);-webkit-backdrop-filter:blur(16px) saturate(1.15);overflow:hidden}',
    // The card swaps between the run view and the trophy view. Its height is animated inline by
    // swapCardView(); without this rule the body/popover swap would resize the panel in one frame.
    '.card.view-anim{transition:height var(--af-base) var(--af-ease)}',
    '.head{display:flex;align-items:center;gap:8px;padding:9px 10px;background:rgba(255,255,255,.06);border-bottom:1px solid rgba(255,255,255,.06);cursor:grab}',
    '.head:active{cursor:grabbing}',
    '.dot{width:8px;height:8px;border-radius:50%;background:#5a6470;flex:none}',
    '.dot.running{background:var(--af-accent);box-shadow:0 0 0 3px rgba(90,209,139,.18)}',
    '.dot.waiting{background:var(--af-warn)}.dot.paused{background:#f08a4b}.dot.cooldown{background:#7aa2f7}',
    '.title{font-weight:600;letter-spacing:.2px;flex:1}',
    '.ver{flex:none;display:inline-flex;align-items:center;gap:3px;box-sizing:border-box;min-height:28px;padding:0 2px;border:1px solid transparent;border-radius:99px;color:var(--af-muted);font-size:11px;font-weight:600;line-height:1;letter-spacing:.3px;font-variant-numeric:tabular-nums;text-decoration:none;white-space:nowrap;cursor:default;transition:var(--af-ctl)}',
    '.ver .msi{display:none}',
    '.ver.update{cursor:pointer;color:#e6fff0;background:linear-gradient(180deg,rgba(90,209,139,.30),rgba(90,209,139,.13));border-color:rgba(90,209,139,.55);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 4px 14px rgba(90,209,139,.14);padding:0 6px}',
    '.ver.update .msi{display:block;width:12px;height:12px;stroke-width:2}',
    '.ver.update .ver-label{font-weight:600}',
    '.ver.update:hover{background:linear-gradient(180deg,rgba(90,209,139,.40),rgba(90,209,139,.20));border-color:rgba(90,209,139,.75);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 5px 16px rgba(90,209,139,.20);transform:translateY(-1px)}',
    '.ver.update:active{transform:translateY(1px) scale(.98)}',
    '.ver.update:focus-visible{outline:2px solid #5ad18b;outline-offset:2px}',
    '.chip{font-size:11px;letter-spacing:.5px;text-transform:uppercase;color:#aab4bf;border:1px solid rgba(255,255,255,.12);border-radius:99px;padding:1px 7px}',
    '.icon{border:0;background:transparent;color:var(--af-muted);font-size:13px;cursor:pointer;padding:2px 4px;min-height:28px;min-width:28px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;gap:3px;transition:var(--af-ctl)}',
    '.icon:active{transform:scale(.96)}',
    '.msi{width:15px;height:15px;flex:none;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;display:block}',
    '.msi.sm{width:12px;height:12px}',
    '.msi.lg{width:18px;height:18px}',
    '.btn-label{min-width:0}',
    '.icon:hover{background:rgba(255,255,255,.08);color:var(--af-text)}',
    'button:focus-visible,.pill:focus-visible,[role="button"]:focus-visible,.sel:focus-visible,select:focus-visible{outline:2px solid #5ad18b;outline-offset:2px;border-radius:6px}',
    '.body{padding:10px;display:flex;flex-direction:column;gap:9px;max-height:calc(100vh - 70px);overflow-y:auto;scrollbar-gutter:stable}',
    // Old engines have no gutter property: reserve the same 6px as a pad instead of letting the
    // bar appear and shrink the content mid-session.
    '@supports not (scrollbar-gutter: stable){.body{padding-right:16px}}',
    '.body>*{flex:none}',
    '@media (min-height:480px){.body{max-height:calc(100vh - 180px)}}',
    '.body,.trophy-list,.perfjson{scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent}',
    '.body::-webkit-scrollbar,.trophy-list::-webkit-scrollbar,.perfjson::-webkit-scrollbar{width:6px;height:6px}',
    '.body::-webkit-scrollbar-track,.trophy-list::-webkit-scrollbar-track,.perfjson::-webkit-scrollbar-track{background:transparent}',
    '.body::-webkit-scrollbar-thumb,.trophy-list::-webkit-scrollbar-thumb,.perfjson::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:99px}',
    '.body::-webkit-scrollbar-thumb:hover,.trophy-list::-webkit-scrollbar-thumb:hover,.perfjson::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,.28)}',
    '.body::-webkit-scrollbar-button,.trophy-list::-webkit-scrollbar-button,.perfjson::-webkit-scrollbar-button{display:none;width:0;height:0}',
    '.row{display:flex;align-items:center;gap:6px}',
    '.row.tappable{cursor:pointer;border-radius:6px;padding:1px 4px;margin:0 -4px;transition:transform var(--af-fast) var(--af-ease)}',
    '.row.tappable:hover .label{color:#e8ecef}',
    '.row.tappable:hover .icon{background:rgba(255,255,255,.08);color:var(--af-text)}',
    '.row.tappable:active{transform:scale(.995)}',
    '.label{flex:1;color:#aab4bf}',
    '.seat-select{flex:none;max-width:152px;min-height:28px;background:var(--af-surface);color:#cfd6dd;border:1px solid rgba(255,255,255,.12);border-radius:7px;font:inherit;font-size:11px;padding:2px 3px}',
    '.step{display:flex;align-items:center;gap:4px;background:var(--af-surface);border-radius:9px;padding:2px}',
    '.step button{border:0;background:transparent;color:#cfd6dd;width:28px;height:28px;border-radius:7px;cursor:pointer;font-size:14px;line-height:1;transition:transform var(--af-fast) var(--af-ease)}',
    '.step button:hover{background:var(--af-surface-hi)}',
    '.step button:active{transform:scale(.94)}',
    '.step button:disabled{opacity:.3;cursor:default}',
    '.val{min-width:64px;width:64px;min-height:28px;text-align:center;font:inherit;font-variant-numeric:tabular-nums;color:#e8ecef;background:transparent;border:1px solid transparent;border-radius:7px;padding:2px 3px;outline:none}',
    '.val:hover{border-color:rgba(255,255,255,.12)}',
    '.val:focus{border-color:rgba(90,209,139,.55);background:rgba(255,255,255,.06)}',
    '.val[aria-invalid]{border-color:#a33a3a;background:rgba(163,58,58,.12)}',
    // Four glass stat tiles: a label over a tabular number, an inner rim, and one accent tile for
    // the number that matters most (time left). No layout shift: the same grid, same four leaves.
    '.meters{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding-top:2px;border-top:1px solid rgba(255,255,255,.08)}',
    '.m{position:relative;display:flex;flex-direction:column;gap:1px;min-width:0;padding:5px 7px 6px;border-radius:10px;color:#93a0ab;background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.022) 55%,rgba(255,255,255,.008));border:1px solid rgba(255,255,255,.085);box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 1px 2px rgba(0,0,0,.16)}',
    '.m span{font-size:9.5px;letter-spacing:.09em;text-transform:uppercase;color:#93a0ab;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.m b{color:#f2f6f9;font-weight:650;font-size:13px;line-height:18px;font-variant-numeric:tabular-nums;letter-spacing:-.01em;white-space:nowrap}',
    '.m.hero{background:linear-gradient(160deg,rgba(90,209,139,.17),rgba(255,255,255,.03) 64%);border-color:rgba(90,209,139,.30);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 2px 10px rgba(90,209,139,.08)}',
    '.m.hero span{color:#a9e8c4}',
    '.m.hero b{font-size:15px;line-height:18px}',
    '.actions{display:flex;gap:6px;position:relative}',
    // Specular glass: an inner top highlight, a gradient rim, and a sheen that follows the pointer
    // (--mx/--my written by one shared rAF listener). Opacity only, so hover costs a paint, not layout.
    '.primary,.secondary{position:relative;overflow:hidden;isolation:isolate}',
    '.primary::after,.secondary::after{content:"";position:absolute;inset:-40%;pointer-events:none;background:radial-gradient(120px circle at var(--mx,50%) var(--my,0%),rgba(255,255,255,.20),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.primary:hover::after,.secondary:hover::after{opacity:1}',
    '.primary{flex:1;border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:9px;font:inherit;font-weight:600;cursor:pointer;background:linear-gradient(180deg,#37916a,#2b7152);color:#eafff2;display:inline-flex;align-items:center;justify-content:center;gap:6px;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 -1px 0 rgba(0,0,0,.18),0 4px 14px rgba(0,0,0,.22);transition:transform var(--af-fast) var(--af-ease),border-color var(--af-fast) var(--af-ease)}',
    '.primary:hover{background:linear-gradient(180deg,#3d9d73,#2f7b59);border-color:rgba(255,255,255,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.26),0 6px 18px rgba(0,0,0,.26)}',
    '.primary:active{transform:translateY(1px) scale(.995)}',
    '.primary.stop{background:linear-gradient(180deg,rgba(172,64,64,.96),rgba(128,40,40,.96));border-color:rgba(255,150,150,.26);color:#ffecec}',
    '.primary.stop:hover{background:linear-gradient(180deg,#c04d4d,#923333);border-color:rgba(255,170,170,.38)}',
    '.primary:disabled{opacity:.45;cursor:default}',
    '.secondary{flex:none;border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:9px 10px;font:inherit;font-weight:600;cursor:pointer;background:linear-gradient(180deg,rgba(255,255,255,.13),rgba(255,255,255,.07));color:#dfe5ea;display:inline-flex;align-items:center;justify-content:center;gap:6px;box-shadow:inset 0 1px 0 rgba(255,255,255,.14);transition:transform var(--af-fast) var(--af-ease),border-color var(--af-fast) var(--af-ease)}',
    '.secondary:hover{background:linear-gradient(180deg,rgba(255,255,255,.19),rgba(255,255,255,.10));border-color:rgba(255,255,255,.20)}',
    '.secondary:active{transform:translateY(1px) scale(.995)}',
    '.secondary:disabled{opacity:.45;cursor:default}',
    '.banner{font-size:11px;color:#f2c14e;background:rgba(242,193,78,.10);border-bottom:1px solid rgba(242,193,78,.22);padding:6px 10px}',
    '.banner:empty{display:none}',
    '.banner.seat{color:#ffc0b0;background:rgba(255,120,90,.14);border-bottom-color:rgba(255,120,90,.34)}',
    '.banner.gift{color:#ffd7ec;background:rgba(255,120,190,.14);border-bottom-color:rgba(255,120,190,.36)}',
    '.banner.focus{color:#cfe0ff;background:rgba(122,162,247,.12);border-bottom-color:rgba(122,162,247,.30)}',
    '.banner.typing{color:#cfe0ff;background:rgba(122,162,247,.12);border-bottom-color:rgba(122,162,247,.30)}',
    '.banner.info{color:#cfd6dd;background:rgba(255,255,255,.05);border-bottom-color:rgba(255,255,255,.12)}',
    // The hold's escape hatch. A real 28px button, outside the banner's status text, so the
    // status line stays a sentence and the action is reachable by keyboard and screen reader.
    '.gift-bar{display:flex;justify-content:flex-end;gap:6px;padding:0 10px 7px;background:rgba(255,120,190,.10);border-bottom:1px solid rgba(255,120,190,.28)}',
    '.gift-bar.hide{display:none}',
    '.gift-skip{min-height:28px;padding:3px 10px;border-radius:8px;border:1px solid rgba(255,190,220,.30);background:rgba(255,255,255,.07);color:#ffd7ec;font:inherit;font-size:11px;font-weight:600;cursor:pointer;transition:var(--af-ctl)}',
    '.gift-skip:hover{background:rgba(255,255,255,.14);border-color:rgba(255,190,220,.50)}',
    '.gift-skip:active{transform:scale(.97)}',
    '.dot.stalled{background:#ff6b6b;box-shadow:0 0 0 3px rgba(255,107,107,.20)}',
    '.banner.stall{color:#ffb3b3;background:rgba(255,90,90,.14);border-bottom-color:rgba(255,90,90,.34)}',
    '.banner.result{color:#ffd0a0;background:rgba(255,145,80,.14);border-bottom-color:rgba(255,145,80,.34)}',
    '.banner.blind{color:#ffc9a8;background:rgba(255,120,60,.14);border-bottom-color:rgba(255,120,60,.34)}',
    '.banner.panel-error{color:#ffb3b3;background:rgba(255,90,90,.16);border-bottom-color:rgba(255,90,90,.38)}',
    '.banner.success{color:#5ad18b;background:rgba(90,209,139,.12);border-bottom-color:rgba(90,209,139,.34)}',
    // The human escape hatch for a blind detector or a panel error. It sits below the status line,
    // never inside it, and uses the same neutral glass as the other secondary controls.
    '.reload-bar{display:flex;justify-content:flex-end;padding:0 10px 7px;background:rgba(255,255,255,.035);border-bottom:1px solid rgba(255,255,255,.10)}',
    '.reload-bar.hide{display:none}',
    '.reload-game{min-height:28px;padding:3px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.035) 45%,transparent 70%),rgba(17,23,28,.78);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:#dfe5ea;font:inherit;font-size:11px;font-weight:600;cursor:pointer;transition:var(--af-ctl)}',
    '.reload-game:hover{background:linear-gradient(145deg,rgba(255,255,255,.18),rgba(255,255,255,.055) 45%,transparent 70%),rgba(23,29,36,.86);border-color:rgba(255,255,255,.28);color:#f2f6f9}',
    '.reload-game:active{transform:scale(.97)}',
    '.reload-game:focus-visible{outline:2px solid rgba(90,209,139,.72);outline-offset:2px}',
    '.inline-prompt{display:flex;flex-direction:column;gap:6px;padding:8px 10px;background:rgba(255,255,255,.06);border-bottom:1px solid rgba(255,255,255,.12)}',
    '.inline-prompt.hide{display:none}',
    '.inline-prompt-msg{font-size:11px;color:#dfe5ea;line-height:1.35;white-space:pre-line}',
    '.inline-prompt-in{width:100%;box-sizing:border-box;min-height:28px;background:rgba(12,16,20,.92);border:1px solid rgba(255,255,255,.18);border-radius:7px;color:var(--af-text);font:inherit;font-size:11.5px;padding:5px 7px;outline:none}',
    '.inline-prompt-in:focus{border-color:var(--af-accent)}',
    '.inline-prompt-acts{display:flex;gap:6px;justify-content:flex-end}',
    '.inline-prompt-btn{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:var(--af-text);font:inherit;font-size:11px;font-weight:600;padding:4px 10px;min-height:28px;border-radius:7px;cursor:pointer;transition:transform var(--af-fast) var(--af-ease)}',
    '.inline-prompt-btn:hover{background:rgba(255,255,255,.14)}',
    '.inline-prompt-btn:active{transform:scale(.97)}',
    '.inline-prompt-btn.ok{background:#2f7d5a;border-color:#2f7d5a;color:#eafff2}',
    '.inline-prompt-btn.danger{background:#a33a3a;border-color:#a33a3a;color:#ffecec}',
    '.logbox{display:flex;flex-direction:column;gap:4px;padding-top:6px;border-top:1px solid rgba(255,255,255,.08)}',
    // Spotlight row: the same button, one soft radial light that follows the pointer, a rim that
    // brightens, a count pill that glows, and a chevron that eases right. Focus ring is unchanged.
    '.trophy-bar{position:relative;display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:6px 9px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.022) 58%,rgba(255,255,255,.008));color:#dfe5ea;font:inherit;font-size:11.5px;font-weight:600;text-align:left;cursor:pointer;overflow:hidden;isolation:isolate;box-shadow:inset 0 1px 0 rgba(255,255,255,.10);transition:var(--af-ctl)}',
    '.trophy-bar::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(150px circle at var(--mx,50%) var(--my,50%),rgba(255,217,112,.16),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.trophy-bar:hover{background:linear-gradient(160deg,rgba(255,255,255,.10),rgba(255,255,255,.035) 58%);border-color:rgba(255,255,255,.24);box-shadow:inset 0 1px 0 rgba(255,255,255,.16)}',
    '.trophy-bar:hover::before{opacity:1}',
    '.trophy-bar:hover .trophy-bar-count{color:#fff0c4;background:rgba(255,217,112,.14);box-shadow:0 0 12px rgba(255,217,112,.24)}',
    '.trophy-bar:hover .msi:last-child{transform:translateX(1.5px)}',
    '.trophy-bar .msi:last-child{transition:transform var(--af-fast) var(--af-ease)}',
    '.trophy-bar:active{transform:scale(.995)}',
    '.trophy-bar .trophy-bar-label{flex:1;min-width:0}',
    '.trophy-bar .trophy-bar-count{min-width:22px;padding:1px 6px;border-radius:99px;background:rgba(255,255,255,.08);color:#aab4bf;font-size:11px;font-variant-numeric:tabular-nums;text-align:center;transition:background-color var(--af-fast) var(--af-ease),color var(--af-fast) var(--af-ease)}',
    '.trophy-bar.has-cards .trophy-bar-count{color:#8fe6c0;background:rgba(126,231,199,.10)}',
    '.trophy-bar .msi{flex:none}',
    '.loghead{display:flex;align-items:center;gap:4px}',
    '.logmeta{font-size:11px;color:var(--af-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.logmeta.clickable,.tier.clickable{cursor:pointer;border-radius:6px;padding:1px 3px;transition:var(--af-ctl)}',
    '.logmeta.clickable{text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}',
    '.tier.clickable{padding:0}',
    '.tier.clickable span{text-decoration:underline;text-decoration-style:dotted;text-underline-offset:2px}',
    '.logmeta.clickable:hover,.tier.clickable:hover{background:rgba(255,255,255,.10);color:var(--af-text)}',
    '.logmeta.clickable:active,.tier.clickable:active{background:rgba(255,255,255,.16);transform:scale(.97)}',
    '.icon.csv{font-size:11px;font-weight:600;padding:3px 7px;color:#b8c2cc;gap:4px}',
    '.icon.danger{font-size:11px;font-weight:600;color:var(--af-bad);padding:2px 6px}.icon.danger:disabled{opacity:.35;cursor:default}.icon.danger.armed{background:rgba(255,107,107,.16);color:#ffb3b3}',
    // While the panel is dragged the card is composited by transform and the live blur is off, so
    // moving it cannot repaint the game underneath on every pointer event.
    ':host(.dragging){will-change:transform}',
    ':host(.dragging) .card,:host(.dragging) .pill,:host(.dragging) .card *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    '.strip{display:flex;gap:4px}',
    '.tier{flex:1;display:flex;flex-direction:column;align-items:center;line-height:1.25}',
    '.tier b{font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}',
    '.tier span{font-size:11px;letter-spacing:.3px;text-transform:uppercase;color:var(--af-muted)}',
    '.last{font-size:11px;color:var(--af-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sel{background:var(--af-glass-control);border:1px solid rgba(255,255,255,.14);border-radius:8px;color:var(--af-text);font:inherit;font-size:11px;padding:2px 4px;min-height:28px;max-width:104px;transition:var(--af-ctl)}',
    '.sel:hover{border-color:rgba(255,255,255,.24);background:rgba(255,255,255,.10)}',
    '.sel:active{transform:scale(.99)}',
    '.sel option{background:#12161c;color:var(--af-text)}',
    '.perfbox{display:flex;flex-direction:column;gap:2px;padding:6px 7px;margin-top:2px;border:1px solid rgba(255,255,255,.07);cursor:pointer;border-radius:8px;transition:transform var(--af-fast) var(--af-ease)}',
    '.perfbox:hover{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.14)}',
    '.perfbox:active{transform:scale(.995)}',
    '.speciesbox{display:flex;flex-direction:column;padding:0 7px;margin-top:2px;border:1px solid rgba(255,255,255,.07);border-radius:8px}',
    '.species-head{display:flex;align-items:center;gap:5px;width:100%;min-height:28px;padding:4px 0;border:0;background:transparent;color:var(--af-muted);font:inherit;font-size:11px;text-align:left;cursor:pointer;border-radius:6px}',
    '.species-head:hover{color:var(--af-text);background:rgba(255,255,255,.05)}',
    '.species-head:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px}',
    '.species-title{font-weight:600;letter-spacing:.2px;white-space:nowrap}',
    '.species-summary{color:var(--af-muted);font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.species-head .chev{width:12px;height:12px;flex:none;transition:transform var(--af-fast) var(--af-ease)}',
    '.speciesbox.open .species-head .chev{transform:rotate(90deg)}',
    '.species-body{display:none;flex-direction:column;gap:4px;padding:0 0 6px}',
    '.speciesbox.open .species-body{display:flex}',
    '.species-line{font-size:11px;line-height:1.35;color:var(--af-muted);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
    '.species-tiers,.species-groups{display:flex;flex-direction:column;gap:3px}',
    '.species-subhead{font-size:11px;line-height:1.2;color:var(--af-muted);letter-spacing:.25px;text-transform:uppercase;opacity:.85}',
    '.species-tier{display:grid;grid-template-columns:58px 38px minmax(0,1fr);align-items:center;gap:5px;font-size:11px;line-height:1.2}',
    '.species-tier-name{color:var(--af-muted);white-space:nowrap}',
    '.species-tier-count{color:var(--af-muted);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}',
    '.species-tier-track{height:4px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden}',
    '.species-tier-fill{height:100%;border-radius:99px;min-width:0}',
    '.species-loc{display:grid;grid-template-columns:68px 38px minmax(0,1fr);align-items:center;gap:5px;font-size:11px;line-height:1.2}',
    '.species-loc-name{color:var(--af-muted);white-space:nowrap}',
    '.species-loc-count{color:var(--af-muted);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}',
    '.species-loc .species-tier-fill{background:#9aa4ae}',
    '.species-missing{max-height:132px;overflow:auto;padding-right:2px;font-size:11px;line-height:1.4;color:var(--af-muted);overflow-wrap:anywhere}',
    '.species-missing:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px}',
    '.species-missing-total{font-size:11px;line-height:1.35;font-weight:600;color:var(--af-muted);margin-bottom:2px}',
    '.species-missing-group{margin-bottom:3px}',
    '.species-missing-label{font-weight:600;color:var(--af-text)}',
    '.species-missing-names{color:var(--af-muted)}',
    '.species-missing-sep{color:var(--af-muted)}',
    '.receiptbox{display:flex;flex-direction:column;padding:6px 7px;margin-top:4px;border:1px solid rgba(255,255,255,.07);border-radius:8px}',
    '.receipt-head{display:flex;align-items:center;gap:5px;width:100%;min-height:28px;padding:0;border:0;background:transparent;color:var(--af-muted);font:inherit;font-size:11px;text-align:left;cursor:pointer;border-radius:6px}',
    '.receipt-head:hover{color:var(--af-text);background:rgba(255,255,255,.05)}',
    '.receipt-head:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px}',
    '.receipt-title{font-weight:600;letter-spacing:.2px;white-space:nowrap}',
    '.receipt-summary{color:var(--af-muted);font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.receipt-head .chev{width:12px;height:12px;flex:none;transition:transform var(--af-fast) var(--af-ease)}',
    '.receiptbox.open .receipt-head .chev{transform:rotate(90deg)}',
    '.receipt-body{display:none;flex-direction:column;gap:3px;padding-top:4px}',
    '.receiptbox.open .receipt-body{display:flex}',
    '.receipt-line{font-size:11px;line-height:1.35;color:var(--af-muted);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
    '.receipt-actions{display:flex;gap:5px;padding-top:2px}',
    '.receipt-btn{font-size:11px;padding:4px 7px;min-height:28px;flex:1 1 0}',
    '.perf{font-size:11px;color:var(--af-muted);font-variant-numeric:tabular-nums;letter-spacing:.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.capture{font-size:11px;color:var(--af-muted);font-variant-numeric:tabular-nums;letter-spacing:.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:4px;transition:var(--af-ctl)}',
    '.capture[role="button"]{text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px;display:inline-block}',
    '.capture[role="button"]:hover{color:var(--af-text)}',
    '.capture[role="button"]:active{color:var(--af-accent);transform:scale(.97)}',
    '.capture.on{color:var(--af-accent)}.capture.warn{color:var(--af-warn)}',
    '.subhead{font-size:11px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;color:#8b95a0;padding-top:4px;border-top:1px solid rgba(255,255,255,.06)}',
    '.subhead:first-child{padding-top:0;border-top:0}',
    '.chime-tiers-label{font-size:11px;color:#8b95a0;letter-spacing:.2px;margin-top:-2px}',
    // Three columns fit the full labels; the seventh (Christmas) sits centred on its own row.
    // Firefox has no GPU backdrop blur: every glass panel repaints the game under it. Keep the
    // gradient recipe, drop the live filter, and use the same opaque fallback the no-support rule uses.
    // Firefox has no GPU backdrop blur and older engines lack the property entirely; one block
    // owns the opaque fallback for both, so the later glass rules cannot leave a translucent state.
    '@supports ((not (backdrop-filter: blur(1px))) or (-moz-appearance:none)){.card,.pill,.chime-tier,.icon.mode,.reload-game,.trophy-lb-dock,.trophy-lb-nav,.trophy-lb-keep,.trophy-lb-download,.trophy-lb-close,.trophy-lb-hint,.trophy-lb-clipped-note{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background-color:rgba(18,22,28,.96)!important}.card{background-color:rgba(18,22,28,.97)!important}.chime-tier.on,.icon.mode.flow-on{background-color:rgba(30,35,42,.96)!important}.reload-game,.trophy-lb-dock,.trophy-lb-nav,.trophy-lb-keep,.trophy-lb-download,.trophy-lb-close,.trophy-lb-hint,.trophy-lb-clipped-note{background-color:rgba(18,22,28,.92)!important}}',
    '.chime-tiers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}',
    // No ellipsis or hidden overflow on a chip: a narrow frame may wrap a label, but it can never
    // turn "Legendary" into "Legend…". Three tracks leave room for the longest label un-wrapped.
    // 4px side padding leaves enough track for the longest short label. The old 6px padding wrapped
    // "Halloween" onto a second line at the live 264px panel width.
    '.chime-tier{position:relative;min-width:0;border:1px solid var(--af-stroke);background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.018) 38%,transparent 62%),var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:#aab4bf;font:inherit;font-size:11px;line-height:1.15;padding:4px;min-height:30px;border-radius:8px;cursor:pointer;white-space:normal;overflow:visible;isolation:isolate;text-overflow:clip;transition:var(--af-ctl)}',
    '.chime-tier:last-child{grid-column:2}',
    '.chime-tier:hover{background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.035) 38%,transparent 62%),rgba(17,23,28,.84);border-color:rgba(255,255,255,.26);color:#e8ecef;transform:translateY(-1px)}',
    '.chime-tier:focus-visible{outline:2px solid rgba(90,209,139,.72);outline-offset:2px;border-color:rgba(90,209,139,.52)}',
    '.chime-tier:disabled{opacity:.42;cursor:default;background:linear-gradient(145deg,rgba(255,255,255,.035),transparent 55%),rgba(17,23,28,.80);border-color:rgba(255,255,255,.08);color:#7f8993}',
    '.focus-status{font-size:11px;color:#8b95a0;padding:0 2px 2px;margin-top:-4px}',
    '.focus-status.on{color:#5ad18b}',
    '.focus-status.warn{color:#f2c14e}',
    '.pip-status{font-size:11px;color:#8b95a0;padding:0 2px 2px;margin-top:-4px}',
    '.pip-status.on{color:#5ad18b}',
    '.pip-status.warn{color:#f2c14e}',
    '.chime-tier:active{transform:scale(.97)}',
    '.chime-tier::before{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:radial-gradient(120px circle at var(--mx,50%) var(--my,50%),rgba(255,217,112,.16),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.chime-tier:hover::before{opacity:1}',
    // Selected is a brighter glass, not a green fill and not a dot: the label already says on/off
    // through aria-pressed, and the seven short labels are the only content the chip needs.
    '.chime-tier.on{border-color:rgba(255,255,255,.30);background:linear-gradient(145deg,rgba(255,255,255,.16),rgba(255,255,255,.045) 42%,transparent 70%),rgba(17,23,28,.78);box-shadow:var(--af-highlight),inset 0 1px 0 rgba(255,255,255,.16);color:#f2f6f9}',
    '.chime-vol{display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0}',
    '.chime-vol-range{appearance:none;-webkit-appearance:none;flex:1 1 auto;min-width:0;width:100%;height:28px;margin:0;padding:0;background:transparent;cursor:pointer;accent-color:var(--af-accent)}',
    '.chime-vol-range:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:3px;border-radius:99px}',
    '.chime-vol-range::-webkit-slider-runnable-track{height:4px;border-radius:99px;background:linear-gradient(90deg,rgba(90,209,139,.85) 0 var(--vol-pct,33.3%),rgba(255,255,255,.14) var(--vol-pct,33.3%) 100%)}',
    '.chime-vol-range::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:14px;height:14px;margin-top:-5px;border-radius:50%;background:#eafff4;border:2px solid var(--af-accent);box-shadow:0 1px 4px rgba(0,0,0,.35)}',
    '.chime-vol-range::-moz-range-track{height:4px;border-radius:99px;background:linear-gradient(90deg,rgba(90,209,139,.85) 0 var(--vol-pct,33.3%),rgba(255,255,255,.14) var(--vol-pct,33.3%) 100%)}',
    '.chime-vol-range::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:#eafff4;border:2px solid var(--af-accent);box-shadow:0 1px 4px rgba(0,0,0,.35)}',
    '.chime-vol-num{flex:none;min-width:38px;text-align:right;font-variant-numeric:tabular-nums;color:#e8ecef;font-size:11px}',
    '.timedgrp{display:flex;flex-direction:column;gap:9px}',
    // A static glass word: normal case, no wide tracking, no motion. It shares the chime/trophy
    // glass recipe (gradient, inner highlight, blur); Flow is a brighter neutral, never mint.
    // Base .icon owns a transform transition for the small icon buttons. Override it here: the Mode
    // pill must not inherit that transition, and it has no press transform of its own.
    '.icon.mode{display:inline-flex;position:relative;isolation:isolate;align-items:center;justify-content:center;width:auto;min-height:28px;padding:4px 11px;font-size:11px;font-weight:600;letter-spacing:normal;text-transform:none;border:1px solid var(--af-stroke);border-radius:8px;color:#aab4bf;background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.018) 38%,transparent 62%),var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);transition-property:none}',
    '.icon.mode:hover{color:#e8ecef;border-color:rgba(255,255,255,.26);background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.035) 38%,transparent 62%),rgba(17,23,28,.84)}',
    '.icon.mode:active{transform:none}',
    '.icon.mode.flow-on{color:#e8ecef;border-color:rgba(255,255,255,.30);background:linear-gradient(145deg,rgba(255,255,255,.15),rgba(255,255,255,.045) 42%,transparent 70%),rgba(17,23,28,.78);box-shadow:var(--af-highlight),inset 0 1px 0 rgba(255,255,255,.14)}',
    '.icon.mode .mode-name{line-height:1}',
    '.icon.mode::before{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:radial-gradient(110px circle at var(--mx,50%) var(--my,50%),rgba(255,217,112,.14),transparent 62%);opacity:0;transition:opacity 160ms var(--af-ease)}',
    '.icon.mode:hover::before{opacity:1}',
    '.perfjson{margin:4px 0 0;max-height:150px;overflow:auto;font:10px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#cfd6dd;white-space:pre-wrap;word-break:break-word;user-select:text;-webkit-user-select:text}',
    '.sec{border-top:1px solid rgba(255,255,255,.08)}',
    '.sechead{display:flex;align-items:center;gap:7px;width:100%;border:0;background:transparent;color:#aab4bf;font:inherit;font-size:11px;letter-spacing:.3px;padding:8px 0 7px;cursor:pointer;text-align:left;transition:transform var(--af-fast) var(--af-ease)}',
    '.sechead:hover{color:#e8ecef;background:rgba(255,255,255,.035)}',
    '.sechead:active{transform:scale(.995)}',
    '.sechead:focus-visible{outline:2px solid rgba(90,209,139,.55);outline-offset:2px;border-radius:6px}',
    '.chev{flex:none;display:inline-block;font-size:11px;color:#8b95a0;transition:transform var(--af-fast) var(--af-ease)}',
    '.sec.open .chev{transform:rotate(90deg)}',
    '.secbody{display:flex;flex-direction:column;gap:8px;padding-bottom:9px;max-height:0;opacity:0;overflow:hidden;pointer-events:none;transition:max-height var(--af-base) var(--af-ease),opacity var(--af-fast) var(--af-ease)}',
    '.secbody.is-open{max-height:1000px;opacity:1;overflow:visible;pointer-events:auto;padding-bottom:9px}',
    '.missions-scope{display:flex;flex-direction:column;gap:3px}',
    '.missions-head{font-size:11px;color:#8b95a0;letter-spacing:.3px}',
    '.missions-row{display:flex;gap:6px;align-items:baseline;font-size:11px}',
    '.missions-objective{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#dfe5ea}',
    '.missions-status{flex:none;color:#aab4bf}',
    '.missions-status.done{color:#5ad18b}',
    '.missions-status.claimable{color:#5ad18b;font-weight:700}',
    '.missions-reward{flex:none;color:#e8c766}',
    '.missions-empty{font-size:11px;color:#8b95a0}',
    '.pill{width:48px;height:48px;padding:0;color:var(--af-text);border-radius:14px;background:var(--af-glass);border:1px solid var(--af-stroke);box-shadow:var(--af-shadow-sm),var(--af-highlight);backdrop-filter:blur(16px) saturate(1.15);-webkit-backdrop-filter:blur(16px) saturate(1.15);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:16px;transition:var(--af-ctl)}',
    '.pill:hover{border-color:rgba(255,255,255,.30);box-shadow:var(--af-shadow-sm),0 0 0 1px rgba(255,255,255,.06),var(--af-highlight)}',
    '.pill:active{transform:scale(.96)}',
    '.trophy-pop{position:absolute;inset:0;z-index:10;background:linear-gradient(155deg,rgba(255,255,255,.07),transparent 42%),var(--af-glass-pop);min-height:280px;max-height:440px;display:flex;flex-direction:column;gap:6px;padding:10px;opacity:1;transform:translateY(0) scale(1);transition:opacity var(--af-base) var(--af-ease),transform var(--af-base) var(--af-ease)}',
    '.trophy-pop.closing{opacity:0;transform:translateY(4px) scale(.985);pointer-events:none}',
    '@keyframes trophy-pop-in{from{opacity:0;transform:translateY(5px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}',
    '.trophy-pop.opening{animation:trophy-pop-in var(--af-base) var(--af-ease) both}',
    '.card.pop-open .body,.card.pop-open .banner,.card.pop-open .reload-bar,.card.pop-open .gift-bar{display:none!important}',
    '.card.pop-open .trophy-pop{position:relative;inset:auto}',
    '.trophy-status{font-size:11px;color:#5ad18b;padding:2px 0}',
    '.trophy-head{display:flex;align-items:center;gap:6px}',
    '.trophy-title{flex:1;font-weight:600;font-size:11.5px;color:#e8ecef}',
    '.trophy-tabs{display:flex;flex-wrap:wrap;gap:4px}',
    '.trophy-tab{border:1px solid transparent;background:rgba(255,255,255,.06);color:var(--af-muted);font:inherit;font-size:11px;padding:4px 8px;min-height:28px;border-radius:99px;cursor:pointer;transition:var(--af-ctl)}',
    '.trophy-tab:hover{background:rgba(255,255,255,.11);color:#e8ecef}',
    '.trophy-tab:active{transform:scale(.97)}',
    '.trophy-tab.active{background:rgba(90,209,139,.18);border-color:rgba(90,209,139,.28);color:#5ad18b}',
    '.trophy-toolbar{display:flex;align-items:center;gap:4px}',
    '.trophy-search{flex:1;min-width:0;box-sizing:border-box;background:var(--af-glass-control);border:1px solid rgba(255,255,255,.14);border-radius:7px;color:var(--af-text);font:inherit;font-size:11px;padding:4px 7px;min-height:28px;outline:none}',
    '.trophy-search:focus{border-color:var(--af-accent)}',
    '.trophy-search::placeholder{color:#6f7983}',
    '.trophy-sort{flex:none;max-width:78px;font-size:11px}',
    '.trophy-count{color:#cfd6dd;border-color:rgba(255,255,255,.18)}',
    '.trophy-list{flex:1;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:5px;padding-right:4px}',
    '.trophy-foot{display:flex;align-items:center;justify-content:space-between;gap:4px;padding-top:6px;border-top:1px solid rgba(255,255,255,.08);font-size:11px;color:#8b95a0}',
    '.trophy-hint{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.trophy-actions{display:flex;align-items:center;gap:1px;flex:none}',
    '.trophy-actions .icon{font-size:11px;padding:2px 4px}',
    '.trophy-actions .icon:disabled{opacity:.3;cursor:default}',
    '.trophy-item{width:100%;font:inherit;text-align:left;cursor:pointer;display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:9px;padding:6px;color:inherit;transition:var(--af-ctl)}',
    '.trophy-item:active{transform:scale(.995)}',
    // Rows fade in once per open (not on every filter or search keystroke). `backwards` lets the
    // shared :active transform take over the moment the entrance finishes.
    '@keyframes trophy-row-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}',
    '.trophy-item.enter{animation:trophy-row-in var(--af-fast) var(--af-ease) backwards}',
    '.trophy-item:hover{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.18)}',
    '.trophy-more{width:100%;font:inherit;font-size:11px;padding:6px 8px;border-radius:8px;border:1px dashed rgba(255,255,255,.18);background:rgba(255,255,255,.03);color:#aab4bf;cursor:pointer;transition:var(--af-ctl)}',
    '.trophy-more:hover{background:rgba(255,255,255,.08);color:#e8ecef}',
    '.trophy-more:active{transform:scale(.995)}',
    '.trophy-thumb{width:46px;height:52px;flex:none;border-radius:6px;background:rgba(0,0,0,.32);border:1px solid rgba(255,255,255,.06);display:flex;align-items:center;justify-content:center;overflow:hidden}',
    '.trophy-thumb.golden{border-color:rgba(255,217,112,.55);background:radial-gradient(circle,rgba(255,217,112,.16),rgba(0,0,0,.36));box-shadow:inset 0 0 10px rgba(255,217,112,.22)}',
    '.trophy-img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block}',
    '.trophy-sprite{image-rendering:pixelated}',
    '.trophy-none{opacity:.55}',
    '.trophy-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}',
    '.trophy-name{font-size:11.5px;font-weight:600;color:#e8ecef;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.trophy-badges{display:flex;flex-wrap:wrap;gap:3px}',
    '.trophy-badge{font-size:11px;font-weight:600;letter-spacing:.2px;padding:0 5px;border-radius:99px;border:1px solid;background:rgba(255,255,255,.04);line-height:1.45}',
    '.trophy-sub{font-size:11px;color:#9aa4ae;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.trophy-empty{font-size:11px;color:#8b95a0;text-align:center;padding:24px 8px}',
    '.trophy-lightbox{position:fixed;inset:0;z-index:20;background:var(--af-scrim);backdrop-filter:none;-webkit-backdrop-filter:none;display:flex;align-items:center;justify-content:center;padding:24px;cursor:pointer;font:12px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--af-text);user-select:none;-webkit-user-select:none}',
    '@keyframes trophy-lb-in{from{opacity:0}to{opacity:1}}',
    '.trophy-lightbox.lb-opening{animation:trophy-lb-in var(--af-base) var(--af-ease) both}',
    '.trophy-lightbox.lb-closing{opacity:0;pointer-events:none;transition:opacity var(--af-base) var(--af-ease)}',
    // The lightbox geometry is fixed: the shell has one height, the row is centred, and a hidden nav
    // keeps its slot. Stage x/y therefore cannot move between one-record and many-record groups.
    '.trophy-lb-shell{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;width:min(94vw,660px);height:min(92vh,784px);cursor:default}',
    '.trophy-lb-row{display:flex;align-items:center;justify-content:center;gap:12px;width:100%}',
    // One fixed 4:5 stage for every record: a card, a padded card and a sprite all share the box,
    // so the lightbox does not resize or jump between records. 74vh*.8 is the width whose 4:5
    // height is exactly 74vh, so the aspect and the height cap bind together.
    '.trophy-lb-stage{display:flex;align-items:center;justify-content:center;flex:0 0 auto;width:min(82vw,calc(74vh*.8),520px,calc(100% - 96px));aspect-ratio:4/5;max-height:74vh;position:relative;z-index:0}',
    '.trophy-lb-shot{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;max-width:100%;max-height:100%;min-height:0}',
    // One 4:5 stage for every saved card. The figure carries the fitted pixel box set by
    // sizeTrophyShot(); the image fills it at its natural size, so a small legacy card stays
    // crisp instead of being enlarged. The overlay uses percentages of this box.
    '.trophy-lb-figure{position:relative;display:block;flex:0 1 auto;max-width:100%;max-height:100%;min-height:0}',
    '.trophy-lb-figure .trophy-lb-img{display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain}',
    '.trophy-lb-img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block}',
    '.trophy-lb-nav{width:36px;height:36px;border-radius:99px;border:1px solid var(--af-stroke);background:var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:var(--af-text);font:inherit;font-size:18px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none;opacity:1;position:relative;z-index:2;transition:opacity var(--af-base) var(--af-ease),background-color var(--af-fast) var(--af-ease),transform var(--af-fast) var(--af-ease),visibility 0s}',
    '.trophy-lb-nav:hover{background:rgba(255,255,255,.18)}',
    '.trophy-lb-nav:active{transform:scale(.94)}',
    // Reserve the 36px button + 12px gap even when a group has one card; visibility keeps layout.
    '.trophy-lb-nav.hide{display:flex;visibility:hidden;pointer-events:none}',
    '.trophy-lb-dock{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px;width:auto;max-width:calc(100% - 32px);min-width:0;box-sizing:border-box;padding:6px 10px;border-radius:16px;background:var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);border:1px solid var(--af-stroke);opacity:1;position:relative;z-index:2;transition:opacity var(--af-base) var(--af-ease),transform var(--af-base) var(--af-ease),visibility 0s}',
    '.trophy-lb-hint{position:absolute;top:8px;left:50%;transform:translateX(-50%);align-self:center;font-size:11px;color:#cfd6dd;background:var(--af-glass-control);border:1px solid var(--af-stroke);border-radius:99px;padding:4px 10px;box-shadow:var(--af-highlight);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);pointer-events:none;animation:trophy-lb-in var(--af-base) var(--af-ease) both}',
    '@media (max-height:720px){.trophy-lb-hint{display:none!important}}',
    '.trophy-lightbox.chrome-idle .trophy-lb-nav,.trophy-lightbox.chrome-idle .trophy-lb-dock{opacity:0;visibility:hidden;pointer-events:none;transition:opacity var(--af-base) var(--af-ease),transform var(--af-base) var(--af-ease),visibility 0s linear var(--af-base)}',
    '.trophy-lightbox.chrome-idle .trophy-lb-nav{transform:scale(.92)}',
    '.trophy-lightbox.chrome-idle .trophy-lb-dock{transform:translateY(6px)}',
    '.trophy-lb-meta{display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:6px;flex:1 1 auto;max-width:100%;min-width:0;padding:0;border:0;background:none;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;font-size:11.5px;color:#dfe5ea;font-variant-numeric:tabular-nums;cursor:default;position:relative;z-index:2}',
    '.trophy-lb-meta b{min-width:0;overflow-wrap:anywhere}',
    '.trophy-lb-meta .trophy-badges{gap:4px}',
    '.trophy-lb-sep{color:var(--af-dim)}',
    '.trophy-lb-keep,.trophy-lb-download{border:1px solid rgba(255,255,255,.16);background:var(--af-glass-control);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:#cfd6dd;min-height:28px;padding:2px 9px;border-radius:99px;font:inherit;font-size:11px;cursor:pointer;flex:none;transition:var(--af-ctl)}',
    '.trophy-lb-keep:hover,.trophy-lb-download:hover{background:rgba(255,255,255,.15)}',
    '.trophy-lb-keep:active,.trophy-lb-download:active{transform:scale(.97)}',
    '.trophy-lb-keep[aria-pressed="true"]{background:rgba(90,209,139,.18);border-color:rgba(90,209,139,.45);color:#5ad18b}',
    '.trophy-lb-download:disabled,.trophy-lb-download[aria-disabled="true"]{opacity:.4;cursor:default;transform:none}',
    '.trophy-lb-close{border:0;background:var(--af-glass-strong);box-shadow:var(--af-highlight);backdrop-filter:blur(12px) saturate(1.1);-webkit-backdrop-filter:blur(12px) saturate(1.1);color:var(--af-muted);width:28px;height:28px;border-radius:99px;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;margin-left:2px;transition:var(--af-ctl)}',
    '.trophy-lb-close:active{transform:scale(.94)}',
    '.trophy-lb-close:hover{background:rgba(255,255,255,.22);color:var(--af-text)}',
    '.trophy-lb-missing{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:min(76vw,372px);max-width:100%;max-height:100%;aspect-ratio:4/5;padding:24px;box-sizing:border-box;text-align:center;color:#cfd6dd;background:linear-gradient(160deg,rgba(34,39,47,.96),rgba(18,22,28,.96));border:2px dashed rgba(255,255,255,.18);border-radius:14px;box-shadow:var(--af-shadow)}',
    '.trophy-lb-missing-label{font-size:15px;font-weight:600;color:#e8ecef;overflow-wrap:anywhere}',
    '.trophy-lb-missing-note{font-size:11.5px;color:#aab4bf}',
    '.trophy-lb-missing-why{font-size:11px;color:#8b95a0;overflow-wrap:anywhere}',
    '.trophy-lb-clipped-note{max-width:min(76vw,340px);text-align:center;font-size:11px;color:#cfd6dd;background:var(--af-glass-control);border:1px solid var(--af-stroke);border-radius:10px;padding:5px 9px;box-shadow:var(--af-highlight);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}',
    '@keyframes trophy-lb-slide-next{from{opacity:0;transform:translateX(12px)}to{opacity:1;transform:translateX(0)}}',
    '@keyframes trophy-lb-slide-prev{from{opacity:0;transform:translateX(-12px)}to{opacity:1;transform:translateX(0)}}',
    '.trophy-lb-shot.slide-next{animation:trophy-lb-slide-next var(--af-base) var(--af-ease) both}',
    '.trophy-lb-shot.slide-prev{animation:trophy-lb-slide-prev var(--af-base) var(--af-ease) both}',
    // The game's own twinkle, seven frames at steps(7). The capture's flat star is scrubbed in
    // memory and this sits exactly over its rect; a low-confidence match never gets here.
    '.trophy-star{--star-w:20px;--star-rest:0px;position:absolute;left:0;top:0;pointer-events:none;image-rendering:pixelated;background-repeat:no-repeat;background-size:700% 100%;filter:drop-shadow(0 0 3px rgba(255,217,112,.5));animation:trophy-star-twinkle .7s steps(7) infinite;z-index:1}',
    '@keyframes trophy-star-twinkle{from{background-position:0 0}to{background-position:calc(-7 * var(--star-w)) 0}}',

    // Fish inventory sheet (Town Almanac > Inventory mirror, read-only view + game-UI jobs).
    '.inv-bar{gap:6px}',
    '.inv-count{flex:1;min-width:0;text-align:right;font-size:11px;color:#aab4bf;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.inv-sheet{position:fixed;inset:0;z-index:20;background:var(--af-scrim);display:flex;align-items:center;justify-content:center;padding:16px;font:12px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--af-text);user-select:none;-webkit-user-select:none}',
    '.inv-sheet.hide{display:none}',
    '.inv-panel{display:flex;flex-direction:column;gap:8px;width:min(760px,96vw);max-height:min(720px,90vh);box-sizing:border-box;padding:12px;border-radius:18px;border:1px solid var(--af-stroke);background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.015) 40%,transparent 70%),var(--af-glass-strong);box-shadow:var(--af-shadow),var(--af-highlight);backdrop-filter:blur(16px) saturate(1.15);-webkit-backdrop-filter:blur(16px) saturate(1.15);cursor:default;outline:none}',
    '.inv-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.inv-head-title{font-size:14px;font-weight:600}',
    '.inv-summary{font-size:11px;color:#aab4bf;font-variant-numeric:tabular-nums}',
    '.inv-banner{display:flex;align-items:flex-start;gap:8px;padding:7px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);font-size:11.5px}',
    '.inv-banner.ok{border-color:rgba(90,209,139,.45);background:rgba(90,209,139,.14);color:#d9ffe8}',
    '.inv-banner.warn{border-color:rgba(242,193,78,.45);background:rgba(242,193,78,.12);color:#ffeec4}',
    '.inv-banner-text{flex:1;min-width:0;overflow-wrap:anywhere}',
    '.inv-search-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
    '.inv-search{flex:1 1 160px;min-width:0;height:30px;box-sizing:border-box;padding:0 8px;border-radius:9px;border:1px solid var(--af-stroke);background:rgba(0,0,0,.28);color:var(--af-text);font:inherit;font-size:12px;user-select:text;-webkit-user-select:text}',
    '.inv-tabs{display:flex;gap:4px}',
    '.inv-tab{min-height:28px;padding:0 9px;border-radius:99px;border:1px solid var(--af-stroke);background:rgba(255,255,255,.04);color:var(--af-muted);font:inherit;font-size:11.5px;cursor:pointer}',
    '.inv-tab[aria-selected="true"]{background:rgba(90,209,139,.18);border-color:rgba(90,209,139,.5);color:#e6fff0;font-weight:600}',
    '.inv-toolbar{display:flex;align-items:center;gap:5px;flex-wrap:wrap}',
    '.inv-menu-wrap{position:relative;display:inline-flex}',
    '.inv-filter-btn,.inv-toggle,.inv-act,.inv-dir,.inv-more,.inv-link{min-height:28px;padding:0 8px;border-radius:8px;border:1px solid var(--af-stroke);background:rgba(255,255,255,.05);color:var(--af-text);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}',
    '.inv-toggle[aria-pressed="true"]{background:rgba(90,209,139,.2);border-color:rgba(90,209,139,.55);color:#e6fff0;font-weight:600}',
    '.inv-menu{position:absolute;top:calc(100% + 4px);left:0;z-index:3;min-width:150px;max-height:240px;overflow:auto;padding:5px;border-radius:10px;border:1px solid var(--af-stroke);background:var(--af-glass-strong);box-shadow:var(--af-shadow-sm);display:flex;flex-direction:column;gap:2px}',
    '.inv-menu-item{display:flex;align-items:center;gap:6px;padding:3px 5px;border-radius:6px;font-size:11.5px;cursor:pointer;white-space:nowrap}',
    '.inv-menu-item:hover{background:rgba(255,255,255,.08)}',
    '.inv-sort{height:28px;font-size:11.5px;margin-left:auto}',
    '.inv-sel-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap}',
    '.inv-sel-text{font-size:11px;color:#aab4bf;font-variant-numeric:tabular-nums;margin-left:auto}',
    '.inv-list-head{display:flex;align-items:center;font-size:11px;color:#aab4bf}',
    '.inv-select-visible{display:inline-flex;align-items:center;gap:5px;cursor:pointer;min-height:28px}',
    '.inv-list{list-style:none;margin:0;padding:0;flex:1 1 auto;min-height:120px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent}',
    '.inv-row{display:flex;align-items:center;gap:8px;padding:5px 6px;min-height:40px;box-sizing:border-box;border-radius:8px;border:1px solid rgba(255,255,255,.06);background:rgba(255,255,255,.03);cursor:pointer}',
    '.inv-row:hover{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16)}',
    '.inv-row.on{background:rgba(90,209,139,.12);border-color:rgba(90,209,139,.4)}',
    '.inv-check{width:16px;height:16px;flex:none;margin:0;cursor:pointer}',
    '.inv-sprite{width:28px;height:28px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:6px;background:rgba(0,0,0,.28);font-size:12px;overflow:hidden}',
    '.inv-sprite-img{max-width:100%;max-height:100%;object-fit:contain;image-rendering:pixelated}',
    '.inv-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
    '.inv-name-line{display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0}',
    '.inv-name{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}',
    '.inv-badge{font-size:11px;font-weight:600;padding:0 5px;border-radius:99px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:#cfd6dd;line-height:1.45}',
    '.inv-badge.shiny{border-color:rgba(255,217,112,.55);color:#ffd970}',
    '.inv-badge.disp{border-color:rgba(139,233,253,.5);color:#8be9fd}',
    '.inv-badge.kept{border-color:rgba(255,255,255,.3);color:#dfe5ea}',
    '.inv-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11px;color:#aab4bf;font-variant-numeric:tabular-nums}',
    '.inv-m-coins{color:#f0f4f7}',
    '.inv-more{align-self:center}',
    '.inv-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:20px 10px;text-align:center;color:#cfd6dd;font-size:12px}',
    '.inv-empty-text{margin:0;max-width:460px;line-height:1.5}',
    '.inv-empty-acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}',
    '.inv-foot{display:flex;flex-direction:column;gap:6px}',
    '.inv-rules-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:#aab4bf}',
    '.inv-rules-line{min-width:0;overflow:hidden;text-overflow:ellipsis}',
    '.inv-link{min-height:28px;padding:0 6px;font-size:11px;border-color:transparent;background:transparent;color:#8be9fd;text-decoration:underline}',
    '.inv-rules-wrap .inv-menu{left:auto;right:0}',
    '.inv-foot-acts{display:flex;gap:6px;flex-wrap:wrap}',
    '.inv-primary{background:rgba(90,209,139,.2);border-color:rgba(90,209,139,.55);color:#e6fff0;font-weight:600}',
    '.inv-sell{background:rgba(242,193,78,.16);border-color:rgba(242,193,78,.5);color:#ffeec4;font-weight:600}',
    '.inv-act:disabled{opacity:.45;cursor:default}',
    '.inv-hint{font-size:11px;color:#f2c14e}',
    '.inv-review-host{position:absolute;inset:0;pointer-events:none}',
    '.inv-review{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(6,10,14,.62);border-radius:18px;pointer-events:auto;cursor:pointer}',
    '.inv-review-card{width:min(520px,94%);max-height:80vh;overflow:auto;box-sizing:border-box;padding:14px;border-radius:14px;border:1px solid var(--af-stroke);background:var(--af-glass-strong);box-shadow:var(--af-shadow);display:flex;flex-direction:column;gap:8px;cursor:default;outline:none}',
    '.inv-review-title{font-size:13.5px;font-weight:600}',
    '.inv-review-line{margin:0;font-size:12px;color:#cfd6dd}',
    '.inv-review-line.warn{color:#ffe0a3}',
    '.inv-review-list{margin:0;padding:0 0 0 16px;max-height:200px;overflow:auto;font-size:11.5px;color:#cfd6dd;display:flex;flex-direction:column;gap:2px}',
    '.inv-review-note{margin:0;font-size:11px;color:#94a1ac}',
    '.inv-review-tick{display:flex;align-items:center;gap:6px;font-size:11.5px;color:#ffe0a3;cursor:pointer;min-height:28px}',
    '.inv-review-acts{display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap}',
    '.inv-cancel,.inv-confirm{min-height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--af-stroke);background:rgba(255,255,255,.06);color:var(--af-text);font:inherit;font-size:12px;cursor:pointer}',
    '.inv-confirm{background:rgba(90,209,139,.24);border-color:rgba(90,209,139,.6);color:#e6fff0;font-weight:600}',
    '.inv-cancel:disabled,.inv-confirm:disabled{opacity:.45;cursor:default}',
    '.inv-progress-card{width:min(460px,94%);box-sizing:border-box;padding:14px;border-radius:14px;border:1px solid var(--af-stroke);background:var(--af-glass-strong);box-shadow:var(--af-shadow);display:flex;flex-direction:column;gap:8px;cursor:default;outline:none}',
    '.inv-progress-title{font-size:13.5px;font-weight:600}',
    '.inv-progress-line{margin:0;font-size:12px;color:#cfd6dd;font-variant-numeric:tabular-nums}',
    '.inv-progress-track{height:8px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}',
    '.inv-progress-bar{height:100%;width:100%;transform:scaleX(0);transform-origin:left center;background:linear-gradient(90deg,rgba(90,209,139,.75),rgba(139,233,253,.8));transition:transform .2s ease}',
    '.inv-progress-note{margin:0;font-size:11px;color:#94a1ac}',
    '.inv-progress-acts{display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap}',
    '@media (max-width:620px){.inv-toolbar .inv-sort{margin-left:0}.inv-meta{gap:6px 10px}}',
    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}.trophy-star{animation:none!important;background-position:var(--star-rest) 0}}',
    '.trophy-lightbox.hide{display:none}',
    '.hide{display:none}',
    '.sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}'
  ].join('\n');

  // The eight rarity tiers the game uses, in ascending order. The strip shows all of them so an
  // empty tier reads as "none yet" instead of vanishing.
  var TIER_NAMES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Secret', 'Halloween', 'Christmas'];
  var TIER_COLORS = {
    Common: '#aab4bf', Uncommon: '#7fd6a1', Rare: '#6cb6ff', Epic: '#b58cff',
    Legendary: '#f2c14e', Secret: '#ff8fa3', Halloween: '#ff9f5a', Christmas: '#8fe3e0'
  };
  // The game's Town Almanac Fishing overview shows only these four location counters
  // (58/61/51/46). Events and extras stay in the missing list, not as extra summary rows.
  var SPECIES_GROUP_ROWS = [
    { key: 'pier', ids: ['pier'], label: 'Fishing Pier' },
    { key: 'swamp', ids: ['swamp'], label: 'Swamp' },
    { key: 'volcano', ids: ['volcano'], label: 'Volcano' },
    { key: 'arctic', ids: ['arctic'], label: 'Arctic' }
  ];
  var SPECIES_MISSING_GROUP_IDS = ['pier', 'swamp', 'volcano', 'arctic', 'halloween', 'christmas', 'shared', 'special'];

  /* ------------------------------------------------ fish inventory sheet ---- */

  // Read-only view of the game's own fish cache (Town Almanac > Inventory) plus the game-UI
  // bridge for aquarium moves and smart sell. No storage key, no snapshot cache: the sheet reads
  // the cache fresh on open and every 500 ms while open. Row count on the panel refreshes at
  // mount, when the sheet closes, and when the guard sees the game inventory dialog close.
  var invSheetOpen = false;
  var invJobBusy = false;
  var invJobCancel = false;
  /** @type {any} */
  var invProgress = null;
  var invGameOpen = false;
  var invGameSellOpen = false;
  var invLastGameOpen = false;
  /** @type {number | null} */
  var invRefreshTimer = null;
  var invRendered = 80;
  var invListKey = '';
  var invSig = '';
  var invStatus = { ok: false, reason: 'no-client', count: 0, skipped: 0, truncated: 0 };
  /** @type {any[]} */
  var invRows = [];
  /** @type {{ view: 'inventory' | 'aquarium', query: string, rarities: string[], qualities: string[], shinyOnly: boolean, shardsOnly: boolean, keptOnly: boolean, sort: string, dir: 'asc' | 'desc' }} */
  var invState = { view: 'inventory', query: '', rarities: [], qualities: [], shinyOnly: false, shardsOnly: false, keptOnly: false, sort: 'value', dir: 'desc' };
  var invOverrides = { allowEpic: false, allowShiny: false, allowShards: false, keepBest: true };
  /** @type {Record<string, boolean>} */
  var invSelection = {};
  /** @type {{ text: string, tone: string } | null} */
  var invBanner = null;
  /** @type {any} */
  var invReview = null;
  /** @type {any} */
  var invReturnFocus = null;
  var INV_PAGE = 80;
  var INV_CAP = 500;
  var INV_RARITY_LABELS = { Common: 'Common', Uncommon: 'Uncommon', Rare: 'Rare', Epic: 'Epic', Legendary: 'Legendary', Secret: 'Secret', Halloween: 'Halloween', Christmas: 'Christmas' };

  /** @param {any} el */
  function invGridVisible(el) {
    try {
      if (!el) return false;
      if (el.hidden === true) return false;
      var rects = typeof el.getClientRects === 'function' ? el.getClientRects() : null;
      if (rects && rects.length > 0) return true;
      return el.offsetWidth > 0 || el.offsetHeight > 0;
    } catch (e) { return false; }
  }

  function invReadSnapshot() {
    try {
      var Inv = window.AutoFishGameInventory;
      if (!Inv || typeof Inv.createReader !== 'function') return { ok: false, reason: 'no-client' };
      return Inv.createReader(window, document).read();
    } catch (e) { return { ok: false, reason: 'no-client' }; }
  }

  function invBridgeInfo() {
    try {
      var B = window.AutoFishGameInventoryBridge;
      if (!B || typeof B.findGameInventory !== 'function') return { open: false, sell: false };
      var dom = B.findGameInventory(document, invGridVisible);
      if (!dom) return { open: false, sell: false };
      return { open: true, sell: dom.mode === 'sell' };
    } catch (e) { return { open: false, sell: false }; }
  }

  function invRules() {
    var Inv = window.AutoFishGameInventory;
    if (Inv && typeof Inv.rulesFromOverrides === 'function') return Inv.rulesFromOverrides(invOverrides);
    return null;
  }

  function invRefreshData() {
    var Inv = window.AutoFishGameInventory;
    if (!Inv || typeof Inv.analyze !== 'function') {
      invStatus = { ok: false, reason: 'no-client', count: 0, skipped: 0, truncated: 0 };
      invRows = [];
      invSig = 'no-client';
      return;
    }
    var snap = invReadSnapshot();
    if (!snap || !snap.ok) {
      invStatus = { ok: false, reason: (snap && snap.reason) || 'no-client', count: 0, skipped: 0, truncated: 0 };
      invRows = [];
      invSig = 'err:' + invStatus.reason;
      return;
    }
    invStatus = { ok: true, reason: '', count: snap.fish.length, skipped: snap.skipped, truncated: snap.truncated };
    invRows = Inv.analyze(snap, invRules(), window.AutoFishLedger) || [];
    var inv = 0, aq = 0, sold = 0, disp = 0;
    for (var i = 0; i < invRows.length; i++) {
      var r = invRows[i];
      if (r.isSold) { sold += 1; continue; }
      if (r.isInAquarium) { aq += 1; if (r.onDisplay) disp += 1; } else inv += 1;
    }
    invSig = [String(snap.scope || ''), snap.fish.length, inv, aq, sold, disp, invRows.length ? invRows[invRows.length - 1].key : '', invStatus.skipped, invStatus.truncated].join('|');
  }

  /** Un-pruned rows for a view (unsold only). */
  function invViewRows(view) {
    var out = [];
    for (var i = 0; i < invRows.length; i++) {
      var r = invRows[i];
      if (!r || r.isSold) continue;
      if (!!r.isInAquarium !== (view === 'aquarium')) continue;
      out.push(r);
    }
    return out;
  }

  function invPruneSelection() {
    var keep = Object.create(null);
    var viewRows = invViewRows(invState.view);
    for (var i = 0; i < viewRows.length; i++) keep[viewRows[i].key] = true;
    var changed = false;
    var keys = Object.keys(invSelection);
    for (var k = 0; k < keys.length; k++) {
      if (!keep[keys[k]]) { delete invSelection[keys[k]]; changed = true; }
    }
    return changed;
  }

  /** Rows currently selected in the open view, in list order. */
  function invSelectedRows() {
    var out = [];
    var viewRows = invViewRows(invState.view);
    for (var i = 0; i < viewRows.length; i++) {
      if (invSelection[viewRows[i].key]) out.push(viewRows[i]);
    }
    return out;
  }

  function invFilteredRows() {
    var Inv = window.AutoFishGameInventory;
    if (!Inv || typeof Inv.filterRows !== 'function') return [];
    var list = Inv.filterRows(invRows, invState);
    return typeof Inv.sortRows === 'function' ? Inv.sortRows(list, invState.sort, invState.dir) : list;
  }

  function invRuleLine() {
    var parts = ['Top qualities', 'Epic+ event', 'Shiny', 'Shards', 'Best copy'];
    if (invOverrides.allowEpic) parts.push('Allow Epic');
    if (invOverrides.allowShiny) parts.push('Allow Shiny');
    if (invOverrides.allowShards) parts.push('Allow Shard fish');
    if (!invOverrides.keepBest) parts.push('No best-copy keep');
    return 'Rules: ' + parts.join(' · ');
  }

  function invWeightText(w) {
    if (typeof w !== 'number' || !isFinite(w) || w <= 0) return '—';
    return (Math.round(w * 100) / 100) + ' kg';
  }

  function invDateText(ms) {
    if (!(ms > 0)) return '—';
    try { return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' }); } catch (e) { return '—'; }
  }

  function invCoinsText(coins) {
    if (coins === null || coins === undefined || !isFinite(coins)) return '—';
    try { return coins.toLocaleString() + ' coins'; } catch (e) { return coins + ' coins'; }
  }

  function invCountText(n) {
    try { return Number(n).toLocaleString(); } catch (e) { return String(n); }
  }

  function invSetBanner(text, tone) {
    invBanner = text ? { text: String(text), tone: tone || '' } : null;
    invRenderBanner();
  }

  function invRenderBanner() {
    if (!ui || !ui.invBanner) return;
    if (!invBanner) { ui.invBanner.classList.add('hide'); ui.invBannerText.textContent = ''; return; }
    ui.invBanner.classList.remove('hide');
    ui.invBanner.classList.toggle('ok', invBanner.tone === 'success');
    ui.invBanner.classList.toggle('warn', invBanner.tone !== 'success');
    ui.invBannerText.textContent = invBanner.text;
    themeInvBanner();
  }

  function themeInvBanner() {
    if (!ui || !ui.invBanner) return;
    if (invBanner) ui.invBanner.setAttribute('role', invBanner.tone === 'success' ? 'status' : 'alert');
  }

  function invDebugState() {
    var selected = invSelectedRows();
    return {
      open: invSheetOpen, busy: invJobBusy, ok: invStatus.ok, reason: invStatus.reason, rows: invRows.length,
      view: invState.view, selected: selected.length, sellOpen: invGameSellOpen, gameOpen: invGameOpen,
      rendered: invRendered, banner: invBanner ? invBanner.text : '', progress: invProgressState(), lastJob: window.__panel ? window.__panel.lastInventoryJob || null : null
    };
  }

  function invProgressState() {
    if (!invProgress) return null;
    var p = invProgress.data;
    return {
      title: invProgressTitle(invProgress.kind),
      batchIndex: p && p.batchIndex ? p.batchIndex : 0,
      batchCount: p && p.batchCount ? p.batchCount : invProgress.batchCount,
      batchesDone: p && p.batchesDone ? p.batchesDone : 0,
      done: p && p.done ? p.done : 0,
      total: invProgress.total,
      coins: p && p.coins ? p.coins : 0,
      cancelling: invJobCancel
    };
  }

  function invCloseMenus() {
    if (!ui) return;
    ['invRarityMenu', 'invQualityMenu', 'invRulesPop'].forEach(function (name) {
      var node = ui[name];
      if (node) node.classList.add('hide');
    });
    if (ui.invRarityBtn) ui.invRarityBtn.setAttribute('aria-expanded', 'false');
    if (ui.invQualityBtn) ui.invQualityBtn.setAttribute('aria-expanded', 'false');
  }

  function invResetFilters() {
    invState.query = '';
    invState.rarities = [];
    invState.qualities = [];
    invState.shinyOnly = false;
    invState.shardsOnly = false;
    invState.keptOnly = false;
    if (ui && ui.invSearch) ui.invSearch.value = '';
  }

  function invUpdateChrome() {
    if (!ui || !ui.invSheet) return;
    var Inv = window.AutoFishGameInventory;
    var invCount = 0, aqCount = 0, onDisplay = 0, kept = 0;
    for (var i = 0; i < invRows.length; i++) {
      var r = invRows[i];
      if (r.isSold) continue;
      if (r.isInAquarium) { aqCount += 1; if (r.onDisplay) onDisplay += 1; }
      else { invCount += 1; if (r.protected) kept += 1; }
    }
    var plan = Inv && typeof Inv.smartSellPlan === 'function' && invStatus.ok ? Inv.smartSellPlan(invRows, invRules()) : { count: 0 };
    var summary = invCountText(invCount) + ' fish · ' + invCountText(aqCount) + ' in aquarium · ' + invCountText(onDisplay) +
      ' on display · ' + invCountText(kept) + ' kept by rules · ' + invCountText(plan.count) + ' sellable';
    if (ui.invSummary.textContent !== summary) ui.invSummary.textContent = summary;
    if (ui.invTabInv) {
      ui.invTabInv.textContent = 'Inventory ' + invCountText(invCount);
      ui.invTabAq.textContent = 'Aquarium ' + invCountText(aqCount);
      ui.invTabInv.setAttribute('aria-selected', invState.view === 'inventory' ? 'true' : 'false');
      ui.invTabAq.setAttribute('aria-selected', invState.view === 'aquarium' ? 'true' : 'false');
    }
    if (ui.invShinyBtn) ui.invShinyBtn.setAttribute('aria-pressed', invState.shinyOnly ? 'true' : 'false');
    if (ui.invShardsBtn) ui.invShardsBtn.setAttribute('aria-pressed', invState.shardsOnly ? 'true' : 'false');
    if (ui.invKeptBtn) ui.invKeptBtn.setAttribute('aria-pressed', invState.keptOnly ? 'true' : 'false');
    if (ui.invSortSel) ui.invSortSel.value = invState.sort;
    if (ui.invDirBtn) {
      ui.invDirBtn.textContent = invState.dir === 'desc' ? '↓' : '↑';
      ui.invDirBtn.title = 'Sort direction: ' + (invState.dir === 'desc' ? 'descending' : 'ascending');
    }
    if (ui.invRarityBtn) ui.invRarityBtn.textContent = 'Rarity' + (invState.rarities.length ? ' (' + invState.rarities.length + ')' : '') + ' ▾';
    if (ui.invQualityBtn) ui.invQualityBtn.textContent = 'Quality' + (invState.qualities.length ? ' (' + invState.qualities.length + ')' : '') + ' ▾';
    var line = invRuleLine();
    if (ui.invRulesLine.textContent !== line) ui.invRulesLine.textContent = line;
    // Footer
    var selected = invSelectedRows();
    var n = selected.length, coins = 0, shards = 0, unknown = false;
    for (var s = 0; s < selected.length; s++) {
      if (selected[s].coins === null || selected[s].coins === undefined) unknown = true; else coins += selected[s].coins;
      shards += selected[s].shards || 0;
    }
    if (ui.invSelText) {
      ui.invSelText.textContent = 'Selected: ' + invCountText(n) + ' fish' + (n && !unknown ? ' · ' + invCountText(coins) + ' coins' : '');
    }
    var view = invState.view;
    if (ui.invMoveBtn) {
      ui.invMoveBtn.textContent = view === 'aquarium' ? ('Move ' + n + ' to inventory') : ('Move ' + n + ' to aquarium');
      ui.invMoveBtn.disabled = invJobBusy || n === 0 || invGameSellOpen;
    }
    if (ui.invSellBtn) {
      ui.invSellBtn.classList.toggle('hide', view === 'aquarium');
      ui.invSellBtn.textContent = 'Sell ' + n + ' selected…';
      ui.invSellBtn.disabled = invJobBusy || n === 0 || !invGameSellOpen;
    }
    var hint = '';
    if (invJobBusy) hint = 'Working in the game…';
    else if (invGameSellOpen) hint = 'Close the sell screen to move fish';
    if (view === 'inventory' && !invGameSellOpen) {
      hint += (hint ? ' · ' : '') + "Open Marlin's Fish Shack sell screen first, then reopen this window";
    }
    if (ui.invHint) {
      if (ui.invHint.textContent !== hint) ui.invHint.textContent = hint;
      ui.invHint.classList.toggle('hide', !hint);
    }
  }

  function invRenderRows(reset) {
    if (!ui || !ui.invList) return;
    var Inv = window.AutoFishGameInventory;
    var viewRows = invViewRows(invState.view);
    var filtered = invFilteredRows();
    var rulesKey = [invOverrides.allowEpic ? 1 : 0, invOverrides.allowShiny ? 1 : 0, invOverrides.allowShards ? 1 : 0, invOverrides.keepBest ? 1 : 0].join('');
    var key = [invSig, invState.view, invState.query, invState.rarities.join(','), invState.qualities.join(','), invState.shinyOnly ? 1 : 0, invState.shardsOnly ? 1 : 0, invState.keptOnly ? 1 : 0, invState.sort, invState.dir, rulesKey].join('|');
    var list = ui.invList;
    var prevScroll = 0;
    try { prevScroll = list.scrollTop || 0; } catch (e) {}
    if (key !== invListKey) { invListKey = key; invRendered = INV_PAGE; reset = true; }
    if (reset) { try { list.scrollTop = 0; } catch (e) {} }
    var total = filtered.length;
    var page = filtered.slice(0, invRendered);
    while (list.firstChild) list.removeChild(list.firstChild);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < page.length; i++) frag.appendChild(invBuildRow(page[i]));
    list.appendChild(frag);
    if (!reset) { try { list.scrollTop = prevScroll; } catch (e) {} }
    if (ui.invListHead) ui.invListHead.classList.toggle('hide', total === 0);
    if (ui.invMore) {
      if (total > invRendered) {
        ui.invMore.classList.remove('hide');
        if (invRendered >= INV_CAP) ui.invMore.textContent = invCountText(total - invRendered) + ' more — use search or filters to narrow the list';
        else ui.invMore.textContent = 'Show ' + Math.min(INV_PAGE, total - invRendered) + ' more';
      } else {
        ui.invMore.classList.add('hide');
        ui.invMore.textContent = '';
      }
    }
    // Select-visible checkbox state (visible unprotected rows only).
    if (ui.invSelectVisible) {
      var vis = 0, sel = 0;
      for (var v = 0; v < page.length; v++) {
        if (page[v].protected) continue;
        vis += 1;
        if (invSelection[page[v].key]) sel += 1;
      }
      ui.invSelectVisible.disabled = vis === 0;
      ui.invSelectVisible.checked = vis > 0 && sel === vis;
      ui.invSelectVisible.indeterminate = sel > 0 && sel < vis;
    }
    // Empty / error state.
    /** @type {any} */
    var empty = null;
    if (!invStatus.ok) {
      empty = invEmptyCopy(invStatus.reason);
    } else if (viewRows.length === 0) {
      empty = { text: invRows.length === 0 ? 'No fish yet.' : (invState.view === 'aquarium' ? 'No fish in the aquarium.' : 'No fish in the inventory.'), action: null };
    } else if (total === 0) {
      empty = { text: 'No fish match these filters.', action: 'filters' };
    }
    if (ui.invEmpty) {
      if (!empty) {
        ui.invEmpty.classList.add('hide');
        ui.invEmptyBtn.classList.add('hide');
      } else {
        ui.invEmpty.classList.remove('hide');
        ui.invEmptyText.textContent = empty.text;
        var action = empty.action;
        if (!action && !invStatus.ok && (invStatus.reason === 'no-inventory' || invStatus.reason === 'no-client')) action = 'check';
        if (!action) { ui.invEmptyBtn.classList.add('hide'); }
        else {
          ui.invEmptyBtn.classList.remove('hide');
          if (action === 'filters') {
            ui.invEmptyBtn.textContent = 'Clear filters';
            ui.invEmptyBtn.onclick = function () { invResetFilters(); invSyncControls(); invRender(true); };
          } else {
            ui.invEmptyBtn.textContent = 'Check again';
            ui.invEmptyBtn.onclick = function () { invTick(); };
          }
        }
        if (empty && ui.invOpenGameBtn) {
          var showOpen = !invStatus.ok && (invStatus.reason === 'no-inventory' || invStatus.reason === 'no-client') && !!window.AutoFishGameInventoryBridge;
          ui.invOpenGameBtn.classList.toggle('hide', !showOpen);
        }
      }
    }
    invUpdateChrome();
  }

  function invEmptyCopy(reason) {
    if (reason === 'no-inventory') return { text: "No fish loaded yet. Open the game's Fishing Inventory once (press I in the game). AutoFish reads it from the game and does not fetch anything.", action: 'check' };
    if (reason === 'account-conflict') return { text: 'Inventory data belongs to more than one account and was not shown.', action: 'check' };
    if (reason === 'malformed') return { text: 'The game inventory data is unreadable. Reload the game and try again.', action: 'check' };
    if (reason === 'no-client') return { text: 'Waiting for the game page to finish loading.', action: 'check' };
    return { text: 'The game inventory is not ready yet. Try again in a moment.', action: 'check' };
  }

  function invBuildRow(row) {
    var li = el('li', 'inv-row' + (row.protected ? ' kept' : '') + (invSelection[row.key] ? ' on' : ''));
    li.dataset.key = row.key;
    var input = /** @type {HTMLInputElement} */ (el('input', 'inv-check'));
    input.type = 'checkbox';
    input.checked = !!invSelection[row.key];
    input.setAttribute('aria-label', 'Select ' + row.name + (row.isShiny ? ' (Shiny)' : ''));
    input.addEventListener('change', function () { invToggleKey(row.key, li, input); });
    li.appendChild(input);
    var sprite = el('span', 'inv-sprite', '🐟');
    sprite.setAttribute('aria-hidden', 'true');
    li.appendChild(sprite);
    var main = el('div', 'inv-main');
    var nameLine = el('div', 'inv-name-line');
    nameLine.appendChild(el('span', 'inv-name', row.name));
    if (row.isShiny) nameLine.appendChild(el('span', 'inv-badge shiny', 'Shiny'));
    if (row.shards > 0) nameLine.appendChild(el('span', 'inv-badge', '★ ' + row.shards));
    if (row.isInAquarium && row.onDisplay) nameLine.appendChild(el('span', 'inv-badge disp', '★ On display'));
    if (row.isInAquarium && !row.onDisplay) nameLine.appendChild(el('span', 'inv-badge', 'Not on display'));
    if (row.protected) {
      var keptBadge = el('span', 'inv-badge kept', 'Kept');
      keptBadge.title = row.reasonsText.join(' · ');
      nameLine.appendChild(keptBadge);
    }
    main.appendChild(nameLine);
    var meta = el('div', 'inv-meta');
    meta.appendChild(el('span', 'inv-m-rarity', row.rarity || 'Unknown'));
    if (row.rarity && TIER_COLORS[row.rarity]) meta.lastChild.style.color = TIER_COLORS[row.rarity];
    meta.appendChild(el('span', 'inv-m-quality', row.quality));
    meta.appendChild(el('span', 'inv-m-weight', invWeightText(row.weight)));
    meta.appendChild(el('span', 'inv-m-coins', invCoinsText(row.coins)));
    meta.appendChild(el('span', 'inv-m-date', invDateText(row.createdAt)));
    main.appendChild(meta);
    li.appendChild(main);
    li.addEventListener('click', function (e) {
      var t = /** @type {any} */ (e.target);
      if (t && t.tagName === 'INPUT') return;
      invToggleKey(row.key, li, input);
    });
    invResolveSprite(sprite, row);
    return li;
  }

  function invResolveSprite(sprite, row) {
    try {
      if (typeof resolveTrophySprite !== 'function') return;
      Promise.resolve(resolveTrophySprite({ species: row.name, shiny: row.isShiny })).then(function (url) {
        if (!url || !sprite.isConnected) return;
        var img = document.createElement('img');
        img.className = 'trophy-sprite inv-sprite-img';
        img.alt = '';
        img.src = url;
        sprite.textContent = '';
        sprite.appendChild(img);
      }).catch(function () { /* placeholder glyph stays */ });
    } catch (e) { /* placeholder glyph stays */ }
  }

  function invToggleKey(key, li, input) {
    if (invSelection[key]) delete invSelection[key]; else invSelection[key] = true;
    var on = !!invSelection[key];
    if (input) input.checked = on;
    if (li) li.classList.toggle('on', on);
    invUpdateChrome();
    invUpdateSelectVisible();
  }

  function invUpdateSelectVisible() {
    if (!ui || !ui.invSelectVisible) return;
    var page = invFilteredRows().slice(0, invRendered);
    var vis = 0, sel = 0;
    for (var v = 0; v < page.length; v++) {
      if (page[v].protected) continue;
      vis += 1;
      if (invSelection[page[v].key]) sel += 1;
    }
    ui.invSelectVisible.disabled = vis === 0;
    ui.invSelectVisible.checked = vis > 0 && sel === vis;
    ui.invSelectVisible.indeterminate = sel > 0 && sel < vis;
  }

  function invSyncControls() {
    if (!ui) return;
    if (ui.invSearch) ui.invSearch.value = invState.query;
  }

  function invRender(reset) {
    if (!ui || !ui.invSheet) return;
    invRenderBanner();
    invRenderRows(reset === true);
  }

  function invSetView(view) {
    /** @type {'inventory' | 'aquarium'} */
    var next = view === 'aquarium' ? 'aquarium' : 'inventory';
    if (invState.view === next) return;
    invState.view = next;
    invPruneSelection();
    invCloseMenus();
    invRender(true);
  }

  function invTick() {
    if (!invSheetOpen) return;
    var info = invBridgeInfo();
    var prevSell = invGameSellOpen, prevOpen = invGameOpen;
    invGameOpen = info.open; invGameSellOpen = info.sell;
    var prevSig = invSig;
    invRefreshData();
    var pruned = invPruneSelection();
    if (!invStatus.ok || invSig !== prevSig || prevSell !== invGameSellOpen || prevOpen !== invGameOpen || pruned) invRender(false);
    else invUpdateChrome();
  }

  function invOpenSheet() {
    if (!ui || !ui.invSheet || invSheetOpen) return;
    invSheetOpen = true;
    invReturnFocus = (root && root.activeElement) || document.activeElement;
    invBanner = null;
    invReview = null;
    invCloseProgress();
    invJobCancel = false;
    invCloseMenus();
    invState.view = 'inventory';
    invResetFilters();
    invSyncControls();
    invListKey = '';
    invRendered = INV_PAGE;
    ui.invSheet.classList.remove('hide');
    ui.invRowBtn.setAttribute('aria-expanded', 'true');
    var info = invBridgeInfo();
    invGameOpen = info.open; invGameSellOpen = info.sell;
    invRefreshData();
    invPruneSelection();
    invRender(true);
    try { ui.invSheet.focus(); } catch (e) {}
    if (invRefreshTimer) clearInterval(invRefreshTimer);
    invRefreshTimer = setInterval(invTick, 500);
  }

  function invCloseSheet() {
    if (!invSheetOpen || invJobBusy) return;
    invCloseReview();
    invSheetOpen = false;
    invCloseMenus();
    if (invRefreshTimer) { clearInterval(invRefreshTimer); invRefreshTimer = null; }
    invSelection = {};
    invReview = null;
    if (ui && ui.invSheet) ui.invSheet.classList.add('hide');
    if (ui && ui.invRowBtn) {
      ui.invRowBtn.setAttribute('aria-expanded', 'false');
      try { ui.invRowBtn.focus(); } catch (e) {}
    }
    invRefreshCount();
  }

  /** Panel row count (closed sheet): read-only, one cache pass, no timer. */
  function invRefreshCount() {
    if (!ui || !ui.invRowCount) return;
    try {
      invRefreshData();
      var inv = 0, aq = 0;
      for (var i = 0; i < invRows.length; i++) {
        if (invRows[i].isSold) continue;
        if (invRows[i].isInAquarium) aq += 1; else inv += 1;
      }
      var text = invStatus.ok ? (invCountText(inv) + ' fish · ' + invCountText(aq) + ' in aquarium') : 'Open game inventory';
      if (ui.invRowCount.textContent !== text) ui.invRowCount.textContent = text;
      ui.invRowBtn.title = 'view the fish in your game inventory and aquarium, filter, sort, search, and plan aquarium moves and smart sells';
    } catch (e) { /* leave the last count */ }
  }

  function invOpenReview(kind) {
    if (invJobBusy) return;
    var selected = invSelectedRows();
    if (!selected.length) return;
    invCloseMenus();
    invCloseReview();
    if (!ui || !ui.invReviewHost) return;
    var keys = selected.map(function (r) { return r.key; });
    var overlay = el('div', 'inv-review');
    var card = el('div', 'inv-review-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.tabIndex = -1;
    var titleText = '', bodyNodes = [];
    /** @type {any} */
    var confirmBtn = null;
    /** @type {HTMLInputElement | null} */
    var shinyTick = null;
    var confirmLabel = '';
    var bridgeMax = window.AutoFishGameInventoryBridge && typeof window.AutoFishGameInventoryBridge.MAX_JOB_IDS === 'number' ? window.AutoFishGameInventoryBridge.MAX_JOB_IDS : 0;
    var batchNote = bridgeMax > 0 && selected.length > bridgeMax
      ? 'Runs in ' + Math.ceil(selected.length / bridgeMax) + ' batches of up to ' + bridgeMax + ' fish. You can watch progress and cancel between batches. AutoFish stops if a batch does not complete.'
      : '';
    if (kind === 'move-in' || kind === 'move-back') {
      var toAquarium = kind === 'move-in';
      var n = selected.length;
      titleText = 'Move ' + n + (n === 1 ? ' fish ' : ' fish ') + (toAquarium ? 'to aquarium?' : 'to inventory?');
      var Inv = window.AutoFishGameInventory;
      var viewRows = invViewRows(invState.view);
      var aqBefore = 0, dispBefore = 0;
      for (var a = 0; a < invRows.length; a++) {
        if (invRows[a].isSold || !invRows[a].isInAquarium) continue;
        aqBefore += 1;
        if (invRows[a].onDisplay) dispBefore += 1;
      }
      var simLine = '';
      if (toAquarium) {
        // Simulate the resulting aquarium set with the selected fish moved in.
        var afterKeys = Object.create(null);
        var aqFish = [];
        for (var b = 0; b < invRows.length; b++) {
          var rb = invRows[b];
          if (rb.isSold) continue;
          if (rb.isInAquarium) { aqFish.push(rb); afterKeys[rb.key] = true; }
        }
        for (var c = 0; c < selected.length; c++) { aqFish.push(selected[c]); afterKeys[selected[c].key] = true; }
        var top = Inv && typeof Inv.aquariumDisplayIds === 'function' ? Inv.aquariumDisplayIds(aqFish.map(function (x) { return { id: x.id, name: x.name, weight: x.weight, isShiny: x.isShiny, isInAquarium: true, isSold: false, createdAt: x.createdAt, shardsSellPrice: x.shardsSellPrice }; }), window.AutoFishLedger) : [];
        var topKeys = Object.create(null);
        for (var t = 0; t < top.length; t++) topKeys[top[t]] = true;
        var newOnDisplay = 0;
        for (var d = 0; d < selected.length; d++) if (topKeys[selected[d].key]) newOnDisplay += 1;
        var below = selected.length - newOnDisplay;
        simLine = 'Aquarium: ' + invCountText(aqBefore) + ' → ' + invCountText(aqBefore + selected.length) +
          ' · On display: ' + invCountText(Math.min(50, aqBefore + selected.length)) + '/50 (+' + newOnDisplay + ' new, ' + below + ' below the cut)';
      } else {
        var afterAq = Math.max(0, aqBefore - selected.length);
        var afterDisp = Math.max(0, Math.min(dispBefore, Math.min(50, afterAq)));
        simLine = 'Aquarium: ' + invCountText(aqBefore) + ' → ' + invCountText(afterAq) + ' · On display: ' + invCountText(dispBefore) + ' → ' + invCountText(afterDisp);
      }
      bodyNodes.push(el('p', 'inv-review-line', simLine));
      var moveList = el('ul', 'inv-review-list');
      var show = Math.min(10, selected.length);
      for (var m = 0; m < show; m++) moveList.appendChild(el('li', '', selected[m].name + (selected[m].isShiny ? ' (Shiny)' : '') + ' · ' + invWeightText(selected[m].weight) + (selected[m].protected ? ' · Kept (' + selected[m].reasonsText.join(', ') + ')' : '')));
      if (selected.length > show) moveList.appendChild(el('li', 'inv-review-more', 'and ' + (selected.length - show) + ' more'));
      bodyNodes.push(moveList);
      if (batchNote) bodyNodes.push(el('p', 'inv-review-note', batchNote));
      confirmLabel = 'Move ' + n + ' fish in game';
    } else {
      var totalCoins = 0, totalShards = 0, unknownCoins = false, shinyCount = 0;
      /** @type {any[]} */
      var protectedPicked = [];
      for (var q = 0; q < selected.length; q++) {
        if (selected[q].protected) protectedPicked.push(selected[q]);
        if (selected[q].isShiny) shinyCount += 1;
        if (selected[q].coins === null || selected[q].coins === undefined) unknownCoins = true; else totalCoins += selected[q].coins;
        totalShards += selected[q].shards || 0;
      }
      titleText = 'Sell ' + selected.length + ' fish for about ' + invCountText(totalCoins) + ' coins?';
      if (totalShards > 0) bodyNodes.push(el('p', 'inv-review-line', 'Includes ' + invCountText(totalShards) + ' Star Shards.'));
      var sellList = el('ul', 'inv-review-list');
      var cap = Math.min(40, selected.length);
      for (var x = 0; x < cap; x++) {
        var sr = selected[x];
        sellList.appendChild(el('li', '', sr.name + (sr.isShiny ? ' (Shiny)' : '') + ' · ' + (sr.rarity || 'Unknown') + ' · ' + sr.quality + ' · ' + invWeightText(sr.weight) + ' · ' + invCoinsText(sr.coins) + (sr.shards > 0 ? ' · ★ ' + sr.shards : '')));
      }
      if (selected.length > cap) sellList.appendChild(el('li', 'inv-review-more', 'and ' + (selected.length - cap) + ' more'));
      bodyNodes.push(sellList);
      if (protectedPicked.length) {
        bodyNodes.push(el('p', 'inv-review-line warn', 'Includes ' + protectedPicked.length + ' protected fish you selected: ' + protectedPicked.slice(0, 5).map(function (r) { return r.name + ' (' + r.reasonsText.join(', ') + ')'; }).join(', ') + (protectedPicked.length > 5 ? ', …' : '')));
      }
      if (shinyCount > 0) {
        var warn = el('p', 'inv-review-line warn', 'Warning: ' + shinyCount + ' Shiny fish ' + (shinyCount === 1 ? 'is' : 'are') + ' included.');
        bodyNodes.push(warn);
        var tickWrap = el('label', 'inv-review-tick');
        shinyTick = /** @type {HTMLInputElement} */ (el('input'));
        shinyTick.type = 'checkbox';
        tickWrap.appendChild(shinyTick);
        tickWrap.appendChild(document.createTextNode('I understand ' + shinyCount + ' Shiny fish ' + (shinyCount === 1 ? 'is' : 'are') + ' included'));
        bodyNodes.push(tickWrap);
      }
      if (unknownCoins) bodyNodes.push(el('p', 'inv-review-line warn', 'A selected fish has an unknown value, so AutoFish will not sell it.'));
      if (batchNote) bodyNodes.push(el('p', 'inv-review-note', batchNote));
      bodyNodes.push(el('p', 'inv-review-note', 'Estimated total. The game shows the final total before selling.'));
      confirmLabel = 'Sell ' + selected.length + ' fish in game';
    }
    var head = el('div', 'inv-review-head');
    head.appendChild(el('div', 'inv-review-title', titleText));
    card.appendChild(head);
    for (var bn = 0; bn < bodyNodes.length; bn++) card.appendChild(bodyNodes[bn]);
    var acts = el('div', 'inv-review-acts');
    var cancelBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-cancel', 'Cancel'));
    cancelBtn.type = 'button';
    confirmBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-confirm', confirmLabel));
    confirmBtn.type = 'button';
    var syncConfirm = function () {
      if (!confirmBtn) return;
      var blocked = kind === 'sell' && unknownCoins;
      if (kind === 'sell' && shinyTick) blocked = blocked || !shinyTick.checked;
      confirmBtn.disabled = !!blocked || invJobBusy;
    };
    if (shinyTick) shinyTick.addEventListener('change', syncConfirm);
    syncConfirm();
    cancelBtn.addEventListener('click', function () { invCloseReview(); });
    confirmBtn.addEventListener('click', function () {
      if (confirmBtn.disabled) return;
      var jobKeys = keys.slice();
      var meta = { kind: kind, coins: 0, shards: 0 };
      if (kind === 'sell') {
        for (var i = 0; i < selected.length; i++) { meta.coins += selected[i].coins || 0; meta.shards += selected[i].shards || 0; }
      }
      invCloseReview();
      invRunJob(kind, jobKeys, meta);
    });
    acts.append(cancelBtn, confirmBtn);
    card.appendChild(acts);
    overlay.appendChild(card);
    ui.invReviewHost.appendChild(overlay);
    invReview = { kind: kind, keys: keys, el: overlay, card: card, confirm: confirmBtn, cancel: cancelBtn };
    try { card.focus(); } catch (e) {}
  }

  function invCloseReview() {
    if (!invReview) return;
    try { if (invReview.el && invReview.el.parentNode) invReview.el.parentNode.removeChild(invReview.el); } catch (e) {}
    invReview = null;
  }

  function invProgressTitle(kind) {
    if (kind === 'sell') return 'Selling fish…';
    return kind === 'move-in' ? 'Moving fish to the aquarium…' : 'Moving fish back to inventory…';
  }

  function invShowProgress(kind, total, batchCount) {
    if (!ui || !ui.invReviewHost) return;
    invCloseProgress();
    var overlay = el('div', 'inv-review');
    var card = el('div', 'inv-progress-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'AutoFish action progress');
    card.tabIndex = -1;
    var title = el('div', 'inv-progress-title', invProgressTitle(kind));
    var line = el('p', 'inv-progress-line', '');
    line.setAttribute('role', 'status');
    line.setAttribute('aria-live', 'polite');
    var track = el('div', 'inv-progress-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(total));
    track.setAttribute('aria-valuenow', '0');
    var bar = el('div', 'inv-progress-bar');
    track.appendChild(bar);
    var note = el('p', 'inv-progress-note', '');
    var acts = el('div', 'inv-progress-acts');
    var cancelBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-cancel', 'Cancel'));
    cancelBtn.type = 'button';
    cancelBtn.title = 'Stops before the next batch. AutoFish finishes the batch already running.';
    cancelBtn.addEventListener('click', invCancelJob);
    acts.appendChild(cancelBtn);
    card.append(title, line, track, note, acts);
    overlay.appendChild(card);
    ui.invReviewHost.appendChild(overlay);
    invProgress = { kind: kind, el: overlay, card: card, line: line, track: track, bar: bar, note: note, cancel: cancelBtn, total: total, batchCount: batchCount, data: null };
    invRenderProgress();
    try { card.focus(); } catch (e) {}
  }

  function invRenderProgress() {
    if (!invProgress) return;
    var p = invProgress.data;
    var kind = invProgress.kind;
    var total = invProgress.total;
    var batchCount = (p && p.batchCount) || invProgress.batchCount;
    var done = p && p.done ? p.done : 0;
    var coins = p && p.coins ? p.coins : 0;
    var batchesDone = p && p.batchesDone ? p.batchesDone : 0;
    var text;
    if (!p || !p.batchIndex) {
      text = 'Starting batch 1 of ' + invCountText(batchCount) + ' · 0 of ' + invCountText(total) + ' fish';
    } else {
      text = (kind === 'sell' ? 'Sold ' : 'Moved ') + invCountText(done) + ' of ' + invCountText(total) + ' fish · ' +
        invCountText(batchesDone) + ' of ' + invCountText(batchCount) + ' batches done' +
        (kind === 'sell' ? ' · ' + invCountText(coins) + ' coins' : '');
    }
    if (invProgress.line.textContent !== text) invProgress.line.textContent = text;
    var pct = total > 0 ? Math.max(0, Math.min(100, Math.round(done / total * 100))) : 0;
    invProgress.bar.style.transform = 'scaleX(' + (pct / 100) + ')';
    invProgress.track.setAttribute('aria-valuenow', String(done));
    var cancelling = invJobCancel;
    invProgress.cancel.disabled = cancelling;
    var label = cancelling ? 'Cancelling after this batch…' : 'Cancel';
    if (invProgress.cancel.textContent !== label) invProgress.cancel.textContent = label;
    var note = cancelling
      ? 'AutoFish finishes the batch already running, then stops. Fish already ' + (kind === 'sell' ? 'sold' : 'moved') + ' stay that way.'
      : 'AutoFish checks every batch in the game. Keep this window and the game tab open.';
    if (invProgress.note.textContent !== note) invProgress.note.textContent = note;
  }

  function invCancelJob() {
    if (!invProgress || invJobCancel) return;
    invJobCancel = true;
    invRenderProgress();
    try { if (invProgress && invProgress.card && typeof invProgress.card.focus === 'function') invProgress.card.focus(); } catch (e) {}
  }

  function invCloseProgress() {
    if (!invProgress) return;
    try { if (invProgress.el && invProgress.el.parentNode) invProgress.el.parentNode.removeChild(invProgress.el); } catch (e) {}
    invProgress = null;
  }

  async function invRunJob(kind, ids, meta) {
    if (invJobBusy || !ids || !ids.length) return;
    var B = window.AutoFishGameInventoryBridge;
    if (!B || typeof B.apply !== 'function') { invSetBanner('AutoFish could not complete the game action.', 'warn'); return; }
    if (document.visibilityState === 'hidden') { invSetBanner(B.ABORT_COPY['hidden-tab'], 'warn'); return; }
    var active = /** @type {any} */ ((root && root.activeElement) || document.activeElement);
    var typing = false;
    if (active && active !== document.body) {
      var tag = String(active.tagName || '').toUpperCase();
      typing = !!active.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    }
    if (typing) { invSetBanner(B.ABORT_COPY['typing-focus'], 'warn'); return; }
    invJobBusy = true;
    invJobCancel = false;
    invCloseMenus();
    invCloseProgress();
    invBanner = null;
    invRenderBanner();
    invUpdateChrome();
    var bridgeMax = B && typeof B.MAX_JOB_IDS === 'number' && B.MAX_JOB_IDS > 0 ? B.MAX_JOB_IDS : 500;
    var batchedRun = typeof B.applyBatched === 'function' && ids.length > bridgeMax;
    if (batchedRun) invShowProgress(kind, ids.length, Math.ceil(ids.length / bridgeMax));
    else if (ui && ui.invSheet) ui.invSheet.classList.add('hide');
    /** @type {any} */
    var res = null;
    var runJob = typeof B.applyBatched === 'function' ? B.applyBatched : B.apply;
    try {
      res = await runJob({ kind: kind, ids: ids }, {
        read: invReadSnapshot,
        doc: document,
        win: window,
        inventory: window.AutoFishGameInventory,
        ledger: window.AutoFishLedger,
        shouldCancel: function () { return invJobCancel; },
        onProgress: function (p) {
          if (!invProgress) return;
          invProgress.data = p;
          invRenderProgress();
        }
      });
    } catch (e) {
      res = { status: 'failed', code: 'error', message: B.ABORT_COPY.error, doneIds: [], failedIds: ids.slice(), opened: false, rateLimited: false };
    }
    invJobBusy = false;
    invJobCancel = false;
    invCloseProgress();
    if (window.__panel) window.__panel.lastInventoryJob = res;
    var text = invJobBannerText(kind, ids, meta || {}, res);
    var tone = res && res.status === 'done' ? 'success' : 'warn';
    invBanner = { text: text, tone: tone };
    invRefreshData();
    invPruneSelection();
    if (ui && ui.invSheet) ui.invSheet.classList.remove('hide');
    invListKey = invListKey + ''; // data changed: keep the current view but drop paging key below
    invListKey = '';
    invRendered = Math.max(INV_PAGE, Math.min(invRendered, INV_CAP));
    invRender(true);
    invRefreshCount();
    try { if (ui && ui.invSheet) ui.invSheet.focus(); } catch (e) {}
  }

  function invJobBannerText(kind, ids, meta, res) {
    var n = ids.length;
    var B = window.AutoFishGameInventoryBridge;
    var done = res && res.doneIds ? res.doneIds.length : 0;
    var failed = res && res.failedIds ? res.failedIds.length : 0;
    var copy = (res && res.code && B && B.ABORT_COPY && B.ABORT_COPY[res.code]) || (res && res.message) || 'AutoFish could not complete the game action.';
    if (!res) return 'AutoFish could not complete the game action.';
    var target = kind === 'move-in' ? 'to the aquarium' : kind === 'move-back' ? 'back to inventory' : '';
    if (res.status === 'done') {
      if (kind === 'sell') return 'Sold ' + n + ' fish for ' + invCountText(meta.coins || 0) + ' coins.' + (meta.shards ? ' Includes ' + invCountText(meta.shards) + ' Star Shards.' : '');
      return 'Moved ' + n + ' fish ' + target + '.';
    }
    if (res.status === 'partial') {
      var part = kind === 'sell'
        ? 'Sold ' + done + ' of ' + n + ' fish. ' + failed + ' did not sell.'
        : 'Moved ' + done + ' of ' + n + ' fish ' + target + '. ' + failed + ' did not move.';
      var stop = res.lastErrorCode && B && B.BATCH_STOP_COPY && B.BATCH_STOP_COPY[res.lastErrorCode];
      if (!stop && res.rateLimited && B && B.ABORT_COPY) stop = B.ABORT_COPY['rate-limited'];
      return part + (stop ? ' ' + stop : '');
    }
    if (res.status === 'aborted' || res.code === 'sell-screen-open' || res.code === 'sell-screen-closed' || res.code === 'dialog-open-failed' || res.code === 'list-mismatch' || res.code === 'unexpected-selection' || res.code === 'selection-failed' || res.code === 'label-mismatch' || res.code === 'price-mismatch' || res.code === 'unknown-value' || res.code === 'button-disabled' || res.code === 'hidden-tab' || res.code === 'typing-focus') {
      return copy;
    }
    if (kind === 'sell' && res.code === 'failed') return 'The sale did not complete. No fish were marked sold.';
    return copy;
  }

  async function invOpenGameInventoryFromSheet() {
    var B = window.AutoFishGameInventoryBridge;
    if (!B || typeof B.openGameInventory !== 'function') return;
    try {
      var got = await B.openGameInventory({ win: window, doc: document });
      if (!got || !got.present) invSetBanner(B.ABORT_COPY['dialog-open-failed'], 'warn');
    } catch (e) { invSetBanner(B.ABORT_COPY['dialog-open-failed'], 'warn'); }
    invTick();
  }

  function invHandleKey(e) {
    if (!invSheetOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (invProgress) return;
      if (invReview) { invCloseReview(); return; }
      var menuOpen = false;
      if (ui) {
        ['invRarityMenu', 'invQualityMenu', 'invRulesPop'].forEach(function (name) { if (ui[name] && !ui[name].classList.contains('hide')) menuOpen = true; });
      }
      if (menuOpen) { invCloseMenus(); return; }
      invCloseSheet();
      return;
    }
    if (e.key === 'Tab') {
      var scope = invProgress ? invProgress.card : invReview ? invReview.card : (ui && ui.invPanel);
      if (!scope) return;
      var nodes = Array.prototype.filter.call(
        scope.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]'),
        function (b) {
          if (
            b.classList.contains('hide')) return false;
          var p = b.parentNode;
          while (p && p !== scope) {
            if (p.classList && p.classList.contains('hide')) return false;
            p = p.parentNode;
          }
          return b.offsetParent !== null;
        }
      );
      if (!nodes.length) { e.preventDefault(); try { scope.focus(); } catch (err) {} return; }
      var first = nodes[0], last = nodes[nodes.length - 1];
      var act = (root && root.activeElement) || document.activeElement;
      if (e.shiftKey && (act === first || !scope.contains(act))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (act === last || !scope.contains(act))) { e.preventDefault(); first.focus(); }
    }
  }

  function build() {
    ui = {};
    resetDiagMemo();
    accordionSections = [];
    host = document.createElement('div');
    host.id = 'autofish-panel';
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;';
    root = host.attachShadow({ mode: 'closed' });

    var style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);


    var wrap = el('div', 'wrap');
    var card = el('div', 'card');

    var head = el('div', 'head');
    var dot = el('div', 'dot');
    var title = el('div', 'title', 'AutoFish');
    var ver = el('a', 'ver');
    ver.target = '_blank';
    ver.rel = 'noopener noreferrer';
    ver.tabIndex = -1;
    ver.setAttribute('aria-disabled', 'true');
    ver.title = 'build ' + ((fish() && fish().version) || 'unknown');
    var verIcon = uiIcon('download', 'sm');
    var verLabel = el('span', 'ver-label', versionLabel());
    ver.append(verIcon, verLabel);
    var chip = el('div', 'chip', 'idle');
    var min = el('button', 'icon');
    min.type = 'button';
    min.appendChild(uiIcon('remove', 'sm'));
    min.title = 'collapse';
    min.setAttribute('aria-label', 'Collapse AutoFish panel');
    head.append(dot, title, ver, chip, min);

    var body = el('div', 'body');

    // Two tiers. A running session asks one question at a glance - is it working, and how much
    // budget is left - so the counters, the ledger and the Start/Pause pair stay on the surface,
    // while everything decided once (lengths, guards, profile, frame report) folds away below.
    var setSec = section('Session & guards', 'tune');
    var diagSec = section('Diagnostics', 'monitor_heart');
    // D1: read-only mission awareness. Collapsed by default like every tier-2 fold; the
    // reader never clicks anything in the game (HARD-2) and never claims (D2 stays out).
    var missionsSec = section('Missions', 'flag');
    ui.missionsRows = el('div', 'missions-body');
    missionsSec.body.appendChild(ui.missionsRows);

    setSec.body.appendChild(el('div', 'subhead', 'Schedule'));

    var modeRow = el('div', 'row');
    var modeLabel = el('div', 'label', 'Mode');
    var modeToggle = el('button', 'icon mode');
    modeToggle.type = 'button';
    modeToggle.title = 'Flow: fish nonstop until Stop · Timed: bounded by session, cooldown and daily cap';
    modeToggle.setAttribute('aria-label', 'Mode: Timed. Switch to Flow.');
    modeToggle.setAttribute('aria-pressed', 'false');
    // The mode control is a word in a static glass pill: no wave, no gradient, no motion.
    var modeName = el('span', 'mode-name', 'Timed');
    wireSpecular(modeToggle);
    modeToggle.append(modeName);
    modeRow.append(modeLabel, modeToggle);
    setSec.body.appendChild(modeRow);

    var timedWrap = el('div', 'timedgrp');
    timedWrap.append(
      stepperRow('Session', 'dur'),
      stepperRow('Cooldown', 'cool'),
      stepperRow('Daily time cap', 'cap')
    );

    // clock window
    var winRow = el('div', 'row');
    var winLabel = el('div', 'label', 'Clock window');
    var winToggle = el('button', 'icon', 'off');
    winToggle.type = 'button';
    winToggle.title = 'run only between two times';
    winRow.append(winLabel, winToggle);
    timedWrap.appendChild(winRow);

    var timeRow = el('div', 'row');
    timeRow.appendChild(stepper('from', 15));
    timeRow.appendChild(stepper('to', 15));
    timedWrap.appendChild(timeRow);

    // Rest, then run again in Timed mode.
    var chainRow = el('div', 'row');
    var chainLabel = el('div', 'label', 'Auto-start next run');
    var chainToggle = el('button', 'icon', 'off');
    chainToggle.type = 'button';
    chainToggle.title = 'after the cooldown, start the next session on its own (still bounded by the window and the cap)';
    chainRow.append(chainLabel, chainToggle);
    timedWrap.appendChild(chainRow);
    setSec.body.appendChild(timedWrap);

    setSec.body.appendChild(el('div', 'subhead', 'Safety guards'));
    setSec.body.appendChild(stepperRow('Stop when hidden', 'hidden'));

    // Document PiP keeps this tab rendering while another tab is active; it needs a click and
    // stays on when you return to this tab until the switch is turned off. Closing the PiP window
    // itself turns the switch off because reopening needs a fresh click. Off by default.
    var pipRow = el('div', 'row');
    var pipLabel = el('div', 'label', 'Keep running in PiP');
    var pipToggle = el('button', 'icon', 'off');
    pipToggle.type = 'button';
    pipToggle.title = 'open a small always-on-top live game view that keeps this tab rendering while you switch tabs; pause, resume and stop from that window; stays on when you return to this tab and closes when you turn the switch off; closing the PiP window turns the switch off; closing while hidden restores normal hidden pause';
    pipRow.append(pipLabel, pipToggle);
    setSec.body.appendChild(pipRow);
    var pipStatus = el('div', 'pip-status hide', '');
    pipStatus.setAttribute('role', 'status');
    pipStatus.setAttribute('aria-live', 'polite');
    setSec.body.appendChild(pipStatus);

    // cosmetic only: quietens the in-session Cozier upsell, see setUpsellHidden()
    var upsellRow = el('div', 'row');
    var upsellLabel = el('div', 'label', 'Hide Cozier popup');
    var upsellToggle = el('button', 'icon', upsellOn ? 'on' : 'off');
    upsellToggle.type = 'button';
    upsellToggle.title = 'hide the in-session Cozier upsell (cosmetic: a free account still cannot fish in focus)';
    upsellRow.append(upsellLabel, upsellToggle);
    setSec.body.appendChild(upsellRow);

    // Pause & hide in focus: stop the run and clear the game's own prompt sprites while a focus
    // session is active. One toggle: hiding only makes sense while the run is held.
    var focusRow = el('div', 'row');
    var focusLabel = el('div', 'label', 'Pause & hide in focus');
    var focusToggle = el('button', 'icon', focusOn ? 'on' : 'off');
    focusToggle.type = 'button';
    focusToggle.title = 'pause autofish and hide the CAST!/REEL! bubble plus the lure/bait icon on the game\'s separate sparse UI layer while a focus session is active';
    focusRow.append(focusLabel, focusToggle);
    setSec.body.appendChild(focusRow);
    var focusStatus = el('div', 'focus-status hide', '');
    focusStatus.setAttribute('role', 'status');
    focusStatus.setAttribute('aria-live', 'polite');
    setSec.body.appendChild(focusStatus);

    // D2: claiming is a real game input, so it is opt-in and stays off until the owner turns it
    // on. The pass it arms stands down in focus sessions and Cozier upsells (HARD-1).
    var claimRow = el('div', 'row');
    var claimLabel = el('div', 'label', 'Auto-claim missions');
    var claimToggle = el('button', 'icon', autoClaimPref ? 'on' : 'off');
    claimToggle.type = 'button';
    claimToggle.title = 'claim completed quests via their own claim buttons (off by default; stands down in focus sessions and Cozier upsells)';
    claimRow.append(claimLabel, claimToggle);
    setSec.body.appendChild(claimRow);

    var reloadRow = el('div', 'row');
    var reloadLabel = el('div', 'label', 'Continue after reload');
    var reloadSelect = /** @type {HTMLSelectElement} */ (el('select', 'seat-select'));
    reloadSelect.setAttribute('aria-label', 'Continue after reload');
    reloadSelect.title = 'Off ends the run with one reload row; Ask offers the same run back; Auto continues it at once';
    [['off', 'Off — end the run'], ['ask', 'Ask — offer the run back'], ['auto', 'Auto — continue at once']].forEach(function (pair) {
      var opt = document.createElement('option');
      opt.value = pair[0];
      opt.textContent = pair[1];
      reloadSelect.appendChild(opt);
    });
    reloadSelect.value = continueAfterReload;
    reloadRow.append(reloadLabel, reloadSelect);
    setSec.body.appendChild(reloadRow);

    // The only exit from a game that never sends its fishing result is a reload, so it is a guard
    // of its own: on by default, bounded (<=2/h), and the run continues where it left off.
    var recoverRow = el('div', 'row');
    var recoverLabel = el('div', 'label', 'Auto-recover a stuck game');
    var recoverToggle = el('button', 'icon', (window.__panel && window.__panel.autoRecover === false) ? 'off' : 'on');
    recoverToggle.type = 'button';
    recoverToggle.title = 'after 60 s with no result, or a cast that never lands, reload the game tab (<=2/h) and continue the same run; off leaves the clock held for a manual Reload game';
    recoverRow.append(recoverLabel, recoverToggle);
    setSec.body.appendChild(recoverRow);

    // The opt-in alternative (spec 2026-12-20): for a catch that gets no result, let the core call
    // the no-result handler built into the game once, so fishing continues without a reload.
    var inPlaceRow = el('div', 'row');
    var inPlaceLabel = el('div', 'label', 'Recover a stuck catch without reloading');
    var inPlaceToggle = el('button', 'icon', inPlaceOn() ? 'on' : 'off');
    inPlaceToggle.type = 'button';
    inPlaceToggle.title = 'when a catch gets no result for 8 s, call the no-result handler built into the game once, so fishing continues without a reload (at most 3 an hour); this is the only place the bot calls the game';
    inPlaceRow.append(inPlaceLabel, inPlaceToggle);
    setSec.body.appendChild(inPlaceRow);

    // Where a repair reload walks back to. A native select keeps the 264 px glass panel and its
    // keyboard behaviour; Off writes no returnSpot, so the repair reload still continues the run
    // and the existing manual seat hold explains the missing seat.
    var seatRow = el('div', 'row');
    var seatRowLabel = el('div', 'label', 'Repair return spot');
    var seatSelect = /** @type {HTMLSelectElement} */ (el('select', 'seat-select'));
    seatSelect.setAttribute('aria-label', 'Repair return spot');
    seatSelect.title = 'where an auto-reload walks back to before the run continues; Off skips the walk and leaves the manual seat hold';
    var seatSpots = travelSpots();
    Object.keys(seatSpots).forEach(function (id) {
      var spotDef = seatSpots[id];
      var opt = document.createElement('option');
      opt.value = id;
      opt.textContent = spotDef.menuLabel || spotDef.label || spotDef.zoneLabel || id;
      seatSelect.appendChild(opt);
    });
    var seatOff = document.createElement('option');
    seatOff.value = '';
    seatOff.textContent = 'Off — stay put';
    seatSelect.appendChild(seatOff);
    seatSelect.value = returnSpotPref;
    seatRow.append(seatRowLabel, seatSelect);
    setSec.body.appendChild(seatRow);

    setSec.body.appendChild(el('div', 'subhead', 'Alerts & capture'));

    var chimeRow = el('div', 'row');
    var chimeLabel = el('div', 'label', 'Rare catch chime');
    var chimeToggle = el('button', 'icon', rareChimePref ? 'on' : 'off');
    chimeToggle.type = 'button';
    chimeToggle.title = 'play a short Web Audio motif for Epic, Legendary, Secret, Golden, Shiny, or HAL/CHR catches; plain Rare is silent';
    chimeRow.append(chimeLabel, chimeToggle);
    setSec.body.appendChild(chimeRow);

    // The master switch silences everything; this grid chooses which of the seven motifs may
    // sound. It stays compact so the 264px panel keeps its original HUD footprint.
    var chimeTiersLabel = el('div', 'chime-tiers-label', 'Chime tiers');
    var chimeTiers = el('div', 'chime-tiers');
    chimeTiers.setAttribute('role', 'group');
    chimeTiers.setAttribute('aria-label', 'Catch chime tiers');
    ui.chimeTierButtons = {};
    CHIME_TIER_KEYS.forEach(function (kind) {
      var tierBtn = el('button', 'chime-tier', CHIME_TIER_SHORT[kind]);
      tierBtn.type = 'button';
      tierBtn.dataset.kind = kind;
      tierBtn.setAttribute('aria-label', CHIME_TIER_LABELS[kind] + ' catch chime');
      tierBtn.setAttribute('aria-pressed', rareChimeTiers[kind] ? 'true' : 'false');
      tierBtn.title = 'audition and toggle the ' + CHIME_TIER_LABELS[kind] + ' catch motif';
      wireSpecular(tierBtn);
      tierBtn.addEventListener('click', function () {
        rareChimeTiers[kind] = !rareChimeTiers[kind];
        rareChimeTiersStored = true;
        if (window.__panel) window.__panel.rareChimeTiers = Object.assign({}, rareChimeTiers);
        syncChimeTierButtons();
        savePrefs();
        if (rareChimeTiers[kind]) {
          unlockAudio();
          playCatchChime(kind, true);
        }
      });
      ui.chimeTierButtons[kind] = tierBtn;
      chimeTiers.appendChild(tierBtn);
    });
    setSec.body.appendChild(chimeTiersLabel);
    setSec.body.appendChild(chimeTiers);

    // Level only. The brighter voices are the permanent set now; there is no style choice to
    // explain or lose on a reload.
    var chimeVolRow = el('div', 'row');
    var chimeVolLabel = el('div', 'label', 'Chime volume');
    var chimeVolBox = el('div', 'chime-vol');
    var chimeVolRange = /** @type {HTMLInputElement} */ (el('input', 'chime-vol-range'));
    chimeVolRange.type = 'range';
    chimeVolRange.min = '60';
    chimeVolRange.max = '180';
    chimeVolRange.step = '5';
    chimeVolRange.value = String(chimeVolumePref);
    chimeVolRange.setAttribute('aria-label', 'Catch chime volume');
    chimeVolRange.setAttribute('aria-valuetext', chimeVolumePref + ' percent');
    chimeVolRange.title = 'Catch chime volume — 60% to 180%; double-click for 100%';
    var chimeVolNum = el('span', 'chime-vol-num', chimeVolumePref + '%');
    chimeVolNum.setAttribute('aria-hidden', 'true');
    var normalizeChimeVolume = function (value) {
      var num = Number(value);
      if (!isFinite(num)) return chimeVolumePref;
      return Math.min(180, Math.max(60, Math.round(num / 5) * 5));
    };
    var previewChimeVolume = function () {
      unlockAudio();
      playCatchChime('epic', true);
    };
    // Drag and arrow keys update the visible number immediately; persistence and the audible
    // preview wait for the committed change, so a drag is one setting and one sound.
    chimeVolRange.addEventListener('input', function () {
      chimeVolumePref = normalizeChimeVolume(chimeVolRange.value);
      syncChimeControls(false);           // no live-region churn on every drag frame
    });
    chimeVolRange.addEventListener('change', function () {
      chimeVolumePref = normalizeChimeVolume(chimeVolRange.value);
      syncChimeControls();
      savePrefs();
      previewChimeVolume();
    });
    chimeVolRange.addEventListener('dblclick', function () {
      chimeVolumePref = 100;
      syncChimeControls();
      savePrefs();
      previewChimeVolume();
    });
    chimeVolBox.append(chimeVolRange, chimeVolNum);
    var chimeVolStatus = el('span', 'sr-only chime-vol-status', '');
    chimeVolStatus.setAttribute('role', 'status');
    chimeVolStatus.setAttribute('aria-live', 'polite');
    chimeVolRow.append(chimeVolLabel, chimeVolBox, chimeVolStatus);
    setSec.body.appendChild(chimeVolRow);
    ui.chimeVolRange = chimeVolRange;
    ui.chimeVolNum = chimeVolNum;
    ui.chimeVolStatus = chimeVolStatus;
    syncChimeControls();

    // Unified fishserve opt-in: streams catches to catches.csv and loads the 5-minute sampler.
    var captureRow = el('div', 'row');
    var captureLabel = el('div', 'label', 'Local capture');
    var captureToggle = el('button', 'icon', overnightPref ? 'on' : 'off');
    captureToggle.type = 'button';
    captureToggle.title = 'optional (needs "node fishserve.js"): stream catches.csv & 5m snapshots; Catch history already saves in your browser';
    // The row is the control, not the 14 px switch: the status line tells the owner to click
    // capture, and that has to work wherever on the row they click.
    captureRow.style.cursor = 'pointer';
    captureRow.title = captureToggle.title;
    captureRow.append(captureLabel, captureToggle);
    setSec.body.appendChild(captureRow);

    // One ledger per profile, because two accounts in one browser used to share one history.
    var profRow = el('div', 'row');
    var profLabel = el('div', 'label', 'Profile');
    var profSel = document.createElement('select');
    profSel.className = 'sel';
    profSel.setAttribute('aria-label', 'Active catch profile');
    profSel.title = 'which catch history this panel reads and writes';
    var profAdd = el('button', 'icon', '+');
    profAdd.type = 'button';
    profAdd.setAttribute('aria-label', 'New profile');
    profAdd.title = 'new profile with its own catch history and daily budget';
    var profReset = el('button', 'icon danger', 'clear');
    profReset.type = 'button';
    profReset.setAttribute('aria-label', 'Clear profile catch history');
    profReset.title = 'clear this profile’s catch history (cannot be undone)';
    profRow.append(profLabel, profSel, profAdd, profReset);
    setSec.body.appendChild(profRow);
    function bindRowTap(row, btn) {
      row.className = 'row tappable';
      row.addEventListener('click', function (e) {
        var tgt = /** @type {HTMLElement | null} */ (e.target);
        if (tgt && tgt.closest && tgt.closest('button,select,input')) return;
        btn.click();
      });
    }
    bindRowTap(modeRow, modeToggle);
    bindRowTap(winRow, winToggle);
    bindRowTap(chainRow, chainToggle);
    bindRowTap(upsellRow, upsellToggle);
    bindRowTap(focusRow, focusToggle);
    bindRowTap(pipRow, pipToggle);
    bindRowTap(claimRow, claimToggle);
    bindRowTap(recoverRow, recoverToggle);
    bindRowTap(inPlaceRow, inPlaceToggle);
    bindRowTap(chimeRow, chimeToggle);
    [
      [modeLabel, modeToggle],
      [winLabel, winToggle],
      [chainLabel, chainToggle],
      [upsellLabel, upsellToggle],
      [focusLabel, focusToggle],
      [pipLabel, pipToggle],
      [claimLabel, claimToggle],
      [reloadLabel, reloadSelect],
      [recoverLabel, recoverToggle],
      [chimeLabel, chimeToggle],
      [captureLabel, captureToggle],
      [inPlaceLabel, inPlaceToggle]
    ].forEach(function (pair, i) {
      var id = 'af-lbl-' + i;
      pair[0].id = id;
      pair[1].setAttribute('aria-labelledby', id);
    });

    var meters = el('div', 'meters');
    meters.append(
      meter('left', 'Timer'), meter('catches'), meter('presses'), meter('today')
    );
    if (meters.firstElementChild) meters.firstElementChild.classList.add('hero');
    body.appendChild(meters);

    // Always on the surface while capture is on, not folded into the settings: the whole point is
    // to see that the night is being written down without opening anything.
    var captureLine = el('div', 'capture hide', '');
    body.appendChild(captureLine);

    // Pause/Resume is the primary action while a session is alive; Stop is separate because it is
    // the one that starts the cooldown. Putting it ahead of Catch history keeps the main control
    // in one steady place at the top of the card.
    var primary = el('button', 'primary');
    primary.type = 'button';
    primary.append(uiIcon('play_arrow'), el('span', 'btn-label', 'Start'));
    var secondary = el('button', 'secondary hide');
    secondary.type = 'button';
    secondary.append(uiIcon('stop'), el('span', 'btn-label', 'Stop'));
    var actions = el('div', 'actions');
    actions.append(primary, secondary);
    wireSpecular(primary);
    wireSpecular(secondary);
    body.appendChild(actions);

    // Trophy cards used to be a small icon beside CSV. A full-width, labeled row is the one place
    // the owner can see the saved collection without knowing what the icon means.
    var trophyRowBtn = el('button', 'trophy-bar');
    wireSpecular(trophyRowBtn);
    trophyRowBtn.type = 'button';
    trophyRowBtn.appendChild(uiIcon('trophy', 'sm'));
    trophyRowBtn.appendChild(el('span', 'trophy-bar-label', 'Trophy cards'));
    var trophyRowCount = el('span', 'trophy-bar-count', '0');
    trophyRowBtn.appendChild(trophyRowCount);
    trophyRowBtn.appendChild(uiIcon('chevron_right', 'sm'));
    trophyRowBtn.title = 'view saved Legendary, Secret, Epic, event, Shiny, and Golden catch cards · 24h cards expire after 24h; kept cards have no cap';
    trophyRowBtn.setAttribute('aria-label', 'View trophy cards (0 saved)');
    body.appendChild(trophyRowBtn);

    // Species completion is a projection of the local ledger, not another collection: one row,
    // collapsed by default, with no storage and no network. It sits beside Trophy cards because
    // both answer "what have I collected?" without opening a drawer first.
    var speciesBox = el('div', 'speciesbox hide');
    var speciesHead = el('button', 'species-head');
    speciesHead.type = 'button';
    speciesHead.setAttribute('aria-expanded', 'false');
    var speciesChev = uiIcon('chevron_right', 'chev');
    var speciesTitle = el('span', 'species-title', 'Species');
    var speciesSummary = el('span', 'species-summary', '0/232 · 0%');
    speciesHead.append(speciesChev, speciesTitle, speciesSummary);
    var speciesBody = el('div', 'species-body');
    speciesBody.setAttribute('aria-hidden', 'true');
    var speciesTiers = el('div', 'species-tiers');
    var speciesTierRows = TIER_NAMES.map(function (name) {
      var row = el('div', 'species-tier');
      var label = el('span', 'species-tier-name', name);
      label.style.color = TIER_COLORS[name] || '';
      var count = el('span', 'species-tier-count', '0/0');
      var track = el('div', 'species-tier-track');
      var fill = el('div', 'species-tier-fill');
      fill.style.background = TIER_COLORS[name] || '#9aa4ae';
      fill.style.width = '0%';
      track.appendChild(fill);
      row.append(label, count, track);
      speciesTiers.appendChild(row);
      return { name: name, row: row, count: count, fill: fill };
    });
    var speciesGroups = el('div', 'species-groups');
    speciesGroups.appendChild(el('div', 'species-subhead', 'Locations'));
    var speciesGroupRows = SPECIES_GROUP_ROWS.map(function (def) {
      var row = el('div', 'species-loc');
      row.setAttribute('data-group', def.key);
      row.setAttribute('role', 'group');
      var label = el('span', 'species-loc-name', def.label);
      var count = el('span', 'species-loc-count', '0/0');
      var track = el('div', 'species-tier-track');
      var fill = el('div', 'species-tier-fill');
      fill.style.width = '0%';
      track.appendChild(fill);
      row.append(label, count, track);
      speciesGroups.appendChild(row);
      return { key: def.key, ids: def.ids, label: def.label, row: row, count: count, fill: fill };
    });
    var speciesVariants = el('div', 'species-line species-variants', 'Shiny 0 · Golden 0 · Unknown 0');
    var speciesNew = el('div', 'species-line species-new hide', '');
    var speciesNote = el('div', 'species-line species-note', 'local ledger · game data not loaded');
    var speciesMissing = el('div', 'species-missing', '');
    speciesMissing.tabIndex = 0;
    speciesMissing.setAttribute('role', 'region');
    speciesMissing.setAttribute('aria-label', 'Missing species by location, scrollable list');
    var speciesMissingMessage = el('div', 'species-missing-message', '');
    var speciesMissingTotal = el('div', 'species-missing-total hide', '');
    var speciesMissingGroups = {};
    var speciesMissingGroupBlocks = SPECIES_MISSING_GROUP_IDS.map(function (id) {
      var block = el('div', 'species-missing-group hide');
      block.setAttribute('data-group', id);
      var label = el('span', 'species-missing-label', '');
      var names = el('span', 'species-missing-names', '');
      block.append(label, names);
      speciesMissingGroups[id] = { block: block, label: label, names: names };
      return block;
    });
    speciesMissing.append(speciesMissingMessage, speciesMissingTotal);
    speciesMissingGroupBlocks.forEach(function (block) { speciesMissing.appendChild(block); });
    speciesBody.append(speciesTiers, speciesGroups, speciesVariants, speciesNew, speciesNote, speciesMissing);
    speciesBox.append(speciesHead, speciesBody);
    body.appendChild(speciesBox);
    speciesHead.addEventListener('click', function () {
      speciesBoxOpen = !speciesBoxOpen;
      speciesBox.classList.toggle('open', speciesBoxOpen);
      speciesHead.setAttribute('aria-expanded', speciesBoxOpen ? 'true' : 'false');
      speciesBody.setAttribute('aria-hidden', speciesBoxOpen ? 'false' : 'true');
      // No place() here: the row is read-only, and place() can persist a collapsed position when
      // the frame is too narrow. Expanding an inline body must not write localStorage.
    });

    // Catch history. The core writes it on every parsed catch; the panel only reads it, so a
    // reload of the game still shows yesterday's ledger.
    var logBox = el('div', 'logbox');
    var strip = el('div', 'strip');
    /** @type {Array<{ name: string, num: HTMLElement, cell?: HTMLElement }>} */
    var tierCells = TIER_NAMES.map(function (name) {
      var cell = el('div', 'tier');
      var num = el('b', null, '0');
      var tag = el('span', null, name.slice(0, 3));
      cell.title = name + ' caught';
      cell.style.color = TIER_COLORS[name];
      cell.append(num, tag);
      strip.appendChild(cell);
      return { name: name, num: num };
    });
    // A catch the catalogue does not know is logged as Unknown. It used to have no cell at all, so
    // the strip read all zeros while the ledger filled - which looks exactly like "not recording".
    var unknownCell = el('div', 'tier');
    var unknownNum = el('b', null, '0');
    var unknownTag = el('span', null, 'UNK');
    unknownCell.title = 'caught and logged, but the card printed no rarity and the species is not in the built-in catalogue';
    unknownCell.style.color = TIER_COLORS.Common;
    unknownCell.style.display = 'none';
    unknownCell.append(unknownNum, unknownTag);
    strip.appendChild(unknownCell);
    tierCells.push({ name: 'Unknown', num: unknownNum, cell: unknownCell });
    var logHead = el('div', 'loghead');
    var logLabel = el('div', 'label', 'Catch history');
    var logCsvBtn = el('button', 'icon csv');
    logCsvBtn.type = 'button';
    logCsvBtn.appendChild(uiIcon('download', 'sm'));
    logCsvBtn.appendChild(el('span', 'btn-label', 'CSV'));
    logCsvBtn.title = 'download catch history as CSV';
    logCsvBtn.setAttribute('aria-label', 'Download catch history as CSV');
    var logToggle = el('button', 'icon', 'all');
    logToggle.type = 'button';
    logToggle.title = 'switch the rarity strip between all-time and today';
    logHead.append(logLabel, logCsvBtn, logToggle);
    var logTotal = el('div', 'last', 'all 0 · today 0');
    var logMeta = el('div', 'logmeta', '');
    var lastCatch = el('div', 'last', 'no catches yet');
    logBox.append(logHead, logTotal, strip, logMeta, lastCatch);
    body.appendChild(logBox);

    // Fish inventory row: reads the game's own Town Almanac > Inventory cache; game writes
    // happen only from the sheet's footer. It sits after Catch history so the existing
    // Trophy > Species > Catch history collection order stays intact.
    var invRowBtn = el('button', 'trophy-bar inv-bar');
    wireSpecular(invRowBtn);
    invRowBtn.type = 'button';
    invRowBtn.appendChild(uiIcon('fish', 'sm'));
    invRowBtn.appendChild(el('span', 'trophy-bar-label', 'Fish inventory'));
    var invRowCount = el('span', 'trophy-bar-count inv-count', 'Open game inventory');
    invRowBtn.appendChild(invRowCount);
    invRowBtn.appendChild(uiIcon('chevron_right', 'sm'));
    invRowBtn.title = 'view the fish in your game inventory and aquarium, filter, sort, search, and plan aquarium moves and smart sells';
    invRowBtn.setAttribute('aria-label', 'Open fish inventory');
    invRowBtn.setAttribute('aria-expanded', 'false');
    invRowBtn.addEventListener('click', invOpenSheet);
    body.appendChild(invRowBtn);

    // The frame report, on screen. DevTools is not always within reach - Zen takes no synthetic
    // keystrokes, so __fish.perf() cannot be read there - and these are the numbers that decide
    // whether a build needs another detour. Same source; a click expands the whole report.
    var perfBox = el('div', 'perfbox');
    perfBox.setAttribute('role', 'button');
    perfBox.tabIndex = 0;
    perfBox.setAttribute('aria-expanded', 'false');
    var perfLine = el('div', 'perf', 'No frames measured yet');
    var accLine = el('div', 'perf', 'No attempts yet');
    var accMore = el('div', 'perf', '');
    var perfMore = el('div', 'perf', '');
    // The four detector shares are split over two lines: at 9.5px the single line reached 241-252 px
    // in the 244 px card once the shares were three digits wide, and a second line cannot be
    // outgrown by a digit the way a single one can.
    var perfRate = el('div', 'perf', '');
    // One category-only line: state and channel verdicts, never ticking ages. The detailed ages
    // and counts live in the expanded JSON, so a dirty/rAF paint does not become a 1 Hz ticker.
    var detectorLine = el('div', 'perf detector hide', '');
    var diagHold = el('div', 'perf diag-hold hide', '');
    var diagStall = el('div', 'perf diag-stall hide', '');
    var diagGift = el('div', 'perf diag-gift hide', '');
    var diagTravel = el('div', 'perf diag-stall hide', '');
    var diagPos = el('div', 'perf diag-pos diag-stall hide', '');
    var diagBlind = el('div', 'perf diag-stall hide', '');
    var perfJson = el('pre', 'perfjson hide', '');
    perfBox.title = 'frame budget, detector health and fish accuracy; click or press Enter for the full health/calibration report';
    perfBox.append(perfLine, accLine, accMore, perfMore, perfRate, diagHold, diagStall, diagGift, diagTravel, diagPos, diagBlind, perfJson);
    // Keep the detector category directly after the per-detector shares and above the hold evidence.
    perfBox.insertBefore(detectorLine, diagHold);
    diagSec.body.appendChild(perfBox);

    // Last run is a collapsed read-only row inside Diagnostics. It never appears until a run has
    // actually stopped, and it is not the overnight report: Copy/Download only serialize this page's
    // aggregate receipt. No fetch, no server.
    var receiptBox = el('div', 'receiptbox hide');
    var receiptHead = el('button', 'receipt-head');
    receiptHead.type = 'button';
    receiptHead.setAttribute('aria-expanded', 'false');
    var receiptChev = uiIcon('chevron_right', 'chev');
    var receiptTitle = el('span', 'receipt-title', 'Last run');
    var receiptSummary = el('span', 'receipt-summary', '');
    receiptHead.append(receiptChev, receiptTitle, receiptSummary);
    var receiptBody = el('div', 'receipt-body');
    receiptBody.setAttribute('aria-hidden', 'true');
    var receiptStats = el('div', 'receipt-line', '');
    var receiptNew = el('div', 'receipt-line hide', '');
    var receiptPause = el('div', 'receipt-line', '');
    var receiptReloads = el('div', 'receipt-line', '');
    var receiptHealth = el('div', 'receipt-line', '');
    var receiptActions = el('div', 'receipt-actions');
    var receiptCopyBtn = el('button', 'secondary receipt-btn', 'Copy');
    receiptCopyBtn.type = 'button';
    receiptCopyBtn.title = 'copy the last receipt as JSON (local only)';
    var receiptDownloadBtn = el('button', 'secondary receipt-btn', 'Download JSON');
    receiptDownloadBtn.type = 'button';
    receiptDownloadBtn.title = 'save the last receipt as JSON (local only)';
    receiptActions.append(receiptCopyBtn, receiptDownloadBtn);
    receiptBody.append(receiptStats, receiptNew, receiptPause, receiptReloads, receiptHealth, receiptActions);
    receiptBox.append(receiptHead, receiptBody);
    diagSec.body.appendChild(receiptBox);
    ui.receiptBox = receiptBox;
    ui.receiptHead = receiptHead;
    ui.receiptSummary = receiptSummary;
    ui.receiptBody = receiptBody;
    ui.receiptStats = receiptStats;
    ui.receiptNew = receiptNew;
    ui.receiptPause = receiptPause;
    ui.receiptReloads = receiptReloads;
    ui.receiptHealth = receiptHealth;
    receiptHead.addEventListener('click', function () {
      receiptBoxOpen = !receiptBoxOpen;
      receiptBox.classList.toggle('open', receiptBoxOpen);
      receiptHead.setAttribute('aria-expanded', receiptBoxOpen ? 'true' : 'false');
      receiptBody.setAttribute('aria-hidden', receiptBoxOpen ? 'false' : 'true');
      layoutDirty = true;
      place();
    });
    receiptCopyBtn.addEventListener('click', copyReceipt);
    receiptDownloadBtn.addEventListener('click', downloadReceipt);

    // Tier 2 lives below the run view, never above it.
    body.append(setSec.el, diagSec.el, missionsSec.el);

    var bannerEl = el('div', 'banner');
    bannerEl.setAttribute('role', 'status');
    bannerEl.setAttribute('aria-live', 'polite');

    // The blind/panel-error escape hatch. It is outside the status text so the sentence stays a
    // sentence and the action is a real keyboard-reachable button. A manual reload is the owner's
    // action, not a repair the gate can refuse.
    var reloadBarEl = el('div', 'reload-bar hide');
    var reloadGameBtn = /** @type {HTMLButtonElement} */ (el('button', 'reload-game', 'Reload game'));
    reloadGameBtn.type = 'button';
    reloadGameBtn.title = 'reload the page and continue this run';
    reloadGameBtn.setAttribute('aria-label', 'Reload the game page and continue this run');
    reloadGameBtn.addEventListener('click', manualReloadGame);
    reloadBarEl.appendChild(reloadGameBtn);

    var trophyPop = el('div', 'trophy-pop hide');
    trophyPop.setAttribute('role', 'dialog');
    trophyPop.setAttribute('aria-modal', 'true');
    trophyPop.setAttribute('aria-label', 'Trophy cards · 24h from catch');
    trophyPop.tabIndex = -1;
    var trophyHead = el('div', 'trophy-head');
    var trophyTitle = el('div', 'trophy-title', 'Trophy cards · 24h from catch');
    var trophyClose = el('button', 'icon');
    trophyClose.type = 'button';
    trophyClose.appendChild(uiIcon('close', 'sm'));
    trophyClose.setAttribute('aria-label', 'Close trophy viewer');
    trophyClose.title = 'close trophy viewer (Esc)';
    trophyHead.append(trophyTitle, trophyClose);
    var trophyTabsWrap = el('div', 'trophy-tabs');
    /** @type {HTMLButtonElement[]} */
    var trophyTabs = [
      { id: 'all', label: 'All' },
      { id: 'Epic', label: 'EPI' },
      { id: 'Legendary', label: 'LEG' },
      { id: 'Secret', label: 'SEC' },
      { id: 'event', label: 'HAL/CHR' },
      { id: 'variant', label: 'Shiny/Gold' },
      { id: 'kept', label: 'Kept' }
    ].map(function (spec) {
      var btn = /** @type {HTMLButtonElement} */ (el('button', 'trophy-tab', spec.label));
      btn.type = 'button';
      btn.dataset.filter = spec.id;
      btn.dataset.label = spec.label;
      btn.setAttribute('aria-label', 'Show ' + spec.label + ' trophy cards');
      btn.addEventListener('click', function () {
        trophyFilter = spec.id;
        trophyKeptLimit = TROPHY_KEPT_PAGE;
        resetClearConfirm();
        renderTrophyPop();
      });
      trophyTabsWrap.appendChild(btn);
      return btn;
    });
    var trophyToolbar = el('div', 'trophy-toolbar');
    var trophySearch = /** @type {HTMLInputElement} */ (el('input', 'trophy-search'));
    trophySearch.type = 'search';
    trophySearch.placeholder = 'find species';
    trophySearch.autocomplete = 'off';
    trophySearch.spellcheck = false;
    trophySearch.setAttribute('aria-label', 'Find trophy cards by species');
    var trophySortSel = /** @type {HTMLSelectElement} */ (el('select', 'sel trophy-sort'));
    trophySortSel.setAttribute('aria-label', 'Sort trophy cards');
    [['newest', 'Newest'], ['rarity', 'Rarity'], ['weight', 'Weight']].forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt[0];
      o.textContent = opt[1];
      trophySortSel.appendChild(o);
    });
    trophySortSel.value = trophySort;
    trophyToolbar.append(trophySearch, trophySortSel);
    var trophyList = el('div', 'trophy-list');
    var trophyStatus = el('div', 'trophy-status hide', '');
    trophyStatus.setAttribute('role', 'status');
    trophyStatus.setAttribute('aria-live', 'polite');
    var trophyFoot = el('div', 'trophy-foot');
    var trophyHint = el('span', 'trophy-hint', 'Auto-expires after 24h');
    var trophyActions = el('div', 'trophy-actions');
    var trophyClean = el('button', 'icon csv trophy-clean', 'clean');
    trophyClean.type = 'button';
    trophyClean.setAttribute('aria-label', 'Clean saved trophy card images');
    trophyClean.title = 'remove detached sparkles from saved cards; originals are kept for restore';
    var trophyRestore = el('button', 'icon csv trophy-restore', 'restore');
    trophyRestore.type = 'button';
    trophyRestore.setAttribute('aria-label', 'Restore original saved trophy card images');
    trophyRestore.title = 'restore the original PNGs saved before cleanup';
    trophyRestore.disabled = true;
    var trophyClear = el('button', 'icon csv danger', 'clear');
    trophyClear.type = 'button';
    trophyClear.setAttribute('aria-label', 'Clear saved trophy cards for this profile');
    trophyClear.title = 'click twice to clear saved trophy cards for this profile';
    trophyActions.append(trophyClean, trophyRestore, trophyClear);
    trophyFoot.append(trophyHint, trophyActions);
    trophyPop.append(trophyHead, trophyTabsWrap, trophyToolbar, trophyStatus, trophyList, trophyFoot);

    var inlinePrompt = el('div', 'inline-prompt hide');
    var inlinePromptMsg = el('div', 'inline-prompt-msg', '');
    var inlinePromptIn = /** @type {HTMLInputElement} */ (el('input', 'inline-prompt-in'));
    inlinePromptIn.type = 'text';
    inlinePromptIn.autocomplete = 'off';
    inlinePromptIn.spellcheck = false;
    var inlinePromptActs = el('div', 'inline-prompt-acts');
    var inlinePromptCancel = el('button', 'inline-prompt-btn', 'Cancel');
    inlinePromptCancel.type = 'button';
    var inlinePromptExtra = el('button', 'inline-prompt-btn hide', 'Use default');
    inlinePromptExtra.type = 'button';
    var inlinePromptOk = el('button', 'inline-prompt-btn ok', 'OK');
    inlinePromptOk.type = 'button';
    inlinePromptActs.append(inlinePromptCancel, inlinePromptExtra, inlinePromptOk);
    inlinePrompt.append(inlinePromptMsg, inlinePromptIn, inlinePromptActs);

    // The gift hold's escape hatch: a real button, one press, never inside the banner's status
    // text. A Christmas box that only offers a reward the claim path refuses can no longer trap
    // the run for thirty minutes.
    var giftBarEl = el('div', 'gift-bar hide');
    var giftSkipBtn = el('button', 'gift-skip', 'Skip box');
    giftSkipBtn.type = 'button';
    giftSkipBtn.title = 'ignore this box for 10 minutes and keep casting';
    giftSkipBtn.setAttribute('aria-label', 'Skip this gift box and resume casting');
    giftSkipBtn.addEventListener('click', function () {
      try {
        var f = window.__fish;
        if (f && typeof f.skipGift === 'function') f.skipGift();
      } catch (e) {}
      banner = ''; bannerTone = '';
      if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
      markPanelDirty();
    });
    giftBarEl.appendChild(giftSkipBtn);

    card.append(head, bannerEl, reloadBarEl, giftBarEl, body, trophyPop);
    card.insertBefore(inlinePrompt, body);
    var pill = el('button', 'pill hide', '🎣');
    pill.type = 'button';
    pill.title = 'Expand AutoFish panel';
    pill.setAttribute('aria-label', 'Expand AutoFish panel');
    wrap.append(card, pill);

    var trophyLightbox = el('div', 'trophy-lightbox hide');
    trophyLightbox.setAttribute('role', 'dialog');
    trophyLightbox.setAttribute('aria-modal', 'true');
    trophyLightbox.setAttribute('aria-label', 'Trophy catch card preview');
    trophyLightbox.tabIndex = -1;
    var trophyLbShell = el('div', 'trophy-lb-shell');
    var trophyLbRow = el('div', 'trophy-lb-row');
    var trophyLbPrev = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-nav'));
    trophyLbPrev.type = 'button';
    trophyLbPrev.appendChild(uiIcon('chevron_left', 'lg'));
    trophyLbPrev.setAttribute('aria-label', 'Previous trophy card');
    trophyLbPrev.title = 'Previous (Left arrow)';
    var trophyLbStage = el('div', 'trophy-lb-stage');
    var trophyLbNext = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-nav'));
    trophyLbNext.type = 'button';
    trophyLbNext.appendChild(uiIcon('chevron_right', 'lg'));
    trophyLbNext.setAttribute('aria-label', 'Next trophy card');
    trophyLbNext.title = 'Next (Right arrow)';
    var trophyLbMeta = el('div', 'trophy-lb-meta');
    var trophyLbKeep = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-keep', 'Keep'));
    trophyLbKeep.type = 'button';
    trophyLbKeep.setAttribute('aria-label', 'Keep this trophy card in the kept collection');
    trophyLbKeep.setAttribute('aria-pressed', 'false');
    var trophyLbDownload = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-download', 'Download art'));
    trophyLbDownload.type = 'button';
    trophyLbDownload.setAttribute('aria-label', 'Download this trophy card’s full art as a PNG');
    trophyLbDownload.title = 'Download the saved full-art PNG';
    var trophyLbClose = /** @type {HTMLButtonElement} */ (el('button', 'trophy-lb-close'));
    trophyLbClose.type = 'button';
    trophyLbClose.appendChild(uiIcon('close', 'sm'));
    trophyLbClose.setAttribute('aria-label', 'Close trophy preview');
    trophyLbClose.title = 'Close (Esc)';
    // One glass dock: metadata and every action share the same surface. It flows 16px below the
    // stage inside the centred group, so it never covers the card or leaves the group's centre.
    var trophyLbFoot = el('div', 'trophy-lb-dock');
    var trophyLbHint = el('div', 'trophy-lb-hint hide', '← → browse · Keep saves · Esc closes');
    trophyLbRow.append(trophyLbPrev, trophyLbStage, trophyLbNext);
    trophyLbFoot.append(trophyLbMeta, trophyLbKeep, trophyLbDownload, trophyLbClose);
    // The hint is pinned above the centred stage, far from the dock. Hiding it changes no layout.
    trophyLbShell.append(trophyLbRow, trophyLbFoot, trophyLbHint);
    trophyLightbox.appendChild(trophyLbShell);

    // Fish inventory sheet: fixed overlay above the panel (z 20) in this closed shadow root,
    // focus trapped while open. Built once; invRender() fills the dynamic parts.
    var invSheet = el('div', 'inv-sheet hide');
    invSheet.setAttribute('role', 'dialog');
    invSheet.setAttribute('aria-modal', 'true');
    invSheet.setAttribute('aria-label', 'Fish inventory');
    invSheet.tabIndex = -1;
    var invPanel = el('div', 'inv-panel');
    var invHead = el('div', 'inv-head');
    invHead.appendChild(el('div', 'inv-head-title', 'Fish inventory'));
    var invCloseBtn = /** @type {HTMLButtonElement} */ (el('button', 'icon inv-close'));
    invCloseBtn.type = 'button';
    invCloseBtn.appendChild(uiIcon('close', 'sm'));
    invCloseBtn.setAttribute('aria-label', 'Close fish inventory');
    invCloseBtn.title = 'Close (Esc)';
    invCloseBtn.addEventListener('click', invCloseSheet);
    invHead.appendChild(invCloseBtn);
    var invSummary = el('div', 'inv-summary', '');
    invSummary.setAttribute('role', 'status');
    invSummary.setAttribute('aria-live', 'polite');
    var invBanner = el('div', 'inv-banner hide');
    var invBannerText = el('span', 'inv-banner-text', '');
    var invBannerClose = /** @type {HTMLButtonElement} */ (el('button', 'icon inv-banner-close'));
    invBannerClose.type = 'button';
    invBannerClose.appendChild(uiIcon('close', 'sm'));
    invBannerClose.setAttribute('aria-label', 'Dismiss message');
    invBannerClose.addEventListener('click', function () { invSetBanner('', ''); });
    invBanner.append(invBannerText, invBannerClose);
    var invSearchRow = el('div', 'inv-search-row');
    var invSearch = /** @type {HTMLInputElement} */ (el('input', 'inv-search'));
    invSearch.type = 'search';
    invSearch.placeholder = 'Search fish…';
    invSearch.autocomplete = 'off';
    invSearch.spellcheck = false;
    invSearch.maxLength = 80;
    invSearch.setAttribute('aria-label', 'Search fish');
    var invSearchClear = /** @type {HTMLButtonElement} */ (el('button', 'icon inv-search-clear'));
    invSearchClear.type = 'button';
    invSearchClear.appendChild(uiIcon('close', 'sm'));
    invSearchClear.setAttribute('aria-label', 'Clear search');
    invSearchClear.title = 'Clear search';
    var invTabs = el('div', 'inv-tabs');
    invTabs.setAttribute('role', 'tablist');
    invTabs.setAttribute('aria-label', 'Inventory view');
    var invTabInv = /** @type {HTMLButtonElement} */ (el('button', 'inv-tab', 'Inventory'));
    invTabInv.type = 'button';
    invTabInv.setAttribute('role', 'tab');
    invTabInv.setAttribute('aria-selected', 'true');
    var invTabAq = /** @type {HTMLButtonElement} */ (el('button', 'inv-tab', 'Aquarium'));
    invTabAq.type = 'button';
    invTabAq.setAttribute('role', 'tab');
    invTabAq.setAttribute('aria-selected', 'false');
    invTabs.append(invTabInv, invTabAq);
    invSearchRow.append(invSearch, invSearchClear, invTabs);
    var invToolbar = el('div', 'inv-toolbar');

    function invMenuCheck(labelText, checked, onChange) {
      var wrapLabel = el('label', 'inv-menu-item');
      var cb = /** @type {HTMLInputElement} */ (el('input'));
      cb.type = 'checkbox';
      cb.checked = !!checked;
      cb.addEventListener('change', function () { onChange(!!cb.checked); });
      wrapLabel.append(cb, document.createTextNode(labelText));
      return wrapLabel;
    }

    var invRarityWrap = el('div', 'inv-menu-wrap');
    var invRarityBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-filter-btn', 'Rarity ▾'));
    invRarityBtn.type = 'button';
    invRarityBtn.setAttribute('aria-expanded', 'false');
    invRarityBtn.setAttribute('aria-haspopup', 'true');
    var invRarityMenu = el('div', 'inv-menu hide');
    invRarityMenu.setAttribute('role', 'group');
    invRarityMenu.setAttribute('aria-label', 'Filter by rarity');
    TIER_NAMES.forEach(function (tier) {
      invRarityMenu.appendChild(invMenuCheck(INV_RARITY_LABELS[tier] || tier, false, function (on) {
        var idx = invState.rarities.indexOf(tier);
        if (on && idx < 0) invState.rarities.push(tier);
        else if (!on && idx >= 0) invState.rarities.splice(idx, 1);
        invRender(true);
      }));
    });
    invRarityWrap.append(invRarityBtn, invRarityMenu);
    var invQualityWrap = el('div', 'inv-menu-wrap');
    var invQualityBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-filter-btn', 'Quality ▾'));
    invQualityBtn.type = 'button';
    invQualityBtn.setAttribute('aria-expanded', 'false');
    invQualityBtn.setAttribute('aria-haspopup', 'true');
    var invQualityMenu = el('div', 'inv-menu hide');
    invQualityMenu.setAttribute('role', 'group');
    invQualityMenu.setAttribute('aria-label', 'Filter by quality');
    ['Pristine', 'Exquisite', 'Impressive', 'Fine', 'Decent', 'Unknown'].forEach(function (quality) {
      invQualityMenu.appendChild(invMenuCheck(quality, false, function (on) {
        var idx = invState.qualities.indexOf(quality);
        if (on && idx < 0) invState.qualities.push(quality);
        else if (!on && idx >= 0) invState.qualities.splice(idx, 1);
        invRender(true);
      }));
    });
    invQualityWrap.append(invQualityBtn, invQualityMenu);
    var invShinyBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-toggle', 'Shiny'));
    invShinyBtn.type = 'button';
    invShinyBtn.setAttribute('aria-pressed', 'false');
    var invShardsBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-toggle', 'Shards'));
    invShardsBtn.type = 'button';
    invShardsBtn.setAttribute('aria-pressed', 'false');
    var invKeptBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-toggle', 'Kept'));
    invKeptBtn.type = 'button';
    invKeptBtn.setAttribute('aria-pressed', 'false');
    var invSortSel = /** @type {HTMLSelectElement} */ (el('select', 'sel inv-sort'));
    invSortSel.setAttribute('aria-label', 'Sort fish');
    [['value', 'Value'], ['rarity', 'Rarity'], ['quality', 'Quality'], ['weight', 'Weight'], ['name', 'Name'], ['newest', 'Newest']].forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt[0];
      o.textContent = opt[1];
      invSortSel.appendChild(o);
    });
    invSortSel.value = invState.sort;
    var invDirBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-dir', '↓'));
    invDirBtn.type = 'button';
    invDirBtn.setAttribute('aria-label', 'Sort direction');
    invDirBtn.title = 'Sort direction: descending';
    invToolbar.append(invRarityWrap, invQualityWrap, invShinyBtn, invShardsBtn, invKeptBtn, invSortSel, invDirBtn);
    var invSelRow = el('div', 'inv-sel-row');
    var invSmartBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act', 'Smart-sell picks'));
    invSmartBtn.type = 'button';
    invSmartBtn.title = 'select the safe sell candidates: Common/Uncommon/Rare, Fine/Decent, nothing protected';
    var invClearBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act', 'Clear'));
    invClearBtn.type = 'button';
    var invSelText = el('span', 'inv-sel-text', 'Selected: 0 fish');
    invSelRow.append(invSmartBtn, invClearBtn, invSelText);
    var invListHead = el('div', 'inv-list-head');
    var invSelectWrap = el('label', 'inv-select-visible');
    var invSelectVisible = /** @type {HTMLInputElement} */ (el('input'));
    invSelectVisible.type = 'checkbox';
    invSelectWrap.append(invSelectVisible, document.createTextNode('Select visible'));
    invListHead.appendChild(invSelectWrap);
    var invList = el('ul', 'inv-list');
    invList.setAttribute('aria-label', 'Fish inventory rows');
    var invMore = /** @type {HTMLButtonElement} */ (el('button', 'inv-more hide'));
    invMore.type = 'button';
    var invEmpty = el('div', 'inv-empty hide');
    var invEmptyText = el('p', 'inv-empty-text', '');
    var invEmptyActs = el('div', 'inv-empty-acts');
    var invEmptyBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act', 'Check again'));
    invEmptyBtn.type = 'button';
    var invOpenGameBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act', 'Open game inventory'));
    invOpenGameBtn.type = 'button';
    invOpenGameBtn.title = 'press the game\'s I key to open Fishing Inventory once';
    invOpenGameBtn.addEventListener('click', invOpenGameInventoryFromSheet);
    invEmptyActs.append(invEmptyBtn, invOpenGameBtn);
    invEmpty.append(invEmptyText, invEmptyActs);
    var invFoot = el('div', 'inv-foot');
    var invRulesRow = el('div', 'inv-rules-row');
    var invRulesLine = el('span', 'inv-rules-line', 'Rules: Top qualities · Epic+ event · Shiny · Shards · Best copy');
    var invRulesWrap = el('div', 'inv-menu-wrap inv-rules-wrap');
    var invRulesBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-link', 'Edit'));
    invRulesBtn.type = 'button';
    invRulesBtn.setAttribute('aria-label', 'Edit smart-sell rules');
    invRulesBtn.setAttribute('aria-expanded', 'false');
    var invRulesPop = el('div', 'inv-menu inv-rules-pop hide');
    invRulesPop.setAttribute('role', 'group');
    invRulesPop.setAttribute('aria-label', 'Smart-sell rule overrides');
    invRulesPop.appendChild(invMenuCheck('Also allow Epic', false, function (on) { invOverrides.allowEpic = on; invBanner = invBanner; invRender(true); }));
    invRulesPop.appendChild(invMenuCheck('Allow Shiny', false, function (on) { invOverrides.allowShiny = on; invRender(true); }));
    invRulesPop.appendChild(invMenuCheck('Allow Shard fish', false, function (on) { invOverrides.allowShards = on; invRender(true); }));
    invRulesPop.appendChild(invMenuCheck('Keep best copy per species', true, function (on) { invOverrides.keepBest = on; invRender(true); }));
    invRulesWrap.append(invRulesBtn, invRulesPop);
    invRulesRow.append(invRulesLine, invRulesWrap);
    var invFootActs = el('div', 'inv-foot-acts');
    var invMoveBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act inv-primary', 'Move 0 to aquarium'));
    invMoveBtn.type = 'button';
    var invSellBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act inv-sell', 'Sell 0 selected…'));
    invSellBtn.type = 'button';
    invFootActs.append(invMoveBtn, invSellBtn);
    var invHint = el('div', 'inv-hint hide', '');
    invFoot.append(invRulesRow, invFootActs, invHint);
    var invReviewHost = el('div', 'inv-review-host');
    invPanel.append(invHead, invSummary, invBanner, invSearchRow, invToolbar, invSelRow, invListHead, invList, invMore, invEmpty, invFoot);
    invSheet.append(invPanel, invReviewHost);

    root.append(wrap, trophyLightbox, invSheet);

    document.documentElement.appendChild(host);

    // stepperRow()/stepper()/meter() registered their pieces on ui as they built the DOM;
    // merge rather than replace, or every one of those references is lost.
    Object.assign(ui, {
      wrap: wrap, card: card, head: head, body: body, dot: dot, ver: ver, verIcon: verIcon, verLabel: verLabel, chip: chip, minBtn: min,
      inlinePrompt: inlinePrompt, inlinePromptMsg: inlinePromptMsg, inlinePromptIn: inlinePromptIn, inlinePromptOk: inlinePromptOk, inlinePromptCancel: inlinePromptCancel, inlinePromptExtra: inlinePromptExtra,
      modeToggle: modeToggle, modeName: modeName, timedWrap: timedWrap,
      winToggle: winToggle, timeRow: timeRow, upsellToggle: upsellToggle,
      focusToggle: focusToggle, focusStatus: focusStatus,
      pipToggle: pipToggle, pipStatus: pipStatus,
      claimToggle: claimToggle,
      chainToggle: chainToggle, reloadSelect: reloadSelect, recoverToggle: recoverToggle, inPlaceToggle: inPlaceToggle, chimeToggle: chimeToggle,
      captureToggle: captureToggle, captureLine: captureLine,
      profile: profSel, profileAdd: profAdd, profileReset: profReset,
      primary: primary, secondary: secondary, banner: bannerEl, pill: pill,
      reloadBar: reloadBarEl, reloadGame: reloadGameBtn,
      giftBar: giftBarEl, giftSkip: giftSkipBtn,
      tierCells: tierCells, unknownCell: unknownCell, lastCatch: lastCatch,
      trophyRowBtn: trophyRowBtn, trophyRowCount: trophyRowCount,
      speciesBox: speciesBox, speciesHead: speciesHead, speciesSummary: speciesSummary, speciesBody: speciesBody,
      speciesTierRows: speciesTierRows, speciesGroups: speciesGroups, speciesGroupRows: speciesGroupRows,
      speciesVariants: speciesVariants, speciesNew: speciesNew, speciesNote: speciesNote,
      speciesMissing: speciesMissing, speciesMissingMessage: speciesMissingMessage, speciesMissingTotal: speciesMissingTotal,
      speciesMissingGroups: speciesMissingGroups,
      logCsvBtn: logCsvBtn, logToggle: logToggle, logTotal: logTotal, logMeta: logMeta,
      trophyPop: trophyPop, trophyTitle: trophyTitle, trophyStatus: trophyStatus, trophyTabs: trophyTabs, trophyList: trophyList, trophyHint: trophyHint,
      trophySearch: trophySearch, trophySortSel: trophySortSel, trophyLbHint: trophyLbHint,
      trophyClear: trophyClear, trophyClean: trophyClean, trophyRestore: trophyRestore,
      trophyLightbox: trophyLightbox, trophyLbStage: trophyLbStage, trophyLbPrev: trophyLbPrev, trophyLbNext: trophyLbNext, trophyLbFoot: trophyLbFoot, trophyLbMeta: trophyLbMeta, trophyLbKeep: trophyLbKeep, trophyLbDownload: trophyLbDownload, trophyLbClose: trophyLbClose,
      invRowBtn: invRowBtn, invRowCount: invRowCount, invSheet: invSheet, invPanel: invPanel, invCloseBtn: invCloseBtn,
      invSummary: invSummary, invBanner: invBanner, invBannerText: invBannerText, invBannerClose: invBannerClose,
      invSearch: invSearch, invSearchClear: invSearchClear, invTabs: invTabs, invTabInv: invTabInv, invTabAq: invTabAq,
      invRarityBtn: invRarityBtn, invRarityMenu: invRarityMenu, invQualityBtn: invQualityBtn, invQualityMenu: invQualityMenu,
      invShinyBtn: invShinyBtn, invShardsBtn: invShardsBtn, invKeptBtn: invKeptBtn, invSortSel: invSortSel, invDirBtn: invDirBtn,
      invSmartBtn: invSmartBtn, invClearBtn: invClearBtn, invSelText: invSelText,
      invListHead: invListHead, invSelectVisible: invSelectVisible, invList: invList, invMore: invMore,
      invEmpty: invEmpty, invEmptyText: invEmptyText, invEmptyBtn: invEmptyBtn, invOpenGameBtn: invOpenGameBtn,
      invRulesLine: invRulesLine, invRulesBtn: invRulesBtn, invRulesPop: invRulesPop,
      invMoveBtn: invMoveBtn, invSellBtn: invSellBtn, invHint: invHint, invReviewHost: invReviewHost,
      diagPos: diagPos,
      perfLine: perfLine, accLine: accLine, accMore: accMore, perfMore: perfMore, perfRate: perfRate, detectorLine: detectorLine, diagBody: diagSec.body, diagHold: diagHold, diagStall: diagStall, diagGift: diagGift, diagTravel: diagTravel, diagBlind: diagBlind, perfJson: perfJson
    });

    inlinePromptCancel.addEventListener('click', function () {
      var cb = ui.inlinePromptOnCancel;
      hideInlinePrompt();
      if (cb) cb();
    });
    inlinePromptExtra.addEventListener('click', function () {
      var cb = ui.inlinePromptOnExtra;
      if (cb) cb();
    });
    inlinePromptOk.addEventListener('click', function () {
      var cb = ui.inlinePromptOnOk;
      var val = inlinePromptIn.value;
      hideInlinePrompt();
      if (cb) cb(val);
    });
    inlinePromptIn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); inlinePromptOk.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); hideInlinePrompt(); }
    });

    // ---- fish inventory sheet wiring ----
    invSearch.addEventListener('input', function () {
      invState.query = String(invSearch.value || '').slice(0, 80);
      invRender(true);
    });
    // Typing in the sheet search must never reach the game's document-level hotkeys.
    ['keydown', 'keyup', 'keypress'].forEach(function (type) {
      invSearch.addEventListener(type, function (e) { e.stopPropagation(); }, false);
    });
    invSearchClear.addEventListener('click', function () {
      invState.query = '';
      invSearch.value = '';
      invRender(true);
      try { invSearch.focus(); } catch (e) {}
    });
    invTabInv.addEventListener('click', function () { invSetView('inventory'); });
    invTabAq.addEventListener('click', function () { invSetView('aquarium'); });
    invRarityBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = invRarityMenu.classList.contains('hide');
      invCloseMenus();
      if (open) { invRarityMenu.classList.remove('hide'); invRarityBtn.setAttribute('aria-expanded', 'true'); }
    });
    invQualityBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = invQualityMenu.classList.contains('hide');
      invCloseMenus();
      if (open) { invQualityMenu.classList.remove('hide'); invQualityBtn.setAttribute('aria-expanded', 'true'); }
    });
    invRulesBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = invRulesPop.classList.contains('hide');
      invCloseMenus();
      if (open) { invRulesPop.classList.remove('hide'); invRulesBtn.setAttribute('aria-expanded', 'true'); }
    });
    invShinyBtn.addEventListener('click', function () { invState.shinyOnly = !invState.shinyOnly; invRender(true); });
    invShardsBtn.addEventListener('click', function () { invState.shardsOnly = !invState.shardsOnly; invRender(true); });
    invKeptBtn.addEventListener('click', function () { invState.keptOnly = !invState.keptOnly; invRender(true); });
    invSortSel.addEventListener('change', function () { invState.sort = invSortSel.value || 'value'; invRender(true); });
    invDirBtn.addEventListener('click', function () { invState.dir = invState.dir === 'desc' ? 'asc' : 'desc'; invRender(true); });
    invSmartBtn.addEventListener('click', function () {
      var Inv = window.AutoFishGameInventory;
      if (!Inv || typeof Inv.smartSellPlan !== 'function') return;
      var plan = Inv.smartSellPlan(invRows, invRules());
      invState.view = 'inventory';
      invSelection = {};
      for (var i = 0; i < plan.picks.length; i++) invSelection[plan.picks[i]] = true;
      invPruneSelection();
      invRender(true);
    });
    invClearBtn.addEventListener('click', function () {
      invSelection = {};
      invRender(false);
    });
    invSelectVisible.addEventListener('change', function () {
      var page = invFilteredRows().slice(0, invRendered);
      if (invSelectVisible.checked) {
        for (var i = 0; i < page.length; i++) if (!page[i].protected) invSelection[page[i].key] = true;
      } else {
        for (var j = 0; j < page.length; j++) if (!page[j].protected) delete invSelection[page[j].key];
      }
      invRender(false);
    });
    invMore.addEventListener('click', function () {
      invRendered = Math.min(INV_CAP, invRendered + INV_PAGE);
      invRender(false);
    });
    invList.addEventListener('scroll', function () {
      try {
        if (invRendered >= INV_CAP) return;
        if (invList.scrollTop + invList.clientHeight < invList.scrollHeight - 120) return;
        var filtered = invFilteredRows();
        if (filtered.length > invRendered) {
          invRendered = Math.min(INV_CAP, invRendered + INV_PAGE);
          invRender(false);
        }
      } catch (e) {}
    }, { passive: true });
    invMoveBtn.addEventListener('click', function () {
      invOpenReview(invState.view === 'aquarium' ? 'move-back' : 'move-in');
    });
    invSellBtn.addEventListener('click', function () { invOpenReview('sell'); });
    invSheet.addEventListener('click', function (e) {
      var target = /** @type {any} */ (e.target);
      if (target === invSheet) { invCloseSheet(); return; }
      var path = (e.composedPath && e.composedPath()) || [];
      var inMenu = false;
      for (var i = 0; i < path.length; i++) {
        var node = /** @type {any} */ (path[i]);
        if (node && node.classList && node.classList.contains('inv-menu-wrap')) { inMenu = true; break; }
      }
      if (!inMenu) invCloseMenus();
    });
    invSheet.addEventListener('keydown', invHandleKey);
    invRefreshCount();
    if (window.__panel) {
      window.__panel.openInventory = invOpenSheet;
      window.__panel.closeInventory = invCloseSheet;
      window.__panel.inventoryState = invDebugState;
    }

    // stop the game seeing our clicks (bubble phase: our handlers already ran)
    // Keyboard events are part of the island: typing "betta" in the trophy search must not reach
    // the game's document-level hotkeys. Bubble phase, so the panel's own handlers run first.
    ['pointerdown', 'pointerup', 'click', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel', 'keydown', 'keyup', 'keypress'].forEach(function (type) {
      if (host) host.addEventListener(type, function (e) { e.stopPropagation(); }, false);
    });
    if (host) host.addEventListener('contextmenu', function (e) {
      // Native Copy Image / Save Image As only needs the browser menu. Shadow DOM retargets
      // e.target to the host, so the real path decides: the lightbox image is allowed, every
      // other right-click stays swallowed before the game can see it.
      var path = (e.composedPath && e.composedPath()) || [];
      var first = /** @type {any} */ (path[0]);
      var nativeImage = !!(first && first.classList && first.classList.contains('trophy-lb-img'));
      if (!nativeImage) e.preventDefault();
    });

    min.addEventListener('click', function () { userExpanded = false; setCollapsed(true); });
    pill.addEventListener('click', function () { userExpanded = true; setCollapsed(false); });
    perfBox.addEventListener('click', function () { togglePerf(); });
    perfBox.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      togglePerf();
    });
    function togglePerf() {
      // Expand, then read: the report is a snapshot of the last ~10 s, not a live feed. The text
      // is cached by a deep comparison of the raw report, so reopening an unchanged report does
      // not rebuild its JSON; a paint never formats it at all.
      var hidden = perfJson.classList.toggle('hide');
      perfBox.setAttribute('aria-expanded', hidden ? 'false' : 'true');
      if (!hidden) {
        try {
          var f = fish();
          var rep = {
            perf: f.perf(),
            accuracy: f.accuracy ? f.accuracy() : null,
            calibration: f.calibration ? f.calibration() : null,
            detectorHealth: detectorHealthNow(),
          };
          if (diagMemo.jsonText == null || !samePlain(rep, diagMemo.jsonData)) {
            diagMemo.jsonData = clonePlain(rep);
            diagMemo.jsonText = JSON.stringify(rep, null, 1);
            diagMemo.jsonFormats++;
          }
          setDomText(perfJson, diagMemo.jsonText);
        } catch (e) { setDomText(perfJson, String((e && e.message) || e)); }
      }
      layoutDirty = true;
      place();
    }
    primary.addEventListener('click', function () {
      unlockAudio();
      var at = Date.now();
      if (state.phase === 'running') dispatch({ type: 'pause', at: at });
      else if (state.phase === 'paused') {
        // The only recovery from a missing game result is a page reload. Do not offer a Resume
        // that the reducer has to refuse: make the action the button names.
        if (resultMissingNow()) {
          reloadStuckCatch();
          return;
        }
        dispatch({ type: 'resume', at: at });
      }
      else if (state.phase === 'waiting') dispatch({ type: 'stop', at: at, reason: 'user' });
      else dispatch({ type: 'start', at: at });
    });
    secondary.addEventListener('click', function () {
      var at = Date.now();
      if (state.phase === 'cooldown') {
        showInlinePrompt({
          msg: 'Skip this self-imposed cooldown and start fishing now?',
          confirmLabel: 'Start now',
          onOk: function () {
            var nowAt = Date.now();
            dispatch({ type: 'skip-cooldown', at: nowAt });
            dispatch({ type: 'start', at: nowAt });
          }
        });
        return;
      }
      dispatch({ type: 'stop', at: at, reason: 'user' });
    });
    modeToggle.addEventListener('click', function () {
      var next = state.mode === 'flow' ? 'timed' : 'flow';
      dispatch({ type: 'config', at: Date.now(), patch: { mode: next } });
      try {
        if (window.__fish && window.__fish.tune && (state.phase === 'running' || state.phase === 'paused')) {
          window.__fish.tune({ maxMinutes: next === 'flow' ? 0 : Math.ceil(state.durationMs / 60000) + 2 });
        }
      } catch (e) {}
      savePrefs();
      markPanelDirty();
    });
    winToggle.addEventListener('click', function () {
      dispatch({ type: 'config', at: Date.now(), patch: { window: { on: !state.window.on } } });
      savePrefs();
    });
    upsellToggle.addEventListener('click', function () {
      setUpsellHidden(!upsellOn);
      savePrefs();
    });
    focusToggle.addEventListener('click', function () {
      focusPref = !focusOn;   // the setting, not the live hold
      setFocusMode(focusPref);
      savePrefs();
    });
    pipToggle.addEventListener('click', togglePip);
    claimToggle.addEventListener('click', function () {
      autoClaimPref = !autoClaimPref;
      if (autoClaimPref) armClaimPasses(); else disarmClaimPasses();
      savePrefs();
      renderClaimToggle();
    });
    chainToggle.addEventListener('click', function () {
      dispatch({ type: 'config', at: Date.now(), patch: { chain: !state.chain } });
      savePrefs();
    });
    reloadSelect.addEventListener('change', function () {
      var next = String(reloadSelect.value || 'ask');
      continueAfterReload = (next === 'off' || next === 'auto') ? next : 'ask';
      reloadSelect.value = continueAfterReload;
      if (window.__panel) {
        window.__panel.continueAfterReload = continueAfterReload;
        window.__panel.resumeAfterReload = continueAfterReload !== 'off';
      }
      savePrefs();
      markPanelDirty();
    });
    recoverToggle.addEventListener('click', function () {
      var wasOn = autoRecoverOn();
      if (window.__panel) window.__panel.autoRecover = !wasOn;
      if (wasOn) cancelSoftRepair();
      savePrefs();
      markPanelDirty();
    });
    inPlaceToggle.addEventListener('click', function () {
      var next = !inPlaceOn();
      if (window.__panel) window.__panel.inPlaceRecover = next;
      tuneInPlace(next);
      savePrefs();
      markPanelDirty();
    });
    seatSelect.addEventListener('change', function () {
      var next = String(seatSelect.value || '');
      returnSpotPref = (next && resolveReturnSpot(next)) ? next : '';
      seatSelect.value = returnSpotPref;
      savePrefs();
      markPanelDirty();
    });
    chimeToggle.addEventListener('click', function () {
      rareChimePref = !rareChimePref;
      if (window.__panel) window.__panel.rareChime = rareChimePref;
      if (rareChimePref) {
        unlockAudio();
        // A first-time enable should not leave the master on with every motif muted. Once a tier
        // map has been saved, an all-muted choice is deliberate and must survive a master-cycle.
        var anyTier = CHIME_TIER_KEYS.some(function (kind) { return rareChimeTiers[kind]; });
        if (!anyTier && !rareChimeTiersStored) {
          CHIME_TIER_KEYS.forEach(function (kind) { rareChimeTiers[kind] = true; });
          rareChimeTiersStored = true;
        }
        syncChimeTierButtons();
        if (window.__panel) window.__panel.rareChimeTiers = Object.assign({}, rareChimeTiers);
        playCatchChime('legendary', true);
      }
      savePrefs();
      markPanelDirty();
    });
    captureRow.addEventListener('click', function () {
      if (!overnightPref && !captureServer()) {
        openCapturePrompt(function () {
          overnightPref = true;
          captureClearBackoff();
          syncCaptureUrl();
          savePrefs();
          armOvernight();
          markPanelDirty();
        });
        return;
      }
      var next = !overnightPref;
      overnightPref = next;
      captureClearBackoff();
      syncCaptureUrl();
      savePrefs();
      if (next) armOvernight(); else disarmOvernight();
      markPanelDirty();
    });
    // An amber line is the one place that knows the address is the problem; clicking it asks for a
    // corrected origin without needing to turn the capture off first (or hand-edit the stored pref).
    // A healthy green line opens the local fishserve dashboard in a new tab.
    captureLine.addEventListener('click', function () {
      if (captureEditReady) editCaptureAddress();
      else if (captureDashReady && captureServer()) window.open(captureServer() + '/dashboard', '_blank', 'noopener');
    });
    captureLine.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (captureEditReady) {
        e.preventDefault();
        editCaptureAddress();
      } else if (captureDashReady && captureServer()) {
        e.preventDefault();
        window.open(captureServer() + '/dashboard', '_blank', 'noopener');
      }
    });
    profSel.addEventListener('change', function () {
      if (!switchProfile(profSel.value)) {
        profSel.value = profileName();
        markPanelDirty();
      }
    });
    profAdd.addEventListener('click', function () {
      if (activePhase()) { banner = 'stop the session before switching profiles'; markPanelDirty(); return; }
      showInlinePrompt({
        msg: 'New profile name (its own catch history and daily budget):',
        input: true,
        value: 'alt',
        placeholder: 'profile name',
        confirmLabel: 'Create',
        onOk: function (rawName) {
          var name = String(rawName || '').trim();
          if (!name) return;
          switchProfile(name);
        }
      });
    });
    profReset.addEventListener('click', function () {
      var f = fish();
      if (!f || !f.logReset) return;
      var name = f.logProfile();
      showInlinePrompt({
        msg: 'Clear the catch history for "' + name + '"? This cannot be undone.',
        confirmLabel: 'Clear history',
        danger: true,
        onOk: function () {
          if (f.logReset) f.logReset();
          banner = 'catch history cleared for ' + name;
          renderLog();
          markPanelDirty();
        }
      });
    });
    trophyRowBtn.addEventListener('click', function () { openTrophyPop('all'); });
    logCsvBtn.addEventListener('click', downloadLedgerCsv);
    logToggle.addEventListener('click', function () {
      logScope = logScope === 'today' ? 'all' : 'today';
      renderLog();
    });
    tierCells.forEach(function (cell) {
      // HAL and CHR share the existing combined event filter instead of adding a second tab to
      // the 264px viewer. Both cells open it, from a pointer or the keyboard.
      var eventCell = cell.name === 'Halloween' || cell.name === 'Christmas';
      if (!eventCell && cell.name !== 'Epic' && cell.name !== 'Legendary' && cell.name !== 'Secret') return;
      var target = eventCell ? 'event' : cell.name;
      var box = cell.num.parentElement;
      if (!box) return;
      box.classList.add('clickable');
      box.setAttribute('role', 'button');
      box.setAttribute('aria-label', eventCell
        ? 'View 24-hour Halloween and Christmas trophy cards'
        : 'View 24-hour ' + cell.name + ' trophy cards');
      box.title = eventCell
        ? 'Halloween and Christmas caught · click to view saved cards (24h)'
        : 'View saved ' + cell.name + ' trophy cards (24h)';
      box.tabIndex = 0;
      box.addEventListener('click', function () { openTrophyPop(target); });
      box.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        openTrophyPop(target);
      });
    });
    logMeta.classList.add('clickable');
    logMeta.setAttribute('role', 'button');
    logMeta.setAttribute('aria-label', 'View 24-hour Shiny and Golden trophy cards');
    logMeta.tabIndex = 0;
    logMeta.addEventListener('click', function () { openTrophyPop('variant'); });
    logMeta.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      openTrophyPop('variant');
    });
    function closePopWithFocus() {
      closeTrophyPop();
      try { if (ui.trophyRowBtn) ui.trophyRowBtn.focus(); } catch (e) {}
    }
    trophyClose.addEventListener('click', closePopWithFocus);
    trophySearch.addEventListener('input', function () {
      trophyQuery = trophySearch.value;
      trophyKeptLimit = TROPHY_KEPT_PAGE;
      renderTrophyPop();
    });
    trophySortSel.addEventListener('change', function () {
      trophySort = trophySortSel.value || 'newest';
      trophyKeptLimit = TROPHY_KEPT_PAGE;
      renderTrophyPop();
    });
    trophyLbMeta.addEventListener('click', function (e) { e.stopPropagation(); });
    // A pointer resting on the card or the dock is still reading. One hover flag covers both, so a
    // return within the window cancels the leave timer and a close/reopen starts clean.
    [trophyLbFoot, trophyLbStage].forEach(function (el) {
      el.addEventListener('pointerenter', function () { setTrophyLbHover(true); });
      el.addEventListener('pointerleave', function () { setTrophyLbHover(false); });
    });
    trophyLbFoot.addEventListener('focusin', function () { showTrophyLbChrome(); });
    trophyLbFoot.addEventListener('focusout', function () {
      if (trophyLightboxOpen) armTrophyLbIdle(LB_IDLE_MS);
    });
    trophyLightbox.addEventListener('pointermove', function () { showTrophyLbChrome(); });
    trophyLightbox.addEventListener('pointerdown', function () { showTrophyLbChrome(); });
    trophyLightbox.addEventListener('wheel', function () { showTrophyLbChrome(); }, { passive: true });
    trophyLightbox.addEventListener('focusin', function () { showTrophyLbChrome(); });
    trophyLightbox.addEventListener('pointerleave', function () {
      if (trophyLightboxOpen) armTrophyLbIdle(LB_IDLE_MS);
    });
    trophyLbKeep.addEventListener('click', function (e) {
      e.stopPropagation();
      var rec = trophyCurrentRows[trophyLightboxIdx];
      if (rec) setTrophyKeep(rec, !rec.keep);
    });
    trophyLbDownload.addEventListener('click', function (e) {
      e.stopPropagation();
      downloadTrophyPng(trophyCurrentRows[trophyLightboxIdx]);
    });
    trophyLbPrev.addEventListener('click', function (e) {
      e.stopPropagation();
      trophyLightboxIdx--;
      trophyLightboxSlide = 'prev';
      renderTrophyLightbox();
    });
    trophyLbNext.addEventListener('click', function (e) {
      e.stopPropagation();
      trophyLightboxIdx++;
      trophyLightboxSlide = 'next';
      renderTrophyLightbox();
    });
    trophyLbClose.addEventListener('click', function (e) {
      e.stopPropagation();
      closeTrophyLightbox();
    });
    trophyLightbox.addEventListener('click', function (e) {
      if (e.target !== trophyLightbox) {
        showTrophyLbChrome();
        return;
      }
      closeTrophyLightbox();
    });
    trophyLightbox.addEventListener('keydown', function (e) {
      if (!trophyLightboxOpen) return;
      showTrophyLbChrome();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        trophyLightboxIdx--;
        trophyLightboxSlide = 'prev';
        renderTrophyLightbox();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        trophyLightboxIdx++;
        trophyLightboxSlide = 'next';
        renderTrophyLightbox();
        return;
      }
      if (e.key === 'Escape' || ((e.key === 'Enter' || e.key === ' ') && e.target === trophyLightbox)) {
        e.preventDefault();
        e.stopPropagation();
        closeTrophyLightbox();
        return;
      }
      if (e.key === 'Tab') {
        var lbFocusables = Array.prototype.filter.call(
          trophyLightbox.querySelectorAll('button:not(:disabled)'),
          function (b) {
            return !b.classList.contains('hide') && b.offsetParent !== null &&
              window.getComputedStyle(b).visibility !== 'hidden';
          }
        );
        if (!lbFocusables.length) {
          e.preventDefault();
          trophyLightbox.focus();
          return;
        }
        var lbFirst = lbFocusables[0], lbLast = lbFocusables[lbFocusables.length - 1];
        var lbActive = (root && root.activeElement) || document.activeElement;
        if (e.shiftKey && (lbActive === lbFirst || !trophyLightbox.contains(lbActive))) {
          e.preventDefault();
          lbLast.focus();
        } else if (!e.shiftKey && (lbActive === lbLast || !trophyLightbox.contains(lbActive))) {
          e.preventDefault();
          lbFirst.focus();
        }
      }
    });
    wrap.addEventListener('keydown', function (e) {
      if (trophyLightboxOpen || !trophyPopOpen) return;
      if (e.key === 'Escape' && trophyPopOpen) {
        e.preventDefault();
        e.stopPropagation();
        closePopWithFocus();
        return;
      }
      if (e.key === 'Tab') {
        var focusables = Array.prototype.filter.call(
          trophyPop.querySelectorAll('button:not(:disabled)'),
          function (b) { return b.offsetParent !== null; }
        );
        if (!focusables.length) {
          e.preventDefault();
          trophyPop.focus();
          return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        var active = (root && root.activeElement) || document.activeElement;
        if (e.shiftKey && (active === first || !trophyPop.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !trophyPop.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    });
    trophyClean.addEventListener('click', function () {
      if (trophyCleanBusy) return;
      if (Date.now() > cleanConfirmUntil) {
        cleanConfirmUntil = Date.now() + 3000;
        trophyClean.textContent = 'clean?';
        trophyClean.classList.add('armed');
        if (cleanConfirmTimer) clearTimeout(cleanConfirmTimer);
        cleanConfirmTimer = setTimeout(resetCleanConfirm, 3000);
        return;
      }
      resetCleanConfirm();
      cleanSavedTrophies(profileName());
    });
    trophyRestore.addEventListener('click', function () {
      if (trophyCleanBusy) return;
      restoreTrophyOriginals(profileName());
    });
    trophyClear.addEventListener('click', function () {
      if (Date.now() > clearConfirmUntil) {
        clearConfirmUntil = Date.now() + 3000;
        trophyClear.textContent = 'confirm?';
        trophyClear.classList.add('armed');
        if (clearConfirmTimer) clearTimeout(clearConfirmTimer);
        clearConfirmTimer = setTimeout(resetClearConfirm, 3000);
        return;
      }
      resetClearConfirm();
      var clearingKept = trophyFilter === 'kept';
      clearTrophyCards(profileName(), clearingKept ? 'kept' : 'cards');
      trophyStatus.textContent = clearingKept ? 'Cleared kept trophy cards.' : 'Cleared 24h trophy cards.';
      trophyStatus.classList.remove('hide');
      if (trophyStatusTimer) clearTimeout(trophyStatusTimer);
      trophyStatusTimer = setTimeout(function () {
        if (trophyPopOpen) trophyStatus.classList.add('hide');
      }, 3000);
    });
    head.addEventListener('pointerdown', startDrag);
    fillProfiles();

    restorePosition();
    markPanelDirty();
  }

  /**
   * One folded tier-2 block: a header the user can open, and the rows it owns.
   *
   * The panel used to put ten controls, a ledger and a frame report in one column, so the one
   * decision a running session asks - Start or Pause - carried the same weight as the daily cap.
   * A real <button> header (never a div, so Enter and Space work) keeps the rows in the DOM but
   * out of the glance. place() is re-run because opening one changes the card's height.
   */
  /** @type {Array<{ box: HTMLElement, rows: HTMLElement, toggle: HTMLElement }>} */
  var accordionSections = [];

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function setSectionOpen(entry, open) {
    var rows = entry.rows;
    entry.box.classList.toggle('open', open);
    entry.toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    // max-height/opacity keeps the section out of sight, but only inert removes its controls
    // from the tab order and the accessibility tree while it is closed.
    rows.toggleAttribute('inert', !open);
    rows.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
      rows.classList.add('is-open');
      if (reducedMotion()) { rows.style.maxHeight = 'none'; return; }
      rows.style.maxHeight = rows.scrollHeight + 'px';
      var done = function (e) {
        if (e.propertyName !== 'max-height') return;
        rows.removeEventListener('transitionend', done);
        if (rows.classList.contains('is-open')) rows.style.maxHeight = 'none';
      };
      rows.addEventListener('transitionend', done);
    } else {
      if (reducedMotion()) { rows.classList.remove('is-open'); rows.style.maxHeight = ''; return; }
      if (rows.classList.contains('is-open')) {
        rows.style.maxHeight = rows.scrollHeight + 'px';
        // Force the browser to accept the starting height before collapsing it.
        void rows.offsetHeight;
        rows.classList.remove('is-open');
        rows.style.maxHeight = '0px';
      }
    }
  }

  /**
   * @param {string} title
   * @param {string} [iconName]
   */
  function section(title, iconName) {
    var box = el('div', 'sec');
    var toggle = el('button', 'sechead');
    var chev = uiIcon('chevron_right', 'chev');
    var name = el('span', null, title);
    toggle.append(chev);
    if (iconName) toggle.append(uiIcon(iconName, 'sm'));
    toggle.append(name);
    toggle.setAttribute('aria-expanded', 'false');
    var rows = el('div', 'secbody');
    rows.setAttribute('inert', '');
    rows.setAttribute('aria-hidden', 'true');
    var entry = { box: box, rows: rows, toggle: toggle };
    accordionSections.push(entry);
    toggle.addEventListener('click', function () {
      var open = !box.classList.contains('open');
      if (open) {
        accordionSections.forEach(function (other) {
          if (other !== entry && other.box.classList.contains('open')) setSectionOpen(other, false);
        });
      }
      setSectionOpen(entry, open);
      layoutDirty = true;
      place();
    });
    box.append(toggle, rows);
    return { el: box, body: rows };
  }

  function meter(name, labelText) {
    var row = el('div', 'm');
    var label = el('span', null, labelText || name);
    var value = el('b', null, '—');
    row.append(label, value);
    ui['m' + name.charAt(0).toUpperCase() + name.slice(1)] = value;
    return row;
  }

  function stepperRow(labelText, key) {
    var row = el('div', 'row');
    var label = el('div', 'label', labelText);
    var box = el('div', 'step');
    var minus = el('button', null, '−');
    minus.type = 'button';
    minus.setAttribute('aria-label', 'Decrease ' + labelText);
    var val = el('input', 'val');
    var plus = el('button', null, '+');
    plus.type = 'button';
    plus.setAttribute('aria-label', 'Increase ' + labelText);
    var conf = keyConf(key);
    var hints = {
      dur: 'one session length; Pause holds it without ending it',
      cool: 'rest after Stop or a finished run; a daily-cap or clock-window stop does not use it',
      cap: 'maximum fishing TIME per day, not a fish count; 24 h is allowed',
      hidden: 'stop the run after the tab stays hidden this long (off pauses without stopping)'
    };
    label.title = hints[key] || '';
    val.type = 'text';
    val.inputMode = 'text';
    val.autocomplete = 'off';
    val.spellcheck = false;
    val.title = (conf.min === 0 ? 'off' : minutesText(conf.min)) + ' – ' + minutesText(conf.max) + ' — type a value (90, 1h 30) or use the buttons';
    val.setAttribute('aria-label', labelText + ' duration');
    box.append(minus, val, plus);
    row.append(label, box);
    ui[key] = { val: val, minus: minus, plus: plus, key: key };
    bindStep(minus, plus, key, -1, 1);
    bindTyped(val, key);
    return row;
  }

  function stepper(labelText, minutes) {
    var label = el('input', 'val');
    label.type = 'text';
    label.inputMode = 'text';
    label.autocomplete = 'off';
    label.spellcheck = false;
    label.title = 'HH:MM — type a time or use the buttons';
    label.setAttribute('aria-label', 'clock window ' + labelText);
    var box = el('div', 'step');
    var minus = el('button', null, '−');
    minus.type = 'button';
    minus.setAttribute('aria-label', 'Earlier clock ' + labelText);
    var plus = el('button', null, '+');
    plus.type = 'button';
    plus.setAttribute('aria-label', 'Later clock ' + labelText);
    box.style.flex = '1';
    box.append(minus, label, plus);
    ui['time_' + labelText] = { val: label, minus: minus, plus: plus, which: labelText, step: minutes };
    bindClock(minus, plus, labelText, minutes, label);
    return box;
  }

  /** Press-and-hold with acceleration, so 5-minute steps can still cross an hour. */
  function bindStep(minus, plus, key, dl, dr) {
    /** @type {number | null} */
    var timer = null;
    var speed = 0;
    function apply(delta) {
      var conf = keyConf(key);
      var next = clamp(state[conf.field] + delta * conf.unit, conf.min, conf.max);
      if (next === state[conf.field]) return;
      var patch = {};
      patch[conf.field] = next;
      dispatch({ type: 'config', at: Date.now(), patch: patch });
      // pointerdown prevents the default focus change, so the input can still be focused here and
      // render() would leave its stale text alone. The stepper owns this value; write it directly.
      if (ui[key] && ui[key].val) ui[key].val.value = stepperText(key, next);
      savePrefs();
    }
    function hold(delta) {
      apply(delta);
      speed = 0;
      timer = setInterval(function () {
        speed++;
        if (speed % 4 === 0) apply(delta);          // ~4x after a second of holding
      }, 60);
    }
    function stop() { if (timer) clearInterval(timer); timer = null; }
    [[minus, dl], [plus, dr]].forEach(function (pair) {
      var btn = pair[0], delta = pair[1];
      btn.addEventListener('pointerdown', function (e) { e.preventDefault(); hold(delta); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { btn.addEventListener(t, stop); });
    });
    // a release outside the button must stop the repeat too, or the value keeps climbing
    document.addEventListener('pointerup', stop, true);
    document.addEventListener('pointercancel', stop, true);
  }

  /** "90", "90 min", "1h 30", "1:30" -> minutes. Null means the text is not a duration. */
  function parseMinutes(text) {
    var s = String(text == null ? '' : text).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!s) return null;
    var m = /^(\d+)\s*(?:m|min|mins|minute|minutes)?$/.exec(s);
    if (m) return Number(m[1]);
    m = /^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)$/.exec(s);
    if (m) return Math.round(Number(m[1]) * 60);
    m = /^(\d+)\s*h\s*(\d{1,2})?\s*(?:m|min|mins)?$/.exec(s);
    if (m) return Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0);
    m = /^(\d+):(\d{1,2})$/.exec(s);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    return null;
  }

  /** Typing is the shortcut the steppers never had: exact minutes, no 40 clicks to 50. */
  function bindTyped(input, key) {
    function commit() {
      var conf = keyConf(key);
      var raw = String(input.value || '').trim().toLowerCase();
      var minutes = (key === 'hidden' && (raw === 'off' || raw === 'none')) ? 0 : parseMinutes(input.value);
      if (minutes == null) {
        input.value = stepperText(key, state[conf.field]);
        input.removeAttribute('aria-invalid');
        showTempBanner('invalid duration — try 90, 1h 30, or off', '', 4000);
        return;
      }
      input.removeAttribute('aria-invalid');
      var next = clamp(Math.round(minutes * 60000), conf.min, conf.max);
      if (next !== state[conf.field]) {
        var patch = {};
        patch[conf.field] = next;
        dispatch({ type: 'config', at: Date.now(), patch: patch });
        savePrefs();
      }
      input.value = stepperText(key, next);
      markPanelDirty();
    }
    input.addEventListener('focus', function () { input.select(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    input.addEventListener('input', function () { input.removeAttribute('aria-invalid'); });
    // 'change' already fires on blur when the value changed. Keeping a second blur commit would
    // immediately re-parse the restored old value and clear the aria-invalid marker, so a rejected
    // entry would look like it had been accepted.
    input.addEventListener('change', commit);
  }

  // Ranges are for people who want to leave it fishing overnight: a 12 h session and a
  // 24 h daily cap are reachable, and the cooldown can go down to one minute. keyConf is the
  // single source of those bounds: the steppers and the typed inputs both read it.
  function keyConf(key) {
    if (key === 'dur') return { field: 'durationMs', min: 5 * 60000, max: 720 * 60000, unit: 5 * 60000 };
    if (key === 'cool') return { field: 'cooldownMs', min: 1 * 60000, max: 120 * 60000, unit: 1 * 60000 };
    if (key === 'hidden') return { field: 'hiddenStopMs', min: 0, max: 60 * 60000, unit: 1 * 60000 };
    return { field: 'dailyCapMs', min: 30 * 60000, max: 1440 * 60000, unit: 60 * 60000 };
  }

  function stepperText(key, ms) {
    return (key === 'hidden' && ms === 0) ? 'off' : minutesText(ms);
  }

  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

  /** Strict version for a typed clock value: a typo must not silently become midnight. */
  function parseClockInput(text) {
    var m = /^(\d{1,2}):(\d{1,2})$/.exec(String(text == null ? '' : text).trim());
    if (!m) return null;
    var h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return clockText(h * 60 + min);
  }
  function clockText(minutesOfDay) {
    var m = ((minutesOfDay % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }

  function bindClock(minus, plus, which, stepMinutes, input) {
    function key() { return which === 'from' ? 'start' : 'stop'; }
    function apply(next) {
      if (next === state.window[key()]) return;
      var patch = { window: { on: state.window.on, start: state.window.start, stop: state.window.stop } };
      patch.window[key()] = next;
      dispatch({ type: 'config', at: Date.now(), patch: patch });
      savePrefs();
      input.value = next;   // same focus issue as the minute steppers
    }
    function nudge(delta) {
      var next = clockText(/** @type {AutoFishSessionApi} */ (window.AutoFishSession).parseClock(state.window[key()]) + delta * stepMinutes);
      apply(next);
    }
    minus.addEventListener('click', function () { nudge(-1); });
    plus.addEventListener('click', function () { nudge(1); });
    input.addEventListener('focus', function () { input.select(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    input.addEventListener('change', commit);
    input.addEventListener('input', function () { input.removeAttribute('aria-invalid'); });
    function commit() {
      var next = parseClockInput(input.value);
      if (!next) {
        input.value = state.window[key()];
        input.removeAttribute('aria-invalid');
        showTempBanner('invalid time — enter HH:MM (24-hour)', '', 4000);
        return;
      }
      input.removeAttribute('aria-invalid');
      apply(next);
      input.value = state.window[key()];
    }
  }

  /* ------------------------------------------------------------ render ---- */

  function minutesText(ms) {
    var total = Math.max(0, Math.round(ms / 60000));
    if (total >= 60) return Math.floor(total / 60) + 'h ' + String(total % 60).padStart(2, '0');
    return total + ' min';
  }

  /** The exact left/status string the controls row displays; shared with panelSignature(). */
  function leftTextNow() {
    var flow = state.mode === 'flow';
    var phase = state.phase;
    if (flow) {
      if (phase === 'running') return minutesText(state.fishingMs) + ' flow';
      if (phase === 'paused') return minutesText(state.fishingMs) + ' paused';
      return 'flow';
    }
    if (phase === 'running') return minutesText(state.durationMs - state.fishingMs) + ' left';
    if (phase === 'paused') return minutesText(state.durationMs - state.fishingMs) + ' paused';
    if (phase === 'cooldown' && state.cooldownUntil) return minutesText(state.cooldownUntil - Date.now()) + ' cooling';
    if (phase === 'waiting') return 'at ' + state.window.start;
    return minutesText(state.durationMs);
  }

  /** The exact today string the meters display; shared with panelSignature(). */
  function todayTextNow() {
    var base = minutesText((state.todayMs || 0) + todaySessionMs());
    return state.mode === 'flow' ? base : base + ' / ' + minutesText(state.dailyCapMs);
  }

  /** True while the user is editing this field; a tick must not overwrite a half-typed value. */
  function focused(node) {
    try { return !!root && root.activeElement === node; } catch (e) { return false; }
  }

  /**
   * The UNK cell's tooltip. The raw unknown map is cumulative, so a name the catalogue has since
   * learned keeps its old count; the worklist is what makes today's gap legible - normally one
   * open name behind every historical one.
   */
  function unknownTitle(w) {
    if (!w || !w.names) return 'caught and logged, but the card printed no rarity and the species is not in the built-in catalogue';
    var open = w.open || [];
    var rest = w.names - open.length;
    if (!open.length) return 'no open gaps - all ' + w.names + ' historical unknown names are resolved, fragments or non-fish';
    if (open.length > 1) {
      var catches = open.reduce(function (sum, e) { return sum + e.n; }, 0);
      return open.length + ' open gaps · ' + catches + ' catches · ' + rest + ' of ' + w.names +
        ' historical names are resolved, fragments or non-fish';
    }
    var top = open[0];
    var when = top.last ? new Date(top.last).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
    return '1 open gap · ' + top.name + ' (' + top.n + ' catches' + (when ? ', last ' + when : '') + ') · ' +
      rest + ' of ' + w.names + ' historical names are resolved, fragments or non-fish';
  }

  /** The already-cached F.log() summary; never scan localStorage from this file. */
  function currentLog() {
    try { return (fish() && fish().log) ? fish().log() : null; } catch (e) { return null; }
  }

  /** One receipt boundary, one ledger projection. Absent or malformed means "do not claim". */
  function receiptNewSpecies(r, c) {
    var api = /** @type {any} */ (window.AutoFishLedger);
    if (!r || !c || typeof r.endedAt !== 'number' || !isFinite(r.endedAt) || !api || !api.speciesNewSince) return null;
    try { return api.speciesNewSince(c, r.startedAt, r.endedAt); } catch (e) { return null; }
  }

  /** Paint missing fish names as individual spans colored by their catalogue rarity. */
  function renderMissingNames(container, names) {
    container.textContent = '';
    var api = /** @type {any} */ (window.AutoFishLedger);
    for (var i = 0; i < names.length; i++) {
      if (i) {
        var sep = document.createElement('span');
        sep.className = 'species-missing-sep';
        sep.textContent = ' · ';
        container.appendChild(sep);
      }
      var name = names[i];
      /** @type {any} */
      var info = null;
      try { info = api && api.speciesInfo ? api.speciesInfo(name) : null; } catch (e) { info = null; }
      var rarity = info && info.rarity;
      var span = document.createElement('span');
      span.className = 'species-missing-name';
      span.style.color = (rarity && TIER_COLORS[rarity]) || 'var(--af-muted)';
      if (rarity) span.title = name + ' · ' + rarity;
      span.textContent = name;
      container.appendChild(span);
    }
  }

  /**
   * Species is a read-only completion row. It prefers the game's fishing collection when the
   * core provides one, and falls back to the local ledger with a clear source label.
   */
  /** Compact local date + time for the saved game collection label. */
  function speciesSyncedLabel(ts) {
    if (typeof ts !== 'number' || !isFinite(ts) || ts <= 0) return '';
    try {
      var d = new Date(ts);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + clockTime(ts);
    } catch (e) { return clockTime(ts); }
  }

  function renderSpecies(book) {
    if (!ui.speciesBox) return;
    var local = (book && book.completion) || null;
    var hasGame = !!(book && book.gameCompletion && book.speciesSource !== 'local');
    var cachedGame = hasGame && book.speciesSource === 'game-cache';
    var synced = hasGame && !cachedGame;
    var c = hasGame ? book.gameCompletion : local;
    var speciesHiddenBefore = ui.speciesBox.classList.contains('hide');
    ui.speciesBox.classList.toggle('hide', !c);
    if (speciesHiddenBefore !== !c) layoutDirty = true;
    if (!c) return;
    // Never claim 100% while even one catalogue species is missing: 231/232 rounds to 99.6 and
    // would otherwise print/announce 100% beside a one-name missing list.
    var pct = c.caught >= c.total ? 100 : Math.min(99, Math.round(c.pct || 0));
    var savedLabel = cachedGame ? speciesSyncedLabel(book && book.speciesSyncedAt) : '';
    var sourceLabel = synced ? 'the game collection' : (cachedGame ? 'the saved game collection' : 'the local ledger');
    ui.speciesSummary.textContent = c.caught + '/' + c.total + ' · ' + pct + '%';
    var speciesAria = 'Species completion from ' + sourceLabel + ': ' + c.caught + ' of ' + c.total +
      ' catalogue species, ' + pct + ' percent';
    if (cachedGame) {
      speciesAria += savedLabel ? ', saved ' + savedLabel : ', saved earlier';
      speciesAria += '; Open Town Almanac → Fishing overview to sync';
    }
    ui.speciesHead.setAttribute('aria-label', speciesAria);
    if (synced) {
      ui.speciesHead.title = c.caught + ' of ' + c.total + ' catalogue species in the game\'s fishing collection';
      ui.speciesNote.textContent = profileName() + ' · game collection · synced';
    } else if (cachedGame) {
      ui.speciesHead.title = c.caught + ' of ' + c.total + ' catalogue species in the saved game collection' +
        (savedLabel ? ' (saved ' + savedLabel + ')' : '') +
        '; Open Town Almanac → Fishing overview to sync';
      ui.speciesNote.textContent = profileName() + ' · game collection · saved ' + (savedLabel || 'earlier') +
        ' · Open Town Almanac → Fishing overview to sync';
    } else {
      ui.speciesHead.title = c.caught + ' of ' + c.total + ' catalogue species in this browser profile\'s local ledger';
      ui.speciesNote.textContent = profileName() + ' · local ledger · game data not loaded';
    }
    var tiers = c.byRarity || [];
    ui.speciesTierRows.forEach(function (row) {
      /** @type {SpeciesTierCompletion | null} */
      var tier = null;
      for (var i = 0; i < tiers.length; i++) if (tiers[i].rarity === row.name) { tier = tiers[i]; break; }
      var caught = tier ? tier.caught : 0, total = tier ? tier.total : 0;
      row.count.textContent = caught + '/' + total;
      row.fill.style.width = (tier ? tier.pct : 0) + '%';
      row.count.title = row.name + ': ' + caught + ' of ' + total + ' caught';
      row.row.setAttribute('role', 'group');
      row.row.setAttribute('aria-label', row.name + ': ' + caught + ' of ' + total + ' caught');
    });
    var groups = Array.isArray(c.groups) ? c.groups : null;
    var groupById = {};
    if (groups) {
      for (var gi = 0; gi < groups.length; gi++) {
        if (groups[gi] && groups[gi].id) groupById[groups[gi].id] = groups[gi];
      }
    }
    ui.speciesGroups.classList.toggle('hide', !groups);
    if (groups) {
      ui.speciesGroupRows.forEach(function (row) {
        var caught = 0, total = 0;
        for (var k = 0; k < row.ids.length; k++) {
          var g = groupById[row.ids[k]];
          if (!g) continue;
          caught += g.caught || 0;
          total += g.total || 0;
        }
        var groupPct = total ? +((caught / total) * 100).toFixed(1) : 0;
        row.count.textContent = caught + '/' + total;
        row.fill.style.width = groupPct + '%';
        row.count.title = row.label + ': ' + caught + ' of ' + total + ' caught';
        row.row.setAttribute('aria-label', row.label + ': ' + caught + ' of ' + total + ' caught');
      });
    }
    var localVariants = (local && local.variants) || { shiny: 0, golden: 0 };
    var localUnknown = local ? (local.unknown || 0) : 0;
    var localBits = 'Shiny ' + (localVariants.shiny || 0) + ' · Golden ' + (localVariants.golden || 0) + ' · Unknown ' + localUnknown;
    if (hasGame) {
      var gameShiny = c.variants && typeof c.variants.shiny === 'number' ? c.variants.shiny : 0;
      ui.speciesVariants.textContent = 'Game collection · Shiny ' + gameShiny + ' · Local ledger · ' + localBits;
    } else {
      ui.speciesVariants.textContent = localBits;
    }
    var n = receiptNewSpecies(receiptLatest, local);
    ui.speciesNew.classList.toggle('hide', n == null);
    ui.speciesNew.textContent = n == null ? '' : (hasGame ? 'Local ledger · Last run +' : 'Last run +') + n + ' new species';
    var hideGroupedMissing = function () {
      ui.speciesMissingTotal.classList.add('hide');
      ui.speciesMissingTotal.textContent = '';
      SPECIES_MISSING_GROUP_IDS.forEach(function (id) {
        var block = ui.speciesMissingGroups[id];
        block.block.classList.add('hide');
        block.label.textContent = '';
        block.names.textContent = '';
      });
    };
    var sourceName = synced ? 'the game fishing collection' : (cachedGame ? 'the saved game collection' : 'the local ledger');
    if (!c.caught) {
      // A fresh profile has no names to list yet: keep the missing set empty in the UI while the
      // head still says how many catalogue species remain to find.
      hideGroupedMissing();
      ui.speciesMissingMessage.classList.remove('hide');
      ui.speciesMissingMessage.textContent = 'No species caught yet · ' + c.total + ' to find';
      ui.speciesMissing.title = sourceName + ' has no species yet; the catalogue has ' + c.total + ' species';
    } else if (c.missing && c.missing.length) {
      if (groups) {
        ui.speciesMissingMessage.classList.add('hide');
        ui.speciesMissingMessage.textContent = '';
        ui.speciesMissingTotal.textContent = 'Missing ' + c.missing.length + ' by group';
        ui.speciesMissingTotal.classList.remove('hide');
        var shownGroups = 0;
        SPECIES_MISSING_GROUP_IDS.forEach(function (id) {
          var block = ui.speciesMissingGroups[id];
          var group = groupById[id];
          if (group && group.missing && group.missing.length) {
            block.label.textContent = (group.label || id) + ' (' + group.missing.length + '): ';
            renderMissingNames(block.names, group.missing);
            block.block.classList.remove('hide');
            shownGroups += 1;
          } else {
            block.label.textContent = '';
            block.names.textContent = '';
            block.block.classList.add('hide');
          }
        });
        if (!shownGroups) {
          ui.speciesMissingTotal.classList.add('hide');
          ui.speciesMissingMessage.classList.remove('hide');
          ui.speciesMissingMessage.textContent = 'Missing ' + c.missing.length + ': ' + c.missing.join(' · ');
        }
        ui.speciesMissing.title = 'missing catalogue species from ' + sourceName + ', grouped by location and event, in catalogue order within each group';
      } else {
        hideGroupedMissing();
        ui.speciesMissingMessage.classList.remove('hide');
        ui.speciesMissingMessage.textContent = 'Missing ' + c.missing.length + ': ' + c.missing.join(' · ');
        ui.speciesMissing.title = 'missing catalogue species in catalogue order (Common to Christmas)';
      }
    } else {
      hideGroupedMissing();
      ui.speciesMissingMessage.classList.remove('hide');
      ui.speciesMissingMessage.textContent = 'All ' + c.total + ' species caught';
      ui.speciesMissing.title = 'every catalogue species is in ' + sourceName;
    }
  }

  /**
   * The ledger is the panel's only real history: fill the rarity strip and the last-catch line.
   * Everything here is a read - a broken ledger must never make the panel throw.
   */
  /** Last ledger/view state painted into the catch-log block; identity checks skip unchanged paints. */
  /** @type {any} */
  var logRenderMemo = null;
  /** @type {string | null} */
  var paintHealthKey = null;
  /** @type {boolean | null} */
  var lastModePaint = null;
  function renderLog() {
    if (!ui.tierCells) return;
    /** @type {any} */
    var book = null;
    try { book = (fish() && fish().log) ? fish().log() : null; } catch (e) { book = null; }
    var logProfile = profileName();
    var logData = {
      book: book, profile: logProfile, scope: logScope,
      total: trophyCounts.total || 0, missing: trophyCounts.missing || 0,
      legendary: trophyCounts.Legendary || 0, secret: trophyCounts.Secret || 0,
      kept: trophyCounts.kept || 0, recent: trophyCounts.recent || 0,
      speciesSource: (book && book.speciesSource) || '',
      speciesKey: (book && book.speciesKey) || '',
      speciesSyncedAt: (book && book.speciesSyncedAt) || '',
      bookTotal: (book && book.total) || 0,
      todayN: (book && book.today && book.today.n) || 0,
      lastAt: (book && book.last && book.last.at) || 0,
      receipt: receiptLatest,
      completion: book && book.completion, gameCompletion: book && book.gameCompletion,
    };
    var lm = logRenderMemo;
    if (lm && lm.book === logData.book && lm.profile === logData.profile && lm.scope === logData.scope &&
      lm.total === logData.total && lm.missing === logData.missing &&
      lm.legendary === logData.legendary && lm.secret === logData.secret &&
      lm.kept === logData.kept && lm.recent === logData.recent &&
      lm.speciesSource === logData.speciesSource && lm.speciesKey === logData.speciesKey &&
      lm.speciesSyncedAt === logData.speciesSyncedAt && lm.bookTotal === logData.bookTotal &&
      lm.todayN === logData.todayN && lm.lastAt === logData.lastAt &&
      lm.receipt === logData.receipt && lm.completion === logData.completion &&
      lm.gameCompletion === logData.gameCompletion) return;
    logRenderMemo = logData;
    renderSpecies(book);
    var today = (book && book.today) || { n: 0, shiny: 0, golden: 0, byRarity: [] };
    var rows = (logScope === 'today' ? today.byRarity : (book && book.byRarity)) || [];
    /** @type {Record<string, number>} */
    var byTier = {};
    rows.forEach(function (r) { byTier[r.rarity] = r.n || 0; });
    ui.tierCells.forEach(function (cell) {
      var n = byTier[cell.name] || 0;
      cell.num.textContent = String(n);
      cell.num.style.opacity = n ? '1' : '.78';
      // UNK only takes space when it has something to say
      if (cell.cell) cell.cell.style.display = n ? '' : 'none';
      if ((cell.name === 'Legendary' || cell.name === 'Secret') && cell.num.parentElement) {
        var saved = cell.name === 'Legendary' ? trophyCounts.Legendary : trophyCounts.Secret;
        cell.num.parentElement.title = cell.name + ' caught · click to view saved cards' + (saved ? ' (' + saved + ' saved)' : '');
      } else if ((cell.name === 'Halloween' || cell.name === 'Christmas') && cell.num.parentElement) {
        cell.num.parentElement.title = cell.name + ' caught · click to view saved Halloween and Christmas cards (24h)';
      }
    });
    if (ui.unknownCell) ui.unknownCell.title = unknownTitle(book && book.worklist);
    if (ui.trophyRowBtn) {
      var missingCards = trophyCounts.missing || 0;
      var savedTotal = trophyCounts.total || 0;
      if (ui.trophyRowCount) ui.trophyRowCount.textContent = String(savedTotal);
      ui.trophyRowBtn.classList.toggle('has-cards', !!savedTotal);
      ui.trophyRowBtn.setAttribute('aria-label', 'View trophy cards (' + savedTotal + ' saved)');
      ui.trophyRowBtn.title = 'view saved Legendary, Secret, Epic, event, Shiny, and Golden catch cards · ' +
        (trophyCounts.recent || 0) + ' in 24h · ' + (trophyCounts.kept || 0) + ' kept' +
        (missingCards ? ' · ' + missingCards + ' missing screenshot' + (missingCards === 1 ? '' : 's') : '');
    }
    if (ui.logToggle) {
      ui.logToggle.textContent = logScope === 'today' ? 'today' : 'all';
      ui.logToggle.style.color = logScope === 'today' ? '#5ad18b' : '#9aa4ae';
      ui.logToggle.setAttribute('aria-pressed', logScope === 'today' ? 'true' : 'false');
      ui.logToggle.title = logScope === 'today'
        ? 'showing today — click for all-time'
        : 'showing all-time — click for today';
    }
    var daysKept = (book && book.days) || 0;
    var dayWord = daysKept === 1 ? ' day kept' : ' days kept';
    if (ui.logTotal) {
      ui.logTotal.textContent = 'all ' + (book && book.total || 0) + ' · today ' + (today.n || 0) + ' · ' + daysKept + dayWord;
      ui.logTotal.title = 'all-time total ' + (book && book.total || 0) + ' (' + (book && book.shiny || 0) + ' shiny · ' + (book && book.golden || 0) + ' golden) across ' + daysKept + dayWord;
    }
    if (ui.logMeta) {
      var savedCards = Math.max(0, (trophyCounts.total || 0) - (trophyCounts.missing || 0));
      ui.logMeta.textContent = 'today ' + (today.shiny || 0) + ' shiny · ' + (today.golden || 0) + ' golden' +
        (trophyCounts.total ? ' · ' + savedCards + (savedCards === 1 ? ' card' : ' cards') : '') +
        (trophyCounts.missing ? ' · ' + trophyCounts.missing + ' missing' : '');
      ui.logMeta.title = 'profile ' + profileName() + ' · history is stored in this browser · click to view saved trophy cards';
    }
    var last = book && book.last;
    if (!last) {
      ui.lastCatch.textContent = 'no catches yet';
      ui.lastCatch.title = 'the ledger fills as the bot lands fish';
      return;
    }
    var bits = [last.species];
    if (last.weight) bits.push(last.weight);
    if (last.rarity && last.rarity !== 'Unknown') bits.push((last.derived ? '~' : '') + last.rarity);
    else if (last.rarity === 'Unknown') bits.push('rarity unknown');
    if (last.at) bits.push(clockTime(last.at));
    ui.lastCatch.textContent = bits.join(' · ');
    ui.lastCatch.title = last.rarity === 'Unknown'
      ? 'caught and logged, but the card printed no rarity and the species is not in the built-in catalogue'
      : 'last catch' + (last.derived ? ' — rarity from the built-in catalogue, the card printed none' : '');
  }

  /** Read-only health projection, null-safe when a console-only/older core has no API. */
  function detectorHealthNow(perfReport) {
    try {
      var f = fish();
      if (!f || typeof f.detectorHealth !== 'function') return null;
      /** @type {Record<string, any>} */
      var o = {
        phase: state && state.phase,
        pauseReason: state && state.pauseReason,
        pauseMs: state && state.blindPauseMs,
      };
      if (perfReport && typeof perfReport === 'object') o.perf = perfReport;
      return f.detectorHealth(o);
    } catch (e) { return null; }
  }

  /** Category-only channel label; the evidence stays in the expanded JSON/title. */
  function detectorChannelLabel(c) {
    if (!c || !c.state) return '–';
    if (c.state === 'degraded') return 'weak';
    if (c.state === 'permanent' || c.state === 'unavailable') return 'failed';
    if (c.state === 'ok') return 'ok';
    if (c.state === 'held') return 'held';
    return '–';
  }

  /**
   * Formatted Diagnostics cache. Each entry stores the underlying inputs and the strings already
   * formatted from them; a paint compares primitives field by field and does no string, array-key
   * or JSON formatting when nothing changed. jsonText is the expanded report, invalidated only by
   * a deep value comparison when the box is opened. The format counters are exposed read-only on
   * __panel so tests can prove that an unchanged repaint formats nothing.
   */
  /** @type {any[]} */
  var DIAG_EMPTY_FINDINGS = [];
  /** @type {any} */
  var diagMemo = {
    perf: { valid: false },
    health: { valid: false },
    doctor: { valid: false },
    hold: { valid: false },
    stall: { valid: false },
    gift: { valid: false },
    travel: { valid: false },
    pos: { valid: false },
    blind: { valid: false },
    receipt: { valid: false },
    perfFormats: 0,
    healthFormats: 0,
    rowFormats: 0,
    receiptFormats: 0,
    jsonFormats: 0,
    jsonData: null,
    jsonText: null,
  };
  function resetDiagMemo() {
    diagMemo.perf = { valid: false };
    diagMemo.health = { valid: false };
    diagMemo.doctor = { valid: false };
    diagMemo.hold = { valid: false };
    diagMemo.stall = { valid: false };
    diagMemo.gift = { valid: false };
    diagMemo.travel = { valid: false };
    diagMemo.pos = { valid: false };
    diagMemo.blind = { valid: false };
    diagMemo.receipt = { valid: false };
    diagMemo.perfFormats = 0;
    diagMemo.healthFormats = 0;
    diagMemo.rowFormats = 0;
    diagMemo.receiptFormats = 0;
    diagMemo.jsonFormats = 0;
    diagMemo.jsonData = null;
    diagMemo.jsonText = null;
  }
  function diagFormatStats() {
    return {
      perf: diagMemo.perfFormats,
      health: diagMemo.healthFormats,
      rows: diagMemo.rowFormats,
      receipt: diagMemo.receiptFormats,
      json: diagMemo.jsonFormats,
    };
  }
  // One F.perf() snapshot per paint: renderPerf() fetches it on a perfKey miss and
  // renderDetectorHealth() reuses it, so a tick that rebuilds both reports sorts the frame gaps
  // once instead of twice. Cache-hit paints fetch nothing.
  var paintPerfFetched = false;
  /** @type {any} */
  var paintPerfReport = null;
  function resetPaintPerf() {
    paintPerfFetched = false;
    paintPerfReport = null;
  }
  function sharedPaintPerf() {
    if (!paintPerfFetched) {
      paintPerfFetched = true;
      try { paintPerfReport = fish().perf(); } catch (e) { paintPerfReport = null; }
    }
    return paintPerfReport;
  }
  function setDomText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }
  function setDomTitle(el, title) {
    if (el && el.title !== title) el.title = title;
  }
  function setDomAttr(el, name, value) {
    if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
  function setDomClass(el, cls) {
    if (el && el.className !== cls) el.className = cls;
  }
  function setDomColor(el, color) {
    if (el && el.style.color !== color) el.style.color = color;
  }
  function setDomColorProp(el, prop, value) {
    if (el && el.style[prop] !== value) el.style[prop] = value;
  }
  function setDomDisabled(el, disabled) {
    if (el && el.disabled !== disabled) el.disabled = disabled;
  }
  /** Deep equality and copy for the click-only expanded JSON; never runs on a paint. */
  function samePlain(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    var aArr = Array.isArray(a), bArr = Array.isArray(b);
    if (aArr !== bArr) return false;
    if (aArr) {
      if (a.length !== b.length) return false;
      for (var ai = 0; ai < a.length; ai++) if (!samePlain(a[ai], b[ai])) return false;
      return true;
    }
    var ak = Object.keys(a), bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (var ki = 0; ki < ak.length; ki++) {
      var k = ak[ki];
      if (!Object.prototype.hasOwnProperty.call(b, k) || !samePlain(a[k], b[k])) return false;
    }
    return true;
  }
  function clonePlain(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      var arr = [];
      for (var i = 0; i < v.length; i++) arr.push(clonePlain(v[i]));
      return arr;
    }
    var out = {};
    var keys = Object.keys(v);
    for (var j = 0; j < keys.length; j++) out[keys[j]] = clonePlain(v[keys[j]]);
    return out;
  }
  function diagnosticsOpen() {
    return !!(ui.diagBody && ui.diagBody.parentNode && ui.diagBody.parentNode.classList &&
      ui.diagBody.parentNode.classList.contains('open'));
  }
  function setDiagText(el, text, title) {
    if (!el) return;
    if (el.textContent !== text) el.textContent = text;
    // Every Diagnostics line is single-line nowrap + ellipsis, so text length changes never
    // alter panel height. Only visibility toggles can resize the card and need repositioning.
    var hidden = el.classList.contains('hide');
    if (hidden !== !text) {
      el.classList.toggle('hide', !text);
      if (diagnosticsOpen()) layoutDirty = true;
    }
    if (title != null && el.title !== title) el.title = title;
  }

  /**
   * One compact Diagnostics line. It intentionally carries no ages or counters: those change on
   * nearly every scan and would turn the 3.9.97 dirty/rAF paint back into a ticker. The expanded
   * JSON has the full health/calibration report. All raw inputs are compared as primitives; the
   * line and title are formatted only when at least one input changed, and a Diagnostics
   * visibility/text change marks layout dirty only while that section is open so closed-panel
   * ticks stay layout-read free.
   */
  function renderDetectorHealth() {
    if (!ui.detectorLine) return;
    /** @type {any} */
    var f = null;
    try { f = fish(); } catch (e) { f = null; }
    /** @type {string | null} */
    var cheapKey = typeof paintHealthKey === 'string' ? paintHealthKey : null;
    paintHealthKey = null;
    if (cheapKey == null && f && typeof f.healthKey === 'function') {
      try {
        var k = f.healthKey({
          phase: state && state.phase,
          pauseReason: state && state.pauseReason,
          pauseMs: state && state.blindPauseMs,
        });
        if (typeof k === 'string') cheapKey = k;
      } catch (e) { cheapKey = null; }
    }
    var m = diagMemo.health;
    /** @type {any} */
    var h;
    if (cheapKey != null && m.sourceKeyValid && m.sourceKey === cheapKey &&
      m.sourceFish === f && m.sourceHealthFn === f.detectorHealth && m.sourceKeyFn === f.healthKey) {
      h = m.sourceReport;
    } else {
      h = detectorHealthNow(paintPerfReport);
      // Keep the old retry-every-paint behavior for null/unavailable fallbacks: only a real
      // report is cached, so a health-module or API failure can recover without an input change.
      if (cheapKey != null && h && h.state !== 'unavailable') {
        m.sourceKeyValid = true;
        m.sourceKey = cheapKey;
        m.sourceFish = f;
        m.sourceHealthFn = f.detectorHealth;
        m.sourceKeyFn = f.healthKey;
        m.sourceReport = h;
      } else {
        m.sourceKeyValid = false;
      }
    }
    var ch = h && h.channels ? h.channels : {};
    var rb = ch.readback ? ch.readback : null;
    var findings = h && h.findings ? h.findings : DIAG_EMPTY_FINDINGS;
    var fLen = findings.length;
    var findingsSame = !!m.valid && m.findingCount === fLen;
    if (findingsSame) {
      for (var i = 0; i < fLen; i++) {
        var fx = findings[i] || {};
        var fe = fx.evidence || {};
        if (m.findingCodes[i] !== fx.code || m.findingReasons[i] !== (fe.lastReason || '')) {
          findingsSame = false;
          break;
        }
      }
    }
    var present = !!h;
    var state = h && h.state != null ? h.state : '';
    var held = !!(h && h.held);
    var hasChannels = !!(h && h.channels);
    var promptState = ch && ch.prompt && ch.prompt.state ? ch.prompt.state : '';
    var dialState = ch && ch.dial && ch.dial.state ? ch.dial.state : '';
    var cardState = ch && ch.card && ch.card.state ? ch.card.state : '';
    var uiPath = rb && rb.ui && rb.ui.path ? rb.ui.path : '–';
    var snapPath = rb && rb.snapshot && rb.snapshot.path ? rb.snapshot.path : '–';
    var action = h && h.action ? h.action : '';
    var silenceSec = h && h.silenceMs != null ? Math.round(h.silenceMs / 1000) : null;
    var dialLastR = ch && ch.dial && ch.dial.lastR != null ? ch.dial.lastR : null;
    var viewScale = h && h.viewScale != null ? h.viewScale : null;
    var calStatus = h && h.calibration && h.calibration.advice ? h.calibration.status : null;
    var calAdvice = h && h.calibration && h.calibration.advice ? h.calibration.advice : null;
    var same = !!m.valid && m.present === present && m.state === state && m.held === held &&
      m.hasChannels === hasChannels && m.promptState === promptState && m.dialState === dialState &&
      m.cardState === cardState && m.uiPath === uiPath && m.snapPath === snapPath &&
      m.action === action && m.silenceSec === silenceSec && m.dialLastR === dialLastR &&
      m.viewScale === viewScale && m.calStatus === calStatus && m.calAdvice === calAdvice &&
      findingsSame;
    if (same) return;
    var text = '';
    if (present && state && !held && state !== 'held' && state !== 'unavailable' && hasChannels) {
      var prompt = detectorChannelLabel(ch.prompt);
      var dial = detectorChannelLabel(ch.dial);
      var card = detectorChannelLabel(ch.card);
      text = 'Detector: ' + state + ' · prompt ' + prompt + ' · dial ' + dial;
      if (card !== 'ok' && card !== '–') text += ' · card ' + card;
      text += ' · ' + uiPath + '/' + snapPath;
    }
    var bits = [];
    if (action) bits.push(action);
    if (fLen) {
      var fp = [];
      for (var fi = 0; fi < fLen; fi++) {
        var item = findings[fi] || {};
        var iev = item.evidence || {};
        fp.push(item.code + (iev.lastReason ? '=' + iev.lastReason : ''));
      }
      bits.push(fp.join(', '));
    }
    if (silenceSec != null) bits.push('silence ' + silenceSec + ' s');
    if (dialLastR != null) bits.push('dial R ' + dialLastR);
    if (viewScale != null) bits.push('view ' + viewScale + '×');
    if (calStatus != null && calAdvice) bits.push('calibration ' + calStatus + ': ' + calAdvice);
    var title = bits.join(' · ');
    var codes = [], reasons = [];
    for (var fj = 0; fj < fLen; fj++) {
      var fitem = findings[fj] || {};
      var fev = fitem.evidence || {};
      codes.push(fitem.code);
      reasons.push(fev.lastReason || '');
    }
    m.valid = true;
    m.present = present;
    m.state = state;
    m.held = held;
    m.hasChannels = hasChannels;
    m.promptState = promptState;
    m.dialState = dialState;
    m.cardState = cardState;
    m.uiPath = uiPath;
    m.snapPath = snapPath;
    m.action = action;
    m.silenceSec = silenceSec;
    m.dialLastR = dialLastR;
    m.viewScale = viewScale;
    m.calStatus = calStatus;
    m.calAdvice = calAdvice;
    m.findingCount = fLen;
    m.findingCodes = codes;
    m.findingReasons = reasons;
    diagMemo.healthFormats++;
    setDiagText(ui.detectorLine, text, title);
  }

  /**
   * The same numbers as __fish.perf(), where a screenshot can read them: fps and the frame
   * percentiles, then each detector's share of wall time in ms per second. The share is the
   * currency that decides a fix - 8 ms/s is noise, 800 ms/s is the frame.
   */
  function perfShareLabel(n) { return n == null ? '–' : n; }
  function renderPerf() {
    if (!ui.perfLine) return;
    /** @type {any} */
    var f = null;
    try { f = fish(); } catch (e) { f = null; }
    /** @type {string | null} */
    var perfKey = null;
    if (f && typeof f.perfKey === 'function') {
      try {
        var pk = f.perfKey();
        if (typeof pk === 'string') perfKey = pk;
      } catch (e) { perfKey = null; }
    }
    var m = diagMemo.perf;
    /** @type {any} */
    var a = null;
    /** @type {any} */
    var p = null;
    if (perfKey != null && m.sourceKeyValid && m.sourceKey === perfKey &&
      m.sourceFish === f && m.sourcePerfFn === f.perf && m.sourceAccFn === f.accuracy && m.sourceKeyFn === f.perfKey) {
      a = m.sourceAcc;
      p = m.sourcePerf;
    } else {
      try { a = (f && f.accuracy) ? f.accuracy() : null; } catch (e) { a = null; }
      p = sharedPaintPerf();
      // A failed perf/accuracy read is retried next paint, exactly like the uncached path.
      if (perfKey != null && p && a) {
        m.sourceKeyValid = true;
        m.sourceKey = perfKey;
        m.sourceFish = f;
        m.sourcePerfFn = f.perf;
        m.sourceAccFn = f.accuracy;
        m.sourceKeyFn = f.perfKey;
        m.sourceAcc = a;
        m.sourcePerf = p;
      } else {
        m.sourceKeyValid = false;
      }
    }
    var hasAcc = !!(a && (a.attempts || a.presses));
    var caught = hasAcc ? (a.caught || 0) : 0;
    var lost = hasAcc ? (a.lost || 0) : 0;
    var catchRate = hasAcc && a.catchRate != null ? a.catchRate : null;
    /** @type {any} */
    var narrow = null;
    if (hasAcc && a.byWidth) {
      for (var wi = 0; wi < a.byWidth.length; wi++) {
        var wrow = a.byWidth[wi];
        if (wrow && wrow.band === 'narrow') { narrow = wrow; break; }
      }
    }
    var narrowCaught = narrow ? narrow.caught : null;
    var narrowAttempts = narrow ? narrow.attempts : null;
    var pv = hasAcc && a.pressVerdicts ? a.pressVerdicts.observed : null;
    var pressAccepted = hasAcc ? (a.pressAccepted || 0) : 0;
    var pressRejected = hasAcc ? (a.pressRejected || 0) : 0;
    var sent = pv ? pv.total : pressAccepted + pressRejected;
    var hit = pv ? pv.accepted : pressAccepted;
    var inferred = hasAcc && a.pressVerdicts ? a.pressVerdicts.assumed.total + a.pressVerdicts.timing.total : 0;
    var hasFrames = !!(p && p.frames);
    var fps = hasFrames ? p.fps : null;
    var p50 = hasFrames ? p.p50 : null;
    var p95 = hasFrames ? p.p95 : null;
    var worst = hasFrames ? p.worst : null;
    var r = (p && p.rates) || {};
    function share(key) {
      var s = r && r[key];
      return s && s.msPerSec != null ? Math.round(r[key].msPerSec) : null;
    }
    var scanMs = hasFrames ? share('snapshot') : null;
    var bubbleMs = hasFrames ? share('findBubble') : null;
    var lockMs = hasFrames ? share('lockDial') : null;
    var cardMs = hasFrames ? share('findCatch') : null;
    var same = !!m.valid && m.hasAcc === hasAcc && m.caught === caught && m.lost === lost &&
      m.catchRate === catchRate && m.narrowCaught === narrowCaught && m.narrowAttempts === narrowAttempts &&
      m.sent === sent && m.hit === hit && m.inferred === inferred &&
      m.hasFrames === hasFrames && m.fps === fps && m.p50 === p50 && m.p95 === p95 &&
      m.worst === worst && m.scanMs === scanMs && m.bubbleMs === bubbleMs &&
      m.lockMs === lockMs && m.cardMs === cardMs;
    if (same) return;
    var accLineText = 'No attempts yet';
    var accMoreText = '';
    /** @type {string | null} */
    var accLineTitle = null;
    /** @type {string | null} */
    var accMoreTitle = null;
    if (hasAcc) {
      var n = caught + lost;
      var rate = catchRate == null ? '' : ' · ' + Math.round(catchRate * 100) + '%';
      accLineText = 'Caught ' + caught + ' of ' + n + rate;
      // Two counts, both said as "x of y" so neither needs a legend: which dials it missed,
      // and whether the presses landed.
      var detail = [];
      if (narrow) detail.push('rare dials ' + narrowCaught + ' of ' + narrowAttempts);
      if (sent) detail.push(hit + ' of ' + sent + ' presses landed');
      accMoreText = detail.join(' · ');
      accLineTitle = 'fish landed out of fish attempted; the rate is catches over attempts';
      accMoreTitle = 'rare dials are the narrow ones the rare fish paint; "presses landed" counts only the presses the game answered with a new triangle (' + inferred + ' inferred verdicts excluded)';
    }
    var perfLineText = 'No frames measured yet';
    var perfMoreText = '';
    var perfRateText = '';
    if (hasFrames) {
      perfLineText = fps + ' fps · ' + p50 + ' ms typical · ' + p95 + ' ms slow · ' + worst + ' ms worst';
      // Whole ms only: the tenths pushed this line to 256 px in a 244 px card and clipped the last
      // field on a live run, and at these magnitudes a tenth was never the deciding digit.
      perfMoreText = 'per second: scan ' + perfShareLabel(scanMs) + ' · bubble ' + perfShareLabel(bubbleMs);
      perfRateText = 'dial ' + perfShareLabel(lockMs) + ' · card ' + perfShareLabel(cardMs) + ' ms';
    }
    m.valid = true;
    m.hasAcc = hasAcc;
    m.caught = caught;
    m.lost = lost;
    m.catchRate = catchRate;
    m.narrowCaught = narrowCaught;
    m.narrowAttempts = narrowAttempts;
    m.sent = sent;
    m.hit = hit;
    m.inferred = inferred;
    m.hasFrames = hasFrames;
    m.fps = fps;
    m.p50 = p50;
    m.p95 = p95;
    m.worst = worst;
    m.scanMs = scanMs;
    m.bubbleMs = bubbleMs;
    m.lockMs = lockMs;
    m.cardMs = cardMs;
    diagMemo.perfFormats++;
    if (ui.accLine) {
      setDomText(ui.accLine, accLineText);
      if (accLineTitle != null) setDomTitle(ui.accLine, accLineTitle);
    }
    if (ui.accMore) {
      setDomText(ui.accMore, accMoreText);
      if (accMoreTitle != null) setDomTitle(ui.accMore, accMoreTitle);
    }
    setDomText(ui.perfLine, perfLineText);
    setDomText(ui.perfMore, perfMoreText);
    if (ui.perfRate && ui.perfRate.textContent !== perfRateText) ui.perfRate.textContent = perfRateText;
  }

  /** One line from the latch's own evidence: the fact that separates a silent game from a card the
   * bot could not read. It stays after the hold clears, so a recovered hold is still readable. */
  /**
   * The latch evidence as the receipt can carry it. The receipt keeps numbers, strings, booleans
   * and null, so the game's lock list travels as one string. Anything else passes through as is.
   * @param {any} ev
   */
  function receiptHold(ev) {
    if (!ev || !Array.isArray(ev.lock)) return ev || null;
    var copy = {};
    for (var k in ev) {
      if (Object.prototype.hasOwnProperty.call(ev, k)) copy[k] = ev[k];
    }
    copy.lock = ev.lock.join('+');
    return copy;
  }

  function holdEvidenceText(ev) {
    if (!ev) return '';
    var parseRaw = ev.parseWhy || '';
    var shapeRaw = ev.shapeWhy || '';
    var cardFrac = typeof ev.cardFrac === 'number' ? ev.cardFrac : null;
    var sinceDial = typeof ev.sinceDialCloseMs === 'number' ? ev.sinceDialCloseMs : null;
    // Everything added by spec 2026-12-20 goes into one memo key: the text must change when any
    // of it does, and must not be rebuilt when none of it did.
    // A plain join, not JSON.stringify: a repaint must never format JSON (a Diagnostics perf rule).
    var extra = [Array.isArray(ev.lock) ? ev.lock.join('+') : '', ev.isFishing, ev.canCatch, ev.fish, ev.rarity,
      ev.challenge, ev.dialCause, ev.sinceReelMs, ev.recovered, ev.recoverMs, ev.recoverWhy].join('\u0001');
    var m = diagMemo.hold;
    if (m.valid && m.parseRaw === parseRaw && m.shapeRaw === shapeRaw &&
      m.cardFrac === cardFrac && m.sinceDial === sinceDial && m.extra === extra) return m.text;
    m.valid = true;
    m.parseRaw = parseRaw;
    m.shapeRaw = shapeRaw;
    m.cardFrac = cardFrac;
    m.sinceDial = sinceDial;
    m.extra = extra;
    var parse = ev.parseWhy && ev.parseWhy !== 'ok' ? ev.parseWhy : '';
    // 'empty' is the game drawing no card at all (a real client lock); any other parse failure is
    // a card the scanners saw but could not read - the fact a live report could not tell apart.
    var bits = ['last hold: ' + (parse === 'empty' ? 'no card text at all' : 'no card')];
    if (parse && parse !== 'empty') bits.push('parse ' + parse);
    if (ev.shapeWhy) bits.push('shape ' + ev.shapeWhy);
    if (typeof ev.cardFrac === 'number') bits.push('cream ' + ev.cardFrac);
    if (typeof ev.sinceDialCloseMs === 'number') bits.push((ev.sinceDialCloseMs / 1000).toFixed(1) + ' s after the dial');
    // What the game and the loop reported at the latch, and how an in-place call ended. Each is
    // printed only when it was read, so evidence from an older core reads exactly as before.
    var withMs = function (v) { return typeof v === 'number' ? ' (' + v + ' ms)' : ''; };
    if (ev.recovered === 'in-place') bits.push('recovered in place' + withMs(ev.recoverMs));
    else if (ev.recoverWhy) bits.push('in-place call failed: ' + ev.recoverWhy + withMs(ev.recoverMs));
    if (Array.isArray(ev.lock)) bits.push('game lock ' + (ev.lock.length ? ev.lock.join('+') : 'none'));
    if (ev.fish) bits.push('fish ' + ev.fish + (ev.rarity ? ' (' + ev.rarity + ')' : ''));
    if (ev.dialCause) bits.push('dial by ' + ev.dialCause);
    if (typeof ev.sinceReelMs === 'number') bits.push((ev.sinceReelMs / 1000).toFixed(1) + ' s since REEL');
    if (ev.isFishing != null) bits.push('fishing ' + ev.isFishing);
    if (ev.canCatch != null) bits.push('can catch ' + ev.canCatch);
    if (ev.challenge) bits.push('challenge ' + ev.challenge);
    m.text = bits.join(' · ');
    diagMemo.rowFormats++;
    return m.text;
  }

  function renderDiagHold(status) {
    if (!ui.diagHold) return;
    var ev = status && (status.resultMissingAttempt || status.lastResultMissing);
    var text = holdEvidenceText(ev);
    setDiagText(ui.diagHold, text, text ? 'what the catch-card detectors reported when the result went missing' : '');
  }

  function renderDiagGift(status) {
    if (!ui.diagGift) return;
    var text = giftDiagText(status);
    setDiagText(ui.diagGift, text, text ? 'what the gift classifier read from the blocking dialog' : '');
  }

  /* ------------------------------------------------------- last receipt --- */

  var RECEIPT_RELOAD_WHY = {
    'result-missing': 'stuck catch',
    'detector-blind': 'blind detector',
    'panel-error': 'panel error',
    'cast-stall': 'stuck cast',
    manual: 'manual',
    reload: 'page reload',
    external: 'external reload'
  };

  function receiptStopText(reason) {
    return reason ? (STOP_WHY[reason] || reason) : 'stopped';
  }

  function receiptPauseText(r) {
    if (!r || !r.pauses || !r.pauses.length) return 'Pause: none';
    return 'Pause: ' + r.pauses.map(function (p) {
      return (PAUSE_WHY[p.reason] || p.reason) + ' ' + minutesText(p.ms);
    }).join(' · ');
  }

  function receiptReloadText(r) {
    if (!r || !r.reloads || !r.reloads.length) return 'Reloads: none';
    return 'Reloads: ' + r.reloads.map(function (x) {
      var why = RECEIPT_RELOAD_WHY[x.reason] || x.reason;
      if (x.outcome === 'refused') return why + ' refused';
      if (x.outcome === 'reload-failed') return why + ' failed';
      return why + (x.continued === false ? ' stopped run' : ' same run');
    }).join(' · ');
  }

  function sameReceiptPauses(a, b) {
    var al = a && a.length ? a.length : 0;
    var bl = b && b.length ? b.length : 0;
    if (al !== bl) return false;
    for (var i = 0; i < al; i++) {
      if ((a[i].reason || '') !== (b[i].reason || '') || a[i].ms !== b[i].ms) return false;
    }
    return true;
  }
  function cloneReceiptPauses(list) {
    var out = [];
    if (!list) return out;
    for (var i = 0; i < list.length; i++) out.push({ reason: list[i].reason, ms: list[i].ms });
    return out;
  }
  function sameReceiptReloads(a, b) {
    var al = a && a.length ? a.length : 0;
    var bl = b && b.length ? b.length : 0;
    if (al !== bl) return false;
    for (var i = 0; i < al; i++) {
      if ((a[i].reason || '') !== (b[i].reason || '') ||
        (a[i].outcome || '') !== (b[i].outcome || '') ||
        (a[i].continued === false) !== (b[i].continued === false)) return false;
    }
    return true;
  }
  function cloneReceiptReloads(list) {
    var out = [];
    if (!list) return out;
    for (var i = 0; i < list.length; i++) {
      out.push({ reason: list[i].reason, outcome: list[i].outcome, continued: list[i].continued === false });
    }
    return out;
  }

  function renderReceipt() {
    if (!ui.receiptBox) return;
    var r = receiptLatest;
    var receiptHiddenBefore = ui.receiptBox.classList.contains('hide');
    if (receiptHiddenBefore !== !r) {
      ui.receiptBox.classList.toggle('hide', !r);
      layoutDirty = true;
    }
    var m = diagMemo.receipt;
    if (!r) {
      if (m.valid && !m.has) return;
      setDomText(ui.receiptSummary, '');
      if (ui.receiptNew) ui.receiptNew.classList.add('hide');
      m.valid = true;
      m.has = false;
      diagMemo.receiptFormats++;
      return;
    }
    var best = r.bestCatch || null;
    var bestSpecies = best && best.species != null ? String(best.species) : null;
    var bestWeight = best && best.weightKg != null ? best.weightKg : null;
    var bestRarity = best && best.rarity ? best.rarity : null;
    var stopReason = r.stopReason || null;
    var catchRate = r.catchRate == null ? null : r.catchRate;
    var guard = r.guard || {};
    var blind = r.blind || {};
    var guardTickErrors = guard.tickErrors == null ? null : guard.tickErrors;
    var guardRevives = guard.revives == null ? null : guard.revives;
    var blindWarning = !!blind.warning;
    var version = r.version || null;
    var storeError = receiptStoreError || null;
    var newSpecies = receiptNewSpecies(r, (currentLog() || {}).completion);
    var newSpeciesVal = newSpecies == null ? null : newSpecies;
    var same = !!(m.valid && m.has === true &&
      m.durationMs === r.durationMs && m.fishingMs === r.fishingMs &&
      m.catches === r.catches && m.attempts === r.attempts && m.losses === r.losses &&
      m.catchRate === catchRate && m.stopReason === stopReason &&
      m.bestHas === !!best && m.bestSpecies === bestSpecies &&
      m.bestWeight === bestWeight && m.bestRarity === bestRarity &&
      m.startedAt === r.startedAt && m.endedAt === r.endedAt &&
      m.newSpecies === newSpeciesVal && m.guardTickErrors === guardTickErrors &&
      m.guardRevives === guardRevives && m.blindWarning === blindWarning &&
      m.version === version && m.storeError === storeError &&
      sameReceiptPauses(m.pauses, r.pauses) && sameReceiptReloads(m.reloads, r.reloads));
    if (same) return;
    m.valid = true;
    m.has = true;
    m.durationMs = r.durationMs;
    m.fishingMs = r.fishingMs;
    m.catches = r.catches;
    m.attempts = r.attempts;
    m.losses = r.losses;
    m.catchRate = catchRate;
    m.stopReason = stopReason;
    m.bestHas = !!best;
    m.bestSpecies = bestSpecies;
    m.bestWeight = bestWeight;
    m.bestRarity = bestRarity;
    m.startedAt = r.startedAt;
    m.endedAt = r.endedAt;
    m.newSpecies = newSpeciesVal;
    m.guardTickErrors = guardTickErrors;
    m.guardRevives = guardRevives;
    m.blindWarning = blindWarning;
    m.version = version;
    m.storeError = storeError;
    m.pauses = cloneReceiptPauses(r.pauses);
    m.reloads = cloneReceiptReloads(r.reloads);
    var rate = r.catchRate == null ? '–' : Math.round(r.catchRate * 100) + '%';
    var bestText = best
      ? ' · best ' + best.species + (best.weightKg != null ? ' ' + best.weightKg + ' kg' : (best.rarity ? ' (' + best.rarity + ')' : ''))
      : '';
    var stop = r.stopReason ? receiptStopText(r.stopReason) : '';
    setDomText(ui.receiptSummary, minutesText(r.durationMs) + ' · ' +
      r.catches + '/' + r.attempts + ' caught' + (stop ? ' · ' + stop : ''));
    setDomText(ui.receiptStats, 'Duration ' + minutesText(r.durationMs) + ' · fished ' + minutesText(r.fishingMs) +
      ' · ' + r.catches + ' caught · ' + r.attempts + ' attempts · ' + r.losses + ' lost · ' + rate + bestText);
    if (ui.receiptNew) {
      ui.receiptNew.classList.toggle('hide', newSpecies == null);
      setDomText(ui.receiptNew, newSpecies == null ? '' : 'new species +' + newSpecies);
      setDomTitle(ui.receiptNew, 'base species whose first ledger catch is inside this run\'s start and end; variants do not double-count');
    }
    setDomText(ui.receiptPause, receiptPauseText(r));
    setDomText(ui.receiptReloads, receiptReloadText(r));
    setDomText(ui.receiptHealth, 'Guard ticks ' + (guard.tickErrors == null ? '–' : guard.tickErrors) +
      ' · revives ' + (guard.revives == null ? '–' : guard.revives) +
      ' · blind ' + (blind.warning ? 'warning' : 'ok') +
      ' · v' + (r.version || '?') + (receiptStoreError ? ' · storage ' + receiptStoreError : ''));
    setDomTitle(ui.receiptStats, 'counts come from this run\'s __fish.exportRun() attempts; duration includes pauses, fished does not');
    diagMemo.receiptFormats++;
  }

  function receiptJSON() {
    var api = receiptApi();
    return api && receiptLatest ? api.toJSON(receiptLatest) : '';
  }

  function copyReceipt() {
    var text = receiptJSON();
    if (!text) { banner = 'no finished run to copy yet'; markPanelDirty(); return; }
    function copied() { showTempBanner('last run copied as JSON', 'success', 3000); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      var ok = false;
      try { ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
      try { ta.remove(); } catch (e) {}
      if (ok) copied();
      else { banner = 'could not copy — use Download JSON'; markPanelDirty(); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(copied, fallback);
      } else fallback();
    } catch (e) { fallback(); }
  }

  function downloadReceipt() {
    var text = receiptJSON();
    if (!text) { banner = 'no finished run to download yet'; markPanelDirty(); return; }
    try {
      var stamp = new Date(receiptLatest.startedAt).toISOString().slice(0, 10);
      var name = 'autofish-receipt-' + String(receiptProfile || 'default').replace(/[^A-Za-z0-9_-]+/g, '-') + '-' + stamp + '.json';
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { a.remove(); } catch (e) {} try { URL.revokeObjectURL(url); } catch (e) {} }, 0);
      showTempBanner('last run JSON downloaded', 'success', 3000);
    } catch (e) {
      banner = 'could not download the receipt';
      markPanelDirty();
    }
  }

  /**
   * Record the first tick of each cast-stall incident. The 3.9.85 report could only show that the
   * panel was paused: no numbers said whether the game had gone silent, a profile was swallowing
   * input, the chair was unverified or the prompt was simply outside the detector's boxes. These are
   * the facts that separate those causes, and they stay after the hold clears so a stopped run can
   * still be explained. One record per incident (keyed by pausedAt), never per tick.
   */
  function recordStall(status) {
    if (!state || state.phase !== 'paused' || state.pauseReason !== 'cast-stall') return;
    var at = state.pausedAt || Date.now();
    if (stallRecordedAt === at) return;
    stallRecordedAt = at;
    /** @type {any} */
    var acc = null;
    try { acc = (fish() && fish().accuracy) ? fish().accuracy() : null; } catch (e) { acc = null; }
    var obs = acc && acc.pressVerdicts && acc.pressVerdicts.observed;
    /** @type {any} */
    var seat = null;
    try { seat = (fish() && fish().seatState) ? fish().seatState() : null; } catch (e) { seat = null; }
    var rm = status && (status.resultMissingAttempt || status.lastResultMissing);
    /** @type {any} */
    var loss = status && status.lastAttemptLoss;
    lastStall = {
      at: at,
      sinceBubbleMs: status && typeof status.sinceBubbleMs === 'number' ? status.sinceBubbleMs : null,
      sinceDialMs: status && typeof status.sinceDialMs === 'number' ? status.sinceDialMs : null,
      retries: state.retries || 0,
      presses: acc ? acc.presses || 0 : (status && status.stats ? status.stats.presses || 0 : null),
      pressesLanded: obs ? obs.accepted : (acc && typeof acc.pressAccepted === 'number' ? acc.pressAccepted : null),
      dials: status && status.stats && typeof status.stats.dials === 'number' ? status.stats.dials : null,
      lastBubbleCause: status ? status.lastBubbleCause || null : null,
      lastDialCause: status ? status.lastDialCause || null : null,
      needsSeat: !!(status && status.needsSeat),
      seat: seat === true ? 'seated' : 'unknown',
      profileOpen: !!(status && status.profileOpen),
      gameInventory: !!(status && status.gameInventory),
      playerBlocked: !!(status && status.playerBlocked),
      typing: !!(status && status.typing),
      visible: document.visibilityState === 'visible',
      pipActive: pipActiveNow(),
      pipSlow: !!(status && status.pipSlow),
      attemptWhy: loss && loss.why ? String(loss.why) : '',
      parseWhy: rm && rm.parseWhy ? String(rm.parseWhy) : null
    };
    if (window.__panel) window.__panel.lastStall = lastStall;
  }

  /** One Diagnostics line from the stall's own facts. */
  function stallEvidenceText(ev) {
    if (!ev) return '';
    var sinceBubble = ev.sinceBubbleMs;
    var sinceDial = ev.sinceDialMs;
    var seat = ev.seat || '';
    var profileOpen = ev.profileOpen ? 1 : 0;
    var presses = ev.presses;
    var landed = ev.pressesLanded;
    var playerBlocked = ev.playerBlocked ? 1 : 0;
    var typing = ev.typing ? 1 : 0;
    var hidden = ev.visible === false ? 1 : 0;
    var attemptWhy = ev.attemptWhy || '';
    var m = diagMemo.stall;
    if (m.valid && m.sinceBubble === sinceBubble && m.sinceDial === sinceDial &&
      m.seat === seat && m.profileOpen === profileOpen && m.presses === presses &&
      m.landed === landed && m.playerBlocked === playerBlocked && m.typing === typing &&
      m.hidden === hidden && m.attemptWhy === attemptWhy) return m.text;
    m.valid = true;
    m.sinceBubble = sinceBubble;
    m.sinceDial = sinceDial;
    m.seat = seat;
    m.profileOpen = profileOpen;
    m.presses = presses;
    m.landed = landed;
    m.playerBlocked = playerBlocked;
    m.typing = typing;
    m.hidden = hidden;
    m.attemptWhy = attemptWhy;
    var bits = ['last stall: ' + (typeof ev.sinceBubbleMs === 'number'
      ? 'no prompt for ' + Math.round(ev.sinceBubbleMs / 1000) + ' s'
      : 'no prompt seen')];
    bits.push(typeof ev.sinceDialMs === 'number' && ev.sinceDialMs > 0 ? 'no dial' : 'no dial seen');
    bits.push(ev.seat === 'seated' ? 'seated' : 'seat unknown');
    bits.push(ev.profileOpen ? 'profile open' : 'no profile');
    if (typeof ev.presses === 'number') bits.push(ev.presses + ' presses');
    if (typeof ev.pressesLanded === 'number') bits.push(ev.pressesLanded + ' landed');
    if (ev.playerBlocked) bits.push('player blocked');
    if (ev.typing) bits.push('typing');
    if (ev.visible === false) bits.push('tab hidden');
    if (ev.attemptWhy) bits.push('last loss ' + ev.attemptWhy);
    m.text = bits.join(' · ');
    diagMemo.rowFormats++;
    return m.text;
  }

  function renderDiagStall() {
    if (!ui.diagStall) return;
    var text = stallEvidenceText(lastStall);
    setDiagText(ui.diagStall, text, text ? 'what the detectors and the page showed when the cast never landed' : '');
  }

  /** One Diagnostics line for the reload repair's walk; hidden when no walk has run. */
  function renderDiagTravel() {
    if (!ui.diagTravel) return;
    /** @type {any} */
    var t = null;
    try { t = fish() && fish().travelState ? fish().travelState() : null; } catch (e) { t = null; }
    var has = !!t;
    var phaseRaw = has ? t.phase : null;
    var secs = has ? Math.max(0, Math.round((t.elapsedMs || 0) / 1000)) : 0;
    var reasonRaw = has ? (t.reason || '') : '';
    var lastActionRaw = has ? (t.lastAction || '') : '';
    var m = diagMemo.travel;
    if (m.valid && m.has === has && m.phaseRaw === phaseRaw && m.secs === secs &&
      m.reasonRaw === reasonRaw && m.lastActionRaw === lastActionRaw) {
      setDiagText(ui.diagTravel, m.text, m.title);
      return;
    }
    m.valid = true;
    m.has = has;
    m.phaseRaw = phaseRaw;
    m.secs = secs;
    m.reasonRaw = reasonRaw;
    m.lastActionRaw = lastActionRaw;
    m.text = '';
    if (has) {
      m.text = phaseRaw === 'failed'
        ? 'return to seat failed: ' + (reasonRaw || 'unknown') + ' · sit manually'
        : phaseRaw === 'done'
          ? 'returned to the seat in ' + secs + ' s · fishing'
          : 'return to seat: ' + phaseRaw + ' · ' + secs + ' s' + (lastActionRaw ? ' · ' + lastActionRaw : '');
    }
    m.title = m.text ? 'the reload repair walking back to the Vivid Swamp seat' : '';
    diagMemo.rowFormats++;
    setDiagText(ui.diagTravel, m.text, m.title);
  }

  /** The game's own player position line; empty when the game object cannot be read. */
  /** @param {any} pp */
  function diagPosText(pp) {
    if (!pp || typeof pp.x !== 'number' || typeof pp.y !== 'number') return '';
    var seatRaw = pp.seat || '';
    var animRaw = pp.anim || '';
    var cam = typeof pp.cameraLeft === 'number' && isFinite(pp.cameraLeft) ? pp.cameraLeft : null;
    var m = diagMemo.pos;
    if (m.valid && m.x === pp.x && m.y === pp.y && m.seatRaw === seatRaw &&
      m.animRaw === animRaw && m.cam === cam) return m.text;
    m.valid = true;
    m.x = pp.x;
    m.y = pp.y;
    m.seatRaw = seatRaw;
    m.animRaw = animRaw;
    m.cam = cam;
    var bits = ['player ' + Math.round(pp.x) + ', ' + Math.round(pp.y)];
    if (pp.seat) bits.push('seat ' + pp.seat);
    bits.push(pp.anim || 'standing');
    if (cam != null) bits.push('cam ' + Math.round(cam));
    m.text = bits.join(' · ');
    diagMemo.rowFormats++;
    return m.text;
  }

  function renderDiagPos() {
    if (!ui.diagPos) return;
    /** @type {any} */
    var pp = null;
    try { pp = fish() && fish().playerPos ? fish().playerPos() : null; } catch (e) { pp = null; }
    var text = diagPosText(pp);
    setDiagText(ui.diagPos, text, text ? 'local player position reported by the game, not a detector scan' : '');
  }

  /** One Diagnostics line for the last blind/panel repair, including a refused gate. */
  function renderDiagBlind() {
    if (!ui.diagBlind) return;
    /** @type {any} */
    var r = lastBlindReload;
    var has = !!r;
    var outcome = has ? r.outcome : null;
    var why = has ? r.why : null;
    var blindMin = has && r.blindMs != null ? Math.max(1, Math.round(r.blindMs / 60000)) : null;
    var phase = has ? r.phase : null;
    var pauseReason = has ? r.pauseReason : null;
    var tickErrors = has ? r.tickErrors : null;
    var atPresent = has && !!r.at;
    var ageMin = atPresent ? Math.max(0, Math.round((Date.now() - r.at) / 60000)) : null;
    var sinceBubbleSec = has && r.sinceBubbleMs != null ? Math.round(r.sinceBubbleMs / 1000) : null;
    var sinceDialSec = has && r.sinceDialMs != null ? Math.round(r.sinceDialMs / 1000) : null;
    var retries = has ? r.retries : null;
    var lastTickError = has ? r.lastTickError : null;
    var m = diagMemo.blind;
    if (m.valid && m.has === has && m.outcome === outcome && m.why === why &&
      m.blindMin === blindMin && m.phase === phase && m.pauseReason === pauseReason &&
      m.tickErrors === tickErrors && m.atPresent === atPresent && m.ageMin === ageMin &&
      m.sinceBubbleSec === sinceBubbleSec && m.sinceDialSec === sinceDialSec &&
      m.retries === retries && m.lastTickError === lastTickError) {
      setDiagText(ui.diagBlind, m.text, m.title);
      return;
    }
    m.valid = true;
    m.has = has;
    m.outcome = outcome;
    m.why = why;
    m.blindMin = blindMin;
    m.phase = phase;
    m.pauseReason = pauseReason;
    m.tickErrors = tickErrors;
    m.atPresent = atPresent;
    m.ageMin = ageMin;
    m.sinceBubbleSec = sinceBubbleSec;
    m.sinceDialSec = sinceDialSec;
    m.retries = retries;
    m.lastTickError = lastTickError;
    var text = '';
    if (has) {
      var age = blindMin == null ? '' : ' · blind ' + blindMin + ' min';
      text = 'blind repair: ' + outcome + ' · ' + (why === 'manual' ? 'manual reload' : why) + age;
      if (outcome === 'refused') text += ' · gate full';
      if (phase) text += ' · ' + phase + (pauseReason ? '/' + pauseReason : '');
      if (tickErrors) text += ' · tickErrors ' + tickErrors;
      if (atPresent && ageMin != null) text += ' · ' + (ageMin < 1 ? 'just now' : ageMin + ' min ago');
    }
    var title = '';
    if (text) {
      var details = [];
      if (sinceBubbleSec != null) details.push('bubble ' + sinceBubbleSec + ' s');
      if (sinceDialSec != null) details.push('dial ' + sinceDialSec + ' s');
      if (retries) details.push('retries ' + retries);
      if (lastTickError) details.push('last tick error: ' + lastTickError);
      title = 'the last blind or panel repair decision' + (details.length ? ' · ' + details.join(' · ') : '');
    }
    m.text = text;
    m.title = title;
    diagMemo.rowFormats++;
    setDiagText(ui.diagBlind, text, title);
  }

  /** The chair warning is only for a seat problem; a gift hold or focus owns the banner. */
  function seatNoteFor(status, phase, focusOn) {
    if (status && status.typing) return '';        // focus in a text field is not a missing chair
    if (status && status.gift && status.gift.open) return '';
    if (status && status.needsSeat && !focusOn && (phase === 'running' || phase === 'paused')) {
      return 'clock paused — nothing to bite: sit on a chair by the water';
    }
    return '';
  }

  /**
   * The gift box is not a chair problem. Say what the bot is doing while it can, and say exactly
   * what the owner must do when it deliberately stops touching the box.
   */
  function giftNoteFor(status, phase, focusOn) {
    if (!status || !status.gift || !status.gift.open) return '';
    if (focusOn || (phase !== 'running' && phase !== 'paused')) return '';
    var reason = status.gift.reason;
    if (status.gift.blocked) {
      if (reason === 'prompt-unreadable') {
        return 'white prompt blocking the view — if it is a gift box, open and claim it; otherwise move spots';
      }
      if (reason === 'claim-not-town-key') return 'gift box — claim it yourself; the bot only auto-claims a Town Key';
      if (reason === 'paid-dialog') return 'gift box — this is a paid dialog; close it yourself, then resume';
      if (reason === 'claim-control-missing') return 'gift box — claim control not found; claim it yourself';
      return 'gift box — open it and claim the Town Key to continue';
    }
    if (status.gift.stage === 'claim') return 'gift box — claiming the Town Key';
    return 'gift box — opening it; the clock is paused';
  }

  /**
   * The banner keeps its short sentence; the title/accessible name carry the evidence that used to
   * require __fish.giftProbe(): stage, reason, control labels/classes, and the prompt/box points.
   */
  function giftControlLabels(controls, max) {
    var out = [];
    var list = Array.isArray(controls) ? controls : [];
    for (var i = 0; i < list.length && i < max; i++) {
      var c = list[i] || {};
      var cls = String(c.className || '').split(/\s+/).filter(Boolean)[0];
      out.push(String(c.text || '?') + (cls ? ' [' + cls + ']' : ''));
    }
    return out;
  }

  var giftBannerMemoKey = '', giftBannerMemoText = '';
  function giftBannerDiag(status) {
    var g = status && status.gift;
    if (!g) return '';
    var d = g.dialog;
    var p = g.prompt;
    var key = [g.stage || '', g.reason || '', d && d.text ? String(d.text).slice(0, 60) : '',
      d && d.controls ? d.controls.length : 0,
      giftControlLabels(d && d.controls, 6).join(','),
      p ? [p.cx, p.cy, p.w, p.h].join(',') : '',
      g.boxPoint ? g.boxPoint.x + ',' + g.boxPoint.y : ''].join('|');
    if (key === giftBannerMemoKey) return giftBannerMemoText;
    var bits = [];
    if (g.stage) bits.push('stage=' + g.stage);
    if (g.reason) bits.push('reason=' + g.reason);
    if (d) {
      if (d.text) bits.push('dialog="' + String(d.text).slice(0, 60) + '"');
      var controls = giftControlLabels(d.controls, 6);
      if (controls.length) bits.push('controls=' + controls.join(', '));
    }
    if (p) bits.push('prompt=' + [p.cx, p.cy, p.w, p.h].join(','));
    if (g.boxPoint) bits.push('box=' + g.boxPoint.x + ',' + g.boxPoint.y);
    giftBannerMemoKey = key;
    giftBannerMemoText = bits.join(' · ');
    return giftBannerMemoText;
  }

  /**
   * The gift facts a diagnostics copy must carry: the raw blocked reason and the dialog text the
   * classifier actually read. The banner phrases the reason for a player; this keeps the evidence.
   * Read-only, null-safe, and additive to exportRun().
   */
  function giftExportDiag(g) {
    if (!g) return null;
    var d = g.dialog || null;
    return {
      open: !!g.open,
      blocked: !!g.blocked,
      stage: g.stage || null,
      reason: g.reason || null,
      blockedMs: Number(g.blockedMs) || 0,
      retries: Number(g.retries) || 0,
      escaped: !!g.escaped,
      escapeReason: g.escapeReason || null,
      dialog: d && d.text ? String(d.text).slice(0, 160) : null,
      controls: (d && d.controls ? d.controls : []).slice(0, 8).map(function (c) {
        return { text: String((c && c.text) || ''), className: String((c && c.className) || '') };
      }),
    };
  }

  /**
   * One Diagnostics line for a gift hold: the raw reason token, the dialog text and the first
   * control labels/classes. The banner names the consequence; this is the evidence a report needs.
   */
  function giftDiagText(status) {
    var g = status && status.gift;
    if (!g || !g.open) return '';
    var d = g.dialog;
    var blocked = g.blocked ? 1 : 0;
    var stage = g.stage || '';
    var reason = g.reason || '';
    var blockedMs = g.blockedMs || 0;
    var retries = g.retries || 0;
    var escaped = g.escaped ? 1 : 0;
    var escapeReason = g.escapeReason || '';
    var dialogRaw = d && d.text ? d.text : '';
    var controlsRaw = d && Array.isArray(d.controls) ? d.controls : null;
    var ctlLen = controlsRaw ? Math.min(4, controlsRaw.length) : 0;
    var m = diagMemo.gift;
    var ctlSame = !!m.valid && m.ctlLen === ctlLen;
    if (ctlSame) {
      for (var ci = 0; ci < ctlLen; ci++) {
        var c = controlsRaw[ci] || {};
        var ct = c.text != null ? c.text : '';
        var cc = c.className != null ? c.className : '';
        if (m.ctlText[ci] !== ct || m.ctlClass[ci] !== cc) { ctlSame = false; break; }
      }
    }
    if (ctlSame && m.valid && m.blocked === blocked && m.stage === stage && m.reason === reason &&
      m.blockedMs === blockedMs && m.retries === retries && m.escaped === escaped &&
      m.escapeReason === escapeReason && m.dialogRaw === dialogRaw) return m.text;
    m.valid = true;
    m.blocked = blocked;
    m.stage = stage;
    m.reason = reason;
    m.blockedMs = blockedMs;
    m.retries = retries;
    m.escaped = escaped;
    m.escapeReason = escapeReason;
    m.dialogRaw = dialogRaw;
    m.ctlLen = ctlLen;
    m.ctlText = [];
    m.ctlClass = [];
    for (var cj = 0; cj < ctlLen; cj++) {
      var cr = controlsRaw[cj] || {};
      m.ctlText.push(cr.text != null ? cr.text : '');
      m.ctlClass.push(cr.className != null ? cr.className : '');
    }
    var bits = ['gift: ' + (g.blocked ? 'blocked' : (g.stage || 'open'))];
    if (g.reason) bits.push('reason=' + g.reason);
    if (g.blocked && g.blockedMs) bits.push('age=' + Math.round(g.blockedMs / 1000) + 's');
    if (g.retries) bits.push('retries=' + g.retries);
    if (g.escaped) bits.push('escaped=' + (g.escapeReason || 'yes'));
    if (d && d.text) bits.push('dialog="' + String(d.text).slice(0, 80) + '"');
    var controls = giftControlLabels(d && d.controls, 4);
    if (controls.length) bits.push('controls=' + controls.join(', '));
    m.text = bits.join(' · ');
    diagMemo.rowFormats++;
    return m.text;
  }

  /* The phase chip says "paused"; it never said why or since when, and that answer lived in
   * __panel.state. This is the same fact, in the place the player is already looking. */
  /** @satisfies {Record<PauseReason, string>} */
  var PAUSE_WHY = {
    user: 'you paused it',
    hidden: 'the tab was hidden',
    seat: 'the character was standing',
    focus: 'a focus session is running',
    'no-catch': 'nothing bit for 10 minutes',
    'cast-stall': 'the cast never landed',
    'gift': 'a gift box is blocking the prompt',
    'player-block': 'a nearby player blocked the spot',
    'profile-open': 'a player profile was open',
    'game-inventory': 'the game inventory was open',
    'result-missing': 'the game is waiting for a fishing result'
  };

  /** Stop reasons that are not pause reasons need words too: `last stop: cast-stall` was the one
   * line a stopped player could not read. The pause map supplies every shared reason. */
  /** @type {Record<string, string>} */
  var STOP_WHY = Object.assign({}, PAUSE_WHY, {
    duration: 'the timer finished',
    'daily-cap': 'the daily cap was reached',
    window: 'the clock window closed',
    errors: 'too many errors',
    'no-seat': 'the character never sat down',
    'gift-blocked': 'the gift box could not be cleared',
    'core-crash': 'the fishing core kept stopping',
    detector: 'the dial could not be found at this view size',
    'detector-blind': 'the detector stayed blind and the reload limit was reached',
    'panel-error': 'the panel kept failing and the reload limit was reached',
    'repair-loop': 'the repair failed twice; check the game view'
  });

  /**
   * Keep the last named stop for the chip. This is UI history only: it never starts, resumes or
   * proves a run. A reload after a safety stop can then show why it stopped, not a bare idle.
   */
  function rememberStopReason(reason, at) {
    if (!reason || typeof reason !== 'string') return;
    try {
      writeJSON(LAST_STOP_KEY, {
        reason: reason,
        at: typeof at === 'number' ? at : Date.now(),
        tabId: tabId() || undefined
      });
    } catch (e) {}
  }

  /** Restore that history on a fresh page unless a live run owns the tab or it is another tab's. */
  function restoreLastStop() {
    if (!state || state.stopReason) return;
    if (state.phase !== 'idle' && state.phase !== 'cooldown') return;
    var rec = readJSON(LAST_STOP_KEY, null);
    if (!rec || typeof rec.reason !== 'string' || typeof rec.at !== 'number') return;
    if (Date.now() - rec.at > LAST_STOP_TTL_MS) return;
    var tab = tabId();
    if (rec.tabId && tab && rec.tabId !== tab) return;
    var live = readJSON(LIVE_KEY, null);
    if (live && (live.phase === 'running' || live.phase === 'paused' || live.phase === 'waiting')) return;
    state.stopReason = rec.reason;
  }

  function clearLastStop() {
    try { localStorage.removeItem(LAST_STOP_KEY); } catch (e) {}
  }

  function clockTime(at) {
    // Trophy rows, the lightbox and pause notes all read a wall-clock catch time; AM/PM is
    // easier to scan than 24h in a narrow 264px panel.
    return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  }

  /** '' unless the run is paused: the reason in plain words plus the clock time it happened. */
  function pauseNoteFor(s, now) {
    if (!s || s.phase !== 'paused' || !s.pauseReason) return '';
    now = now || Date.now();
    var line = 'paused';
    if (s.pausedAt) {
      line += ' ' + clockTime(s.pausedAt);
      var age = now - s.pausedAt;
      if (age >= 90 * 60 * 1000) line += ' (' + Math.round(age / 3600000) + 'h ago)';
      else if (age >= 90 * 1000) line += ' (' + Math.round(age / 60000) + ' min ago)';
    }
    line += ' · ' + (PAUSE_WHY[s.pauseReason] || s.pauseReason);
    if (s.pauseReason === 'user') line += ' · press Resume';
    else if (s.retryAt) line += ' · retrying ' + clockTime(s.retryAt);
    return line;
  }

  /** Keep the style/volume rows and the outside test hooks on one source of truth. */
  var chimeUiCache = '';
  /** 60 is empty and 180 is full; one decimal is enough for a 4px track. */
  function chimeVolumePct(value) {
    return (Math.round(((value - 60) / 120) * 1000) / 10) + '%';
  }
  function syncChimeControls(announce) {
    var key = String(chimeVolumePref);
    if (window.__panel) {
      window.__panel.chimeVolume = chimeVolumePref;
    }
    if (chimeUiCache !== key) {
      chimeUiCache = key;
      if (ui.chimeVolRange) {
        ui.chimeVolRange.value = String(chimeVolumePref);
        ui.chimeVolRange.setAttribute('aria-valuetext', chimeVolumePref + ' percent');
        ui.chimeVolRange.style.setProperty('--vol-pct', chimeVolumePct(chimeVolumePref));
      }
      if (ui.chimeVolNum) ui.chimeVolNum.textContent = chimeVolumePref + '%';
    }
    // The sr-only status is a commit announcement, not a drag-time ticker.
    if (announce !== false && ui.chimeVolStatus) ui.chimeVolStatus.textContent = 'Chime volume ' + chimeVolumePref + ' percent';
  }

  /** Pending audition timers, so a second style change replaces the first instead of stacking. */
  var auditionTimers = [];

  /** Preview the permanent voice set: the three alternates audition in order. */
  function auditionChime() {
    try { unlockAudio(); } catch (e) {}
    auditionTimers.forEach(function (id) { clearTimeout(id); });
    auditionTimers = [];
    ['shiny', 'epic', 'christmas'].forEach(function (kind, i) {
      auditionTimers.push(setTimeout(function () { playCatchChime(kind, true); }, i * 620));
    });
  }

  function syncChimeTierButtons() {
    if (!ui.chimeTierButtons) return;
    var master = !!rareChimePref;
    CHIME_TIER_KEYS.forEach(function (kind) {
      var btn = ui.chimeTierButtons[kind];
      if (!btn) return;
      var on = !!rareChimeTiers[kind];
      // The master switch silences everything. Grey the tiers out too, or a lit grid beside an
      // "off" master reads as a broken switch. The stored choices are untouched: turning the
      // master back on restores exactly what was selected before.
      if (btn.disabled !== !master) btn.disabled = !master;
      if (btn.textContent !== CHIME_TIER_SHORT[kind]) btn.textContent = CHIME_TIER_SHORT[kind];
      var ariaLabel = CHIME_TIER_LABELS[kind] + ' catch chime';
      if (btn.getAttribute('aria-label') !== ariaLabel) btn.setAttribute('aria-label', ariaLabel);
      var ariaDisabled = master ? 'false' : 'true';
      if (btn.getAttribute('aria-disabled') !== ariaDisabled) btn.setAttribute('aria-disabled', ariaDisabled);
      var lit = !!(on && master);
      if (btn.classList.contains('on') !== lit) btn.classList.toggle('on', lit);
      var pressed = lit ? 'true' : 'false';
      if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed);
      var title = master
        ? 'audition and toggle the ' + CHIME_TIER_LABELS[kind] + ' catch motif'
        : 'turn on Rare catch chime first';
      if (btn.title !== title) btn.title = title;
    });
  }

  function render() {
    if (!ui.card) return;
    resetPaintPerf();
    try { renderMissions(); } catch (e) { /* display-only; a game UI change reads as no quests */ }
    var phase = state.phase;
    /** @type {FishStatus | null} */
    var status = preStatus;
    if (!status) {
      try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
    }
    // A stalled core still looks like "running" from the outside - the phase never changed, the
    // frames did. Say what is actually happening, in the place the phase is printed.
    var stalled = !!(status && status.running && status.stalled);
    // The core's own verdict, and only a high-severity one: the chip is the phase label the owner
    // reads at a glance, so a warning would be noise next to it. A named failure ("detector-blind",
    // "snapshot-fallback") is worth more than "running" when the bot has silently stopped working.
    /** @type {any} */
    var doc = null;
    /** @type {any} */
    var fdoc = null;
    try { fdoc = fish(); } catch (e) { fdoc = null; }
    /** @type {string | null} */
    var docKey = null;
    if (fdoc && typeof fdoc.healthKey === 'function' && typeof fdoc.doctor === 'function') {
      try {
        var dk = fdoc.healthKey({
          phase: state && state.phase,
          pauseReason: state && state.pauseReason,
          pauseMs: state && state.blindPauseMs,
        });
        if (typeof dk === 'string') docKey = dk;
      } catch (e) { docKey = null; }
    }
    var dm = diagMemo.doctor;
    if (docKey != null && dm.valid && dm.key === docKey && dm.fish === fdoc && dm.fn === fdoc.doctor) {
      doc = dm.report;
    } else {
      try { doc = (fdoc && fdoc.doctor) ? fdoc.doctor() : null; } catch (e) { doc = null; }
      if (docKey != null && doc && typeof doc === 'object') {
        dm.valid = true;
        dm.key = docKey;
        dm.fish = fdoc;
        dm.fn = fdoc.doctor;
        dm.report = doc;
      } else {
        dm.valid = false;
      }
    }
    var alarm = !!(doc && doc.severity === 'high' && !stalled);
    // The doctor's verdict for a stuck catch is the honest one, but the chip is what the player reads
    // at a glance: name the state instead of the detector's internal id.
    var chipMissing = resultMissingNow();
    var stopCode = ((phase === 'idle' || phase === 'cooldown') && state.stopReason && !stalled && !chipMissing && !alarm)
      ? ' · ' + state.stopReason : '';
    var chipText = (stalled ? 'stalled' : (chipMissing ? 'no result' : (alarm ? doc.verdict : phase))) + stopCode;
    if (ui.chip.textContent !== chipText) {
      ui.chip.textContent = (stalled ? 'stalled' : (chipMissing ? 'no result' : (alarm ? doc.verdict : phase))) + stopCode;
    }
    var chipTitle = alarm ? doc.action
      : (stopCode ? 'last stop: ' + ((STOP_WHY && STOP_WHY[String(state.stopReason)]) || state.stopReason) : '');
    if (ui.chip.title !== chipTitle) ui.chip.title = chipTitle;
    var dotClass = 'dot ' + (stalled ? 'stalled' : phase);
    if (ui.dot.className !== dotClass) ui.dot.className = dotClass;
    renderMark('status');
    var flow = state.mode === 'flow';
    if (ui.modeToggle && lastModePaint !== flow) {
      lastModePaint = flow;
      if (ui.modeName) ui.modeName.textContent = flow ? 'Flow' : 'Timed';
      ui.modeToggle.classList.toggle('flow-on', flow);
      ui.modeToggle.setAttribute('aria-label', 'Mode: ' + (flow ? 'Flow' : 'Timed') + '. Switch to ' + (flow ? 'Timed' : 'Flow') + '.');
      ui.modeToggle.setAttribute('aria-pressed', flow ? 'true' : 'false');
    }
    if (ui.timedWrap && ui.timedWrap.style.display !== (flow ? 'none' : '')) ui.timedWrap.style.display = flow ? 'none' : '';
    var winText = state.window.on ? 'on' : 'off';
    if (ui.winToggle.textContent !== winText) ui.winToggle.textContent = winText;
    setDomColor(ui.winToggle, state.window.on ? '#5ad18b' : '#9aa4ae');
    var winPressed = state.window.on ? 'true' : 'false';
    if (ui.winToggle.getAttribute('aria-pressed') !== winPressed) ui.winToggle.setAttribute('aria-pressed', winPressed);
    if (ui.timeRow.style.display !== (state.window.on ? '' : 'none')) ui.timeRow.style.display = state.window.on ? '' : 'none';
    renderUpsellToggle();
    renderFocusToggle();
    renderPipToggle();
    renderCapture();

    if (!focused(ui.dur.val)) ui.dur.val.value = minutesText(state.durationMs);
    if (!focused(ui.cool.val)) ui.cool.val.value = minutesText(state.cooldownMs);
    if (!focused(ui.cap.val)) ui.cap.val.value = minutesText(state.dailyCapMs);
    if (!focused(ui.hidden.val)) ui.hidden.val.value = stepperText('hidden', state.hiddenStopMs);
    var chainText = state.chain ? 'on' : 'off';
    if (ui.chainToggle.textContent !== chainText) ui.chainToggle.textContent = chainText;
    if (ui.chainToggle.style.color !== (state.chain ? '#5ad18b' : '#9aa4ae')) ui.chainToggle.style.color = state.chain ? '#5ad18b' : '#9aa4ae';
    var chainPressed = state.chain ? 'true' : 'false';
    if (ui.chainToggle.getAttribute('aria-pressed') !== chainPressed) ui.chainToggle.setAttribute('aria-pressed', chainPressed);
    if (ui.reloadSelect) {
      if (ui.reloadSelect.value !== continueAfterReload) ui.reloadSelect.value = continueAfterReload;
      setDomTitle(ui.reloadSelect, continueAfterReload === 'off'
        ? 'off: a page reload ends the run with one row'
        : continueAfterReload === 'auto'
          ? 'auto: a proven reload continues the run at once'
          : 'ask: a proven reload offers the same run back');
    }
    if (ui.recoverToggle) {
      var recoverOn = autoRecoverOn();
      var recoverText = recoverOn ? 'on' : 'off';
      setDomText(ui.recoverToggle, recoverText);
      setDomColor(ui.recoverToggle, recoverOn ? '#5ad18b' : '#9aa4ae');
      setDomAttr(ui.recoverToggle, 'aria-pressed', recoverOn ? 'true' : 'false');
    }
    if (ui.inPlaceToggle) {
      var inPlaceOnNow = inPlaceOn();
      var inPlaceText = inPlaceOnNow ? 'on' : 'off';
      setDomText(ui.inPlaceToggle, inPlaceText);
      setDomColor(ui.inPlaceToggle, inPlaceOnNow ? '#5ad18b' : '#9aa4ae');
      setDomAttr(ui.inPlaceToggle, 'aria-pressed', inPlaceOnNow ? 'true' : 'false');
    }
    if (ui.chimeToggle) {
      var chimeText = rareChimePref ? 'on' : 'off';
      setDomText(ui.chimeToggle, chimeText);
      setDomColor(ui.chimeToggle, rareChimePref ? '#5ad18b' : '#9aa4ae');
      setDomAttr(ui.chimeToggle, 'aria-pressed', rareChimePref ? 'true' : 'false');
    }
    syncChimeTierButtons();
    renderVerBadge();
    if (!focused(ui.time_from.val)) ui.time_from.val.value = state.window.start;
    if (!focused(ui.time_to.val)) ui.time_to.val.value = state.window.stop;

    /** @type {Record<string, any>} */
    var stats = (status && status.stats) || {};

    // A long-blind detector is not a slow bite: after the doctor's 45 s warning the session pauses
    // as cast-stall and retries, so the age of the silence has to outlive those pauses. The note
    // stays in the banner chain below, ahead of the cast-stall retry and any transient log-offline
    // line, so it remains visible until the detector sees something again.
    var hatch = reloadHatchNow(status);
    var blindNote = hatch.blindNote;

    var leftText = leftTextNow();
    if (ui.mLeft.textContent !== leftText) ui.mLeft.textContent = leftText;
    if (ui.mCatches.textContent !== String(state.catchCount || 0)) ui.mCatches.textContent = String(state.catchCount || 0);
    if (ui.mPresses.textContent !== String(stats.presses || 0)) ui.mPresses.textContent = String(stats.presses || 0);
    var todayText = todayTextNow();
    if (ui.mToday.textContent !== todayText) ui.mToday.textContent = todayText;
    renderMark('controls');
    renderLog();
    renderMark('log');
    renderPerf();
    renderMark('perf');
    paintHealthKey = docKey;
    renderDetectorHealth();
    renderDiagHold(status);
    renderDiagStall();
    renderDiagGift(status);
    renderDiagTravel();
    renderDiagPos();
    renderDiagBlind();
    renderMark('diag');
    renderReceipt();
    renderMark('receipt');


        var resultMissing = chipMissing;
    var primary = ui.primary;
    var secondary = ui.secondary;
    var pCls = 'primary', pDisabled = false, pIcon = 'play_arrow', pLabel = 'Start';
    var pTitle = 'start a session';
    var sCls = 'secondary hide', sTitle = '';
    /** @type {string|null} */ var sIcon = null;
    /** @type {string|null} */ var sLabel = null;
    if (phase === 'running') {
      pIcon = 'pause'; pLabel = 'Pause';
      pTitle = 'hold this session without ending it' + (flow ? '' : ' or starting the cooldown');
      sIcon = 'stop'; sLabel = 'Stop'; sCls = 'secondary';
      sTitle = flow ? 'end the session' : 'end the session and start the cooldown';
    } else if (phase === 'paused') {
      sIcon = 'stop'; sLabel = 'Stop'; sCls = 'secondary';
      sTitle = flow ? 'end the session' : 'end the session and start the cooldown';
      if (resultMissing) {
        pIcon = 'refresh'; pLabel = 'Reload game';
        pTitle = 'reload the game tab to clear the stuck catch';
        setButtonAction(primary, 'refresh', 'Reload game');
      } else {
        pIcon = 'play_arrow'; pLabel = 'Resume';
        pTitle = 'continue the same session, with its remaining time';
      }
    } else if (phase === 'waiting') {
      pIcon = 'stop'; pLabel = 'Stop'; pCls = 'primary stop';
      pTitle = 'stop waiting for the clock window';
    } else if (phase === 'cooldown') {
      var left = state.cooldownUntil ? state.cooldownUntil - Date.now() : 0;
      pIcon = 'schedule'; pLabel = left > 0 ? 'Cooling down ' + minutesText(left) : 'Start';
      pDisabled = left > 0;
      if (left > 0) {
        pTitle = 'the cooldown is self-imposed; use Start now to skip it';
        sIcon = 'play_arrow'; sLabel = 'Start now'; sCls = 'secondary';
        sTitle = 'skip the rest of the cooldown and start fishing';
      } else {
        pTitle = '';
      }
    }
    setDomClass(primary, pCls);
    setDomDisabled(primary, pDisabled);
    setButtonAction(primary, pIcon, pLabel);
    setDomTitle(primary, pTitle);
    setDomClass(secondary, sCls);
    setDomDisabled(secondary, false);
    if (sIcon && sLabel) setButtonAction(secondary, sIcon, sLabel);
    setDomTitle(secondary, sTitle);

    // The single most confusing stop: the core is running but the game will not bite because the
    // character is standing up. Fishing in lofi.town is seat-based (the CAST! prompt is only emitted
    // from the sit-down path), so nothing the bot can click will start a cast - only sitting down
    // again will. Say that plainly, ahead of the log-offline chatter.
    // A stall outranks everything: the session is not running however the phase reads, and the
    // clock has stopped, so the player needs to know before the budget does.
    var stallNote = stalled ? 'loop stalled — the game stopped giving the bot frames; the clock is paused' : '';
    // A missing result is not a seat or cast problem: the game already disabled input while it
    // waits for a result that never arrived. Say what to do instead of letting the seat probe run.
    var resultNote = '';
    if (resultMissing) {
      // The old copy claimed an "input lock" the panel never measured. Say what is known: the game
      // has not answered the last catch, the clock is held, and what the panel will do about it.
      // Wall time on both sides, like the reload grace: a performance.now() stamp here printed a
      // ~1.8e9 s hold in the 3.9.88 audit.
      var heldAt = status && typeof status.resultMissingWallAt === 'number' && status.resultMissingWallAt > 0
        ? status.resultMissingWallAt
        : (state.resultSince || (state.pausedAt != null ? state.pausedAt : Date.now()));
      var heldSecs = Math.max(0, Math.round((Date.now() - heldAt) / 1000));
      var recovering = autoRecoverOn();
      var tail = ' — reload the game to recover';
      if (reloadBlocked) tail = ' — reload cap (2/hour) reached; reload the game to recover';
      else if (recovering) tail = ' — reloading to recover';
      resultNote = 'no result for ' + heldSecs + ' s — the game has not answered the last catch; the clock is held' + tail;
    }
    var giftNote = giftNoteFor(status, phase, focusOn);
    if (ui.giftBar) {
      var giftBarWasHidden = ui.giftBar.classList.contains('hide');
      if (giftBarWasHidden !== !giftNote) {
        ui.giftBar.classList.toggle('hide', !giftNote);
        layoutDirty = true;
      }
    }
    // A focused text field is a deliberate pause, not a seat problem: the game ignores the cast
    // key while it has focus, and the run resumes on its own when focus leaves.
    var typingNote = status && status.typing
      ? 'typing — paused: a text field has focus, fishing resumes when it does not'
      : '';
    var seatNote = seatNoteFor(status, phase, focusOn);
    // A focus session outranks the log-offline chatter: the run will look alive while the game
    // refuses every cast, which is the most expensive way to spend a budget.
    var focus = inFocusSession();
    // The bot's own focus hold outranks the notice: this one is a decision, not a warning.
    var focusModeNote = focusOn ? 'paused for this focus session (toggle off to resume)' : '';
    var focusNote = focus ? FOCUS_NOTE : '';
    // A tap landing where no dial follows means a nearby player's name tag or an open
    // profile is swallowing the cast: pause the clock and say to move spots. A cast that
    // never lands (no prompt, no dial 90 s after a catch) gets its own retry line.
    var playerNote = '';
    if ((status && (status.playerBlocked || status.profileOpen)) || state.pauseReason === 'player-block' || state.pauseReason === 'profile-open') {
      if (phase === 'running' || phase === 'paused') playerNote = 'player in the way — move spots or close the profile';
    }
    // The game's own inventory open over the game: say so on the banner, in the same slot and
    // style as the nearby-player note, so the notice chain keeps its existing precedence.
    if (!playerNote && ((status && status.gameInventory) || state.pauseReason === 'game-inventory')) {
      if (phase === 'running' || phase === 'paused') playerNote = 'game inventory open — close it to keep fishing';
    }
    var castNote = '';
    if (state.pauseReason === 'cast-stall' && (phase === 'running' || phase === 'paused')) {
      // Say the measured silence and which retry this pause is waiting for. The old line guessed at
      // a profile popup the panel already names itself (playerNote), and never said the retry was
      // bounded - the friend's 3.9.85 report could not tell a repair from a frozen bot.
      var maxTries = stallRetryMax();
      var usedTries = state.retries || 0;
      var retryCopy = usedTries >= maxTries
        ? maxTries + ' retries used'
        : 'retrying ' + (usedTries + 1) + ' of ' + maxTries;
      castNote = 'cast stalled — no prompt or dial for ' + Math.round(castStallMs() / 1000) + ' s; ' + retryCopy;
    }
    var pauseNote = pauseNoteFor(state);
    // A stop is the thing the player most needs to understand, and it used to be invisible: the
    // phase went back to idle and nothing said whether the tab, the clock or the cap ended it.
    var stopNote = '';
    if (!stallNote && !seatNote && !focusNote && !banner && (phase === 'idle' || phase === 'cooldown') && state.stopReason) {
      stopNote = 'last stop: ' + (STOP_WHY[state.stopReason] || state.stopReason);
      if (state.stopReason === 'cast-stall' && lastStall && typeof lastStall.sinceBubbleMs === 'number') {
        stopNote += ' · no prompt for ' + Math.max(1, Math.round(lastStall.sinceBubbleMs / 60000)) + ' min';
      }
      if (phase === 'cooldown' && state.cooldownUntil) {
        stopNote += ' · start after ' + clockTime(state.cooldownUntil);
      } else if (state.window.on) {
        stopNote += ' · window ' + state.window.start + '–' + state.window.stop;
      }
      if (state.chain) stopNote += ' · chaining on';
    }
    // A panel exception must not be hidden by the blind warning: the blind line says the detector
    // is silent, while the panel-error line says why the panel cannot act on it. Keep the error
    // above blind in both the text and the colour chain.
    var panelErrorVisible = banner.indexOf('panel error') === 0;
    var note = stallNote || resultNote || typingNote || giftNote || seatNote || focusModeNote || focusNote || playerNote || (panelErrorVisible ? banner : '') || blindNote || castNote || pauseNote || banner || stopNote;
    var bannerNoteBefore = ui.banner.textContent;
    if (bannerNoteBefore !== note) { ui.banner.textContent = note; layoutDirty = true; }
    if (ui.reloadBar) {
      var reloadHatch = hatch.blindOrError;
      var reloadBarWasHidden = ui.reloadBar.classList.contains('hide');
      if (reloadBarWasHidden !== !reloadHatch) {
        ui.reloadBar.classList.toggle('hide', !reloadHatch);
        layoutDirty = true;
      }
    }
    var giftDiag = giftNote ? giftBannerDiag(status) : '';
    var bannerTitle = giftDiag ? 'gift diagnostics — ' + giftDiag : '';
    if (ui.banner.title !== bannerTitle) ui.banner.title = giftDiag ? 'gift diagnostics — ' + giftDiag : '';
    if (giftDiag) {
      var bannerAria = note + '. ' + giftDiag;
      if (ui.banner.getAttribute('aria-label') !== bannerAria) ui.banner.setAttribute('aria-label', bannerAria);
    } else if (ui.banner.hasAttribute('aria-label')) ui.banner.removeAttribute('aria-label');
    var bannerClassBefore = ui.banner.className;
    var bannerClass = 'banner';
    if (stallNote) bannerClass = 'banner stall';
    else if (resultNote) bannerClass = 'banner result';
    else if (typingNote) bannerClass = 'banner typing';
    else if (giftNote) bannerClass = 'banner gift';
    else if (seatNote) bannerClass = 'banner seat';
    else if (playerNote) bannerClass = 'banner seat';
    else if (panelErrorVisible) bannerClass = 'banner panel-error';
    else if (blindNote) bannerClass = 'banner blind';
    else if ((focus || focusOn) && !banner) bannerClass = 'banner focus';
    else if ((pauseNote || stopNote) && !banner) bannerClass = 'banner info';
    else if (banner && bannerTone === 'success') bannerClass = 'banner success';
    if (bannerClassBefore !== bannerClass) {
      if (stallNote) ui.banner.className = 'banner stall';
      else if (panelErrorVisible) ui.banner.className = 'banner panel-error';
      else ui.banner.className = bannerClass;
      layoutDirty = true;
    }
    var bannerDisplayBefore = ui.banner.style.display;
    var bannerDisplay = note ? '' : 'none';
    if (bannerDisplayBefore !== bannerDisplay) { ui.banner.style.display = bannerDisplay; layoutDirty = true; }

    // Observable from the outside even though the shadow root is closed.
    if (host) {
      if (host.dataset.phase !== phase) host.dataset.phase = phase;
      if (host.dataset.catches !== String(state.catchCount || 0)) host.dataset.catches = String(state.catchCount || 0);
      if (status && status.needsSeat) host.dataset.needsSeat = '1'; else delete host.dataset.needsSeat;
      if (status && status.typing) host.dataset.typing = '1'; else delete host.dataset.typing;
      if (status && status.gift && status.gift.open) host.dataset.gift = '1'; else delete host.dataset.gift;
      if (status && status.giftBlocked) host.dataset.giftBlocked = '1'; else delete host.dataset.giftBlocked;
      if (chipMissing) host.dataset.resultMissing = '1'; else delete host.dataset.resultMissing;
      if (state.pauseReason) host.dataset.pauseReason = state.pauseReason; else delete host.dataset.pauseReason;
      if (focus) host.dataset.focus = '1'; else delete host.dataset.focus;
      if (focusOn) host.dataset.focusMode = '1'; else delete host.dataset.focusMode;
      if (stalled) host.dataset.stalled = '1'; else delete host.dataset.stalled;
      if (hatch.blindMs != null) host.dataset.blind = '1'; else delete host.dataset.blind;
      if ((status && status.playerBlocked) || state.pauseReason === 'player-block') host.dataset.playerBlocked = '1'; else delete host.dataset.playerBlocked;
      if ((status && status.profileOpen) || state.pauseReason === 'profile-open') host.dataset.profileOpen = '1'; else delete host.dataset.profileOpen;
      if ((status && status.gameInventory) || state.pauseReason === 'game-inventory') host.dataset.gameInventory = '1'; else delete host.dataset.gameInventory;
      var invNowOpen = !!((status && status.gameInventory) || state.pauseReason === 'game-inventory');
      if (invNowOpen !== invLastGameOpen) {
        invLastGameOpen = invNowOpen;
        if (!invNowOpen && !invSheetOpen) invRefreshCount();
      }
    }

    renderMark('banner');
    if (layoutDirty) place();
    renderMark('layout');
  }

  /* ------------------------------------------------------------ layout ---- */

  function zoneRect() {
    var f = fish();
    var L = window.AutoFishLayout;
    if (!f || !f.zones || !L) return null;
    try {
      var z = f.zones();
      return L.unionRect([z.bubble, z.dial, z.card, z.hintZone]);
    } catch (e) { return null; }
  }

  /**
   * Cap the scrolling body so the whole card, including the header, banner and inline prompt,
   * fits inside the live viewport with the same 12 px margin AutoFishLayout uses. The body keeps
   * its own scrollbar; this only decides how much of it can render at once.
   */
  function fitBodyToViewport() {
    if (!ui.body || collapsed) return;
    var cardRect = ui.card.getBoundingClientRect();
    var bodyRect = ui.body.getBoundingClientRect();
    var chrome = Math.max(0, cardRect.height - bodyRect.height);
    // 84 px is AutoFishLayout's normal top (12 px margin + 72 px HUD inset); keep a 12 px
    // bottom margin as well, so an expanded card never has to jump to the viewport edge.
    var targetBody = Math.max(0, window.innerHeight - 84 - 12 - chrome);
    var style = getComputedStyle(ui.body);
    var padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    // max-height applies to the content box; subtract the body's own vertical padding so the
    // rendered body (and therefore the card) never exceeds the target.
    ui.body.style.maxHeight = Math.max(0, Math.round(targetBody - padding)) + 'px';
  }

  function layoutZoneSig(zone) {
    return zone ? [Math.round(zone.x), Math.round(zone.y), Math.round(zone.w), Math.round(zone.h)].join(',') : '';
  }

  /** Cheap change detection: no DOM layout reads, only viewport and game-zone numbers. */
  function noteLayoutChange() {
    var vp = window.innerWidth + 'x' + window.innerHeight;
    if (vp !== lastLayoutViewport) { lastLayoutViewport = vp; layoutDirty = true; }
    var zs = layoutZoneSig(zoneRect());
    if (zs !== lastLayoutZone) { lastLayoutZone = zs; layoutDirty = true; }
  }

  function place() {
    if (!host || dragging || cardViewAnim) return;
    var L = window.AutoFishLayout;
    if (!L) return;
    noteLayoutChange();
    if (placed && !layoutDirty) return;
    layoutDirty = false;
    fitBodyToViewport();
    var size = collapsed ? { w: 48, h: 48 } : { w: 264, h: ui.card.getBoundingClientRect().height || 300 };
    var zone = zoneRect();
    var exclude = zone ? L.inflate(zone, 12) : null;
    // If the current position still clears the fishing UI, stay there. Recomputing the preferred
    // corner every 250 ms made the panel jump left/right every time a catch card appeared.
    if (placed) {
      var current = host.getBoundingClientRect();
      var sameSize = Math.abs(current.width - size.w) < 1 && Math.abs(current.height - size.h) < 1;
      var inside = current.left >= 0 && current.top >= 0 &&
        current.right <= window.innerWidth && current.bottom <= window.innerHeight;
      if (sameSize && inside && !L.intersects({ x: current.left, y: current.top, w: current.width, h: current.height }, exclude)) return;
    }
    var res = L.place({
      panel: size,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      exclude: exclude,
      topInset: 72,
      bottomInset: 88,
      preferred: dragged || null
    });
    if (res === 'pill') {
      if (!collapsed) {
        if (!userExpanded) { setCollapsed(true); return; }
        // No room that clears the game, but the owner opened this on purpose: take the top-left
        // corner below the HUD strip when it fits, otherwise slide up just enough to keep the
        // whole card on-screen rather than bounce back to a pill.
        res = {
          x: 12,
          y: Math.max(12, Math.min(84, window.innerHeight - size.h - 12)),
          w: size.w,
          h: size.h
        };
      } else {
        res = { x: window.innerWidth - 60, y: 12, w: 48, h: 48 };
      }
    }
    host.style.left = Math.round(res.x) + 'px';
    host.style.top = Math.round(res.y) + 'px';
    placed = true;
  }

  function restorePosition() {
    var pos = readJSON(POS_KEY, null);
    if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') dragged = { x: pos.x, y: pos.y };
    if (pos && pos.collapsed) setCollapsed(true);
  }

  function setCollapsed(next) {
    collapsed = next;
    layoutDirty = true;
    ui.card.classList.toggle('hide', collapsed);
    ui.pill.classList.toggle('hide', !collapsed);
    var pos = readJSON(POS_KEY, {}) || {};
    pos.collapsed = collapsed;
    writeJSON(POS_KEY, pos);
    place();
  }

  function startDrag(e) {
    if (!host || (e.button != null && e.button !== 0)) return;
    // The head is the drag handle AND the home of the collapse button and update link.
    // setPointerCapture(host) retargets the later pointerup to the host, so the browser computes
    // the click against the host and the child's own handler never runs - a dead control that looks
    // alive. Leave every interactive child alone: no drag, no capture, and its click lands normally.
    if (e.target && e.target.closest && e.target.closest('button,a,input,select,textarea,[role="button"]')) return;
    var r = host.getBoundingClientRect();
    dragging = {
      dx: e.clientX - r.left, dy: e.clientY - r.top,
      baseX: r.left, baseY: r.top, x: r.left, y: r.top,
      w: r.width, h: r.height,
      pointerX: e.clientX, pointerY: e.clientY, raf: 0
    };
    try { host.setPointerCapture(e.pointerId); } catch (ignored) {}
    host.classList.add('dragging');
    // Capture phase on purpose: the host swallows pointerup in the bubble phase so the game never
    // sees it, and a bubble-phase window listener here would never run - the drag would follow the
    // pointer forever. Capture runs before the host handler.
    window.addEventListener('pointermove', onDrag, true);
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    window.addEventListener('blur', endDrag, true);
  }

  /**
   * One move per animation frame, written as a transform. A raw pointermove used to set left/top
   * directly, so every event forced layout plus a blurred repaint of the game under the card.
   * Clamping still uses the same viewport edges; left/top are committed in endDrag.
   */
  function onDrag(e) {
    if (!dragging || !host) return;
    dragging.pointerX = e.clientX;
    dragging.pointerY = e.clientY;
    if (dragging.raf) return;
    dragging.raf = requestAnimationFrame(function () {
      dragging.raf = 0;
      if (!dragging || !host) return;
      var x = Math.max(12, Math.min(Math.max(12, window.innerWidth - dragging.w - 12), dragging.pointerX - dragging.dx));
      var y = Math.max(12, Math.min(Math.max(12, window.innerHeight - dragging.h - 12), dragging.pointerY - dragging.dy));
      dragging.x = x;
      dragging.y = y;
      host.style.transform = 'translate3d(' + Math.round(x - dragging.baseX) + 'px,' +
        Math.round(y - dragging.baseY) + 'px,0)';
    });
  }

  function endDrag(e) {
    window.removeEventListener('pointermove', onDrag, true);
    window.removeEventListener('pointerup', endDrag, true);
    window.removeEventListener('pointercancel', endDrag, true);
    window.removeEventListener('blur', endDrag, true);
    if (dragging && dragging.raf) { cancelAnimationFrame(dragging.raf); dragging.raf = 0; }
    if (dragging && host) {
      // A pointerup can arrive before the pending frame: clamp the release point here so the
      // committed left/top is where the pointer let go, not the last painted frame.
      if (e && typeof e.clientX === 'number') {
        dragging.pointerX = e.clientX;
        dragging.pointerY = e.clientY;
      }
      var x = Math.max(12, Math.min(Math.max(12, window.innerWidth - dragging.w - 12), dragging.pointerX - dragging.dx));
      var y = Math.max(12, Math.min(Math.max(12, window.innerHeight - dragging.h - 12), dragging.pointerY - dragging.dy));
      dragging.x = x;
      dragging.y = y;
      dragged = { x: x, y: y };
      host.style.transform = '';
      host.style.left = Math.round(x) + 'px';
      host.style.top = Math.round(y) + 'px';
      host.classList.remove('dragging');
    }
    dragging = null;
    // Layout may clamp or re-place the card after the release. Persist the position that is
    // actually rendered, not the raw pointer drop, so the stored position matches the screen.
    layoutDirty = true;
    place();
    if (host) {
      var finalX = parseFloat(host.style.left);
      var finalY = parseFloat(host.style.top);
      if (isFinite(finalX) && isFinite(finalY)) {
        dragged = { x: finalX, y: finalY };
        writeJSON(POS_KEY, { x: Math.round(finalX), y: Math.round(finalY), collapsed: collapsed });
      }
    }
  }

  /* -------------------------------------------------------------- loop ---- */

  /* Tick cost attribution: eight marks, a 240-entry ring, and no DOM. The report is diagnostic
   * only; the panel does not read it. */
  var TICK_PHASES = ['focus', 'heal', 'status', 'dispatch', 'stall', 'diag', 'heartbeat', 'render'];
  /** @type {number[]} */
  var tickPerfRing = [];
  var tickPerf = {
    calls: 0, totalMs: 0, last: 0, worst: 0, ring: tickPerfRing, pendingPaintMs: 0,
    phases: { focus: 0, heal: 0, status: 0, dispatch: 0, stall: 0, diag: 0, heartbeat: 0, render: 0 }
  };
  var TICK_RENDER_PHASES = ['status', 'controls', 'log', 'perf', 'diag', 'receipt', 'banner', 'layout'];
  /** @type {Record<string, number>} */
  var renderPhaseTotals = {};
  TICK_RENDER_PHASES.forEach(function (k) { renderPhaseTotals[k] = 0; });
  var renderPhaseAt = 0, renderPhaseOn = false;
  /** Attribute one render sub-phase; renders only run on a dirty rAF paint. */
  function renderMark(name) {
    if (!renderPhaseOn) return;
    var t = performance.now();
    renderPhaseTotals[name] = (renderPhaseTotals[name] || 0) + Math.max(0, t - renderPhaseAt);
    renderPhaseAt = t;
  }

  /** Close one phase at now, accumulating into the per-tick map. */
  function tickMark(tp, name, from) {
    var t = performance.now();
    var start = from == null ? tp.at : from;
    tp.phases[name] = (tp.phases[name] || 0) + Math.max(0, t - start);
    tp.at = t;
  }

  function recordTick(ms, phases) {
    // Paint runs in rAF after the tick, so its cost is carried into the next sample. The published
    // p50/p95/worst are therefore per-loop-frame budgets, not tick-only numbers that can hide a
    // multi-millisecond paint; phases.render still gets its own attribution.
    var frameMs = ms + tickPerf.pendingPaintMs;
    tickPerf.pendingPaintMs = 0;
    tickPerf.calls++;
    tickPerf.last = frameMs;
    tickPerf.totalMs += frameMs;
    if (frameMs > tickPerf.worst) tickPerf.worst = frameMs;
    tickPerf.ring.push(frameMs);
    if (tickPerf.ring.length > 240) tickPerf.ring.shift();
    for (var i = 0; i < TICK_PHASES.length; i++) {
      var k = TICK_PHASES[i];
      if (phases[k]) tickPerf.phases[k] += phases[k];
    }
  }

  /** Read-only tick attribution for __panel.tickPerf(). */
  var panelDirty = false, panelRaf = 0, pendingStatus = null;
  /** @type {string | null} */
  var lastPanelSig = null;
  var panelPaints = 0, panelSkips = 0;

  /** Queue at most one paint per animation frame. The tick no longer renders inline. */
  function schedulePanelPaint() {
    if (panelRaf) return;
    if (typeof requestAnimationFrame !== 'function') { paintPanel(); return; }
    panelRaf = requestAnimationFrame(function () {
      panelRaf = 0;
      paintPanel();
    });
  }

  function markPanelDirty(status) {
    panelDirty = true;
    if (status) pendingStatus = status;
    schedulePanelPaint();
  }

  /** Paint only when dirty, and only while visible. Timing is real paint time, not queue time. */
  function paintPanel() {
    if (!panelDirty) { panelSkips++; return; }
    if (document.visibilityState !== 'visible') { panelDirty = false; panelSkips++; return; }
    panelDirty = false;
    var s = pendingStatus;
    pendingStatus = null;
    preStatus = s || null;
    var started = performance.now();
    renderPhaseOn = true;
    renderPhaseAt = started;
    try { render(); } catch (e) {
      // A paint failure is a panel failure, but re-marking here would make rAF retry every frame.
      // Record it and let the next 1 Hz tick's changed banner schedule the retry.
      tickErrors++;
      lastTickError = 'paint: ' + ((e && e.message) || e);
      if (banner.indexOf('panel error') === -1) banner = 'panel error — ' + lastTickError;
    } finally {
      renderPhaseOn = false;
      preStatus = null;
      var paintMs = Math.max(0, performance.now() - started);
      tickPerf.phases.render = (tickPerf.phases.render || 0) + paintMs;
      tickPerf.pendingPaintMs += paintMs;
      panelPaints++;
    }
  }

  /** A cheap signature of what the paint actually displays. An unchanged idle tick is skipped. */
  function panelSignature(status) {
    var st = status && status.stats ? status.stats : {};
    return [
      state.phase, state.pauseReason, state.mode, leftTextNow(), todayTextNow(), state.catchCount,
      state.durationMs, state.cooldownUntil, state.window.on, state.stopReason, state.retries,
      status && status.running, status && status.stalled, status && status.needsSeat,
      status && status.giftOpen, status && status.resultMissing, status && status.playerBlocked,
      status && status.profileOpen, status && status.gameInventory, status && status.typing, status && status.catchCount,
      st.presses, st.errors, st.bubbles, st.dials,
      // The status line rounds these to minutes; a raw millisecond counter would repaint every tick
      // while the visible text never changed.
      status && status.sinceBubbleMs != null ? Math.floor(status.sinceBubbleMs / 60000) : null,
      status && status.sinceDialMs != null ? Math.floor(status.sinceDialMs / 60000) : null,
      status && status.resultMissing ? Math.floor((Date.now() - (status.resultMissingWallAt || state.resultSince || Date.now())) / 1000) : null,
      state.chain, inFocusSession(), pipActiveNow(), pipNotice,
      status && status.gift ? status.gift.stage : null,
      status && status.gift ? status.gift.blocked : null,
      // Diagnostics are displayed too. Include their rendered evidence, not only the summary flags:
      // a blocked gift can keep stage/blocked while its reason, age or dialog changes.
      giftDiagText(status),
      holdEvidenceText(status && (status.resultMissingAttempt || status.lastResultMissing)),
      stallEvidenceText(lastStall),
      lastBlindReload ? [lastBlindReload.outcome, lastBlindReload.why, lastBlindReload.blindMs,
        lastBlindReload.phase, lastBlindReload.pauseReason, lastBlindReload.tickErrors,
        lastBlindReload.at ? Math.floor((Date.now() - lastBlindReload.at) / 60000) : null].join('~') : '',
      (function () {
        try {
          var t = fish() && fish().travelState ? fish().travelState() : null;
          return t ? [t.phase, t.reason, t.elapsedMs != null ? Math.floor(t.elapsedMs / 1000) : null, t.lastAction].join('~') : '';
        } catch (e) { return ''; }
      })(),
            (function () {
        try {
          return window.AutoFishMissions ? missionSignature(window.AutoFishMissions.readQuests(document)) : '';
        } catch (e) { return ''; }
      })(),
      profileName(),
      (function () {
        var log = currentLog();
        var game = log && log.gameCompletion;
        var local = log && log.completion;
        var c = game || local;
        if (!c) return '';
        var lv = (local && local.variants) || { shiny: 0, golden: 0 };
        var gv = (game && game.variants) || { shiny: 0, golden: 0 };
        return [c.caught, c.total, c.missing.length, gv.shiny, gv.golden, lv.shiny, lv.golden,
          local ? local.unknown : 0, (log && log.speciesSource) || 'local',
          (log && log.speciesKey) || '', (log && log.speciesSyncedAt) || null,
          (log && (log.updatedAt || log.since)) || null].join('~');
      })(),
      receiptLatest ? [receiptLatest.startedAt, receiptLatest.endedAt, receiptLatest.catches,
        receiptLatest.attempts, receiptLatest.losses, receiptLatest.pauseMs, receiptLatest.reloadCount,
        receiptLatest.version, receiptStoreError].join('~') : '',
      banner, banner.indexOf('panel error') === 0, focusOn, rareChimePref, window.__panel && window.__panel.resumeAfterReload,
    ].join('|');
  }

  function markPanelDirtyIfChanged(status) {
    var sig = panelSignature(status);
    if (sig === lastPanelSig && !panelDirty) { panelSkips++; return; }
    lastPanelSig = sig;
    markPanelDirty(status);
  }

  function tickPerfReport() {
    var ring = tickPerf.ring.slice().sort(function (a, b) { return a - b; });
    function pct(p) {
      return ring.length ? +ring[Math.min(ring.length - 1, Math.floor(p * ring.length))].toFixed(2) : null;
    }
    /** @type {any} */
    var phases = {};
    for (var i = 0; i < TICK_PHASES.length; i++) {
      var k = TICK_PHASES[i];
      var total = tickPerf.phases[k] || 0;
      phases[k] = {
        totalMs: +total.toFixed(2),
        avgMs: tickPerf.calls ? +(total / tickPerf.calls).toFixed(3) : null,
        share: tickPerf.totalMs ? +(total / tickPerf.totalMs).toFixed(3) : 0
      };
    }
    /** @type {Record<string, any>} */
    var renderPhases = {};
    for (var rp = 0; rp < TICK_RENDER_PHASES.length; rp++) {
      var rk = TICK_RENDER_PHASES[rp];
      var rtotal = renderPhaseTotals[rk] || 0;
      renderPhases[rk] = {
        totalMs: +rtotal.toFixed(2),
        avgPerPaintMs: panelPaints ? +(rtotal / panelPaints).toFixed(3) : null
      };
    }
    return {
      calls: tickPerf.calls,
      p50: pct(0.5), p95: pct(0.95),
      worst: +tickPerf.worst.toFixed(2),
      last: +tickPerf.last.toFixed(2),
      paints: panelPaints,
      skips: panelSkips,
      ring: tickPerf.ring.map(function (v) { return +v.toFixed(2); }),
      phases: phases,
      renderPhases: renderPhases
    };
  }

  function tick() {
    lastTickAt = Date.now();
    var started = performance.now();
    /** @type {{ at: number, phases: Record<string, number> }} */
    var tp = { at: started, phases: {} };
    inTick = true;
    try {
      try { syncPipState(); } catch (e) {}
      try { tickOnce(tp); } catch (e) { noteTickError('tick', e); }
      try { renderPip(); } catch (e) {}
    } finally {
      inTick = false;
    }
    recordTick(performance.now() - started, tp.phases);
  }

  /**
   * A panel that stops ticking looks exactly like a healthy run with a frozen session clock: the
   * phase stays `running` and nothing restarts the core. Measured live 2026-11-24: the core had
   * stopped while the panel still read RUNNING. Neither the silent throw nor the zombie state was
   * visible anywhere, so both are now recorded and the banner says so.
   */
  function noteTickError(where, e) {
    tickErrors++;
    lastTickError = where + ': ' + ((e && e.message) || e);
    if (banner.indexOf('panel error') === -1) banner = 'panel error — ' + lastTickError;
    try { markPanelDirty(); } catch (ignored) {}
  }

  /** What the row should carry when the guard gives up: enough to diagnose the night without the tab. */
  function guardDiag() {
    /** @type {any} */
    var doctor = null;
    try { doctor = fish() && fish().doctor ? fish().doctor().verdict : null; } catch (e) {}
    return {
      revives: zombieRevives,
      windowRevives: reviveTimes.length,
      tickErrors: tickErrors,
      lastTickError: lastTickError,
      doctor: doctor,
      tickAgoMs: lastTickAt ? Date.now() - lastTickAt : null
    };
  }

  /** One line, no commas: fishserve writes it as the sessions.csv note column. */
  function guardNote(d) {
    if (!d) return '';
    var bits = ['guard revives=' + d.revives, 'windowRevives=' + d.windowRevives, 'tickErrors=' + d.tickErrors];
    if (d.lastTickError) bits.push('lastError=' + String(d.lastTickError).slice(0, 90));
    if (d.doctor) bits.push('doctor=' + d.doctor);
    if (d.tickAgoMs != null) bits.push('tickAgoMs=' + d.tickAgoMs);
    return bits.join(' ').slice(0, 200);
  }

  /** The inputs the banner and the export share, so a new signal cannot reach only one of them. */
  function blindFacts(status) {
    return {
      phase: state.phase,
      pauseReason: state.pauseReason,
      running: !!(status && status.running),
      stalled: !!(status && status.stalled),
      visible: document.visibilityState === 'visible',
      fishingVisible: fishingVisibleNow(),
      pipActive: pipActiveNow(),
      pipSlow: !!(status && status.pipSlow),
      sinceBubbleMs: status ? status.sinceBubbleMs : null,
      sinceDialMs: status ? status.sinceDialMs : null,
      startedAt: state.startedAt,
      runAgeMs: status ? status.runAgeMs : null,
      pauseMs: state.blindPauseMs || 0,
      now: Date.now()
    };
  }

  /**
   * The guard/blind snapshot for __fish.exportRun(). The banner uses blindWarning(); the export
   * also carries the raw silence below three minutes, because a five-minute sampler can otherwise
   * miss a warning that rose and fell between posts.
   */
  function blindDiag() {
    if (!state) return { phase: null, pauseReason: null, silenceMs: null, warning: false };
    /** @type {FishStatus | null} */
    var status = null;
    try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
    var facts = blindFacts(status);
    /** @type {any} */
    var out = Object.assign({}, facts, { silenceMs: null, warning: false });
    try {
      if (window.AutoFishSession) {
        if (window.AutoFishSession.blindSilence) out.silenceMs = window.AutoFishSession.blindSilence(facts);
        if (window.AutoFishSession.blindWarning) out.warning = window.AutoFishSession.blindWarning(facts) != null;
      }
    } catch (e) {
      out.error = String((e && e.message) || e);
    }
    return out;
  }

  /** Last Quests reads per scope, so the fold keeps both tabs' last known state. */
  var missionsCache = { daily: null, weekly: null };
  var missionsSig = '';

  /**
   * Read-only Quests display (D1). The source of truth is the game's own DOM, read through
   * AutoFishMissions.readQuests: nothing is clicked, and .cozy-missions-claim is observed,
   * never activated (HARD-1/HARD-2). A closed or reshaped game UI reads as "no quests", never
   * as an error, so a game update cannot break the session loop from here.
   */
  function missionSignature(read) {
    if (!read) return '';
    var list = Array.isArray(read.missions) ? read.missions : [];
    return [read.scope, read.countdown, list.map(function (q) {
      q = q || {};
      return [q.objective, q.progress, q.complete, q.reward].join('~');
    }).join(';')].join('|');
  }

  function renderMissions() {
    var rowsBox = ui.missionsRows;
    if (!rowsBox) return;
    /** @type {any} */
    var read = null;
    try {
      if (window.AutoFishMissions) read = window.AutoFishMissions.readQuests(document);
    } catch (e) { read = null; }
    if (read && (read.scope === 'daily' || read.scope === 'weekly')) missionsCache[read.scope] = read;
    var sig = missionSignature(read);
    if (sig === missionsSig && rowsBox.firstChild) return;
    missionsSig = sig;
    var keepTop = rowsBox.scrollTop;
    var scopes = ['daily', 'weekly'];
    var blocks = [];
    for (var i = 0; i < scopes.length; i++) {
      if (missionsCache[scopes[i]]) blocks.push(missionsBlock(missionsCache[scopes[i]]));
    }
    rowsBox.innerHTML = '';
    if (!blocks.length) {
      rowsBox.append(el('div', 'missions-empty', "open the game's Missions panel (app menu) — quests are read-only"));
      rowsBox.scrollTop = keepTop;
      return;
    }
    for (var j = 0; j < blocks.length; j++) rowsBox.append(blocks[j]);
    rowsBox.scrollTop = keepTop;
  }

  /** One scope block: a countdown head plus its mission rows. */
  function missionsBlock(read) {
    var box = el('div', 'missions-scope');
    box.append(el('div', 'missions-head', (read.scope || '?') + (read.countdown ? ' · resets in ' + read.countdown : '')));
    var list = Array.isArray(read.missions) ? read.missions : [];
    for (var i = 0; i < list.length; i++) {
      var q = list[i] || {};
      var row = el('div', 'missions-row');
      row.append(el('span', 'missions-objective', String(q.objective || '')));
      var claimable = !!(read.claims && read.claims.planned && read.claims.planned.indexOf(i) !== -1);
      row.append(el('span', 'missions-status' + (q.complete ? ' done' : '') + (claimable ? ' claimable' : ''),
        q.complete ? (claimable ? '\u2713 claimable' : '\u2713 Complete') : String(q.progress || '\u2014')));
      row.append(el('span', 'missions-reward', q.reward ? String(q.reward) + 'c' : '\u2014'));
      box.append(row);
    }
    return box;
  }

  /** Read-only Quests read for __fish.exportRun() (D1); null when the Quests panel shows nothing. */
  function exportMissions() {
    if (!window.AutoFishMissions) return null;
    /** @type {any} */
    var read = null;
    try { read = window.AutoFishMissions.readQuests(document); } catch (e) { return null; }
    return read || null;
  }

  /* ------ D2 claim handling (TASK-2026-11-28-missions-claim-d2) ------
   * The one place that ever presses a claim control. Every decision lives here; the core only
   * knows how to press one element (F.pressElement). HARD-1: the pass stands down while a focus
   * session runs or the Cozier upsell overlay is on screen, and it never presses anything
   * outside the Quests panel's own .cozy-missions-claim controls. Off by default (autoClaimPref).
   */
  var CLAIM_CHECK_MS = 60000;

  function renderClaimToggle() {
    if (!ui.claimToggle) return;
    if (ui.claimToggle.textContent !== (autoClaimPref ? 'on' : 'off')) ui.claimToggle.textContent = autoClaimPref ? 'on' : 'off';
    if (ui.claimToggle.style.color !== (autoClaimPref ? '#5ad18b' : '#9aa4ae')) ui.claimToggle.style.color = autoClaimPref ? '#5ad18b' : '#9aa4ae';
    if (ui.claimToggle.getAttribute('aria-pressed') !== (autoClaimPref ? 'true' : 'false')) ui.claimToggle.setAttribute('aria-pressed', autoClaimPref ? 'true' : 'false');
  }

  function armClaimPasses() {
    if (claimTimer) return;
    claimTimer = setInterval(function () {
      try { autoClaimPass(); } catch (e) { /* a claim problem must never reach the session */ }
    }, CLAIM_CHECK_MS);
  }

  function disarmClaimPasses() {
    if (!claimTimer) return;
    clearInterval(claimTimer);
    claimTimer = null;
  }

  /** Record a pass result in claimState (capped log) and return it. */
  function finishClaimPass(res) {
    claimState.lastPass = res;
    claimState.log.push(res);
    if (claimState.log.length > 20) claimState.log = claimState.log.slice(-20);
    return res;
  }

  /**
   * One guarded claim pass; records an honest reason and clicks nothing unless every guard
   * holds: pref on, tab visible, no focus-session hold (HARD-1), no Cozier upsell overlay
   * (HARD-1), a fresh non-ambiguous plan, and controls that are still present, inside the
   * Quests panel, rendered and not disabled. One click per objective per page-load.
   */
  function autoClaimPass() {
    var base = { at: new Date().toISOString(), planned: 0, clicked: 0, ok: false, reason: '' };
    if (!autoClaimPref) { base.reason = 'auto-claim off'; return finishClaimPass(base); }
    if (!fishingVisibleNow()) { base.reason = 'tab hidden'; return finishClaimPass(base); }
    if (focusOn) { base.reason = 'focus session active - HARD-1 stand-down'; return finishClaimPass(base); }
    if (upsellRoot()) { base.reason = 'Cozier upsell overlay on screen - HARD-1 stand-down'; return finishClaimPass(base); }
    /** @type {any} */
    var read = null;
    try { if (window.AutoFishMissions) read = window.AutoFishMissions.readQuests(document); } catch (e) { read = null; }
    if (!read || !read.claims || !read.claims.count) {
      base.reason = read && read.claims ? read.claims.reason : 'no quests read';
      return finishClaimPass(base);
    }
    if (read.claims.ambiguous) { base.reason = 'ambiguous: ' + read.claims.reason; return finishClaimPass(base); }
    var btns = document.querySelectorAll('.cozy-missions-claim');
    if (!btns.length || btns.length !== read.claims.count) { base.reason = 'claim controls changed since read'; return finishClaimPass(base); }
    var press = fish().pressElement;
    if (typeof press !== 'function') { base.reason = 'core lacks pressElement'; return finishClaimPass(base); }
    base.planned = read.claims.planned.length;
    for (var i = 0; i < read.claims.planned.length; i++) {
      var q = read.missions[read.claims.planned[i]];
      var btn = /** @type {HTMLElement | null} */ (btns[i] || null);
      if (!q || !q.objective || claimDone[q.objective] || !btn) continue;
      if (!btn.closest('.cozy-missions-panel')) continue;
      if (btn.getClientRects && !btn.getClientRects().length) continue;
      var bbtn = /** @type {any} */ (btn);
      if (bbtn.disabled) continue;
      claimDone[q.objective] = true;
      if (press.call(fish(), btn)) base.clicked++;
    }
    base.ok = true;
    base.reason = base.clicked ? 'claimed ' + base.clicked + ' mission(s)' : 'nothing eligible this pass';
    return finishClaimPass(base);
  }

  /** D2 claim state for __fish.exportRun(); additive and null-safe. */
  function exportClaimState() {
    return { pref: !!autoClaimPref, lastPass: claimState.lastPass, log: claimState.log.slice(-20) };
  }

  /** What exportRun() adds when the panel is mounted; null fields when it is not. */
  function exportDiag() {
    // The gift evidence is read from the live status at export time, so the copy reflects the
    // hold as it stands, not the last painted tick.
    /** @type {any} */
    var gift = null;
    try {
      var f = fish();
      var st = f && typeof f.status === 'function' ? f.status() : null;
      gift = giftExportDiag(st && st.gift);
    } catch (e) { gift = null; }
    /** @type {any} */
    var travel = null;
    try { travel = fish() && fish().travelState ? fish().travelState() : null; } catch (e) { travel = null; }
    return { guard: guardDiag(), blind: blindDiag(), stall: lastStall, gift: gift, travel: travel, blindReload: lastBlindReload, pipActive: pipActiveNow(), pipSlow: !!(window.__fish && window.__fish.pipSlow) };
  }

  /**
   * Health-state paints are deliberately outside the tick loop: a five-second read can notice a
   * category transition without turning a dirty/rAF panel back into a 1 Hz ticker. The counters and
   * the comparison are read-only.
   */
  var detectorPaintKey = '';
  var detectorPaintAt = 0;
  function refreshDetectorHealth() {
    if (!state || (state.phase !== 'running' && state.phase !== 'paused')) return;
    var now = Date.now();
    if (now - detectorPaintAt < 5000) return;
    detectorPaintAt = now;
    var h = detectorHealthNow();
    var ch = (h && h.channels) || {};
    var key = h ? [h.state,
      ch.prompt && ch.prompt.state, ch.dial && ch.dial.state, ch.card && ch.card.state,
      ch.readback && ch.readback.state, h.calibration && h.calibration.status].join('|') : '';
    if (key !== detectorPaintKey) {
      detectorPaintKey = key;
      try { markPanelDirty(); } catch (e) {}
    }
  }

  /**
   * Runs on a timer that is not the tick loop. Two facts are enough: the phase says running while
   * the core reports stopped (revive it), or no tick has been entered for a full guard interval
   * (record it). The predicate lives in session.js so the zombie case has a unit test.
   */
  function health() {
    try {
      if (!state) return;
      var now = Date.now();
      try { syncPipState(); } catch (e) {}
      /** @type {FishStatus | null} */
      var status = null;
      try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
      // Read the detector before re-entering tick(). A throwing tick must not be able to starve
      // the blind repair; this is the whole reason the repair lives on the guard timer. A dial
      // found too large for the fixed band is repaired in place, never by a reload.
      try {
        if (typeof softRepairTick === 'function' && softRepairTick(status, now)) return;
      } catch (e) {}
      try {
        if (typeof maybeRecalibrateDial === 'function' && maybeRecalibrateDial(status, now)) return;
      } catch (e) {}
      if (maybeAutoReloadBlind(status, now)) return;
      // Keep the health read non-essential: an older/console-only extraction or a throwing health
      // projection must not stop the blind repair or the silent-tick re-entry below.
      try { refreshDetectorHealth(); } catch (e) {}
      // A hidden tab throttles intervals, so silence there is the browser, not a broken panel.
      var silent = state.phase === 'running' && lastTickAt &&
        now - lastTickAt > TICK_GUARD_MS &&
        fishingVisibleNow();
      if (silent) {
        noteTickError('watchdog', new Error('no tick for ' + (now - lastTickAt) + ' ms'));
        tick();                       // re-enter it: reporting a dead loop is not enough
      }
      if (!window.AutoFishSession) return;
      if (window.AutoFishSession.coreGuard(state, status) === 'revive') {
        // A core that keeps dying is not a liveness problem any more: after three restarts in ten
        // minutes the game is the problem, and an honest stop beats restarting for hours.
        var gate = window.AutoFishSession.reviveGate(reviveTimes, Date.now());
        reviveTimes = gate.times;
        if (!gate.allow) {
          banner = 'the fishing core kept stopping — session stopped';
          dispatch({ type: 'stop', at: Date.now(), reason: 'core-crash', diag: guardDiag() });
          return;
        }
        banner = 'the fishing core had stopped — restarted';
        RUNNERS.startCore({ maxMinutes: state.mode === 'flow' ? 0 : Math.ceil(state.durationMs / 60000) + 2 });
        zombieRevives++;
        try { markPanelDirty(); } catch (e) {}
      }
      // The panel-error arm is last: it sees the tick error count after the silent re-entry above.
      maybeAutoReloadPanelError(status, Date.now());
    } catch (e) { /* a watchdog that can throw is not a watchdog */ }
  }

  /** @type {FishStatus | null} */
  var preStatus = null;
  /** Reuse a status snapshot read by tickOnce() so the paint skips a duplicate poll. */
  function renderWithStatus(s) {
    markPanelDirtyIfChanged(s || null);
  }

  /** @param {{ at: number, phases: Record<string, number> }} tp */
  /**
   * The core's in-place switch follows the saved preference. A start, a watchdog restart or a
   * reloaded page can hand the core its own default (off) again, so a tick that sees a
   * disagreement pushes the preference back in. An old core reports no switch and is left alone.
   * @param {any} status
   */
  function syncInPlaceSwitch(status) {
    if (!status || typeof status.inPlaceRecover !== 'boolean') return;
    if (status.inPlaceRecover === inPlaceOn()) return;
    tuneInPlace(inPlaceOn());
  }

  function tickOnce(tp) {
    // The reload repair's walk home. It runs before the status read so the same tick sees the new
    // phase; the core ignores input while it is active (loopIo.traveling).
    try {
      var f0 = fish();
      var travelBefore = f0 && f0.travelState ? f0.travelState() : null;
      if (f0 && f0.travelStep) f0.travelStep();
      var travelAfter = f0 && f0.travelState ? f0.travelState() : null;
      if (travelAfter && travelBefore && travelAfter.phase !== travelBefore.phase) {
        var travelWhere = travelAfter.label || 'seat';
        if (travelAfter.phase === 'done') showTempBanner('back at the ' + travelWhere + ' · fishing', 'success', 8000);
        else if (travelAfter.phase === 'failed') banner = 'return to the ' + travelWhere + ' failed — ' + (travelAfter.reason || 'unknown') + '; sit manually';
      }
    } catch (e) { noteTickError('travel', e); }
    tickMark(tp, 'travel');
    // A focus session ending releases a hold it started; a manual toggle is never touched here.
    try { focusTick(); } catch (e) { noteTickError('focus', e); }
    tickMark(tp, 'focus');
    // Outside render(): a dead or failing overnight capture is retried from the heartbeat, so a
    // repaint (a toggle, a dispatch) can never start a sampler load or a POST of its own.
    try { healCapture(); } catch (e) { noteTickError('capture', e); }
    tickMark(tp, 'heal');
    // A run that crosses midnight starts the new day at zero, the same way a reload does.
    var dayNow = dayKey();
    if (budgetDay && dayNow !== budgetDay) {
      budgetDay = dayNow;
      baseTodayMs = 0;
      state.todayMs = 0;
    }
    var statusAt = performance.now();
    /** @type {FishStatus | null} */
    var status = null;
    try { status = fish() && fish().status ? fish().status() : null; } catch (e) {}
    tickMark(tp, 'status', statusAt);
    try { syncInPlaceSwitch(status); } catch (e) {}

    if (state.phase === 'idle' || state.phase === 'cooldown') {
      // keep wall clocks honest and let a cooldown end on its own
      if (state.phase === 'cooldown' && state.cooldownUntil && Date.now() >= state.cooldownUntil) {
        var cdDispatchAt = performance.now();
        dispatch({ type: 'tick', at: Date.now(), visible: fishingVisibleNow(), catches: 0, errors: 0, todayMs: baseTodayMs, seat: false, gift: false, focus: focusOn });
        tickMark(tp, 'dispatch', cdDispatchAt);
        banner = '';
      } else {
        renderWithStatus(status);
      }
      return;
    }

    var dispatchAt = performance.now();
    dispatch({
      type: 'tick',
      at: Date.now(),
      visible: fishingVisibleNow(),
      catches: status ? status.catchCount || 0 : 0,
      errors: status && status.stats ? status.stats.errors || 0 : 0,
      todayMs: baseTodayMs,
      // the seat fact drives the reducer: unseated pauses the clock, a prompt resumes it
      seat: !!(status && status.needsSeat),
      // a gift box is never a cast prompt and never a seat problem; it holds the clock and the
      // core alive so the core can clear it, and releases both when the box is gone
      gift: !!(status && status.giftOpen),
      giftStuck: !!(status && status.giftEscaped),
      // the game can hold itself in waiting-for-result; the reducer owns this distinct pause
      resultMissing: !!(status && status.resultMissing),
      // a stalled core - or one that has stopped altogether - is not fishing time
      stalled: !!(status && (!status.running || status.stalled)),
      // cast-stall vs no-bite split + nearby-player guard: the reducer pauses with a named
      // reason instead of burning the session as a generic no-catch
      sinceBubbleMs: status && typeof status.sinceBubbleMs === 'number' ? status.sinceBubbleMs : null,
      sinceDialMs: status && typeof status.sinceDialMs === 'number' ? status.sinceDialMs : null,
      playerBlocked: !!(status && status.playerBlocked),
      gameInventory: !!(status && status.gameInventory),
      profileOpen: !!(status && status.profileOpen),
      // the focus hold: a Start pressed during a session must not fish, and a session ending
      // is what resumes. The reducer owns the clock; this fact only reports the hold's state.
      focus: focusOn
    });
    tickMark(tp, 'dispatch', dispatchAt);

    // The first tick of a cast-stall incident is the only one whose facts describe the stall itself
    // (why it paused), so record it before the retry loop can rewrite them.
    recordStall(status);
    tickMark(tp, 'stall');

    // 20 s running with zero prompts found means the detector is blind; grab one frame so the
    // shape of the real bubble can be measured rather than guessed. Once per session.
    if (!diagSent && state.phase === 'running' && status && status.stats && !status.stats.bubbles) {
      if (!diagAt) diagAt = Date.now();
      if (Date.now() - diagAt > 20000) { diagSent = true; captureDiag('no-prompt-after-20s'); }
    }
    tickMark(tp, 'diag');

    if (Date.now() - heartbeatAt > 30000) { heartbeatAt = Date.now(); writeHeartbeat(); }
    if (Date.now() - budgetAt > 10000) { budgetAt = Date.now(); syncBudget(); }
    tickMark(tp, 'heartbeat');
    if (banner && state.phase === 'running' && banner.indexOf('offline') === -1) { /* keep guard text visible */ }

    maybeAutoReloadResultMissing(status);
    renderWithStatus(status);
  }

  /* ------------------------------------------------------------- mount ---- */

  async function mount() {
    try {
      await mountInner();
    } catch (e) {
      // Never fail silently: a half-built panel is worse than none, and the game keeps running.
      window.__panel = window.__panel || {};
      window.__panel.mountError = String((e && e.stack) || e);
      console.error('AutoFish: panel failed to mount —', e);
      try { if (host && host.parentNode) host.parentNode.removeChild(host); } catch (ignored) {}
    }
  }

  /**
   * On an external reload the userscript runs at document start, before the parser has created
   * <html> and <head>. build() appends the host to documentElement, so an early mount used to
   * throw "Cannot read properties of null (reading 'appendChild')" and the continuation never ran.
   * Wait for the document shell first; the panel is still mounted before the game is ready.
   */
  function waitForDocument() {
    return new Promise(function (resolve) {
      var tries = 0;
      (function check() {
        if ((document.documentElement && document.head) || ++tries > 200) return resolve(undefined);
        setTimeout(check, 50);
      })();
    });
  }

  async function mountInner() {
    await waitForDocument();
    pageHiding = false;
    try { await deps(); } catch (e) {
      alert('AutoFish: start fishserve first (node fishserve.js), then click the bookmarklet again.');
      throw e;
    }

    var S = /** @type {AutoFishSessionApi} */ (window.AutoFishSession);
    var prefs = loadPrefs();
    // A successful repair navigates away before its in-memory record can be seen. Recover the last
    // decision from storage so Diagnostics can still explain the reload that just happened.
    restoreBlindReload();
    // Resolved here, before loadToday(): captureServer() reads this, and the day's read-back would
    // otherwise see no address on an inlined install and stay silent on the very first mount.
    captureBase = BASE || prefs.overnightBase || '';
    // The ledger key is per profile, and the choice has to survive a reload with the history it names.
    if (prefs.profile && fish() && fish().logProfile) fish().logProfile(prefs.profile);
    var budget = loadBudget();
    var win = prefs.window || S.DEFAULTS.window;
    var flow = prefs.mode === 'flow';
    state = S.createState({
      mode: flow ? 'flow' : 'timed',
      window: { on: !!win.on, start: win.start, stop: win.stop },
      durationMs: prefs.durationMs || S.DEFAULTS.durationMs,
      cooldownMs: prefs.cooldownMs || S.DEFAULTS.cooldownMs,
      dailyCapMs: prefs.dailyCapMs || S.DEFAULTS.dailyCapMs,
      hiddenStopMs: typeof prefs.hiddenStopMs === 'number' ? prefs.hiddenStopMs : S.DEFAULTS.hiddenStopMs,
      chain: !!prefs.chain,
      todayMs: budget.ms,
      cooldownUntil: flow ? null : budget.cooldownUntil,
      phase: (!flow && budget.cooldownUntil) ? 'cooldown' : 'idle'
    });
    baseTodayMs = budget.ms;
    budgetDay = budget.day;
    window.__panel = window.__panel || {};
    continueAfterReload = prefs.continueAfterReload || 'ask';
    window.__panel.continueAfterReload = continueAfterReload;
    window.__panel.resumeAfterReload = continueAfterReload !== 'off';
    window.__panel.autoRecover = prefs.autoRecover !== false;
    window.__panel.inPlaceRecover = prefs.inPlaceRecover === true;
    returnSpotPref = prefs.returnSpot;   // loadPrefs already validated it ('' is Off)

    await loadToday();
    state.todayMs = baseTodayMs;
    syncBudget();

    // A core already running from a previous session is not ours to guess about.
    /** @type {FishStatus | null} */
    var before = null;
    try { before = fish().status ? fish().status() : null; } catch (e) {}
    if (before && before.running) { try { fish().stop(); } catch (e) {} banner = 'stopped a session that was already running'; }

    loadReceipts(profileName());
    build();
    if (prefs.hideUpsell) setUpsellHidden(true); // cosmetic: see setUpsellHidden()
    // The setting is adopted; the hold is not. Engaging it here paused a page that has no focus
    // session and armed the prompt mask, and nothing could lift it: focusTick only auto-releases a
    // hold it saw a session drive (`focusSawSession`), which a page-load hold never is. Measured
    // live 2026-11-17 (3.9.43): title `lofi.town`, running:true, paused:true, one rect masked and
    // zero dial presses until the toggle was clicked. focusTick() engages the hold when a session
    // actually exists, which is what "pause in focus sessions" means.
    focusPref = !!prefs.focusMode;
    rareChimePref = !!prefs.rareChime;
    rareChimeTiers = Object.assign({}, prefs.rareChimeTiers || {});
    rareChimeTiersStored = !!prefs.rareChimeTiersStored;
    CHIME_TIER_KEYS.forEach(function (kind) { rareChimeTiers[kind] = !!rareChimeTiers[kind]; });
    syncChimeTierButtons();
    chimeVolumePref = prefs.chimeVolume;
    syncChimeControls();
    autoClaimPref = !!prefs.autoClaim;
    if (autoClaimPref) armClaimPasses();
    renderClaimToggle();
    overnightPref = !!(prefs.localCapture || prefs.overnight || prefs.postCatches);
    syncCaptureUrl();
    captureClearBackoff();
    // The night a reload used to end: with the setting on, mount loads the sampler again. It posts
    // once immediately, so the capture line proves the path before the tab is left alone. After
    // that tick() heals it - a dead sampler or a failing post is retried on a backoff.
    if (overnightPref) armOvernight();
    mountAdoption();
    var interruptedNotice = checkInterrupted();
    if (interruptedNotice && interruptedNotice !== 'session resumed after the reload') {
      banner = interruptedNotice;
    }
    restoreLastStop();
    refreshTrophyCounts();
    if (!BASE) setTimeout(function () { checkForUpdate(false); }, 1500);

    guardTimer = setInterval(health, TICK_GUARD_MS);
    placeTimer = setInterval(place, 250);
    window.addEventListener('resize', place);
    window.addEventListener('resize', refitTrophyShot);
    window.addEventListener('blur', onPanelBlur);
    window.addEventListener('focus', onPanelFocus);
    hiddenAt = document.visibilityState === 'hidden' && !fishingVisibleNow() ? Date.now() : null;
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);

    window.__panel.mounted = true;
    window.__panel.rareChime = rareChimePref;
    window.__panel.rareChimeTiers = Object.assign({}, rareChimeTiers);
    window.__panel.auditionChime = auditionChime;
    window.__panel.state = function () { return state; };
    window.__panel.lastStall = lastStall;
    window.__panel.lastBlindReload = function () { return lastBlindReload; };
    window.__panel.lastExternalReload = function () { return lastExternalReload; };
    window.__panel.receipts = function () { return receiptRows.slice(); };
    window.__panel.lastReceipt = function () { return receiptLatest; };
    window.__panel.species = function () {
      var log = currentLog();
      return (log && (log.gameCompletion || log.completion)) || null;
    };
    window.__panel.copyReceipt = copyReceipt;
    window.__panel.downloadReceipt = downloadReceipt;
    window.__panel.lastTravel = function () { try { return fish().travelState ? fish().travelState() : null; } catch (e) { return null; } };
    window.__panel.dispatch = dispatch;
    window.__panel.tick = tick;
    window.__panel.pipActive = pipActiveNow;
    window.__panel.pipPreview = function () {
      /** @type {any} */
      var st = null;
      try {
        /** @type {any} */
        var f = window.__fish;
        st = f && typeof f.pipPreviewStats === 'function' ? f.pipPreviewStats() : null;
      } catch (e) { st = null; }
      return {
        open: !!(pipWin && !pipWin.closed),
        focused: !!(pipWin && !pipWin.closed && pipWindowFocused(pipWin)),
        mode: pipMode,
        fallback: pipFallback,
        attached: pipPreviewAttached,
        frozen: pipFrozen,
        canvas: pipCanvasW ? { w: pipCanvasW, h: pipCanvasH } : null,
        stats: st,
      };
    };
    window.__panel.unmount = unmount;
    window.__panel.captureDiag = captureDiag;
    window.__panel.focus = inFocusSession;
    window.__panel.focusMode = focusOn;
    window.__panel.setFocusMode = setFocusMode;
    window.__panel.armOvernight = armOvernight;
    window.__panel.openTrophies = openTrophyPop;
    window.__panel.trophyLayout = trophyLayout;
    window.__panel.checkUpdate = checkForUpdate;
    window.__panel.tickPerf = tickPerfReport;
    window.__panel.diagFormatStats = diagFormatStats;
    window.__panel.previewChime = function (kind) { playCatchChime(String(kind || 'legendary'), true); };
    if (fish()) {
      fish().exportDiag = exportDiag;
      fish().exportMissions = exportMissions;
      fish().exportClaimState = exportClaimState;
      fish().onCatchCue = function (row) {
        var kind = chimeKindFor(row);
        if (kind) playCatchChime(kind);
        pipRememberCatch(row);
        if (pipWin && !pipWin.closed) renderPip();
      };
      fish().onCatch = function (row) {
        // The core cues the chime as soon as the catch is parsed; this fallback covers an older
        // core that only calls onCatch after its trophy settle wait.
        if (!row || !row.catchCued) {
          var kind = chimeKindFor(row);
          if (kind) playCatchChime(kind);
        }
        updateReceiptBest(row);
      };
      fish().onTrophy = function (row, blob, reason, meta) {
        saveTrophyCard(row, blob, reason, meta);
      };
    }
    window.__panel.guard = function () {
      return { lastTickAt: lastTickAt, tickErrors: tickErrors, lastTickError: lastTickError, zombieRevives: zombieRevives, lastBlindReload: lastBlindReload };
    };
    // Render the mounted state once before the 1 Hz loop starts. Mounting is not a tick: this
    // shows the restored panel without waiting a full second and, together with the frame wait
    // below, keeps the one-time boot render and its paint out of tickPerf's first sample, so each
    // 20-tick window measures the running panel's own tick + paint work. A failure is recorded
    // like any other paint error.
    try {
      var mountStatus = fish() && fish().status ? fish().status() : null;
      preStatus = mountStatus;
      render();
      lastPanelSig = panelSignature(mountStatus);
    } catch (e) {
      noteTickError('mount paint', e);
    } finally {
      preStatus = null;
    }
    // Start the measured loop on the animation frame after the boot render, so the browser has
    // painted that frame before the first tick (and its paint) is recorded. unmount() cancels a
    // pending frame; startTickLoop() refuses to start when pageHiding is already set.
    if (typeof requestAnimationFrame === 'function') tickStartRaf = requestAnimationFrame(startTickLoop);
    else startTickLoop();
    if (interruptedNotice === 'session resumed after the reload') {
      showTempBanner(interruptedNotice, 'success', 8000);
    }
  }

  /**
   * Read-only live view of the open lightbox boxes. It reads the DOM and writes nothing, so a
   * BrowserOS check can compare the card, stage and dock without touching the run or storage.
   */
  function trophyLayout() {
    var box = function (node) {
      if (!node || !node.getBoundingClientRect) return null;
      var r = node.getBoundingClientRect();
      return {
        x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        cx: +(r.x + r.width / 2).toFixed(1), cy: +(r.y + r.height / 2).toFixed(1)
      };
    };
    var stage = ui.trophyLbStage;
    if (!trophyLightboxOpen || !stage) return { open: false };
    var fig = stage.querySelector('.trophy-lb-figure');
    var img = fig ? fig.querySelector('img') : null;
    return {
      open: true,
      viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
      shell: box(stage.closest('.trophy-lb-shell')),
      row: box(stage.parentNode),
      stage: box(stage),
      shot: box(stage.querySelector('.trophy-lb-shot')),
      figure: box(fig),
      img: box(img),
      missing: box(stage.querySelector('.trophy-lb-missing')),
      note: box(stage.querySelector('.trophy-lb-clipped-note')),
      dock: box(ui.trophyLbFoot),
      hint: box(ui.trophyLbHint),
      natural: img ? { w: img.naturalWidth || 0, h: img.naturalHeight || 0 } : null,
      fit: (window.__panel && window.__panel.lastTrophyFit) || null
    };
  }

  function onVisible() {
    if (document.visibilityState === 'visible') {
      // PiP stays on when returning to the game tab until the switch is turned off. Closing while
      // hidden still goes through onPipClosed's hidden branch and restores the normal hidden pause.
      var hiddenMs = hiddenAt != null ? Math.max(0, Date.now() - hiddenAt) : 0;
      hiddenAt = null;
      // A throttled background tab can miss every hidden tick. This visibility event still knows the
      // wall time; the reducer decides whether a deliberate hold already covers it.
      if (hiddenMs && state) {
        try { dispatch({ type: 'hidden-return', at: Date.now(), hiddenMs: hiddenMs }); }
        catch (e) { noteTickError('hidden-return', e); }
      }
      if (state && (state.phase === 'running' || state.phase === 'waiting')) acquireWakeLock();
      markPanelDirty();
    } else {
      hiddenAt = fishingVisibleNow() ? null : Date.now();
      if (state) {
        try { dispatch({ type: 'hidden-start', at: Date.now() }); }
        catch (e) { noteTickError('hidden-start', e); }
      }
    }
  }

  function mountAdoption() {
    // The page can drop our host on navigation inside the SPA; put it back.
    if (/** @type {any} */ (mount).timer) clearInterval(/** @type {any} */ (mount).timer);
    /** @type {any} */ (mount).timer = setInterval(function () {
      if (!host || !document.documentElement.contains(host)) {
        try { if (host) document.documentElement.appendChild(host); } catch (e) {}
      }
    }, 2000);
  }

  /** First tick and the 1 Hz timer, started on the animation frame after the boot render. */
  function startTickLoop() {
    tickStartRaf = null;
    if (pageHiding) return;
    tick();
    tickTimer = setInterval(tick, TICK_MS);
  }

  function unmount() {
    pageHiding = true;
    disposePip();
    closeTrophyPop();
    if (invRefreshTimer) { clearInterval(invRefreshTimer); invRefreshTimer = null; }
    invCloseReview();
    invCloseProgress();
    invJobCancel = true;
    invSheetOpen = false;
    if (trophyLbHintTimer) { clearTimeout(trophyLbHintTimer); trophyLbHintTimer = null; }
    if (trophyLbCloseTimer) { clearTimeout(trophyLbCloseTimer); trophyLbCloseTimer = null; }
    if (cardViewTimer) { clearTimeout(cardViewTimer); cardViewTimer = null; }
    cardViewAnim = null;
    clearPromptMask();
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    if (tickStartRaf != null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(tickStartRaf);
      tickStartRaf = null;
    }
    if (tickTimer) clearInterval(tickTimer);
    if (guardTimer) clearInterval(guardTimer);
    if (placeTimer) clearInterval(placeTimer);
    if (/** @type {any} */ (mount).timer) clearInterval(/** @type {any} */ (mount).timer);

    window.removeEventListener('resize', place);
    window.removeEventListener('blur', onPanelBlur);
    window.removeEventListener('focus', onPanelFocus);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    hiddenAt = null;
    releaseWakeLock();
    if (host && host.parentNode) host.parentNode.removeChild(host);
    if (window.__panel) window.__panel.mounted = false;
  }

  mount();
})();
