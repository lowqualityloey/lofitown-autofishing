// @ts-check
/* src/inventory-sheet.js — fish inventory sheet, review dialogs and progress card for the panel.
 *
 * The sheet is a read-only mirror of the game's cached Town Almanac > Inventory plus the game-UI
 * bridge for aquarium moves and smart sells. It owns the sheet DOM, the review confirmation
 * overlays, the batched-job progress card, the 500 ms refresh timer and keyboard focus handling.
 * The panel supplies its shadow root and element/icon helpers; this module never writes storage and
 * never calls the game API directly.
 *
 * UMD: browser global AutoFishInventorySheet, CommonJS require('./src/inventory-sheet.js').
 */
/**
 * @param {any} root
 * @param {(root: any) => Record<string, any>} factory
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoFishInventorySheet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var PAGE = 80;
  var CAP = 500;
  var CSS = [
    // Fish inventory sheet (Town Almanac > Inventory mirror, read-only view + game-UI jobs).
    '.inv-bar{gap:6px}',
    '.inv-count{flex:1;min-width:0;text-align:right;font-size:11px;color:#aab4bf;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.inv-sheet{position:fixed;inset:0;z-index:20;background:var(--af-scrim);display:flex;align-items:center;justify-content:center;padding:16px;font:12px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--af-text);user-select:none;-webkit-user-select:none;color-scheme:dark}',
    '.inv-sheet.hide{display:none}',
    '.inv-sheet .hide{display:none}',
    '.inv-panel{display:flex;flex-direction:column;gap:8px;width:min(760px,96vw);max-height:min(760px,90vh);box-sizing:border-box;padding:12px;border-radius:18px;border:1px solid var(--af-stroke);background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.015) 40%,transparent 70%),var(--af-glass-strong);box-shadow:var(--af-shadow),var(--af-highlight);backdrop-filter:blur(16px) saturate(1.15);-webkit-backdrop-filter:blur(16px) saturate(1.15);cursor:default;outline:none}',
    '.inv-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.inv-head-title{font-size:14px;font-weight:600}',
    '.inv-summary{font-size:11px;line-height:1.5;color:#aab4bf;font-variant-numeric:tabular-nums}',
    '.inv-banner{display:flex;align-items:flex-start;gap:8px;padding:7px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);font-size:11.5px}',
    '.inv-banner.ok{border-color:rgba(90,209,139,.45);background:rgba(90,209,139,.14);color:#d9ffe8}',
    '.inv-banner.warn{border-color:rgba(242,193,78,.45);background:rgba(242,193,78,.12);color:#ffeec4}',
    '.inv-banner-text{flex:1;min-width:0;overflow-wrap:anywhere}',
    '.inv-search-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
    '.inv-search-field{position:relative;display:flex;align-items:center;flex:1 1 220px;min-width:150px}',
    '.inv-search-icon{position:absolute;left:9px;display:flex;align-items:center;color:#8391a0;pointer-events:none}',
    '.inv-search{width:100%;flex:1 1 auto;min-width:0;height:32px;box-sizing:border-box;padding:0 32px;border-radius:9px;border:1px solid var(--af-stroke);background:rgba(0,0,0,.28);color:var(--af-text);font:inherit;font-size:12px;user-select:text;-webkit-user-select:text}',
    '.inv-search::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}',
    '.inv-search:focus{border-color:rgba(139,233,253,.55)}',
    '.inv-search::placeholder{color:#7f8c99}',
    '.inv-search-clear{position:absolute;right:3px;top:50%;transform:translateY(-50%);width:24px;height:24px;min-width:24px;min-height:24px;padding:0}',
    '.inv-tabs{display:flex;gap:4px}',
    '.inv-tab{display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:0 10px;border-radius:99px;border:1px solid var(--af-stroke);background:rgba(255,255,255,.04);color:var(--af-muted);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}',
    '.inv-tab:hover{color:var(--af-text);border-color:rgba(255,255,255,.24);background:rgba(255,255,255,.08)}',
    '.inv-tab[aria-selected="true"]{background:rgba(90,209,139,.18);border-color:rgba(90,209,139,.5);color:#e6fff0;font-weight:600}',
    '.inv-tab .msi{opacity:.85}',
    '.inv-tab-count{font-variant-numeric:tabular-nums;opacity:.78;font-weight:500}',
    '.inv-tab[aria-selected="true"] .inv-tab-count{opacity:.95}',
    '.inv-toolbar{display:flex;align-items:center;gap:5px;flex-wrap:wrap}',
    '.inv-toolbar-end{display:inline-flex;align-items:center;gap:4px;margin-left:auto}',
    '.inv-menu-wrap{position:relative;display:inline-flex}',
    '.inv-filter-btn,.inv-toggle,.inv-act,.inv-dir,.inv-more,.inv-link{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:28px;padding:0 9px;border-radius:8px;border:1px solid var(--af-stroke);background:rgba(255,255,255,.05);color:var(--af-text);font:inherit;font-size:11.5px;line-height:1;cursor:pointer;white-space:nowrap;box-sizing:border-box}',
    '.inv-filter-btn:hover,.inv-toggle:hover,.inv-dir:hover,.inv-more:hover,.inv-view-btn:hover,.inv-link:hover,.inv-act:hover:not(:disabled){background:rgba(255,255,255,.09);border-color:rgba(255,255,255,.22)}',
    '.inv-filter-btn:active,.inv-toggle:active,.inv-dir:active,.inv-more:active,.inv-view-btn:active,.inv-act:active:not(:disabled){transform:scale(.98)}',
    '.inv-filter-btn[aria-expanded="true"]{border-color:rgba(139,233,253,.45);background:rgba(139,233,253,.08)}',
    '.inv-caret{transition:transform .15s ease}',
    '.inv-filter-btn[aria-expanded="true"] .inv-caret{transform:rotate(180deg)}',
    '.inv-sheet button:focus-visible,.inv-sheet input:focus-visible,.inv-sheet select:focus-visible{outline:2px solid rgba(139,233,253,.75);outline-offset:2px}',
    '.inv-sheet input[type="checkbox"]{accent-color:#5ad18b;color-scheme:dark}',
    '.inv-btn-icon{display:inline-flex;align-items:center;flex:none}',
    '.inv-toggle[aria-pressed="true"]{background:rgba(90,209,139,.2);border-color:rgba(90,209,139,.55);color:#e6fff0;font-weight:600}',
    '.inv-menu{position:absolute;top:calc(100% + 4px);left:0;z-index:3;min-width:168px;max-height:min(300px,42vh);box-sizing:border-box;overflow:auto;padding:5px;border-radius:10px;border:1px solid var(--af-stroke);background:var(--af-glass-strong);box-shadow:var(--af-shadow-sm);display:flex;flex-direction:column;gap:2px}',
    '.inv-menu-item{display:flex;align-items:center;gap:7px;min-height:27px;padding:3px 7px;border-radius:7px;font-size:11.5px;cursor:pointer;white-space:nowrap}',
    '.inv-menu-item:hover,.inv-menu-item:focus-within{background:rgba(255,255,255,.08)}',
    '.inv-menu-item input{width:15px;height:15px;margin:0;accent-color:#5ad18b}',
    '.inv-toolbar-end .inv-sort{height:32px;font-size:11.5px;margin-left:0;padding:0 6px;border-radius:8px}',
    '.inv-dir{width:32px;min-height:32px;padding:0;flex:none}',
    '.inv-controls-row{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap}',
    '.inv-sel-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0}',
    '.inv-sel-text{font-size:11px;color:#aab4bf;font-variant-numeric:tabular-nums;margin-left:2px;white-space:nowrap}',
    '.inv-sel-text.on{color:#a8f0c8;font-weight:600}',
    '.inv-list-head{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;font-size:11px;color:#aab4bf;margin-left:auto;min-width:0}',
    '.inv-select-visible{display:inline-flex;align-items:center;gap:6px;cursor:pointer;min-height:28px;font-size:11.5px;color:#c3cdd6;white-space:nowrap}',
    '.inv-select-visible input{width:15px;height:15px;margin:0;accent-color:#5ad18b}',
    '.inv-view-switch{display:inline-flex;gap:2px;padding:2px;border-radius:9px;border:1px solid var(--af-stroke);background:rgba(0,0,0,.2)}',
    '.inv-view-btn{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:0 9px;border-radius:7px;border:1px solid transparent;background:transparent;color:var(--af-muted);font:inherit;font-size:11px;cursor:pointer;white-space:nowrap}',
    '.inv-view-btn[aria-pressed="true"]{background:rgba(90,209,139,.2);border-color:rgba(90,209,139,.55);color:#e6fff0;font-weight:600}',
    '.inv-list{list-style:none;margin:0;padding:0;flex:1 1 auto;min-height:120px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent}',
    '.inv-list.inv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));grid-auto-rows:max-content;gap:8px;align-content:start;align-items:stretch}',
    '.inv-list:empty{display:none}',
    '.inv-row{display:flex;align-items:center;gap:8px;padding:5px 6px;min-height:40px;box-sizing:border-box;border-radius:9px;border:1px solid rgba(255,255,255,.06);background:rgba(255,255,255,.03);cursor:pointer;transition:background .15s ease,border-color .15s ease}',
    '.inv-row:hover{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16)}',
    '.inv-row.on{background:rgba(90,209,139,.12);border-color:rgba(90,209,139,.4)}',
    '.inv-check{width:16px;height:16px;flex:none;margin:0;cursor:pointer;accent-color:#5ad18b}',
    '.inv-sprite{width:28px;height:28px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:6px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.05);font-size:12px;overflow:hidden}',
    '.inv-sprite-img{max-width:100%;max-height:100%;object-fit:contain;image-rendering:pixelated}',
    '.inv-grid .inv-row{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:5px;min-height:132px;padding:8px;border-radius:10px}',
    '.inv-grid .inv-check{position:absolute;top:8px;right:8px;z-index:2;width:18px;height:18px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.65))}',
    '.inv-grid .inv-sprite{width:100%;height:48px;font-size:22px;border-radius:7px}',
    '.inv-grid .inv-main{flex:1 1 auto;display:flex;flex-direction:column;align-items:stretch;flex-wrap:nowrap;gap:4px}',
    '.inv-grid .inv-name-line{padding-right:0}',
    '.inv-grid .inv-name{font-size:11.5px;line-height:1.35}',
    '.inv-grid .inv-badges{gap:3px}',
    '.inv-grid .inv-badge{font-size:10px;line-height:1.5;padding:0 5px}',
    '.inv-m-row{display:contents}',
    '.inv-meta .inv-m-date{order:5}',
    '.inv-grid .inv-meta{display:flex;flex-direction:column;align-items:stretch;gap:2px;flex:none;font-size:10.5px;line-height:1.35}',
    '.inv-grid .inv-m-row{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 6px;min-width:0}',
    '.inv-grid .inv-m-rarity{flex:none;font-weight:600;white-space:nowrap}',
    '.inv-grid .inv-m-quality{flex:0 1 auto;min-width:0;white-space:nowrap}',
    '.inv-grid .inv-m-date{flex:none;margin-left:auto;text-align:right;white-space:nowrap;color:#94a1ac}',
    '.inv-grid .inv-m-weight{flex:none;text-align:left;white-space:nowrap}',
    '.inv-grid .inv-m-coins{flex:none;margin-left:auto;text-align:right;color:#ffe8b0;font-weight:600;white-space:nowrap}',
    '.inv-main{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px}',
    '.inv-name-line{display:flex;align-items:center;gap:4px;min-width:0;flex:0 1 auto;max-width:100%}',
    '.inv-name{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;min-width:0}',
    '.inv-badges{display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-width:0;flex:0 1 auto}',
    '.inv-badges:empty{display:none}',
    '.inv-badge{font-size:11px;font-weight:600;padding:0 5px;border-radius:99px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:#cfd6dd;line-height:1.45;white-space:nowrap}',
    '.inv-badge.shiny{border-color:rgba(255,217,112,.55);color:#ffd970}',
    '.inv-badge.disp{border-color:rgba(139,233,253,.5);color:#8be9fd}',
    '.inv-badge.kept{border-color:rgba(255,255,255,.3);color:#dfe5ea}',
    '.inv-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex:1 0 100%;font-size:11px;color:#aab4bf;font-variant-numeric:tabular-nums}',
    '.inv-m-coins{color:#f0f4f7;font-weight:500}',
    '.inv-more{min-height:30px;align-self:center;padding:0 12px;font-weight:500}',
    '.inv-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:22px 10px;text-align:center;color:#cfd6dd;font-size:12px}',
    '.inv-empty-icon{width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:rgba(139,233,253,.08);border:1px solid rgba(139,233,253,.22);color:#8be9fd}',
    '.inv-empty-icon .msi{width:18px;height:18px}',
    '.inv-empty-text{margin:0;max-width:460px;line-height:1.5}',
    '.inv-empty-acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}',
    '.inv-foot{display:flex;flex-direction:column;gap:6px;border-top:1px solid rgba(255,255,255,.08);padding-top:8px}',
    '.inv-rules-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:#aab4bf}',
    '.inv-rules-line{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.inv-link{min-height:28px;padding:0 7px;font-size:11px;border-color:transparent;background:transparent;color:#8be9fd;text-decoration:none}',
    '.inv-link[aria-expanded="true"]{background:rgba(139,233,253,.1);border-color:rgba(139,233,253,.35)}',
    '.inv-link[aria-expanded="true"] .inv-caret{transform:rotate(180deg)}',
    '.inv-rules-wrap .inv-menu{left:auto;right:0;top:auto;bottom:calc(100% + 4px)}',
    '.inv-rules-pop{min-width:210px}',
    '.inv-rules-note{padding:4px 7px 2px;font-size:10.5px;line-height:1.4;color:#94a1ac;white-space:normal}',
    '.inv-foot-acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
    '.inv-act{min-height:32px;padding:0 11px;border-radius:9px}',
    '.inv-primary{background:rgba(90,209,139,.2);border-color:rgba(90,209,139,.55);color:#e6fff0;font-weight:600}',
    '.inv-sell{background:rgba(242,193,78,.16);border-color:rgba(242,193,78,.5);color:#ffeec4;font-weight:600}',
    '.inv-act:disabled{opacity:.45;cursor:default}',
    '.inv-hint{display:flex;align-items:flex-start;gap:6px;font-size:11px;color:#f2c14e;line-height:1.4}',
    '.inv-hint .msi{flex:none;margin-top:1px}',
    '.inv-hint-text{min-width:0;overflow-wrap:anywhere}',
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
    '.inv-cancel,.inv-confirm{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--af-stroke);background:rgba(255,255,255,.06);color:var(--af-text);font:inherit;font-size:12px;cursor:pointer}',
    '.inv-cancel:hover:not(:disabled),.inv-confirm:hover:not(:disabled){background:rgba(255,255,255,.11);border-color:rgba(255,255,255,.24)}',
    '.inv-confirm{background:rgba(90,209,139,.24);border-color:rgba(90,209,139,.6);color:#e6fff0;font-weight:600}',
    '.inv-confirm:hover:not(:disabled){background:rgba(90,209,139,.32);border-color:rgba(90,209,139,.7)}',
    '.inv-cancel:disabled,.inv-confirm:disabled{opacity:.45;cursor:default}',
    '.inv-progress-card{width:min(460px,94%);box-sizing:border-box;padding:14px;border-radius:14px;border:1px solid var(--af-stroke);background:var(--af-glass-strong);box-shadow:var(--af-shadow);display:flex;flex-direction:column;gap:8px;cursor:default;outline:none}',
    '.inv-progress-title{font-size:13.5px;font-weight:600}',
    '.inv-progress-line{margin:0;font-size:12px;color:#cfd6dd;font-variant-numeric:tabular-nums}',
    '.inv-progress-track{height:8px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}',
    '.inv-progress-bar{height:100%;width:100%;transform:scaleX(0);transform-origin:left center;background:linear-gradient(90deg,rgba(90,209,139,.75),rgba(139,233,253,.8));transition:transform .2s ease}',
    '.inv-progress-note{margin:0;font-size:11px;color:#94a1ac}',
    '.inv-progress-acts{display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap}',
    '@media (max-width:620px){.inv-toolbar-end{margin-left:0}.inv-list.inv-grid{grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}}',
    '@media (max-width:480px){.inv-grid .inv-row{padding:8px 7px}.inv-grid .inv-m-row{gap:2px 3px}.inv-tab{gap:4px;padding:0 8px}.inv-search-field{flex-basis:100%}}',
  ].join('\n');

  /**
   * Build one panel-owned inventory sheet instance.
   * @param {any} deps
   */
  function create(deps) {
    deps = deps || {};
    var win = deps.window || root;
    var window = win;
    var document = deps.document || win.document;
    var root = deps.root;
    var el = deps.el;
    var uiIcon = deps.icon;
    /** @param {string} name @param {string} [cls] */
    function invIcon(name, cls) {
      var svg = typeof uiIcon === 'function' ? uiIcon(name, cls, true) : null;
      if (svg && typeof svg.setAttribute === 'function') svg.setAttribute('data-icon', name);
      return svg || document.createTextNode('');
    }
    var wireSpecular = deps.wireSpecular || function () {};
    var TIER_NAMES = deps.tierNames || ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Secret', 'Halloween', 'Christmas'];
    var TIER_COLORS = deps.tierColors || {};
    /** @type {Record<string, any>} */
    var ui = {};
    /** @param {any} rec */
    function resolveTrophySprite(rec) {
      return typeof deps.resolveSprite === 'function' ? deps.resolveSprite(rec) : null;
    }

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
    var invDataVersion = 0;
    var invReady = false;
    var invRulesAtRefresh = '';
    var invSummary = { inv: 0, aq: 0, onDisplay: 0, kept: 0 };
    var invViewCacheKey = '';
    /** @type {any[]} */
    var invViewCacheRows = [];
    /** @type {Record<string, boolean> | null} */
    var invViewCacheSet = null;
    var invFilterCacheKey = '';
    /** @type {any[]} */
    var invFilterCache = [];
    var invSelectionVersion = 0;
    var invSelectedCacheKey = '';
    /** @type {any[]} */
    var invSelectedCache = [];
    var invPlanCacheKey = '';
    /** @type {any} */
    var invPlanCache = null;
    var invStatus = { ok: false, reason: 'no-client', count: 0, skipped: 0, truncated: 0 };
    /** @type {any[]} */
    var invRows = [];
    /** @type {any[] | null} */
    var invPrevRows = null;
    /** @type {any} */
    var invAnalyzeMemo = {};
    /** @type {{ view: 'inventory' | 'aquarium', layout: 'list' | 'grid', query: string, rarities: string[], qualities: string[], shinyOnly: boolean, shardsOnly: boolean, keptOnly: boolean, sort: string, dir: 'asc' | 'desc' }} */
    var invState = { view: 'inventory', layout: 'list', query: '', rarities: [], qualities: [], shinyOnly: false, shardsOnly: false, keptOnly: false, sort: 'value', dir: 'desc' };
    var invOverrides = { allowEpic: false, allowShiny: false, allowShards: false, keepBest: true };
    /** @type {Record<string, boolean>} */
    var invSelection = {};
    /** @type {{ text: string, tone: string } | null} */
    var invBanner = null;
    /** @type {any} */
    var invReview = null;
    /** @type {any} */
    var invReturnFocus = null;
    var INV_PAGE = PAGE;
    var INV_CAP = CAP;
    function invTouchSelection() { invSelectionVersion += 1; }
    var INV_RARITY_LABELS = { Common: 'Common', Uncommon: 'Uncommon', Rare: 'Rare', Epic: 'Epic', Legendary: 'Legendary', Secret: 'Secret', Halloween: 'Halloween', Christmas: 'Christmas' };
    var INV_QUALITY_RULE_TEXT = 'Sells Common/Uncommon any quality · Keeps Rare Pristine/Exquisite';
    var INV_SHINY_KEEP_NOTE = 'Shiny fish stay kept unless Allow Shiny is checked.';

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

    function invRulesKey() {
      return [invOverrides.allowEpic ? 1 : 0, invOverrides.allowShiny ? 1 : 0, invOverrides.allowShards ? 1 : 0, invOverrides.keepBest ? 1 : 0].join('');
    }

    /** Smart-sell plan reused until the analyzed rows or the rules change. */
    function invPlan() {
      var Inv = window.AutoFishGameInventory;
      if (!Inv || typeof Inv.smartSellPlan !== 'function') return null;
      var key = invDataVersion + '|' + invRulesKey();
      if (key !== invPlanCacheKey || !invPlanCache) {
        invPlanCache = Inv.smartSellPlan(invRows, invRules());
        invPlanCacheKey = key;
      }
      return invPlanCache;
    }

    /** Field-by-field row equality: a same-counts refresh still invalidates caches when a row changes. */
    function invSameRows(a, b) {
      if (a === b) return true;
      if (!a || !b || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        var x = a[i], y = b[i];
        if (!x || !y) { if (x !== y) return false; continue; }
        if (x.key !== y.key || x.id !== y.id || x.name !== y.name || x.rarity !== y.rarity || x.quality !== y.quality ||
          x.coins !== y.coins || x.shards !== y.shards || x.isShiny !== y.isShiny || x.isInAquarium !== y.isInAquarium ||
          x.isSold !== y.isSold || x.onDisplay !== y.onDisplay || x.protected !== y.protected ||
          x.createdAt !== y.createdAt || x.shardsSellPrice !== y.shardsSellPrice) return false;
        if (!(x.weight === y.weight || (x.weight !== x.weight && y.weight !== y.weight))) return false;
        var xr = x.reasonsText || [], yr = y.reasonsText || [];
        if (xr.length !== yr.length) return false;
        for (var j = 0; j < xr.length; j++) if (xr[j] !== yr[j]) return false;
        xr = x.reasons || []; yr = y.reasons || [];
        if (xr.length !== yr.length) return false;
        for (var k = 0; k < xr.length; k++) if (xr[k] !== yr[k]) return false;
      }
      return true;
    }

    function invRefreshData() {
      var Inv = window.AutoFishGameInventory;
      var prevSig = invSig;
      var prevRules = invRulesAtRefresh;
      var rulesKey = invRulesKey();
      var rules = invRules();
      if (!Inv || typeof Inv.analyze !== 'function') {
        invStatus = { ok: false, reason: 'no-client', count: 0, skipped: 0, truncated: 0 };
        invRows = [];
        invPrevRows = null;
        invSig = 'no-client';
        invRulesAtRefresh = rulesKey;
        if (invSig !== prevSig || rulesKey !== prevRules || !invReady) {
          invReady = true;
          invDataVersion += 1;
          invSummary = { inv: 0, aq: 0, onDisplay: 0, kept: 0 };
        }
        return;
      }
      var snap = invReadSnapshot();
      if (!snap || !snap.ok) {
        invStatus = { ok: false, reason: (snap && snap.reason) || 'no-client', count: 0, skipped: 0, truncated: 0 };
        invRows = [];
        invPrevRows = null;
        invSig = 'err:' + invStatus.reason;
        invRulesAtRefresh = rulesKey;
        if (invSig !== prevSig || rulesKey !== prevRules || !invReady) {
          invReady = true;
          invDataVersion += 1;
          invSummary = { inv: 0, aq: 0, onDisplay: 0, kept: 0 };
        }
        return;
      }
      invStatus = { ok: true, reason: '', count: snap.fish.length, skipped: snap.skipped, truncated: snap.truncated };
      var newRows = Inv.analyze(snap, rules, window.AutoFishLedger, invAnalyzeMemo) || [];
      var sameRows = invSameRows(newRows, invPrevRows);
      invRows = sameRows && invPrevRows ? invPrevRows : newRows;
      var inv = 0, aq = 0, sold = 0, disp = 0, kept = 0;
      for (var i = 0; i < invRows.length; i++) {
        var r = invRows[i];
        if (r.isSold) { sold += 1; continue; }
        if (r.isInAquarium) { aq += 1; if (r.onDisplay) disp += 1; }
        else { inv += 1; if (r.protected) kept += 1; }
      }
      invSig = [String(snap.scope || ''), snap.fish.length, inv, aq, sold, disp, invRows.length ? invRows[invRows.length - 1].key : '', invStatus.skipped, invStatus.truncated].join('|');
      invRulesAtRefresh = rulesKey;
      if (invSig !== prevSig || rulesKey !== prevRules || !invReady || !sameRows) {
        invReady = true;
        invDataVersion += 1;
        invSummary = { inv: inv, aq: aq, onDisplay: disp, kept: kept };
      }
      if (!sameRows) invPrevRows = newRows;
    }

    /** Un-pruned rows for a view (unsold only), cached until the analyzed rows or rules change. */
    function invViewRows(view) {
      var key = invDataVersion + '|' + view;
      if (key === invViewCacheKey) return invViewCacheRows;
      var out = [];
      for (var i = 0; i < invRows.length; i++) {
        var r = invRows[i];
        if (!r || r.isSold) continue;
        if (!!r.isInAquarium !== (view === 'aquarium')) continue;
        out.push(r);
      }
      invViewCacheKey = key;
      invViewCacheRows = out;
      invViewCacheSet = null;
      return out;
    }

    function invPruneSelection() {
      var keys = Object.keys(invSelection);
      if (!keys.length) return false;
      var viewRows = invViewRows(invState.view);
      var set = /** @type {Record<string, boolean>} */ (invViewCacheSet || Object.create(null));
      if (!invViewCacheSet) {
        for (var v = 0; v < viewRows.length; v++) set[viewRows[v].key] = true;
        invViewCacheSet = set;
      }
      var changed = false;
      for (var k = 0; k < keys.length; k++) {
        if (!set[keys[k]]) { delete invSelection[keys[k]]; changed = true; }
      }
      if (changed) invTouchSelection();
      return changed;
    }

    /** Rows currently selected in the open view, in list order. */
    function invSelectedRows() {
      var key = invDataVersion + '|' + invState.view + '|' + invSelectionVersion;
      if (key === invSelectedCacheKey) return invSelectedCache;
      var out = [];
      if (Object.keys(invSelection).length) {
        var viewRows = invViewRows(invState.view);
        for (var i = 0; i < viewRows.length; i++) {
          if (invSelection[viewRows[i].key]) out.push(viewRows[i]);
        }
      }
      invSelectedCacheKey = key;
      invSelectedCache = out;
      return out;
    }

    function invFilteredRows() {
      var key = [invDataVersion, invState.view, invState.query, invState.rarities.join(','), invState.qualities.join(','), invState.shinyOnly ? 1 : 0, invState.shardsOnly ? 1 : 0, invState.keptOnly ? 1 : 0, invState.sort, invState.dir].join('|');
      if (key === invFilterCacheKey) return invFilterCache;
      var Inv = window.AutoFishGameInventory;
      if (!Inv || typeof Inv.filterRows !== 'function') {
        invFilterCacheKey = key;
        invFilterCache = [];
        return invFilterCache;
      }
      var list = Inv.filterRows(invRows, invState);
      invFilterCache = typeof Inv.sortRows === 'function' ? Inv.sortRows(list, invState.sort, invState.dir) : list;
      invFilterCacheKey = key;
      return invFilterCache;
    }

    function invHasActiveFilters() {
      return !!(invState.query || invState.rarities.length || invState.qualities.length || invState.shinyOnly || invState.shardsOnly || invState.keptOnly);
    }

    /** Smart-sell plan picks that also match the current filters, in the current sorted order. */
    function invFilteredSmartPicks(plan) {
      if (!plan || !Array.isArray(plan.picks) || !plan.picks.length) return [];
      var inPlan = Object.create(null);
      for (var p = 0; p < plan.picks.length; p++) inPlan[plan.picks[p]] = true;
      var filtered = invFilteredRows();
      var out = [];
      for (var i = 0; i < filtered.length; i++) {
        if (inPlan[filtered[i].key]) out.push(filtered[i].key);
      }
      return out;
    }

    function invRuleLine() {
      var parts = [INV_QUALITY_RULE_TEXT, 'Epic+ event', 'Shiny', 'Shards', 'Best copy'];
      if (invOverrides.allowEpic) parts.push('Allow Epic');
      if (invOverrides.allowShiny) parts.push('Allow Shiny');
      if (invOverrides.allowShards) parts.push('Allow Shard fish');
      if (!invOverrides.keepBest) parts.push('No best-copy keep');
      return 'Rules: ' + parts.join(' · ');
    }

    /**
     * Apply a rule-popover toggle and re-analyze immediately so protection flags,
     * plan picks, filtered rows and Select-visible never wait for the 500 ms tick.
     * @param {'allowEpic' | 'allowShiny' | 'allowShards' | 'keepBest'} key
     * @param {boolean} on
     */
    function invSetRuleOverride(key, on) {
      if (invOverrides[key] === on) return;
      invOverrides[key] = on;
      invRefreshData();
      invPruneSelection();
      invRender(true);
    }

    /** Banner note for smart-sell picks: warn explicitly when Allow Shiny is on. */
    function invSmartKeepNote() {
      return invOverrides.allowShiny ? 'Allow Shiny is on; review Shiny fish before selling.' : 'Shiny fish and kept fish stay unselected.';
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
        view: invState.view, layout: invState.layout, selected: selected.length, sellOpen: invGameSellOpen, gameOpen: invGameOpen,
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
      if (ui.invRulesBtn) ui.invRulesBtn.setAttribute('aria-expanded', 'false');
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
      var invCount = invSummary.inv, aqCount = invSummary.aq, onDisplay = invSummary.onDisplay, kept = invSummary.kept;
      var plan = invStatus.ok ? invPlan() : null;
      var planCount = plan ? plan.count : 0;
      var summary = invCountText(invCount) + ' fish · ' + invCountText(aqCount) + ' in aquarium · ' + invCountText(onDisplay) +
        ' on display · ' + invCountText(kept) + ' kept by rules · ' + invCountText(planCount) + ' sellable';
      if (ui.invSummary.textContent !== summary) ui.invSummary.textContent = summary;
      if (ui.invTabInv) {
        if (ui.invTabInvCount) ui.invTabInvCount.textContent = invCountText(invCount); else ui.invTabInv.textContent = 'Inventory ' + invCountText(invCount);
        if (ui.invTabAqCount) ui.invTabAqCount.textContent = invCountText(aqCount); else ui.invTabAq.textContent = 'Aquarium ' + invCountText(aqCount);
        ui.invTabInv.setAttribute('aria-selected', invState.view === 'inventory' ? 'true' : 'false');
        ui.invTabAq.setAttribute('aria-selected', invState.view === 'aquarium' ? 'true' : 'false');
      }
      if (ui.invShinyBtn) ui.invShinyBtn.setAttribute('aria-pressed', invState.shinyOnly ? 'true' : 'false');
      if (ui.invShardsBtn) ui.invShardsBtn.setAttribute('aria-pressed', invState.shardsOnly ? 'true' : 'false');
      if (ui.invKeptBtn) ui.invKeptBtn.setAttribute('aria-pressed', invState.keptOnly ? 'true' : 'false');
      if (ui.invSearchClear) ui.invSearchClear.classList.toggle('hide', !invState.query);
      if (ui.invViewList) ui.invViewList.setAttribute('aria-pressed', invState.layout === 'list' ? 'true' : 'false');
      if (ui.invViewGrid) ui.invViewGrid.setAttribute('aria-pressed', invState.layout === 'grid' ? 'true' : 'false');
      if (ui.invSortSel) ui.invSortSel.value = invState.sort;
      if (ui.invDirBtn) {
        if (ui.invDirBtn.getAttribute('data-dir') !== invState.dir) {
          ui.invDirBtn.setAttribute('data-dir', invState.dir);
          while (ui.invDirBtn.firstChild) ui.invDirBtn.removeChild(ui.invDirBtn.firstChild);
          ui.invDirBtn.appendChild(invIcon(invState.dir === 'desc' ? 'arrow_down_narrow_wide' : 'arrow_up_narrow_wide'));
        }
        var dirLabel = 'Sort direction: ' + (invState.dir === 'desc' ? 'descending' : 'ascending');
        ui.invDirBtn.setAttribute('aria-label', dirLabel);
        ui.invDirBtn.title = dirLabel;
      }
      if (ui.invRarityLabel) ui.invRarityLabel.textContent = 'Rarity' + (invState.rarities.length ? ' (' + invState.rarities.length + ')' : '');
      if (ui.invQualityLabel) ui.invQualityLabel.textContent = 'Quality' + (invState.qualities.length ? ' (' + invState.qualities.length + ')' : '');
      var line = invRuleLine();
      if (ui.invRulesLine.textContent !== line) { ui.invRulesLine.textContent = line; ui.invRulesLine.title = line; }
      // Footer
      var selected = invSelectedRows();
      var n = selected.length, coins = 0, shards = 0, unknown = false;
      for (var s = 0; s < selected.length; s++) {
        if (selected[s].coins === null || selected[s].coins === undefined) unknown = true; else coins += selected[s].coins;
        shards += selected[s].shards || 0;
      }
      if (ui.invSelText) {
        ui.invSelText.textContent = 'Selected: ' + invCountText(n) + ' fish' + (n && !unknown ? ' · ' + invCountText(coins) + ' coins' : '');
        ui.invSelText.classList.toggle('on', n > 0);
      }
      var view = invState.view;
      if (ui.invMoveBtn) {
        var moveLabel = view === 'aquarium' ? ('Move ' + n + ' to inventory') : ('Move ' + n + ' to aquarium');
        if (ui.invMoveLabel) ui.invMoveLabel.textContent = moveLabel; else ui.invMoveBtn.textContent = moveLabel;
        ui.invMoveBtn.disabled = invJobBusy || n === 0 || invGameSellOpen;
      }
      if (ui.invSellBtn) {
        ui.invSellBtn.classList.toggle('hide', view === 'aquarium');
        if (ui.invSellLabel) ui.invSellLabel.textContent = 'Sell ' + n + ' selected…'; else ui.invSellBtn.textContent = 'Sell ' + n + ' selected…';
        ui.invSellBtn.disabled = invJobBusy || n === 0 || !invGameSellOpen;
      }
      var hint = '';
      if (invJobBusy) hint = 'Working in the game…';
      else if (invGameSellOpen) hint = 'Close the sell screen to move fish';
      if (view === 'inventory' && !invGameSellOpen) {
        hint += (hint ? ' · ' : '') + "Open Marlin's Fish Shack sell screen first, then reopen this window";
      }
      if (ui.invHint) {
        if (ui.invHintText) { if (ui.invHintText.textContent !== hint) ui.invHintText.textContent = hint; }
        else if (ui.invHint.textContent !== hint) ui.invHint.textContent = hint;
        ui.invHint.classList.toggle('hide', !hint);
      }
    }

    function invRenderRows(reset) {
      if (!ui || !ui.invList) return;
      var viewRows = invViewRows(invState.view);
      var filtered = invFilteredRows();
      var rulesKey = invRulesKey();
      var key = [invSig, invState.view, invState.layout, invState.query, invState.rarities.join(','), invState.qualities.join(','), invState.shinyOnly ? 1 : 0, invState.shardsOnly ? 1 : 0, invState.keptOnly ? 1 : 0, invState.sort, invState.dir, rulesKey].join('|');
      var list = ui.invList;
      list.classList.toggle('inv-grid', invState.layout === 'grid');
      var listLabel = invState.layout === 'grid' ? 'Fish inventory cards' : 'Fish inventory rows';
      if (list.getAttribute('aria-label') !== listLabel) list.setAttribute('aria-label', listLabel);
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
        var moreText = '';
        if (total > invRendered) {
          ui.invMore.classList.remove('hide');
          if (invRendered >= INV_CAP) moreText = invCountText(total - invRendered) + ' more — use search or filters to narrow the list';
          else moreText = 'Show ' + Math.min(INV_PAGE, total - invRendered) + ' more';
        } else {
          ui.invMore.classList.add('hide');
        }
        if (ui.invMoreLabel) ui.invMoreLabel.textContent = moreText; else ui.invMore.textContent = moreText;
      }
      invSyncSelectVisible();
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
            var emptyAction = action === 'filters' ? 'filters' : 'check';
            if (ui.invEmptyBtnIcon && ui.invEmptyBtn.getAttribute('data-action') !== emptyAction) {
              ui.invEmptyBtn.setAttribute('data-action', emptyAction);
              while (ui.invEmptyBtnIcon.firstChild) ui.invEmptyBtnIcon.removeChild(ui.invEmptyBtnIcon.firstChild);
              ui.invEmptyBtnIcon.appendChild(invIcon(emptyAction === 'filters' ? 'eraser' : 'refresh_cw', 'sm'));
              if (ui.invEmptyBtnLabel) ui.invEmptyBtnLabel.textContent = emptyAction === 'filters' ? 'Clear filters' : 'Check again';
            }
            if (action === 'filters') {
              if (!ui.invEmptyBtnLabel) ui.invEmptyBtn.textContent = 'Clear filters';
              ui.invEmptyBtn.onclick = function () { invResetFilters(); invSyncControls(); invRender(true); };
            } else {
              if (!ui.invEmptyBtnLabel) ui.invEmptyBtn.textContent = 'Check again';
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
      var nameEl = el('span', 'inv-name', row.name);
      nameEl.title = row.name + (row.isShiny ? ' (Shiny)' : '');
      nameLine.appendChild(nameEl);
      main.appendChild(nameLine);
      var badges = el('div', 'inv-badges');
      if (row.isShiny) badges.appendChild(el('span', 'inv-badge shiny', 'Shiny'));
      if (row.shards > 0) badges.appendChild(el('span', 'inv-badge', '★ ' + row.shards));
      if (row.isInAquarium && row.onDisplay) badges.appendChild(el('span', 'inv-badge disp', '★ On display'));
      if (row.isInAquarium && !row.onDisplay) badges.appendChild(el('span', 'inv-badge', 'Not on display'));
      if (row.protected) {
        var keptBadge = el('span', 'inv-badge kept', 'Kept');
        keptBadge.title = row.reasonsText.join(' · ');
        badges.appendChild(keptBadge);
      }
      main.appendChild(badges);
      var meta = el('div', 'inv-meta');
      var metaTop = el('div', 'inv-m-row inv-m-row-top');
      var rarityEl = el('span', 'inv-m-rarity', row.rarity || 'Unknown');
      if (row.rarity && TIER_COLORS[row.rarity]) rarityEl.style.color = TIER_COLORS[row.rarity];
      metaTop.appendChild(rarityEl);
      metaTop.appendChild(el('span', 'inv-m-quality', row.quality));
      metaTop.appendChild(el('span', 'inv-m-date', invDateText(row.createdAt)));
      var metaBottom = el('div', 'inv-m-row inv-m-row-bottom');
      metaBottom.appendChild(el('span', 'inv-m-weight', invWeightText(row.weight)));
      metaBottom.appendChild(el('span', 'inv-m-coins', invCoinsText(row.coins)));
      meta.appendChild(metaTop);
      meta.appendChild(metaBottom);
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
      invTouchSelection();
      var on = !!invSelection[key];
      if (input) input.checked = on;
      if (li) li.classList.toggle('on', on);
      invUpdateChrome();
      invSyncSelectVisible();
    }

    /** Unprotected rows on the rendered page; shared by Select visible rendering and its change handler. */
    function invSelectablePageRows() {
      var page = invFilteredRows().slice(0, invRendered);
      var out = [];
      for (var v = 0; v < page.length; v++) {
        if (!page[v].protected) out.push(page[v]);
      }
      return out;
    }

    /** Select-visible checkbox covers loaded rows in the current filtered view that are not protected. */
    function invSelectableVisible() {
      var rows = invSelectablePageRows();
      var sel = 0;
      for (var v = 0; v < rows.length; v++) {
        if (invSelection[rows[v].key]) sel += 1;
      }
      return { vis: rows.length, sel: sel };
    }

    function invSyncSelectVisible() {
      if (!ui || !ui.invSelectVisible) return;
      var st = invSelectableVisible();
      ui.invSelectVisible.disabled = st.vis === 0;
      ui.invSelectVisible.checked = st.vis > 0 && st.sel === st.vis;
      ui.invSelectVisible.indeterminate = st.sel > 0 && st.sel < st.vis;
      if (ui.invSelectLabel) {
        var label = 'Select visible (' + invCountText(st.vis) + ')';
        if (ui.invSelectLabel.textContent !== label) ui.invSelectLabel.textContent = label;
      }
      var keepNote = invOverrides.allowShiny ? 'Kept fish stay unselected' : 'Shiny and other kept fish stay unselected';
      var title = st.vis === 0
        ? 'No selectable fish shown: ' + keepNote
        : 'Select ' + invCountText(st.vis) + ' unprotected fish shown on this page. ' + keepNote;
      if (ui.invSelectVisible.title !== title) ui.invSelectVisible.title = title;
      if (ui.invSelectWrap && ui.invSelectWrap.title !== title) ui.invSelectWrap.title = title;
      if (ui.invSelectVisible.getAttribute('aria-label') !== title) ui.invSelectVisible.setAttribute('aria-label', title);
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

    function invSetLayout(layout) {
      /** @type {'list' | 'grid'} */
      var next = layout === 'grid' ? 'grid' : 'list';
      if (invState.layout === next) return;
      invState.layout = next;
      invCloseMenus();
      invRender(true);
    }

    function invTick() {
      if (!invSheetOpen) return;
      var info = invBridgeInfo();
      var prevSell = invGameSellOpen, prevOpen = invGameOpen;
      invGameOpen = info.open; invGameSellOpen = info.sell;
      var prevSig = invSig;
      var prevVersion = invDataVersion;
      invRefreshData();
      var pruned = invPruneSelection();
      if (!invStatus.ok || invSig !== prevSig || invDataVersion !== prevVersion || prevSell !== invGameSellOpen || prevOpen !== invGameOpen || pruned) invRender(false);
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
      invTouchSelection();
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
        var text = invStatus.ok ? (invCountText(invSummary.inv) + ' fish · ' + invCountText(invSummary.aq) + ' in aquarium') : 'Open game inventory';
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
        /** @type {any} */
        var menuTrigger = null;
        if (ui) {
          if (ui.invRarityMenu && !ui.invRarityMenu.classList.contains('hide')) { menuOpen = true; menuTrigger = ui.invRarityBtn; }
          else if (ui.invQualityMenu && !ui.invQualityMenu.classList.contains('hide')) { menuOpen = true; menuTrigger = ui.invQualityBtn; }
          else if (ui.invRulesPop && !ui.invRulesPop.classList.contains('hide')) { menuOpen = true; menuTrigger = ui.invRulesBtn; }
        }
        if (menuOpen) {
          invCloseMenus();
          if (menuTrigger) { try { menuTrigger.focus(); } catch (err) {} }
          return;
        }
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

    function buildRow() {
      // Fish inventory row: reads the game's own Town Almanac > Inventory cache; game writes
      // happen only from the sheet's footer. It sits after Catch history so the existing
      // Trophy > Species > Catch history collection order stays intact.
      var invRowBtn = el('button', 'trophy-bar inv-bar');
      wireSpecular(invRowBtn);
      invRowBtn.type = 'button';
      invRowBtn.appendChild(invIcon('fish', 'sm'));
      invRowBtn.appendChild(el('span', 'trophy-bar-label', 'Fish inventory'));
      var invRowCount = el('span', 'trophy-bar-count inv-count', 'Open game inventory');
      invRowBtn.appendChild(invRowCount);
      invRowBtn.appendChild(invIcon('chevron_right', 'sm'));
      invRowBtn.title = 'view the fish in your game inventory and aquarium, filter, sort, search, and plan aquarium moves and smart sells';
      invRowBtn.setAttribute('aria-label', 'Open fish inventory');
      invRowBtn.setAttribute('aria-expanded', 'false');
      invRowBtn.addEventListener('click', invOpenSheet);
      ui.invRowBtn = invRowBtn;
      ui.invRowCount = invRowCount;
      return invRowBtn;
    }

    function buildSheet() {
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
      invCloseBtn.appendChild(invIcon('close', 'sm'));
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
      invBannerClose.appendChild(invIcon('close', 'sm'));
      invBannerClose.setAttribute('aria-label', 'Dismiss message');
      invBannerClose.addEventListener('click', function () { invSetBanner('', ''); });
      invBanner.append(invBannerText, invBannerClose);
      var invSearchRow = el('div', 'inv-search-row');
      var invSearchField = el('div', 'inv-search-field');
      var invSearchIcon = el('span', 'inv-search-icon');
      invSearchIcon.setAttribute('aria-hidden', 'true');
      invSearchIcon.appendChild(invIcon('search', 'sm'));
      var invSearch = /** @type {HTMLInputElement} */ (el('input', 'inv-search'));
      invSearch.type = 'search';
      invSearch.placeholder = 'Search fish…';
      invSearch.autocomplete = 'off';
      invSearch.spellcheck = false;
      invSearch.maxLength = 80;
      invSearch.setAttribute('aria-label', 'Search fish');
      var invSearchClear = /** @type {HTMLButtonElement} */ (el('button', 'icon inv-search-clear hide'));
      invSearchClear.type = 'button';
      invSearchClear.appendChild(invIcon('close', 'sm'));
      invSearchClear.setAttribute('aria-label', 'Clear search');
      invSearchClear.title = 'Clear search';
      invSearchField.append(invSearchIcon, invSearch, invSearchClear);
      var invTabs = el('div', 'inv-tabs');
      invTabs.setAttribute('role', 'tablist');
      invTabs.setAttribute('aria-label', 'Inventory view');
      var invTabInv = /** @type {HTMLButtonElement} */ (el('button', 'inv-tab'));
      invTabInv.type = 'button';
      invTabInv.setAttribute('role', 'tab');
      invTabInv.setAttribute('aria-selected', 'true');
      invTabInv.appendChild(invIcon('package', 'sm'));
      invTabInv.appendChild(document.createTextNode('Inventory '));
      var invTabInvCount = el('span', 'inv-tab-count', '0');
      invTabInv.appendChild(invTabInvCount);
      var invTabAq = /** @type {HTMLButtonElement} */ (el('button', 'inv-tab'));
      invTabAq.type = 'button';
      invTabAq.setAttribute('role', 'tab');
      invTabAq.setAttribute('aria-selected', 'false');
      invTabAq.appendChild(invIcon('waves', 'sm'));
      invTabAq.appendChild(document.createTextNode('Aquarium '));
      var invTabAqCount = el('span', 'inv-tab-count', '0');
      invTabAq.appendChild(invTabAqCount);
      invTabs.append(invTabInv, invTabAq);
      invSearchRow.append(invSearchField, invTabs);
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
      var invRarityBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-filter-btn'));
      invRarityBtn.type = 'button';
      invRarityBtn.title = 'Filter by rarity';
      invRarityBtn.setAttribute('aria-expanded', 'false');
      invRarityBtn.setAttribute('aria-haspopup', 'true');
      var invRarityLabel = el('span', 'inv-filter-label', 'Rarity');
      invRarityBtn.append(invRarityLabel, invIcon('chevron_down', 'sm inv-caret'));
      var invRarityMenu = el('div', 'inv-menu hide');
      invRarityMenu.setAttribute('role', 'group');
      invRarityMenu.setAttribute('aria-label', 'Filter by rarity');
      invRarityMenu.id = 'inv-rarity-menu';
      invRarityBtn.setAttribute('aria-controls', 'inv-rarity-menu');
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
      var invQualityBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-filter-btn'));
      invQualityBtn.type = 'button';
      invQualityBtn.title = 'Filter by quality';
      invQualityBtn.setAttribute('aria-expanded', 'false');
      invQualityBtn.setAttribute('aria-haspopup', 'true');
      var invQualityLabel = el('span', 'inv-filter-label', 'Quality');
      invQualityBtn.append(invQualityLabel, invIcon('chevron_down', 'sm inv-caret'));
      var invQualityMenu = el('div', 'inv-menu hide');
      invQualityMenu.setAttribute('role', 'group');
      invQualityMenu.setAttribute('aria-label', 'Filter by quality');
      invQualityMenu.id = 'inv-quality-menu';
      invQualityBtn.setAttribute('aria-controls', 'inv-quality-menu');
      ['Pristine', 'Exquisite', 'Impressive', 'Fine', 'Decent', 'Unknown'].forEach(function (quality) {
        invQualityMenu.appendChild(invMenuCheck(quality, false, function (on) {
          var idx = invState.qualities.indexOf(quality);
          if (on && idx < 0) invState.qualities.push(quality);
          else if (!on && idx >= 0) invState.qualities.splice(idx, 1);
          invRender(true);
        }));
      });
      invQualityWrap.append(invQualityBtn, invQualityMenu);
      var invShinyBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-toggle'));
      invShinyBtn.type = 'button';
      invShinyBtn.title = 'Show Shiny fish only';
      invShinyBtn.setAttribute('aria-pressed', 'false');
      invShinyBtn.append(invIcon('sparkles', 'sm'), el('span', 'inv-toggle-label', 'Shiny'));
      var invShardsBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-toggle'));
      invShardsBtn.type = 'button';
      invShardsBtn.title = 'Show fish with Star Shards only';
      invShardsBtn.setAttribute('aria-pressed', 'false');
      invShardsBtn.append(invIcon('gem', 'sm'), el('span', 'inv-toggle-label', 'Shards'));
      var invKeptBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-toggle'));
      invKeptBtn.type = 'button';
      invKeptBtn.title = 'Show fish kept by smart-sell rules only';
      invKeptBtn.setAttribute('aria-pressed', 'false');
      invKeptBtn.append(invIcon('bookmark', 'sm'), el('span', 'inv-toggle-label', 'Kept'));
      var invSortSel = /** @type {HTMLSelectElement} */ (el('select', 'sel inv-sort'));
      invSortSel.setAttribute('aria-label', 'Sort fish');
      [['value', 'Value'], ['rarity', 'Rarity'], ['quality', 'Quality'], ['weight', 'Weight'], ['name', 'Name'], ['newest', 'Newest']].forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt[0];
        o.textContent = opt[1];
        invSortSel.appendChild(o);
      });
      invSortSel.value = invState.sort;
      invSortSel.title = 'Sort by';
      var invDirBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-dir'));
      invDirBtn.type = 'button';
      invDirBtn.setAttribute('data-dir', 'desc');
      invDirBtn.setAttribute('aria-label', 'Sort direction: descending');
      invDirBtn.title = 'Sort direction: descending';
      invDirBtn.appendChild(invIcon('arrow_down_narrow_wide'));
      var invToolbarEnd = el('div', 'inv-toolbar-end');
      invToolbarEnd.append(invSortSel, invDirBtn);
      invToolbar.append(invRarityWrap, invQualityWrap, invShinyBtn, invShardsBtn, invKeptBtn, invToolbarEnd);
      var invSelRow = el('div', 'inv-sel-row');
      var invSmartBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act'));
      invSmartBtn.type = 'button';
      invSmartBtn.title = 'Select smart-sell picks that match the current filters. ' + INV_QUALITY_RULE_TEXT + '; Shiny and kept fish stay out';
      invSmartBtn.append(invIcon('sparkles', 'sm'), el('span', 'inv-btn-label', 'Smart-sell picks'));
      var invClearBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act'));
      invClearBtn.type = 'button';
      invClearBtn.title = 'Clear selection';
      invClearBtn.append(invIcon('eraser', 'sm'), el('span', 'inv-btn-label', 'Clear'));
      var invSelText = el('span', 'inv-sel-text', 'Selected: 0 fish');
      invSelRow.append(invSmartBtn, invClearBtn, invSelText);
      var invListHead = el('div', 'inv-list-head');
      var invSelectWrap = el('label', 'inv-select-visible');
      var invSelectVisible = /** @type {HTMLInputElement} */ (el('input'));
      invSelectVisible.type = 'checkbox';
      var invSelectLabel = el('span', 'inv-select-label', 'Select visible (0)');
      invSelectWrap.append(invSelectVisible, invSelectLabel);
      invListHead.appendChild(invSelectWrap);
      var invViewSwitch = el('div', 'inv-view-switch');
      invViewSwitch.setAttribute('role', 'group');
      invViewSwitch.setAttribute('aria-label', 'Fish layout');
      var invViewList = /** @type {HTMLButtonElement} */ (el('button', 'inv-view-btn'));
      invViewList.type = 'button';
      invViewList.setAttribute('aria-pressed', 'true');
      invViewList.title = 'List view';
      invViewList.append(invIcon('list', 'sm'), el('span', 'inv-view-label', 'List'));
      var invViewGrid = /** @type {HTMLButtonElement} */ (el('button', 'inv-view-btn'));
      invViewGrid.type = 'button';
      invViewGrid.setAttribute('aria-pressed', 'false');
      invViewGrid.title = 'Grid view';
      invViewGrid.append(invIcon('layout_grid', 'sm'), el('span', 'inv-view-label', 'Grid'));
      invViewSwitch.append(invViewList, invViewGrid);
      invListHead.appendChild(invViewSwitch);
      var invList = el('ul', 'inv-list');
      invList.setAttribute('aria-label', 'Fish inventory rows');
      var invMore = /** @type {HTMLButtonElement} */ (el('button', 'inv-more hide'));
      invMore.type = 'button';
      var invMoreLabel = el('span', 'inv-more-label', '');
      invMore.append(invIcon('chevron_down', 'sm'), invMoreLabel);
      var invEmpty = el('div', 'inv-empty hide');
      var invEmptyIcon = el('div', 'inv-empty-icon');
      invEmptyIcon.setAttribute('aria-hidden', 'true');
      invEmptyIcon.appendChild(invIcon('fish'));
      var invEmptyText = el('p', 'inv-empty-text', '');
      var invEmptyActs = el('div', 'inv-empty-acts');
      var invEmptyBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act'));
      invEmptyBtn.type = 'button';
      invEmptyBtn.setAttribute('data-action', 'check');
      var invEmptyBtnIcon = el('span', 'inv-btn-icon');
      invEmptyBtnIcon.appendChild(invIcon('refresh_cw', 'sm'));
      var invEmptyBtnLabel = el('span', 'inv-empty-btn-label', 'Check again');
      invEmptyBtn.append(invEmptyBtnIcon, invEmptyBtnLabel);
      var invOpenGameBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act'));
      invOpenGameBtn.type = 'button';
      invOpenGameBtn.title = 'Press the game\'s I key to open Fishing Inventory once';
      invOpenGameBtn.append(invIcon('external_link', 'sm'), el('span', 'inv-btn-label', 'Open game inventory'));
      invOpenGameBtn.addEventListener('click', invOpenGameInventoryFromSheet);
      invEmptyActs.append(invEmptyBtn, invOpenGameBtn);
      invEmpty.append(invEmptyIcon, invEmptyText, invEmptyActs);
      var invFoot = el('div', 'inv-foot');
      var invRulesRow = el('div', 'inv-rules-row');
      var invRulesLine = el('span', 'inv-rules-line', invRuleLine());
      var invRulesWrap = el('div', 'inv-menu-wrap inv-rules-wrap');
      var invRulesBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-link'));
      invRulesBtn.type = 'button';
      invRulesBtn.setAttribute('aria-label', 'Edit smart-sell rules');
      invRulesBtn.setAttribute('aria-expanded', 'false');
      invRulesBtn.append(invIcon('pencil', 'sm'), el('span', 'inv-link-label', 'Edit'));
      var invRulesPop = el('div', 'inv-menu inv-rules-pop hide');
      invRulesPop.setAttribute('role', 'group');
      invRulesPop.setAttribute('aria-label', 'Smart-sell rule overrides');
      invRulesPop.id = 'inv-rules-pop';
      invRulesBtn.setAttribute('aria-controls', 'inv-rules-pop');
      invRulesPop.appendChild(invMenuCheck('Also allow Epic', false, function (on) { invSetRuleOverride('allowEpic', on); }));
      invRulesPop.appendChild(invMenuCheck('Allow Shiny', false, function (on) { invSetRuleOverride('allowShiny', on); }));
      invRulesPop.appendChild(invMenuCheck('Allow Shard fish', false, function (on) { invSetRuleOverride('allowShards', on); }));
      invRulesPop.appendChild(invMenuCheck('Keep best copy per species', true, function (on) { invSetRuleOverride('keepBest', on); }));
      invRulesPop.appendChild(el('div', 'inv-rules-note', INV_SHINY_KEEP_NOTE));
      invRulesWrap.append(invRulesBtn, invRulesPop);
      invRulesRow.append(invRulesLine, invRulesWrap);
      var invFootActs = el('div', 'inv-foot-acts');
      var invMoveBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act inv-primary'));
      invMoveBtn.type = 'button';
      var invMoveLabel = el('span', 'inv-btn-label', 'Move 0 to aquarium');
      invMoveBtn.append(invIcon('arrow_right_left', 'sm'), invMoveLabel);
      var invSellBtn = /** @type {HTMLButtonElement} */ (el('button', 'inv-act inv-sell'));
      invSellBtn.type = 'button';
      var invSellLabel = el('span', 'inv-btn-label', 'Sell 0 selected…');
      invSellBtn.append(invIcon('coins', 'sm'), invSellLabel);
      invFootActs.append(invMoveBtn, invSellBtn);
      var invHint = el('div', 'inv-hint hide');
      var invHintText = el('span', 'inv-hint-text', '');
      invHint.append(invIcon('info', 'sm'), invHintText);
      invFoot.append(invRulesRow, invFootActs, invHint);
      var invReviewHost = el('div', 'inv-review-host');
      var invControlsRow = el('div', 'inv-controls-row');
      invControlsRow.append(invSelRow, invListHead);
      invPanel.append(invHead, invSummary, invBanner, invSearchRow, invToolbar, invControlsRow, invList, invMore, invEmpty, invFoot);
      invSheet.append(invPanel, invReviewHost);
      Object.assign(ui, {
        invSheet: invSheet, invPanel: invPanel, invCloseBtn: invCloseBtn,
        invSummary: invSummary, invBanner: invBanner, invBannerText: invBannerText, invBannerClose: invBannerClose,
        invSearch: invSearch, invSearchClear: invSearchClear, invSearchField: invSearchField, invSearchIcon: invSearchIcon, invTabs: invTabs, invTabInv: invTabInv, invTabAq: invTabAq, invTabInvCount: invTabInvCount, invTabAqCount: invTabAqCount,
        invRarityBtn: invRarityBtn, invRarityLabel: invRarityLabel, invRarityMenu: invRarityMenu, invQualityBtn: invQualityBtn, invQualityLabel: invQualityLabel, invQualityMenu: invQualityMenu,
        invShinyBtn: invShinyBtn, invShardsBtn: invShardsBtn, invKeptBtn: invKeptBtn, invSortSel: invSortSel, invDirBtn: invDirBtn, invToolbarEnd: invToolbarEnd,
        invSmartBtn: invSmartBtn, invClearBtn: invClearBtn, invSelText: invSelText,
        invListHead: invListHead, invControlsRow: invControlsRow, invSelectWrap: invSelectWrap, invSelectVisible: invSelectVisible, invSelectLabel: invSelectLabel, invViewList: invViewList, invViewGrid: invViewGrid, invList: invList, invMore: invMore, invMoreLabel: invMoreLabel,
        invEmpty: invEmpty, invEmptyIcon: invEmptyIcon, invEmptyText: invEmptyText, invEmptyBtn: invEmptyBtn, invEmptyBtnIcon: invEmptyBtnIcon, invEmptyBtnLabel: invEmptyBtnLabel, invOpenGameBtn: invOpenGameBtn,
        invRulesLine: invRulesLine, invRulesBtn: invRulesBtn, invRulesPop: invRulesPop,
        invMoveBtn: invMoveBtn, invMoveLabel: invMoveLabel, invSellBtn: invSellBtn, invSellLabel: invSellLabel, invHint: invHint, invHintText: invHintText, invReviewHost: invReviewHost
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
      invViewList.addEventListener('click', function () { invSetLayout('list'); });
      invViewGrid.addEventListener('click', function () { invSetLayout('grid'); });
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
        var plan = invPlan();
        if (!plan) return;
        if (invState.view !== 'inventory') {
          invState.view = 'inventory';
          invPruneSelection();
        }
        var picks = invFilteredSmartPicks(plan);
        invSelection = {};
        for (var i = 0; i < picks.length; i++) invSelection[picks[i]] = true;
        invTouchSelection();
        invPruneSelection();
        if (picks.length) {
          invSetBanner('Selected ' + invCountText(picks.length) + ' smart-sell pick' + (picks.length === 1 ? '' : 's') +
            (invHasActiveFilters() ? ' from the current filters' : '') + '. ' + invSmartKeepNote(), 'success');
        } else {
          invSetBanner('No smart-sell picks match the current filters. ' + invSmartKeepNote(), 'warn');
        }
        invRender(true);
      });
      invClearBtn.addEventListener('click', function () {
        invSelection = {};
        invTouchSelection();
        invRender(false);
      });
      invSelectVisible.addEventListener('change', function () {
        var rows = invSelectablePageRows();
        if (invSelectVisible.checked) {
          for (var i = 0; i < rows.length; i++) invSelection[rows[i].key] = true;
        } else {
          for (var j = 0; j < rows.length; j++) delete invSelection[rows[j].key];
        }
        invTouchSelection();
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
      return invSheet;
    }

    return {
      buildRow: buildRow,
      buildSheet: buildSheet,
      open: invOpenSheet,
      close: invCloseSheet,
      state: invDebugState,
      onGuard: function (open) {
        var now = !!open;
        if (now !== invLastGameOpen) {
          invLastGameOpen = now;
          if (!now && !invSheetOpen) invRefreshCount();
        }
      },
      dispose: function () {
        if (invRefreshTimer) { clearInterval(invRefreshTimer); invRefreshTimer = null; }
        invCloseReview();
        invCloseProgress();
        invJobCancel = true;
        invSheetOpen = false;
        invAnalyzeMemo = {};
      }
    };
  }

  return { CSS: CSS, PAGE: PAGE, CAP: CAP, create: create };
});
