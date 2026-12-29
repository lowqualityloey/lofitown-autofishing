// @ts-check
/**
 * lofi.town autofish v3 — continuous cast -> reel -> dial loop.
 *
 * Inject this whole file in the page, then:
 *   __fish.start()                    run (Space presses the dial)
 *   __fish.start({ press: false })    observe only, never press the dial
 *   __fish.start({ pressWith: 'pointer' })  press the dial with a pointer click instead
 *   __fish.status() / __fish.report() / __fish.stop()
 *
 * WHY THIS IS SHAPED THE WAY IT IS (everything below was measured live, see AUTOFISH.md):
 *
 *  - The game used to draw the world and the UI on two canvases. It has since merged both into the
 *    Pixi/WebGL renderer canvas: the old "UI layer" canvas is completely empty, and the prompt and
 *    the dial are painted into the renderer. Which canvas holds pixels is discovered at runtime
 *    (surfaces()/adoptSurface()), never assumed.
 *  - A WebGL buffer is cleared before each render, so a sample taken from requestAnimationFrame
 *    reads blank even when the screen is full. Detection therefore runs from a wrapper around the
 *    renderer's `render()`, immediately after the game has drawn (installPostRender()). rAF keeps
 *    the frame clock and the stall watchdog, and samples only when no Pixi renderer is reachable.
 *  - Scene-graph hit areas are unreliable — every node reports eventMode 'passive' with an
 *    empty _events map — yet synthetic pointer events dispatched on the canvas do reach the
 *    game. So the bubbles are located in pixels, not in the scene graph.
 *  - CAST! and REEL! are the same white bubble in the same place with different text, so
 *    the loop does not need to tell them apart: press any bubble that appears.
 *
 * Measured geometry at a 1620x1031 viewport (dpr 1):
 *   bubble     white 108x50, centred (810, 358)
 *   dial       centred (813, 407), outer radius ~91
 *   rim        light grey, saturation <= 22, luminance 158..246, alpha > 60
 *   pin        orange rgb(229,118,83), fixed at 0 deg = 12 oclock
 *   disc       base rgb(142,138,111) / wedge rgb(182,188,132), wedge 45-65 degrees
 *   rotation   ~125-140 deg/s
 *
 * Timing: the press is dispatched by a timer aimed at the moment the pin crosses the wedge,
 * not by the frame that happens to see it - at 746 deg/s the whole +/-6 deg window is 16 ms,
 * i.e. exactly one frame. Spin rate is a least-squares fit over the last ~200 ms of distinct
 * frames (unwrapped, no deadband, no 600 deg/s clamp). The acceptance window is the measured
 * arc minus a margin unless opts.trigger === 'angle'. Presses go through the pointer path,
 * the one proven to reach the game; 'space' stays available for A/B tests.
 */
(() => {
  if (window.__fish && window.__fish.stop) { try { window.__fish.stop(); } catch (e) {} }

  /**
   * build-userscript.js replaces 'dev' with package.json's version, so the header, __fish.version
   * and the panel cannot disagree. Served unbundled (the bookmarklet path) it stays 'dev', which is
   * the honest answer: that copy has no build step to stamp it.
   * @type {FishCore}
   */
  const F = { version: 'dev' };
  const now = () => performance.now();
  const PIP_MIN_FPS = 15;
  const PIP_FPS_WINDOW_MS = 5000;
  function pipWindow() {
    try {
      const dp = /** @type {any} */ (window).documentPictureInPicture;
      const w = dp && dp.window;
      return w && !w.closed ? w : null;
    } catch (e) { return null; }
  }
  function pipActive() { return !!pipWindow(); }
  function realVisible() {
    return typeof document === 'undefined' || document.visibilityState === 'visible';
  }
  function fishingVisible() {
    return realVisible() || (pipActive() && !F.pipSlow && !F.stalled);
  }
  const { doctor, wilson, runSummary, pressAcceptSummary, predictionSummary, pressVerdictReport, resultMissingDue, gameResultLock, gameStuckState, inPlaceUnlockVerified, createResultMissing } = /** @type {any} */ (window.AutoFishDiagnostics);
  const detectorHealthApi = /** @type {any} */ (window.AutoFishDetectorHealth) || {};
  const {
    SPECIES, TIER_ORDER, LOG_KEY, LOG_PREFIX, tidyName, normTier, parseWeightKg, splitVariant,
    speciesInfo, describeCatch, logDay, emptyLog, addToLog, trimLog, logSummary, unknownWorklist,
    speciesCompletion, speciesCompletionFromNames, csvCell, logCsv, DIAL_KEY,
    dialGeoFit, sameDial, createDialMemory, createLedger,
  } = /** @type {any} */ (window.AutoFishLedger);
  const {
    cssPoint, flipRows, glRowY, readScaleFor, detectorRead, promptBox, seatPromptBox, floodComponents, glyphMetrics,
    textSince, parseCard, READBACK_RETRY_MS, createReadbackState, readbackBegin, readbackOk,
    readbackFail, readbackStatus,
  } = /** @type {any} */ (window.AutoFishVision);
  const {
    wrap180, deltaOmega, fitOmega, planPress, sweepBias, omegaBand, widthBand, cardShapeOk,
    isCardSettled, isCardFramePlausible, cardInkMetrics, innerCardBox, cardFrameSteady, stripCardScrim, stripCardSpecks, padCardBox, fitCardAspect, captureCropTouchesEdge, newTriangle, pressOutcome, castRecovery, perfRates, fitStable,
    firstPressGate, firstPressBudget, firstPressCanMature, markFirstPressForced, rearmReady,
    dialFallbackWait, dialGhost, dialStalled, ghostBlocked, spinAlive, lossDiagnostics,
  } = /** @type {any} */ (window.AutoFishTiming);
  const {
    cancelPend: loopCancelPend, stepFrame,
  } = /** @type {any} */ (window.AutoFishLoop);
  const AutoFishGift = /** @type {any} */ (window.AutoFishGift) || {};
  const {
    classifyPrompt: classifyGiftPrompt, classifyBoxArt, giftArtBands, clampBand, isGiftShaped, sameCandidate, readGiftDialog, planGiftClear,
  } = AutoFishGift;
  const { loadDialMemory, saveDialMemory } = createDialMemory(window, () => {
    const c = uiCssSize();
    return c ? { width: c.w, height: c.h } : uiCanvas;
  });
  const ledgerStore = createLedger(window);
  const { loadLedger, saveLedger, logProfiles, logKey } = ledgerStore;
  const gameJournalReader = /** @type {any} */ (window.AutoFishGameJournal) &&
    typeof /** @type {any} */ (window.AutoFishGameJournal).createReader === 'function'
    ? /** @type {any} */ (window.AutoFishGameJournal).createReader(window, document)
    : { read: function () { return null; } };
  let logProfile = 'default';
  const _resultMissing = createResultMissing(F, function (msg, extra) { L(msg, extra); });
  const clearResultMissing = _resultMissing.clear;
  const markResultMissing = _resultMissing.mark;

  /* ---- performance probe -------------------------------------------------
   * Zen/Gecko pays far more for a canvas readback than Chromium does, and the only honest way to
   * tune that is to measure it on the machine that hurts. __fish.perf() reports frame gaps and the
   * average cost of each detector, so a change can be justified by numbers rather than a guess.
   */
  /** @type {FishPerf} */
  const perf = { gaps: [], gapsRev: 0, n: 0, last: 0, startedAt: 0, stoppedAt: 0, snap: 0, snapN: 0, bubble: 0, bubbleN: 0, bubbleFinds: 0, bubbleSnapCalls: 0, bubbleBandHits: 0, bubbleBandMisses: 0, bubbleRotations: 0, bubbleCastHits: 0, bubbleReelHits: 0, bubbleBoxHits: 0, bubbleAltHits: 0, bubbleAnywhereHits: 0, bubbleMisses: 0, bubbleFallbackGated: 0, bubbleThrottleExits: 0, bubblePixelReuse: 0, bubbleAltProbes: 0, bubbleAltDense: 0, bubbleGateHits: 0, bubbleBoxMisses: 0, lock: 0, lockN: 0, sample: 0, sampleN: 0, card: 0, cardN: 0, readN: 0, readGL: 0, read2d: 0, readMB: 0, allocMB: 0, snapGL: 0, snap2d: 0, snapCache: 0, snapReal: 0, snapPhaseN: 0, snapDraw: 0, snapUp: 0, snapRead: 0, snapCmp: 0, ltN: 0, ltMax: 0, ltRing: [], lockMemo: 0, lockMemoN: 0, lockMemoSkipped: 0, lockMemoCold: 0, lockGrab: 0, lockMask: 0, lockScan: 0, lockRefine: 0 };
  /* lockDial is one timer around five different kinds of work - a remembered circle, a GPU readback,
   * a rim mask, a 4,950-circle scan and the 40-sample refinement - and the sum of the parts that had
   * been measured separately (readback 7-9 ms, mask 0.38 ms, coarse scan 0.75 ms) did not reach the
   * 35-44 ms a call the live probe reported. These five phases split the call itself so the missing
   * time names itself instead of being inferred. */
  /** How often the remembered circle may cost a readback. 500 ms still answers a stale hint well
   *  inside a reel (the dial persists across presses) at a third of the old read count. */
  /**
   * Long tasks, counted from outside the loop.
   *
   * The bot can see its own detector cost but not a stall it did not cause - and a 250 ms block
   * inside render() looks exactly like a 250 ms block from anywhere else. PerformanceObserver is
   * the cheapest honest witness: no readback, no timer, no allocation per entry beyond the ring.
   * 3.9.11's once-a-second stall was invisible for a day because nothing counted this.
   */
  /** @type {PerformanceObserver | null} */
  let ltObs = null;
  function watchLongTasks() {
    if (ltObs || typeof PerformanceObserver === 'undefined') return;
    try {
      ltObs = new PerformanceObserver(function (list) {
        const at = now();
        const entries = list.getEntries();
        for (const e of entries) {
          perf.ltN++;
          if (e.duration > perf.ltMax) perf.ltMax = e.duration;
          perf.ltRing.push({ t: at, ms: e.duration });
          if (perf.ltRing.length > 24) perf.ltRing.shift();
        }
      });
      ltObs.observe({ entryTypes: ['longtask'] });
    } catch (e) { ltObs = null; }
  }

  const MEMO_EVERY_MS = 500;
  /** The remembered circle can only help while a dial is actually on screen: it caches the last
   *  circle, and between dials there is nothing at that spot to verify. So an attempt also needs a
   *  dial to have been locked inside this window - a readback that can only fail is pure cost. */
  const MEMO_RECENT_MS = 2000;
  function resetPerf() {
    perf.gaps.length = 0; perf.gapsRev = (perf.gapsRev || 0) + 1; perf.n = 0; perf.last = 0; perf.startedAt = now(); perf.stoppedAt = 0;
    perf.snap = 0; perf.snapN = 0; perf.bubble = 0; perf.bubbleN = 0;
    perf.bubbleFinds = 0; perf.bubbleSnapCalls = 0; perf.bubbleBandHits = 0; perf.bubbleBandMisses = 0; perf.bubbleRotations = 0;
    perf.bubbleCastHits = 0; perf.bubbleReelHits = 0; perf.bubbleBoxHits = 0; perf.bubbleAltHits = 0; perf.bubbleAnywhereHits = 0; perf.bubbleMisses = 0; perf.bubbleFallbackGated = 0;
    perf.bubbleThrottleExits = 0; perf.bubblePixelReuse = 0; perf.bubbleAltProbes = 0; perf.bubbleAltDense = 0; perf.bubbleGateHits = 0; perf.bubbleBoxMisses = 0;
    F.bubblePixelMissAt = 0;
    perf.lock = 0; perf.lockN = 0; perf.sample = 0; perf.sampleN = 0;
    perf.card = 0; perf.cardN = 0;
    perf.readN = 0; perf.readGL = 0; perf.read2d = 0; perf.readMB = 0; perf.allocMB = 0;
    perf.snapGL = 0; perf.snap2d = 0; perf.snapCache = 0; perf.snapReal = 0;
    perf.ltN = 0; perf.ltMax = 0; perf.ltRing.length = 0;
    perf.lockMemo = 0; perf.lockMemoN = 0; perf.lockMemoSkipped = 0; perf.lockMemoCold = 0; perf.lockGrab = 0; perf.lockMask = 0; perf.lockScan = 0; perf.lockRefine = 0;
  }

  /* ---- detector health counters ---------------------------------------
   * Fixed scalars, never per-frame arrays. They explain a detector failure after it happens and
   * are read only by F.detectorHealth()/the panel; none of them feeds a detector predicate.
   */
  function emptyDetectorStats() {
    return {
      prompt: { hits: 0, confirmed: 0, refused: 0, glyphRefused: 0, tagBlocked: 0, lastPath: null },
      dial: { attempts: 0, hits: 0, memoHits: 0, samples: 0, invalid: 0, lastInvalid: null, anywhereTries: 0, anywhereFails: 0,
        lastR: /** @type {number | null} */ (null), lastAt: /** @type {number | null} */ (null),
        lastFailAt: /** @type {number | null} */ (null) },
      card: { checks: 0, gateHits: 0, boxHits: 0, shapeHits: 0, parseFails: 0, parseFailStreak: 0, lastParseWhy: null, textFallbacks: 0 },
    };
  }
  let detectorStats = emptyDetectorStats();
  /** @type {any} */
  let lastCalibration = null;
  /** @type {any} */
  let calibrationBaseline = null;
  function resetDetectorStats() {
    detectorStats = emptyDetectorStats();
    lastCalibration = null;
    calibrationBaseline = null;
  }
  function notePromptSighting(b) {
    if (!b) return;
    const s = detectorStats.prompt;
    s.hits++;
    s.lastPath = b.alt ? 'alt' : (b.via || 'box');
  }
  function noteDialInvalid(reason) {
    const s = detectorStats.dial;
    s.invalid++;
    s.lastInvalid = reason || 'invalid';
  }
  /**
   * A real dial lock makes every earlier recovery failure history. Without this reset the health
   * report kept a cumulative `dial-recovery-failed` after a successful lock, which made a healthy
   * run look broken and hid the current failure.
   */
  function noteDialHit(geo, at) {
    const s = detectorStats.dial;
    s.hits++;
    s.anywhereTries = 0;
    s.anywhereFails = 0;
    s.lastInvalid = null;
    s.lastFailAt = null;
    s.lastR = geo && geo.R > 0 ? Math.round(geo.R) : null;
    s.lastAt = finiteNumber(at) ? Math.round(at) : null;
  }
  /** @param {any} n */
  function finiteNumber(n) {
    return typeof n === 'number' && isFinite(n);
  }

  /* ---- timing core -----------------------------------------------------
   * Pure functions, no DOM and no state. tests/timing.test.js extracts this block by its
   * sentinels and runs it under node, so the maths is tested once and shipped once.
   */
  /* Timing math lives in src/timing.js (AutoFishTiming). */

  /* refreshLossDiagnostic lives in src/loop.js (AutoFishLoop). */

  /* ---- doctor ----------------------------------------------------------
   * One verdict about why fishing is or is not happening, from state the bot already collects:
   * no DOM, no timers, no reads. tests/doctor.test.js feeds it the states this project has actually
   * been in, so the classes that each cost a live debugging session are named instead of inferred.
   */

  /* ---- run statistics --------------------------------------------------
   * The numbers a long session has to produce: a catch rate with an interval, the press acceptance,
   * and the per-band split. Pure, so tests can check them against intervals this repo has already
   * published instead of trusting the arithmetic that quotes them.
   */

  /* ---- coordinate frame ------------------------------------------------
   * Detector geometry is CSS pixels with dpr-1 semantics since 3.9.97: one scale conversion
   * happens at the read boundary, so every box the detectors compute is CSS. Capture rectangles
   * and trophy crops are the exception and stay in backing-store pixels; cssPoint maps those at
   * the DOM boundary. Everything the DOM itself does - elementFromPoint, PointerEvent, the panel's
   * exclusion rect - is CSS.
   */
  /* cssPoint lives in src/vision.js (AutoFishVision). */

  /* ---- dial memory ------------------------------------------------------
   * The reel widget sits in one place for a whole session, so its circle is worth remembering: a
   * fresh start has no prompt to learn it from, and the old seed was a literal point measured at
   * one viewport. It is stored with the CSS surface size it was measured at; the detector reads
   * are CSS-space, so a dpr change does not invalidate the memory.
   */

  /* ---- catch log --------------------------------------------------------
   * A durable, server-free record of every parsed catch. The data helpers in the block below are
   * pure (no DOM, no storage), so tests/catchlog.test.js pulls them out under node; the browser
   * storage calls sit underneath.
   *
   * Why a catalogue: the catch card prints a rarity word only for non-common fish, so commons
   * arrive blank. The game ships its own fish table (name, tier, weight range, gold), extracted
   * by scripts/gen-catalogue.js - a lookup, never a pixel guess.
   */

  /* ------------------------------------------------------------- log ----- */
  F.events = [];
  function L(msg, extra) {
    F.events.push(Object.assign({ t: Math.round(now()), msg }, extra || {}));
    if (F.events.length > 600) F.events.shift();
  }

  /* -------------------------------------------------------- surfaces ----- */
  /** @type {HTMLCanvasElement | null} */
  let uiCanvas = null;
  /** @type {HTMLCanvasElement | null} */
  let gameCanvas = null;
  /** @type {HTMLCanvasElement | null} */
  let inkBuf = null;
  /** @type {CanvasRenderingContext2D | null} */
  let inkCtx = null;
  let uiBlank = 0, uiAdopted = false, uiCheckAt = 0;
  function surfaces() {
    const cans = [...document.querySelectorAll('canvas')];
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    const renderer = app && app.renderer && app.renderer.canvas;
    // The overlay is the pointer-events-none canvas; the renderer is the world. Prefer the DOM
    // marker so a resize cannot leave us reading the world as if it were the prompt layer.
    const overlay = cans.find((c) => c !== renderer && c.parentElement &&
      String(c.parentElement.className || '').indexOf('pointer-events-none') !== -1);
    gameCanvas = renderer || cans.find((c) => c !== overlay) || cans[0];
    uiCanvas = overlay || cans.find((c) => c !== gameCanvas) || cans[1] || cans[0];
  }

  /**
   * Does this canvas draw anything, and how full is it? A 16x16 downscale answers both.
   *
   * Density is what separates the two layers: the world canvas is essentially full (measured live
   * 2026-11-02: 967,959 of 968,059 pixels painted) while the UI overlay is sparse (6,498, mostly
   * the prompt bubble). "Has ink" alone cannot tell them apart, and that is how the bot ended up
   * reading the world layer and reporting zero bubbles while a REEL! prompt was on screen.
   */
  function inkStats(c) {
    if (!c || !c.width || !c.isConnected) return { ink: false, density: 0 };
    if (!inkBuf) {
      inkBuf = document.createElement('canvas');
      inkBuf.width = 16; inkBuf.height = 16;
      inkCtx = inkBuf.getContext('2d', { willReadFrequently: true });
    }
    if (!inkCtx) return { ink: false, density: 0 };
    inkCtx.clearRect(0, 0, 16, 16);
    try { inkCtx.drawImage(c, 0, 0, 16, 16); } catch (e) { return { ink: false, density: 0 }; }
    const d = inkCtx.getImageData(0, 0, 16, 16).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return { ink: n > 0, density: n / 256 };
  }

  /**
   * The game used to paint the world on the renderer canvas and the prompts on a second 2D layer.
   * A game update can merge both into the renderer and leave an empty second canvas on top; the bot
   * then reads a fully transparent surface and sees no bubble at all. Measured live 2026-11-02: the
   * renderer canvas had 965,753 painted pixels, the second canvas had 0, and the status read
   * 0 bubbles while a CAST prompt was on screen. Adopt the candidate that actually has pixels, and
   * give the old layer back if the game ever starts drawing on it again.
   */
  let probingSurface = false;
  function adoptSurface() {
    // A blank current surface is not evidence that the layer moved: the sparse overlay is
    // legitimately blank between prompts. Ask the other canvas for a prompt, twice at the same
    // spot, before handing the read surface to the renderer. This is the same evidence rule used
    // by probeOtherSurface; the old blank-count swap was the reason a fullscreen resize could
    // leave the bot reading the world and mistaking cream ground for a catch card.
    if (probingSurface) return false;
    probingSurface = true;
    /** @type {any} */
    let found = null;
    try { found = probeOtherSurface(true); } finally { probingSurface = false; }
    return !!found;
  }

  /** The UI canvas read blank for several scans: if the other candidate has ink, the UI moved. */
  /**
   * Look for a prompt on the canvas the bot is NOT reading, and keep it if that is where the UI is.
   *
   * The game has shipped the prompt layer both merged into the renderer (2026-11-02: renderer 965k
   * painted, second canvas empty) and split onto its own sparse canvas (later the same day: world
   * 968k, overlay 6.5k). A surface pick can be right at load and wrong an hour later, so a miss is
   * not evidence of "no prompt" until the other canvas has been asked too.
   *
   * allowDense is only for adoptSurface(), after the current surface has already read blank for
   * four scans. The ordinary fallback still rejects a dense world canvas.
   */
  function probeOtherSurface(allowDense) {
    const cans = [...document.querySelectorAll('canvas')];
    const alt = cans.find((c) => c !== uiCanvas && c.isConnected && c.width);
    if (!alt) return null;
    perf.bubbleAltProbes = (perf.bubbleAltProbes || 0) + 1;
    // Never search or adopt a dense world layer through the ordinary fallback: the world canvas is
    // always full, so the old post-hit check only paid for a full snapshot + box readback on every
    // probe before throwing the result away. The blank-current-surface path may pass allowDense,
    // but only after the prompt was found twice at the same spot.
    if (!allowDense && inkStats(alt).density >= 0.5) { perf.bubbleAltDense = (perf.bubbleAltDense || 0) + 1; F.altHit = null; return null; }
    const cur = uiCanvas;
    uiCanvas = alt; snapAt = 0;
    /** @type {any} */
    let found = null;
    try { if (snapshot() && bubbleGate()) found = bubbleInBox(); } catch (e) { found = null; }
    uiCanvas = cur; snapAt = 0;
    if (!found) { F.altHit = null; return null; }
    found.alt = true;
    // Two hits at the same spot before believing it. One white blob on the wrong surface is not a
    // prompt, and flipping on a single hit made the surface flap every few seconds (measured live
    // 2026-11-02: 11 'ui layer moved' in a 219-event buffer).
    const prev = F.altHit;
    const same = prev && Math.abs(prev.x - found.cx) <= 12 && Math.abs(prev.y - found.cy) <= 12 &&
      now() - prev.at < 2000;
    F.altHit = { x: found.cx, y: found.cy, at: now() };
    if (!same) return null;
    gameCanvas = cur;
    uiCanvas = alt;
    uiAdopted = true;
    uiCheckAt = now();
    snapAt = 0;
    F.altHit = null;
    L('ui layer moved', { surface: 'the other canvas', cx: found.cx, cy: found.cy });
    return found;
  }

  function checkSurface() {
    if (uiAdopted && now() - uiCheckAt > 5000) {
      uiCheckAt = now();
      // Only hand it back to something overlay-shaped. The renderer canvas is the world and is
      // always full, so a bare "has ink" test flipped the bot onto it five seconds after every
      // adoption and left it blind for the rest of the session.
      const other = inkStats(gameCanvas);
      if (other.ink && other.density < 0.5) {
        const old = uiCanvas;
        uiCanvas = gameCanvas;
        gameCanvas = old;
        uiAdopted = false;
        snapAt = 0;
        L('ui layer moved', { surface: 'second canvas' });
        return true;
      }
    }
    if (uiBlank > 3) { uiBlank = 0; return adoptSurface(); }
    return false;
  }

  /** A window resize or fullscreen transition can replace the surface underneath us. Re-resolve it
   * instead of carrying a cached world canvas into the next scan. */
  function resetSurface() {
    invalidateReadFrame();
    surfaces();
    uiAdopted = false; uiCheckAt = 0; uiBlank = 0; F.altHit = null; snapAt = 0;
    F.lastBubble = null; F.lastBubbleAt = 0; F.bubblePixelMissAt = 0; F.lastCardRect = null;
    F.cardCheckAt = 0; F.cardScan = 0; F.lastCard = 0; F.cardWait = null; resetTrophyWait();
    if (F.gift) { F.gift.lastDomAt = 0; F.gift.lastDialog = null; }
    F.geo = null; F.bad = 0; F.pressesThisDial = 0; F.lastLockAt = 0;
    const css = uiCssSize();
    const cw = (css && css.w) || window.innerWidth;
    const ch = (css && css.h) || window.innerHeight;
    F.hint = { x: Math.round(cw / 2), y: Math.round(ch * 0.42) };
    L('surface resized', { w: cw, h: ch });
  }
  /** @type {(() => void) | null} */
  let surfaceWatch = null;
  function watchSurfaces() {
    if (surfaceWatch) return;
    surfaceWatch = function () { if (F.running) resetSurface(); };
    window.addEventListener('resize', surfaceWatch);
    document.addEventListener('fullscreenchange', surfaceWatch);
  }
  function unwatchSurfaces() {
    if (!surfaceWatch) return;
    window.removeEventListener('resize', surfaceWatch);
    document.removeEventListener('fullscreenchange', surfaceWatch);
    surfaceWatch = null;
  }

  function dataHasInk(d) {
    // every seventh pixel: a prompt is thousands of pixels, an empty layer is none
    for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 0) return true;
    return false;
  }

  /** Last frame read (live uiFrame() or cached readUIFrame()), reused by display reports. */
  /** @type {{ left: number, top: number, w: number, h: number, cw: number, ch: number } | null} */
  let uiFrameCache = null;
  let uiFrameCacheAt = -Infinity;
  /** The UI canvas's CSS box, so a canvas pixel can become a CSS pixel at the DOM boundary. */
  function uiFrame() {
    if (!uiCanvas || !uiCanvas.width || !uiCanvas.getBoundingClientRect) return null;
    const r = uiCanvas.getBoundingClientRect();
    const f = { left: r.left, top: r.top, w: r.width, h: r.height, cw: uiCanvas.width, ch: uiCanvas.height };
    uiFrameCache = f; uiFrameCacheAt = now();
    return f;
  }
  /**
   * Detector frame cache. readUI runs through uiCssSize() several times a second, and calling
   * getBoundingClientRect() there forced a style/layout read on every grab (0.25-0.28 ms per
   * lockDial call, ~10 ms/s overall in the 2026-12-21 profiles). The canvas CSS size only changes
   * on a viewport, fullscreen or canvas resize, so cache the box and invalidate on those events,
   * a ResizeObserver on the canvas, and on use when the canvas or backing store changes.
   */
  /** @type {{ canvas: HTMLCanvasElement, left: number, top: number, w: number, h: number, cw: number, ch: number } | null} */
  let readFrame = null;
  /** @type {any} */
  let readFrameObs = null;
  /** @type {HTMLCanvasElement | null} */
  let readFrameObserved = null;
  let readFrameWatched = false;
  function invalidateReadFrame() { readFrame = null; }
  function watchReadFrameResize() {
    if (readFrameWatched) return;
    readFrameWatched = true;
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('resize', invalidateReadFrame);
      if (window.visualViewport && window.visualViewport.addEventListener) {
        window.visualViewport.addEventListener('resize', invalidateReadFrame);
      }
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('fullscreenchange', invalidateReadFrame);
    }
  }
  function observeReadFrame(canvas) {
    if (readFrameObserved === canvas) return;
    readFrameObserved = canvas;
    if (readFrameObs) { try { readFrameObs.disconnect(); } catch (e) {} }
    if (typeof ResizeObserver !== 'function' || !canvas) return;
    if (!readFrameObs) {
      try { readFrameObs = new ResizeObserver(invalidateReadFrame); } catch (e) { readFrameObs = null; return; }
    }
    try { readFrameObs.observe(canvas, { box: 'border-box' }); }
    catch (e) { try { readFrameObs.observe(canvas); } catch (e2) {} }
  }
  /** The cached UI canvas frame for detector reads; uiFrame() stays live at DOM boundaries. */
  function readUIFrame() {
    if (!uiCanvas || !uiCanvas.width || !uiCanvas.getBoundingClientRect) { readFrame = null; return null; }
    watchReadFrameResize();
    const f = readFrame;
    if (f && f.canvas === uiCanvas && f.cw === uiCanvas.width && f.ch === uiCanvas.height &&
        uiCanvas.isConnected !== false) return f;
    const r = uiCanvas.getBoundingClientRect();
    const next = { canvas: uiCanvas, left: r.left, top: r.top, w: r.width, h: r.height, cw: uiCanvas.width, ch: uiCanvas.height };
    readFrame = next; uiFrameCache = next; uiFrameCacheAt = now();
    observeReadFrame(uiCanvas);
    return next;
  }
  /** Backing-store ratio from one frame read: the live canvas ratio, else devicePixelRatio. */
  function dprForFrame(f) {
    if (f && f.w > 0 && f.cw > 0) {
      const s = f.cw / f.w;
      if (isFinite(s) && s > 0) return Math.max(0.5, Math.min(4, s));
    }
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
    return isFinite(dpr) && dpr > 0 ? Math.max(0.5, Math.min(4, dpr)) : 1;
  }

  /**
   * The one detector coordinate space: CSS pixels, with the live backing-store ratio carried only so
   * a read can map its source rectangle. Every detector box is computed against this size; capture
   * keeps using `uiCanvas.width/height` and `cardBox()` in device space.
   */
  /** @type {{ w: number, h: number, sx: number, sy: number } | null} */
  let uiCssCache = null;
  let uiCssCacheAt = -Infinity;
  function uiCssSize() {
    const f = readUIFrame();
    const dpr = dprForFrame(f);
    /** @type {{ w: number, h: number, sx: number, sy: number } | null} */
    let size = null;
    if (f && f.w > 0 && f.h > 0 && f.cw > 0 && f.ch > 0) {
      const r = detectorRead(f.w, f.h, dpr);
      size = { w: r.w, h: r.h, sx: f.cw / f.w, sy: f.ch / f.h };
    } else if (uiCanvas && uiCanvas.width && uiCanvas.height) {
      const r = detectorRead(uiCanvas.width / dpr, uiCanvas.height / dpr, dpr);
      size = { w: r.w, h: r.h, sx: dpr, sy: dpr };
    }
    if (size) { uiCssCache = size; uiCssCacheAt = now(); }
    return size;
  }
  /** Display-only CSS size: reuse the last detector read while it is under 1.5 s old, so a panel
   * paint never forces a synchronous layout just to print the detector width and readback path. */
  function uiCssSizeForReport() {
    if (uiCssCache && now() - uiCssCacheAt <= 1500) return uiCssCache;
    return uiCssSize();
  }

  /* --------------------------------------------------------- readback ----- */
  /* flipRows and glRowY live in src/vision.js (AutoFishVision). */

  /** @type {HTMLCanvasElement | null} */
  let glCanvasRef = null;
  /** @type {any} */
  let glCtx = null;
  /** @type {Uint8Array | null} */
  let glBuf = null;
  /** @type {Uint8Array | null} */
  let glRow = null;
  /** One health state for the full-resolution surface; reset when the canvas changes. */
  let glHealth = createReadbackState();
  /** The CSS-scale blit has its own health: a WebGL1 surface has no blit but still reads full-size. */
  let scaledHealth = createReadbackState();

  /**
   * The WebGL context that owns this canvas, or null for a 2D layer. Cached per canvas: a 2D
   * surface must not pay a failed getContext probe on every read. A transient failure cools the
   * path down instead of caching null forever; only an initial no-webgl answer is permanent.
   */
  function webglFor(c) {
    if (c !== glCanvasRef) {
      glCanvasRef = c; glCtx = null; glHealth = createReadbackState(); scaledHealth = createReadbackState();
    }
    if (!c) return null;
    if (glCtx) return glCtx;
    if (!readbackBegin(glHealth, now())) return null;
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    let g = app && app.renderer && app.renderer.gl;
    if (!g || g.canvas !== c) {
      // A context already created under another type answers null here. That is the 2D answer.
      try { g = c.getContext('webgl2'); } catch (e) { g = null; }
      if (!g) { try { g = c.getContext('webgl'); } catch (e) { g = null; } }
    }
    glCtx = g && g.canvas === c && typeof g.readPixels === 'function' ? g : null;
    if (!glCtx) {
      // A surface that has never produced a context is a 2D canvas, not a transient failure:
      // probing it again every read was the bug this cache exists to avoid. A context that
      // worked before and is missing now gets the bounded retry instead.
      readbackFail(glHealth, now(), glHealth.ever ? 'no-context' : 'no-webgl', { permanent: !glHealth.ever });
    }
    return glCtx;
  }

  /** @type {HTMLCanvasElement | null} */
  let ubuf = null;
  /** @type {CanvasRenderingContext2D | null} */
  let uctx = null;
  /**
   * The allocating 2D read: copy one source rectangle into the reusable buffer at the target size.
   * The device read passes sx=sy=1; the CSS detector read passes the backing-store ratio. Keeping
   * allocation, clearing, copy and accounting here stops those two paths from drifting apart.
   */
  function readUICopy(x, y, w, h, sx, sy) {
    if (!ubuf) {
      ubuf = document.createElement('canvas');
      ubuf.width = 520; ubuf.height = 520;
      uctx = ubuf.getContext('2d', { willReadFrequently: true });
    }
    if (!uctx || !uiCanvas) return null;
    if (ubuf.width < w || ubuf.height < h) {
      ubuf.width = Math.max(ubuf.width, w);
      ubuf.height = Math.max(ubuf.height, h);
    }
    uctx.clearRect(0, 0, w, h);
    try { uctx.drawImage(uiCanvas, x * sx, y * sy, w * sx, h * sy, 0, 0, w, h); } catch (e) { return null; }
    perf.readN++; perf.read2d++;
    perf.readMB += (w * h * 4) / 1048576;
    perf.allocMB += (w * h * 4) / 1048576;
    return { d: uctx.getImageData(0, 0, w, h).data, w, h, x, y };
  }

  /** Device-space 2D read: capture and the dpr-1 fallback. */
  function readUI2d(x, y, w, h) { return readUICopy(x, y, w, h, 1, 1); }

  /** One reusable GPU target for a CSS-size blit. 1024 covers every detector box. */
  /** @type {any} */
  let blitGl = null, blitTex = null, blitFbo = null;
  let blitOff = false;
  const BLIT_MAX = 1024;
  function blitFboFor(gl) {
    if (blitGl === gl && blitFbo) return blitFbo;
    blitGl = gl; blitTex = null; blitFbo = null; blitOff = false;
    let prevTex = null, prevRead = null, prevDraw = null;
    try {
      prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
      prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      prevDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      blitTex = gl.createTexture();
      blitFbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, blitTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, BLIT_MAX, BLIT_MAX, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, blitFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blitTex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (!ok) { blitOff = true; return null; }
      return blitFbo;
    } catch (e) {
      blitOff = true;
      return null;
    } finally {
      // The game owns this context: put back both bindings a caller could rely on.
      try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead); } catch (e) {}
      try { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevDraw); } catch (e) {}
      try { gl.bindTexture(gl.TEXTURE_2D, prevTex); } catch (e) {}
    }
  }

  /**
   * A dpr>1 read downscaled on the GPU by blitFramebuffer, then read at CSS size. WebGL1 has no
   * blit; that path falls through to the 2D copy. The FBO is allocated once and reused, so a steady
   * session allocates no pixel buffer per read beyond the existing `glBuf` growth.
   */
  function readUIScaledGl(gl, x, y, w, h, sx, sy) {
    if (!gl || blitOff || typeof gl.blitFramebuffer !== 'function' || !gl.READ_FRAMEBUFFER) return null;
    if (!readbackBegin(scaledHealth, now())) return null;
    if (w > BLIT_MAX || h > BLIT_MAX) return null;
    if (!blitFboFor(gl)) return null;
    const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight;
    const sx0 = Math.round(x * sx), sy0 = Math.round(y * sy);
    const sw = Math.round(w * sx), sh = Math.round(h * sy);
    if (sx0 < 0 || sy0 < 0 || sw <= 0 || sh <= 0 || sx0 + sw > bw || sy0 + sh > bh) return null;
    const n = w * h * 4;
    if (!glBuf || glBuf.length < n) { glBuf = new Uint8Array(n); perf.allocMB += n / 1048576; }
    if (!glRow || glRow.length < w * 4) glRow = new Uint8Array(w * 4);
    const d = glBuf;
    let prevRead = null, prevDraw = null, ok = false;
    let scissorWas = false, scissorBox = null;
    try {
      prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      prevDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      // A game can leave a scissor enabled; a blit would then copy only that clip. Save and clear it
      // for the copy, then restore the game's exact box.
      scissorWas = !!gl.isEnabled(gl.SCISSOR_TEST);
      if (scissorWas) {
        scissorBox = gl.getParameter(gl.SCISSOR_BOX);
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, blitFbo);
      gl.blitFramebuffer(sx0, bh - (sy0 + sh), sx0 + sw, bh - sy0, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, blitFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      d.fill(0, 0, n);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
      ok = gl.getError() === gl.NO_ERROR;
    } catch (e) { ok = false; }
    finally {
      if (scissorWas) {
        try {
          if (scissorBox) gl.scissor(scissorBox[0], scissorBox[1], scissorBox[2], scissorBox[3]);
          gl.enable(gl.SCISSOR_TEST);
        } catch (e) {}
      }
      try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead); } catch (e) {}
      try { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevDraw); } catch (e) {}
    }
    if (!ok) return null;
    flipRows(d, w, h, glRow);
    perf.readN++; perf.readGL++;
    perf.readMB += n / 1048576;
    return { d, w, h, x, y };
  }

  /**
   * A CSS-space read for dpr>1. The source rectangle is mapped once from CSS to the backing store
   * and the copy is made at CSS size, so the detector buffer has exactly the dpr-1 semantics its
   * thresholds were calibrated against. At dpr 1 this function is never used: the direct GL read
   * (or its existing 2D fallback) is byte-for-byte the old path.
   */
  function readUIDetector2d(x, y, w, h, sx, sy) { return readUICopy(x, y, w, h, sx, sy); }

  /**
   * The allocation-free read. Measured live 2026-11-02 in BrowserOS neo: 121 getImageData calls
   * in 5 s allocated 40.4 MB, the JS heap climbed ~12 MB/s, and a major collection froze the
   * page for ~250 ms about once a second. readPixels writes into a buffer we own, so a steady
   * session reuses the same memory and allocates nothing per read. The buffer is cleared first:
   * a read that fails silently must look empty, not replay the previous frame as a ghost prompt.
   */
  function readUIgl(gl, x, y, w, h) {
    if ((gl.isContextLost && gl.isContextLost()) || !uiCanvas) return null;
    const bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight;
    if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > bw || y + h > bh) return null;
    const n = w * h * 4;
    if (!glBuf || glBuf.length < n) {
      glBuf = new Uint8Array(n);
      perf.allocMB += n / 1048576;
    }
    if (!glRow || glRow.length < w * 4) glRow = new Uint8Array(w * 4);
    const d = glBuf;
    let prev = null, ok = false;
    try {
      prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      if (prev) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
      d.fill(0, 0, n);
      gl.readPixels(x, glRowY(bh, y, h), w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
      ok = gl.getError() === gl.NO_ERROR;
    } catch (e) { ok = false; }
    finally { if (prev) { try { gl.bindFramebuffer(gl.FRAMEBUFFER, prev); } catch (e) {} } }
    if (!ok) return null;
    flipRows(d, w, h, glRow);
    perf.readN++; perf.readGL++;
    perf.readMB += n / 1048576;
    return { d, w, h, x, y };
  }

  /** Device-space read used only by capture paths (trophy crop, settle gate, text backstop). */
  function readUIDevice(x, y, w, h) {
    if (!uiCanvas || !uiCanvas.width) return null;
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(uiCanvas.width - x, Math.round(w));
    h = Math.min(uiCanvas.height - y, Math.round(h));
    if (w <= 0 || h <= 0) return null;
    const gl = webglFor(uiCanvas);
    if (gl) {
      const r = readUIgl(gl, x, y, w, h);
      if (r) { readbackOk(glHealth); return r; }
      const lost = !!(gl.isContextLost && gl.isContextLost());
      readbackFail(glHealth, now(), lost ? 'context-lost' : 'gl-read');
      if (glHealth.off) {
        // Retire the context only after the health state has cooled the path. A single failed
        // read still retries on the next call, so a one-frame GPU hiccup costs no context probe.
        glCtx = null;
        L('readback fallback', { surface: '2d', reason: glHealth.reason, retryInMs: readbackStatus(glHealth, now(), 'gl').retryInMs });
      }
    }
    return readUI2d(x, y, w, h);
  }

  /** Read the UI layer for a detector. The rectangle is CSS space; the buffer is CSS size. */
  function readUI(x, y, w, h) {
    if (!uiCanvas || !uiCanvas.width || !uiCanvas.isConnected) surfaces();
    // The SPA can drop its canvases for a moment (route change, soft reload). Reporting "nothing
    // drawn" is correct there; touching a missing canvas would throw on every frame and the
    // panel would read a burst of errors as a broken session and stop it.
    if (!uiCanvas || !uiCanvas.width) return null;
    const c = uiCssSize();
    if (!c) return null;
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(c.w - x, Math.round(w));
    h = Math.min(c.h - y, Math.round(h));
    if (w <= 0 || h <= 0) return null;
    if (c.sx === 1 && c.sy === 1) return readUIDevice(x, y, w, h);
    const gl = webglFor(uiCanvas);
    if (gl) {
      const r = readUIScaledGl(gl, x, y, w, h, c.sx, c.sy);
      if (r) { readbackOk(scaledHealth); return r; }
      if (typeof gl.blitFramebuffer !== 'function') {
        // WebGL1 has no blit: the 2D copy serves, and health must say so instead of claiming GL.
        if (!scaledHealth.permanent) readbackFail(scaledHealth, now(), 'no-blit', { permanent: true });
      } else if (!scaledHealth.off) {
        readbackFail(scaledHealth, now(), 'gl-scaled');
      }
    }
    return readUIDetector2d(x, y, w, h, c.sx, c.sy);
  }

  const PX = (r, x, y) => {
    const i = ((y - r.y) * r.w + (x - r.x)) * 4;
    return [r.d[i], r.d[i + 1], r.d[i + 2], r.d[i + 3]];
  };
  const LU = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const SA = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
  const RIM = (c) => c[3] > 60 && SA(c) <= 22 && LU(c) >= 158 && LU(c) <= 246;
  /**
   * Colour matching by nearest reference, not by saturation. The saturation test passed any
   * greenish pixel, which put several arcs on the ring: the run list then held up to four of
   * them and the tracked midpoint never crossed the pin. These two tones were measured off a
   * live dial, and the wedge has to win by a clear margin or the pixel counts as base.
   */
  const BASE_RGB = [142, 138, 111];
  const WEDGE_RGB = [182, 188, 132];
  const d2 = (c, r) => {
    const dr = c[0] - r[0], dg = c[1] - r[1], db = c[2] - r[2];
    return dr * dr + dg * dg + db * db;
  };
  const GRN = (c) => {
    if (c[3] <= 60) return false;
    const w = d2(c, WEDGE_RGB);
    return w < 1100 && w * 1.8 < d2(c, BASE_RGB);
  };
  // The pin paints over the wedge at 12 oclock, exactly where the wedge must be read,
  // so pin pixels are UNKNOWN rather than disc base: read as base they split the arc
  // in two precisely at the crossing.
  const PIN = (c) => c[3] > 60 && c[0] > 185 && c[1] > 85 && c[1] < 165
                    && c[2] < 135 && c[0] - c[1] > 55;

  /* --------------------------------------------------------- bubbles ----- */
  /* promptBox and seatPromptBox live in src/vision.js (AutoFishVision). */
  function bubbleInBox() {
    const scanRect = (r) => {
      if (!r) return null;
      // Column counts straight off the buffer. The old loop built a fresh 4-element array for every
      // pixel - 75,600 allocations per frame, i.e. ~6M/s at the loop rate. That GC pressure is what
      // made the page stutter, so this pass reads channels by index only.
      const d = r.d, w = r.w, h = r.h;
      const cols = new Array(w).fill(0);
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
          if (d[i + 3] > 120 && d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225) cols[x]++;
        }
      }
      let s = -1;
      /** @type {any} */
      let best = null;
      for (let x = 0; x <= r.w; x++) {
        const on = x < r.w && cols[x] > 3;
        if (on && s < 0) s = x;
        if (!on && s >= 0) {
          const bw = x - s;                     // bubble width, not the buffer stride
          if (bw > 45 && bw < 150) {
            let y0 = 1e9, y1 = -1, n = 0;
            for (let y = 0; y < h; y++) {
              for (let xx = s, i = (y * w + s) * 4; xx < x; xx++, i += 4) {   // w = buffer width
                if (d[i + 3] > 120 && d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225) { n++; if (y < y0) y0 = y; if (y > y1) y1 = y; }
              }
            }
            const bh = y1 - y0;                 // bubble height; h stays the buffer height
            // 25 was wide enough for a player's name tag, which is the same white-with-dark-text
            // shape one size smaller. Tapping one opened that player's profile mid-session (reported
            // live 2026-11-02). The prompt is ~108x50 at the reference size and scales with the
            // canvas, so 28 px at the bottom keeps it and drops a tag.
            const fill = n / Math.max(1, bw * bh);
            if (bh >= 28 && bh < 95 && fill >= 0.45 && (!best || n > best.n)) {
              best = { cx: Math.round((s + x - 1) / 2 + r.x), cy: Math.round((y0 + y1) / 2 + r.y), w: bw, h: bh, n, via: 'box' };
              var gm = glyphMetrics(d, w, s, x, y0, y1);
              best.glyph = gm.ok; best.gdark = +gm.dark.toFixed(3); best.gsoft = +gm.soft.toFixed(3);
              best.colored = +gm.colored.toFixed(3);
            }
          }
          s = -1;
        }
      }
      return best;
    };
    const c = uiCssSize();
    const box = promptBox(c && c.w, c && c.h);
    const r = readUI(box.x, box.y, box.w, box.h);
    const best = scanRect(r);
    if (best) return best;
    const sbox = seatPromptBox(F.lastGeo, c && c.w, c && c.h);
    if (!sbox || (sbox.x === box.x && sbox.y === box.y && sbox.w === box.w && sbox.h === box.h)) return null;
    return scanRect(readUI(sbox.x, sbox.y, sbox.w, sbox.h));
  }

  /**
   * Is anything prompt-bright inside the prompt box? Pure CPU on the shared snapshot, no readback.
   * The box scan below costs a ~360x210 GPU readback, and the box is empty for most of a session,
   * so the snapshot says "maybe" first and only then is the full-resolution read spent.
   */
  const BUBBLE_GATE_PX = 10;
  function bubbleGate() {
    const hasWhite = (box) => {
      const x0 = Math.max(0, Math.floor(box.x / SDOWN));
      const y0 = Math.max(0, Math.floor(box.y / SDOWN));
      const x1 = Math.min(sw, Math.ceil((box.x + box.w) / SDOWN));
      const y1 = Math.min(sh, Math.ceil((box.y + box.h) / SDOWN));
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0, i = (y * sw + x0) * 4; x < x1; x++, i += 4) {
          if (sdata[i + 3] > 120 && sdata[i] >= 225 && sdata[i + 1] >= 225 && sdata[i + 2] >= 225) {
            if (++n >= BUBBLE_GATE_PX) return true;
          }
        }
      }
      return false;
    };
    const c = uiCssSize();
    const box = promptBox(c && c.w, c && c.h);
    if (hasWhite(box)) return true;
    const sbox = seatPromptBox(F.lastGeo, c && c.w, c && c.h);
    return !!(sbox && hasWhite(sbox));
  }

  /* -------------------------------------------------- adaptive search ---- */
  /**
   * The prompts hang off the play area, not the window: the bubble floats above the player and
   * slides with the camera, so even a box that follows the viewport can miss when the camera has
   * moved. When the box misses, look for the same shapes anywhere on the UI layer, using a single
   * 1/4-scale read of the whole surface. Both searches stop at "not found" and return null, so a
   * resized window degrades to doing nothing rather than tapping blind.
   */
  const SDOWN = 4;
  /** @type {HTMLCanvasElement | null} */
  let sbuf = null;
  /** @type {CanvasRenderingContext2D | null} */
  let sctx = null;
  /** @type {any} */
  let sdata = null;
  let sw = 0, sh = 0;
  /** @type {any} */
  let sgl = null;
  /** @type {any} */
  let sglTex = null;
  /** @type {any} */
  let sglFbo = null;
  /** @type {HTMLCanvasElement | null} */
  let sglCanvas = null;
  /** @type {Uint8Array | null} */
  let sbytes = null;
  let sglChecked = false;
  /** One health state for the quarter-scale snapshot; the context, FBO and check are reset with it. */
  let sglHealth = createReadbackState();

  /**
   * The quarter-scale copy WITHOUT a fresh array every tick.
   *
   * getImageData always allocates, and a 242 KB array (1179x821 canvas at 1/4) lands in V8's
   * large-object space: at the 66 ms scan tick that is ~2 MB/s, 1.4 GB across an 11-minute session,
   * and the worst frame on the live run that prompted this was 287 ms - a major collection, not a
   * slow detector. Uploading the 2D copy into our own framebuffer and reading it back with
   * readPixels writes into a buffer we own, so a steady session allocates nothing after warm-up.
   * Verified live in BrowserOS neo at 1179x821: identical bytes to getImageData on 6762 sampled
   * pixels, no row flip needed, 1.30 ms a call against 1.65 ms, and 1.3 ms of it is the sync.
   * A one-off pixel comparison still guards it, so a browser that uploads the copy differently
   * falls back to getImageData instead of feeding the detectors mirrored pixels.
   */
  /**
   * (Re)create the framebuffer's storage and attach it.
   *
   * The order matters, and getting it wrong is silent: a texture attached BEFORE it has storage
   * leaves the framebuffer INCOMPLETE (36054), the completeness check fails, and the whole path
   * falls back to getImageData for the life of the page. That is exactly what 3.9.10 shipped -
   * the "allocation-free snapshot" never ran, while its own probe printed 36054 and was read as
   * success. Allocate the storage first, then attach.
   */
  function sglAttach(w, h) {
    sgl.bindTexture(sgl.TEXTURE_2D, sglTex);
    sgl.texImage2D(sgl.TEXTURE_2D, 0, sgl.RGBA, w, h, 0, sgl.RGBA, sgl.UNSIGNED_BYTE, null);
    sgl.bindFramebuffer(sgl.FRAMEBUFFER, sglFbo);
    sgl.framebufferTexture2D(sgl.FRAMEBUFFER, sgl.COLOR_ATTACHMENT0, sgl.TEXTURE_2D, sglTex, 0);
    sgl.viewport(0, 0, w, h);
    return sgl.checkFramebufferStatus(sgl.FRAMEBUFFER) === sgl.FRAMEBUFFER_COMPLETE;
  }

  /** Drop the offscreen GL handles; the health state decides when to build them again. */
  function sglReset() {
    sgl = null; sglCanvas = null; sglTex = null; sglFbo = null; sbytes = null; sglChecked = false;
  }

  function downscaleGl(w, h) {
    if (!readbackBegin(sglHealth, now())) return null;
    try {
      if (!sgl) {
        sglCanvas = document.createElement('canvas');
        sgl = sglCanvas.getContext('webgl2', { antialias: false, depth: false, stencil: false })
           || sglCanvas.getContext('webgl', { antialias: false, depth: false, stencil: false });
        if (!sgl) {
          // A browser with no WebGL is a deterministic 2D answer, but a previously working
          // context that cannot be recreated is a transient event and gets the cooldown.
          readbackFail(sglHealth, now(), sglHealth.ever ? 'no-context' : 'no-webgl', { permanent: !sglHealth.ever });
          L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
          return null;
        }
        sglTex = sgl.createTexture();
        sglFbo = sgl.createFramebuffer();
        sgl.bindTexture(sgl.TEXTURE_2D, sglTex);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_MIN_FILTER, sgl.NEAREST);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_MAG_FILTER, sgl.NEAREST);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_WRAP_S, sgl.CLAMP_TO_EDGE);
        sgl.texParameteri(sgl.TEXTURE_2D, sgl.TEXTURE_WRAP_T, sgl.CLAMP_TO_EDGE);
      }
      if (sgl.isContextLost && sgl.isContextLost()) {
        sglReset();
        readbackFail(sglHealth, now(), 'context-lost');
        if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
        return null;
      }
      if (!sglCanvas) {
        readbackFail(sglHealth, now(), 'no-canvas');
        sglReset();
        if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
        return null;
      }
      if (sglCanvas.width !== w || sglCanvas.height !== h) {
        sglCanvas.width = w; sglCanvas.height = h;
        sbytes = null;
        if (!sglAttach(w, h)) {
          sglReset();
          readbackFail(sglHealth, now(), 'fbo');
          if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
          return null;
        }
      }
      const n = w * h * 4;
      if (!sbytes || sbytes.length !== n) sbytes = new Uint8Array(n);
      sgl.bindTexture(sgl.TEXTURE_2D, sglTex);
      const tUp = now();
      sgl.texImage2D(sgl.TEXTURE_2D, 0, sgl.RGBA, sgl.RGBA, sgl.UNSIGNED_BYTE, sbuf);
      perf.snapUp += now() - tUp;
      sgl.bindFramebuffer(sgl.FRAMEBUFFER, sglFbo);
      const tRead = now();
      sgl.readPixels(0, 0, w, h, sgl.RGBA, sgl.UNSIGNED_BYTE, sbytes);
      const err = sgl.getError();
      perf.snapRead += now() - tRead;
      if (err !== sgl.NO_ERROR) {
        readbackFail(sglHealth, now(), 'gl-error');
        if (sglHealth.off) L('downscale readback', { via: '2d', why: sglHealth.reason, retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
        return null;
      }
      if (!sglChecked && sctx) {
        const tCmp = now();
        const ref = sctx.getImageData(0, 0, w, h).data;
        let bad = 0, seen = 0;
        for (let i = 0; i < ref.length; i += 4 * 17) { seen++; if (Math.abs(ref[i] - sbytes[i]) > 8) bad++; }
        perf.snapCmp += now() - tCmp;
        if (bad > seen * 0.02) {
          // Mirrored pixels are deterministic, not transient: retrying this would feed the
          // detectors upside-down data. Keep the permanent guard.
          readbackFail(sglHealth, now(), 'mismatch', { permanent: true });
          sglReset();
          L('downscale readback', { via: '2d', why: 'mismatch', bad, seen });
          return null;
        }
        sglChecked = true;
        L('downscale readback', { via: 'gl', w, h });
      }
      readbackOk(sglHealth);
      return sbytes;
    } catch (e) {
      sglReset();
      readbackFail(sglHealth, now(), 'exception');
      L('downscale readback', { via: '2d', why: String((e && e.message) || e), retryInMs: readbackStatus(sglHealth, now(), 'gl').retryInMs });
      return null;
    }
  }

  function downscale() {
    if (!uiCanvas || !uiCanvas.isConnected) surfaces();
    if (!uiCanvas || !uiCanvas.width) return false;
    const css = uiCssSize();
    if (!css) return false;
    const w = Math.max(1, Math.floor(css.w / SDOWN));
    const h = Math.max(1, Math.floor(css.h / SDOWN));
    if (!sbuf) {
      sbuf = document.createElement('canvas');
      sctx = sbuf.getContext('2d', { willReadFrequently: true });
    }
    if (sbuf.width !== w || sbuf.height !== h) { sbuf.width = w; sbuf.height = h; }
    if (!sctx) return false;
    const tDraw = now();
    sctx.clearRect(0, 0, w, h);
    try { sctx.drawImage(uiCanvas, 0, 0, w * SDOWN * css.sx, h * SDOWN * css.sy, 0, 0, w, h); } catch (e) {
      perf.snapDraw += now() - tDraw;
      perf.snapPhaseN++;
      return false;
    }
    perf.snapDraw += now() - tDraw;
    perf.snapPhaseN++;
    const glBytes = downscaleGl(w, h);
    if (glBytes) {
      sdata = glBytes;                          // reused buffer: nothing allocated per tick
      perf.snapGL++;
    } else {
      const tRead = now();
      sdata = sctx.getImageData(0, 0, w, h).data;
      perf.snapRead += now() - tRead;
      perf.snap2d++;
      perf.allocMB += (w * h * 4) / 1048576;    // getImageData always hands back a fresh copy
    }
    sw = w; sh = h;
    if (dataHasInk(sdata)) uiBlank = 0; else uiBlank++;
    checkSurface();
    return true;
  }

  /**
   * ONE shared quarter-scale look at the layer, refreshed at most once per scan tick.
   * Every detector used to pull its own copy - the prompt fallback and the card shape scan both
   * called downscale() on the same tick, i.e. two blocking readbacks for one frame of information -
   * and the two box scans added a full-resolution readback on top. They all read this buffer now,
   * and a full-resolution read is spent only to refine something the snapshot already found.
   */
  let snapAt = 0;
  function snapshot() {
    const t0 = now();
    try { return snapshotInner(); }
    finally { perf.snap += now() - t0; perf.snapN++; }
  }
  function snapshotInner() {
    const t = now();
    if (sdata && t - snapAt < ((F.opts && F.opts.scanTickMs) || 66)) { perf.snapCache++; return true; }
    if (!downscale()) return false;
    perf.snapReal++;
    snapAt = t;
    return true;
  }

  /**
   * Flat white on the downscaled surface, read by index. `spx()` used to build a 4-element array
   * per pixel tested - ~108k of them per whole-surface scan at 1680x1031 - which is exactly the
   * allocation pattern that cost the page 141 -> 27.6 fps in bubbleInBox.
   */
  const WHT_S = (d, i) => d[i + 3] > 120 && d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225;

  /* floodComponents lives in src/vision.js (AutoFishVision). */

  /** @type {Uint8Array | null} */
  let seenBuf = null;
  function blobs(match, minPx) {
    const total = sw * sh;
    if (!seenBuf || seenBuf.length !== total) seenBuf = new Uint8Array(total);
    return floodComponents(sw, sh, sdata, match, minPx, seenBuf);
  }

  /** Dark glyphs on a white field — what separates a prompt from any other white blob. */
  function inkMix(r) {
    // Index reads only. A card is 304x420, so the array-per-pixel version allocated 127,000 arrays
    // per call and this runs on every whole-surface card scan.
    const d = r.d, n = r.w * r.h;
    let dark = 0, white = 0;
    for (let p = 0, i = 0; p < n; p++, i += 4) {
      if (d[i + 3] > 120) {
        if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 150) dark++;
        if (d[i] >= 225 && d[i + 1] >= 225 && d[i + 2] >= 225) white++;
      }
    }
    return n ? { dark: dark / n, white: white / n } : { dark: 0, white: 0 };
  }

  let promptAt = 0;
  /** Reused column counts: a band scan runs ~25 Hz and must not allocate per row. */
  /** @type {Int32Array | null} */
  let bandCols = null;

  /**
   * Find one prompt-shaped column run inside a rectangle of the shared quarter-scale snapshot.
   * The old fallback flood-filled the whole layer, then refined every component; this scans only the
   * requested band and spends a full-resolution read only on a run that already has the measured
   * width, height, aspect and fill. The thresholds are the ones bubbleAnywhere has used since the
   * prompt box was introduced; nothing is loosened to make a band hit.
   */
  function scanBand(x0, y0, x1, y1) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(sw, Math.ceil(x1)); y1 = Math.min(sh, Math.ceil(y1));
    if (x1 - x0 < 2 || y1 - y0 < 2 || !sdata) return null;
    const bw = x1 - x0;
    if (!bandCols || bandCols.length < bw) bandCols = new Int32Array(bw);
    const cols = bandCols;
    cols.fill(0, 0, bw);
    for (let y = y0; y < y1; y++) {
      for (let x = x0, i = (y * sw + x0) * 4; x < x1; x++, i += 4) {
        if (WHT_S(sdata, i)) cols[x - x0]++;
      }
    }
    /** @type {any} */
    let best = null;
    let run = -1;
    for (let x = 0; x <= bw; x++) {
      const on = x < bw && cols[x] >= 2;
      if (on && run < 0) run = x;
      if (on || run < 0) continue;
      const start = run, end = x;
      run = -1;
      let y0b = y1, y1b = y0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0 + start, i = (yy * sw + xx) * 4; xx < x0 + end; xx++, i += 4) {
          if (!WHT_S(sdata, i)) continue;
          n++; if (yy < y0b) y0b = yy; if (yy > y1b) y1b = yy;
        }
      }
      if (n < 30) continue;
      const W = (end - start) * SDOWN, H = (y1b - y0b + 1) * SDOWN;
      if (W < 45 || W > 190 || H < 24 || H > 110) continue;
      const ar = W / H;
      if (ar < 1.05 || ar > 4.6) continue;
      if ((n * SDOWN * SDOWN) / (W * H) < 0.42) continue;
      const xCss = (x0 + start) * SDOWN, yCss = y0b * SDOWN;
      const r = readUI(xCss, yCss, W, H);
      if (!r) continue;
      const ink = inkMix(r);
      if (ink.white < 0.45 || ink.dark < 0.02 || ink.dark > 0.5) continue;
      const cand = {
        cx: Math.round(xCss + W / 2), cy: Math.round(yCss + H / 2), w: W, h: H,
        n: n * SDOWN * SDOWN, via: 'anywhere'
      };
      const gm = glyphMetrics(r.d, r.w, 0, r.w, 0, r.h);
      cand.glyph = gm.ok; cand.gdark = +gm.dark.toFixed(3); cand.gsoft = +gm.soft.toFixed(3);
      cand.colored = +gm.colored.toFixed(3);
      if (!best || cand.n > best.n) best = cand;
    }
    return best;
  }

  /** The measured prompt sits near (50%, 35%) of the surface; the last accepted bubble refines it. */
  function promptBandBox() {
    const css = uiCssSize();
    if (!css) return null;
    const b = F.lastBubble;
    const bx = b && isFinite(b.cx) ? b.cx : css.w * 0.5;
    const by = b && isFinite(b.cy) ? b.cy : css.h * 0.347;
    const bw = b && b.w > 0 ? b.w : 108;
    const bh = b && b.h > 0 ? b.h : 50;
    const W = Math.min(css.w, Math.max(360, bw * 5));
    const H = Math.min(css.h, Math.max(160, bh * 4));
    return {
      x: Math.max(0, Math.min(css.w - W, Math.round(bx - W / 2))),
      y: Math.max(0, Math.min(css.h - H, Math.round(by - H / 2))),
      w: W, h: H,
    };
  }

  /** Band-first pass: one cheap look where the prompt is expected before rotating the layer. */
  function bubbleBandFirst() {
    if (F.geo) return null;
    if (!snapshot()) return null;
    const band = promptBandBox();
    if (!band) return null;
    const c = scanBand(band.x / SDOWN, band.y / SDOWN, (band.x + band.w) / SDOWN, (band.y + band.h) / SDOWN);
    if (c) { perf.bubbleBandHits++; c.via = c.via || 'band'; return c; }
    perf.bubbleBandMisses++;
    return null;
  }

  /**
   * Bounded fallback: one horizontal third of the layer per call. Three calls cover every band, so
   * at the 40 ms findBubble throttle a prompt outside the measured band is still reached in ≤120 ms,
   * while each call reads only a third of the snapshot and never a whole-layer readback. The shared
   * snapshot is refreshed by findBubble; this function does not trigger a second downscale tick.
   */
  function bubbleAnywhere() {
    const t = now();
    if (t - promptAt < 40) return null;
    promptAt = t;
    if (F.geo) return null;                       // a dial on screen means the prompt is already gone
    if (!snapshot()) return null;                 // the same frame findBubble already asked for
    const N = 3;
    const i = (F.bubbleRot || 0) % N;
    F.bubbleRot = (i + 1) % N;
    const y0 = Math.floor(sh * i / N), y1 = Math.floor(sh * (i + 1) / N);
    perf.bubbleRotations++;
    const best = scanBand(0, y0, sw, y1);
    if (best) L('bubble anywhere', { cx: best.cx, cy: best.cy, w: best.w, h: best.h, band: i });
    return best;
  }

  /**
   * Reading the UI layer is a GPU readback, and it is not free: a 360x210 read measured ~2.1 ms
   * against the live game, which is most of a 144 Hz frame. The prompts it looks for (CAST!,
   * REEL!) stay on screen for seconds, so there is nothing to gain from scanning 84 times a
   * second - 25 Hz while idle and 11 Hz while a dial is locked (a dial on screen means the cast
   * prompt is gone) detects a prompt tens of milliseconds after it appears.
   *
   * The order is the point: the shared snapshot answers "is there anything there" for free, and
   * only a yes buys the full-resolution read that refines the centre.
   */
  /* glyphMetrics lives in src/vision.js (AutoFishVision). */

  /* ---- nearby-player guard -------------------------------------------------
   * A nearby player's name tag is the same white-with-dark-text shape one size
   * smaller than CAST!/REEL!. Tapping one opens that player's profile and the
   * run stalls behind the modal (reported live on BrowserOS-neo: bot beside
   * another player, tap opened the profile, no prompt, no dial).
   * Rule: a boxed sighting must repeat at the same spot before it may tap, and
   * since 3.9.33 it must also carry prompt glyphs (tall dark runs, not tag text);
   * an `anywhere` blob never confirms (the Space rung still casts); three
   * taps on one spot that never produce a dial suppress that spot for 30 s.
   * One record does both jobs: sightings continue through a block, so the
   * tap count cannot go stale while taps are held.
   */
  var BUBBLE_CONFIRM_PX = 12;
  var BUBBLE_CONFIRM_MS = 2000;
  var PLAYER_TAPS = 3;
  var PLAYER_BLOCK_MS = 30000;
  /** Explicit-invalidation button cache: a MutationObserver marks it dirty on any light-DOM text
   * or child change, and takeRecords() drains pending records synchronously before a cached read,
   * so an appended/removed/relabelled profile button is seen on the very next call with no TTL. */
  /** @type {{ doc: any, obs: any, dirty: boolean, value: boolean }} */
  var profileScan = { doc: null, obs: null, dirty: true, value: false };
  function profileObserverFor(doc) {
    if (typeof MutationObserver !== 'function') return null;
    if (profileScan.doc === doc && profileScan.obs) return profileScan.obs;
    if (profileScan.obs) { try { profileScan.obs.disconnect(); } catch (e) {} }
    profileScan.doc = doc; profileScan.obs = null; profileScan.dirty = true; profileScan.value = false;
    try {
      var target = doc.documentElement || doc;
      if (!target) return null;
      var obs = new MutationObserver(function () { profileScan.dirty = true; });
      obs.observe(target, { childList: true, subtree: true, characterData: true });
      profileScan.obs = obs;
      return obs;
    } catch (e) { return null; }
  }
  /** A player profile open over the game swallows inputs and hides prompts. DOM-visible
   * (the dialog's buttons), so no readback. Our own panel lives in closed shadow DOM,
   * which this scan cannot see, so no self-exclusion is needed. */
  F.profileOpen = function () {
    try {
      if (typeof document === 'undefined' || !document.querySelectorAll) return false;
      var obs = profileObserverFor(document);
      if (obs) {
        var records = obs.takeRecords ? obs.takeRecords() : null;
        if (records && records.length) profileScan.dirty = true;
        if (!profileScan.dirty) return profileScan.value;
      }
      var open = false;
      var bs = document.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) {
        var tx = (bs[i].textContent || '').trim();
        if (tx === 'Send DM' || tx === 'Burrows') { open = true; break; }
      }
      if (obs) { profileScan.value = open; profileScan.dirty = false; }
      return open;
    } catch (e) { if (profileScan.doc === document) profileScan.dirty = true; }
    return false;
  };

  /** The game's own Town Almanac > Inventory grid (#fishing-inventory-grid). The same node is
   * mounted for the normal inventory and the shop sell screen. Its own observer keeps this cache
   * independent of profileScan. DOM-visible, so no readback. */
  /** @type {{ doc: any, obs: any, dirty: boolean, value: boolean }} */
  var invScan = { doc: null, obs: null, dirty: true, value: false };
  function inventoryObserverFor(doc) {
    if (typeof MutationObserver !== 'function') return null;
    if (invScan.doc === doc && invScan.obs) return invScan.obs;
    if (invScan.obs) { try { invScan.obs.disconnect(); } catch (e) {} }
    invScan.doc = doc; invScan.obs = null; invScan.dirty = true; invScan.value = false;
    try {
      var target = doc.documentElement || doc;
      if (!target) return null;
      var obs = new MutationObserver(function () { invScan.dirty = true; });
      obs.observe(target, { childList: true, subtree: true, characterData: true });
      invScan.obs = obs;
      return obs;
    } catch (e) { return null; }
  }
  F.gameInventoryOpen = function () {
    try {
      if (typeof document === 'undefined' || !document.querySelector) return false;
      var obs = inventoryObserverFor(document);
      if (obs) {
        var records = obs.takeRecords ? obs.takeRecords() : null;
        if (records && records.length) invScan.dirty = true;
        if (!invScan.dirty) return invScan.value;
      }
      var grid = /** @type {any} */ (document.querySelector('#fishing-inventory-grid'));
      var open = false;
      if (grid && !grid.hidden) {
        // A hidden modal keeps the grid mounted with no layout boxes. In a DOM without any layout
        // (tests), the node is not mounted at all when closed, so presence is the evidence.
        var rects = typeof grid.getClientRects === 'function' ? grid.getClientRects() : null;
        if (rects && rects.length > 0) open = true;
        else if (grid.offsetWidth > 0 || grid.offsetHeight > 0) open = true;
        else if (typeof grid.getClientRects !== 'function') open = true;
      }
      if (obs) { invScan.value = open; invScan.dirty = false; }
      return open;
    } catch (e) { if (invScan.doc === document) invScan.dirty = true; }
    return false;
  };

  /** A focused editable field (the game chat's "Send a message", the town search box) makes the
   * game ignore the synthetic Space. Only focus counts: an open, unfocused message log does not
   * block the keybind, so treating it as typing would hold a run that is fishing fine. */
  F.typingFocus = function () {
    try {
      if (typeof document === 'undefined') return false;
      var doc = /** @type {any} */ (document);
      var el = doc.activeElement;
      if (!el) return false;
      if (el.isContentEditable) return true;
      var tag = el.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
      var type = String(el.type || '').toLowerCase();
      return !(type === 'button' || type === 'checkbox' || type === 'radio' || type === 'submit' || type === 'range');
    } catch (e) { return false; }
  };

  /** Find the live game object in the React fiber tree. The tree is walked fresh for each caller;
   * callers that run per frame cache the result themselves. */
  function findGame() {
    try {
      var body = document.body;
      if (!body) return null;
      var key = /** @type {any} */ (null), ks = Object.keys(body);
      for (var i = 0; i < ks.length; i++) {
        if (ks[i].indexOf('__reactFiber$') === 0) { key = ks[i]; break; }
      }
      if (!key) return null;
      var root = /** @type {any} */ (body[key]), up = 0;
      while (root && root.return && up++ < 100) root = root.return;
      var stack = root ? [root] : [], n = 0, game = /** @type {any} */ (null);
      while (stack.length && !game && n++ < 5000) {
        var f = stack.pop();
        if (f.child) stack.push(f.child);
        if (f.sibling) stack.push(f.sibling);
        for (var h = f.memoizedState, j = 0; h && j < 40; h = h.next, j++) {
          var s = h.memoizedState;
          var o = s && typeof s === 'object' && s.current ? s.current : s;
          if (o && typeof o === 'object' && o.localPlayer) { game = o; break; }
        }
      }
      return game;
    } catch (e) { return null; }
  }

  /** Best-effort read of the game's own seat state: true only when the local player is
   * demonstrably seated (a seat id or a sit animation), null otherwise - including when the React
   * fiber tree or the game object cannot be read. The watchdog treats anything but true as
   * unknown, so this can delay a seat hold, never cause one. Verified live 2026-11-29: seated
   * reports animationState "sit_right" and currentSeatId "x440y336". */
  F.seatState = function () {
    try {
      var game = findGame();
      var lp = game && game.localPlayer;
      return lp && (lp.currentSeatId || /^sit/i.test(String(lp.animationState || ''))) ? true : null;
    } catch (e) { return null; }
  };

  /** The local player's animation state (sit_up, sit_right, idle_up, ...), or null. The seat
   * animation carries the facing: only sit_up faces this shoreline seat. */
  F.seatFacing = function () {
    try {
      var game = findGame();
      var lp = game && game.localPlayer;
      return lp && typeof lp.animationState === 'string' && lp.animationState ? lp.animationState : null;
    } catch (e) { return null; }
  };

  /**
   * The local player world position plus the seat/facing reads, all best-effort. The game
   * object is the one source; a page without it (login, mid-reload) reports null rather than a
   * guessed coordinate. Diagnostics and the travel planner read the same snapshot.
   */
  F.playerPos = function () {
    try {
      var game = castGame();
      var lp = game && game.localPlayer;
      var pos = lp && (lp.currentPos || lp.serverPos);
      var x = pos && typeof pos.x === 'number' && isFinite(pos.x) ? pos.x : null;
      var y = pos && typeof pos.y === 'number' && isFinite(pos.y) ? pos.y : null;
      if (x == null && y == null) return null;
      return {
        x: x, y: y,
        seat: lp && typeof lp.currentSeatId === 'string' && lp.currentSeatId ? lp.currentSeatId : null,
        anim: lp && typeof lp.animationState === 'string' && lp.animationState ? lp.animationState : null,
        cameraLeft: travelCameraLeft()
      };
    } catch (e) { return null; }
  };

  /** Current game scene id (`fishing`, `vivid-swamp`, `winter-cottage`, ...), or null. Primary read
   * is game.currentScene.name; a public room id without a burrow prefix is the fallback. */
  F.sceneName = function () {
    try {
      var game = castGame();
      var cs = game && game.currentScene;
      var name = cs && typeof cs.name === 'string' ? cs.name : '';
      if (!name && cs && typeof cs.key === 'string') name = cs.key;
      if (!name && cs && cs.sys && cs.sys.settings && typeof cs.sys.settings.key === 'string') name = cs.sys.settings.key;
      if (!name) {
        var room = game && typeof game.currentServerRoomId === 'string' ? game.currentServerRoomId : '';
        if (room && !/^(shared-)?burrow:/.test(room)) name = room.split(':')[0];
      }
      name = String(name || '').trim();
      return name && name.length <= 80 ? name : null;
    } catch (e) { return null; }
  };

  /** The player's current fishing seat: scene, world x/y, facing arrow, seat id and time. Null when
   * the player is not seated, the seat id is missing, or the position/scene cannot be read. */
  F.seatSnapshot = function () {
    try {
      if (F.seatState() !== true) return null;
      // Only a fishing seat is worth returning to: the game's fishing raycast must hit water from
      // the seat, or the CAST prompt must be up. A dry seat (live 2026-12-29 Fishing Pier: the
      // failed return sat on the portable chair at (500.8, 685.9) facing left, in front of a
      // stool, with no water in the ray) must never overwrite the last fishing seat.
      if (seatWater() !== true && facePrompt() !== true) return null;
      var pp = F.playerPos();
      if (!pp || typeof pp.x !== 'number' || typeof pp.y !== 'number' || !isFinite(pp.x) || !isFinite(pp.y)) return null;
      var seatId = typeof pp.seat === 'string' && pp.seat ? pp.seat : null;
      if (!seatId) return null;
      var scene = F.sceneName();
      if (!scene) return null;
      var anim = String(pp.anim || '');
      var face = anim === 'sit_up' ? 'ArrowUp' : anim === 'sit_down' ? 'ArrowDown' : anim === 'sit_left' ? 'ArrowLeft' : anim === 'sit_right' ? 'ArrowRight' : 'ArrowUp';
      return {
        scene: scene,
        x: Math.round(pp.x * 10) / 10,
        y: Math.round(pp.y * 10) / 10,
        face: face,
        seat: seatId,
        at: Date.now(),
      };
    } catch (e) { return null; }
  };

  /* ------------------------------------ return to the fishing spot (3.9.94) ---- */
  /* The pure route lives in src/travel.js. This half reads the page and performs its actions; it
   * runs only after an auto-reload repair, and the core ignores input while travelActive() is true. */

  const Travel = (typeof window !== 'undefined' && window.AutoFishTravel) || null;
  const TRAVEL_VK = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
  /** @type {ReturnType<typeof setTimeout>|null} */
  var travelKeyTimer = null;
  /** @type {string|null} */
  var travelHeldKey = null;
  /** @type {ReturnType<typeof setTimeout>|null} */
  var faceSitTimer = null;
  /** @type {ReturnType<typeof setTimeout>|null} */
  var faceVerifyTimer = null;

  /** Cancel a pending face-the-shoreline re-seat, including the read-back that would follow it. */
  function faceCancel() {
    if (faceSitTimer) { clearTimeout(faceSitTimer); faceSitTimer = null; }
    if (faceVerifyTimer) { clearTimeout(faceVerifyTimer); faceVerifyTimer = null; }
  }

  /** Release a held travel key, if any. Safe to call at any time. */
  function travelRelease() {
    if (travelKeyTimer) { clearTimeout(travelKeyTimer); travelKeyTimer = null; }
    if (travelHeldKey) {
      travelKey(travelHeldKey, 'keyup');
      travelHeldKey = null;
    }
    pageFrameStop();   // the route is over: no sampler left running behind it
  }

  /** Dispatch one key event on both targets the game listens on. */
  function travelKey(key, type) {
    const vk = TRAVEL_VK[key] || 0;
    const init = { key: key, code: key, keyCode: vk, which: vk, bubbles: true, cancelable: true, composed: true };
    const targets = [window, document];
    for (var i = 0; i < targets.length; i++) {
      const ev = new KeyboardEvent(type, init);
      try {
        Object.defineProperty(ev, 'keyCode', { get: function () { return vk; } });
        Object.defineProperty(ev, 'which', { get: function () { return vk; } });
      } catch (e) { /* the init already carried both where the browser accepts them */ }
      try { targets[i].dispatchEvent(ev); } catch (e) {}
    }
  }

  function travelHold(key, ms) {
    travelRelease();
    travelKey(key, 'keydown');
    travelHeldKey = key;
    travelKeyTimer = setTimeout(function () {
      travelKeyTimer = null;
      if (travelHeldKey === key) { travelKey(key, 'keyup'); travelHeldKey = null; }
    }, Math.max(40, ms || 0));
  }

  /** The first visible button/link whose accessible name is exactly `name`. */
  function travelButton(name) {
    try {
      const bs = document.querySelectorAll('button,[role=button],a');
      for (var i = 0; i < bs.length; i++) {
        const b = bs[i];
        const label = (b.getAttribute('aria-label') || b.textContent || '').trim();
        if (label !== name) continue;
        const r = b.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return /** @type {HTMLElement} */ (b);
      }
    } catch (e) {}
    return null;
  }

  /** The World Map's zone hotspot by its stable scene-id element id, or null. */
  function travelTile(sceneId) {
    if (!sceneId || typeof document === 'undefined') return null;
    try {
      const el = document.getElementById('fast-travel-button-' + sceneId);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? /** @type {HTMLElement} */ (el) : null;
    } catch (e) {}
    return null;
  }

  /** The map's zone label (`Vivid Swamp`): a plain span that only exists while the map is open. */
  function travelLabel(zoneLabel) {
    try {
      const els = document.querySelectorAll('span,div');
      for (var i = 0; i < els.length; i++) {
        const el = els[i];
        if (el.children.length) continue;
        if ((el.textContent || '').trim() !== zoneLabel) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0) return /** @type {HTMLElement} */ (el);
      }
    } catch (e) {}
    return null;
  }

  /** A real pointer sequence at a viewport point. The topmost element can be a decorative
   * `pointer-events:none` overlay (the browser agent draws one), which would swallow the input
   * because the event is dispatched on it directly; skip those and press the first real target. */
  function travelClickPoint(x, y) {
    try {
      let hit = /** @type {any} */ (gameCanvas);
      const stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
      for (var i = 0; i < stack.length; i++) {
        const el = stack[i];
        if (!el) continue;
        let pe = '';
        try { pe = getComputedStyle(el).pointerEvents; } catch (e) { pe = ''; }
        if (pe === 'none') continue;
        hit = el;
        break;
      }
      if (!hit) return false;
      const b = {
        bubbles: true, cancelable: true, composed: true,
        clientX: x, clientY: y, screenX: x, screenY: y,
        pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
      };
      hit.dispatchEvent(new PointerEvent('pointerover', Object.assign({}, b, { buttons: 0 })));
      hit.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, b, { buttons: 0 })));
      hit.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, b, { buttons: 1, pressure: 0.5 })));
      hit.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, b, { buttons: 0, pressure: 0 })));
      hit.dispatchEvent(new MouseEvent('click', b));
      return true;
    } catch (e) { return false; }
  }

  /** The camera's world-left edge, or null when the game does not expose its stage transform. */
  function travelCameraLeft() {
    try {
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      const stage = app && app.stage;
      const world = stage && stage.children && stage.children[1];
      const m = world && world.worldTransform;
      const scale = (stage && stage.scale && stage.scale.x) || 1;
      if (!m || typeof m.tx !== 'number' || !isFinite(m.tx) || !(scale > 0)) return null;
      const left = -m.tx / scale;
      return isFinite(left) && left > -1000 && left < 8000 ? left : null;
    } catch (e) { return null; }
  }

  /** The game stage scale, read safely. Null means the page did not expose its stage. */
  function viewScaleNow() {
    try {
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      const stage = app && app.stage;
      const s = stage && stage.scale && stage.scale.x;
      return typeof s === 'number' && isFinite(s) && s > 0 ? Math.round(s * 1000) / 1000 : null;
    } catch (e) { return null; }
  }

  /** Real frame deltas from the page itself, for the two cases the cheaper readings cannot cover: a
   * core that is not running (no perf.gaps yet, e.g. the tick before the repair run resumes) and a
   * game object that findGame() cannot read. One rAF callback per frame, started with the route and
   * stopped when it ends, so an idle bot samples nothing. */
  /** @type {{ gaps: number[], on: boolean, raf: number, last: number }} */
  const pageFrames = { gaps: [], on: false, raf: 0, last: 0 };

  /** One sampled frame. The first callback only seeds the clock, so the first rate needs two. */
  /** @param {number} [ts] */
  function pageFrameStep(ts) {
    const t = (typeof ts === 'number' && isFinite(ts)) ? ts : now();
    if (pageFrames.last) {
      const gap = t - pageFrames.last;
      // A restored or backgrounded tab can report one enormous gap; it is not a frame rate.
      if (gap > 0 && gap < 60000) {
        pageFrames.gaps.push(gap);
        if (pageFrames.gaps.length > 60) pageFrames.gaps.shift();
      }
    }
    pageFrames.last = t;
    if (!pageFrames.on) return;
    try { pageFrames.raf = window.requestAnimationFrame(pageFrameStep); } catch (e) { pageFrames.on = false; }
  }

  /** Start sampling if a page loop exists. A hidden tab never calls back, which reads as unknown. */
  function pageFrameSample() {
    if (pageFrames.on) return;
    if (typeof window.requestAnimationFrame !== 'function') return;
    pageFrames.on = true;
    pageFrames.last = 0;
    try { pageFrames.raf = window.requestAnimationFrame(pageFrameStep); } catch (e) { pageFrames.on = false; }
  }

  /** Stop sampling and drop the window: a finished route leaves no timer behind. */
  function pageFrameStop() {
    pageFrames.on = false;
    try {
      if (pageFrames.raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(pageFrames.raf);
    } catch (e) { /* a cancelled frame is not a failure */ }
    pageFrames.raf = 0;
    pageFrames.last = 0;
    pageFrames.gaps.length = 0;
  }

  /** Mean of a gap window, the same shape the core's clock uses: the last second at 60 fps, the
   * last minute at 1. */
  /** @param {number[]} gaps */
  function meanGaps(gaps) {
    if (!gaps.length) return null;
    const n = Math.min(gaps.length, 60);
    let sum = 0;
    for (let i = gaps.length - n; i < gaps.length; i++) sum += gaps[i];
    return sum > 0 ? 1000 / (sum / n) : null;
  }

  /** The game's own frame rate, so a stalled page is named as such instead of as a failed walk.
   * Phaser reports it directly; the core's frame clock is the same rAF, so its recent gaps are the
   * fallback for a page where the game object is not readable yet (exactly the post-reload case). */
  function travelFps() {
    try {
      const game = castGame();
      const fps = game && game.loop && game.loop.actualFps;
      if (typeof fps === 'number' && isFinite(fps) && fps >= 0) return fps;
    } catch (e) { /* the game object can be mid-teardown */ }
    const coreFps = meanGaps(perf.gaps);
    if (coreFps != null) return coreFps;
    // No game object and no core clock (a stopped core after a reload): the sampler armed with the
    // route is the last reading, so a starved tab still bails early instead of spending the walk cap.
    return meanGaps(pageFrames.gaps);
  }

  /** Fresh observations for the planner. A throwing read must not end the route. */
  function travelObserve() {
    if (!Travel || !F.travel) return { playVisible: false, hud: false, mapOpen: false, scene: null, cameraLeft: null, playerX: null, playerY: null, seated: false, prompt: false, visible: fishingVisible(), fps: null, canRoute: false, route: null, seatObject: false };
    const spot = travelSpot() || Travel.spotOf(F.travel.spot);
    const zoneLabel = spot.zoneLabel;
    const tile = spot.scene && typeof travelTile === 'function' ? travelTile(spot.scene) : null;
    const mapOpen = !!(zoneLabel && (tile || travelLabel(zoneLabel) || travelButton(zoneLabel)));
    let seated = null;
    try { seated = F.seatState(); } catch (e) { seated = null; }
    let prompt = false;
    try { prompt = !!F.findBubble(); } catch (e) { prompt = false; }
    // The player's world x/y is the zoom-independent walk reference; the camera is the fallback for
    // a page where the game object cannot be read. F.playerPos() is the same read Diagnostics shows.
    let playerX = null;
    let playerY = null;
    try {
      const pp = F.playerPos ? F.playerPos() : null;
      if (pp && typeof pp.x === 'number' && isFinite(pp.x)) playerX = pp.x;
      if (pp && typeof pp.y === 'number' && isFinite(pp.y)) playerY = pp.y;
    } catch (e) { playerX = null; playerY = null; }
    let scene = null;
    try { scene = F.sceneName ? F.sceneName() : null; } catch (e) { scene = null; }
    // A collision-aware route is planned only when the planner asks for one (the straight walk hit
    // walls), so a normal walk pays nothing: the adapter reads the game's own collision resolve.
    let canRoute = false;
    try { canRoute = !!(F.walkRouteReady && F.walkRouteReady()); } catch (e) { canRoute = false; }
    let route = null;
    try {
      const st = F.travel && F.travel.state;
      if (canRoute && spot.dynamic && st && Travel.wantsRoute && Travel.wantsRoute(st)) {
        // A saved seat is the centre of a stool collider: the body cannot stand on it, so the
        // route may end at the nearest standable cell within the spot's seat-try reach.
        const reach = (typeof spot.seatTryPx === 'number' && spot.seatTryPx > 0) ? spot.seatTryPx : undefined;
        route = F.walkRoute(spot.targetX, spot.targetY, reach ? { goalReach: reach } : undefined);
      }
    } catch (e) { route = null; }
    // A saved seat that is a registered seat object is sat on with the game's interact key. The
    // planner skips the face-key nudge hold for it: on open ground that hold would walk the
    // character off the seat before a retried interact press.
    let seatObject = false;
    try { seatObject = !!(typeof travelSeatAt === 'function' && travelSeatAt(spot)); } catch (e) { seatObject = false; }
    return {
      playVisible: !!travelButton('Play'),
      hud: !!travelButton('World Map'),
      mapOpen: mapOpen,
      scene: scene,
      cameraLeft: travelCameraLeft(),
      playerX: playerX,
      playerY: playerY,
      seated: seated === true,
      prompt: prompt,
      visible: fishingVisible(),
      fps: travelFps(),
      canRoute: canRoute,
      route: route,
      seatObject: seatObject,
    };
  }

  /** The armed spot, or null when the id is not one this build knows. */
  function travelSpot() {
    if (!Travel || !F.travel) return null;
    if (F.travel.spotDef) return F.travel.spotDef;
    return (Travel.trySpot && Travel.trySpot(F.travel.spot)) || null;
  }

  F.travelActive = function () {
    return !!(F.travel && F.travel.state && F.travel.state.step !== 'done' && F.travel.state.step !== 'failed');
  };

  F.travelState = function () {
    const rec = F.travel || F.lastTravel;
    if (!rec) return null;
    const st = rec.state;
    const spot = (Travel && Travel.trySpot && Travel.trySpot(rec.spot)) || null;
    return {
      spot: rec.spot,
      label: rec.spotLabel || (spot ? spot.label : null),
      phase: st.step,
      reason: st.reason || null,
      elapsedMs: Math.round((rec.endedAt || now()) - rec.startedAt),
      actions: rec.actions || 0,
      lastAction: rec.lastAction || null,
    };
  };

  /** A finished route is kept for the panel and for nothing else. The record keeps what the panel
   * shows (spot, phase, actions, elapsed), and `F.travel` itself is cleared, so `travelSpot()` cannot
   * resolve a spot after the walk and a later seat fix or banner can never be steered by it. */
  function travelFinish() {
    F.lastTravel = {
      spot: F.travel.spot,
      spotLabel: F.travel.spotLabel || null,
      state: F.travel.state,
      startedAt: F.travel.startedAt,
      endedAt: now(),
      actions: F.travel.actions,
      lastAction: F.travel.lastAction,
    };
    F.travel = null;
    return F.lastTravel;
  }

  /** Arm the route. Called by the panel before the continued run's startCore. An id this build
   * does not know is refused and logged instead of defaulting to another zone. */
  F.returnToSpot = function (spotId, seat) {
    if (!Travel) { L('travel unavailable', {}); return false; }
    travelRelease();
    const wanted = (typeof spotId === 'string' && spotId) ? spotId : Travel.DEFAULT_SPOT;
    /** @type {any} */
    let spot = null;
    if (wanted === Travel.LAST_SEAT) {
      spot = (Travel.lastSeatSpot && Travel.lastSeatSpot(seat)) || null;
      if (!spot) { L('travel last seat missing', {}); return false; }
    } else {
      spot = Travel.trySpot ? Travel.trySpot(wanted) : null;
    }
    if (!spot) { L('travel unknown spot', { spot: wanted }); return false; }
    const t = now();
    F.travel = { spot: spot.id, spotDef: spot, spotLabel: spot.label || null, state: Travel.start(spot, t), startedAt: t, holdUntil: 0, actions: 0, lastAction: null };
    // A reload can arm the route while the tab is already hidden and rAF is suspended. Stamp the
    // hidden start now, or the first visible tick has no hidden gap to shift and fails its budget.
    if (!fishingVisible()) {
      const hidden = Travel.next(F.travel.state, { visible: false }, t);
      F.travel.state = hidden.state;
    }
    pageFrameSample();   // frame history from the first tick, before the walk needs a reading
    L('travel start', { spot: spot.id, scene: spot.scene || null });
    return true;
  };

  F.travelCancel = function (reason) {
    if (!F.travel) return false;
    travelRelease();
    F.travel.state.step = 'failed';
    F.travel.state.reason = reason || 'cancelled';
    L('travel cancelled', { reason: reason || 'cancelled' });
    travelFinish();
    // A pause is not a failed walk: the panel re-arms the same spot on Resume, and Diagnostics
    // must not keep a failure line for a route the player paused.
    if (reason === 'paused') F.lastTravel = null;
    return true;
  };

  /** True when the game's own collision data can be read to plan a route around obstacles. */
  F.walkRouteReady = function () {
    try {
      const game = castGame();
      const lp = game && game.localPlayer;
      const cw = game && game.collisionWorld;
      const pos = lp && (lp.currentPos || lp.serverPos);
      return !!(lp && cw && typeof cw.resolveMovement === 'function' && typeof lp.getCollisionBody === 'function' &&
        pos && typeof pos.x === 'number' && typeof pos.y === 'number' && isFinite(pos.x) && isFinite(pos.y));
    } catch (e) { return false; }
  };

  /**
   * Plan a walking route from the character to (targetX, targetY) around the scene's walls with the
   * game's own collision resolve (the call the game makes for each player step). The bot still walks
   * with the game's arrow keys: this only chooses the direction. The whole scene map bounds are
   * passed as the fallback search area, and `goalReach` lets a seat the body cannot stand on (the
   * saved seat is the centre of a stool collider, live 2026-12-29 Fishing Pier) end at the nearest
   * reachable cell. Returns Travel.planRoute's { points, cells }, or null when the collision data
   * cannot be read or no route exists.
   * @param {number} targetX @param {number} targetY
   * @param {{goalReach?: number}} [opts]
   */
  F.walkRoute = function (targetX, targetY, opts) {
    if (!Travel || typeof Travel.planRoute !== 'function') return null;
    if (typeof targetX !== 'number' || typeof targetY !== 'number' || !isFinite(targetX) || !isFinite(targetY)) return null;
    try {
      if (!F.walkRouteReady()) return null;
      const game = castGame();
      const lp = game.localPlayer;
      const cw = game.collisionWorld;
      const pos = lp.currentPos || lp.serverPos;
      const body = lp.getCollisionBody();
      if (!body) return null;
      const level = typeof lp.level === 'number' ? lp.level : 1;
      const mode = typeof lp.getGoKartCollisionMode === 'function' ? lp.getGoKartCollisionMode() : 'default';
      const from = { x: pos.x, y: pos.y };
      const to = { x: targetX, y: targetY };
      const want = opts || {};
      const mb = /** @type {any} */ (cw.mapBounds);
      const bounds = (mb && typeof mb.width === 'number' && typeof mb.height === 'number' && mb.width > 0 && mb.height > 0)
        ? { x: typeof mb.x === 'number' ? mb.x : 0, y: typeof mb.y === 'number' ? mb.y : 0, width: mb.width, height: mb.height }
        : undefined;
      const route = Travel.planRoute(from, to, function (x, y, dx, dy) {
        try { return cw.resolveMovement(body, { x: x, y: y }, { x: dx, y: dy }, level, mode); } catch (e) { return null; }
      }, { goalReach: want.goalReach, bounds: bounds });
      if (!route) { L('travel route none', { from: from, to: to }); return null; }
      const end = route.points[route.points.length - 1];
      L('travel route', { points: route.points.length, cells: route.cells, end: { x: end.x, y: end.y }, near: Math.round(Math.hypot(end.x - to.x, end.y - to.y) * 10) / 10 });
      return route;
    } catch (e) { return null; }
  };

  /** The registered seat whose seat point matches the saved seat target, or null. A seat object
   * (a stool placed in the map) registers itself in game.seats as { object, seat, occupied } and
   * sits the character on the seat's own anchor through its interact prompt; the portable chair
   * only ever sits the character where it stands. Live 2026-12-29 Fishing Pier: the saved seat
   * (536.5, 733) facing down is the stool seat
   * { position: { x: 7, y: 4 }, direction: 'down', xPlayerOffset: 0.45, yPlayerOffset: 5 },
   * whose seated position is 536.45, 733.0. A seat within 2 px of the target that faces the saved
   * facing is picked first when one exists; a seat another player occupies is skipped. The local
   * player's own seat still matches, by seat id or by sitting on the seat's anchor with the seat's
   * facing, so a seated retry still finds it. A seat in another scene never matches the saved
   * seat (the sit-here fallback must keep the portable chair button). */
  function travelSeatAt(spot) {
    try {
      if (!spot || typeof spot.targetX !== 'number' || typeof spot.targetY !== 'number') return null;
      if (spot.scene) {
        var cur = (typeof F.sceneName === 'function') ? F.sceneName() : null;
        if (cur && cur !== spot.scene) return null;
      }
      const game = castGame();
      const seats = game && game.seats;
      if (!seats || typeof seats !== 'object') return null;
      const lp = game && game.localPlayer;
      const mine = lp && typeof lp.currentSeatId === 'string' && lp.currentSeatId ? lp.currentSeatId : null;
      const anim = lp && typeof lp.animationState === 'string' ? lp.animationState : '';
      const sitDir = anim === 'sit_up' ? 'up' : anim === 'sit_down' ? 'down' : anim === 'sit_left' ? 'left' : anim === 'sit_right' ? 'right' : null;
      const ppos = lp && (lp.currentPos || lp.serverPos);
      const ppx = ppos && typeof ppos.x === 'number' && isFinite(ppos.x) ? ppos.x : null;
      const ppy = ppos && typeof ppos.y === 'number' && isFinite(ppos.y) ? ppos.y : null;
      const fk = spot.faceKey;
      const wantDir = fk === 'ArrowUp' ? 'up' : fk === 'ArrowDown' ? 'down' : fk === 'ArrowLeft' ? 'left' : fk === 'ArrowRight' ? 'right' : null;
      const ids = Object.keys(seats);
      /** @type {any} */
      let fallback = null;
      for (var i = 0; i < ids.length; i++) {
        const t = seats[ids[i]];
        const seat = t && t.seat, obj = t && t.object;
        if (!seat || !seat.position || !obj || typeof obj.getWorldPointInMasterContainer !== 'function') continue;
        const w = obj.getWorldPointInMasterContainer({ x: seat.position.x, y: seat.position.y });
        if (!w || typeof w.x !== 'number' || typeof w.y !== 'number' || !isFinite(w.x) || !isFinite(w.y)) continue;
        const ax = w.x + (typeof seat.xPlayerOffset === 'number' ? seat.xPlayerOffset : 0);
        const ay = w.y + (typeof seat.yPlayerOffset === 'number' ? seat.yPlayerOffset : 0);
        if (Math.abs(ax - spot.targetX) > 2 || Math.abs(ay - spot.targetY) > 2) continue;
        const onSeat = !!mine && sitDir != null && seat.direction === sitDir && ppx != null && ppy != null && Math.abs(ppx - ax) <= 2 && Math.abs(ppy - ay) <= 2;
        if (t.occupied && ids[i] !== mine && !onSeat) continue;
        if (wantDir && seat.direction === wantDir) return t;
        if (!fallback) fallback = t;
      }
      return fallback;
    } catch (e) {}
    return null;
  }

  /** Press the game's interact key once (default keybind `e`: keydown then keyup, the same
   * synthetic key events the arrow holds use). The game runs player.interact() on keyup, which
   * sits the character on the seat object it faces. */
  function travelInteract() {
    try {
      var init = { key: 'e', code: 'KeyE', keyCode: 69, which: 69, bubbles: true, cancelable: true, composed: true };
      var types = ['keydown', 'keyup'];
      for (var i = 0; i < types.length; i++) {
        var ev = new KeyboardEvent(types[i], init);
        try {
          Object.defineProperty(ev, 'keyCode', { get: function () { return 69; } });
          Object.defineProperty(ev, 'which', { get: function () { return 69; } });
        } catch (e) { /* the init already carried both where the browser accepts them */ }
        window.dispatchEvent(ev);
      }
      return true;
    } catch (e) { return false; }
  }

  /** One planning tick. The panel calls this from its timer; actions are synchronous except holds. */
  F.travelStep = function () {
    if (!Travel) return null;
    if (!F.travel) return F.travelState();   // a finished route is a record now, not a job
    const t = now();
    if (F.travel.holdUntil > t) return F.travelState();
    const st = F.travel.state;
    const spot = travelSpot() || Travel.spotOf(F.travel.spot);
    let obs;
    try { obs = travelObserve(); } catch (e) { obs = {}; }
    const res = Travel.next(st, obs, t);
    const before = st.step;
    F.travel.state = res.state;
    if (res.state.step !== before) L('travel', { step: res.state.step, from: before });
    // The sit-here fallback (the saved seat is in another zone that cannot be reached from here)
    // sits in the current scene: name the place the character actually sits, so the panel banner
    // and Diagnostics do not claim the saved zone.
    if (res.state.here && res.state.hereScene) {
      const hereLabel = 'seat here in ' + ((Travel && typeof Travel.sceneLabel === 'function') ? Travel.sceneLabel(res.state.hereScene) : res.state.hereScene);
      if (F.travel.spotLabel !== hereLabel) {
        F.travel.spotLabel = hereLabel;
        L('travel sit here', { scene: res.state.hereScene });
      }
    }
    const a = res.action;
    if (!a || a.kind === 'wait') return F.travelState();
    let ok = true;
    if (a.kind === 'hold') {
      travelHold(a.key, a.ms);
      F.travel.holdUntil = t + a.ms + 40;
      L('travel hold', { key: a.key, ms: a.ms, cameraLeft: obs.cameraLeft == null ? null : Math.round(obs.cameraLeft) });
    } else if (a.kind === 'clickPlay' || a.kind === 'clickMap' || a.kind === 'sit') {
      // A saved seat that is a seat object (a stool in the map) is sat on with the game's own
      // interact prompt: the game seats the character on the seat's own anchor and the fishing
      // ray sees the water. The portable chair button sits the character only where it stands,
      // in front of the stool, where the fishing ray hits the stool and no CAST prompt comes
      // (live 2026-12-29 Fishing Pier, saved seat 536.5, 733 facing down).
      const seatObj = a.kind === 'sit' ? travelSeatAt(spot) : null;
      if (seatObj) {
        ok = travelInteract();
        L('travel sit seat', { x: spot.targetX, y: spot.targetY, dir: seatObj.seat && seatObj.seat.direction || null });
      } else {
        const name = a.kind === 'clickPlay' ? 'Play' : a.kind === 'clickMap' ? 'World Map' : spot.seatLabel;
        const el = travelButton(name);
        ok = !!(el && F.clickElement(el));
      }
    } else if (a.kind === 'clickZone') {
      // Prefer the stable scene-id hotspot; the aria-label match is the fallback. A dynamic seat
      // never guesses a coordinate: that offset was calibrated for Vivid Swamp only and would
      // click the wrong place on another zone. Fixed Vivid Swamp keeps its coordinate fallback.
      let tile = spot.dynamic && spot.scene && typeof travelTile === 'function' ? travelTile(spot.scene) : null;
      if (!tile) tile = travelButton(spot.zoneLabel);
      if (tile) {
        ok = !!(F.clickElement(tile));
      } else if (!spot.dynamic) {
        const label = travelLabel(spot.zoneLabel);
        if (label) {
          const r = label.getBoundingClientRect();
          ok = travelClickPoint(r.left + r.width * 0.42, r.top + r.height * 6.1);
        } else ok = false;
      } else ok = false;
    } else if (a.kind === 'done') {
      travelRelease();
      F.travel.actions++;
      F.travel.lastAction = a.kind;
      L('travel done', { ms: Math.round(t - F.travel.startedAt) });
      travelFinish();
      return F.travelState();
    } else if (a.kind === 'fail') {
      travelRelease();
      F.travel.actions++;
      F.travel.lastAction = a.kind;
      L('travel failed', { reason: a.reason, fps: obs.fps == null ? null : Math.round(obs.fps) });
      travelFinish();
      return F.travelState();
    }
    F.travel.actions++;
    F.travel.lastAction = a.kind + (ok === false ? ':miss' : '');
    if (ok === false) L('travel action missed', { action: a.kind, step: res.state.step });
    return F.travelState();
  };

  /**
   * Force a wrong-facing seat back toward the shoreline, water first. Live 2026-12-05: a seat clicked
   * while facing right reports animationState `sit_right`, seatState() true, isRaycastHittingWater(50)
   * false and no CAST prompt; the 45 s watchdog still treats it as seated. Standing the character and
   * stepping it toward the water sets `sit_up`, and the seat takes the prompt again.
   *
   * Live 2026-12-07, fishing away from Vivid Swamp: the old loop held ArrowUp up to three times and
   * re-seated the character facing away each time, because the key was hard-coded and nothing read
   * the result. The rules now: the game's raycast and the CAST prompt decide (a seat with either is
   * never stood up), a direction is only ever the live route's own face key or the next direction
   * this episode has not tried, the re-seat is read back, and a second dry answer ends in the named
   * `seat` pause instead of another walk.
   */
  F.faceSeat = function (t) {
    try {
      if (!F.running || F.paused) return false;
      if (F.travelActive && F.travelActive()) return false;
      if (F.seatState() !== true) return false;
      var anim = F.seatFacing();
      // An unreadable facing is no evidence either way; the water read below decides. `sit_up` is NOT
      // "already facing the water": live 2026-12-07 the ladder's first ArrowUp re-sat a dry seat
      // `sit_up`, and the old early return here threw the episode away at that point - the second
      // direction and the named pause never happened (`face shore`, `face shore dry`, then cast
      // retries forever). Only the game's water/prompt answers may close an episode.
      if (!anim) { F.faceTries = 0; F.faceTried = []; return false; }
      // The game's own answers outrank the animation: water under the seat, or a CAST prompt already
      // up, means the chair is fine and standing the character up only loses it.
      if (seatWater() === true) return false;
      if (facePrompt() === true) return false;
      if (t - (F.lastFaceAt || 0) < 5000) return false;
      if ((F.faceTries || 0) >= FACE_MAX_TRIES) return false;
      var faceKey = faceDirection();
      if (!faceKey) return false;
      F.lastFaceAt = t;
      F.faceTries = (F.faceTries || 0) + 1;
      F.faceTried = (F.faceTried || []).concat(faceKey);
      F.faceHoldUntil = t + 2200;   // stand, sit and read the seat back before any blind cast
      travelHold(faceKey, 600);
      faceCancel();                 // clear the timers of an earlier attempt before arming this one
      faceSitTimer = setTimeout(function () {
        faceSitTimer = null;
        try {
          if (!F.running || F.paused) return;
          var seat = travelButton('Sit in a portable seat');
          if (seat) F.clickElement(seat);
        } catch (e) {}
      }, 800);
      faceVerifyTimer = setTimeout(function () {
        faceVerifyTimer = null;
        faceVerify();
      }, 1700);
      L('face shore', { from: anim, dir: faceKey, holdMs: 600, try: F.faceTries });
      return true;
    } catch (e) { return false; }
  };

  /** Close the game's message log when its own close button is on screen. Escape does not close it
   * (checked live 2026-11-29), and only the once-a-minute seat probe calls this - never while the
   * player is actually typing. */
  F.closeChat = function (t) {
    if (t - (F.lastChatClose || 0) < 5000) return false;
    try {
      if (typeof document === 'undefined') return false;
      var doc = /** @type {any} */ (document);
      var bs = doc.querySelectorAll('button[aria-label="Close message log"]');
      for (var i = 0; i < bs.length; i++) {
        var r = bs[i].getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.width <= 64) {
          F.lastChatClose = t;
          bs[i].click();
          L('close chat overlay', { w: Math.round(r.width) });
          return true;
        }
      }
    } catch (e) {}
    return false;
  };

  /** Try to dismiss an open player profile. Unverified live: if the game does not bind
   * Escape, this is a no-op and the session pause holds the clock instead. */
  function tryEscapeProfile(t) {
    if (t - (F.lastProfileCheck || 0) <= 2000) return;
    F.lastProfileCheck = t;
    if (!F.profileOpen()) return;
    if (t - (F.lastEscape || 0) <= 5000) return;
    F.lastEscape = t;
    try {
      var escInit = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true, composed: true };
      document.dispatchEvent(new KeyboardEvent('keydown', escInit));
      document.dispatchEvent(new KeyboardEvent('keyup', escInit));
    } catch (e) {}
    L('escape profile', {});
  }

  /** One Escape press for the panel's pre-reload ladder. It changes no run state. */
  F.softEscape = function () {
    try {
      if (typeof document === 'undefined' || typeof KeyboardEvent === 'undefined') return false;
      var escInit = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true, composed: true };
      document.dispatchEvent(new KeyboardEvent('keydown', escInit));
      document.dispatchEvent(new KeyboardEvent('keyup', escInit));
      L('soft escape', {});
      return true;
    } catch (e) { return false; }
  };

  function bubbleConfirmed(b, t) {
    if (!b || b.via === 'anywhere') return false;
    if (b.glyph === false) { detectorStats.prompt.refused++; detectorStats.prompt.glyphRefused++; }
    if (b.glyph === false) return false;   // fail closed: a blob carrying opaque tag text never taps
    var p = F.bubblePrev;
    var same = !!p && Math.abs(p.x - b.cx) <= BUBBLE_CONFIRM_PX &&
      Math.abs(p.y - b.cy) <= BUBBLE_CONFIRM_PX && (t - p.at) <= BUBBLE_CONFIRM_MS;
    F.bubblePrev = { x: b.cx, y: b.cy, at: t, n: same ? p.n + 1 : 1,
      taps: same ? (p.taps || 0) : 0,
      blockedUntil: same ? (p.blockedUntil || 0) : 0 };
    var q = F.bubblePrev;
    if (q.blockedUntil && t < q.blockedUntil) return false;
    if (q.n === 2) detectorStats.prompt.confirmed++;
    return q.n >= 2;
  }
  function noteBubbleTap(t) {
    var q = F.bubblePrev;
    if (!q) return;
    q.taps += 1;
    if (q.taps >= PLAYER_TAPS) { q.blockedUntil = t + PLAYER_BLOCK_MS; detectorStats.prompt.tagBlocked++; }
  }

  /** The game object behind the canvas, cached for the page. The fiber walk is too expensive to
   * repeat per findBubble() call; a destroyed game or a missing local player invalidates it. */
  function castGame() {
    if (F.castGameRef && !F.castGameRef.destroyed && F.castGameRef.localPlayer) return F.castGameRef;
    F.castGameRef = findGame();
    return F.castGameRef;
  }

  /** True when a readable game object exists. A page that has none (the login screen, a reload that
   * is still loading) cannot be "blind": there is nothing on it to read. */
  F.hasGame = function () {
    try { return !!castGame(); } catch (e) { return false; }
  };

  // The holds the re-seat may try, cheapest first. Up leads because the one calibrated shoreline
  // (Vivid Swamp) sits on a south bank and a character that stands and steps north takes `sit_up`,
  // the facing that recovered the prompt on 2026-12-05. The rest are only reached after a verified
  // miss, so a wrong quarter costs one step instead of a second identical walk up the map.
  var FACE_DIRS = ['ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'];
  // Two attempts an episode: the direction this seat is given, then one different direction.
  var FACE_MAX_TRIES = 2;

  /** The CAST prompt as the detector reads it right now: true/false, or null when the frame cannot
   * be read. The loop's absence gate is what usually brings the re-seat here; reading it directly
   * means a seat that already has its prompt is never stood up, whatever the animation says. */
  function facePrompt() {
    try {
      if (typeof F.findBubble !== 'function') return null;
      return F.findBubble() ? true : false;
    } catch (e) { return null; }
  }

  /** The key for this attempt. A live route's own face key is the only stored key allowed: that
   * route just walked onto this seat, so its direction is evidence, not a guess. With no route, take
   * the next direction this episode has not tried, which is what stops a repeated ArrowUp. */
  function faceDirection() {
    var live = (F.travelActive && F.travelActive()) ? travelSpot() : null;
    if (live && live.faceKey) return live.faceKey;
    var tried = F.faceTried || [];
    for (var i = 0; i < FACE_DIRS.length; i++) if (tried.indexOf(FACE_DIRS[i]) < 0) return FACE_DIRS[i];
    return null;
  }

  /** Read the seat back after the re-sit. Water or a prompt ends the episode; a dry seat with an
   * untried direction is left to the next gated tick, and a dry seat with none hands the chair to
   * the named `seat` pause instead of standing the character up again. */
  function faceVerify() {
    try {
      if (!F.running || F.paused) return;
      var water = seatWater();
      var prompt = facePrompt();
      var tried = F.faceTried || [];
      var dir = tried.length ? tried[tried.length - 1] : null;
      if (water === true || prompt === true) {
        F.faceTries = 0; F.faceTried = [];
        L('face shore ok', { dir: dir, water: water, prompt: prompt });
        return;
      }
      L('face shore dry', { dir: dir, water: water, prompt: prompt, tries: F.faceTries || 0 });
      if ((F.faceTries || 0) < FACE_MAX_TRIES && faceDirection()) return;
      F.needsSeat = true;
      L('needs a seat', { why: 're-seat exhausted', dir: dir, tries: F.faceTries || 0 });
    } catch (e) {}
  }

  /** The game's own answer for the ground under the local player: true/false when the raycast is
   * readable, null when it is not. The re-seat prefers it to the animation state. */
  function seatWater() {
    try {
      const game = castGame();
      const lp = game && game.localPlayer;
      if (!lp || typeof lp.isRaycastHittingWater !== 'function') return null;
      const w = lp.isRaycastHittingWater(50);
      return w === true ? true : w === false ? false : null;
    } catch (e) { return null; }
  }

  /**
   * The game's CAST prompt is a Pixi button (`pixi-ui-elements/cast_button_*`) on FishingManager's
   * own UI stage, not one of the canvas blobs the pixel probe was tuned on. Live 2026-12-05 the
   * button was visibly on screen (`castUI.container.visible === true`, bounds 501,378,114,63) while
   * `findBubble()` returned null; the world stage does not contain it. Reading the game's own UI
   * node is exact: it is shown only for the local player seated within the fishing reach, and
   * hidden while the minigame runs. The pixel path stays as the fallback.
   */
  /**
   * The live FishingManager, cached on F.fishingMgr and shared by the cast and reel readers.
   * Identity against game.gameObjects is the validity check: a scene rebuild replaces the manager
   * and the old object drops out of the live list regardless of the scene name. The cache is not
   * invalidated just because castUI is temporarily hidden during the reel minigame.
   */
  function fishingManager(game) {
    if (!game) return null;
    const objs = game.gameObjects || [];
    let fm = F.fishingMgr;
    if (fm && (fm.destroyed || objs.indexOf(fm) < 0)) fm = null;
    if (!fm) {
      fm = objs.find((o) => o && o.name === 'FishingManager') || null;
      F.fishingMgr = fm;
    }
    return fm || null;
  }

  /* ------------------------------------------------- card node probe ---- */
  /**
   * The catch card from `showFishResultQueue` is a direct child of the game's UI container with
   * `zIndex === 11` and a pointer cursor: its first child is the card AnimatedSprite, and its text
   * nodes join after ~1083 ms. This probe is an optional presence and lifetime hint for that
   * node. It never changes the captured pixels or the capture frame.
   *
   * It climbs from `FishingManager.castUI.container` through its ancestors and looks for that
   * direct child. The container that held the card is cached on `F.cardNodeRoot` and revalidated
   * against the live chain on every call, so a rebuilt or replaced scene is walked again and
   * starts a fresh window timeline. `available` means the chain was readable; `everSeen` turns
   * true only when the node and a strict pixel card were present on the same tick (`pixelCard`
   * true), and stays true for the session. Until then the existing pixel gates stay in charge.
   * @param {boolean} [pixelCard] True when this tick's strict pixel card read passed.
   * @returns {{ available: boolean, everSeen: boolean, present: boolean, animFrame: number, childCount: number, firstSeenAt: number, lastSeenAt: number, goneAt: number }}
   */
  function cardNodeState(pixelCard) {
    const time = (/** @type {any} */ v) => (v == null ? 0 : v);
    const envelope = (/** @type {boolean} */ available, /** @type {any} */ node) => ({
      available: available,
      everSeen: F.cardNodeEverSeen === true,
      present: !!node,
      animFrame: node ? cardNodeAnimFrame(node) : -1,
      childCount: node && node.children ? node.children.length : 0,
      firstSeenAt: time(F.cardNodeFirstAt),
      lastSeenAt: time(F.cardNodeLastAt),
      goneAt: time(F.cardNodeGoneAt),
    });
    try {
      const t = now();
      const game = castGame();
      if (!game) return envelope(false, null);
      const fm = fishingManager(game);
      const c = fm && fm.castUI && fm.castUI.container;
      if (!c) return envelope(false, null);
      const chain = [];
      for (let p = c.parent, n = 0; p && n < 64; n++) { chain.push(p); p = p.parent; }
      if (!chain.length) return envelope(false, null);

      // Search the cached container first while it is alive and still an ancestor of the cast
      // container, then the remaining ancestors from the nearest one upward.
      const cached = F.cardNodeRoot;
      const cachedOk = !!(cached && !cached.destroyed && chain.indexOf(cached) >= 0);
      const order = [];
      if (cachedOk) order.push(cached);
      for (let i = 0; i < chain.length; i++) if (chain[i] !== cached) order.push(chain[i]);
      // The first readable candidate is the fallback root while no card node is on screen; the
      // candidate that holds the card node wins.
      /** @type {any} */
      let root = null;
      /** @type {any} */
      let node = null;
      for (let i = 0; i < order.length; i++) {
        const anc = order[i];
        if (!anc || anc.destroyed || !anc.children) continue;
        if (!root) root = anc;
        node = cardNodeChild(anc);
        if (node) { root = anc; break; }
      }
      if (!root) return envelope(false, null);
      if (F.cardNodeRoot !== root) {
        resetCardNodeWindow();
        F.cardNodeRoot = root;
      }
      // Timeline fields hold null while unset, so a sighting at time zero is a real time.
      if (node) {
        if (F.cardNodeFirstAt == null) F.cardNodeFirstAt = t;
        F.cardNodeLastAt = t;
        F.cardNodeGoneAt = null;
        if (pixelCard === true) F.cardNodeEverSeen = true;
        return envelope(true, node);
      }
      if (F.cardNodeLastAt != null && F.cardNodeGoneAt == null) F.cardNodeGoneAt = t;
      return envelope(true, null);
    } catch (e) {
      return envelope(false, null);
    }
  }

  /**
   * The direct child of `anc` that looks like the game's catch card, or null.
   * @param {any} anc
   * @returns {any}
   */
  function cardNodeChild(anc) {
    const kids = anc && anc.children;
    if (!kids) return null;
    for (let i = 0; i < kids.length; i++) {
      const ch = kids[i];
      if (!ch || ch.destroyed || ch.visible === false) continue;
      if (ch.parent && ch.parent !== anc) continue;
      if (Number(ch.zIndex) !== 11 || ch.cursor !== 'pointer') continue;
      return ch;
    }
    return null;
  }

  /**
   * The card AnimatedSprite frame, or -1 when no numeric frame is readable.
   * @param {any} node
   * @returns {number}
   */
  function cardNodeAnimFrame(node) {
    if (node && typeof node.currentFrame === 'number') return node.currentFrame;
    const kids = (node && node.children) || [];
    for (let i = 0; i < kids.length; i++) {
      if (kids[i] && typeof kids[i].currentFrame === 'number') return kids[i].currentFrame;
    }
    return -1;
  }

  /** Zero the current card-pending window timeline; `everSeen` stays session-scoped. */
  function resetCardNodeWindow() {
    F.cardNodeFirstAt = null;
    F.cardNodeLastAt = null;
    F.cardNodeGoneAt = null;
  }
  /* --------------------------------------------- end card node probe ---- */

  function castPromptBubble() {
    try {
      const game = castGame();
      if (!game) return null;
      const fm = fishingManager(game);
      const c = fm && fm.castUI && fm.castUI.container;
      if (!c || !c.visible) return null;
      let sp = /** @type {any} */ (null);
      const stack = [c];
      let n = 0;
      while (stack.length && n++ < 400) {
        const node = stack.pop();
        const tex = node.texture && (node.texture.label || (node.texture.textureCacheIds && node.texture.textureCacheIds[0]));
        if (/cast_button/i.test(String(tex || ''))) { sp = node; break; }
        const kids = node.children;
        if (kids) for (let i = 0; i < kids.length; i++) stack.push(kids[i]);
      }
      if (!sp) return null;
      let p = /** @type {any} */ (sp);
      while (p) { if (!p.visible) return null; if (p === c) break; p = p.parent; }
      if (p !== c) return null;
      const b = sp.getBounds && sp.getBounds();
      if (!b || !(b.width >= 8) || !(b.height >= 8)) return null;
      const canvas = uiCanvas || gameCanvas || (game.app && game.app.renderer && game.app.renderer.canvas);
      if (!canvas) return null;
      const r = canvas.getBoundingClientRect();
      if (!r || !(r.width > 0) || !(r.height > 0) || !(canvas.width > 0) || !(canvas.height > 0)) return null;
      const sx = r.width / canvas.width, sy = r.height / canvas.height;
      const x = r.left + b.x * sx, y = r.top + b.y * sy, w = b.width * sx, h = b.height * sy;
      if (w < 8 || h < 8 || x + w < 0 || y + h < 0 || x > r.right || y > r.bottom) return null;
            return { cx: x + w / 2, cy: y + h / 2, w: w, h: h, x: x, y: y, via: 'cast-ui', glyph: true, kind: 'cast' };
    } catch (e) { return null; }
  }

  /**
   * The REEL! prompt is FishingManager's own `reelButton`, a separate Pixi sprite from the cast
   * button. Live 2026-12-10 at view scale 3 the cast UI was hidden during the minigame and the
   * whole-screen scan was the only pixel path that saw the REEL bubble; that path is refused by
   * the nearby-player rule, so the core tapped nothing and caught nothing. Reading the game's own
   * visible sprite is exact, scale-independent evidence and keeps the anywhere rule closed.
   */
  function reelPromptBubble() {
    try {
      const game = castGame();
      if (!game) return null;
      const fm = fishingManager(game);
      const sp = fm && fm.reelButton && fm.reelButton.sprite;
      if (!sp || !sp.visible) return null;
      const tex = sp.texture && (sp.texture.label || (sp.texture.textureCacheIds && sp.texture.textureCacheIds[0]));
      if (!/reel_button/i.test(String(tex || ''))) return null;
      let p = sp;
      while (p) { if (!p.visible) return null; p = p.parent; }
      const b = sp.getBounds && sp.getBounds();
      if (!b || !(b.width >= 8) || !(b.height >= 8)) return null;
      const canvas = uiCanvas || gameCanvas || (game.app && game.app.renderer && game.app.renderer.canvas);
      if (!canvas) return null;
      const r = canvas.getBoundingClientRect();
      if (!r || !(r.width > 0) || !(r.height > 0) || !(canvas.width > 0) || !(canvas.height > 0)) return null;
      const sx = r.width / canvas.width, sy = r.height / canvas.height;
      const x = r.left + b.x * sx, y = r.top + b.y * sy, w = b.width * sx, h = b.height * sy;
      if (w < 8 || h < 8 || x + w < 0 || y + h < 0 || x > r.right || y > r.bottom) return null;
      return { cx: x + w / 2, cy: y + h / 2, w: w, h: h, x: x, y: y, via: 'reel-ui', glyph: true, kind: 'reel' };
    } catch (e) { return null; }
  }


  F.findBubble = function () {
    const t = now();
    if (t - (F.bubbleScanAt || 0) < (F.geo ? 90 : 40)) {
      perf.bubbleThrottleExits = (perf.bubbleThrottleExits || 0) + 1;
      return null;
    }
    F.bubbleScanAt = t;
    perf.bubbleFinds++;
    // The cast prompt is an exact game UI node, not a canvas readback: checking it first lets a
    // hidden prompt fall through to the pixel path without paying for a snapshot it does not need.
    const cast = castPromptBubble();
    if (cast) { perf.bubbleCastHits++; return cast; }
    const reel = reelPromptBubble();
    if (reel) { perf.bubbleReelHits++; return reel; }
    // A full pixel miss reuses the same negative answer within the idle prompt interval. The exact
    // cast/reel UI checks above still run every call, and a prompt still re-reads every frame once
    // seen. During a quiet spell this removes the repeated quarter-scale readback that the shared
    // snapshot TTL (66 ms) would otherwise trigger on every idle prompt call. No threshold or scan
    // range changes: the same snapshot paths run, just less often while they keep saying "empty".
    const pixelReuseMs = (F.opts && F.opts.bubbleDeepIdleMs) || 200;
    if (F.bubblePixelMissAt && t - F.bubblePixelMissAt < pixelReuseMs) {
      perf.bubblePixelReuse = (perf.bubblePixelReuse || 0) + 1;
      perf.bubbleMisses++;
      return null;
    }
    if (!snapshot()) { perf.bubbleMisses++; return null; }
    perf.bubbleSnapCalls++;
    if (bubbleGate()) {
      perf.bubbleGateHits = (perf.bubbleGateHits || 0) + 1;
      const b = bubbleInBox();
      if (b) { perf.bubbleBoxHits++; return b; }
      perf.bubbleBoxMisses = (perf.bubbleBoxMisses || 0) + 1;
    }
    // The measured band is cheaper than a whole-layer pass and catches the camera drift that the
    // fixed box misses. It reuses the snapshot findBubble just refreshed.
    const band = bubbleBandFirst();
    if (band) return band;
    // Prompt opportunity: a locked dial, a gift box, a pending catch card or a standing
    // character means the cast prompt cannot be showing. Both whole-layer fallbacks below cost a
    // readback, so skip them when the game state already rules a prompt out. This changes no
    // detector threshold or returned prompt; boxed and band scans above already ran.
    const promptOpportunity = !F.geo && !F.giftOpen && !F.cardWait && !F.needsSeat;
    if (!promptOpportunity) perf.bubbleFallbackGated = (perf.bubbleFallbackGated || 0) + 1;
    // This surface missed. Ask the other canvas before concluding there is no prompt; a miss costs
    // one boxed readback and it is throttled, while a wrong surface costs the whole session.
    if (promptOpportunity && t - (F.altAt || 0) > 300) {
      F.altAt = t;
      const alt = probeOtherSurface();
      if (alt) { perf.bubbleAltHits++; return alt; }
    }
    const anywhere = promptOpportunity ? bubbleAnywhere() : null;
    if (anywhere) { perf.bubbleAnywhereHits++; return anywhere; }
    perf.bubbleMisses++;
    if (promptOpportunity) F.bubblePixelMissAt = t;
    return null;
  };

  /*
   * Gift art corroboration. A gift prompt floats above the box; a player's name tag does not. The
   * band above the bubble is read at most twice per half second and handed to the classifier, so
   * a Christmas prop or a gift-costumed player cannot pass the palette test alone. The cache holds
   * a few spots: a crowded pier has more than one tag on screen, and a single entry thrashed.
   */
  /** @type {Array<{ key: string, at: number, art: any }>} */
  var giftArtCache = [];
  function giftArtSample(b) {
    var t = now();
    var key = Math.round(b.cx) + ',' + Math.round(b.cy) + ',' + Math.round(b.w) + ',' + Math.round(b.h);
    for (var c = 0; c < giftArtCache.length; c++) {
      if (giftArtCache[c].key === key && t - giftArtCache[c].at < 500) return giftArtCache[c].art;
    }
    if (typeof classifyBoxArt !== 'function') return null;
    // The live box sits over its OPEN! label, so look up first and fall back to the band below.
    // Two reads at most, cached 500 ms. Geometry is pure (AutoFishGift.giftArtBands).
    var bands = typeof giftArtBands === 'function' ? giftArtBands(b) : null;
    if (!bands) return null;
    // The bands only clamp at 0; a prompt near an edge asks for pixels past the frame and the read
    // fails, which looks identical to "no box". Clamp to the real UI canvas before reading.
    var cssSize = typeof uiCssSize === 'function' ? uiCssSize() : null;
    var cw = cssSize ? cssSize.w : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.width : 0);
    var ch = cssSize ? cssSize.h : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.height : 0);
    var aboveBand = typeof clampBand === 'function' ? clampBand(bands.above, cw, ch) : bands.above;
    var belowBand = typeof clampBand === 'function' ? clampBand(bands.below, cw, ch) : bands.below;
    var above = aboveBand ? readUI(aboveBand.x, aboveBand.y, aboveBand.w, aboveBand.h) : null;
    var artAbove = above ? classifyBoxArt(above.d, above.w, above.h) : null;
    var art = artAbove;
    if ((!artAbove || !artAbove.ok) && belowBand) {
      var below = readUI(belowBand.x, belowBand.y, belowBand.w, belowBand.h);
      art = (below ? classifyBoxArt(below.d, below.w, below.h) : null) || artAbove;
    }
    giftArtCache.push({ key: key, at: t, art: art });
    if (giftArtCache.length > 4) giftArtCache.shift();
    return art;
  }

  /**
   * Tag a sighting for the gift gate without changing the detector's geometry. `colored` is the
   * saturated-ink share: zero for a neutral name tag, non-zero for the gift's purple OPEN!.
   * `art` is the box palette under the prompt, when it could be read.
   * @param {any} b
   */
  function tagBubble(b) {
    if (!b) return b;
    notePromptSighting(b);
    if (typeof classifyGiftPrompt !== 'function') { b.kind = 'unknown'; return b; }
    var near = typeof isGiftShaped === 'function' ? isGiftShaped(b) : false;
    var kind = classifyGiftPrompt(b);
    b.kind = kind;
    // A gift-shaped prompt pays for one readback: the live OPEN! has soft ink, so the box art is
    // the proof, not just a veto. A name tag is decided by its own opaque ink and never reads.
    if (near && b.glyph !== false) {
      var ignored = kind === 'gift' && typeof F.giftIgnored === 'function' && F.giftIgnored(b, now());
      if (!ignored) {
        var art = giftArtSample(b);
        if (art) { b.art = art; kind = classifyGiftPrompt(b, art); b.kind = kind; }
        else {
          // The read was attempted and produced nothing. That is uncertainty, not evidence of a
          // cast: classify again with the flag so a soft-ink gift prompt can be probed briefly.
          b.artUnreadable = true;
          kind = classifyGiftPrompt(b); b.kind = kind;
        }
      }
    }
    return b;
  }
  const findBubbleRaw = F.findBubble;
  F.findBubble = function () {
    return tagBubble(findBubbleRaw.apply(this, arguments));
  };

  /**
   * The catch card: a parchment panel that blocks the next cast until it is tapped away.
   * It is drawn on the same UI layer, so it is found by colour and area - a cream fill over a
   * wide centre rect. The dial cannot trip this: it covers well under the 45% threshold.
   */
  function canvasDpr() {
    return dprForFrame(uiFrame());
  }

  /**
   * Display-only backing-store ratio for reports (F.perf). It reuses the last detector rect read
   * for up to 1.5 s and otherwise falls back to devicePixelRatio, so a report read inside a panel
   * paint never forces a synchronous layout for a printed value. Live reads keep using canvasDpr().
   */
  function canvasDprForReport() {
    const f = readFrame || (now() - uiFrameCacheAt <= 1500 ? uiFrameCache : null);
    if (f && f.w > 0 && f.cw > 0) return dprForFrame(f);
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
    return isFinite(dpr) && dpr > 0 ? Math.max(0.5, Math.min(4, dpr)) : 1;
  }

  /**
   * The catch card is drawn centered on the play canvas regardless of window width or fullscreen
   * size (measured live at both 1086x952 -> (498,406) and 1668x1028 -> (800,446)). Sizing from
   * canvas center + DPR keeps box detection centered across compact windows, fullscreen, and HiDPI.
   */
  function cardBoxAt(cw, ch, dpr) {
    const W = Math.max(1, Math.round(cw || 1179 * dpr));
    const H = Math.max(1, Math.round(ch || 821 * dpr));
    const s = Math.max(0.85, Math.min(1.15, H / (950 * dpr)));
    const w = Math.min(W, Math.max(Math.round(240 * dpr), Math.round(360 * dpr * s)));
    const h = Math.min(H, Math.max(Math.round(280 * dpr), Math.round(436 * dpr * s)));
    const x = Math.max(0, Math.min(W - w, Math.round(W * 0.48 - w / 2)));
    const y = Math.max(0, Math.min(H - h, Math.round(H * 0.44 - h / 2)));
    return { x, y, w, h };
  }

  /** Device-space box: the trophy crop and lastCardRect must stay full resolution. */
  function cardBox(cw, ch) { return cardBoxAt(cw, ch, canvasDpr()); }

  /** CSS-space box: the card detector sees the same geometry at every dpr. */
  function detectorCardBox() {
    const c = uiCssSize();
    return cardBoxAt(c && c.w, c && c.h, 1);
  }

  /**
   * Cheap "might a card be up?" test on the shared snapshot: a card is a big parchment panel, so a
   * sparse cream count over its box answers without a readback, and the full-resolution card read
   * only happens when this says yes. A tinted card can slip past it, which is why the shape scan
   * below still runs on every card tick.
   */
  function cardGate() {
    const box = detectorCardBox();
    const x0 = Math.max(0, Math.floor(box.x / SDOWN));
    const y0 = Math.max(0, Math.floor(box.y / SDOWN));
    const x1 = Math.min(sw, Math.ceil((box.x + box.w) / SDOWN));
    const y1 = Math.min(sh, Math.ceil((box.y + box.h) / SDOWN));
    let hit = 0, n = 0;
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0, i = (y * sw + x0) * 4; x < x1; x += 2, i += 8) {
        n++;
        if (sdata[i + 3] > 60 && sdata[i] > 195 && sdata[i + 1] > 175 && sdata[i + 2] > 105 && sdata[i + 2] < 252) hit++;
      }
    }
    return n > 0 && hit / n >= 0.08;
  }

  function creamFraction(r) {
    const d = r.d, w = r.w, h = r.h;
    let hit = 0, n = 0;
    for (let y = 6; y < h - 6; y += 8) {
      for (let x = 6; x < w - 6; x += 8) {
        n++;
        const i = (y * w + x) * 4;
        if (d[i + 3] > 60 && d[i] > 225 && d[i + 1] > 200 && d[i + 2] > 130 && d[i + 2] < 238) hit++;
      }
    }
    return n ? hit / n : 0;
  }

  function cardInBox() {
    const box = detectorCardBox();
    const r = readUI(box.x, box.y, box.w, box.h);
    if (!r) return null;
    const frac = creamFraction(r);
    F.cardFrac = +frac.toFixed(2);    // the latch's evidence: how much parchment the box actually held
    if (frac < 0.2) return null;      // paper is 249,238,208 and covers ~28% once art and frame are excluded
    return {
      x: box.x, y: box.y, w: box.w, h: box.h,
      cx: Math.round(r.x + r.w / 2), cy: Math.round(r.y + r.h / 2),
      frac: +frac.toFixed(2), via: 'box',
      capture: cardBox(uiCanvas && uiCanvas.width, uiCanvas && uiCanvas.height),
    };
  }

  /**
   * A rare catch tints the card frame by rarity (epic is pink), so "is it cream?" is out on exactly
   * the catches worth recording. Every card, though, is a big solid opaque panel. The first shape
   * pass took the largest connected opaque blob and trusted its bounding box; an event card broke it
   * - its illustration spills far past the frame, so the blob measured 700x576 at 46% fill, was
   * rejected, and the bot sat in front of a card it could not see. Instead: find a solid seed the
   * size of the smallest card, grow it while it stays solid (spilt artwork cannot fill the grown
   * rectangle), and tap the seed's centre, which is inside the frame by construction. Bounded by the
   * largest card and by a share of the layer, so an opaque layer is not mistaken for a card, and a
   * card always prints text, so require ink.
   */
  const CARD_MIN_W = 180, CARD_MIN_H = 250, CARD_MAX_W = 760, CARD_MAX_H = 820;
  let shapeAt = 0;
  /** @type {Int32Array | null} */
  let cardI = null;                 // the integral image is reused: this runs up to 2.5x/s
  function cardByShape() {
    const t = now();
    if (t - shapeAt < 400) return null;
    shapeAt = t;
    if (!snapshot()) return null;              // shared quarter read, no second copy of the layer
    const stride = sw + 1;
    const need = stride * (sh + 1);
    // Row 0 and column 0 are never written by the pass below, so a reused buffer keeps its zeros.
    if (!cardI || cardI.length !== need) cardI = new Int32Array(need);
    /** @type {Int32Array} */
    const I = cardI;
    for (let y = 0; y < sh; y++) {
      let row = 0;
      for (let x = 0; x < sw; x++) {
        if (sdata[(y * sw + x) * 4 + 3] > 250) row++;
        I[(y + 1) * stride + x + 1] = I[y * stride + x + 1] + row;
      }
    }
    const sum = (x0, y0, x1, y1) => I[y1 * stride + x1] - I[y0 * stride + x1] - I[y1 * stride + x0] + I[y0 * stride + x0];
    const minW = CARD_MIN_W, minH = CARD_MIN_H;
    const maxW = CARD_MAX_W, maxH = CARD_MAX_H;
    const CW = Math.ceil(minW / SDOWN), CH = Math.ceil(minH / SDOWN);
    if (sw < CW || sh < CH) return null;
    /** @type {{ x: number, y: number, n: number } | null} */
    let seed = null;
    for (let y = 0; y + CH <= sh; y++) {
      for (let x = 0; x + CW <= sw; x++) {
        const n = sum(x, y, x + CW, y + CH);
        if (!seed || n > seed.n) seed = { x, y, n };
      }
    }
    if (!seed || seed.n / (CW * CH) < 0.94) return null;   // nothing card-sized and solid here
    if (I[sh * stride + sw] / (sw * sh) > 0.6) return null; // an opaque layer is the world, not a card
    const solid = (x0, y0, x1, y1) => sum(x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0)) >= 0.88;
    let x0 = seed.x, y0 = seed.y, x1 = x0 + CW, y1 = y0 + CH;
    const MAXW = Math.floor(maxW / SDOWN), MAXH = Math.floor(maxH / SDOWN);
    let grew = true;
    for (let guard = 0; grew && guard < 4000; guard++) {
      grew = false;
      if (x1 < sw && x1 - x0 < MAXW && solid(x0, y0, x1 + 1, y1)) { x1++; grew = true; }
      if (x0 > 0 && x1 - x0 < MAXW && solid(x0 - 1, y0, x1, y1)) { x0--; grew = true; }
      if (y1 < sh && y1 - y0 < MAXH && solid(x0, y0, x1, y1 + 1)) { y1++; grew = true; }
      if (y0 > 0 && y1 - y0 < MAXH && solid(x0, y0 - 1, x1, y1)) { y0--; grew = true; }
    }
    const W = (x1 - x0) * SDOWN, H = (y1 - y0) * SDOWN;
    if (W < minW || W > maxW || H < minH || H > maxH) return null;
    const css = uiCssSize();
    if (!css || W * H > css.w * css.h * 0.7) return null;    // the layer itself is opaque, not a card
    const r = readUI(x0 * SDOWN, y0 * SDOWN, W, H);
    if (!r) return null;
    const ink = inkMix(r);
    const shape = cardShapeOk({ w: W, h: H, ink: ink.dark }, { minW: 250, maxInk: 0.46 });
    F.shapeWhy = shape.card ? null : shape.why;                        // the latch's evidence
    if (!shape.card) {                                                 // reel UI, not a card
      L('shape rejected', { why: shape.why, w: W, h: H, ink: +ink.dark.toFixed(3) });
      return null;
    }
    const fill = sum(x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
    const cand = {
      x: x0 * SDOWN,
      y: y0 * SDOWN,
      cx: Math.round(seed.x * SDOWN + (CW * SDOWN) / 2),
      cy: Math.round(seed.y * SDOWN + (CH * SDOWN) / 2),
      w: W, h: H, frac: +fill.toFixed(2), via: 'shape',
      capture: {
        x: Math.round(x0 * SDOWN * css.sx), y: Math.round(y0 * SDOWN * css.sy),
        w: Math.round(W * css.sx), h: Math.round(H * css.sy),
      },
    };
    L('card by shape', { cx: cand.cx, cy: cand.cy, w: cand.w, h: cand.h, fill: cand.frac, ink: +ink.dark.toFixed(3) });
    return cand;
  }

  /**
   * A catch card waits for a tap, so finding it 38 times a second buys nothing: the idle branch of
   * step() asks every frame, and each ask re-reads a 365x405 box plus (every 400 ms) the whole
   * downscaled surface. That measured 157 ms of every second at 4.1 ms a call. 10 Hz is ten
   * chances before the cast prompt could matter.
   *
   * Both detectors now read the one shared snapshot: the box read is spent only when the snapshot
   * sees parchment, and the shape scan costs no readback at all until it has grown a candidate.
   */
  F.findCatch = function () {
    const t = now();
    if (t - (F.cardCheckAt || 0) < (F.opts.cardCheckMs || 100)) return null;
    F.cardCheckAt = t;
    F.cardLookAt = t;                       // the latch's evidence: how long ago a card was looked for
    detectorStats.card.checks++;
    if (!snapshot()) return null;
    if (cardGate()) {
      detectorStats.card.gateHits++;
      const c = cardInBox();
      if (c) { detectorStats.card.boxHits++; return c; }
    }
    const shape = cardByShape();
    if (shape) detectorStats.card.shapeHits++;
    return shape;
  };

  /**
   * Authoritative text backstop: if a catch card drew full species/price text into hookText() while
   * visual card detection missed (e.g. heavy illustration or odd viewport), synthesize the centered
   * card rect after a 250 ms visual grace so the catch is still logged, trophy-captured, and tapped.
   */
  function fallbackCatchCard(t) {
    const rec = F.parseCatch ? F.parseCatch() : null;
    if (!rec) { F.textCardAt = 0; return null; }
    if (!F.textCardAt) F.textCardAt = t;
    if (t - F.textCardAt < 250) return null;
    const ref = uiCanvas || gameCanvas;
    const box = detectorCardBox();
    F.stats.cardTextFallbacks = (F.stats.cardTextFallbacks || 0) + 1;
    detectorStats.card.textFallbacks++;
    const card = {
      x: box.x, y: box.y, w: box.w, h: box.h,
      cx: Math.round(box.x + box.w / 2),
      cy: Math.round(box.y + box.h / 2),
      frac: 1,
      via: 'text',
      capture: ref ? cardBox(ref.width, ref.height) : null,
    };
    L('catch card by text', { species: rec.species, rarity: rec.rarity || null, cx: card.cx, cy: card.cy, w: card.w, h: card.h });
    return card;
  }
  /**
   * Text capture. The card is canvas-drawn: no DOM node, no scene text, no local save. But every
   * string is drawn through CanvasRenderingContext2D.fillText (Pixi bakes Text nodes that way),
   * so patching fillText yields the exact words: species | weight | quality | value, with a
   * rarity line only on non-common fish. The patch installs once and its buffer survives
   * re-injection, so re-running the module never re-records old strings.
   */
  function hookText() {
    if (!window.__txtBuf) window.__txtBuf = [];
    if (window.__txtHook) return window.__txtBuf;
    window.__txtHook = true;
    const buf = window.__txtBuf;
    const patch = (proto) => {
      if (!proto || !proto.fillText) return;
      const orig = proto.fillText;
      proto.fillText = function (text, x, y) {
        try {
          buf.push({ t: now(), s: String(text).slice(0, 60) });
          if (buf.length > 600) buf.shift();
        } catch (e) {}
        return orig.apply(this, arguments);
      };
    };
    patch(window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype);
    patch(window.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype);
    return buf;
  }

  /* textSince and parseCard live in src/vision.js (AutoFishVision). */

  F.parseCatch = function () {
    const out = parseCard(textSince(hookText(), F.txtAt || 0), normTier, function (name) {
      return speciesInfo(name).known;
    });
    F.parseWhy = out.why;
    if (out.rec) {
      // A readable card clears the streak; the total stays as evidence for the run.
      detectorStats.card.parseFailStreak = 0;
    } else if (out.why && out.why !== 'empty') {
      detectorStats.card.parseFails++;
      detectorStats.card.parseFailStreak++;
      detectorStats.card.lastParseWhy = out.why;
    }
    return out.rec || null;
  };

  /**
   * Catch log. One row per fish, POSTed to the local logger which appends it to catches.csv.
   * Species, rarity, weight and value are read from the card's own text, never inferred.
   */
  function isTrophyCatch(row) {
    return !!(row && (row.rarity === 'Epic' || row.rarity === 'Legendary' || row.rarity === 'Secret' ||
      row.rarity === 'Halloween' || row.rarity === 'Christmas' || row.shiny || row.golden));
  }

  /**
   * Read an arbitrary canvas region (used for trophy card capture on gameCanvas when uiCanvas
   * only holds a white silhouette/mask). Runs at most once per trophy catch.
   */
  function readCanvasPixels(c, x, y, w, h) {
    if (!c || !c.width || !c.height) return null;
    if (c === uiCanvas) return readUIDevice(x, y, w, h);
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(c.width - x, Math.round(w));
    h = Math.min(c.height - y, Math.round(h));
    if (w <= 0 || h <= 0) return null;
    try {
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      let g = app && app.renderer && app.renderer.gl;
      if (!g || g.canvas !== c) {
        try { g = c.getContext('webgl2'); } catch (e) { g = null; }
        if (!g) { try { g = c.getContext('webgl'); } catch (e) { g = null; } }
      }
      if (g && g.canvas === c && typeof g.readPixels === 'function' && !(g.isContextLost && g.isContextLost())) {
        const bw = g.drawingBufferWidth, bh = g.drawingBufferHeight;
        if (x + w <= bw && y + h <= bh) {
          const buf = new Uint8Array(w * h * 4);
          const row = new Uint8Array(w * 4);
          let prev = null, ok = false;
          try {
            prev = g.getParameter(g.FRAMEBUFFER_BINDING);
            if (prev) g.bindFramebuffer(g.FRAMEBUFFER, null);
            g.pixelStorei(g.PACK_ALIGNMENT, 1);
            g.readPixels(x, glRowY(bh, y, h), w, h, g.RGBA, g.UNSIGNED_BYTE, buf);
            ok = g.getError() === g.NO_ERROR;
          } catch (e) { ok = false; }
          finally { if (prev) { try { g.bindFramebuffer(g.FRAMEBUFFER, prev); } catch (e) {} } }
          if (ok) {
            flipRows(buf, w, h, row);
            return { d: buf, w, h, x, y };
          }
        }
      }
      const scratch = document.createElement('canvas');
      scratch.width = w; scratch.height = h;
      const sctx = scratch.getContext('2d', { willReadFrequently: true });
      if (!sctx) return null;
      sctx.drawImage(c, x, y, w, h, 0, 0, w, h);
      return { d: sctx.getImageData(0, 0, w, h).data, w, h, x, y };
    } catch (e) { return null; }
  }

  /**
   * Pick the UI canvas once it holds settled card pixels; never fall back to gameCanvas when
   * uiCanvas exists. Returns the surface and the raw inner read, so the caller can compare it
   * with the previous frame before it treats a still-growing card as ready. No extra canvas read.
   */
  function pickSettledCardSurface(box, settle) {
    const inner = innerCardBox(box, 0.6);
    if (!inner) return null;
    // A WebGL readback returns the shared glBuf; keep an owned copy so the steady check and the
    // diagnostic ink still see this frame after any later canvas read overwrites the buffer.
    const own = (r) => r && r.d ? { d: new Uint8ClampedArray(r.d), w: r.w, h: r.h, x: r.x, y: r.y } : r;
    if (uiCanvas) {
      const uiRaw = own(readUIDevice(inner.x, inner.y, inner.w, inner.h));
      F.lastCardInnerRaw = uiRaw;
      return isCardSettled(uiRaw, settle) ? { surface: uiCanvas, raw: uiRaw } : null;
    }
    const gameRaw = own(gameCanvas ? readCanvasPixels(gameCanvas, inner.x, inner.y, inner.w, inner.h) : null);
    F.lastCardInnerRaw = gameRaw;
    return isCardSettled(gameRaw, settle) ? { surface: gameCanvas, raw: gameRaw } : null;
  }

  /** Keep the settle deadline running, but drop the frame reference after a gate miss. */
  function resetTrophyGate() {
    F.trophySettledAt = 0;
    F.trophyCore = null;
  }

  /** Drop the whole trophy wait: frame reference, settle deadline and any deferred card tap. */
  function resetTrophyWait() {
    F.trophyWaitAt = 0;
    F.trophyRetryPending = false;
    F.trophyRetryDue = null;
    F.trophyRetryAt = 0;
    if (F.trophyRetryTimer) {
      try { clearTimeout(F.trophyRetryTimer); } catch (e) {}
      F.trophyRetryTimer = null;
    }
    resetTrophyGate();
  }

  /**
   * Maximum stored capture width in device pixels. The live 2026-12-14 audit found 508, 526 and
   * 646 wide captures that the old 480 cap downscaled before the viewer ever saw the pixels;
   * this bounded 1024 cap keeps those frames native and still limits a pathological crop.
   */
  const CAPTURE_MAX_W = 1024;

  /**
   * Capture the visible catch card from uiCanvas, strip connected outer semi-transparent scrim
   * to full transparency, verify the stripped card core is settled (never white flash or mid-flip),
   * and encode as lossless PNG.
   *
   * With `allowFallback` a frame that misses the settle gates but is still a plausible card
   * (isCardFramePlausible) goes through the same crop/scrub/encode path and is stored flagged as
   * `meta.fallback`, so a slow or art-dominant card is not lost. The stored PNG is padded to the
   * canonical 4:5 frame (fitCardAspect) so every record renders on one stage.
   */
  function captureCardBlob(card, targetCanvas, cb, opts) {
    const o = opts || {};
    const slot = o.slot || null;
    const c = targetCanvas || uiCanvas;
    if (!card || typeof document === 'undefined') return cb(null, 'no-canvas-or-card');
    // One source frame per encode: the stored slot pixels when a trophy frame was sampled, or
    // one live canvas read taken once into the same frame shape. Everything after this crops the
    // frame in memory, so a dismissed card or a redrawn overlay cannot change the stored PNG.
    /** @type {{ d: any, w: number, h: number, ox: number, oy: number, canvasW: number, canvasH: number } | null} */
    let frame = null;
    let snapshotAgeMs = 0;
    if (slot && slot.raw && slot.raw.d && slot.raw.w && slot.raw.h && slot.box) {
      frame = {
        d: slot.raw.d, w: slot.raw.w, h: slot.raw.h,
        ox: slot.box.x, oy: slot.box.y,
        canvasW: slot.canvasW || (slot.box.x + slot.box.w),
        canvasH: slot.canvasH || (slot.box.y + slot.box.h),
      };
      snapshotAgeMs = Math.max(0, Math.round(now() - (slot.at || 0)));
    } else {
      if (!c) return cb(null, 'no-canvas-or-card');
      const full = readCanvasPixels(c, 0, 0, c.width, c.height);
      if (!full || !full.d || !full.w || !full.h) return cb(null, 'no-canvas-or-card');
      frame = { d: full.d, w: full.w, h: full.h, ox: 0, oy: 0, canvasW: c.width, canvasH: c.height };
    }
    const frameSource = slot ? 'snapshot' : 'live';
    const crop = (/** @type {{ x: number, y: number, w: number, h: number }} */ box) => {
      const x0 = Math.max(frame.ox, Math.round(box.x));
      const y0 = Math.max(frame.oy, Math.round(box.y));
      const x1 = Math.min(frame.ox + frame.w, Math.round(box.x + box.w));
      const y1 = Math.min(frame.oy + frame.h, Math.round(box.y + box.h));
      const w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0) return null;
      const sx = x0 - frame.ox, sy = y0 - frame.oy;
      const d = new Uint8ClampedArray(w * h * 4);
      for (let row = 0; row < h; row++) {
        const from = ((sy + row) * frame.w + sx) * 4;
        d.set(frame.d.subarray(from, from + w * 4), row * w * 4);
      }
      return { d: d, w: w, h: h, x: x0, y: y0 };
    };
    const base = (o.box && o.box.w && o.box.h) ? o.box : (F.lastCardRect || cardBox(frame.canvasW, frame.canvasH));
    const settle = o.settle || null;
    const gateFrac = o.gateFrac != null ? o.gateFrac : 0.6;
    const allowFallback = !!o.allowFallback;
    const inner = innerCardBox(base, gateFrac);
    const innerRaw = inner ? crop(inner) : null;
    const innerMetrics = innerRaw ? cardInkMetrics(innerRaw) : null;
    const settled = !!innerMetrics && isCardSettled(innerRaw, settle);
    if (!settled && !(allowFallback && isCardFramePlausible(innerMetrics))) return cb(null, 'inner-not-settled');
    const fallback = !settled;
    // Large legendary/secret art can reach beyond the default 30% side / 36% top headroom.
    // Grow in bounded steps until no opaque content reaches its source edge; transparent scrim
    // padding must not count. If the four standard steps still touch an edge, one final bounded
    // step grows to the canvas edge so visible overflow art is not lost to a fixed cap. The same
    // ladder sizes the stored slot crop.
    const growth = trophyGrowth(base, frame.canvasW, frame.canvasH);
    /** @type {{ clean: any, r: any, box: any, extra: number, clipped: boolean } | null} */
    let chosen = null;
    let lastBox = '';
    for (let i = 0; i < growth.length; i++) {
      const box = padCardBox(base, frame.canvasW, frame.canvasH, growth[i]) || base;
      const key = box.x + ',' + box.y + ',' + box.w + ',' + box.h;
      if (key === lastBox) break;
      lastBox = key;
      const r = crop(box);
      if (!r || !r.d || !r.w || !r.h) continue;
      const clean = stripCardScrim(r, { pad: 8 });
      if (!clean || !clean.d || !clean.w || !clean.h) continue;
      const clipped = captureCropTouchesEdge(clean, r.w, r.h);
      chosen = { clean: clean, r: r, box: box, extra: growth[i], clipped: clipped };
      if (!clipped) break;
      if (box.x <= 0 && box.y <= 0 && box.x + box.w >= frame.canvasW && box.y + box.h >= frame.canvasH) break;
    }
    if (!chosen) return cb(null, 'scrim-strip');
    // Keep the largest visible crop. If opaque art still reaches the crop edge after growing to
    // the canvas edge, art at the game-view boundary was cut. When the card frame itself fits at
    // least 4 px inside the canvas, store the crop with a distinct artClipped flag. Only a frame
    // at the canvas edge keeps the no-PNG clipped state.
    let artClipped = false;
    let clipped = false;
    if (chosen.clipped) {
      const margin = 4;
      const fx = Math.round(base.x);
      const fy = Math.round(base.y);
      const fw = Math.round(base.w);
      const fh = Math.round(base.h);
      const frameFits = fw > 0 && fh > 0 && fx >= margin && fy >= margin &&
        fx + fw <= frame.canvasW - margin && fy + fh <= frame.canvasH - margin;
      if (frameFits) artClipped = true;
      else clipped = true;
    }
    const cleaned = stripCardSpecks(chosen.clean, { pad: 8, minFrac: 0.01 });
    if (!cleaned || !cleaned.d || !cleaned.w || !cleaned.h) return cb(null, 'speck-strip');
    const cleanInner = innerCardBox({ x: 0, y: 0, w: cleaned.w, h: cleaned.h }, 0.6);
    if (!cleanInner) return cb(null, 'no-inner-box');
    const cleanCore = new Uint8ClampedArray(cleanInner.w * cleanInner.h * 4);
    for (let y = 0; y < cleanInner.h; y++) {
      const srcStart = ((cleanInner.y + y) * cleaned.w + cleanInner.x) * 4;
      cleanCore.set(cleaned.d.subarray(srcStart, srcStart + cleanInner.w * 4), y * cleanInner.w * 4);
    }
    const core = { d: cleanCore, w: cleanInner.w, h: cleanInner.h };
    if (fallback ? !isCardFramePlausible(core) : !isCardSettled(core, settle)) return cb(null, 'post-strip-not-settled');
    try {
      const src = document.createElement('canvas');
      src.width = cleaned.w; src.height = cleaned.h;
      const sctx = src.getContext('2d');
      if (!sctx) return cb(null, 'no-2d-context');
      const img = sctx.createImageData(cleaned.w, cleaned.h);
      img.data.set(cleaned.d.subarray(0, cleaned.w * cleaned.h * 4));
      sctx.putImageData(img, 0, 0);
      const scale = cleaned.w > CAPTURE_MAX_W ? CAPTURE_MAX_W / cleaned.w : 1;
      const dw = Math.max(1, Math.round(cleaned.w * scale));
      const dh = Math.max(1, Math.round(cleaned.h * scale));
      // One canonical frame: pad with transparency instead of cropping or stretching the art, so
      // a legacy record and a new one occupy the same stage box.
      const frame = fitCardAspect(dw, dh) || { w: dw, h: dh, x: 0, y: 0 };
      const out = document.createElement('canvas');
      out.width = frame.w; out.height = frame.h;
      const octx = out.getContext('2d');
      if (!octx) return cb(null, 'no-output-context');
      octx.drawImage(src, frame.x, frame.y, dw, dh);
      if (out.toBlob) {
        out.toBlob((blob) => cb(
          blob && blob.size ? blob : null,
          blob && blob.size ? null : 'empty-png',
          {
            source: base, box: chosen.box, crop: chosen.clean.crop,
            output: { w: cleaned.w, h: cleaned.h }, extra: chosen.extra, clipped: clipped,
            artClipped: artClipped,
            encoded: { w: frame.w, h: frame.h, x: frame.x, y: frame.y },
            fallback: fallback ? 'inner-not-settled' : null,
            settled: !fallback,
            frameSource: frameSource,
            snapshotAgeMs: snapshotAgeMs,
            scrubbed: true,
            scrimPixels: (chosen.clean.stats && chosen.clean.stats.scrimPixels) || 0,
            edgeSpecks: (cleaned.stats && cleaned.stats.edgeSpecks) || 0,
            whiteSpecks: (cleaned.stats && cleaned.stats.whiteSpecks) || 0,
            whitePixels: (cleaned.stats && cleaned.stats.whitePixels) || 0,
            blueSpecks: (cleaned.stats && cleaned.stats.blueSpecks) || 0,
            bluePixels: (cleaned.stats && cleaned.stats.bluePixels) || 0,
            repairedPixels: (cleaned.stats && cleaned.stats.repairedPixels) || 0,
            holesFilled: (cleaned.stats && cleaned.stats.holesFilled) || 0,
            holePixels: (cleaned.stats && cleaned.stats.holePixels) || 0,
            removed: (cleaned.stats && cleaned.stats.removed) || 0
          }
        ), 'image/png');
      } else {
        cb(null, 'encode-unavailable');
      }
    } catch (e) { cb(null, 'encode-exception'); }
  }

  /** Dark Secret/event cards can be almost entirely ink and still be fully settled. */
  function isDarkCaptureRarity(rarity) {
    return rarity === 'Secret' || rarity === 'Halloween' || rarity === 'Christmas';
  }

  /**
   * Billy Bass is the only fish whose catch card art is a looping animated sprite (29 frames at
   * about 6 fps). Every other card holds still after its reveal, so only this card skips the
   * two-frame steady hold that can never pass while its art keeps moving.
   */
  function hasAnimatedCardArt(species) {
    return String(species || '').trim() === 'Billy Bass';
  }

  /**
   * One retry only, for every rarity: a gate miss is usually a card still finishing its reveal
   * (a dark event card, or any art-dominant card that crowds the colour window). The retry grows
   * the gate sample and allows the flagged fallback, so even a second miss keeps the card.
   */
  function shouldRetryCapture(reason, attempt) {
    return reason === 'inner-not-settled' && attempt < 1;
  }

  /** Only the cream gate is relaxed; the white-flash, dark and opaque gates stay as they were. */
  function captureSettleOpts(rarity) {
    return isDarkCaptureRarity(rarity) ? { minCream: 0.02 } : undefined;
  }

  /* ------------------------------------------------- trophy capture helpers ---- */
  const TROPHY_SLOT_GAP_MS = 143; // ≥ 1000/7 ms, so the sampler stays at or below 7 Hz
  const TROPHY_DIAG_MAX = 10;

  /** The bounded padded-box growth ladder shared by the slot sampler and the encoder. */
  function trophyGrowth(base, cw, ch) {
    const spread = base.w > 0 && base.h > 0 ? Math.max(
      base.x / base.w - 0.30,
      (cw - base.x - base.w) / base.w - 0.30,
      base.y / base.h - 0.36,
      (ch - base.y - base.h) / base.h - 0.26
    ) : 0;
    const canvasExtra = isFinite(spread) && spread > 0.65
      ? (Math.round(spread * 100) + 2) / 100
      : 0;
    return canvasExtra > 0.65 ? [0, 0.20, 0.40, 0.65, canvasExtra] : [0, 0.20, 0.40, 0.65];
  }

  /** The largest padded card box the growth ladder can use. */
  function trophyPadBox(base, cw, ch) {
    const growth = trophyGrowth(base, cw, ch);
    return padCardBox(base, cw, ch, growth[growth.length - 1]) || base;
  }

  function frameHasPixels(raw) {
    const d = raw && raw.d;
    if (!d) return false;
    for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) return true;
    return false;
  }

  /** The one trophy frame slot, or null. */
  function trophyFrame() {
    return F.trophySlot || null;
  }

  /** Drop the slot, the passive actor listener and the card-node window; called at every exit. */
  function clearTrophyFrame() {
    F.trophySlot = null;
    F.cardNodeFirstAt = null; F.cardNodeLastAt = null; F.cardNodeGoneAt = null;
    closeInputWindow();
  }

  /**
   * Sample one full padded crop into the single slot. Called only after trophy text parses,
   * at most every 143 ms (≤ 7 Hz); an all-zero readback is dropped so the last good sample stays.
   * The pixels are copied out of the readback buffer: the WebGL path reuses one shared glBuf.
   */
  function sampleTrophyFrame(at, base, ref, settled, nodePresent) {
    if (!ref || !base || !ref.width || !ref.height) return trophyFrame();
    if (F.trophySlot && at - F.trophySlot.at < TROPHY_SLOT_GAP_MS) return F.trophySlot;
    const box = trophyPadBox(base, ref.width, ref.height);
    const read = readCanvasPixels(ref, box.x, box.y, box.w, box.h);
    if (!read || !read.d || !read.w || !read.h || !frameHasPixels(read)) return trophyFrame();
    const raw = { d: new Uint8ClampedArray(read.d), w: read.w, h: read.h, x: read.x, y: read.y };
    F.trophySlot = {
      raw: raw, box: box, canvasW: ref.width, canvasH: ref.height,
      at: at, settled: !!settled, nodePresent: !!nodePresent,
    };
    return F.trophySlot;
  }

  /** Is a prompt on screen right now? A diagnostic field only; never stored as an error. */
  function trophyPromptState() {
    let promptVisible = false;
    try { promptVisible = !!(castPromptBubble() || reelPromptBubble()); } catch (e) {}
    return { promptVisible: promptVisible, surfaceAtEnd: promptVisible ? 'prompt' : null };
  }

  function trophySnapshotDiag() {
    const s = F.trophySlot;
    if (!s) return { present: false, at: 0, settled: false, nodePresent: false, source: null, ageMs: null };
    return {
      present: true, at: s.at, settled: !!s.settled, nodePresent: !!s.nodePresent,
      source: 'snapshot', ageMs: Math.max(0, Math.round(now() - s.at)),
    };
  }

  /**
   * One builder for every capture-path diagnostic: the ring entry and the common event payload
   * read the same collected fields, so timeout, capture-failed and ring records cannot drift.
   * Callers add event-only fields (for example `elapsedMs` or `promptVisible`) to `event`.
   */
  function trophyDiagBuild(phase, reason, info, ink, node, mismatch) {
    const probe = node || cardNodeState(false);
    const prompt = trophyPromptState();
    const entry = {
      t: Math.round(now()),
      species: (info && info.species) || null,
      rarity: (info && info.rarity) || null,
      reason: reason || null,
      phase: phase,
      surfaceAtEnd: prompt.surfaceAtEnd,
      ink: ink || null,
      snapshot: trophySnapshotDiag(),
      cardNode: {
        available: !!probe.available,
        validated: !!(probe.available && probe.everSeen),
        everSeen: !!probe.everSeen,
        firstSeenAt: probe.firstSeenAt || 0,
        lastSeenAt: probe.lastSeenAt || 0,
        goneAt: probe.goneAt || 0,
        animFrame: probe.animFrame,
        childCount: probe.childCount,
        mismatch: !!mismatch,
      },
      inputs: inputEvidence(),
      promptVisible: prompt.promptVisible,
    };
    const event = {
      species: entry.species, rarity: entry.rarity, reason: entry.reason,
      surfaceAtEnd: entry.surfaceAtEnd, ink: entry.ink,
      snapshot: entry.snapshot, cardNode: entry.cardNode, inputs: entry.inputs,
    };
    return { entry: entry, event: event };
  }

  /** Push one entry into the bounded ring (max 10) and return it. */
  function pushTrophyDiag(entry) {
    const ring = F.trophyDiagRing || (F.trophyDiagRing = []);
    ring.push(entry);
    if (ring.length > TROPHY_DIAG_MAX) ring.shift();
    return entry;
  }

  /** The trophy diagnostics ring, oldest first (at most 10 entries). */
  function exportDiag() {
    return (F.trophyDiagRing || []).slice();
  }

  /**
   * Pre-text loss: a card node was seen during the pending catch and the attempt ended without
   * parsed text. Write one diagnostics entry and leave a reference for the attempt-loss log;
   * no trophy record exists, so no captureError is created.
   */
  function noteAttemptLostDiag() {
    /** @type {any} */
    let node = null;
    try { node = cardNodeState(false); } catch (e) { node = null; }
    if (F.cardNodeFirstAt != null || F.cardNodeLastAt != null) {
      const entry = trophyDiagBuild('pre-text', 'card-dismissed-before-settle', null, null, node || undefined, false).entry;
      pushTrophyDiag(entry);
      F.lastTrophyDiag = { t: entry.t, reason: entry.reason, phase: entry.phase };
    } else {
      F.lastTrophyDiag = null;
    }
    clearTrophyFrame();
    return F.lastTrophyDiag;
  }
  /* --------------------------------------------- end trophy capture helpers ---- */

  F.recordCatch = function (card) {
    const rec = F.parseCatch();
    if (!rec) return 'pending';
    const info = describeCatch(rec);
    // A parsed card is already a landed catch. Cue the panel now, before the card-reveal settle
    // wait below can hold the sound for up to 2.5 s. Keep the cue once per pending attempt: this
    // function runs every frame until the card is settled and must not retrigger the chime.
    if (F.pendingWin && !F.pendingWin.catchCueSent && typeof F.onCatchCue === 'function') {
      try {
        F.onCatchCue({ species: rec.species, rarity: info.rarity, shiny: info.shiny, golden: info.golden });
        F.pendingWin.catchCueSent = true;
      } catch (e) {}
    }
    const settleOpts = captureSettleOpts(info.rarity);
    /** @type {HTMLCanvasElement | null} */
    let cardSurface = null;
    /** @type {{ x: number, y: number, w: number, h: number } | null} */
    let trophyBox = null;
    let settleTimedOut = false; // the 2500 ms cap ended the wait, not a steady frame
    /** @type {any} */
    let captureSlot = trophyFrame();
    let nodeGoneValidated = false;
    /** @type {string | null} */
    let earlyReason = null;
    let cardNodeMismatch = false;
    /** @type {boolean | null} */
    let cardNodeSeen = null;
    if (isTrophyCatch({ rarity: info.rarity, shiny: info.shiny, golden: info.golden })) {
      const settleMs = F.opts && F.opts.trophySettleMs != null ? F.opts.trophySettleMs : 2500;
      const animMs = F.opts && F.opts.trophyAnimMs != null ? F.opts.trophyAnimMs : 450;
      const ref = uiCanvas || gameCanvas;
      trophyBox = F.lastCardRect || (ref ? cardBox(ref.width, ref.height) : null);
      const at = now();
      if (!F.trophyWaitAt) F.trophyWaitAt = at;
      // Card-node probe: an optional presence hint. `validated` means the node matched a strict
      // pixel card once this session. The window timeline says whether it was seen for this card.
      let probe = cardNodeState(false);
      let validated = !!(probe && probe.available && probe.everSeen);
      const nodePresent = !!(probe && probe.present);
      const windowSeen = F.cardNodeFirstAt != null;
      F.lastCardInnerRaw = null;
      const picked = pickSettledCardSurface(trophyBox, settleOpts);
      cardSurface = picked ? picked.surface : null;
      if (picked && probe && probe.available && probe.present) {
        probe = cardNodeState(true);
        validated = !!(probe && probe.available && probe.everSeen);
      }
      cardNodeSeen = probe && probe.available ? validated : null;
      // Strict card pixels while the validated probe says the node is absent are a probe/card
      // mismatch: fail closed and keep the pixel ink for diagnostics.
      if (validated && !nodePresent && picked) {
        cardNodeMismatch = true;
        cardSurface = null;
        captureSlot = null; // mismatch fails closed even when an earlier tick stored a slot
        F.trophySlot = null;
      }
      // One-slot sampling starts only after trophy text parses. A validated node present samples a
      // plausible frame; a validated node absent samples nothing; else only a settled frame.
      if (trophyBox && ref) {
        const innerRaw = F.lastCardInnerRaw && F.lastCardInnerRaw.d ? F.lastCardInnerRaw : null;
        const innerInk = innerRaw ? cardInkMetrics(innerRaw) : null;
        const plausible = !!innerInk && isCardFramePlausible(innerInk);
        if (validated ? (nodePresent && plausible) : !!picked) {
          captureSlot = sampleTrophyFrame(at, trophyBox, ref, !!picked, nodePresent) || captureSlot;
        }
      }
      if (validated && !nodePresent) {
        // Validated probe and node absent: no snapshot is accepted. A node seen in this window
        // ended the card, so end the wait now; a node never seen waits out the cap.
        const usable = captureSlot && (captureSlot.nodePresent || captureSlot.settled) ? captureSlot : null;
        nodeGoneValidated = true;
        if (usable) {
          cardSurface = ref;
          if (!usable.settled) settleTimedOut = true; // flagged fallback only; strict when settled
        } else if (windowSeen) {
          captureSlot = null;
          cardSurface = null;
          earlyReason = 'card-dismissed-before-settle';
        } else if (at - F.trophyWaitAt < settleMs) {
          nodeGoneValidated = false;
          return 'trophy-wait';
        } else {
          captureSlot = null;
          cardSurface = null;
          earlyReason = 'no-card-frame';
        }
      } else if (cardSurface) {
        if (!F.trophySettledAt) F.trophySettledAt = at;
        // A dark Secret card can pass the 2% cream gate while its reveal is still scaling it up.
        // The gate reads colour shares only, so require two nearly identical frames at least
        // 180 ms apart here (the longer hold clears an overshoot bounce). The frame comes from the
        // same read as the gate, so this adds no extra canvas read. The 2500 ms settle cap still
        // wins, so a shimmering card is not lost. Billy Bass is the only fish with animated card
        // art (about 6 fps), so its frames never match; skip the steady hold for it and keep the
        // reveal wait and the cap.
        const steady = hasAnimatedCardArt(rec.species)
          ? { state: null, ready: true }
          : cardFrameSteady(F.trophyCore, picked ? picked.raw : null, at);
        F.trophyCore = steady.state;
        if (at - F.trophyWaitAt < settleMs && (!steady.ready || (animMs > 0 && at - F.trophySettledAt < animMs))) {
          return 'trophy-wait';
        }
        if (at - F.trophyWaitAt >= settleMs) settleTimedOut = true;
      } else {
        resetTrophyGate();
        if (at - F.trophyWaitAt < settleMs) return 'trophy-wait';
        // The gate missed at the settle cap: use the current frame for the flagged fallback.
        cardSurface = ref;
        settleTimedOut = true;
        // Name the actual gate that failed; the old line only said "timeout", which cannot tell a
        // dark Secret card (low cream) from a white flash or a mid-flip frame.
        const inner = innerCardBox(trophyBox, 0.6);
        const raw = ref && inner ? readCanvasPixels(ref, inner.x, inner.y, inner.w, inner.h) : null;
        const diag = trophyDiagBuild('settle-timeout', 'inner-not-settled', { species: rec.species, rarity: info.rarity }, raw ? cardInkMetrics(raw) : null, probe, cardNodeMismatch);
        pushTrophyDiag(diag.entry);
        L('trophy settle timeout', Object.assign(diag.event, { elapsedMs: Math.round(at - F.trophyWaitAt) }));
      }
    } else {
      // A non-trophy catch has no capture exit; drop the card-node window so a later loss cannot
      // report this catch's timeline as its own pre-text diagnostic.
      F.cardNodeFirstAt = null; F.cardNodeLastAt = null; F.cardNodeGoneAt = null;
    }
    resetTrophyWait();
    clearResultMissing('catch card');
    F.txtAt = now();
    // A parsed catch proves the character was seated and fishing, whatever the watchdog last
    // concluded. Without this, a long attempt or a slow card leaves the flag set and the session
    // pauses on seat until a prompt (or the seat probe) clears it.
    F.needsSeat = false;                                    // a parsed catch: the character is seated
    // The card prints a rarity word only for non-common fish. Fill the blank from the catalogue
    // and carry the source, never a pixel guess.
    if (!rec.rarity) rec.rarity = info.rarity;
    const row = Object.assign({ t: Date.now(), frac: card && card.frac }, rec);
    row.rarity = info.rarity;
    row.raritySource = info.derived ? 'catalogue' : 'card';
    row.shiny = info.shiny;
    row.golden = info.golden;
    row.profile = logProfile;
    // The panel already chimed from onCatchCue; do not replay the motif at the end of the settle
    // wait. If no early cue was available, onCatch keeps its fallback chime.
    row.catchCued = !!(F.pendingWin && F.pendingWin.catchCueSent);
    F.catches.push(row);
    // A sequence, not the ring's length: the session's no-catch clock (panel -> session.js) only
    // advances on a strictly larger fact, so a 400-row display ring froze it after 400 fish.
    F.stats.catchSeq = (F.stats.catchSeq || 0) + 1;
    if (F.catches.length > 400) F.catches.shift();
    L('catch logged', { species: row.species, rarity: row.rarity, derived: info.derived, shiny: info.shiny, quality: row.quality, weight: row.weight, value: row.value });
    // Local ledger: the only history the server-free install keeps. Never allowed to throw.
    try {
      const book = addToLog(loadLedger(), info, Date.now());
      trimLog(book, 60);
      if (!saveLedger(book)) L('ledger not saved (storage blocked or full)');
    } catch (e) { L('ledger failed', { err: String((e && e.message) || e) }); }
    // Parsed catch text is the only oracle in this system: it closes the fish attempt that earned it.
    if (F.pendingWin) {
      const pr = F.pendingWin;
      pr.cardMs = pr.closedAt != null ? Math.round(now() - pr.closedAt) : null;
      pr.landed = true;
      clearPendingWin();
    }
    if (F.attempt) {
      F.attempt.species = row.species;
      F.attempt.rarity = row.rarity;
      resolveAttempt('caught', now(), null);
    }
    if (F.logUrl) {
      try {
        fetch(F.logUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(row) }).catch(function () {});
      } catch (e) {}
    }
    if (typeof F.onCatch === 'function') { try { F.onCatch(row); } catch (e) {} }
    if (isTrophyCatch(row) && typeof F.onTrophy === 'function') {
      let trophyFinished = false;
      let trophyCardHeld = false;
      const finish = (blob, reason, meta) => {
        if (trophyFinished) return;
        trophyFinished = true;
        const deferredTap = trophyCardHeld;
        trophyCardHeld = false;
        resetTrophyWait();
        const why = blob ? null : (reason || 'no-png');
        /** @type {any} */
        let diagNode = null;
        try { diagNode = cardNodeState(false); } catch (e) { diagNode = null; }
        const diagInk = F.lastCardInnerRaw && F.lastCardInnerRaw.d ? cardInkMetrics(F.lastCardInnerRaw) : null;
        const diag = trophyDiagBuild('capture', why, { species: row.species, rarity: row.rarity }, diagInk, diagNode || undefined, cardNodeMismatch);
        const entry = diag.entry;
        pushTrophyDiag(entry);
        if (meta) { meta.cardNodeSeen = cardNodeSeen; meta.cardNodeMismatch = cardNodeMismatch; }
        if (!blob) L('trophy capture failed', Object.assign(diag.event, { promptVisible: entry.promptVisible }));
        else if (meta && meta.clipped) L('trophy capture edge-clipped', {
          species: row.species, rarity: row.rarity, extra: meta.extra, source: meta.source,
          box: meta.box, crop: meta.crop, output: meta.output
        });
        else if (meta && meta.artClipped) L('trophy capture art-trimmed', {
          species: row.species, rarity: row.rarity, source: meta.source
        });
        try { F.onTrophy(row, blob, why, meta); } catch (e) {}
        // The loop leaves the card open during the one retry so the later frame can still be
        // read. Once the retry stores or fails, close the card here; otherwise it would stay up.
        if (deferredTap && card && card.cx != null && card.cy != null) {
          try { tap(card.cx, card.cy); } catch (e) {}
        }
        clearTrophyFrame();
      };
      /** @param {number} attempt */
      const runCapture = (attempt) => {
        if (!cardSurface && !captureSlot) {
          finish(null, earlyReason || 'no-card-frame', null);
          return;
        }
        // When the settle cap ran out the card never settled in time, so the first attempt may
        // store a plausible frame as a flagged late fallback. A later retry keeps that fallback.
        const lateFallback = settleTimedOut || attempt > 0;
        let goneNow = nodeGoneValidated;
        try {
          const p = cardNodeState(false);
          if (p && p.available && p.everSeen && !p.present) goneNow = true;
        } catch (e) {}
        const nodeReason = earlyReason || (F.cardNodeFirstAt != null ? 'card-dismissed-before-settle' : 'no-card-frame');
        try {
          captureCardBlob(card, cardSurface || uiCanvas || gameCanvas, (blob, reason, meta) => {
            // A gone validated node has no usable frame: only a gate miss maps to the node reason;
            // encoder reasons from a slot/canvas frame pass through.
            if (!blob && reason === 'inner-not-settled' && goneNow) {
              finish(null, nodeReason, meta);
              return;
            }
            // Any card can still be finishing its reveal at the settle deadline. A gate miss gets
            // one short retry on the same card box, with a larger gate sample; the retry also
            // accepts a flagged late fallback, so a second gate miss still leaves a PNG.
            if (!blob && shouldRetryCapture(reason, attempt) && !goneNow) {
              // A live catch card is dismissed on the frame after recordCatch returns 'logged',
              // and a WebGL readback is only valid inside the renderer's post-render tick. Hold
              // the card and let the loop run the one retry on the first rendered frame at or
              // after 180 ms; a timer outside that frame reads cleared pixels (all zero) on the
              // live WebGL canvas. The watchdog still finishes the catch if frames stop.
              trophyCardHeld = true;
              F.trophyRetryPending = true;
              F.trophyRetryAt = now() + 180;
              F.trophyRetryDue = () => {
                F.trophyRetryDue = null;
                try { runCapture(attempt + 1); } catch (e) { finish(null, 'capture-threw', null); }
              };
              if (F.trophyRetryTimer) clearTimeout(F.trophyRetryTimer);
              F.trophyRetryTimer = setTimeout(() => {
                F.trophyRetryTimer = null;
                if (!F.trophyRetryPending) return;
                F.trophyRetryDue = null;
                finish(null, 'capture-retry-no-frame', null);
              }, 1000);
              return;
            }
            finish(blob, reason, meta);
          }, {
            settle: settleOpts, box: trophyBox, slot: captureSlot,
            allowFallback: lateFallback, gateFrac: lateFallback ? 0.78 : 0.6
          });
        } catch (e) {
          L('trophy capture failed', { species: row.species, rarity: row.rarity, reason: 'capture-threw', err: String((e && e.message) || e) });
          finish(null, 'capture-threw', null);
        }
      };
      runCapture(0);
    }
    return 'logged';
  };


  /* --------------------------------------------------------- rim mask ---- */
  /**
   * The dial search tests ~99,000 rim samples per attempt (225 centres x 22 radii x 20 angles).
   * Measured live 2026-10-28: 83 ms per call, 8 calls a second - two thirds of the main thread, and
   * the reason the page fell to 16-32 fps whenever no dial was on screen. Three costs, all
   * removable without touching the geometry: Math.cos/sin per sample (measured 14 ms), a 4-element
   * array per sample (10 ms), and re-testing the same pixels for every candidate circle. So the
   * direction tables are built once, the predicates read the buffer by index, and one pass marks
   * every rim pixel for the search to count.
   */
  const RIM_C20 = new Float64Array(20), RIM_S20 = new Float64Array(20);
  for (let k = 0; k < 20; k++) { const a = k * Math.PI / 10; RIM_C20[k] = Math.cos(a); RIM_S20[k] = Math.sin(a); }
  const RIM_C40 = new Float64Array(40), RIM_S40 = new Float64Array(40);
  for (let k = 0; k < 40; k++) { const a = k * Math.PI / 20; RIM_C40[k] = Math.cos(a); RIM_S40[k] = Math.sin(a); }
  const DIAL_N = 72, DIAL_C = new Float64Array(DIAL_N), DIAL_S = new Float64Array(DIAL_N);
  for (let k = 0; k < DIAL_N; k++) { const a = k * 2 * Math.PI / DIAL_N; DIAL_C[k] = Math.cos(a); DIAL_S[k] = Math.sin(a); }
  const PIN_F = [], PIN_C = [], PIN_S = [];
  for (let f = 0.58; f <= 0.881; f += 0.075) {
    for (let deg = -9; deg <= 9.1; deg += 4.5) {
      const a = deg * Math.PI / 180;
      PIN_F.push(f); PIN_C.push(Math.cos(a)); PIN_S.push(Math.sin(a));
    }
  }
  const PIN_N = PIN_F.length;
  // Candidate offsets for the whole-surface recovery. The blob is an ARC, so its bbox centre can
  // sit anywhere from the dial centre out to ~0.9R from it (an 85-degree sector's bbox centre is
  // much closer than 0.7R) - sweeping every ring is what makes the guess independent of where the
  // wedge happens to be. Each ring is sampled every ~6 px of arc, so the nearest candidate is at
  // most 3 px from the true centre at any distance. Built once, like the rim tables.
  // A 3× dial can put the bbox centre far from the widget centre, so the recovery checks rings
  // out to 160 px; the normal 1× case still starts at 0 and costs the same early candidates.
  const ANNULUS = [];
  for (let dist = 0; dist <= 160; dist += 4) {
    const n = dist === 0 ? 1 : Math.max(12, Math.ceil(2 * Math.PI * dist / 6));
    for (let k = 0; k < n; k++) {
      const rad = (k / n) * Math.PI * 2;
      ANNULUS.push({ dx: dist * Math.cos(rad), dy: dist * Math.sin(rad) });
    }
  }

  /** RIM() read off the buffer: the same predicate, without allocating a pixel array. */
  function isRim(d, i) {
    if (d[i + 3] <= 60) return false;
    const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    const mx = r0 > g0 ? (r0 > b0 ? r0 : b0) : (g0 > b0 ? g0 : b0);
    const mn = r0 < g0 ? (r0 < b0 ? r0 : b0) : (g0 < b0 ? g0 : b0);
    if (mx - mn > 22) return false;
    const lu = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
    return lu >= 158 && lu <= 246;
  }
  /** GRN() by index: nearest-tone match, wedge has to win by the same margin. */
  function isGreen(d, i) {
    if (d[i + 3] <= 60) return false;
    const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    const wr = r0 - 182, wg = g0 - 188, wb = b0 - 132;
    const w = wr * wr + wg * wg + wb * wb;
    if (w >= 1100) return false;
    const br = r0 - 142, bg = g0 - 138, bb = b0 - 111;
    return w * 1.8 < br * br + bg * bg + bb * bb;
  }
  /** PIN() by index. */
  function isPin(d, i) {
    if (d[i + 3] <= 60) return false;
    const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    return r0 > 185 && g0 > 85 && g0 < 165 && b0 < 135 && r0 - g0 > 55;
  }
  /**
   * One pass per read: 1 where a rim pixel sits, indexed y * w + x.
   *
   * The buffer is reused. A fresh 420x420 Uint8Array per recovery blob measured 2.04 MB/s of
   * allocation on its own - the same large-object pressure that made the whole page hitch.
   * Only one mask is live at a time (every caller finishes with it before the next read).
   */
  /** @type {Uint8Array | null} */
  let rimMaskBuf = null;
  function rimMask(r) {
    const d = r.d, n = r.w * r.h;
    if (!rimMaskBuf || rimMaskBuf.length < n) rimMaskBuf = new Uint8Array(n);
    /** @type {Uint8Array} */
    const m = rimMaskBuf;
    m.fill(0, 0, n);
    for (let p = 0, i = 0; p < n; p++, i += 4) if (isRim(d, i)) m[p] = 1;
    return m;
  }
  /** How many of `steps` rim directions around (cx, cy, R) land on a rim pixel. */
  function rimHits(m, r, cx, cy, R, cos, sin, steps) {
    const w = r.w, h = r.h, ox = r.x, oy = r.y;
    let hit = 0;
    for (let k = 0; k < steps; k++) {
      const x = Math.round(cx + R * cos[k]) - ox, y = Math.round(cy + R * sin[k]) - oy;
      if (x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]) hit++;
    }
    return hit;
  }

  /* ------------------------------------------------------------ dial ----- */
  /**
   * Find the dial near a hint: grey annulus + two-tone interior, else null.
   *
   * The widget sits in ONE place for a whole session, so a circle that locked before is tried first.
   * That matters because the hint can be wrong: false bubble detections (name tags, chat, the reel
   * panel) moved it 100 px off the real dial on 2026-10-29, and a +/-22 px search around a wrong
   * hint can never reach the dial. A hit costs one read and no mask; a miss falls through to the
   * search below with the same cost as before.
   */
  /**
   * Refine the best coarse circle and prove it is the dial. Shared by the hinted search and the
   * whole-surface recovery, so their validation can never diverge.
   */
  function finishLock(r, mask, best) {
    let bestR = best.R, bestN = -1;
    for (let R = Math.max(24, best.R - 8); R <= best.R + 8; R++) {
      const n = rimHits(mask, r, best.cx, best.cy, R, RIM_C40, RIM_S40, 40);
      if (n > bestN) { bestN = n; bestR = R; }
    }
    const geo = { cx: best.cx, cy: best.cy, R: bestR };
    const s = F.sample(geo);
    if (!s || !s.valid || s.ring < 0.75) return null;
    geo.width = s.width;
    return geo;
  }

  /**
   * The coarse scan: every candidate circle around the hint, scored by how many of its 20 rim samples
   * land on a rim pixel. Its own function because it was 30.28 ms a call in 3.8.2 while the same loop
   * standalone was 1.4 ms - living inside `lockDial` kept it out of optimised code, and function size
   * alone did not explain it (padding a bench function to 1,200 statements cost nothing).
   *
   * The scan is inlined over the mask rather than calling `rimHits` once per circle: on Gecko those
   * helper calls cost more than the whole search (31-33 ms against 8-11 ms, same answer, measured
   * 2026-10-29). 15/20, not 17 - see the note on the gate below.
   */
  function coarseScan(mask, rw, rh, ox, oy, hintX, hintY, half, step, C, S, rMin, rMax) {
    /** @type {{ cx: number, cy: number, R: number, score: number } | null} */
    let best = null;
    const lo = rMin == null ? 78 : Math.max(24, Math.round(rMin));
    const hi = rMax == null ? 120 : Math.max(lo, Math.round(rMax));
    for (let dy = -half; dy <= half; dy += step) {
      for (let dx = -half; dx <= half; dx += step) {
        const cx = Math.round(hintX + dx), cy = Math.round(hintY + dy);
        for (let R = lo; R <= hi; R += 2) {
          let hit = 0;
          for (let k = 0; k < 20; k++) {
            const x = Math.round(cx + R * C[k]) - ox, y = Math.round(cy + R * S[k]) - oy;
            if (x >= 0 && y >= 0 && x < rw && y < rh && mask[y * rw + x]) hit++;
          }
          // 15, not 17. The gate used to accept only 17 of 20 rim samples, and the live dial at a
          // 1680x1031 viewport measures EXACTLY 17 (R=96): one anti-aliased sample and the search
          // finds nothing while the dial is plainly on screen. Measured 2026-10-29: 1 lock in 20
          // minutes with the threshold at 17. The pin gate and the wedge requirement in sample()
          // are what reject non-dials, not this count.
          if (hit >= 15 && (!best || hit > best.score)) best = { cx, cy, R, score: hit };
        }
      }
    }
    return best;
  }

  /* The scan is also compiled as a standalone function at startup. In 3.8.2-3.8.5 the same loop took
   * 30 ms a call inside the userscript while the identical source eval'd in the page took 2.3 ms, and
   * 3.8.3's extraction into its own function changed nothing - so the difference is the instance's
   * compilation context, not the code. `new Function` gives the same source a fresh, small scope with
   * no closure at all (the direction tables are passed in for exactly that reason). If the page's CSP
   * forbids eval, the call throws and the literal function is used instead: same answer, old cost.
   */
  /** @type {any} */
  let scanDial = coarseScan;
  /** @type {any} */
  let scanCompiled = null;
  /** @type {string | null} */
  let scanCompileError = null;
  try {
    scanCompiled = new Function('"use strict"; return (' + coarseScan.toString() + ');')();
    scanDial = scanCompiled;
  } catch (e) {
    scanCompileError = String((e && e.message) || e);
  }

  F.lockDial = function (hintX, hintY, span) {
    detectorStats.dial.attempts++;
    const S = 240, hw = S / 2;
    // The span is how much the caller already distrusts its hint: +/-22 normally, wider after the
    // whole-surface recovery hands over a blob centre, and 2 px steps when the target is close.
    const half = span == null ? 22 : Math.max(0, Math.round(span));
    const step = half <= 12 ? 2 : 3;
    // The remembered circle is tried at most every memoEveryMs, not on every call. Tried every time
    // (3.8.6) it answered 38 of 4,611 calls - 0.8% - and cost 2.84 ms of a 6.48 ms call, because
    // step() asks for a dial ~4-6 times a second when there is nothing on screen. A miss is a full
    // sample() readback that the search below then repeats. Gating it keeps the recovery (a wrong
    // hint still finds the remembered widget, one gate-interval later) and drops the readback.
    const tNow = now();
    // Two conditions, counted separately: a dial must have been locked recently enough for the
    // remembered circle to still be a dial, and the readback itself is rate-limited.
    const recent = tNow - (F.lastLockAt || 0) <= MEMO_RECENT_MS;
    if (F.lastGeo && recent && tNow - (F.memoAt || 0) >= MEMO_EVERY_MS) {
      F.memoAt = tNow;
      const tMemo = now();
      const g = { cx: F.lastGeo.cx, cy: F.lastGeo.cy, R: F.lastGeo.R };
      const s = F.sample(g);
      perf.lockMemo += now() - tMemo;                 // the hit AND the miss: a miss still paid a read
      if (s && s.valid && s.ring >= 0.8) {
        g.width = s.width;
        if (!ghostBlocked(g, g.width, tNow, F.ghostGeo, F.opts)) {
          perf.lockMemoN++; F.lastLockAt = tNow;
          detectorStats.dial.memoHits++;
          noteDialHit(g, tNow);
          return g;
        }
      }
    } else if (F.lastGeo) {
      perf.lockMemoSkipped++;
      if (!recent) perf.lockMemoCold++;
    }
    const tGrab = now();
    const r = readUI(hintX - hw, hintY - hw, S, S);
    perf.lockGrab += now() - tGrab;
    if (!r) return null;
    // Mark the rim pixels once, then count them per candidate circle instead of re-testing the
    // same ~4,950 circles pixel by pixel (that was 83 ms a call; this is ~10 ms).
    const tMask = now();
    const mask = rimMask(r);
    perf.lockMask += now() - tMask;
    const rw = r.w, rh = r.h, ox = r.x, oy = r.y;
    const tScan = now();
    // A remembered radius is the strongest prior the hinted search has: the 3× live dial is
    // ~200 px, while the old 78–120 px band never contains it. ±25% keeps the search cheap and
    // still tolerates the fade-in/scale-in wobble.
    const lastR = Number(F.lastGeo && F.lastGeo.R) || Number(detectorStats.dial.lastR) || 0;
    const rMin = lastR > 0 ? Math.max(24, Math.round(lastR * 0.75)) : 78;
    const rMax = lastR > 0 ? Math.max(rMin, Math.round(lastR * 1.25)) : 120;
    const best = scanDial(mask, rw, rh, ox, oy, hintX, hintY, half, step, RIM_C20, RIM_S20, rMin, rMax);
    perf.lockScan += now() - tScan;
    if (!best) return null;
    const tRefine = now();
    const locked = finishLock(r, mask, best);
    perf.lockRefine += now() - tRefine;
    if (locked && ghostBlocked(locked, locked.width, tNow, F.ghostGeo, F.opts)) return null;
    if (locked) F.lastLockAt = tNow;                // a dial is up: the memo is worth a read again
    if (locked) noteDialHit(locked, tNow);
    return locked;
  };

  /** The wedge is the one green thing on the UI layer, and it has to survive a 4x downscale. */
  const GREEN_LOOSE = (d, i) => d[i + 3] > 60 && d[i + 1] > d[i + 2] + 30 && d[i + 1] >= d[i] - 5;

  /**
   * Is this blob's full-resolution bbox the right size to hold a wedge? The wedge is a sector up to
   * ~165 deg and ~0.55R-0.9R deep, so its bbox reaches ~1.8R per side - ~215 px at the largest dial.
   * The first version of this window capped H at 90 px from a guess, which rejects the real widget;
   * only specks and whole-surface washes are filtered here, and finishLock proves the circle.
   */
  function wedgeBoxOk(W, H, limit) {
    const cap = limit == null ? 340 : Math.max(24, Math.min(640, Math.round(limit)));
    return W >= 24 && H >= 24 && W <= cap && H <= cap;
  }

  /**
   * The 3× game view makes the wedge itself larger than the old 340 px cap. Scale the cap with the
   * visible canvas (575 px at 1285×822) but keep a ceiling: a full-layer green wash must still fail.
   */
  function wedgeLimit() {
    const css = uiCssSize();
    if (!css || !(css.w > 0) || !(css.h > 0)) return 340;
    return Math.max(340, Math.min(640, Math.round(0.7 * Math.min(css.w, css.h))));
  }

  function greenBlobs() {
    if (!snapshot()) return [];
    const out = [];
    const limit = wedgeLimit();
    // 6 quarter-scale pixels = 96 full-resolution ones. A 30-degree arc at the smallest dial is
    // still ~45 after the downscale; this only drops anti-aliasing speckle and thin fragments.
    for (const b of blobs(GREEN_LOOSE, 6)) {
      if (!wedgeBoxOk((b.x1 - b.x0 + 1) * SDOWN, (b.y1 - b.y0 + 1) * SDOWN, limit)) continue;
      out.push(b);
      if (out.length >= 3) break;
    }
    return out;
  }

  /**
   * Last-resort dial search. The hint can be wrong (no prompt yet, a false bubble earlier), and a
   * +/-22 px search around a wrong hint can never reach the widget: measured 2026-10-29, F.hint sat
   * at (739,369) while the dial was at (840,411). The wedge gives the position away: the dial's
   * centre lies somewhere on an annulus around the blob's bbox centre, so one boxed full-resolution
   * read tests that annulus with the same rim mask the normal search uses. Recovery
   * only: the caller gates it on a long stretch with no dial, and the throttle keeps it off the
   * per-frame path.
   */
  function dialAnywhere(force) {
    const t = now();
    // Backed off, not a fixed 900 ms: see dialFallbackWait. A panel recalibration passes force so
    // its own 10 s throttle owns the attempt instead of the per-frame fallback clock.
    if (!force && t - (F.dialAnyAt || 0) < dialFallbackWait(F.dialAnyFail, F.opts)) return null;
    F.dialAnyAt = t;
    detectorStats.dial.anywhereTries++;
    F.dialAnyNoTarget = false;
    const greens = greenBlobs();
    if (!greens.length) {
      // No green dial means there is nothing to find yet (a normal bite wait). This is not a
      // view-scale failure: counting it made three panel recalibrations stop a healthy run.
      F.dialAnyNoTarget = true;
      F.dialAnyFail = (F.dialAnyFail || 0) + 1;
      return null;
    }
    for (const b of greens) {
      const bw = (b.x1 - b.x0 + 1) * SDOWN;
      const bh = (b.y1 - b.y0 + 1) * SDOWN;
      const gx = Math.round((b.x0 + b.x1 + 1) * SDOWN / 2);
      const gy = Math.round((b.y0 + b.y1 + 1) * SDOWN / 2);
      // The wedge bbox is ~1.8R per side. A 3× dial needs a much larger read and radius band
      // than the old 420 px / 80–116 px recovery; keep the old band as a fallback for 1× views.
      const rGuess = Math.max(bw, bh) / 1.8;
      const S = Math.max(420, Math.min(900, Math.round(2 * (1.7 * rGuess + 20))));
      const hw = S / 2;
      const r = readUI(gx - hw, gy - hw, S, S);
      if (!r) continue;
      const mask = rimMask(r);
      const rLo = Math.max(24, Math.round(rGuess * 0.55));
      const rHi = Math.max(rLo, Math.round(rGuess * 1.25));
      /** @type {number[]} */
      const radii = [];
      for (let R = rLo; R <= rHi; R += 4) radii.push(R);
      for (let R = 80; R <= 116; R += 4) if (radii.indexOf(R) < 0) radii.push(R);
      /** @type {{ cx: number, cy: number, R: number, score: number } | null} */
      let best = null;
      for (const off of ANNULUS) {
        const cx = Math.round(gx + off.dx);
        const cy = Math.round(gy + off.dy);
        for (const R of radii) {
          const hit = rimHits(mask, r, cx, cy, R, RIM_C20, RIM_S20, 20);
          if (hit >= 15 && (!best || hit > best.score)) best = { cx, cy, R, score: hit };
        }
      }
      if (!best) continue;
      // The annulus is a coarse grid: refine the centre before the rim count is allowed to decide.
      let fine = best;
      for (let dy = -4; dy <= 4; dy += 2) {
        for (let dx = -4; dx <= 4; dx += 2) {
          for (let R = Math.max(24, best.R - 4); R <= best.R + 4; R += 2) {
            const hit = rimHits(mask, r, best.cx + dx, best.cy + dy, R, RIM_C20, RIM_S20, 20);
            if (hit > fine.score) fine = { cx: best.cx + dx, cy: best.cy + dy, R, score: hit };
          }
        }
      }
      const geo = finishLock(r, mask, fine);
      if (geo) {
        if (ghostBlocked(geo, geo.width, t, F.ghostGeo, F.opts)) continue;
        F.dialAnyFail = 0;
        F.dialAnyNoTarget = false;
        F.lastLockAt = t;
        noteDialHit(geo, t);
        F.lastGeo = { cx: geo.cx, cy: geo.cy, R: geo.R };
        F.hint = { x: geo.cx, y: geo.cy };
        try { saveDialMemory(geo); } catch (e) {}
        L('dial found anywhere', { cx: geo.cx, cy: geo.cy, R: geo.R, width: Math.round(geo.width) });
        return geo;
      }
    }
    F.dialAnyFail = (F.dialAnyFail || 0) + 1;
    detectorStats.dial.anywhereFails++;
    detectorStats.dial.lastFailAt = Math.round(t);
    return null;
  }

  /** Current recovery evidence, not a lifetime total: a real lock clears the counters above. */
  F.dialRecovery = function () {
    const s = detectorStats.dial;
    const fails = s.anywhereFails || 0;
    const tries = Math.max(s.anywhereTries || 0, fails);
    return {
      failed: fails >= 3 && fails / Math.max(tries, 1) >= 0.5,
      fails: fails,
      tries: tries,
      lastR: s.lastR == null ? null : s.lastR,
      lastInvalid: s.lastInvalid || null,
      lastFailAt: s.lastFailAt == null ? null : s.lastFailAt,
    };
  };

  /** Forced whole-surface recalibration for the panel. It never presses. */
  F.recalibrateDial = function () {
    try {
      const geo = dialAnywhere(true);
      const r = F.dialRecovery();
      return { ok: !!geo, noTarget: !!F.dialAnyNoTarget, geo: geo || null, failed: r.failed, fails: r.fails, tries: r.tries, lastR: r.lastR, lastInvalid: r.lastInvalid, lastFailAt: r.lastFailAt };
    } catch (e) {
      const r = F.dialRecovery();
      return { ok: false, noTarget: false, geo: null, failed: r.failed, fails: r.fails, tries: r.tries, lastR: r.lastR, lastInvalid: r.lastInvalid, lastFailAt: r.lastFailAt,
        error: String((e && e.message) || e) };
    }
  };

  /**
   * One frame of dial state. Re-tests the rim over a small radius band so the dial's
   * fade-in / scale-in cannot drop the lock, then reads the wedge at 0.69R.
   */
  const dialSamples = new Uint8Array(DIAL_N);
  F.sample = function (geo) {
    const pad = 14, half = Math.round(Math.max(geo.R, 100) + pad);
    const r = readUI(geo.cx - half, geo.cy - half, half * 2, half * 2);
    if (!r) return null;

    const d = r.d, rw = r.w, rh = r.h, ox = r.x, oy = r.y;
    let bestR = geo.R, bestHit = -1;
    for (let dR = -6; dR <= 8; dR += 2) {
      const R = geo.R + dR;
      let hit = 0;
      for (let k = 0; k < 20; k++) {
        const x = Math.round(geo.cx + R * RIM_C20[k]) - ox, y = Math.round(geo.cy + R * RIM_S20[k]) - oy;
        if (x >= 0 && y >= 0 && x < rw && y < rh && isRim(d, (y * rw + x) * 4)) hit++;
      }
      if (hit > bestHit) { bestHit = hit; bestR = R; }
    }
    const ring = bestHit / 20;
    if (bestHit >= 15) geo.R = bestR;

    const n = DIAL_N, rr = Math.round(geo.R * 0.69);        // 63px at the measured R~91
    const b = dialSamples;
    let greenN = 0;
    for (let k = 0; k < n; k++) {
      // 0 = 12 oclock, clockwise
      const x = Math.round(geo.cx + rr * DIAL_S[k]) - ox, y = Math.round(geo.cy - rr * DIAL_C[k]) - oy;
      const inside = x >= 0 && y >= 0 && x < rw && y < rh;
      // 1 = wedge, 2 = pin (wildcard), 0 = disc base. Only the pin own +-10 deg band is
      // blanked; a stray orange elsewhere must not manufacture a phantom arc.
      const nearPin = k <= 2 || k >= n - 2;
      const v = inside && isGreen(d, (y * rw + x) * 4) ? 1 : (nearPin ? 2 : 0);
      if (v === 1) greenN++;
      b[k] = v;
    }
    // The pin is fixed at 12 oclock and always painted, so it doubles as a geometry check:
    // if no orange appears anywhere in that band, this circle is not the dial.
    let pinN = 0;
    for (let k = 0; k < PIN_N; k++) {
      const pr = geo.R * PIN_F[k];
      const x = Math.round(geo.cx + pr * PIN_S[k]) - ox, y = Math.round(geo.cy - pr * PIN_C[k]) - oy;
      if (x >= 0 && y >= 0 && x < rw && y < rh && isPin(d, (y * rw + x) * 4)) pinN++;
    }
    if (!pinN) return { ring, valid: false, greenN, pin: false };
    if (greenN < 3) return { ring, valid: false, greenN };
    // Every circular run of non-zero samples (1 = wedge, 2 = pin wildcard).
    const runs = [];
    for (let i = 0; i < n; i++) {
      if (!b[i] || b[(i - 1 + n) % n]) continue;
      let len = 0;
      while (len < n && b[(i + len) % n]) len++;
      if (len < n) runs.push({ s: i, l: len });
    }
    if (!runs.length) return { ring, valid: false, greenN };

    // The pin paints over the wedge at 12 oclock, so it splits ONE arc into two runs. Merging
    // runs separated only by wildcards restores the real arc; without it the tracked midpoint
    // floored about 12 deg short of the pin and no press could ever be centred.
    const runsM = [];
    for (const r0 of runs) {
      const last = runsM[runsM.length - 1];
      if (last) {
        const gap = (r0.s - (last.s + last.l) + n) % n;
        let ok = gap > 0 && gap <= 4;
        for (let k = 0; k < gap && ok; k++) if (b[(last.s + last.l + k) % n] !== 2) ok = false;
        if (ok) { last.l += gap + r0.l; continue; }
      }
      runsM.push({ s: r0.s, l: r0.l });
    }
    if (runsM.length > 1) {
      const first = runsM[0], last = runsM[runsM.length - 1];
      const gap = (first.s - (last.s + last.l) + n) % n;
      let ok = gap > 0 && gap <= 4;
      for (let k = 0; k < gap && ok; k++) if (b[(last.s + last.l + k) % n] !== 2) ok = false;
      if (ok) { last.l += gap + first.l; runsM.shift(); }
    }

    // Trim wildcard-only edges, then keep only plausible wedge widths.
    const stepDeg = 360 / n;
    const cand = [];
    for (const r0 of runsM) {
      let s = r0.s, l = r0.l;
      while (l > 0 && b[s % n] === 2) { s++; l--; }
      while (l > 0 && b[(s + l - 1) % n] === 2) l--;
      if (l < 2) continue;
      const width = l * stepDeg;
      if (width < 30 || width > 200) continue;                        // merged arc is ~165 deg
      const start = (s % n) * stepDeg;
      cand.push({ start, width, mid: (start + width / 2) % 360 });
    }
    if (!cand.length) return { ring, valid: false, greenN, runs: runs.length };

    // Pick the arc that CONTINUES the tracked one. Choosing the longest run latched onto a
    // second green region about 125 deg away whenever noise nudged the lengths, which is why
    // the midpoint jumped instead of rotating.
    const dt = geo._mt == null ? 0 : now() - geo._mt;
    const step = geo._om != null && dt > 0 && dt < 200 ? geo._om * dt / 1000 : 0;
    const tracked = geo._mid != null;
    let best = cand[0], bestD = 0;
    if (tracked) {
      bestD = 1e9;
      const want = geo._mid + step;
      for (const c of cand) {
        let d = c.mid - want;
        while (d > 180) d -= 360;
        while (d < -180) d += 360;
        if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = c; }
      }
      // Further than a quarter turn from where it should be: a different object, not a
      // rotation. Reject the frame instead of reporting a bogus angle.
      if (bestD > 90) return { ring, valid: false, greenN, jump: Math.round(bestD) };
    } else {
      for (const c of cand) if (c.width > best.width) best = c;
    }

    const start = best.start, width = best.width, mid = best.mid;

    // Spin rate: least-squares over the last ~200 ms of DISTINCT frames (unwrapped, no
    // deadband, no 600 deg/s clamp). The one-frame delta this replaces froze at slow spin,
    // held a stale fast value, and clipped the 746 deg/s dials this game actually uses.
    const tNow = now();
    if (!geo._hist) geo._hist = [];
    const hist = geo._hist;
    const lastPt = hist[hist.length - 1];
    if (!lastPt || tNow - lastPt.t >= 4 || Math.abs(wrap180(mid - lastPt.mid)) >= 0.2) {
      hist.push({ t: tNow, mid });
      while (hist.length > 12) hist.shift();
    }
    const fit = fitOmega(hist, { now: tNow, maxAgeMs: 200, limit: 1500, minSpanMs: 12 });
    const midOmega = fit ? fit.omega : null;      // d(mid)/dt, used to track the wedge
    const omega = deltaOmega(midOmega);           // d(delta)/dt, what planPress/newTriangle use
    geo._mid = mid; geo._mt = tNow; geo._om = midOmega; geo._fit = fit;

    // Signed distance from the wedge midpoint to the pin: 0 means aligned. Since delta = -mid,
    // its rate is -d(mid)/dt; that conversion is the one deltaOmega() exists for.
    const delta = wrap180(0 - mid);

    // Lead: where the midpoint will be when a dispatched event is processed.
    const lead = ((F.opts && F.opts.leadMs) || 0) / 1000;
    const pred = omega == null ? delta : wrap180(delta + omega * lead);

    return {
      ring, valid: true, start, width, mid, delta, pred, omega, t: tNow, fit,
      tracked, runs: runs.length, greenN, R: geo.R,
    };
  };

  // Count samples without touching their meaning. A miss and an invalid frame are different facts:
  // the first is a read failure, the second says the circle/palette was present but unreadable.
  const sampleRaw = F.sample;
  F.sample = function (geo) {
    const out = sampleRaw.apply(this, arguments);
    detectorStats.dial.samples++;
    if (!out) noteDialInvalid('read');
    else if (!out.valid) noteDialInvalid(out.pin === false ? 'no-pin' : (out.greenN < 3 ? 'no-green' : (out.jump != null ? 'jump' : 'no-wedge')));
    return out;
  };

  /* ------------------------------------------------------- pressing ----- */
  /* Dial/press state transitions and stepFrame live in src/loop.js (AutoFishLoop). */
  function cancelPend() {
    loopCancelPend(F, loopIo);
  }

  /**
   * The game can accept a winning attempt and then never deliver its `$fishing-result`: win()
   * disables input with the `waiting-for-result` reason and only onFishingResult clears it. No
   * amount of casting can recover that client-side lock, and the seat-hold probe would otherwise
   * keep pressing Space forever. Latch the missing result instead; a late card/prompt clears it,
   * and so does a reload of the tab.
   *
   * The rule for the game (spec 2026-12-20): the game is never written to. The one exception is
   * `inPlaceUnlock` below. It is off by default, and it calls the game's own no-result handler a
   * single time per catch, only after `inPlaceUnlockDue` measured the `waiting-for-result` lock
   * and every other guard held. Reading the game (its prompts, its FishingManager, its input
   * lock) has always been allowed and is not a write.
   */

  function clearPendingWin() {
    F.pendingWin = null;
    F.cardWait = null;
    resetTrophyWait();
    F.textCardAt = 0;
    closeInputWindow();
  }

  /* ------------------------- in-place recovery of a latched catch --------- */
  // The one place the core calls into the game, and only while the switch `opts.inPlaceRecover`
  // is on. It offers the game its no-result path for the latched catch the loop just cleared
  // through `inPlaceUnlockDue`, then watches for a moment: the result lock gone and the cast
  // prompt back. The next loop tick sees that prompt, clears the latch through the normal path and
  // taps it. Anything else is a logged failure that leaves the latch, the hold and the reload as
  // they were. The watch lives on `F`, not in a closure, so a sliced-out `F.start`/`F.stop` sees it.
  var IN_PLACE_UNLOCK_VERIFY_MS = 2000;   // how long the lock and the cast prompt get to come back
  var IN_PLACE_UNLOCK_POLL_MS = 250;

  /** The live FishingManager, or null when the game cannot be read right now. Never throws. */
  function stuckManager() {
    try {
      return fishingManager(castGame());
    } catch (e) {
      return null;
    }
  }

  /**
   * @param {number} t the loop time at which the loop made its decision
   */
  function inPlaceUnlock(t) {
    const rec = F.inPlaceUnlockAttempt;
    if (!rec || F.inPlaceUnlockBusy) return;
    F.inPlaceUnlockBusy = true;
    if (!F.stats) F.stats = {};
    const heldAt = function () {
      return F.pendingWin && F.pendingWin.closedAt != null ? F.pendingWin.closedAt : rec.at;
    };
    const done = function (ok, why) {
      if (F.inPlaceWatch) { clearTimeout(F.inPlaceWatch.timer); F.inPlaceWatch = null; }
      F.inPlaceUnlockBusy = false;
      const key = ok ? 'inPlaceUnlocks' : 'inPlaceUnlockFails';
      F.stats[key] = (F.stats[key] || 0) + 1;
      F.lastInPlaceUnlock = {
        n: rec.n, at: rec.at,
        heldMs: Math.max(0, Math.round(rec.at - heldAt())),   // how long the game had been locked
        verifyMs: Math.max(0, Math.round(now() - rec.at)),
        ok: !!ok, why: why || null,
      };
      L(ok ? 'in-place unlock' : 'in-place unlock failed', F.lastInPlaceUnlock);
      // The outcome rides on the latch evidence, so the Diagnostics hold line and the receipt can
      // show how the catch ended. Only while that evidence is still this catch's.
      const ev = F.lastResultMissing;
      if (ev && ev.n === rec.n) {
        ev.recovered = ok ? 'in-place' : null;
        ev.recoverMs = F.lastInPlaceUnlock.verifyMs;
        ev.recoverWhy = ok ? null : F.lastInPlaceUnlock.why;
      }
    };
    const watch = function () {
      const fm = stuckManager();
      const lock = fm ? gameResultLock(fm) : null;
      const prompt = !!castPromptBubble();
      if (inPlaceUnlockVerified(lock, prompt)) { done(true, null); return; }
      if (now() - t < IN_PLACE_UNLOCK_VERIFY_MS) {
        F.inPlaceWatch = { timer: setTimeout(watch, IN_PLACE_UNLOCK_POLL_MS) };
        return;
      }
      done(false, lock && lock.held ? 'lock-held' : 'no-prompt');
    };
    const fm = stuckManager();
    const lock = fm ? gameResultLock(fm) : null;
    // The loop decided a moment ago; the game may have moved on since.
    if (!fm || !lock || !lock.held || typeof fm.onFishingResult !== 'function') { done(false, 'changed-before-call'); return; }
    L('in-place unlock call', { attempt: rec.n, heldMs: Math.round(rec.at - heldAt()), reasons: rec.reasons });
    try {
      fm.onFishingResult(null);
    } catch (e) {
      done(false, 'threw: ' + String(e && e.message ? e.message : e).slice(0, 80));
      return;
    }
    watch();
  }

  /**
   * A card-shaped panel arrived. That is a SIGHTING, not a catch: the panel that followed every
   * press turned out to be reel UI, so scoring off this function is what made 21 "wins" out of
   * 2 fish. Count it apart and let the parsed catch text decide.
   */
  function markShapeHit(t) {
    F.stats.shapeHits = (F.stats.shapeHits || 0) + 1;
    const rec = F.pendingWin;
    if (!rec) return;
    if (rec.cardMs == null && rec.closedAt != null) rec.cardMs = Math.round(t - rec.closedAt);
    rec.shapeSeen = true;
  }

  /* ----------------------------------------------------------- input ----- */
  function tap(x, y) {
    // Detectors and dial geometry now work in CSS pixels. cssPoint() still owns the canvas offset
    // and the backing-store mapping, so hand it the device-space equivalent of this CSS point.
    const c = uiCssSize();
    const sx = c ? c.sx : 1, sy = c ? c.sy : 1;
    const p = cssPoint(x * sx, y * sy, uiFrame());
    let el = document.elementFromPoint(p.x, p.y) || gameCanvas;
    // The panel sits above the game; if it covers the press point, aim at the canvas instead.
    if (el && el.closest && el.closest('#autofish-panel')) el = gameCanvas;
    if (!el) return false;
    const b = {
      bubbles: true, cancelable: true, composed: true,
      clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
    };
    el.dispatchEvent(new PointerEvent('pointerover', Object.assign({}, b, { buttons: 0 })));
    el.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, b, { buttons: 0 })));
    noteAutoInput('tap');
    el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, b, { buttons: 1, pressure: 0.5 })));
    el.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, b, { buttons: 0, pressure: 0 })));
    return true;
  }

  function space(where) {
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    const list = Array.isArray(where) ? where : [where];
    const target = function (w) {
      return w === 'canvas' ? (app ? app.renderer.canvas : gameCanvas)
        : w === 'document' ? document
        : w === 'body' ? document.body
        : window;
    };
    const init = {
      key: ' ', code: 'Space', keyCode: 32, which: 32, charCode: 32,
      bubbles: true, cancelable: true, composed: true,
    };
    // The game ignores a synthetic Space while the post-render hook is still on the stack. Send the
    // key pair from a normal task instead, so the post-catch REEL! prompt advances. A synthetic
    // event cannot report cancellation synchronously; return true like the old unprevented path.
    const key = function (type) {
      const ev = new KeyboardEvent(type, init);
      // Chrome ignores keyCode/which in the init dictionary. The game's input layer still reads
      // them, so define the legacy fields the same way travelKey() does.
      try {
        Object.defineProperty(ev, 'keyCode', { get: function () { return 32; } });
        Object.defineProperty(ev, 'which', { get: function () { return 32; } });
      } catch (e) { /* the init already carried both where the browser accepts them */ }
      return ev;
    };
    const fire = function () {
      for (let i = 0; i < list.length; i++) {
        try {
          const tgt = target(list[i]);
          tgt.dispatchEvent(key('keydown'));
          tgt.dispatchEvent(key('keyup'));
        } catch (e) { /* the target can disappear during a reload */ }
      }
    };
    noteAutoInput('space');
    try { setTimeout(fire, 0); } catch (e) { fire(); }
    return true;
  }

  /* ------------------------------------------------- actor input evidence ---- */
  /**
   * Who touched the page while a catch card was pending? AutoFish's own tap()/space() calls
   * record their timestamps; one passive capture listener records only `event.isTrusted`, the
   * event type and the time for pointerdown and Space keydown. No key values, text or other
   * payload is stored. The window opens when a pending catch starts (openInputWindow resets the
   * four timestamps) and closes when the card is logged or lost, the trophy frame clears, or the
   * session stops; recorded times stay readable for diagnostics after the window closes.
   */
  function inputEvidence() {
    return {
      lastTapAt: F.inputLastTapAt || 0,
      lastSpaceAt: F.inputLastSpaceAt || 0,
      trustedPointerAt: F.trustedPointerAt || 0,
      trustedSpaceAt: F.trustedSpaceAt || 0,
    };
  }

  function noteAutoInput(kind) {
    if (kind === 'tap') F.inputLastTapAt = now();
    else if (kind === 'space') F.inputLastSpaceAt = now();
  }

  function onTrustedPointer(ev) {
    try {
      if (!ev || ev.isTrusted !== true) return;
      if (F.inputWindowOpen) F.trustedPointerAt = now();
    } catch (e) {}
  }

  function onTrustedKey(ev) {
    try {
      if (!ev || ev.isTrusted !== true) return;
      const isSpace = ev.code === 'Space' || ev.key === ' ' || ev.keyCode === 32 || ev.which === 32;
      if (!isSpace) return;
      if (F.inputWindowOpen) F.trustedSpaceAt = now();
    } catch (e) {}
  }

  /** Open the card-pending actor window: reset the four times and attach the passive listener. */
  function openInputWindow() {
    F.inputLastTapAt = 0;
    F.inputLastSpaceAt = 0;
    F.trustedPointerAt = 0;
    F.trustedSpaceAt = 0;
    resetCardNodeWindow();
    F.inputWindowOpen = true;
    if (F.inputListenerOn) return;
    if (typeof window === 'undefined' || !window.addEventListener) return;
    try {
      window.addEventListener('pointerdown', onTrustedPointer, { capture: true, passive: true });
      window.addEventListener('keydown', onTrustedKey, { capture: true, passive: true });
      F.inputListenerOn = true;
    } catch (e) {}
  }

  /** Close the window: remove the listener; recorded times stay readable for diagnostics. */
  function closeInputWindow() {
    F.inputWindowOpen = false;
    if (!F.inputListenerOn) return;
    F.inputListenerOn = false;
    if (typeof window === 'undefined' || !window.removeEventListener) return;
    try {
      window.removeEventListener('pointerdown', onTrustedPointer, { capture: true });
      window.removeEventListener('keydown', onTrustedKey, { capture: true });
    } catch (e) {}
  }
  /* --------------------------------------------- end actor input evidence ---- */

  /**
   * D2 (TASK-2026-11-28-missions-claim-d2): press one DOM element — the only new input path.
   * Same PointerEvent trust as tap() above, aimed at an element (the Quests claim control)
   * instead of canvas pixels. It decides nothing: whether to press is autoClaimPass()'s job,
   * and a hidden tab is refused here too, same rule as the rest of the bot.
   */
  F.pressElement = function (el) {
    if (!el || !el.dispatchEvent) return false;
    if (!fishingVisible()) return false;
    /** @type {DOMRect | null} */
    let r = null;
    try { r = el.getBoundingClientRect(); } catch (e) { r = null; }
    const x = r ? r.left + r.width / 2 : 0;
    const y = r ? r.top + r.height / 2 : 0;
    const b = {
      bubbles: true, cancelable: true, composed: true,
      clientX: x, clientY: y, screenX: x, screenY: y,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
    };
    el.dispatchEvent(new PointerEvent('pointerover', Object.assign({}, b, { buttons: 0 })));
    el.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, b, { buttons: 0 })));
    el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, b, { buttons: 1, pressure: 0.5 })));
    el.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, b, { buttons: 0, pressure: 0 })));
    return true;
  };

  /**
   * A gift control gets the same PointerEvent trust as pressElement plus one MouseEvent click: the
   * app's React buttons bind onClick, while the quest claim control answered the pointer sequence.
   * A detached or zero-size control is refused, so a stale cached dialog cannot be clicked.
   */
  F.clickElement = function (el) {
    if (!el || !el.dispatchEvent) return false;
    if (!fishingVisible()) return false;
    if (el.isConnected === false) return false;
    try { if (el.getClientRects && !el.getClientRects().length) return false; } catch (e) { return false; }
    if (!F.pressElement(el)) return false;
    try {
      var r = el.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      el.dispatchEvent(new MouseEvent('click', {
        bubbles: true, cancelable: true, composed: true,
        clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: 0,
      }));
    } catch (e) { /* the pointer sequence is still the primary path */ }
    return true;
  };

  /* ----------------------------------------------------------- gift ----- */
  /* The world gift box is a white OPEN! bubble, not CAST!/REEL!, and its claim step is a DOM
   * dialog. Without this state machine the bubble was read as a cast (or refused as a tag), the
   * seat watchdog fired, and the session paused on "sit on a chair" while nothing cleared the box.
   * This path is deliberately narrow: it taps only a classified gift prompt, clicks only an exact
   * claim control whose dialog proves a Town Key, and otherwise holds with an honest reason. */
  /** The one zeroed counter shape; the probe and both refusal paths share it. */
  function emptyGiftStats() {
    return { skipped: 0, tagRefused: 0, artRejected: 0 };
  }

  function emptyGiftState() {
    return {
      stage: 'none', since: 0, tries: 0, claimTries: 0, openTries: 0, boxTries: 0, actionTries: 0, lastActAt: 0,
      candidate: null, candidateAt: 0, clean: 0, blocked: false, blockedReason: '',
      // A blocked hold is bounded: blockedAt ages it, retryUsed grants one extra attempt, and
      // escaped means the run must stand down. clicks is the per-box dialog-control budget.
      blockedAt: 0, blockedReadAt: 0, retryUsed: false, retries: 0, escaped: false, escapedAt: 0,
      escapeReason: '', clicks: 0,
      // The 'gift?' probe: a soft-ink gift-shaped prompt whose art band could not be read.
      suspectSpot: null, suspectAt: 0, suspectUntil: 0, suspects: 0,
      refusedAt: 0, refusedSeenAt: 0, refusedSpot: null, dialogKey: '', lastDialog: null, lastDomAt: 0, dialogSeen: false,
      // A tap needs a repeated sighting at one spot; a close control is used once per box.
      sight: null, sightAt: 0, sightN: 0, closeTries: 0,
      // One canvas-reveal dismissal per box: our own tap can open a box whose reward card is
      // painted on the canvas with no DOM dialog to claim. This is the only click it allows.
      revealTapped: false,
    };
  }

  /** Read-only gift facts: DOM dialog, the recent world prompt, and the bounded-attempt state. */
  F.readGift = function (dialog) {
    var d = dialog === undefined
      ? (typeof readGiftDialog === 'function' && typeof document !== 'undefined' ? readGiftDialog(document) : null)
      : dialog;
    var g = F.gift || {};
    var fresh = (F.opts && F.opts.giftPromptFreshMs) || 2500;
    var t = now();
    return {
      hidden: !fishingVisible(),
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      gameInventory: typeof F.gameInventoryOpen === 'function' ? !!F.gameInventoryOpen() : false,
      focus: false,
      dialog: d || null,
      prompt: g.candidate && g.candidateAt && t - g.candidateAt <= fresh ? { kind: 'gift' } : null,
      refusedMs: g.refusedSeenAt ? t - g.refusedSeenAt : null,
      lastActAt: g.lastActAt || 0,
      // A dialog may be dismissed after this episode clicked its own Claim, or after its Open
      // produced the current single-step result card (no Claim control remains).
      claimed: (g.claimTries || 0) > 0,
      opened: (g.openTries || 0) > 0 || (!!F.giftResultPendingAt && t >= F.giftResultPendingAt &&
        t - F.giftResultPendingAt <= ((F.opts && F.opts.giftResultPendingMs) || 300000)),
      tries: g.tries || 0,
      openTries: g.openTries || 0,
      boxTries: g.boxTries || 0,
      actionTries: g.actionTries || 0,
      now: t,
    };
  };

  /**
   * Clear the gift surface. DOM reads are cached for a quarter second while a gift is known; the
   * claim step is read every frame so a just-closed dialog cannot be clicked from a stale cache.
   */
  F.tryClearGift = function (t) {
    if (!F.gift) return false;
    if (!F.running || F.paused) return false;
    if (typeof planGiftClear !== 'function') return false;
    var dialog = F.gift.lastDialog || null;
    var throttle = (F.gift.stage === 'claim' || F.gift.stage === 'open' || F.gift.stage === 'close') ? 0 : (F.giftOpen ? 250 : 500);
    if (!F.gift.lastDomAt || t - F.gift.lastDomAt >= throttle) {
      dialog = typeof readGiftDialog === 'function' && typeof document !== 'undefined' ? readGiftDialog(document) : null;
      F.gift.lastDomAt = t;
      F.gift.lastDialog = dialog;
    }
    if (dialog && F.giftEpisode) {
      // Plain data only: this is the passive record the next real gift box needs. A dialog is
      // proof the prompt was real, so its episode must never be ignored as a false positive.
      F.giftEpisode.dialogSeen = true;
      F.giftEpisode.dialog = {
        text: String(dialog.text || '').slice(0, 160),
        controls: (dialog.controls || []).slice(0, 12).map(function (c) {
          return { text: String(c.text || ''), className: String(c.className || '') };
        }),
        townKey: !!dialog.townKey,
        paid: !!dialog.paid,
        profile: !!dialog.profile,
        upsell: !!dialog.upsell,
      };
    }
    var read = F.readGift(dialog);
    var plan = planGiftClear(read);

    // The owner pressed Skip. Do not act on that box and do not re-block on it: the run resumes as
    // soon as the dialog is gone. A dialog already up is matched by key; one that opens after Skip
    // (key null) is only held when it would otherwise block, so a real Town-Key card still claims.
    if (dialog && dialog.visible && F.giftSkip) {
      if (t >= F.giftSkip.until) {
        F.giftSkip = null;
      } else if (F.giftSkip.key) {
        if (String(dialog.key || '') === F.giftSkip.key) return true;
      } else if (plan.action === 'blocked') {
        return true;
      }
    }

    var actionGap = F.opts && F.opts.giftActionGapMs != null ? F.opts.giftActionGapMs : 1500;
    // The gap starts at the prompt/box tap too, not only after an Open: the first Open must wait
    // the same 1.5 s as the following Claim. A dialog appearing immediately is not chased.
    if (F.gift.lastActAt && t - F.gift.lastActAt < actionGap &&
      (F.gift.stage === 'claim' || F.gift.stage === 'open' ||
        plan.action === 'click-open' || plan.action === 'click-claim')) return true;
    if (F.gift.stage === 'open' && (!read.dialog || !read.dialog.visible)) {
      // Opening closes the inventory modal before the game's reward transition reopens the result
      // card. Keep the episode (and its openTries) across that gap; clearing here loses the proof
      // that this box was opened and turns the result into a fresh claim-control-missing hold.
      var resultWait = (F.opts && F.opts.giftResultWaitMs) || 30000;
      if (t - (F.gift.lastActAt || 0) < resultWait) return true;
      F.clearGift('dialog-cleared');
      return false;
    }
    if (F.gift.stage === 'claim' || F.gift.stage === 'close') {
      if (!read.dialog || !read.dialog.visible) {
        F.clearGift('dialog-cleared');
        return false;                                      // let the prompt detector look again
      }
    }

    // A block is a hold on input, not a reason to stop observing: findBubble still runs after this
    // returns false, so a removed prompt can release the hold without ever pressing the water.
    if (F.gift.blocked) {
      // A block is a bounded hold, not a terminal state. While the dialog is still up a safe,
      // in-budget action may recover it (a disabled claim became enabled, a second step appeared);
      // one extra attempt is allowed at 30 s; at 180 s the hold escapes with its evidence. A
      // click-budget block never recovers: its whole point is that the budget is spent.
      if (!F.gift.blockedAt) F.gift.blockedAt = t;
      var blockedAge = t - F.gift.blockedAt;
      var retryMs = (F.opts && F.opts.giftBlockedRetryMs) || 30000;
      var escapeMs = (F.opts && F.opts.giftBlockedEscapeMs) || 180000;
      var replanMs = (F.opts && F.opts.giftBlockedReplanMs) || 2500;
      var dialogVisible = !!(read.dialog && read.dialog.visible);
      var actionable = plan.action === 'click-claim' || plan.action === 'click-open' || plan.action === 'click-close';
      var cap = plan.action === 'click-close' ? 1 : 3;
      var used = plan.action === 'click-close' ? (F.gift.closeTries || 0) : (F.gift.actionTries || 0);
      var budgetOut = F.gift.blockedReason === 'click-budget' || (F.gift.clicks || 0) >= 6;
      var canRecover = dialogVisible && actionable && used < cap && blockedAge >= replanMs && !budgetOut;
      var canRetry = dialogVisible && actionable && used >= cap && !F.gift.retryUsed &&
        blockedAge >= retryMs && !budgetOut;
      if (dialogVisible) F.gift.blockedReadAt = t;
      if (canRecover || canRetry) {
        if (canRetry) {
          F.gift.retryUsed = true; F.gift.retries = (F.gift.retries || 0) + 1;
          if (plan.action === 'click-close') F.gift.closeTries = cap - 1; else F.gift.actionTries = cap - 1;
          L('gift hold retry', { action: plan.action, retries: F.gift.retries, ageMs: blockedAge });
        } else {
          L('gift hold recovered', { action: plan.action, ageMs: blockedAge });
        }
        F.gift.blocked = false; F.gift.blockedReason = ''; F.gift.blockedAt = 0; F.gift.blockedReadAt = 0;
        F.gift.stage = 'recheck'; F.giftBlocked = false;
        // fall through to the action below
      } else if (dialogVisible) {
        if (blockedAge >= escapeMs && !F.gift.escaped) {
          F.gift.escaped = true; F.gift.escapedAt = t;
          F.gift.escapeReason = F.gift.blockedReason || plan.reason || 'blocked';
          F.gift.stage = 'escaped';
          F.endGiftEpisode('escaped:' + F.gift.escapeReason);
          L('gift escape', {
            reason: F.gift.escapeReason, ageMs: blockedAge, retries: F.gift.retries || 0,
            dialog: read.dialog && read.dialog.controls,
          });
        }
        // Never press into a dialog we could not finish. The session stops on giftEscaped; this
        // return keeps the loop held until it does (or the owner presses Skip).
        return true;
      } else {
        if (blockedAge >= escapeMs) {
          var escapeWhy = F.gift.blockedReason || plan.reason || 'blocked';
          if (F.gift.candidate) F.ignoreGiftCandidate(F.gift.candidate, t, 'escape:' + escapeWhy);
          F.clearGift('escape:' + escapeWhy);
          L('gift escape', { reason: escapeWhy, ageMs: blockedAge, dialog: false });
          return false;
        }
        var promptRecent = !!(read.prompt && read.prompt.kind === 'gift');
        var refusedRecent = read.refusedMs != null && read.refusedMs < ((F.opts && F.opts.giftUnreadableMs) || 5000);
        if (!promptRecent && !refusedRecent) {
          F.gift.clean = (F.gift.clean || 0) + 1;
          if (F.gift.clean >= 2) {
            if (F.giftEpisode && F.giftEpisode.taps > 0 && !F.giftEpisode.dialogSeen &&
              !(F.gift.openTries || F.gift.claimTries) && F.gift.candidate) {
              F.ignoreGiftCandidate(F.gift.candidate, t, 'no-dialog');
            }
            F.clearGift('cleared');
            return false;
          }
        } else {
          F.gift.clean = 0;
        }
        return false;
      }
    }

    if (plan.action === 'click-claim' || plan.action === 'click-open' || plan.action === 'click-close') {
      // Open + Claim share one budget so a dialog cannot loop forever across two controls. The
      // final Close has its own single try: a reward card that lingers keeps the prompt hidden,
      // but dismissing the wrong thing twice would be worse than the honest hold. Every attempted
      // control click counts against one box-wide budget, so even a failing click cannot loop.
      if ((F.gift.clicks || 0) >= 6) {
        F.gift.blocked = true; F.gift.blockedReason = 'click-budget'; F.gift.stage = 'blocked';
        F.gift.blockedAt = t; F.giftOpen = true; F.giftBlocked = true;
        F.endGiftEpisode('blocked:' + F.gift.blockedReason);
        L('gift blocked', { reason: F.gift.blockedReason, clicks: F.gift.clicks, controls: read.dialog && read.dialog.controls });
        return true;
      }
      if (plan.action === 'click-close' && (F.gift.closeTries || 0) >= 1) {
        F.gift.blocked = true; F.gift.blockedReason = 'close-attempts'; F.gift.stage = 'blocked';
        F.gift.blockedAt = t;
        F.giftOpen = true; F.giftBlocked = true;
        F.endGiftEpisode('blocked:' + F.gift.blockedReason);
        L('gift blocked', { reason: F.gift.blockedReason, controls: read.dialog && read.dialog.controls });
        return true;
      }
      if (plan.action !== 'click-close' && (F.gift.actionTries || 0) >= 3) {
        F.gift.blocked = true; F.gift.blockedReason = 'gift-action-attempts'; F.gift.stage = 'blocked';
        F.gift.blockedAt = t;
        F.giftOpen = true; F.giftBlocked = true;
        F.endGiftEpisode('blocked:' + F.gift.blockedReason);
        L('gift blocked', { reason: F.gift.blockedReason, controls: read.dialog && read.dialog.controls });
        return true;
      }
      var claim = read.dialog && read.dialog.claim;
      var open = read.dialog && read.dialog.open;
      var close = read.dialog && read.dialog.close;
      var control = plan.action === 'click-open' ? open : (plan.action === 'click-close' ? close : claim);
      F.gift.clicks = (F.gift.clicks || 0) + 1;       // attempts, not successes: a failing click is still spent
      var ok = typeof F.clickElement === 'function' ? F.clickElement(control) : F.pressElement(control);
      if (ok) {
        F.gift.stage = plan.action === 'click-open' ? 'open' : (plan.action === 'click-close' ? 'close' : 'claim');
        F.gift.lastActAt = t; F.gift.clean = 0;
        if (plan.action !== 'click-close') F.gift.actionTries = (F.gift.actionTries || 0) + 1;
        if (plan.action === 'click-open') {
          F.gift.openTries = (F.gift.openTries || 0) + 1;
          // The result can reopen after a reward transition longer than the live hold; keep the
          // proof of this Open so a late result card is still safe to dismiss.
          F.giftResultPendingAt = t;
        }
        else if (plan.action === 'click-close') F.gift.closeTries = (F.gift.closeTries || 0) + 1;
        else F.gift.claimTries = (F.gift.claimTries || 0) + 1;
        if (plan.action === 'click-close') F.giftResultPendingAt = 0;
        F.gift.dialogKey = (read.dialog && read.dialog.key) || '';
        F.giftOpen = true; F.giftBlocked = false;
        L(plan.action === 'click-open' ? 'gift open' : (plan.action === 'click-close' ? 'gift close' : 'gift claim'), {
          key: F.gift.dialogKey, try: F.gift.actionTries,
          openTries: F.gift.openTries, claimTries: F.gift.claimTries, closeTries: F.gift.closeTries,
          controls: read.dialog && read.dialog.controls,
        });
        return true;
      }
      F.gift.blocked = true;
      F.gift.blockedReason = plan.action === 'click-open' ? 'open-click-failed'
        : (plan.action === 'click-close' ? 'close-click-failed' : 'claim-click-failed');
      F.gift.blockedAt = t; F.gift.stage = 'blocked'; F.giftOpen = true; F.giftBlocked = true;
      F.endGiftEpisode('blocked:' + F.gift.blockedReason);
      L('gift blocked', { reason: F.gift.blockedReason, controls: read.dialog && read.dialog.controls });
      return true;
    }
    if (plan.action === 'blocked') {
      F.gift.blocked = true; F.gift.blockedReason = plan.reason; F.gift.stage = 'blocked';
      F.gift.blockedAt = t;
      F.giftOpen = true; F.giftBlocked = true;
      F.endGiftEpisode('blocked:' + plan.reason);
      L('gift blocked', { reason: plan.reason, controls: read.dialog && read.dialog.controls });
      return true;
    }
    if (read.dialog && read.dialog.visible) {
      // Profile/upsell dialogs are not ours to click. Do not cast behind them either.
      if (plan.action === 'none' && !F.giftOpen) return false;
      return true;
    }
    if (F.giftOpen) {
      var live = !!(read.prompt && read.prompt.kind === 'gift');
      if (!live) {
        // A box opened by our own tap can show its reward only on the canvas. The game then draws
        // a result card, hides the cast prompt and waits for one click; no DOM dialog ever opens,
        // so the dialog path above cannot finish it and the old code ignored the box and stalled.
        // One click at the view centre closes the card. Bounded: once per box, and the normal
        // clean/ignore bookkeeping below still runs.
        if (!F.gift.revealTapped && !(read.dialog && read.dialog.visible) &&
          F.giftEpisode && F.giftEpisode.taps > 0 && !F.giftEpisode.dialogSeen &&
          !(F.gift.openTries || F.gift.claimTries) && F.gift.candidate) {
          var rc = typeof uiCssSize === 'function' ? uiCssSize() : null;
          var rx = rc && rc.w ? Math.round(rc.w / 2) : Math.round(F.gift.candidate.cx);
          var ry = rc && rc.h ? Math.round(rc.h / 2) : Math.round(F.gift.candidate.cy);
          var revealOk = tap(rx, ry);
          F.gift.revealTapped = true;
          if (F.giftEpisode) F.giftEpisode.revealTapped = 1;
          F.gift.lastActAt = t; F.gift.clean = 0;
          L('gift reveal click', { x: rx, y: ry, ok: revealOk, reason: 'no-dialog-prompt-gone', once: true });
          return true;
        }
        F.gift.clean = (F.gift.clean || 0) + 1;
        if (F.gift.clean >= 2) {
          if (F.giftEpisode && F.giftEpisode.taps > 0 && !F.giftEpisode.dialogSeen &&
            !(F.gift.openTries || F.gift.claimTries) && F.gift.candidate) {
            F.ignoreGiftCandidate(F.gift.candidate, t, 'no-dialog');
          }
          F.clearGift('cleared');
          return false;
        }
      } else {
        F.gift.clean = 0;
      }
    }
    return false;
  };

  /**
   * A classified OPEN! prompt: tap it once, bounded. The loop calls this before its cast branch,
   * so a gift bubble never becomes a CAST/REEL press and never clears needsSeat by accident.
   */
  F.noteGiftPrompt = function (b, t) {
    if (!b || !F.gift) return false;
    // A gift-shaped prompt whose art band could not be read is not a cast. Probe it briefly.
    if (b.kind === 'gift?') return F.noteGiftSuspect(b, t);
    if (b.kind !== 'gift') return false;
    var g = F.gift;
    // A single frame is not a box. The cast prompt already needs the same spot twice before it may
    // be clicked; a gift prompt needs that too, or one stray frame with coloured ink becomes a tap.
    var confirmMs = (F.opts && F.opts.giftConfirmMs) || 1200;
    var sameSpot = !!(g.sight && sameCandidate(g.sight, b) && t - (g.sightAt || 0) <= confirmMs);
    g.sight = { cx: b.cx, cy: b.cy, w: b.w, h: b.h };
    g.sightAt = t;
    g.sightN = sameSpot ? (g.sightN || 1) + 1 : 1;
    g.candidate = { cx: b.cx, cy: b.cy, w: b.w, h: b.h, colored: b.colored, gdark: b.gdark, via: b.via, art: b.art || null };
    g.candidateAt = t;
    g.refusedAt = 0; g.refusedSeenAt = 0;
    if (g.blocked) return true;
    if (g.stage === 'none') { g.stage = 'prompt'; g.since = t; }
    if (!F.giftEpisode) {
      F.giftEpisode = {
        at: t,
        candidate: { cx: b.cx, cy: b.cy, w: b.w, h: b.h, colored: b.colored, gdark: b.gdark, glyph: b.glyph, via: b.via },
        taps: 0, dialogSeen: false, dialog: null, outcome: 'seen', endedAt: null, ignoredAt: null,
      };
      if (!F.giftHistory) F.giftHistory = [];
      F.giftHistory.push(F.giftEpisode);
      if (F.giftHistory.length > 12) F.giftHistory.shift();
    }
    if (g.sightN < 2) {
      L('gift candidate sighted', { cx: b.cx, cy: b.cy, w: b.w, h: b.h, art: b.art || null });
      return true;                                  // hold the frame; the next sighting may tap
    }
    F.giftOpen = true;
    var gap = F.opts && F.opts.giftOpenGapMs != null ? F.opts.giftOpenGapMs : 1500;
    var maxTries = F.opts && F.opts.giftOpenTries != null ? F.opts.giftOpenTries : 3;
    if (t - (F.gift.lastActAt || 0) < gap) return true;
    // One bounded fallback: the bubble is the label, but the box sprite below it can own the
    // click. The prompt was already classified as a gift, and 'anywhere' means it was not found
    // in the normal box channel, so that case gets no blind box tap.
    if ((F.gift.tries || 0) >= 1 && !(F.gift.boxTries || 0) && b.via !== 'anywhere') {
      var bx = Math.round(b.cx);
      var by = Math.round(b.cy + (b.h || 0) * 1.6);
      var cssSize = typeof uiCssSize === 'function' ? uiCssSize() : null;
      var cw = cssSize ? cssSize.w : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.width : 0);
      var ch = cssSize ? cssSize.h : (typeof uiCanvas !== 'undefined' && uiCanvas ? uiCanvas.height : 0);
      if (cw > 0) bx = Math.max(0, Math.min(cw - 1, bx));
      if (ch > 0) by = Math.max(0, Math.min(ch - 1, by));
      var boxOk = tap(bx, by);
      F.gift.lastActAt = t; F.gift.boxTries = 1; F.gift.clean = 0;
      if (F.giftEpisode) F.giftEpisode.taps = (F.giftEpisode.taps || 0) + 1;
      L('gift box tap', { x: bx, y: by, ok: boxOk, promptTries: F.gift.tries });
      return true;
    }
    if ((F.gift.tries || 0) >= maxTries) {
      F.gift.blocked = true; F.gift.blockedReason = 'open-attempts'; F.gift.stage = 'blocked';
      F.gift.blockedAt = t; F.giftBlocked = true;
      F.endGiftEpisode('blocked:' + F.gift.blockedReason);
      L('gift blocked', { reason: F.gift.blockedReason });
      return true;
    }
    var ok = tap(b.cx, b.cy);
    F.gift.lastActAt = t; F.gift.tries = (F.gift.tries || 0) + 1; F.gift.clean = 0;
    if (F.giftEpisode) F.giftEpisode.taps = (F.giftEpisode.taps || 0) + 1;
    L('gift prompt tap', { x: b.cx, y: b.cy, w: b.w, h: b.h, ok, tries: F.gift.tries });
    return true;
  };

  /**
   * A gift-shaped prompt whose art band could not be read: hold the frame and re-read instead of
   * casting through it. Bounded twice: 2.5 s of holding per spot, then the spot is allowed to cast
   * for 30 s. This path never taps, never sets giftOpen and never pauses the session.
   */
  F.noteGiftSuspect = function (b, t) {
    if (!b || !F.gift) return false;
    var g = F.gift;
    var at = typeof t === 'number' ? t : now();
    var spot = { cx: b.cx, cy: b.cy, w: b.w, h: b.h };
    var same = !!(g.suspectSpot && sameCandidate(g.suspectSpot, b));
    if (same && g.suspectUntil) {
      if (at < g.suspectUntil) return false;        // suppressed: let the cast path have this spot
      g.suspectSpot = spot; g.suspectAt = at; g.suspectUntil = 0;   // cooldown over: probe again
      return true;
    }
    if (!same) {
      g.suspectSpot = spot; g.suspectAt = at; g.suspectUntil = 0;
      g.suspects = (g.suspects || 0) + 1;
      L('gift suspect', { cx: b.cx, cy: b.cy, w: b.w, h: b.h, art: b.art || null });
      return true;
    }
    var holdMs = (F.opts && F.opts.giftSuspectMs) || 2500;
    if (at - (g.suspectAt || at) >= holdMs) {
      g.suspectUntil = at + ((F.opts && F.opts.giftSuspectCooldownMs) || 30000);
      L('gift suspect expired', { cx: b.cx, cy: b.cy, w: b.w, h: b.h, holdMs: at - (g.suspectAt || at) });
      return false;
    }
    return true;
  };

  /**
   * A white bubble refused by bubbleConfirmed is not necessarily harmless: an unreadable gift prompt
   * looks exactly like a name tag. After five seconds of one, hold rather than cast through it.
   * A normal player name tag also trips this, but only while it is on screen; the banner may say
   * "if it is a gift box" and no input is sent while held.
   */
  F.noteRefusedBubble = function (b, t) {
    if (!b || b.glyph !== false || !F.gift || b.kind === 'gift') return;
    if (!F.giftStats) F.giftStats = emptyGiftStats();
    // A name tag is not a gift box, and the previous rule turned every one of them into a hold:
    // five seconds of an opaque white bubble paused the run and told the owner to open a box that
    // did not exist. A hold now needs the box's own art under a gift-shaped prompt at one spot.
    var near = typeof isGiftShaped === 'function' ? isGiftShaped(b) : false;
    // The refused bubble's own ink is the other half of the proof. A neutral/coloured player name
    // is opaque dark text; the gift prompt's OPEN! is saturated. Neutral text can never hold, and a
    // coloured name still has to show a full-width box body in the art band above.
    var colored = Number(b.colored) >= 0.02;
    if (b.via !== 'box' || !near || !colored) {
      F.giftStats.tagRefused = Math.min(999, (F.giftStats.tagRefused || 0) + 1);
      return;
    }
    // Cheap rejects are done; only now does a hold candidate pay for its art readback.
    var art = b.art || giftArtSample(b);
    if (b.art == null && art) b.art = art;
    if (!art || art.ok !== true) {
      F.giftStats.tagRefused = Math.min(999, (F.giftStats.tagRefused || 0) + 1);
      if (art && art.ok === false) F.giftStats.artRejected = (F.giftStats.artRejected || 0) + 1;
      return;
    }
    if (!sameCandidate(F.gift.refusedSpot, b)) F.gift.refusedAt = t;
    F.gift.refusedSpot = { cx: b.cx, cy: b.cy, w: b.w, h: b.h };
    F.gift.refusedSeenAt = t;
    if (F.gift.blocked) return;
    if (t - (F.gift.refusedAt || t) > ((F.opts && F.opts.giftUnreadableMs) || 5000)) {
      F.gift.blocked = true; F.gift.blockedReason = 'prompt-unreadable';
      F.gift.blockedAt = t; F.gift.stage = 'blocked'; F.giftOpen = true; F.giftBlocked = true;
      L('gift blocked', { reason: F.gift.blockedReason, art: b.art || null });
    }
  };

  /**
   * Owner escape from a box the bot will not finish: ignore this candidate for the usual cooldown
   * and release the hold, so a Christmas reward the claim path refuses cannot trap the run. Never
   * clicks anything, so it is safe while a dialog is up.
   */
  F.skipGift = function (t) {
    if (!F.gift) return false;
    var at = typeof t === 'number' ? t : now();
    var cand = F.gift.candidate || F.gift.refusedSpot || F.lastBubble;
    if (cand) {
      F.ignoreGiftCandidate({ cx: cand.cx, cy: cand.cy, w: cand.w, h: cand.h, colored: cand.colored, gdark: cand.gdark }, at, 'skipped');
    }
    // A dialog that is already up is the other half of the trap: ignoring the prompt alone let the
    // very next frame re-block on the same reward card. Remember the exact dialog key so the clear
    // path can leave it alone (and never re-block on it) while the owner deals with it.
    // Read the dialog on screen first: lastDialog can be a frame or two behind, and skipping the
    // wrong key would let the live dialog re-block on the very next frame.
    /** @type {any} */
    var dlg = null;
    if (typeof readGiftDialog === 'function' && typeof document !== 'undefined') {
      try { dlg = readGiftDialog(document); } catch (e) { dlg = null; }
    }
    if (!dlg && F.gift) dlg = F.gift.lastDialog || null;
    var ignoreMs = F.opts && F.opts.giftIgnoreMs != null ? F.opts.giftIgnoreMs : 600000;
    F.giftSkip = {
      // A dialog already up is skipped by exact key; with none up, the box itself is skipped and
      // any dialog it opens inside the window is held instead of blocking the run.
      key: dlg && dlg.visible && dlg.key ? String(dlg.key) : null,
      until: at + ignoreMs,
    };
    if (!F.giftStats) F.giftStats = emptyGiftStats();
    F.giftStats.skipped = (F.giftStats.skipped || 0) + 1;
    F.clearGift('skipped');
    L('gift skipped', { cx: cand && cand.cx, cy: cand && cand.cy, w: cand && cand.w, h: cand && cand.h });
    return true;
  };

  /** Release a gift hold by hand (or from the bounded clear path). */
  F.clearGift = function (why) {
    if (F.giftEpisode) {
      F.giftEpisode.endedAt = now();
      // An ignored episode keeps its ignored:no-dialog outcome; every other clear is the final word.
      if (!F.giftEpisode.ignoredAt) F.giftEpisode.outcome = why || 'manual';
      F.giftEpisode = null;
    }
    F.gift = emptyGiftState();
    F.giftOpen = false; F.giftBlocked = false;
    L('gift cleared', { why: why || 'manual' });
    return F.gift;
  };

  /**
   * Remember a gift-shaped prompt whose tap produced no dialog. It is almost always a world sprite
   * or a name tag, not a claimable box; retrying it every 30 s starves the real cast prompt. The
   * cooldown is per candidate position/size, so a genuine gift elsewhere is unaffected.
   */
  F.ignoreGiftCandidate = function (candidate, t, why) {
    if (!candidate) return false;
    var at = typeof t === 'number' ? t : now();
    var ignoreMs = F.opts && F.opts.giftIgnoreMs != null ? F.opts.giftIgnoreMs : 600000;
    if (!F.giftIgnores) F.giftIgnores = [];
    F.giftIgnores = F.giftIgnores.filter(function (r) { return r.until > at; });
    /** @type {any} */ var hit = null;
    for (var i = 0; i < F.giftIgnores.length; i++) {
      if (sameCandidate(F.giftIgnores[i], candidate)) { hit = F.giftIgnores[i]; break; }
    }
    if (hit) {
      hit.until = at + ignoreMs;
      hit.misses = (hit.misses || 1) + 1;
      hit.why = why || hit.why;
    } else {
      F.giftIgnores.push({
        cx: candidate.cx, cy: candidate.cy, w: candidate.w, h: candidate.h,
        colored: candidate.colored, gdark: candidate.gdark,
        until: at + ignoreMs, misses: 1, why: why || 'no-dialog',
      });
      if (F.giftIgnores.length > 8) F.giftIgnores.shift();
    }
    if (F.giftEpisode) {
      F.giftEpisode.outcome = 'ignored:' + (why || 'no-dialog');
      F.giftEpisode.ignoredAt = at;
    }
    L('gift candidate ignored', {
      cx: candidate.cx, cy: candidate.cy, w: candidate.w, h: candidate.h,
      colored: candidate.colored, gdark: candidate.gdark,
      why: why || null, until: at + ignoreMs,
    });
    return true;
  };

  /** Record how a gift episode ended without touching the live hold or its candidate. */
  F.endGiftEpisode = function (outcome) {
    if (!F.giftEpisode) return false;
    F.giftEpisode.endedAt = now();
    F.giftEpisode.outcome = outcome;
    return true;
  };

  /** True while this exact gift candidate is in its fruitless-tap cooldown. */
  F.giftIgnored = function (b, t) {
    if (!b || b.kind !== 'gift') return false;
    var at = typeof t === 'number' ? t : now();
    if (!F.giftIgnores || !F.giftIgnores.length) return false;
    F.giftIgnores = F.giftIgnores.filter(function (r) { return r.until > at; });
    for (var i = 0; i < F.giftIgnores.length; i++) {
      if (sameCandidate(F.giftIgnores[i], b)) { F.lastGiftIgnored = F.giftIgnores[i]; return true; }
    }
    return false;
  };

  /** Read-only console evidence for the live gate: no clicks, no samples. */
  F.giftProbe = function () {
    var dom = typeof readGiftDialog === 'function' && typeof document !== 'undefined' ? readGiftDialog(document) : null;
    var g = F.gift || {};
    var b = F.gift && F.gift.candidate ? F.gift.candidate : F.lastBubble;
    function rect(el) {
      if (!el || !el.getBoundingClientRect) return null;
      try { var r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }
      catch (e) { return null; }
    }
    return {
      version: F.version,
      viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
      canvas: uiCanvas ? { w: uiCanvas.width, h: uiCanvas.height, rect: rect(uiCanvas) } : null,
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      gameInventory: typeof F.gameInventoryOpen === 'function' ? !!F.gameInventoryOpen() : false,
      dialog: dom ? {
        text: dom.text, townKey: dom.townKey, paid: dom.paid, profile: dom.profile, upsell: dom.upsell,
        claim: dom.claim ? { text: String(dom.claim.textContent || '').trim(), rect: rect(dom.claim) } : null,
        open: dom.open ? { text: String(dom.open.textContent || '').trim(), rect: rect(dom.open) } : null,
        controls: dom.controls || [], key: dom.key,
      } : null,
      candidate: b ? {
        cx: b.cx, cy: b.cy, w: b.w, h: b.h, via: b.via, glyph: b.glyph, gdark: b.gdark, gsoft: b.gsoft, colored: b.colored, kind: b.kind,
        boxPoint: { x: Math.round(b.cx), y: Math.round(b.cy + (b.h || 0) * 1.6) },
      } : null,
      gift: {
        open: !!F.giftOpen, blocked: !!F.giftBlocked, stage: g.stage || 'none',
        tries: g.tries || 0, openTries: g.openTries || 0, boxTries: g.boxTries || 0,
        actionTries: g.actionTries || 0, claimTries: g.claimTries || 0, closeTries: g.closeTries || 0,
        sightN: g.sightN || 0, reason: g.blockedReason || null,
      },
      stats: F.giftStats || emptyGiftStats(),
      skippedDialog: F.giftSkip ? { until: F.giftSkip.until } : null,
      history: (F.giftHistory || []).slice(-8),
      ignored: (F.giftIgnores || []).filter(function (r) { return r.until > now(); }).map(function (r) {
        return { cx: r.cx, cy: r.cy, w: r.w, h: r.h, until: r.until, misses: r.misses, why: r.why };
      }),
      needsSeat: !!F.needsSeat,
      lastBubble: F.lastBubble ? { cx: F.lastBubble.cx, cy: F.lastBubble.cy, w: F.lastBubble.w, h: F.lastBubble.h, via: F.lastBubble.via, glyph: F.lastBubble.glyph, gdark: F.lastBubble.gdark, gsoft: F.lastBubble.gsoft, colored: F.lastBubble.colored, kind: F.lastBubble.kind } : null,
    };
  };

  /* No movement keys are synthesised anywhere: a walk stands the character up out of the fishing
   * seat, and the seat is the only thing that produces a cast prompt (see castRecovery above). */

  /* ------------------------------------------------------------ loop ----- */
  F.start = function (opts) {
    F.opts = Object.assign({
      press: true,
      pressWith: 'pointer',         // 'pointer' | 'space' - the pointer path is the proven one
      spaceTarget: ['window', 'document'], // cast retries; dial presses stay pointer
      spaceTargetDial: 'document',  // dial presses listen on document
      trigger: 'contain',           // 'contain' = pin anywhere inside the arc | 'angle' = midpoint only
      midDeg: 6,                    // 'angle' window: press when the midpoint is this close to the pin
      marginDeg: 4,                 // 'contain' stays this far inside the drawn arc
      leadMs: 25,                   // dispatch -> game judgement latency
      biasMs: 0,                    // fixed extra delay; an active sweep overrides it per press
      schedHorizonMs: 40,           // furthest ahead a press is put on a timer (2-3 frames)
      replanMs: 8,                  // re-aim the timer only when the plan moved this much
      pressGapMs: 120,
      fastFirstPress: false,        // opt-in: tap the first pass on a hard dial instead of waiting for a stable fit
      firstPressMinN: 6,            // first press on a hard dial: enough fit points to trust it
      firstPressMinSpanMs: 150,     // ... spanning this long, with a residual under firstPressMaxRms
      firstPressMaxRms: 2,
      firstPressMaxWidthDeg: 60,    // a "hard dial" is narrower than this (deg of drawn arc)...
      firstPressFastOmega: 300,     // ...or spinning at least this fast (deg/s)
      firstPressMaxWaitMs: 2500,    // never hold a first press longer than this, even if the fit is noisy
      firstPressMaxTransitFrac: 0.4, // ...and never past this fraction of one pass (width / omega)
      firstPressAssumeOmega: 300,    // no fit at all on a narrow dial: assume at least this fast
      insideNowMs: 60,              // contain: pin past centre and still inside -> press now rather than wait a turn
      relockGraceMs: 450,           // hold a dial's geometry this long after a press (the ring blinks)
      maxPressPerDial: 30,          // safety cap on presses per dial lock (high-tier fish can take >12)
      maxRejectedPerDial: 5,        // stop re-arming if consecutive presses are rejected
      hitMs: 1500,                  // a press the game acts on ends the dial within this
      stallDialMs: 0,               // opt-in: name a narrow ring held this long 'stalled' instead of miss/ghost
      skipMs: 300,                  // an unpressed dial that lived this long lost a fish (fades are ~100 ms)
      attemptIdleMs: 25000,         // an attempt with no dial and no press this long is over
      resultMissingMs: 8000,        // a win-like attempt with no card or prompt this long -> the game is waiting for a result
      inPlaceRecover: false,        // opt-in: offer such a catch the game's own no-result path instead of a reload
      sweep: null,                  // e.g. { min: -60, max: 60, step: 15 } - one probe per press
      ab: null,                     // { arms: [{name:'contain',trigger:'contain'},{name:'angle',trigger:'angle',midDeg:6}] } - one arm per FISH
      bubbleDebounceMs: 900,
      castRungResetMs: 10000,       // the prompt was gone this long: the recovery ladder starts over
      castRetryMs: 5000,            // nothing has happened this long: cast with the game's own keybind
      seatWatchdogMs: 45000,        // no dial, no press, no prompt this long -> the character is not seated
      seatHoldRetryMs: 60000,       // a seat hold probes the keybind this often, so a stuck line can recover
      giftOpenGapMs: 1500,          // wait this long between OPEN! taps
      giftActionGapMs: 1500,        // and between the dialog's Open and Claim clicks
      giftOpenTries: 3,             // then hold; the owner can clear the box and resume
      giftIgnoreMs: 600000,         // a tapped gift with no dialog is ignored this long
      giftPromptFreshMs: 2500,      // a prompt sighting stays evidence this long
      giftUnreadableMs: 5000,       // an unreadable white bubble holds after this long
      lossGraceMs: 2500,            // a cast prompt right after a press may still be a win landing
      lossCardHoldMs: 8000,         // ...and a pending catch card gets this long to prove it before lost
      dialCheckMs: 120,
      dialFallbackMs: 2500,         // no dial this long -> one whole-surface search (0 disables)
      dialFallbackThrottleMs: 900,  // first recovery pass this soon after a cast...
      dialFallbackMaxMs: 6000,      // ...then doubling per fruitless pass, up to this
      pressGraceMs: 250,            // a press with no new triangle this long was not acted on
      cardCheckMs: 100,
      scanTickMs: 66,               // the shared quarter-scale grab is refreshed at most this often (~15 Hz)
      bubbleIdleMs: 50,             // an empty scene is prompt-scanned at most this often (~20 Hz)
      bubbleDeepIdleMs: 200,        // ...and after bubbleDeepIdleAfterMs, only this often (~5 Hz)
      bubbleDeepIdleAfterMs: 5000,
      maxMinutes: 240,
    }, opts || {});
    surfaces();
    watchSurfaces();
    F._hookTryAt = 0; F._rafN = 0; F._stepFrame = -1;
    F._postAt = now();
    installPostRender();     // detection has to run after the game's draw, not before it
    resetPerf();
    resetDetectorStats();
    watchLongTasks();
    F.stats = {
      bubbles: 0, dials: 0, presses: 0, dialsClosed: 0,
      hits: 0, misses: 0, noPress: 0, stalled: 0,
      attempts: 0, caught: 0, lost: 0, wins: 0, losses: 0, skipped: 0, ghosts: 0,
      frames: 0, errors: 0, cards: 0, catchSeq: 0,
      shapeHits: 0, cardTextFallbacks: 0, castRetries: 0, stalls: 0, pressAccepted: 0, pressRejected: 0, textGaps: 0, resultMissing: 0,
      firstPressHeld: 0, firstPressForced: 0, firstPressHeldForced: 0, holdPassesMax: 0, locksDisarmed: 0,
      seatVerified: 0, seatProbes: 0,
    };
    F.arms = {}; F.dialArm = null; F.armCfg = null; F.attempt = null; F.attempts = [];
    F.bands = {}; F.widths = {}; F.rarities = {};
    F.pressLog = []; F.pressProbe = null; F.predLog = []; F.predProbe = null;
    // Opt-in only. A userscript has no local server, and a hardcoded localhost POST turns every
    // catch into a failed request. The panel passes a URL only when the user turned POST catches on.
    F.geo = null; F.ghostGeo = null; F.catches = []; F.logUrl = (opts && opts.logUrl) ? String(opts.logUrl) : null;
    F.lastTravel = null;   // a new run has no walk record; the last run's route must not read as current
    clearResultMissing('start');
    F.resultMissingAt = 0; F.resultMissingWallAt = 0; F.resultMissingAttempt = null;
    // A fresh start has no prompt to learn the widget from: prefer the circle the last run locked
    // (scaled if the canvas was a different size), else the middle of the play area. Never a
    // literal point measured at one viewport - dialAnywhere() is the backstop when this is wrong.
    if (!F.lastGeo) {
      const css = uiCssSize();
      const mem = dialGeoFit(loadDialMemory(), css && css.w, css && css.h);
      if (mem) { F.lastGeo = mem; L('dial remembered', { cx: mem.cx, cy: mem.cy, R: mem.R }); }
    }
    const hintCss = uiCssSize();
    F.hint = F.lastGeo
      ? { x: F.lastGeo.cx, y: F.lastGeo.cy }
      : { x: Math.round(((hintCss && hintCss.w) || window.innerWidth) / 2),
          y: Math.round(((hintCss && hintCss.h) || window.innerHeight) * 0.42) };
    F.txtAt = now(); F.cardWait = null; resetTrophyWait(); F.textCardAt = 0;       // only text drawn from here on counts
    F.trophySlot = null; F.trophyDiagRing = []; F.lastTrophyDiag = null;
    F.cardNodeFirstAt = null; F.cardNodeLastAt = null; F.cardNodeGoneAt = null;
    try { closeInputWindow(); } catch (e) {}
    F.armed = true; F.lastPress = 0; F.lastDialCheck = 0; F.bad = 0; F.dialRejected = 0;
    F.pressStamp = null; F.dialBlinks = 0; F.pressWait = null; F.dialAnyAt = 0;
    F.pend = null; F.outcomes = []; F.sweep = {}; F.bands = {}; F.dialLastPress = null;
    F.bubbleMiss = 0; F.stallRetry = 0; F.lastSpaceTry = 0; F.lastCastTry = 0; F.needsSeat = false;
    F.nextBubbleAt = 0;
    F.faceTries = 0; F.faceTried = []; F.faceHoldUntil = 0; F.lastFaceAt = 0; F.faceCheckAt = 0;
    F.typing = false; F.typingAt = 0; F.seatGraceAt = 0; F.lastChatClose = 0; F.lossCardAt = 0;
    F.seatProbeAt = 0; F.seatProofLogged = false;
    F.bubblePrev = null; F.lastBubbleCause = null; F.lastDialCause = null; F.lastAttemptLoss = null;
    F.inPlaceUnlockAttempt = null; F.inPlaceUnlockRefusal = null; F.gameStuck = null; F.lastReelAt = null;   // a fresh run starts untried
    if (F.inPlaceWatch) { clearTimeout(F.inPlaceWatch.timer); F.inPlaceWatch = null; }
    F.lastInPlaceUnlock = null;
    F.inPlaceUnlockBusy = false;
    F.dialAnyFail = 0; F.dialAnyAt = 0;                       // recovery backoff starts fresh each run
    F.castHold = false;
    F.gift = emptyGiftState(); F.giftOpen = false; F.giftBlocked = false; F.giftResultPendingAt = 0;
    F.giftIgnores = []; F.giftHistory = []; F.giftEpisode = null; F.giftSkip = null;
    F.giftStats = emptyGiftStats();
    giftArtCache = [];
    F.geoTrace = []; F.geoReasons = {}; F.planReason = null;
    clearPendingWin();
    F.paused = false; F.lastBubble = null; F.lastBubbleAt = 0; F.lastCardRect = null;
    F._mask = null; F.maskStats.on = false;
    F.lastCard = 0; F.cardCheckAt = 0; F.cardScan = 0;
    F.pressesThisDial = 0;
    F.running = true; F.startedAt = now(); F.hiddenPauses = 0;
    F.pipSlow = false; F.pipWindowStart = 0; F.pipFrameBase = 0;
    F.lastTickAt = now(); F.stalled = false;
    L('start', { opts: F.opts, ui: !!uiCanvas, game: !!gameCanvas });
    if (!F._raf) F._raf = requestAnimationFrame(loop);
    if (F._stallTimer) clearInterval(F._stallTimer);
    F._stallTimer = setInterval(checkStall, 1000);
    return F.status();
  };

  F.stop = function () {
    F.running = false;
    if (F.travelActive && F.travelActive()) F.travelCancel('stopped');
    unwatchSurfaces();
    faceCancel();
    F.faceHoldUntil = 0; F.lastFaceAt = 0; F.faceCheckAt = 0; F.faceTries = 0; F.faceTried = [];
    F.castHold = false;      // a stopped core must not inherit a hold from the session that held it
    perf.stoppedAt = now();   // freeze the measurement window; a later perf() must not be diluted
    cancelPend();
    if (F.inPlaceWatch) { clearTimeout(F.inPlaceWatch.timer); F.inPlaceWatch = null; }   // no verdict from a stopped core
    F.inPlaceUnlockBusy = false;

    clearPendingWin();
    F.trophySlot = null;
    try { closeInputWindow(); } catch (e) {}
    F.pressWait = null;
    if (F.attempt) { L('attempt abandoned', { n: F.attempt.n, presses: F.attempt.presses }); F.attempt = null; }
    if (F._raf) cancelAnimationFrame(F._raf);
    F._raf = null;
    if (F._stallTimer) { clearInterval(F._stallTimer); F._stallTimer = null; }
    F.stalled = false;
    F.pipSlow = false; F.pipWindowStart = 0; F.pipFrameBase = 0;
    clearResultMissing('stop');
    resetDetectorStats();
    L('stop', { stats: F.stats });
    return F.status();
  };

  /** Hold the loop where it is without ending the session: no presses until resume(). */
  F.pause = function () {
    F.paused = true;
    // A paused core never walks: stop any return route and release its held key at once, so a
    // pause leaves the character under the player's control (live 2026-12-29: Pause during the
    // reload return walk left arrow keys held and the character kept walking).
    if (F.travelActive && F.travelActive()) F.travelCancel('paused');
    faceCancel();
    F.faceHoldUntil = 0;
    cancelPend();
    clearPendingWin();
    F.pressWait = null;
    F.geo = null; F.bad = 0; F.pressesThisDial = 0;   // re-lock on resume rather than press a stale wedge
    L('pause');
    return F.status();
  };

  F.resume = function () {
    F.paused = false;
    F.lastPress = 0; F.lastDialCheck = 0; F.bad = 0;
    L('resume');
    return F.status();
  };

  /**
   * Throttle cast retries without stopping the loop. A seat pause deliberately keeps the core alive
   * to spot the returning prompt, and an unthrottled retry would put a line in the water, removing
   * the prompt the hold is waiting for (measured live 2026-11-02: 69 retries, line out, no way back
   * without a manual reel). The hold still probes the keybind once a minute (seatHoldRetryMs).
   */
  F.holdCasts = function (on) {
    F.castHold = !!on;
    F.castHoldAt = F.castHold ? now() : 0;   // the seat-hold probe waits a full interval from here
    // Clearing the hold must not fire a retry on the very next frame: give the passive prompt
    // detector its usual window first, so a Resume does not start with a blind Space press.
    if (!F.castHold) F.lastCastTry = now();
    L('cast hold', { on: F.castHold });
    return F.castHold;
  };

  /** Fresh counters without restarting: used when a panel session begins on a live loop. */
  F.resetStats = function () {
    resetPerf();
    F.stats = {
      bubbles: 0, dials: 0, presses: 0, dialsClosed: 0,
      hits: 0, misses: 0, noPress: 0, stalled: 0,
      attempts: 0, caught: 0, lost: 0, wins: 0, losses: 0, skipped: 0, ghosts: 0,
      frames: 0, errors: 0, cards: 0, catchSeq: 0,
      shapeHits: 0, cardTextFallbacks: 0, castRetries: 0, stalls: 0, pressAccepted: 0, pressRejected: 0, textGaps: 0, resultMissing: 0,
      firstPressHeld: 0, firstPressForced: 0, firstPressHeldForced: 0, holdPassesMax: 0, locksDisarmed: 0,
      seatVerified: 0, seatProbes: 0,
    };
    F.arms = {}; F.dialArm = null; F.armCfg = null; F.attempt = null; F.attempts = [];
    F.ghostGeo = null;
    F.bubbleMiss = 0; F.stallRetry = 0;
    F.bubblePrev = null;
    F.gift = emptyGiftState(); F.giftOpen = false; F.giftBlocked = false; F.giftResultPendingAt = 0;
    F.sweep = {};
    F.bands = {}; F.widths = {}; F.rarities = {};
    F.pressLog = []; F.pressProbe = null; F.predLog = []; F.predProbe = null;
    clearPendingWin();
    F.catches = [];
    clearResultMissing('stats reset');
    return F.status();
  };

  /** Where the game is drawing right now, so overlays can keep clear of it. Rects are CSS {x,y,w,h}. */
  F.zones = function () {
    const f = uiFrame();
    const kx = f && f.cw ? f.w / f.cw : 1, ky = f && f.ch ? f.h / f.ch : 1;
    // Detector geometry is already CSS since 3.9.97. Only the capture rectangle (lastCardRect) is
    // still device-space, so only it converts; applying cssPoint to the others halved their size.
    const cssBox = (x, y, w, h) => ({ x: x, y: y, w: w, h: h });
    const deviceBox = (x, y, w, h) => {
      const p = cssPoint(x, y, f);
      return { x: p.x, y: p.y, w: w * kx, h: h * ky };
    };
    const bubble = F.lastBubble
      ? cssBox(F.lastBubble.cx - F.lastBubble.w / 2, F.lastBubble.cy - F.lastBubble.h / 2, F.lastBubble.w, F.lastBubble.h)
      : null;
    const dial = F.geo ? cssBox(F.geo.cx - F.geo.R, F.geo.cy - F.geo.R, F.geo.R * 2, F.geo.R * 2) : null;
    const hintZone = (!bubble && !dial && F.hint) ? cssBox(F.hint.x - 90, F.hint.y - 90, 180, 180) : null;
    const card = F.lastCardRect
      ? deviceBox(F.lastCardRect.x, F.lastCardRect.y, F.lastCardRect.w, F.lastCardRect.h)
      : null;
    return { bubble, dial, card, hintZone };
  };

  /**
   * Ask for one PNG of the UI layer on the next animation frame. The panel posts it to fishserve so
   * a run that never sees a prompt can be diagnosed from the pixels the bot actually looked at,
   * instead of from guesses about what went wrong.
   */
  F.captureUI = function () { F._shot = null; F._shotWanted = true; return true; };

  /**
   * One detection step, run immediately after the game's renderer has drawn. A WebGL buffer is
   * valid only until the next render clears it, which is why every read lives here and not in rAF.
   * The re-entry guard matters because step() taps the canvas, and a game that rendered from inside
   * a pointer handler would otherwise run the whole detector in the middle of itself. The frame
   * token keeps a renderer that draws twice in one frame from stepping twice on the same pixels.
   */
  function postRenderTick() {
    if (!F.running || F._inStep || F._stepFrame === F._rafN) return;
    F._stepFrame = F._rafN;
    F._postAt = now();
    F._inStep = true;
    try {
      takeShot();
      step();
    } catch (e) {
      F.stats.errors++;
      L('error', { e: String((e && e.message) || e) });
    } finally {
      F._inStep = false;
    }
  }

  /** The one place a pending diagnostic capture is consumed, on whichever surface is readable. */
  function takeShot() {
    if (!F._shotWanted || !uiCanvas) return;
    F._shotWanted = false;
    try { F._shot = uiCanvas.toDataURL('image/png'); } catch (e) { F._shot = 'ERR ' + ((e && e.message) || e); }
  }

  /* ---- PiP live preview (mirror of the game canvas) ----------------------- */
  /*
   * The Document PiP window shows live game frames when the core can mirror them. The copy runs
   * from the same post-render wrapper as detection, so the WebGL buffer still holds the frame the
   * game just drew. It runs while the bot is running, paused or idle (the wrapper calls _pipTick
   * before _postTick and postRenderTick has its own running guard). The real game canvas is never
   * moved or resized: one small 2D canvas in the PiP document receives a downscaled copy at up to
   * 20 fps, which keeps hidden+PiP overhead low. All layout and draw helpers are pure enough to
   * test without a browser; pipTick is the only side-effecting part.
   */
  const PIP_PREVIEW_FPS = 20;
  const PIP_PREVIEW_FRAME_MS = 1000 / PIP_PREVIEW_FPS;
  const PIP_FOCUS_MIN_W = 520;
  const PIP_FOCUS_MIN_H = 360;
  const PIP_CARD_PAD = 16;
  const PIP_SCENE_CACHE_MS = 500;
  const PIP_CANVAS_MIN_AREA = 160 * 120;
  const PIP_CAM_TAU_MS = 140;     // focus-camera easing time constant: a jump settles in ~0.4 s
  const PIP_CAM_DEAD_X = 16;      // board px the crop absorbs without panning (prompt bob, dial jitter)
  const PIP_CAM_DEAD_Y = 14;
  const PIP_CAM_DEAD_W = 8;       // board px of crop-width change that does not zoom
  const PIP_CAM_CARD_DEAD = 4;    // while framing a catch card the crop stays tight to its padded box

  /** @type {any} */
  let pipPreview = null;
  /** @type {any} */
  let pipPreviewTimer = null;
  /** @type {'focus' | 'full'} */
  let pipPreviewMode = 'focus';
  /** @type {{ fx: number, fy: number } | null} */
  let pipFocus = null;

  /** @param {any} mode @returns {'focus' | 'full'} */
  function pipNormalMode(mode) { return mode === 'full' ? 'full' : 'focus'; }

  /** Fit the whole board inside the preview canvas without stretching it. */
  function pipFitRect(boardW, boardH, destW, destH) {
    if (!(boardW > 0 && boardH > 0 && destW > 0 && destH > 0)) {
      return { x: 0, y: 0, w: Math.max(0, Number(destW) || 0), h: Math.max(0, Number(destH) || 0) };
    }
    const s = Math.min(destW / boardW, destH / boardH);
    return { x: (destW - boardW * s) / 2, y: (destH - boardH * s) / 2, w: boardW * s, h: boardH * s };
  }

  /** Focus crop: match the preview aspect, cover the dial/prompt or catch-card area, clamp to the board. */
  function pipFocusCrop(boardW, boardH, destW, destH, fx, fy, fitW, fitH) {
    const bw = Number(boardW) || 0, bh = Number(boardH) || 0;
    const aspect = destW > 0 && destH > 0 ? destW / destH : 1;
    if (!(bw > 0) || !(bh > 0)) return { x: 0, y: 0, w: Math.max(1, bw), h: Math.max(1, bh) };
    let w = Math.max(PIP_FOCUS_MIN_W, PIP_FOCUS_MIN_H * aspect, Number(fitW) || 0, (Number(fitH) || 0) * aspect);
    let h = w / aspect;
    if (w > bw) { w = bw; h = w / aspect; }
    if (h > bh) { h = bh; w = h * aspect; }
    if (w > bw) w = bw;
    if (h > bh) h = bh;
    const px = isFinite(fx) ? Math.max(0, Math.min(1, fx)) : 0.5;
    const py = isFinite(fy) ? Math.max(0, Math.min(1, fy)) : 0.5;
    let x = px * bw - w / 2;
    let y = py * bh - h / 2;
    x = Math.max(0, Math.min(bw - w, x));
    y = Math.max(0, Math.min(bh - h, y));
    return { x: x, y: y, w: w, h: h };
  }

  /** Map the part of one game canvas visible in `crop` onto the preview `dest` rectangle. */
  function pipLayerDraw(crop, dest, layer) {
    if (!crop || !dest || !layer || !(crop.w > 0) || !(crop.h > 0) || !(dest.w > 0) || !(dest.h > 0)) return null;
    const lx = Number(layer.x) || 0, ly = Number(layer.y) || 0;
    const lw = Number(layer.w) || 0, lh = Number(layer.h) || 0;
    const sw = Number(layer.width) || 0, sh = Number(layer.height) || 0;
    if (!(lw > 0) || !(lh > 0) || !(sw > 0) || !(sh > 0)) return null;
    const x0 = Math.max(crop.x, lx), y0 = Math.max(crop.y, ly);
    const x1 = Math.min(crop.x + crop.w, lx + lw), y1 = Math.min(crop.y + crop.h, ly + lh);
    const cw = x1 - x0, ch = y1 - y0;
    if (!(cw > 0) || !(ch > 0)) return null;
    return {
      sx: (x0 - lx) / lw * sw, sy: (y0 - ly) / lh * sh,
      sw: cw / lw * sw, sh: ch / lh * sh,
      dx: dest.x + (x0 - crop.x) / crop.w * dest.w, dy: dest.y + (y0 - crop.y) / crop.h * dest.h,
      dw: cw / crop.w * dest.w, dh: ch / crop.h * dest.h,
    };
  }

  /** Horizontal/vertical CSS box of one readable game canvas, or null. */
  function pipCanvasBox(c) {
    if (!c || c.isConnected === false) return null;
    const width = Number(c.width) || 0, height = Number(c.height) || 0;
    if (width < 2 || height < 2) return null;
    /** @type {any} */
    let r = null;
    try { r = c.getBoundingClientRect ? c.getBoundingClientRect() : null; } catch (e) { r = null; }
    if (!r || !(Number(r.width) > 0) || !(Number(r.height) > 0)) return null;
    return {
      canvas: c, width: width, height: height,
      left: Number(r.left) || 0, top: Number(r.top) || 0,
      cssW: Number(r.width), cssH: Number(r.height),
    };
  }

  /**
   * Resolve the visible game canvases in paint order, relative to the world board's CSS box.
   * Normally these are the Pixi renderer and the separate prompt/UI overlay `surfaces()` found.
   * Other page canvases (lofi.town has many 48x64 icon canvases) are never scanned on the hot
   * path and are filtered out by size if the fallback DOM scan is needed before surfaces exist.
   */
  function pipSceneNow() {
    const doc = typeof document !== 'undefined' ? document : null;
    const app = window && window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    const renderer = app && app.renderer && app.renderer.canvas ? app.renderer.canvas : null;
    const renderBox = renderer ? pipCanvasBox(renderer) : null;
    const uiBox = uiCanvas && uiCanvas !== renderer ? pipCanvasBox(uiCanvas) : null;
    /** @type {any[]} */
    const candidates = [];
    /** @param {any} x */
    function addCandidate(x) {
      if (!x) return;
      for (let i = 0; i < candidates.length; i++) if (candidates[i].canvas === x.canvas) return;
      candidates.push(x);
    }
    if (renderBox) addCandidate(renderBox);
    if (!renderBox && doc && typeof doc.querySelectorAll === 'function') {
      const cans = doc.querySelectorAll('canvas');
      for (let i = 0; i < cans.length; i++) addCandidate(pipCanvasBox(cans[i]));
    }
    addCandidate(uiBox);
    let maxArea = 0;
    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i].cssW * candidates[i].cssH;
      if (a > maxArea) maxArea = a;
    }
    // Keep only display-sized game layers: lofi.town has many 48x64 icon canvases, and an icon
    // chosen as surfaces().uiCanvas before the world canvases exist must not become the board.
    const minArea = Math.max(PIP_CANVAS_MIN_AREA, maxArea * 0.25);
    /** @type {any[]} */
    const found = [];
    for (let i = 0; i < candidates.length; i++) {
      const b = candidates[i];
      if (b.cssW * b.cssH >= minArea) found.push(b);
    }
    if (!found.length) return null;
    let base = found[0];
    let area = base.cssW * base.cssH;
    for (let i = 1; i < found.length; i++) {
      const a = found[i].cssW * found[i].cssH;
      if (a > area) { base = found[i]; area = a; }
    }
    if (renderer) {
      for (let i = 0; i < found.length; i++) {
        if (found[i].canvas === renderer) { base = found[i]; break; }
      }
    }
    let uiLayer = base;
    if (uiBox) {
      for (let i = 0; i < found.length; i++) {
        if (found[i].canvas === uiBox.canvas) { uiLayer = found[i]; break; }
      }
    }
    const board = { left: base.left, top: base.top, w: base.cssW, h: base.cssH };
    const layers = found.map(function (x) {
      return {
        canvas: x.canvas, width: x.width, height: x.height,
        x: x.left - board.left, y: x.top - board.top, w: x.cssW, h: x.cssH,
      };
    });
    return {
      board: board,
      ui: { left: uiLayer.left, top: uiLayer.top, w: uiLayer.cssW, h: uiLayer.cssH },
      layers: layers,
    };
  }

  /**
   * Catch-card box in world-board CSS pixels, or null when no card is up. `F.lastCardRect` is in
   * UI-canvas device pixels, so scale it by the UI layer's CSS box before centering the crop.
   */
  function pipCardBox(scene) {
    const c = F.lastCardRect;
    if (!c || !(c.w > 0) || !(c.h > 0) || !scene || !scene.board || !scene.ui) return null;
    let sx = 1, sy = 1;
    if (uiCanvas && uiCanvas.width > 0 && uiCanvas.height > 0 && scene.ui.w > 0 && scene.ui.h > 0) {
      sx = scene.ui.w / uiCanvas.width;
      sy = scene.ui.h / uiCanvas.height;
    }
    const w = c.w * sx, h = c.h * sy;
    if (!(w > 0) || !(h > 0)) return null;
    const x = (scene.ui.left - scene.board.left) + c.x * sx;
    const y = (scene.ui.top - scene.board.top) + c.y * sy;
    return { x: x, y: y, w: w, h: h, cx: x + w / 2, cy: y + h / 2 };
  }

  /**
   * Where the focus crop looks: an open catch card, the locked dial, the prompt (dial sits ~49 px
   * below it), then hint. The catch card also asks the crop to fit its full box with a small pad.
   */
  function pipFocusTarget(scene) {
    const uiW = scene && scene.ui ? scene.ui.w : 0;
    const uiH = scene && scene.ui ? scene.ui.h : 0;
    const offX = scene && scene.ui && scene.board ? scene.ui.left - scene.board.left : 0;
    const offY = scene && scene.ui && scene.board ? scene.ui.top - scene.board.top : 0;
    /** @type {{ w: number, h: number } | null} */
    let fit = null;
    if (!(uiW > 0 && uiH > 0)) return { focus: pipFocus || { fx: 0.5, fy: 0.5 }, fit: fit };
    const card = pipCardBox(scene);
    if (card) {
      pipFocus = { fx: (card.cx - offX) / uiW, fy: (card.cy - offY) / uiH };
      fit = { w: card.w + PIP_CARD_PAD * 2, h: card.h + PIP_CARD_PAD * 2 };
    } else {
      const g = F.geo;
      if (g && isFinite(g.cx) && isFinite(g.cy)) {
        pipFocus = { fx: g.cx / uiW, fy: g.cy / uiH };
      } else {
        const b = F.lastBubble;
        if (b && isFinite(b.cx) && isFinite(b.cy)) {
          pipFocus = { fx: b.cx / uiW, fy: (b.cy + 49) / uiH };
        } else if (!pipFocus) {
          const h = F.hint;
          if (h && isFinite(h.x) && isFinite(h.y)) pipFocus = { fx: h.x / uiW, fy: h.y / uiH };
        }
      }
    }
    return { focus: pipFocus || { fx: 0.5, fy: 0.5 }, fit: fit };
  }

  /** Called from the render wrapper for every app-renderer frame; throttled to 20 fps. */
  function pipTick() {
    const pv = pipPreview;
    if (!pv || !pv.canvas || !pv.ctx) return;
    const t = now();
    if (pv.lastAt != null && t - pv.lastAt < PIP_PREVIEW_FRAME_MS) { pv.skipped++; return; }
    pv.frames++;
    pv.lastAt = t;
    const dw = Number(pv.canvas.width) || 0;
    const dh = Number(pv.canvas.height) || 0;
    if (dw < 2 || dh < 2) { pv.skipped++; return; }
    if (!pv.scene || t - pv.sceneAt >= PIP_SCENE_CACHE_MS) {
      pv.scene = pipSceneNow();
      pv.sceneAt = t;
    }
    const scene = pv.scene;
    if (!scene || !scene.layers || !scene.layers.length || !(scene.board.w > 0) || !(scene.board.h > 0)) {
      pv.lastError = 'no-game-canvas';
      pv.empty++;
      return;
    }
    const target = pipFocusTarget(scene);
    const focus = target.focus;
    const wantX = (scene.ui.left - scene.board.left + focus.fx * scene.ui.w) / scene.board.w;
    const wantY = (scene.ui.top - scene.board.top + focus.fy * scene.ui.h) / scene.board.h;
    let focusX = wantX, focusY = wantY;
    /** @type {{ x: number, y: number, w: number, h: number }} */
    let crop;
    /** @type {{ x: number, y: number, w: number, h: number }} */
    let dest;
    if (pv.mode === 'full') {
      crop = { x: 0, y: 0, w: scene.board.w, h: scene.board.h };
      dest = pipFitRect(scene.board.w, scene.board.h, dw, dh);
    } else {
      // Focus camera: ease the crop rectangle itself toward the target crop with dead zones on
      // position and width. Prompt bob and dial jitter inside the dead zone never move the view;
      // a catch card opening or closing glides over several frames instead of snapping.
      const want = pipFocusCrop(scene.board.w, scene.board.h, dw, dh, wantX, wantY,
        target.fit ? target.fit.w : 0, target.fit ? target.fit.h : 0);
      const aspect = dw / dh;
      const maxW = Math.min(scene.board.w, scene.board.h * aspect);
      let cam = pv.cam;
      if (!cam) {
        cam = pv.cam = { x: want.x, y: want.y, w: want.w, at: t };
      } else {
        const dt = Math.max(0, Math.min(250, t - (cam.at || t)));
        cam.at = t;
        const k = dt > 0 ? 1 - Math.exp(-dt / PIP_CAM_TAU_MS) : 0;
        const deadX = target.fit ? PIP_CAM_CARD_DEAD : PIP_CAM_DEAD_X;
        const deadY = target.fit ? PIP_CAM_CARD_DEAD : PIP_CAM_DEAD_Y;
        const deadW = target.fit ? PIP_CAM_CARD_DEAD : PIP_CAM_DEAD_W;
        if (Math.abs(want.x - cam.x) > deadX) cam.x += (want.x - cam.x) * k;
        if (Math.abs(want.y - cam.y) > deadY) cam.y += (want.y - cam.y) * k;
        if (Math.abs(want.w - cam.w) > deadW) cam.w += (want.w - cam.w) * k;
      }
      // A canvas resize can change the preview aspect between frames: keep the eased crop
      // inside the board at the new aspect instead of showing a strip past the board edge.
      if (cam.w > maxW) cam.w = maxW;
      crop = { x: cam.x, y: cam.y, w: cam.w, h: cam.w / aspect };
      if (crop.x < 0) { crop.x = 0; cam.x = 0; }
      else if (crop.x + crop.w > scene.board.w) { crop.x = scene.board.w - crop.w; cam.x = crop.x; }
      if (crop.y < 0) { crop.y = 0; cam.y = 0; }
      else if (crop.y + crop.h > scene.board.h) { crop.y = scene.board.h - crop.h; cam.y = crop.y; }
      dest = { x: 0, y: 0, w: dw, h: dh };
      focusX = (crop.x + crop.w / 2) / scene.board.w;
      focusY = (crop.y + crop.h / 2) / scene.board.h;
    }
    let drew = 0;
    let err = '';
    try { pv.ctx.clearRect(0, 0, dw, dh); } catch (e) { err = String((e && e.message) || e); }
    if (!err) {
      try {
        pv.ctx.imageSmoothingEnabled = true;
        pv.ctx.imageSmoothingQuality = 'medium';
      } catch (e) {}
      for (let i = 0; i < scene.layers.length; i++) {
        const layer = scene.layers[i];
        if (!layer.canvas || layer.canvas.isConnected === false) continue;
        const m = pipLayerDraw(crop, dest, layer);
        if (!m) continue;
        try {
          pv.ctx.drawImage(layer.canvas, m.sx, m.sy, m.sw, m.sh, m.dx, m.dy, m.dw, m.dh);
          drew++;
        } catch (e) { err = String((e && e.message) || e); }
      }
    }
    pv.lastCrop = { x: +crop.x.toFixed(2), y: +crop.y.toFixed(2), w: +crop.w.toFixed(2), h: +crop.h.toFixed(2) };
    pv.lastDest = { x: +dest.x.toFixed(2), y: +dest.y.toFixed(2), w: +dest.w.toFixed(2), h: +dest.h.toFixed(2) };
    pv.lastBoard = { w: scene.board.w, h: scene.board.h };
    pv.lastFocus = { fx: +focusX.toFixed(4), fy: +focusY.toFixed(4) };
    pv.lastLayers = drew;
    pv.lastError = drew ? '' : (err || 'no-layer-drawn');
    if (drew) {
      pv.draws++;
      pv.ready = true;
    } else {
      pv.empty++;
    }
  }

  /** Retry attaching the render hook once a second while the preview is open and the renderer is late. */
  function pipStartPreviewRetry() {
    if (pipPreviewTimer || typeof setInterval !== 'function') return;
    pipPreviewTimer = setInterval(function () {
      if (!pipPreview) {
        if (pipPreviewTimer) { clearInterval(pipPreviewTimer); pipPreviewTimer = null; }
        return;
      }
      if (!uiCanvas || uiCanvas.isConnected === false || !uiCanvas.width) { try { surfaces(); } catch (e) {} }
      if (!F._postRender) { try { installPostRender(); } catch (e) {} }
      if (F._postRender && pipPreviewTimer) {
        clearInterval(pipPreviewTimer);
        pipPreviewTimer = null;
      }
    }, 1000);
  }

  /**
   * Attach the PiP preview canvas. Returns true when there is a game canvas or a live render hook;
   * false lets the panel show its status-card fallback. No game pixels are read back here.
   */
  F.setPipPreview = function (canvas, opts) {
    try {
      if (!canvas || typeof canvas.getContext !== 'function') return false;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof ctx.drawImage !== 'function') return false;
      const mode = pipNormalMode(opts && opts.mode != null ? opts.mode : pipPreviewMode);
      pipPreview = {
        canvas: canvas, ctx: ctx, mode: mode,
        frames: 0, draws: 0, skipped: 0, empty: 0, ready: false,
        lastAt: null, lastError: '', lastCrop: null, lastDest: null, lastBoard: null,
        lastLayers: 0, lastFocus: null, scene: null, sceneAt: 0, cam: null,
      };
      pipPreviewMode = mode;
      F._pipTick = pipTick;
      if (!uiCanvas || uiCanvas.isConnected === false || !uiCanvas.width) { try { surfaces(); } catch (e) {} }
      let hooked = !!F._postRender;
      if (!hooked) { try { hooked = installPostRender(); } catch (e) { hooked = false; } }
      if (!hooked) pipStartPreviewRetry();
      const scene = pipSceneNow();
      const ok = !!(scene && scene.layers.length) || !!hooked;
      if (!ok) {
        pipPreview = null;
        if (pipPreviewTimer) { try { clearInterval(pipPreviewTimer); } catch (e) {} pipPreviewTimer = null; }
        F._pipTick = null;
      }
      return ok;
    } catch (e) {
      pipPreview = null;
      F._pipTick = null;
      return false;
    }
  };

  F.setPipPreviewMode = function (mode) {
    pipPreviewMode = pipNormalMode(mode);
    if (pipPreview) { pipPreview.mode = pipPreviewMode; pipPreview.cam = null; }
    return pipPreviewMode;
  };

  F.clearPipPreview = function () {
    pipPreview = null;
    if (pipPreviewTimer) { try { clearInterval(pipPreviewTimer); } catch (e) {} pipPreviewTimer = null; }
    F._pipTick = null;
  };

  /** Small read-only preview stats for diagnostics and live checks. */
  F.pipPreviewStats = function () {
    const pv = pipPreview;
    if (!pv) {
      return { active: false, mode: pipPreviewMode, ready: false, attached: !!F._postRender, frames: 0, draws: 0, skipped: 0, empty: 0, layers: 0, lastAt: null, lastError: '', crop: null, dest: null, board: null, focus: null, cam: null };
    }
    return {
      active: true, mode: pv.mode, ready: !!pv.ready, attached: !!F._postRender,
      frames: pv.frames, draws: pv.draws, skipped: pv.skipped, empty: pv.empty,
      layers: pv.lastLayers, lastAt: pv.lastAt, lastError: pv.lastError || '',
      crop: pv.lastCrop ? Object.assign({}, pv.lastCrop) : null,
      dest: pv.lastDest ? Object.assign({}, pv.lastDest) : null,
      board: pv.lastBoard ? Object.assign({}, pv.lastBoard) : null,
      focus: pv.lastFocus ? Object.assign({}, pv.lastFocus) : null,
      cam: pv.cam ? { x: +pv.cam.x.toFixed(1), y: +pv.cam.y.toFixed(1), w: +pv.cam.w.toFixed(1) } : null,
      target: { w: Number(pv.canvas.width) || 0, h: Number(pv.canvas.height) || 0 },
      fpsCap: PIP_PREVIEW_FPS,
    };
  };
  /* ---- PiP live preview end ----------------------------------------------- */

  /** The prototype that owns render(), not a renderer instance: Pixi recreates instances on resize. */
  function renderProto() {
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    if (!app || !app.renderer) return null;
    let p = Object.getPrototypeOf(app.renderer);
    while (p && !Object.prototype.hasOwnProperty.call(p, 'render')) p = Object.getPrototypeOf(p);
    return p && typeof p.render === 'function' ? p : null;
  }

  /**
   * Read the prompt layer where it is actually drawn. Measured live 2026-11-02: the renderer canvas
   * held 965,753 painted pixels and the old UI canvas held none, yet sampling the renderer from rAF
   * still read blank (222/222 swaps) while a post-render sample read ink 256/256. Patching the
   * prototype's render() survives Pixi replacing the renderer instance (a resize does), and the
   * canvas check keeps an overlay renderer from feeding a hidden surface into the step.
   */
  function installPostRender() {
    const proto = renderProto();
    if (!proto) return false;
    const prev = proto.render && proto.render.__autofishHook;
    if (prev) {
      // A re-pasted core inherits the one wrapper. loop() returns as soon as _postRender is true,
      // so a wrapper still owned by the stopped copy would report a live hook and never step.
      prev.owner = F;
      F._postTick = F._postTick || postRenderTick;
      F._maskTick = maskTick;
      F._postRender = true;
      F._postAt = now();
      return true;
    }
    const orig = proto.render;
    const hook = { owner: F };
    const wrapped = function () {
      const out = orig.apply(this, arguments);
      const owner = hook.owner;
      // 3.9.41: the focus mask is a clear of the prompt's own canvas, so it has to run for whichever
      // canvas this call drew - the prompt layer is not the app canvas. It is a no-op unless the
      // panel has armed a rect, and a plain property read otherwise.
      if (owner && this && this.canvas && typeof owner._maskTick === 'function') owner._maskTick(this.canvas);
      const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
      if (this && app && (this.canvas === app.renderer.canvas || this === app.renderer)) {
        // Preview copies the frame the game just drew, even while the bot is paused or idle.
        if (owner && typeof owner._pipTick === 'function') { try { owner._pipTick(); } catch (e) {} }
        if (owner && typeof owner._postTick === 'function') owner._postTick();
      }
      return out;
    };
    wrapped.__autofishPostRender = true;
    wrapped.__autofishHook = hook;
    try { proto.render = wrapped; } catch (e) { return false; }
    if (proto.render !== wrapped) return false;   // a frozen prototype must not look installed
    F._postTick = postRenderTick;
    F._maskTick = maskTick;
    F._postRender = true;
    F._postAt = now();
    L('post-render hook', { canvas: !!(uiCanvas && uiCanvas.width) });
    return true;
  }

  /* ------------------------------------------- focus prompt mask (3.9.41) ---- */
  /*
   * Clear the CAST!/REEL! bubble while a focus session holds the run.
   *
   * The prompt is painted into the game's canvas, so a page script cannot hide the sprite. It can
   * erase the pixels after the game has drawn them and before the browser composites, which is the
   * window this hook already owns. The erase is a scissor plus a colour clear on the canvas that
   * carries the prompt: nothing is drawn over the game, the bubble's pixels are simply removed and
   * the world layer underneath shows through.
   *
   * The scope is deliberately narrow. Only the surface the bot reads is ever cleared, and never
   * when that surface is the world canvas: in the merged layout one buffer holds the scenery and the
   * prompt together, so a clear there would leave a hole in the world instead of revealing it. In
   * that layout maskTarget() refuses and the prompt stays visible - the honest fallback, and the
   * reason this feature can be dropped without touching the pause.
   */
  F._mask = null;
  F.maskStats = { on: false, clears: 0, skips: 0, probes: 0, resolved: 0, rects: 0, dropped: 0, path: 'none', lastError: null };

  /**
   * The mask needs two things a paused core never sets up by itself: a resolved read surface and the
   * post-render hook. A page that has never fished has neither, so an arm would be refused and no
   * frame would ever reach maskTick (measured live 2026-11-17: 108 refusals, 0 probes after a reload
   * with the hold engaged at mount). Both calls are idempotent and cheap.
   */
  function ensureMaskLive() {
    if (!uiCanvas || !uiCanvas.isConnected || !uiCanvas.width) surfaces();
    if (!F._postRender) installPostRender();
  }

  /** The canvas the mask may clear, or null when clearing it would damage the world layer. */
  function maskTarget() {
    if (!uiCanvas || !uiCanvas.isConnected || !uiCanvas.width) return null;
    const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
    const world = app && app.renderer && app.renderer.canvas;
    if (world && world === uiCanvas) return null;
    return uiCanvas;
  }

  /**
   * Why the mask cannot act, so the panel can distinguish a merged layout from a surface that is
   * merely missing or not ready yet. Kept next to maskTarget() because the checks must stay in sync.
   */
  function maskTargetReason() {
    if (maskTarget()) return 'eligible';
    if (!uiCanvas || !uiCanvas.isConnected || !uiCanvas.width) return 'no-surface';
    return 'merged';
  }

  /** Erase one rect (canvas pixels, top-down) from a WebGL canvas, leaving the GL state as it was. */
  function clearPromptRect(gl, canvas, r) {
    const bw = gl.drawingBufferWidth || canvas.width;
    const bh = gl.drawingBufferHeight || canvas.height;
    const sx = bw / (canvas.width || bw);
    const sy = bh / (canvas.height || bh);
    // uiRects now reports CSS-space sprites; the clear itself is in backing-store pixels. A dpr-1
    // surface has _rectScale 1, and a test-extracted copy without it keeps the old direct mapping.
    const cssScale = F && typeof F._rectScale === 'number' && F._rectScale > 0 ? F._rectScale : 1;
    const w = Math.max(1, Math.round(r.w * sx * cssScale));
    const h = Math.max(1, Math.round(r.h * sy * cssScale));
    const x = Math.round(r.x * sx * cssScale);
    const y = Math.round(bh - (r.y + r.h) * sy * cssScale);   // GL's origin is bottom-left
    if (x < 0 || y < 0 || x + w > bw || y + h > bh) { F.maskStats.skips++; return false; }
    const hadScissor = gl.isEnabled(gl.SCISSOR_TEST);
    const box = hadScissor ? gl.getParameter(gl.SCISSOR_BOX) : null;
    const cc = gl.getParameter(gl.COLOR_CLEAR_VALUE);
    try {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      F.maskStats.clears++;
      return true;
    } catch (e) {
      F.maskStats.lastError = String((e && e.message) || e);
      return false;
    } finally {
      // The game owns this context: it must not inherit our scissor or our clear colour.
      try {
        gl.clearColor(cc[0], cc[1], cc[2], cc[3]);
        if (hadScissor && box) gl.scissor(box[0], box[1], box[2], box[3]); else gl.disable(gl.SCISSOR_TEST);
      } catch (e) { F.maskStats.lastError = String((e && e.message) || e); }
    }
  }

  /**
   * Called by the render wrapper for every canvas it draws. Only the prompt surface is cleared, and
   * only while rects are armed, so an idle game pays one comparison a draw.
   */
  function maskTick(canvas) {
    const m = F._mask;
    if (!m || canvas !== uiCanvas) return;
    // A fullscreen modal painted onto the UI layer is dense, not UI: refuse it rather than punch a
    // hole through it. Density is the same boundary that tells the UI layer from the world.
    if (inkStats(canvas).density >= 0.5) {
      if (m.rects) {
        m.rects = null;
        F.maskStats.rects = 0;
        F.maskStats.dropped = (F.maskStats.dropped || 0) + 1;
      }
      m.hidden = false;
      return;
    }
    if (m.resolve) {
      // The game repaints this layer every frame, so the probe always reads the prompt and the lure
      // button before this tick clears them. Re-reading - not resolving once - is what keeps the
      // clear on a bubble that changes size or on an element that has just appeared.
      const t = now();
      if (t - (m.probeAt || 0) >= 300) {
        m.probeAt = t;
        F.maskStats.probes++;
        const rects = uiRects();
        if (rects && rects.length) {
          m.rects = rects;
          m.empty = 0;
          if (typeof uiCssSize === 'function') {
            const css = uiCssSize();
            F._rectScale = css && css.w ? canvas.width / css.w : 1;
          }
          F.maskStats.rects = rects.length;
          F.maskStats.resolved++;
        } else if (rects) {
          // Read fine, nothing on the layer: the prompt was dismissed or the view changed. Keep the
          // rects for one more probe - the layer is repainted every frame, so a single miss is a
          // timing artefact - then drop them. A stale rect left armed would erase whatever paints
          // there next, which is not a pixel of this feature.
          m.empty = (m.empty || 0) + 1;
          if (m.empty >= 2) {
            m.rects = null;
            F.maskStats.rects = 0;
            F.maskStats.dropped = (F.maskStats.dropped || 0) + 1;
          }
        }
      }
    }
    if (!m.rects || !m.rects.length) { m.hidden = false; return; }
    const gl = webglFor(canvas);
    if (!gl) { F.maskStats.skips++; F.maskStats.path = 'no-gl'; m.hidden = false; return; }
    F.maskStats.path = 'gl';
    let cleared = 0;
    for (let i = 0; i < m.rects.length; i++) {
      if (clearPromptRect(gl, canvas, m.rects[i])) cleared++;
    }
    // "hidden" is a claim about pixels: every armed rect cleared on this pass. A rect the canvas
    // refused (out of bounds) or threw on leaves part of the layer painted, so the panel must not
    // claim the prompt is gone.
    m.hidden = cleared === m.rects.length;
  }

  /** Any pixel the game actually painted on the UI layer. One threshold for the blob finder and the
   * full-resolution refinement: two copies of 24 would drift apart and leave a component unreachable. */
  const INK_ALPHA = 24;
  const ANY_INK = (d, i) => d[i + 3] > INK_ALPHA;

  /**
   * Every element on the UI layer, at its own pixel bounds.
   *
   * The layer is sparse: it holds the prompt bubble and the lure button side by side, transparent
   * everywhere else. Hiding the whole layer's content is what the hold promises, and a rect from the
   * detector's text box does not do it - measured live 2026-11-17, the bubble was 531,225,114,60 and
   * the lure button 651,234,48,48, while the cleared rect was 528,223,120,54: 6 px short of the
   * bubble's bottom border, and the button untouched. The shared quarter-scale snapshot finds the
   * blobs; each is then measured at full resolution through readUI, so the clear ends exactly on the
   * sprite's own edge instead of a rounded quarter-scale box.
   */
  // Both scratch buffers grow once to the largest window and are reused on every probe: this runs
  // while the core is paused, on a page the owner is using, so a fresh buffer per pass is not free.
  /** @type {Uint8Array | null} */
  let rectSeen = null, rectStack = null;
  const near4 = new Int32Array(4);
  function uiRects() {
    if (!uiCanvas || !uiCanvas.width) return null;
    if (!snapshot()) return null;
    // null means the probe could not read the layer; [] means it read it and found nothing. The
    // caller acts on the difference: an unreadable layer keeps its rects, an empty one drops them.
    const found = blobs(ANY_INK, 6);
    if (!found.length) return [];
    const out = [];
    for (let i = 0; i < found.length; i++) {
      const b = found[i];
      const qx = b.x0 * SDOWN, qy = b.y0 * SDOWN;
      const qw = (b.x1 - b.x0 + 1) * SDOWN, qh = (b.y1 - b.y0 + 1) * SDOWN;
      const pad = SDOWN * 3;
      const wx = Math.max(0, qx - pad), wy = Math.max(0, qy - pad);
      const css = typeof uiCssSize === 'function' ? uiCssSize() : null;
      const cw = css ? css.w : uiCanvas.width, ch = css ? css.h : uiCanvas.height;
      const wr = readUI(wx, wy, Math.min(cw, qx + qw + pad) - wx, Math.min(ch, qy + qh + pad) - wy);
      const fallback = { x: qx, y: qy, w: qw, h: qh };
      if (!wr) { out.push(fallback); continue; }
      // Only this blob's own pixels may set the bounds. The padded window overlaps the next
      // element (the prompt and the lure button sit 6 px apart), so a plain window bbox would bridge
      // the gap and stop being the sprite's bounds. A quarter-scale blob can merge two UI controls
      // that touch or nearly touch at full resolution (the frenzy button and the lure button share an
      // edge), so every disconnected full-resolution component inside the blob is refined; taking
      // only the first seed would drop the second control and leave the bait visible.
      const sx0 = Math.max(0, b.x0 * SDOWN - wr.x), sx1 = Math.min(wr.w - 1, (b.x1 + 1) * SDOWN - 1 - wr.x);
      const sy0 = Math.max(0, b.y0 * SDOWN - wr.y), sy1 = Math.min(wr.h - 1, (b.y1 + 1) * SDOWN - 1 - wr.y);
      const n = wr.w * wr.h;
      if (!rectSeen || !rectStack || rectSeen.length < n) {
        rectSeen = new Uint8Array(n);
        // @ts-expect-error tests/promptmask.test.js asserts 'let rectSeen = null, rectStack = null;' verbatim
        rectStack = new Int32Array(n);   // each pixel is pushed at most once, so n entries suffice
      }
      /** @type {Uint8Array} */
      const seen = rectSeen;
      seen.fill(0, 0, n);
      /** @type {Int32Array} */
      // @ts-expect-error rectStack initialized above alongside rectSeen (shared decl kept verbatim for promptmask.test.js)
      const stack = rectStack;
      let foundAny = false;
      for (let sy = sy0; sy <= sy1; sy++) {
        for (let sx = sx0; sx <= sx1; sx++) {
          const seed = sy * wr.w + sx;
          if (seen[seed] || wr.d[seed * 4 + 3] <= INK_ALPHA) continue;
          foundAny = true;
          let top = 0;
          stack[top++] = seed;
          seen[seed] = 1;
          let x0 = wr.w, y0 = wr.h, x1 = -1, y1 = -1;
          while (top > 0) {
            const q = stack[--top], px = q % wr.w, py = (q / wr.w) | 0;
            if (px < x0) x0 = px;
            if (px > x1) x1 = px;
            if (py < y0) y0 = py;
            if (py > y1) y1 = py;
            near4[0] = px > 0 ? q - 1 : -1;
            near4[1] = px < wr.w - 1 ? q + 1 : -1;
            near4[2] = py > 0 ? q - wr.w : -1;
            near4[3] = py < wr.h - 1 ? q + wr.w : -1;
            for (let k = 0; k < 4; k++) {
              const nb = near4[k];
              if (nb < 0 || seen[nb] || wr.d[nb * 4 + 3] <= INK_ALPHA) continue;
              seen[nb] = 1;
              stack[top++] = nb;
            }
          }
          out.push({ x: wr.x + x0, y: wr.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
        }
      }
      if (!foundAny) out.push(fallback);
    }
    return out;
  }

  /**
   * Arm or disarm the mask. Any truthy spec arms it; null disarms. The geometry always comes from
   * the frame (uiRects), never from a caller's box: a detector box is the text, not the sprite.
   * Returns whether the mask can act on this surface at all.
   */
  F.setPromptMask = function (spec) {
    if (!spec) {
      F._mask = null;
      F.maskStats.on = false;
      return false;
    }
    ensureMaskLive();
    if (!maskTarget()) {
      F._mask = null;
      F.maskStats.on = false;
      F.maskStats.skips++;
      return false;
    }
    // A re-arm (the panel arms once a second) keeps the last rects, so the clear never blinks off,
    // and keeps probeAt, so the throttle still spaces the probes instead of forcing one per arm.
    const keep = F._mask;
    // Keep the rects and probe clock so the clear never blinks off on a re-arm, and the last clear
    // result so the panel does not flash "clear failed" between this arm and the next draw.
    F._mask = { resolve: true, rects: (keep && keep.rects) || null, probeAt: (keep && keep.probeAt) || 0, hidden: !!(keep && keep.hidden) };
    F.maskStats.on = true;
    return true;
  };

  /** What the mask is doing, for the panel and for a live probe. */
  F.promptMask = function () {
    const m = F._mask;
    const rects = m && m.rects;
    const target = maskTarget();
    return {
      on: !!(rects && rects.length),
      eligible: !!target,
      reason: target ? 'eligible' : maskTargetReason(),
      rect: rects ? rects[0] : null,
      rects: rects || null,
      // Whether the armed rects actually cleared; the panel claims "prompt hidden" only on this.
      hidden: !!(m && m.hidden && rects && rects.length),
      stats: F.maskStats,
    };
  };

  function loop() {
    if (!F.running) { F._raf = null; return; }
    F._raf = requestAnimationFrame(loop);
    F._rafN = (F._rafN || 0) + 1;
    const frameAt = now();
    if (perf.last) {
      perf.gaps.push(frameAt - perf.last);
      perf.gapsRev = (perf.gapsRev || 0) + 1;
      if (perf.gaps.length > 600) perf.gaps.shift();   // ~10 s at 60 fps
    }
    perf.last = frameAt; perf.n++;
    // With the render hook live, detection belongs after the game's draw: a sample here reads the
    // buffer the renderer has already cleared, which is the bug this replaced. rAF keeps only the
    // frame clock and re-tries the hook when the renderer was not reachable yet.
    if (!F._postRender && (!F._hookTryAt || frameAt - F._hookTryAt > 1000)) {
      F._hookTryAt = frameAt;
      installPostRender();
    }
    if (F._postRender) return;
    takeShot();
    try { step(); } catch (e) { F.stats.errors++; L('error', { e: String((e && e.message) || e) }); }
  }

  /**
   * A stolen animation frame is invisible from the inside. The browser can suspend rAF for an
   * occluded window while document.visibilityState still reads "visible"; the loop then simply
   * stops, the panel keeps saying RUNNING, and the session keeps charging its budget for nothing.
   * Measured live 2026-10-28: 10.7 minutes of silence while status() reported running: true.
   * One interval watches the tick clock and re-arms the frame - that is the whole repair.
   */
  const STALL_MS = 2000;
  function checkStall() {
    if (!F.running) return;
    const realVis = realVisible();
    const pip = pipActive();
    if (!pip || realVis) {
      F.pipSlow = false;
      F.pipWindowStart = 0;
      F.pipFrameBase = 0;
    }
    // A hidden tab is not a stall: the game is frozen by design, and the panel's hidden-tab rule
    // already pauses the clock. Only a visible window, or a hidden tab kept alive by a Document
    // PiP window, owes frames. The low-fps window counts real step frames (F.stats.frames), not
    // rAF ticks: a game that renders slowly also steps the bot slowly. A full stop is F.stalled.
    if (!realVis && !pip) return;
    if (pip && !realVis) {
      const t = now();
      const stepFrames = (F.stats && F.stats.frames) || 0;
      if (!F.pipWindowStart) { F.pipWindowStart = t; F.pipFrameBase = stepFrames; }
      const elapsed = t - F.pipWindowStart;
      if (elapsed >= PIP_FPS_WINDOW_MS) {
        const frames = Math.max(0, stepFrames - (F.pipFrameBase || 0));
        const fps = frames * 1000 / elapsed;
        if (fps < PIP_MIN_FPS) {
          if (!F.pipSlow) { F.pipSlow = true; L('pip slow', { fps: Math.round(fps) }); }
        } else {
          if (F.pipSlow) L('pip recovered', { fps: Math.round(fps) });
          F.pipSlow = false;
        }
        F.pipWindowStart = t;
        F.pipFrameBase = stepFrames;
      }
    }
    // A renderer the game replaced takes the hook with it; re-wrap a replaced one. A game that is
    // simply not drawing stays a stall - falling back to rAF would read the cleared buffer and
    // report a live scene as empty.
    if (F._postRender && now() - (F._postAt || 0) > 1000) installPostRender();
    const age = F.lastTickAt ? now() - F.lastTickAt : 0;
    if (age <= STALL_MS) {
      if (F.stalled) { F.stalled = false; L('loop resumed', { after: Math.round(age) }); }
      return;
    }
    if (!F.stalled) {
      F.stalled = true;
      F.stats.stalls = (F.stats.stalls || 0) + 1;
      L('loop stalled', { ms: Math.round(age) });
    }
    // The pending callback may never arrive, so drop it before asking again: otherwise a late
    // frame would start a second loop and every scan would run twice.
    if (F._raf) { try { cancelAnimationFrame(F._raf); } catch (e) {} }
    F._raf = requestAnimationFrame(loop);
  }

  /** @type {LoopIo} */
  const loopIo = {
    isVisible: fishingVisible,
    now,
    traveling: () => !!(F.travelActive && F.travelActive()),
    stop: () => F.stop(),
    findCatch: () => F.findCatch(),
    fallbackCatchCard: (t) => fallbackCatchCard(t),
    findBubble: () => F.findBubble(),
    tryClearGift: (t) => F.tryClearGift(t),
    giftIgnored: (b, t) => F.giftIgnored(b, t),
    noteGiftPrompt: (b, t) => F.noteGiftPrompt(b, t),
    noteRefusedBubble: (b, t) => F.noteRefusedBubble(b, t),
    sample: (geo) => F.sample(geo),
    lockDial: (hx, hy, span) => F.lockDial(hx, hy, span),
    dialAnywhere: () => dialAnywhere(),
    recordCatch: (card) => F.recordCatch(card),
    captureTextCursor: () => { F.txtAt = now(); },
    tap,
    space,
    clearPendingWin: () => {
      clearPendingWin();
      F.txtAt = now();
    },
    openInputWindow,
    scanCardNode: () => { try { cardNodeState(false); } catch (e) {} },
    startAttempt,
    resolveAttempt,
    sameDial,
    saveDialMemory,
    tryEscapeProfile,
    log: L,
    noteBubbleTap,
    bubbleConfirmed,
    clearResultMissing,
    markResultMissing,
    gameStuckState: () => gameStuckState(fishingManager(castGame()), !!castPromptBubble()),
    inPlaceUnlock,
    markShapeHit,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };

  function step() {
    stepFrame(F, now(), loopIo);
  }

  /* -------------------------------------------------------- attempts ----- */
  /**
   * One FISH, not one dial. The game grows a hidden level bar to 100 over several triangle
   * presses (see AUTOFISH.md: gain per press, 100 target), so a press that pays out no card
   * immediately is normal. The fish attempt is therefore the unit an A/B arm is chosen for and
   * the unit accuracy is scored on: it opens when a dial appears with none in progress and
   * closes at a parsed catch ("caught") or when the cast prompt / a long idle gap says the
   * minigame is over ("lost").
   */
  function startAttempt(t) {
    const arms = F.opts.ab && F.opts.ab.arms;
    const cfg = arms && arms.length ? arms[F.stats.attempts % arms.length] : null;
    const name = cfg ? (cfg.name || cfg.trigger || String(F.stats.attempts % arms.length)) : null;
    F.attempt = {
      n: F.stats.attempts + 1, startedAt: t, touched: t,
      presses: 0, dials: 0, skipped: 0, maxOmega: 0,
      pressAccepted: 0, pressRejected: 0, dialHits: 0, dialMisses: 0,
      widthSum: 0, widthN: 0, maxWidth: 0, minWidth: 0,
      arm: name, armCfg: cfg,
    };
    F.armCfg = cfg;
    F.dialArm = name;
    return F.attempt;
  }

  function resolveAttempt(verdict, t, why) {
    const a = F.attempt;
    if (!a) return null;
    F.attempt = null;
    a.verdict = verdict;
    a.why = why || null;
    a.ms = Math.round(t - a.startedAt);
    F.stats.attempts++;
    const key = verdict === 'caught' ? 'caught' : 'lost';
    F.stats[key]++;
    // wins/losses stay in the stats object because the HUD and older logs read them.
    F.stats.wins = F.stats.caught; F.stats.losses = F.stats.lost;
    a.avgWidth = a.widthN ? +(a.widthSum / a.widthN).toFixed(1) : null;
    a.widthBand = widthBand(a.avgWidth);
    a.pressAccepted = a.pressAccepted || 0;
    a.pressRejected = a.pressRejected || 0;
    a.dialHits = a.dialHits || 0;
    a.dialMisses = a.dialMisses || 0;
    a.pressHitRate = a.pressAccepted + a.pressRejected
      ? +(a.pressAccepted / (a.pressAccepted + a.pressRejected)).toFixed(3) : null;
    a.dialHitRate = a.dialHits + a.dialMisses
      ? +(a.dialHits / (a.dialHits + a.dialMisses)).toFixed(3) : null;
    const band = omegaBand(a.maxOmega || null);
    const b = F.bands[band] || (F.bands[band] = { band, attempts: 0, caught: 0, lost: 0, presses: 0 });
    b.attempts++; b[key]++; b.presses += a.presses;
    const wb = F.widths[a.widthBand] || (F.widths[a.widthBand] = { band: a.widthBand, attempts: 0, caught: 0, lost: 0, presses: 0, accepted: 0, rejected: 0, dialHits: 0, dialMisses: 0 });
    wb.attempts++; wb[key]++; wb.presses += a.presses;
    wb.accepted += a.pressAccepted; wb.rejected += a.pressRejected;
    wb.dialHits += a.dialHits; wb.dialMisses += a.dialMisses;
    // Rarity is only known when the card parsed. That is still enough to ask "how hard are the
    // legendary/secret fish that DO land", which is the calibration question for the narrow bands.
    if (verdict === 'caught' && a.rarity) {
      const r = F.rarities[a.rarity] || (F.rarities[a.rarity] = { rarity: a.rarity, caught: 0, presses: 0, widthSum: 0, widthN: 0 });
      r.caught++;
      r.presses += a.presses;
      if (a.avgWidth != null) { r.widthSum += a.avgWidth; r.widthN += 1; }
    }
    if (a.arm) {
      const c = F.arms[a.arm] || (F.arms[a.arm] = { arm: a.arm, attempts: 0, caught: 0, lost: 0, presses: 0, dials: 0 });
      c.attempts++; c[key]++; c.presses += a.presses; c.dials += a.dials;
    }
    a.wallAt = Date.now();
    saveRunRow(a);
    F.attempts.push(a);
    while (F.attempts.length > 200) F.attempts.shift();
    const lostDiag = verdict === 'lost' && typeof noteAttemptLostDiag === 'function' ? noteAttemptLostDiag() : null;
    L(verdict === 'caught' ? 'attempt caught' : 'attempt lost', {
      n: a.n, ms: a.ms, presses: a.presses, dials: a.dials, skipped: a.skipped,
      arm: a.arm, band, width: a.avgWidth, widthBand: a.widthBand, why: a.why,
      lossDiag: a.lossDiag || null,
      trophyDiag: lostDiag,
      species: a.species || null, rarity: a.rarity || null,
    });
    // A lost fish must stay attributable after the 8-entry tail expires: the reason, the
    // attempt number, and the dial score persist on status until the next loss (or start).
    if (verdict === 'lost') F.lastAttemptLoss = { n: a.n, why: a.why, ms: a.ms, dials: a.dials, presses: a.presses, dialHits: a.dialHits, dialMisses: a.dialMisses, avgWidth: a.avgWidth, lossDiag: a.lossDiag || null, trophyDiag: lostDiag, at: t };
    return a;
  }

  /* ------------------------------------------------------- reporting ----- */
  F.status = function () {
    const book = loadLedger();
    // Callable before the first start(): the panel and the chip both poll it while idle, and a
    // status() that throws blanks the whole HUD.
    const s = F.stats || {};
    const frame = uiFrame();
    const verdicts = pressVerdictReport(s.pressVerdicts);
    return {
      running: !!F.running,
      paused: !!F.paused,
      stalled: !!F.stalled,
      postRender: !!F._postRender,
      lastTickAgoMs: F.lastTickAt ? Math.round(now() - F.lastTickAt) : null,
      runAgeMs: F.running && F.startedAt ? Math.round(now() - F.startedAt) : null,
      catchCount: s.catchSeq || 0,
      visible: realVisible(),
      hidden: !realVisible(), pipActive: pipActive(), pipSlow: !!F.pipSlow,
      geo: F.geo ? { cx: F.geo.cx, cy: F.geo.cy, R: F.geo.R, width: F.geo.width && Math.round(F.geo.width) } : null,
      hint: F.hint,
      pxScale: frame && frame.cw ? +(frame.w / frame.cw).toFixed(3) : null,
      // Inlined (not a helper): status.test.js compiles this function with only F/now in scope.
      viewScale: (function () {
        try {
          const app = window.__PIXI_DEVTOOLS__ && window.__PIXI_DEVTOOLS__.app;
          const stage = app && app.stage;
          const s = stage && stage.scale && stage.scale.x;
          return typeof s === 'number' && isFinite(s) && s > 0 ? Math.round(s * 1000) / 1000 : null;
        } catch (e) { return null; }
      })(),
      needsSeat: !!F.needsSeat,
      trophyDiag: (F.trophyDiagRing || []).slice(),
      typing: !!F.typing,
      resultMissing: !!F.resultMissing,
      resultMissingAt: F.resultMissingAt || null,
      resultMissingWallAt: F.resultMissingWallAt || null,
      resultMissingAttempt: F.resultMissingAttempt || null,
      lastResultMissing: F.lastResultMissing || null,
      inPlaceRecover: !!(F.opts && F.opts.inPlaceRecover === true),
      inPlaceUnlockAttempt: F.inPlaceUnlockAttempt || null,
      lastInPlaceUnlock: F.lastInPlaceUnlock || null,
      // inlined (not a helper): status.test.js compiles F.status out of the core
      // with only F/now in scope, so a closure call would not resolve there.
      playerBlocked: !!(F.bubblePrev && F.bubblePrev.blockedUntil && now() < F.bubblePrev.blockedUntil),
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      gameInventory: typeof F.gameInventoryOpen === 'function' ? !!F.gameInventoryOpen() : false,
      gift: F.gift ? {
        open: !!F.giftOpen,
        stage: F.gift.stage || 'none',
        tries: F.gift.tries || 0,
        blocked: !!F.gift.blocked,
        reason: F.gift.blockedReason || null,
        blockedMs: F.gift.blocked && F.gift.blockedAt ? Math.max(0, Math.round(now() - F.gift.blockedAt)) : 0,
        retries: F.gift.retries || 0,
        escaped: !!F.gift.escaped,
        escapeReason: F.gift.escapeReason || null,
        // Compact, plain-data evidence for the panel banner; DOM nodes stay out of the status.
        dialog: F.gift.lastDialog ? {
          text: String(F.gift.lastDialog.text || '').slice(0, 120),
          controls: (F.gift.lastDialog.controls || []).slice(0, 12).map(function (c) {
            return { text: String(c.text || ''), className: String(c.className || '') };
          }),
        } : null,
        prompt: F.gift.candidate ? {
          cx: F.gift.candidate.cx, cy: F.gift.candidate.cy, w: F.gift.candidate.w, h: F.gift.candidate.h,
          via: F.gift.candidate.via,
        } : null,
        boxPoint: F.gift.candidate ? {
          x: Math.round(F.gift.candidate.cx),
          y: Math.round(F.gift.candidate.cy + (F.gift.candidate.h || 0) * 1.6),
        } : null,
      } : null,
      giftOpen: !!F.giftOpen,
      giftBlocked: !!F.giftBlocked,
      giftEscaped: !!(F.gift && F.gift.escaped),
      travel: F.travelState ? F.travelState() : null,
      traveling: F.travelActive ? !!F.travelActive() : false,
      lastBubbleCause: F.lastBubbleCause || null,
      lastDialCause: F.lastDialCause || null,
      lastAttemptLoss: F.lastAttemptLoss || null,
      sinceBubbleMs: F.lastBubbleAt ? Math.round(now() - F.lastBubbleAt) : null,
      sinceDialMs: F.geoAt ? Math.round(now() - F.geoAt) : null,
      stats: F.stats || {},
      accuracy: {
        attempts: s.attempts || 0, caught: s.caught || 0, lost: s.lost || 0,
        presses: s.presses || 0, shapeHits: s.shapeHits || 0,
        pressAccepted: s.pressAccepted || 0, pressRejected: s.pressRejected || 0,
        firstPressHeld: s.firstPressHeld || 0, firstPressForced: s.firstPressForced || 0,
        firstPressHeldForced: s.firstPressHeldForced || 0,
        pressAcceptRate: s.pressAccepted + s.pressRejected
          ? +((s.pressAccepted || 0) / (s.pressAccepted + s.pressRejected)).toFixed(3) : null,
        pressVerdicts: verdicts,
        pressAcceptRateObserved: verdicts.observed.rate,
        openAttempt: F.attempt ? { n: F.attempt.n, presses: F.attempt.presses } : null,
        byWidth: F.widthReport(),
      },
      pressesThisDial: F.pressesThisDial,
      pendingMs: F.pend ? Math.round(F.pend.at - now()) : null,
      ledger: { total: book.total || 0, species: Object.keys(book.species || {}).length, shiny: book.shiny || 0 },
      logTail: F.events.slice(-8),
    };
  };

  /**
   * Why fishing is or is not happening, in one word plus one action: the state a support question
   * would otherwise need five console commands to reconstruct. Pure read - it takes no samples and
   * starts no timer, so a panel may poll it.
   */
  /** Raw doctor inputs shared by F.doctor() and the cheap health-key doctor projection. */
  function doctorInputs(p, t) {
    const s = F.stats || {};
    return {
      running: !!F.running,
      paused: !!F.paused,
      hidden: !realVisible(), pipActive: pipActive(), pipSlow: !!F.pipSlow,
      stalled: !!F.stalled,
      runAgeMs: F.running && F.startedAt ? Math.round(t - F.startedAt) : null,
      lastTickAgoMs: F.lastTickAt ? Math.round(t - F.lastTickAt) : null,
      postRender: !!F._postRender,
      snapshot: p.snapshot,
      readback: p.readback,
      longtasks: p.longtasks,
      worstFrameMs: p.worst,
      needsSeat: !!F.needsSeat,
      resultMissing: !!F.resultMissing,
      profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
      gameInventory: typeof F.gameInventoryOpen === 'function' ? !!F.gameInventoryOpen() : false,
      giftOpen: !!F.giftOpen,
      giftBlocked: !!F.giftBlocked,
      giftStage: F.gift ? F.gift.stage : 'none',
      giftReason: F.gift ? (F.gift.blockedReason || null) : null,
      playerBlocked: !!(F.bubblePrev && F.bubblePrev.blockedUntil && t < F.bubblePrev.blockedUntil),
      sincePromptMs: F.lastBubbleAt ? Math.round(t - F.lastBubbleAt) : null,
      sinceDialMs: F.geoAt ? Math.round(t - F.geoAt) : null,
      accepted: s.pressAccepted || 0,
      rejected: s.pressRejected || 0,
      acceptRate: (s.pressAccepted || 0) + (s.pressRejected || 0)
        ? (s.pressAccepted || 0) / ((s.pressAccepted || 0) + (s.pressRejected || 0))
        : null,
      dials: s.dials || 0,
      held: s.firstPressHeld || 0,
      forced: s.firstPressForced || 0,
      holdPassesMax: s.holdPassesMax || 0,
    };
  }

  /**
   * Counters the doctor reads, as a cheap perf-shaped snapshot: no gap sort, no rates, no layout.
   * Shared by F.healthKey()'s doctor projection and F.doctor() so a panel tick does not build the
   * whole perf report twice only to classify the run.
   */
  function cheapPerfReport(t) {
    const endT = (F.running || !perf.stoppedAt) ? t : perf.stoppedAt;
    const uptime = perf.startedAt ? endT - perf.startedAt : 0;
    const allocRate = uptime ? +(perf.allocMB / (uptime / 1000)).toFixed(2) : null;
    let ltIn = 0;
    for (const e of perf.ltRing) if (e && t - e.t <= 10000) ltIn++;
    const ltMaxMs = Math.round(perf.ltMax || 0);
    let worst = 0;
    for (const g of perf.gaps) if (g > worst) worst = g;
    const worstMs = worst ? +worst.toFixed(1) : 0;
    return {
      snapshot: { gl: perf.snapGL || 0, canvas2d: perf.snap2d || 0 },
      readback: { canvas2d: perf.read2d || 0, allocMBPerSec: allocRate },
      longtasks: { inLast10s: ltIn, maxMs: ltMaxMs },
      worst: worstMs,
    };
  }

  F.doctor = function (perfReport) {
    const t = now();
    const p = perfReport || cheapPerfReport(t);
    return doctor(doctorInputs(p, t));
  };

  /**
   * Press acceptance per probe offset. Acceptance means the game spawned a new triangle, so this is
   * the one number a timing sweep can score: "dial closed soon after" only ever grades the press
   * that finished the fish. A sweep is still a slow calibration pass, not a normal mode.
   */
  F.sweepReport = function () {
    return Object.keys(F.sweep)
      .map((k) => F.sweep[k])
      .sort((a, b) => a.biasMs - b.biasMs)
      .map((r) => ({
        biasMs: r.biasMs, presses: r.presses || 0,
        accepted: r.accepted || 0, rejected: r.rejected || 0,
        acceptRate: r.presses ? +((r.accepted || 0) / r.presses).toFixed(2) : null,
      }));
  };

  /** Fish attempts caught/lost per closing speed band - the number that says WHERE fish are lost. */
  F.bandReport = function () {
    const order = ['slow', 'mid', 'fast', 'blur'];
    return order.filter((k) => F.bands && F.bands[k]).map((k) => {
      const b = F.bands[k];
      return { band: b.band, attempts: b.attempts, caught: b.caught, lost: b.lost, presses: b.presses,
        catchRate: b.attempts ? +(b.caught / b.attempts).toFixed(3) : null };
    });
  };
  /**
   * Per-arm performance for an interleaved A/B, scored on FISH: attempts caught against attempts
   * lost. Presses are reported too, because a faster arm that lands more presses per fish is only
   * better if it also catches more fish.
   */
  F.armReport = function () {
    return Object.keys(F.arms || {}).map((k) => {
      const a = F.arms[k];
      return { arm: a.arm, attempts: a.attempts, caught: a.caught, lost: a.lost, presses: a.presses,
        dials: a.dials,
        catchRate: a.attempts ? +(a.caught / a.attempts).toFixed(3) : null,
        pressesPerCatch: a.caught ? +(a.presses / a.caught).toFixed(2) : null };
    });
  };

  /** Fish attempts caught/lost per dial-width band - the rare-dial signal speed bands hide. */
  F.widthReport = function () {
    const order = ['narrow', 'mid', 'wide', 'full', 'unknown'];
    return order.filter((k) => F.widths && F.widths[k]).map((k) => {
      const b = F.widths[k];
      const accepted = b.accepted || 0;
      const rejected = b.rejected || 0;
      const dialHits = b.dialHits || 0;
      const dialMisses = b.dialMisses || 0;
      return { band: b.band, attempts: b.attempts, caught: b.caught, lost: b.lost, presses: b.presses,
        accepted, rejected,
        pressHitRate: accepted + rejected ? +(accepted / (accepted + rejected)).toFixed(3) : null,
        dialHits, dialMisses,
        dialHitRate: dialHits + dialMisses ? +(dialHits / (dialHits + dialMisses)).toFixed(3) : null,
        pressesPerAttempt: b.attempts ? +(b.presses / b.attempts).toFixed(2) : null,
        catchRate: b.attempts ? +(b.caught / b.attempts).toFixed(3) : null };
    });
  };

  /**
   * Caught fish per rarity, with the average dial width and presses it took. Losses cannot be
   * assigned a rarity (no card parsed), so this is a "what landed" report, not a fake catch rate.
   */
  F.rarityReport = function () {
    const tierRank = (r) => {
      const i = TIER_ORDER.indexOf(r);
      return i < 0 ? TIER_ORDER.length : i;
    };
    return Object.keys(F.rarities || {}).map((k) => {
      const r = F.rarities[k];
      return { rarity: r.rarity, caught: r.caught, presses: r.presses,
        avgWidth: r.widthN ? +(r.widthSum / r.widthN).toFixed(1) : null,
        pressesPerCatch: r.caught ? +(r.presses / r.caught).toFixed(2) : null };
    }).sort((a, b) => tierRank(a.rarity) - tierRank(b.rarity) || (a.rarity < b.rarity ? -1 : 1));
  };

  /**
   * The calibration surface: the live timing knobs plus the reports that say where fish are lost.
   * Call with no argument to read it; F.tune({ marginDeg: 6 }) applies a knob to the live run.
   * This is deliberately console-only: the panel's one-button flow must not silently re-time itself.
   */
  F.calibration = function () {
    const opts = F.opts || {};
    const widths = F.widthReport();
    const narrow = widths.filter((w) => w.band === 'narrow' && w.attempts >= 5)[0] || null;
    return {
      opts: {
        trigger: opts.trigger, pressWith: opts.pressWith, leadMs: opts.leadMs,
        marginDeg: opts.marginDeg, midDeg: opts.midDeg, biasMs: opts.biasMs,
        firstPressMinN: opts.firstPressMinN, firstPressMinSpanMs: opts.firstPressMinSpanMs,
        fastFirstPress: !!opts.fastFirstPress,
        firstPressMaxRms: opts.firstPressMaxRms, firstPressMaxWaitMs: opts.firstPressMaxWaitMs,
        insideNowMs: opts.insideNowMs, stallDialMs: opts.stallDialMs,
        firstPressMaxWidthDeg: opts.firstPressMaxWidthDeg, firstPressFastOmega: opts.firstPressFastOmega,
      },
      press: {
        accepted: (F.stats && F.stats.pressAccepted) || 0,
        rejected: (F.stats && F.stats.pressRejected) || 0,
        rate: F.accuracy ? F.accuracy().pressAcceptRate : null,
      },
      byWidth: widths,
      byBand: F.bandReport(),
      byRarity: F.rarityReport(),
      // Additive, memory-only: the last explicit calibration's palette verdict, null before one.
      detector: { lastCalibration: lastCalibration || null },
      note: narrow && narrow.catchRate != null && narrow.catchRate < 0.5
        ? 'narrow dials are losing more than half their fish; inspect marginDeg and leadMs before the general settings'
        : 'read byWidth/byBand after a session; a band needs five attempts before its rate means anything',
    };
  };

  /**
   * Cheap cache key for F.detectorHealth() and the chip doctor: assembles the raw facts with the
   * shared doctor helper and asks detector-health's inputKey() to key only the values that can
   * change the displayed line/title, report state or doctor verdict/action. It never calls
   * F.perf(), F.doctor(), F.accuracy() or detectorHealthApi.health().
   */
  F.healthKey = function (opts) {
    try {
      if (typeof detectorHealthApi.inputKey !== 'function') return null;
      const o = opts || {};
      const t = now();
      const pCheap = cheapPerfReport(t);
      const css = (typeof uiCssSizeForReport === 'function' ? uiCssSizeForReport()
        : (typeof uiCssSize === 'function' ? uiCssSize() : null));
      const rbUI = readbackStatus(css && (css.sx !== 1 || css.sy !== 1) ? scaledHealth : glHealth,
        t, uiCanvas ? (glCtx ? 'gl' : 'canvas2d') : 'none');
      const rbSnap = readbackStatus(sglHealth, t, uiCanvas ? (sgl ? 'gl' : 'canvas2d') : 'none');
      const facts = {
        at: t,
        phase: o.phase || (F.paused ? 'paused' : (F.running ? 'running' : 'idle')),
        pauseReason: o.pauseReason || null,
        running: !!F.running,
        paused: !!F.paused,
        visible: realVisible(),
        stalled: !!F.stalled,
        hidden: !realVisible(), pipActive: pipActive(), pipSlow: !!F.pipSlow,
        needsSeat: !!F.needsSeat,
        giftOpen: !!F.giftOpen,
        giftBlocked: !!F.giftBlocked,
        typing: !!F.typing,
        profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
        gameInventory: typeof F.gameInventoryOpen === 'function' ? !!F.gameInventoryOpen() : false,
        traveling: typeof F.travelActive === 'function' ? !!F.travelActive() : false,
        resultMissing: !!F.resultMissing,
        runAgeMs: F.running && F.startedAt ? Math.round(t - F.startedAt) : null,
        sincePromptMs: F.lastBubbleAt ? Math.round(t - F.lastBubbleAt) : null,
        sinceDialMs: F.geoAt ? Math.round(t - F.geoAt) : null,
        pauseMs: Number(o.pauseMs) > 0 ? Math.round(Number(o.pauseMs)) : 0,
        viewScale: typeof viewScaleNow === 'function' ? viewScaleNow() : null,
        prompt: detectorStats.prompt,
        dial: detectorStats.dial,
        card: Object.assign({ pending: !!F.cardWait }, detectorStats.card),
        readback: { ui: rbUI, snapshot: rbSnap },
        calibration: lastCalibration,
        doctor: doctor(doctorInputs(pCheap, t)),
      };
      return detectorHealthApi.inputKey(facts);
    } catch (e) { return null; }
  };

  /**
   * Read-only health projection for the panel and console: one state plus per-channel facts. It
   * calls F.doctor()/F.perf() only when asked, never from the tick, and never writes F.opts or a
   * threshold. A failure here must not be able to break the tick or the panel render.
   */
  F.detectorHealth = function (opts) {
    try {
      const o = opts || {};
      const t = now();
      // A caller that already holds a current perf report can pass it in o.perf so one paint
      // sorts the frame gaps once; a missing or non-object report falls back to a fresh read.
      const p = (o.perf && typeof o.perf === 'object') ? o.perf : F.perf();
      // Reuse the one perf snapshot: doctor() would otherwise read the same counters again.
      const d = F.doctor(p);
      const rb = (p && p.readback && p.readback.health) || {};
      const rbCounts = (p && p.readback) || {};
      const snapCounts = (p && p.snapshot) || {};
      const facts = {
        at: t,
        phase: o.phase || (F.paused ? 'paused' : (F.running ? 'running' : 'idle')),
        pauseReason: o.pauseReason || null,
        running: !!F.running,
        paused: !!F.paused,
        visible: realVisible(),
        stalled: !!F.stalled,
        hidden: !realVisible(), pipActive: pipActive(), pipSlow: !!F.pipSlow,
        needsSeat: !!F.needsSeat,
        giftOpen: !!F.giftOpen,
        giftBlocked: !!F.giftBlocked,
        typing: !!F.typing,
        profileOpen: typeof F.profileOpen === 'function' ? !!F.profileOpen() : false,
        gameInventory: typeof F.gameInventoryOpen === 'function' ? !!F.gameInventoryOpen() : false,
        traveling: typeof F.travelActive === 'function' ? !!F.travelActive() : false,
        resultMissing: !!F.resultMissing,
        runAgeMs: F.running && F.startedAt ? Math.round(t - F.startedAt) : null,
        sincePromptMs: F.lastBubbleAt ? Math.round(t - F.lastBubbleAt) : null,
        sinceDialMs: F.geoAt ? Math.round(t - F.geoAt) : null,
        pauseMs: Number(o.pauseMs) > 0 ? Math.round(Number(o.pauseMs)) : 0,
        viewScale: typeof viewScaleNow === 'function' ? viewScaleNow() : null,
        prompt: Object.assign({}, detectorStats.prompt),
        dial: Object.assign({}, detectorStats.dial),
        card: Object.assign({ pending: !!F.cardWait }, detectorStats.card),
        readback: {
          ui: rb.ui || {},
          snapshot: rb.snapshot || {},
          calls: rbCounts.calls || 0,
          gl: rbCounts.gl || 0,
          canvas2d: rbCounts.canvas2d || 0,
          snapshotGl: snapCounts.gl || 0,
          snapshotCanvas2d: snapCounts.canvas2d || 0,
        },
        calibration: lastCalibration,
        doctor: d,
      };
      return typeof detectorHealthApi.health === 'function'
        ? detectorHealthApi.health(facts)
        : { state: 'unavailable', reason: 'health-module-unavailable', severity: 'low',
          action: 'read __fish.doctor() and __fish.calibration()', findings: [], channels: {}, calibration: lastCalibration };
    } catch (e) {
      return { state: 'unavailable', reason: 'health-error', severity: 'low',
        action: 'read __fish.doctor() and __fish.calibration()', findings: [], channels: {}, calibration: lastCalibration };
    }
  };

  /** Apply numeric timing knobs, maxMinutes, or logUrl to the live run. Returns the calibration report. */
  F.tune = function (patch) {
    if (!patch || typeof patch !== 'object') return F.calibration();
    if (!F.opts) F.opts = {};
    if (patch.fastFirstPress != null) F.opts.fastFirstPress = !!patch.fastFirstPress;
    if (patch.inPlaceRecover != null) F.opts.inPlaceRecover = patch.inPlaceRecover === true;   // only true is on
    if (patch.logUrl !== undefined) F.logUrl = patch.logUrl ? String(patch.logUrl) : null;
    ['leadMs', 'marginDeg', 'midDeg', 'biasMs', 'pressGapMs', 'schedHorizonMs', 'maxMinutes',
      'firstPressMinN', 'firstPressMinSpanMs', 'firstPressMaxRms', 'firstPressMaxWaitMs',
      'firstPressMaxWidthDeg', 'firstPressFastOmega', 'insideNowMs', 'stallDialMs'].forEach((k) => {
      const n = Number(patch[k]);
      if (patch[k] != null && isFinite(n)) F.opts[k] = n;
    });
    return F.calibration();
  };

  /**
   * The honesty layer. A "win" here means a parsed catch card, nothing else: shape hits are
   * counted separately because they were once mistaken for wins and produced a 100% hit rate
   * against 2 real fish.
   */
  F.accuracy = function () {
    const s = F.stats || {};
    const presses = s.presses || 0;
    // Whole-session totals. The attempts ring is capped at 200, so deriving the headline from it
    // made accuracy() disagree with status() after 200 fish and divided session presses by a
    // ring-sized catch count. The ring now only feeds `recent`; the band reports use session maps.
    const attempts = s.attempts || 0;
    const caught = s.caught || 0;
    const lost = s.lost || 0;
    const verdicts = pressVerdictReport(s.pressVerdicts);
    return {
      attempts, caught, lost,
      catchRate: caught + lost ? +(caught / (caught + lost)).toFixed(3) : null,
      presses, pressesPerCatch: caught ? +(presses / caught).toFixed(2) : null,
      pressAccepted: s.pressAccepted || 0, pressRejected: s.pressRejected || 0,
      firstPressHeld: s.firstPressHeld || 0, firstPressForced: s.firstPressForced || 0,
      firstPressHeldForced: s.firstPressHeldForced || 0,
      pressAcceptRate: s.pressAccepted + s.pressRejected
        ? +((s.pressAccepted || 0) / (s.pressAccepted + s.pressRejected)).toFixed(3) : null,
      // The honest denominator: only verdicts where the spawn was actually seen.
      pressVerdicts: verdicts,
      pressAcceptRateObserved: verdicts.observed.rate,
      openAttempt: F.attempt ? { n: F.attempt.n, presses: F.attempt.presses, dials: F.attempt.dials, ms: Math.round(now() - F.attempt.startedAt) } : null,
      shapeHits: s.shapeHits || 0,
      // The last ten fish, each with its own denominator: presses the game answered with a new
      // triangle (accepted = inside the wedge), presses it did not, and dials that ended on a hit
      // or timed out instead. A narrow band with no accepted presses is the complaint, in numbers.
      recent: (F.attempts || []).slice(-10).map((a) => ({
        n: a.n, verdict: a.verdict, why: a.why || null,
        width: a.avgWidth, band: a.widthBand,
        presses: a.presses, accepted: a.pressAccepted || 0, rejected: a.pressRejected || 0,
        pressHitRate: a.pressHitRate == null ? null : a.pressHitRate,
        dials: a.dials, dialHits: a.dialHits || 0, dialMisses: a.dialMisses || 0,
        species: a.species || null, rarity: a.rarity || null,
      })),
      byBand: F.bandReport(), byArm: F.armReport(),
      byWidth: F.widthReport(), byRarity: F.rarityReport(),
      oracle: 'parsed catch text closes a fish attempt; a press alone is never a win or a loss',
    };
  };

  /**
   * The catch ledger, as the panel and the console read it. This is history, not a scoreboard: it
   * only ever contains catches whose card text parsed. It survives a reload because it lives in
   * localStorage, and it needs no server.
   */
  /** @type {string} */
  let logSummaryKey = '';
  /** @type {any} */
  let logSummaryVal = null;
  F.log = function () {
    const t = Date.now();
    // Read the game's already-loaded fishing collection. This is a cache read, never a fetch;
    // when the game has not loaded it yet, the panel falls back to the local ledger.
    /** @type {{ names: string[], shiny: number, key: string, savedAt?: number } | null} */
    let journal = null;
    let source = 'local';
    try { journal = gameJournalReader.read(); } catch (e) { journal = null; }
    if (journal) {
      source = 'game';
    } else if (typeof gameJournalReader.readCached === 'function') {
      // No per-tick storage read: the reader loads this snapshot once and keeps it in memory.
      try { journal = gameJournalReader.readCached(); } catch (e) { journal = null; }
      if (journal) source = 'game-cache';
    }
    const journalKey = journal ? journal.key : '';
    const journalPart = journal
      ? source + ':' + journalKey + (source === 'game-cache' ? ':' + String(journal.savedAt || '') : '')
      : '';
    const key = ledgerStore.getEpoch() + ':' + logDay(t) + ':' + journalPart;
    if (logSummaryVal && logSummaryKey === key) return logSummaryVal;
    const book = loadLedger();
    const summary = logSummary(book, t);
    // The raw unknown map is cumulative history; the worklist says what is still a gap today.
    summary.worklist = unknownWorklist(book);
    // Both projections are cached with the summary (same ledger epoch/day/game snapshot), so the
    // panel reads 232 catalogue rows once per change rather than once per paint.
    summary.completion = speciesCompletion(book);
    summary.gameCompletion = journal ? speciesCompletionFromNames(journal.names, { shiny: journal.shiny }) : null;
    summary.speciesSource = journal ? source : 'local';
    summary.speciesKey = journalKey;
    summary.speciesSyncedAt = journal && typeof journal.savedAt === 'number' ? journal.savedAt : null;
    logSummaryKey = key;
    logSummaryVal = summary;
    return summary;
  };
  /** Which catch history the panel reads and writes. No argument reads it. */
  F.logProfile = function (name) {
    if (name === undefined) return logProfile;
    const next = String(name || '').trim().replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 24) || 'default';
    if (next !== logProfile) {
      logProfile = next;
      ledgerStore.setProfile(next);
      F.txtAt = now();            // text drawn before the switch is another card
    }
    return logProfile;
  };
  /** Every profile this browser has a ledger for. */
  F.logProfiles = function () { return logProfiles(); };
  /** The same ledger as one CSV row per species (paste it anywhere). */
  F.logCsv = function () {
    return logCsv(loadLedger());
  };
  /** Wipe the local catch history. fishserve's own CSVs are untouched. */
  F.logReset = function () {
    saveLedger(emptyLog());
    return true;
  };

  /* ---- the run store ---------------------------------------------------
   * Attempts used to live only in the in-memory ring, so one reload or one lost seat destroyed a
   * long session's sample. They now persist per profile - the same convention as the ledger and the
   * budget - and exportRun() merges the store with the live ring.
   */
  const RUN_KEY = 'autofish:run:v1';
  const RUN_PREFIX = RUN_KEY + ':';
  const RUN_CAP = 250;

  function runStoreKey() { return RUN_PREFIX + logProfile; }

  /** The compact row both the store and the export use; one shape, one place. */
  function runRowOf(a) {
    const wall = a.wallAt != null ? a.wallAt : null;
    return {
      // The counter restarts with the page while the store does not, so n alone repeats after a
      // reload (measured live: n=1 three times in one run). The id pairs the wall clock with n and
      // is what the merge dedupes on.
      id: wall != null ? wall + '-' + (a.n || 0) : 'x-' + (a.n || 0),
      n: a.n, v: a.verdict || null, why: a.why || null, lossDiag: a.lossDiag || null, ms: a.ms || 0,
      p: a.presses || 0, pa: a.pressAccepted || 0, pr: a.pressRejected || 0,
      d: a.dials || 0, w: (a.avgWidth != null && isFinite(a.avgWidth)) ? +a.avgWidth.toFixed(1) : null,
      wb: a.widthBand || null, b: a.band || null,
      dl: Array.isArray(a.dialLog) && a.dialLog.length ? a.dialLog : null,
      sp: a.species || null, r: a.rarity || null,
      // Wall clock, captured once at resolve. performance.now() is a page-relative clock, so the
      // first export dated the run to 1970 - and a per-call Date.now() here would give the stored
      // row and its in-memory twin different keys and double-count the attempt.
      t: a.wallAt != null ? a.wallAt : (a.startedAt != null ? Math.round(a.startedAt) : null),
    };
  }

  function loadRunRows() {
    try {
      const raw = localStorage.getItem(runStoreKey());
      if (!raw) return [];
      const rows = JSON.parse(raw);
      return Array.isArray(rows) ? rows : [];
    } catch (e) { return []; }
  }

  /**
   * Persist one resolved attempt. Never throws: the page is mid-render inside the game's own frame,
   * and a storage failure must not take the fishing loop down with it.
   */
  function saveRunRow(a) {
    try {
      const rows = loadRunRows();
      rows.push(runRowOf(a));
      while (rows.length > RUN_CAP) rows.shift();
      localStorage.setItem(runStoreKey(), JSON.stringify(rows));
      F.runStoreError = null;
    } catch (e) {
      F.runStoreError = String((e && e.message) || e);
    }
  }

  /**
   * One blob for a finished run: every attempt, the interval around the rate, the environment it ran
   * in, and what the bot thought of itself at the end. Rendering it in a shell means the numbers in
   * README/STATE are recomputed from attempts instead of transcribed by hand.
   *
   *   copy(__fish.exportRun())      // JSON, paste it into the notebook review
   *   __fish.exportRun({ reset: true })   // export, then clear the stored run
   */
  F.exportRun = function (opts) {
    const o = opts || {};
    const rows = loadRunRows().concat((F.attempts || []).map(runRowOf));
    const seen = {}, merged = [];
    for (const r of rows) {
      if (!r || r.n == null) continue;
      const key = r.id || (r.n + ':' + (r.t || 0));
      if (seen[key]) continue;
      seen[key] = 1;
      merged.push(r);
    }
    // Rows from different pages have unrelated clocks: sort the timed ones by wall clock and keep
    // the rest in resolution order rather than pretending one clock covers both.
    const timed = merged.filter((r) => r.t != null && r.t > 1e12).map((r) => r.t).sort((a, b) => a - b);
    merged.sort((a, b) => {
      const at = a.t != null && a.t > 1e12, bt = b.t != null && b.t > 1e12;
      if (at && bt) return a.t - b.t || (a.n || 0) - (b.n || 0);
      if (at !== bt) return at ? 1 : -1;
      return (a.n || 0) - (b.n || 0);
    });
    const asAttempts = merged.map((r) => ({
      verdict: r.v, band: r.b, widthBand: r.wb, presses: r.p,
      pressAccepted: r.pa, pressRejected: r.pr, dials: r.d,
      avgWidth: r.w, ms: r.ms, species: r.sp, rarity: r.r, why: r.why, startAt: r.t, dialLog: r.dl,
    }));
    const p = F.perf();
    // The panel owns guard/blind state. A missing hook (an older panel) or a throwing one must
    // not make exportRun fail: the export is the night's only record.
    /** @type {any} */
    let panelState = null;
    try {
      panelState = typeof F.exportDiag === 'function' ? F.exportDiag() : null;
    } catch (e) {
      panelState = { error: String((e && e.message) || e) };
    }
    const out = {
      version: F.version,
      exportedAt: new Date().toISOString(),
      profile: logProfile,
      stored: loadRunRows().length,
      storeError: F.runStoreError || null,
      // A run that started before 3.9.15 carries page-clock timestamps for part of its rows; a
      // fabricated 1970 date is worse than an honest null.
      startedAt: timed.length ? new Date(timed[0]).toISOString() : null,
      endedAt: timed.length ? new Date(timed[timed.length - 1]).toISOString() : null,
      untimedRows: merged.length - timed.length,
      // Read-only mission snapshot (D1): what the Quests DOM shows, or null when it shows
      // nothing. Same contract as panelState above - a missing or throwing panel hook must
      // never fail the export, which is the night's only record.
      missions: (function () {
        try { return typeof F.exportMissions === 'function' ? F.exportMissions() : null; }
        catch (e) { return { error: String((e && e.message) || e) }; }
      })(),
      // D2 claim-handling state (additive, same contract as missions above): what the guarded
      // claim pass did last, or null when the panel has none.
      claims: (function () {
        try { return typeof F.exportClaimState === 'function' ? F.exportClaimState() : null; }
        catch (e) { return { error: String((e && e.message) || e) }; }
      })(),
      travel: F.travelState ? F.travelState() : null,
      presses: pressAcceptSummary(F.pressLog),
      prediction: predictionSummary(F.predLog),
      pressLog: (F.pressLog || []).slice(-60),
      run: runSummary(asAttempts, {
        cut: F.cutReason || null,
        locksDisarmed: (F.stats && F.stats.locksDisarmed) || 0,
        firstPressHeld: (F.stats && F.stats.firstPressHeld) || 0,
        firstPressForced: (F.stats && F.stats.firstPressForced) || 0,
        firstPressHeldForced: (F.stats && F.stats.firstPressHeldForced) || 0,
      }),
      perf: {
        fps: p.fps, p50: p.p50, p95: p.p95, worst: p.worst,
        longtasks: p.longtasks, snapshot: p.snapshot, readback: p.readback, rates: p.rates,
      },
      doctor: F.doctor ? F.doctor() : null,
      guard: panelState && panelState.guard ? panelState.guard : null,
      pipActive: panelState && panelState.pipActive != null ? !!panelState.pipActive : null,
      pipSlow: panelState && panelState.pipSlow != null ? !!panelState.pipSlow : null,
      blind: panelState && panelState.blind ? panelState.blind : null,
      diagError: panelState && panelState.error ? panelState.error : null,
      opts: F.opts,
      attempts: merged,
    };
    if (o.reset) {
      try { localStorage.removeItem(runStoreKey()); } catch (e) {}
      F.attempts = [];
    }
    return JSON.stringify(out);
  };

  F.report = function () {
    return {
      version: F.version, accuracy: F.accuracy(), stats: F.stats, opts: F.opts,
      sweep: F.sweepReport(), bands: F.bandReport(), widths: F.widthReport(),
      rarities: F.rarityReport(), calibration: F.calibration(), outcomes: F.outcomes.slice(-60),
      attempts: (F.attempts || []).slice(-40),
      log: F.events.slice(-250),
      catchLog: F.log(),
    };
  };

  /** The timing maths, exposed so a live console can re-plan against a captured dial. */
  F.timing = { wrap180, fitOmega, planPress, sweepBias, omegaBand, widthBand, cardShapeOk, newTriangle, pressOutcome, castRecovery, cssPoint };

  /** The embedded species table, for a console that wants to check a rarity by hand. */
  F.catalogue = { count: SPECIES.length, tiers: TIER_ORDER.slice(), info: speciesInfo, describe: describeCatch };

  /** One-shot probes, safe to call from a normal task. */
  F.probeBubble = () => new Promise((res) => requestAnimationFrame(() => res(F.findBubble())));
  
  F.probeDial = (x, y) => new Promise((res) => requestAnimationFrame(() => res(F.lockDial(x, y))));
  F.probeDialAnywhere = () => new Promise((res) => requestAnimationFrame(() => res(dialAnywhere())));
  F.spaceTest = (where) => ({ consumed: !space(where || 'window') });

  /**
   * Colour calibration. Run this with a dial on screen: it reports the distinct RGB values
   * around the ring at several radii and how many degrees each occupies.
   *
   * The open question this exists to answer: the wedge colours seen in a screenshot
   * (base 142,138,111 / wedge 182,188,132) are NOT necessarily what the UI layer emits, and
   * a pin-colour test built on guessed thresholds produced zero detections in testing.
   * Run this first, then tighten GRN in this file to the values it prints.
   */
  F.calibrate = function () {
    return new Promise((res, rej) => requestAnimationFrame(() => {
      try {
      const prior = calibrationBaseline;
      // Single owner: src/detector-health.js declares the frozen table at module top level, so
      // the core in the same script/closure reads it directly. Bound, wrapped or plain stub
      // method-only APIs still resolve every field without repeating numeric literals, using a
      // hidden method property, or needing any global.
      const thresholdValues = function () {
        const owner = typeof detectorHealthThresholds !== 'undefined' ? detectorHealthThresholds : null;
        if (owner && typeof owner === 'object' && typeof owner.blindMs === 'number' &&
          typeof owner.blindRepairMs === 'number' && typeof owner.driftRgb === 'number' &&
          typeof owner.minSamples === 'number' && typeof owner.minChannelShare === 'number') {
          return owner;
        }
        // Never return the old terminal empty object when the shared owner is truly absent.
        throw new Error('detector-health threshold table unavailable');
      };
      const fallback = (status, advice, count) => ({
        status: status,
        advice: advice,
        baseline: false,
        samples: count || 0,
        classified: 0,
        unclassified: 0,
        palette: null,
        drift: { wedge: null, base: null, rim: null, pin: null },
        thresholds: Object.assign({}, thresholdValues()),
      });
      const report = (samples) => {
        if (typeof detectorHealthApi.paletteReport !== 'function') {
          return fallback('unavailable', 'detector-health module unavailable', 0);
        }
        try {
          return detectorHealthApi.paletteReport(samples, prior);
        } catch (e) {
          return fallback('unreadable', 'detector-health palette analysis failed: ' + String((e && e.message) || e),
            Array.isArray(samples) ? samples.length : 0);
        }
      };
      const finish = (result) => {
        lastCalibration = result.analysis;
        res(Object.assign({ baseline: !prior && result.analysis.status === 'ok' }, result));
      };
      try {
        /** @type {any} */
        let g = null;
        try { g = F.hint && typeof F.lockDial === 'function' ? F.lockDial(F.hint.x, F.hint.y) : null; } catch (e) { g = null; }
        if (!g) {
          const analysis = report([]);
          if (analysis.status === 'no-dial') {
            analysis.advice = 'no dial on screen (idle or hidden); keep the dial in view and run calibration again';
          }
          return finish({ error: 'no dial on screen', analysis });
        }
        const pad = 14, half = Math.round(g.R + pad);
        /** @type {any} */
        let r = null;
        try { r = readUI(g.cx - half, g.cy - half, half * 2, half * 2); } catch (e) { r = null; }
        if (!r) {
          const analysis = Object.assign(report([]), {
            status: 'unreadable',
            advice: 'the dial read failed; check the readback path',
            baseline: false,
          });
          return finish({ error: 'read failed', g, analysis });
        }
        const out = { geo: g, radii: {} };
        const samples = [];
        for (const f of [0.4, 0.5, 0.62, 0.74, 0.86]) {
          const rr = Math.round(g.R * f);
          const hist = {};
          for (let k = 0; k < 72; k++) {
            const a = k * 2 * Math.PI / 72;
            const c = PX(r, Math.round(g.cx + rr * Math.sin(a)), Math.round(g.cy - rr * Math.cos(a)));
            if (c[3] <= 60) continue;
            const key = c[0] + ',' + c[1] + ',' + c[2];
            hist[key] = (hist[key] || 0) + 1;
            samples.push({ r: f, angle: k * 5, rgb: [c[0], c[1], c[2]], a: c[3] });
          }
          out.radii['r=' + f] = Object.entries(hist)
            .sort((a, b) => b[1] - a[1]).slice(0, 6)
            .map(([k, n]) => ({ rgb: k, degrees: n * 5 }));
        }
        // Analysis only: the five radii × 72 angles and this one readback are unchanged.
        const analysis = report(samples);
        if (analysis.status === 'ok' && !prior) calibrationBaseline = analysis;
        finish(Object.assign(out, { analysis }));
      } catch (e) {
        const analysis = Object.assign(fallback('unreadable', 'calibration failed: ' + String((e && e.message) || e), 0), { baseline: false });
        finish({ error: String((e && e.message) || e), analysis });
      }
      } catch (e) {
        // A missing shared threshold owner must reject, not leave the calibration promise pending.
        rej(e);
      }
    }));
  };

  /* Wrap the finished detectors last, so their numbers include everything they do. Two
   * performance.now() calls per call is noise against a readback measured at ~2.1 ms. */
  const PERF_KEYS = { findBubble: 'bubble', findCatch: 'card', lockDial: 'lock', sample: 'sample' };
  Object.keys(PERF_KEYS).forEach((name) => {
    const orig = F[name];
    if (typeof orig !== 'function') return;
    const key = PERF_KEYS[name];
    F[name] = function () {
      const t0 = now();
      try { return orig.apply(this, arguments); }
      finally { perf[key] += now() - t0; perf[key + 'N']++; }
    };
  });

  /** Long-task totals plus the ones inside the last ten seconds. */
  function longTaskReport() {
    const t = now();
    let n = 0, max = 0;
    for (const e of perf.ltRing) {
      if (t - e.t <= 10000) { n++; if (e.ms > max) max = e.ms; }
    }
    return { total: perf.ltN, maxMs: Math.round(perf.ltMax), inLast10s: n, max10sMs: Math.round(max) };
  }

  /** lockDial's five phases as ms, ms per call and share of the call. */
  function lockPhases() {
    const total = perf.lock || 0, n = perf.lockN || 0;
    const one = (ms, extra) => Object.assign({
      ms: +ms.toFixed(1),
      msPerCall: n ? +(ms / n).toFixed(2) : null,
      pct: total ? +(100 * ms / total).toFixed(1) : null,
    }, extra || {});
    return {
      memoTries: n,
      memo: one(perf.lockMemo, { hits: perf.lockMemoN, skipped: perf.lockMemoSkipped, cold: perf.lockMemoCold }),
      grab: one(perf.lockGrab),
      mask: one(perf.lockMask),
      scan: one(perf.lockScan),
      refine: one(perf.lockRefine),
    };
  }

  /** Compact phase timing: totals plus a per-call average, no per-frame arrays. */
  function phaseReport(total, samples) {
    return { ms: +total.toFixed(2), msPerCall: samples ? +(total / samples).toFixed(2) : null };
  }

  /**
   * Cheap cache key for renderPerf(): only the values its line and titles display. Raw frame
   * counts/revisions, sub-display accuracy counters and sub-rounded ms/s shares do not invalidate
   * it. It never calls F.perf() or F.accuracy().
   */
  F.perfKey = function () {
    try {
      const s = F.stats || {};
      const end = (F.running || !perf.stoppedAt) ? now() : perf.stoppedAt;
      const uptime = perf.startedAt ? end - perf.startedAt : 0;
      const secs = uptime > 0 ? uptime / 1000 : 0;
      const hasAcc = !!((s.attempts || 0) || (s.presses || 0));
      const pv = s.pressVerdicts || {};
      const obs = pv.observed || {}, assumed = pv.assumed || {}, timing = pv.timing || {};
      const narrow = hasAcc && F.widths && F.widths.narrow && F.widths.narrow.band === 'narrow'
        ? F.widths.narrow : null;
      const hasFrames = !!perf.n;
      /** @type {number | null} */ let fps = null;
      /** @type {number | null} */ let p50 = null;
      /** @type {number | null} */ let p95 = null;
      /** @type {number | null} */ let worst = null;
      const gaps = perf.gaps || [];
      if (hasFrames && gaps.length) {
        // Numeric typed-array sort: no comparator callback per frame gap during a panel paint.
        const sorted = Float64Array.from(gaps).sort();
        const q = (p) => +sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))].toFixed(1);
        let sum = 0;
        for (let i = 0; i < sorted.length; i++) sum += sorted[i];
        fps = +(1000 / (sum / sorted.length)).toFixed(1);
        p50 = q(0.5); p95 = q(0.95); worst = +sorted[sorted.length - 1].toFixed(1);
      }
      // renderPerf rounds msPerSec to whole ms for display; key on that same rounded value.
      const share = (ms) => secs ? Math.round(+(((ms || 0) / secs)).toFixed(1)) : null;
      return [
        hasAcc ? 1 : 0,
        hasAcc ? (s.caught || 0) : 0, hasAcc ? (s.lost || 0) : 0,
        hasAcc ? (obs.accepted || 0) : 0, hasAcc ? (obs.rejected || 0) : 0,
        hasAcc ? (assumed.accepted || 0) : 0, hasAcc ? (assumed.rejected || 0) : 0,
        hasAcc ? (timing.accepted || 0) : 0, hasAcc ? (timing.rejected || 0) : 0,
        narrow ? 1 : 0, narrow ? (narrow.attempts || 0) : 0, narrow ? (narrow.caught || 0) : 0,
        hasFrames ? 1 : 0, fps, p50, p95, worst,
        share(perf.snap), share(perf.bubble), share(perf.lock), share(perf.card),
      ].join('|');
    } catch (e) { return null; }
  };

  /**
   * Frame budget and per-detector cost, from the last ~10 s of frames.
   *
   * Measure with the bot stopped, then running, and compare: the difference is what the bot costs.
   * On Chromium the readback is cheap; on Gecko (Zen) the same numbers are often several times
   * larger, which is a browser fact, not a bug in the detector.
   */
  F.perf = function () {
    const gaps = Float64Array.from(perf.gaps).sort();
    const q = (p) => gaps.length ? +gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))].toFixed(1) : null;
    const sum = gaps.reduce((s, v) => s + v, 0);
    // Measuring after a stop is normal (stop, then read the report): freeze at the stop.
    const end = (F.running || !perf.stoppedAt) ? now() : perf.stoppedAt;
    const uptime = perf.startedAt ? end - perf.startedAt : 0;
    const calls = { snapshot: perf.snapN, findBubble: perf.bubbleN, lockDial: perf.lockN, sample: perf.sampleN, findCatch: perf.cardN };
    const totals = { snapshot: perf.snap, findBubble: perf.bubble, lockDial: perf.lock, sample: perf.sample, findCatch: perf.card };
    const rates = perfRates(calls, totals, uptime);
    for (const key of Object.keys(rates)) {
      const r = rates[key];
      r.callsPerSec = r.callsPerSec == null ? null : +r.callsPerSec.toFixed(1);
      r.msPerCall = r.msPerCall == null ? null : +r.msPerCall.toFixed(2);
      r.msPerSec = r.msPerSec == null ? null : +r.msPerSec.toFixed(1);
      r.share = r.share == null ? null : +r.share.toFixed(3);
    }
    const healthAt = now();
    const rbCss = typeof uiCssSizeForReport === 'function' ? uiCssSizeForReport() : uiCssSize();
    return {
      frames: perf.n,
      uptimeMs: Math.round(uptime),
      fps: gaps.length ? +(1000 / (sum / gaps.length)).toFixed(1) : null,
      p50: q(0.5), p95: q(0.95),
      worst: gaps.length ? +gaps[gaps.length - 1].toFixed(1) : null,
      // share is the fraction of wall time; findBubble includes its snapshot, so they overlap.
      rates,
      // Full-resolution reads served from the renderer. `gl` is the WebGL readPixels path and
      // allocates only when its buffer grows; `canvas2d` is the fallback and allocates every
      // call. `allocMB` also counts the shared quarter-scale snapshot, so it is the whole
      // canvas-readback garbage rate, not just this path.
      readback: {
        calls: perf.readN,
        gl: perf.readGL,
        canvas2d: perf.read2d,
        mb: +perf.readMB.toFixed(1),
        allocMB: +perf.allocMB.toFixed(2),
        allocMBPerSec: uptime ? +(perf.allocMB / (uptime / 1000)).toFixed(2) : null,
        bufferMB: glBuf ? +(glBuf.byteLength / 1048576).toFixed(2) : 0,
        readScale: +readScaleFor(typeof canvasDprForReport === 'function' ? canvasDprForReport() : canvasDpr()).toFixed(3),
        detector: rbCss ? { w: rbCss.w, h: rbCss.h } : null,
        // Which path is actually serving each read, why it is off, and how long until a probe.
        // The counters above say how often a path was used; this says whether it can be used.
        health: {
          ui: (function () {
            const c = rbCss;
            return readbackStatus(c && (c.sx !== 1 || c.sy !== 1) ? scaledHealth : glHealth,
              healthAt, uiCanvas ? (glCtx ? 'gl' : 'canvas2d') : 'none');
          })(),
          snapshot: readbackStatus(sglHealth, healthAt, uiCanvas ? (sgl ? 'gl' : 'canvas2d') : 'none'),
        },
      },
      // Where lockDial's ms go. `pct` is that phase's share of lockDial's own total, so the parts
      // account for the call instead of being compared against guesses. `memo.hits` counts the
      // calls the remembered circle answered - a high hit rate is the fast path working.
      // Which path served the quarter-scale snapshot. 3.9.10 shipped a GL path that never engaged
      // and left no trace; a counter is the difference between noticing in a minute and never.
      snapshot: { gl: perf.snapGL, canvas2d: perf.snap2d, cacheHits: perf.snapCache, realReads: perf.snapReal },
      bubbleScan: {
        finds: perf.bubbleFinds,
        // Additive A3 measurement fields: calls stopped by the 40/90 ms throttle, calls answered by
        // the 200 ms negative pixel-miss reuse, real detector scans (non-throttled minus reuse),
        // alternate-canvas probes and their dense-world early rejects, and gate-positive misses.
        throttleExits: perf.bubbleThrottleExits || 0,
        pixelReuse: perf.bubblePixelReuse || 0,
        checkedScans: Math.max(0, perf.bubbleFinds - (perf.bubblePixelReuse || 0)),
        altProbes: perf.bubbleAltProbes || 0,
        altDenseRejects: perf.bubbleAltDense || 0,
        gateHits: perf.bubbleGateHits || 0,
        boxMisses: perf.bubbleBoxMisses || 0,
        // findBubble calls that reached a usable shared snapshot, not a refresh count; the actual
        // refresh count is snapshotPhases.samples.
        snapshotCalls: perf.bubbleSnapCalls,
        bandHits: perf.bubbleBandHits,
        bandMisses: perf.bubbleBandMisses,
        rotations: perf.bubbleRotations,
        fallbackGated: perf.bubbleFallbackGated || 0,
        // Why a scan ended where it did. The sum (cast + box + band + alt + anywhere + miss)
        // accounts for every non-throttled findBubble call.
        reasons: {
          cast: perf.bubbleCastHits,
          reel: perf.bubbleReelHits,
          box: perf.bubbleBoxHits,
          band: perf.bubbleBandHits,
          alt: perf.bubbleAltHits,
          anywhere: perf.bubbleAnywhereHits,
          miss: perf.bubbleMisses,
        },
      },
      // Where a real quarter-scale refresh spends its time. Cached snapshot() calls do not
      // increment samples, so these are costs, not a per-detector loop average.
      snapshotPhases: {
        samples: perf.snapPhaseN,
        draw: phaseReport(perf.snapDraw, perf.snapPhaseN),
        upload: phaseReport(perf.snapUp, perf.snapPhaseN),
        read: phaseReport(perf.snapRead, perf.snapPhaseN),
        compare: phaseReport(perf.snapCmp, perf.snapPhaseN),
      },
      // Seen from outside the loop. A block the bot did not cause looks identical to one it did,
      // and only this counter separates them; inLast10s is what doctor() reads.
      longtasks: longTaskReport(),
      lockPhases: lockPhases(),
      // false means the page's CSP refused `new Function` and the in-script scan is in use.
      scanCompiled: !!scanCompiled,
      scanCompileError,
    };
  };

  surfaces();
  F.pipActive = pipActive; F.fishingVisible = fishingVisible; F.realVisible = realVisible;
  window.__fish = F;
  return { installed: F.version, ui: !!uiCanvas, game: !!gameCanvas };
})();
