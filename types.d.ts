// Shared JSDoc / TypeScript contracts for lofitown-autofishing (dev-only; never shipped).

interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  interface Point {
    x: number;
    y: number;
  }

  interface Size {
    w: number;
    h: number;
  }

  type PlaceResult = Rect | 'pill';

  interface PlaceOpts {
    panel: Size;
    viewport: Size;
    margin?: number;
    topInset?: number;
    bottomInset?: number;
    exclude?: Rect | null;
    preferred?: Point | null;
  }

  type SessionPhase = 'idle' | 'running' | 'paused' | 'waiting' | 'cooldown';

  type SessionMode = 'flow' | 'timed';

  type PauseReason =
    | 'user'
    | 'hidden'
    | 'seat'
    | 'gift'
    | 'focus'
    | 'no-catch'
    | 'cast-stall'
    | 'player-block'
    | 'profile-open'
    | 'game-inventory'
    | 'result-missing';

  type StopReason =
    | PauseReason
    | 'duration'
    | 'daily-cap'
    | 'window'
    | 'errors'
    | 'no-seat'
    | 'gift-blocked'
    | 'core-crash'
    | 'detector-blind'
    | 'detector'
    | 'panel-error'
    | 'repair-loop';

  interface ScheduleWindow {
    on: boolean;
    start: string;
    stop: string;
  }

  interface SessionState {
    mode: SessionMode;
    phase: SessionPhase;
    durationMs: number;
    cooldownMs: number;
    dailyCapMs: number;
    hiddenStopMs: number;
    chain: boolean;
    window: ScheduleWindow;
    fishingMs: number;
    todayMs: number;
    carriedMs: number;
    dayStartMs: number;
    startedAt: number | null;
    lastTickAt: number | null;
    pauseReason: PauseReason | null;
    pausedAt: number | null;
    hiddenSince: number | null;
    visibleSince: number | null;
    seatSince?: number | null;
    giftSince?: number | null;
    resultSince?: number | null;
    stallSince?: number | null;
    /** The last cast-stall retry is spent; the panel owns the repair (reload or stop). */
    stallExhausted?: boolean;
    retryAt: number | null;
    retries: number;
    seatOverrideUntil: number | null;
    cooldownUntil: number | null;
    lastCatchAt: number | null;
    catchCount: number;
    /** Catches already carried by a restored Flow run; a fresh core starts at zero. */
    baseCatchCount: number;
    errWindowAt: number | null;
    errCount: number;
    errTotal: number;
    stopReason: string | null;
    stalled: boolean;
    blindPauseMs: number;
    blindPauseAt: number | null;
    blindBubbleMs: number | null;
    blindDialMs: number | null;
    blindHiddenPause: boolean;
  }

  interface SessionConfigPatch {
    mode?: SessionMode;
    durationMs?: number;
    cooldownMs?: number;
    dailyCapMs?: number;
    hiddenStopMs?: number;
    chain?: boolean;
    window?: Partial<ScheduleWindow>;
    todayMs?: number;
    cooldownUntil?: number | null;
    phase?: SessionPhase;
  }

  type SessionFact =
    | { type: 'config'; at?: number; patch?: SessionConfigPatch }
    | { type: 'start'; at?: number; restore?: { fishingMs: number; catchCount: number; startedAt: number | null } }
    | { type: 'stop'; at?: number; reason?: string; diag?: Record<string, unknown> | null }
    | { type: 'pause'; at?: number; reason?: 'focus' | 'user' }
    | { type: 'resume'; at?: number }
    | { type: 'skip-cooldown'; at?: number }
    | { type: 'hidden-start'; at?: number }
    | { type: 'hidden-return'; at?: number; hiddenMs?: number }
    | {
        type: 'tick';
        at?: number;
        visible?: boolean;
        catches?: number;
        errors?: number;
        todayMs?: number;
        seat?: boolean;
        gift?: boolean;
        giftStuck?: boolean;
        resultMissing?: boolean;
        stalled?: boolean;
        sinceBubbleMs?: number | null;
        sinceDialMs?: number | null;
        playerBlocked?: boolean;
        profileOpen?: boolean;
        gameInventory?: boolean;
        focus?: boolean;
      };

  type SessionAction =
    | { type: 'startCore'; maxMinutes: number }
    | { type: 'stopCore' }
    | { type: 'pauseCore' }
    | { type: 'resumeCore' }
    | { type: 'holdCasts'; on: boolean }
    | { type: 'stallExhausted' }
    | { type: 'wakeLock' }
    | { type: 'releaseWakeLock' }
    | { type: 'persist' }
    | {
        type: 'sessionRow';
        reason: string;
        minutes: number;
        catches: number;
        diag: Record<string, unknown> | null;
      }
    | { type: 'refuse'; reason: 'cooldown' | 'daily-cap' | 'window' | 'result-missing' };

  interface ReduceResult {
    state: SessionState;
    actions: SessionAction[];
  }

  interface ReviveGateResult {
    allow: boolean;
    times: number[];
  }

  interface BlindFacts {
    phase: SessionPhase | null;
    pauseReason: PauseReason | null;
    running: boolean;
    stalled: boolean;
    visible: boolean;
    fishingVisible?: boolean;
    pipActive?: boolean;
    pipSlow?: boolean;
    sinceBubbleMs: number | null;
    sinceDialMs: number | null;
    startedAt: number | null;
    runAgeMs: number | null;
    pauseMs: number;
    now: number;
  }

  interface CoreStatusLike {
    running?: boolean;
  }

  interface AutoFishLayoutApi {
    MARGIN: number;
    inflate(rect: Rect | null | undefined, by: number): Rect | null;
    intersects(a: Rect | null | undefined, b: Rect | null | undefined): boolean;
    unionRect(rects: Array<Rect | null | undefined>): Rect | null;
    place(opts: PlaceOpts): PlaceResult;
  }

  interface AutoFishSessionApi {
    /** The cast-stall retry budget the reducer enforces (copy reads this, never a literal). */
    MAX_RETRIES: number;
    CAST_STALL_MS: number;
    DEFAULTS: {
      mode: SessionMode;
      durationMs: number;
      cooldownMs: number;
      dailyCapMs: number;
      hiddenStopMs: number;
      chain: boolean;
      window: ScheduleWindow;
    };
    createState(overrides?: Partial<SessionState>): SessionState;
    reduce(state: SessionState, fact: SessionFact): ReduceResult;
    withinWindow(win: ScheduleWindow | null | undefined, at: number): boolean;
    parseClock(hhmm: string): number;
    coreGuard(state: SessionState | null | undefined, status: CoreStatusLike | null | undefined): 'revive' | null;
    reviveGate(times: number[] | null | undefined, now: number): ReviveGateResult;
    reloadGate(times: number[] | null | undefined, now: number): ReviveGateResult;
    blindSilence(s: BlindFacts | null | undefined): number | null;
    blindWarning(s: BlindFacts | null | undefined): number | null;
    clearBlindPause(s: SessionState): SessionState;
  }

  interface FishRow {
    t: number;
    species: string;
    rarity: string;
    raritySource?: 'card' | 'catalogue';
    shiny: boolean;
    golden?: boolean;
    profile?: string;
    quality?: string;
    weight?: string;
    value?: string;
    [key: string]: any;
  }

  interface FishStatus {
    running: boolean;
    paused: boolean;
    stalled: boolean;
    postRender?: boolean;
    lastTickAgoMs?: number | null;
    runAgeMs: number | null;
    catchCount: number;
    visible?: boolean;
    hidden?: boolean;
    pipActive?: boolean;
    pipSlow?: boolean;
    geo: { cx: number; cy: number; R: number; width?: number } | null;
    hint?: Point | null;
    pxScale?: number | null;
    viewScale?: number | null;
    needsSeat: boolean;
    gift?: {
      open: boolean; stage: string; tries: number; openTries?: number; boxTries?: number; actionTries?: number; claimTries?: number;
      blocked: boolean; reason: string | null;
      dialog?: { text: string; controls: Array<{ text: string; className: string }> } | null;
      prompt?: { cx?: number; cy?: number; w?: number; h?: number; via?: string } | null;
      boxPoint?: { x: number; y: number } | null;
    } | null;
    giftOpen?: boolean;
    giftBlocked?: boolean;
    resultMissing: boolean;
    resultMissingAt?: number | null;
    resultMissingAttempt?: ResultMissingEvidence | null;
    lastResultMissing?: ResultMissingEvidence | null;
    /** The core's switch for the in-place call (spec 2026-12-20); false unless the panel turned it on. */
    inPlaceRecover?: boolean;
    inPlaceUnlockAttempt?: InPlaceUnlockAttempt | null;
    lastInPlaceUnlock?: InPlaceUnlockOutcome | null;
    playerBlocked: boolean;
    profileOpen: boolean;
    gameInventory?: boolean;
    lastBubbleCause?: unknown;
    lastDialCause?: unknown;
    lastAttemptLoss?: unknown;
    sinceBubbleMs: number | null;
    sinceDialMs: number | null;
    stats: Record<string, any>;
    accuracy?: Record<string, any>;
    pressesThisDial?: number;
    pendingMs?: number | null;
    ledger?: { total: number; species: number; shiny: number };
    logTail?: unknown[];
    [key: string]: any;
  }

  /**
   * Bounded evidence written when the core latches a missing fishing result. Numbers and short
   * strings only - it rides on the existing run export, so it must stay cheap and dependency-free.
   *
   * `parseWhy` is what the card-text backstop answered: `empty` means nothing card-shaped was ever
   * drawn (the game never sent a result), any other value means a card was on screen and the reader
   * could not take it (`noprice`, `nowords`). That single field separates the two causes.
   */
  interface ResultMissingEvidence {
    n: number | null;
    presses: number;
    dials: number;
    dialHits: number;
    sinceDialCloseMs: number | null;
    parseWhy: string | null;
    shapeWhy: string | null;
    cardFrac: number | null;
    sinceCardMs: number | null;
    sincePromptMs: number | null;
    /** The game's input-lock reasons read at the latch (spec 2026-12-20, G5), or null when unreadable. */
    lock?: string[] | null;
    isFishing?: boolean | null;
    canCatch?: boolean | null;
    fish?: string | null;
    rarity?: string | null;
    /** The first 8 characters of the game's challenge id. */
    challenge?: string | null;
    /** `tap`, `space`, `tap+space`, `unknown` or `none` for this catch's dial, or null when not recorded. */
    dialCause?: string | null;
    /** Time since the core last found a REEL prompt, or null if it never did. */
    sinceReelMs?: number | null;
    /** Set after an in-place call: `in-place` when it recovered the game, else null. */
    recovered?: string | null;
    /** How long the in-place verification took, in ms. */
    recoverMs?: number | null;
    /** Why an in-place call failed (`lock-held`, `no-prompt`, `changed-before-call`, `threw`), or null. */
    recoverWhy?: string | null;
  }

  /**
   * Plain, read-only view of the game's FishingManager during a latched catch, built by
   * `gameStuckState`. A flag the game does not expose stays null, and no guard treats null as a pass.
   */
  interface GameStuckState {
    manager: boolean;
    prompt: boolean;
    lock: string[] | null;
    held: boolean;
    hasHandler: boolean;
    isFishing: boolean | null;
    canCatch: boolean | null;
    fish: string | null;
    rarity: string | null;
    challenge: string | null;
  }

  /** The one in-place unlock tried for a catch: its number, the loop time, and the lock reasons then. */
  interface InPlaceUnlockAttempt {
    n: number;
    at: number;
    reasons: string[];
  }

  /** How the last in-place unlock ended. `heldMs` is how long the game had been locked. */
  interface InPlaceUnlockOutcome {
    n: number;
    at: number;
    heldMs: number;
    verifyMs: number;
    ok: boolean;
    why: string | null;
  }

  /**
   * What the panel saw when a cast stalled: the facts that separate a game that never bit, a wrong
   * spot, a profile swallowing input and a detector that cannot see the prompt. Numbers and short
   * strings only; it rides on the diagnostics export and survives the hold (and the stop).
   */
  /** One blind/panel repair decision. `outcome` is a reload request, not proof of navigation. */
  interface BlindReloadEvidence {
    at: number;
    why: 'detector-blind' | 'panel-error' | 'manual';
    outcome: 'reloaded' | 'refused' | 'reload-failed';
    phase: SessionPhase | null;
    pauseReason: string | null;
    blindMs: number | null;
    sinceBubbleMs: number | null;
    sinceDialMs: number | null;
    tickErrors: number;
    lastTickError: string | null;
    retries: number;
    [key: string]: unknown;
  }

  /** One external-reload decision. It is a plan, not proof that the run continued. */
  interface ExternalReloadEvidence {
    at: number;
    navType: 'reload' | 'navigate';
    owned: boolean;
    resumed: boolean;
    reason: string;
  }

  interface StallEvidence {
    at: number;
    sinceBubbleMs: number | null;
    sinceDialMs: number | null;
    retries: number;
    presses: number | null;
    pressesLanded: number | null;
    dials: number | null;
    lastBubbleCause: unknown;
    lastDialCause: unknown;
    needsSeat: boolean;
    seat: 'seated' | 'unknown';
    profileOpen: boolean;
    gameInventory?: boolean;
    playerBlocked: boolean;
    typing: boolean;
    visible: boolean;
    pipActive?: boolean;
    pipSlow?: boolean;
    attemptWhy: string;
    parseWhy: string | null;
  }

  interface FishStartOpts {
    maxMinutes?: number;
    logUrl?: string | null;
    fastFirstPress?: boolean;
    [key: string]: unknown;
  }

  interface SpeciesTierCompletion {
    rarity: string;
    total: number;
    caught: number;
    pct: number;
  }

  interface SpeciesCaught {
    name: string;
    rarity: string;
    first: number | null;
    last: number | null;
    n: number;
    variants: number;
  }

  interface SpeciesGroupCompletion {
    id: string;
    label: string;
    kind: 'location' | 'event' | 'other';
    total: number;
    caught: number;
    pct: number;
    missing: string[];
  }

  /** The in-memory projection cached on F.log(); never persisted and never a receipt field. */
  interface SpeciesCompletion {
    caught: number;
    total: number;
    pct: number;
    byRarity: SpeciesTierCompletion[];
    groups: SpeciesGroupCompletion[];
    missing: string[];
    caughtSpecies: SpeciesCaught[];
    variants: { shiny: number; golden: number };
    unknown: number;
  }

  interface LogSummary {
    entries?: unknown[];
    unknown?: unknown[];
    profile?: string;
    worklist?: unknown;
    completion?: SpeciesCompletion;
    /** Game-wide completion from the game's fishing collection; absent until the game cache loads. */
    gameCompletion?: SpeciesCompletion | null;
    speciesSource?: 'game' | 'game-cache' | 'local';
    speciesKey?: string;
    speciesSyncedAt?: number | null;
    [key: string]: unknown;
  }

  interface DetectorPaletteChannel {
    n: number;
    share: number;
    rgb: number[] | null;
  }

  interface DetectorPaletteReport {
    status: string;
    advice: string;
    baseline: boolean;
    samples: number;
    classified?: number;
    unclassified?: number;
    palette: Record<string, DetectorPaletteChannel> | null;
    drift: { wedge: number | null; base: number | null; rim: number | null; pin: number | null } | null;
    [key: string]: any;
  }

  interface DetectorChannelHealth {
    state: string;
    reason: string | null;
    calls?: number;
    gl?: number;
    canvas2d?: number;
    fallbacks?: number;
    snapshotGl?: number;
    snapshotCanvas2d?: number;
    snapshotFallbacks?: number;
    pending?: boolean;
    resultMissing?: boolean;
    checks?: number;
    textFallbacks?: number;
    ui?: { path: string | null; fails: number; recoveries?: number; retryInMs?: number | null; permanent: boolean; reason: string | null };
    snapshot?: { path: string | null; fails: number; recoveries?: number; retryInMs?: number | null; permanent: boolean; reason: string | null };
    [key: string]: any;
  }

  interface DetectorHealthReport {
    state: string;
    reason: string;
    severity: string;
    action: string;
    active?: boolean;
    held?: boolean;
    hold?: string | null;
    visible?: boolean;
    hidden?: boolean;
    pipActive?: boolean;
    pipSlow?: boolean;
    runAgeMs?: number | null;
    silenceMs?: number | null;
    pauseMs?: number;
    phase?: string | null;
    viewScale?: number | null;
    findings: Array<{ channel: string; severity: string; code: string; action: string; evidence: any }>;
    channels: Record<string, DetectorChannelHealth>;
    calibration?: DetectorPaletteReport | null;
    [key: string]: any;
  }

  interface AutoFishDetectorHealthApi {
    BLIND_MS: number;
    BLIND_REPAIR_MS: number;
    WARMUP_MS: number;
    DRIFT_RGB: number;
    MIN_SAMPLES: number;
    MIN_CHANNEL_SHARE: number;
    THRESHOLDS: { blindMs: number; blindRepairMs: number; driftRgb: number; minSamples: number; minChannelShare: number };
    PALETTE: Record<string, number[]>;
    classify(rgb: number[]): string | null;
    paletteReport(samples: any, previous?: any): DetectorPaletteReport;
    inputKey(facts: any): string;
    health(facts: any): DetectorHealthReport;
  }

  declare const detectorHealthThresholds: Readonly<AutoFishDetectorHealthApi['THRESHOLDS']>;

  interface FishApi {
    version: string;
    start(opts?: FishStartOpts): unknown;
    stop(): unknown;
    pause(): unknown;
    resume(): unknown;
    holdCasts(on?: boolean): boolean;
    status(): FishStatus;
    doctor(perfReport?: Record<string, any>): { verdict?: string; ok?: boolean; severity?: string; issue?: string; fix?: string; action?: string; [key: string]: unknown };
    accuracy(): Record<string, unknown>;
    perf(): Record<string, any>;
    detectorHealth?(opts?: { phase?: string | null; pauseReason?: string | null; pauseMs?: number | null }): DetectorHealthReport;
    dialRecovery?(): { failed: boolean; fails: number; tries: number; lastR: number | null; lastInvalid: string | null };
    recalibrateDial?(): { ok: boolean; geo: GeoLock | null; failed?: boolean; fails?: number; tries?: number; lastR?: number | null; lastInvalid?: string | null; error?: string };
    log(n?: number): LogSummary;
    logCsv?(): string;
    logProfile(name?: string): string;
    logProfiles?(): string[];
    logReset?(): void;
    calibration?(): Record<string, any>;
    zones?(): { bubble?: Rect | null; dial?: Rect | null; card?: Rect | null; hintZone?: Rect | null; [key: string]: unknown };
    captureUI?(): void;
    _shot?: string | null;
    stats?: Record<string, any>;
    setPromptMask(opts?: unknown): unknown;
    tune(opts?: unknown): unknown;
    exportRun(opts?: { reset?: boolean }): string;
    pipActive?(): boolean;
    fishingVisible?(): boolean;
    realVisible?(): boolean;
    /** Attach the PiP preview canvas; false means the PiP window should use the status-card fallback. */
    setPipPreview?(canvas: HTMLCanvasElement, opts?: { mode?: 'focus' | 'full' }): boolean;
    setPipPreviewMode?(mode: 'focus' | 'full'): 'focus' | 'full';
    clearPipPreview?(): void;
    pipPreviewStats?(): Record<string, any>;
    exportDiag?(): Record<string, unknown>;
    exportMissions?(): Record<string, unknown> | null;
    pressElement?(el: Element | null): boolean;
    clickElement?(el: Element | null): boolean;
    clearGift?(why?: string): Record<string, unknown>;
    giftProbe?(): Record<string, unknown>;
    exportClaimState?(): Record<string, unknown> | null;
    [key: string]: any;
  }

  interface OvernightStatus {
    stopped: boolean;
    posts: number;
    last: { at: string; reason: string; attempts: number; file: unknown } | null;
    lastError: string | null;
    /** ISO time of the next scheduled post (interval or the one 20 s retry), null when stopped. */
    nextAt: string | null;
  }

  interface OvernightApi {
    now(): Promise<unknown>;
    stop(): void;
    status(): OvernightStatus;
  }

  interface PanelApi {
    mounted?: boolean;
    mountError?: string;
    /** The last cast-stall evidence, kept after the hold clears and after a stop. */
    lastStall?: StallEvidence | null;
    /** The last blind/panel-error repair decision; a function so external reads are live. */
    lastBlindReload?: (() => BlindReloadEvidence | null) | BlindReloadEvidence | null;
    /** The last external-reload decision; a function so external reads are live. */
    lastExternalReload?: (() => ExternalReloadEvidence | null) | ExternalReloadEvidence | null;
    state?: (() => SessionState | null) | SessionState | null;
    resumeAfterReload?: boolean;
    localCapture?: boolean;
    postCatches?: boolean;
    hideUpsell?: boolean;
    focusMode?: boolean;
    rareChime?: boolean;
    rareChimeTiers?: Record<string, boolean>;
    previewChime?(kind?: string): void;
    fastFirstPress?: boolean;
    overnight?: boolean;
    /** The active profile's cached species completion, including location/event groups; a read of F.log(), never a new scan. */
    species?(): SpeciesCompletion | null;
    dispatch?(fact: SessionFact): ReduceResult;
    unmount?(): void;
    focus?(on?: boolean): unknown;
    setFocusMode?(on?: boolean): unknown;
    setFastFirstPress?(on?: boolean): unknown;
    armOvernight?(on?: boolean): unknown;
    captureDiag?(note?: string): void;
    guard?(): unknown;
    /** Read-only PiP preview state: open, mode, fallback, attached, canvas size and core stats. */
    pipPreview?(): {
      open: boolean;
      mode: string;
      fallback: boolean;
      attached: boolean;
      canvas: { w: number; h: number } | null;
      stats: Record<string, any> | null;
    };
    tickPerf?(): {
      calls: number;
      p50: number | null;
      p95: number | null;
      worst: number;
      last: number;
      paints: number;
      skips: number;
      ring?: number[];
      phases: Record<string, { totalMs: number; avgMs: number | null; share: number }>;
    };
    [key: string]: unknown;
  }

  type DialVerdict = 'hit' | 'miss' | 'ghost' | 'skipped' | 'stalled' | 'no-press';

  interface GeoLock {
    cx: number;
    cy: number;
    R: number;
    width?: number;
    t?: number;
    [key: string]: any;
  }

  interface DialSample {
    t: number;
    mid: number;
    width?: number;
    [key: string]: any;
  }

  interface PlanResult {
    fire: boolean;
    delayMs?: number;
    triggerAt?: number;
    why?: string;
    [key: string]: any;
  }

  interface BubbleHit {
    x: number;
    y: number;
    w: number;
    h: number;
    [key: string]: any;
  }

  interface CatchCard {
    species: string;
    rarity?: string;
    quality?: string;
    weight?: string;
    value?: string | number;
    derived?: boolean;
    [key: string]: any;
  }

  interface DoctorVerdict {
    verdict: string;
    severity: 'none' | 'low' | 'medium' | 'high' | string;
    action?: string;
    ok?: boolean;
    [key: string]: any;
  }

  interface FishOpts {
    maxMinutes?: number;
    logUrl?: string | null;
    fastFirstPress?: boolean;
    /** Opt-in (default false): let the core call the game's no-result handler for a latched catch (spec 2026-12-20). */
    inPlaceRecover?: boolean;
    press?: boolean;
    pressWith?: string;
    hitMs?: number;
    skipMs?: number;
    ghostCooldownMs?: number;
    seatHoldRetryMs?: number;
    castRetryMs?: number;
    seatWatchdogMs?: number;
    trophySettleMs?: number;
    trophyAnimMs?: number;
    [key: string]: any;
  }

  interface AttemptRecord {
    n: number;
    startedAt: number;
    touched: number;
    presses: number;
    dials: number;
    skipped: number;
    maxOmega: number;
    pressAccepted: number;
    pressRejected: number;
    dialHits: number;
    dialMisses: number;
    widthSum: number;
    widthN: number;
    maxWidth: number;
    minWidth: number;
    arm: string | null;
    armCfg: Record<string, any> | null;
    verdict?: string;
    why?: string | null;
    ms?: number;
    avgWidth?: number | null;
    widthBand?: string | null;
    pressHitRate?: number | null;
    dialHitRate?: number | null;
    [key: string]: any;
  }

  interface FishPerf {
    gaps: number[];
    n: number;
    last: number;
    startedAt: number;
    stoppedAt: number;
    snap: number;
    snapN: number;
    bubble: number;
    bubbleN: number;
    lock: number;
    lockN: number;
    sample: number;
    sampleN: number;
    card: number;
    cardN: number;
    readN: number;
    readGL: number;
    read2d: number;
    bubbleFinds: number;
    bubbleSnapCalls: number;
    bubbleBandHits: number;
    bubbleBandMisses: number;
    bubbleRotations: number;
    bubbleCastHits: number;
    bubbleReelHits: number;
    bubbleBoxHits: number;
    bubbleAltHits: number;
    bubbleAnywhereHits: number;
    bubbleMisses: number;
    readMB: number;
    allocMB: number;
    snapGL: number;
    snap2d: number;
    snapCache: number;
    snapReal: number;
    ltN: number;
    ltMax: number;
    ltRing: Array<{ t: number; ms: number }>;
    lockMemo: number;
    lockMemoN: number;
    lockMemoSkipped: number;
    lockMemoCold: number;
    lockGrab: number;
    lockMask: number;
    lockScan: number;
    lockRefine: number;
    [key: string]: any;
  }

  type FishCore = {
    version: string;
    [key: string]: any;
  };

  interface LoopIo {
    isVisible(): boolean;
    now(): number;
    stop(): void;
    findCatch(): any;
    fallbackCatchCard?(t: number): any;
    findBubble(): any;
    sample(geo: GeoLock): any;
    lockDial(hx: number, hy: number, span?: number): GeoLock | null;
    dialAnywhere(t: number, force?: boolean): GeoLock | null;
    /** Plain read of the game's stuck state, for the latch evidence and the in-place guards (spec 2026-12-20). */
    gameStuckState?(): GameStuckState | null;
    /** The one entry that may call into the game. The loop runs it only when `inPlaceUnlockDue` allows. */
    inPlaceUnlock?(t: number): void;
    recordCatch(card: any): string;
    captureTextCursor(): void;
    tap(x: number, y: number): boolean;
    space(target?: any): boolean;
    clearPendingWin(): void;
    /** Opens the card-pending actor input window (passive pointer/Space listener). */
    openInputWindow?(): void;
    /** Reads the optional card-node probe once per card-pending frame for the timeline. */
    scanCardNode?(): void;
    startAttempt(t: number): any;
    resolveAttempt(verdict: string, t: number, why?: string | null): any;
    sameDial(a: any, b: any): boolean;
    saveDialMemory(g: GeoLock): boolean;
    tryEscapeProfile(t: number): void;
    typingFocus?(): boolean;
    traveling?(): boolean;
    closeChat?(t: number): boolean;
    seatState?(): true | null;
    log(msg: string, extra?: Record<string, any>): void;
    noteBubbleTap?(t: number): void;
    bubbleConfirmed?(b: any, t: number): boolean;
    tryClearGift?(t: number): boolean;
    giftIgnored?(b: any, t: number): boolean;
    noteGiftPrompt?(b: any, t: number): boolean;
    noteRefusedBubble?(b: any, t: number): void;
    clearResultMissing?(why: string): void;
    markResultMissing?(t: number, why: string): void;
    markShapeHit?(t: number): void;
    setTimeout?(fn: () => void, ms: number): any;
    clearTimeout?(id: any): void;
  }

  interface AutoFishLoopApi {
    DIAL_COUNTER: Record<DialVerdict, string>;
    refreshLossDiagnostic(attempt: any, b: any, t: number, prev: any, cardPending: boolean): any;
    cancelPend(F: FishCore, io?: Partial<LoopIo>): void;
    doPress(F: FishCore, s: any, how: string, t: number, io?: Partial<LoopIo>): void;
    closeDial(F: FishCore, t: number, ring?: any, io?: Partial<LoopIo>): void;
    stepFrame(F: FishCore, t: number, io?: Partial<LoopIo>): void;
    [key: string]: any;
  }

  interface Window {
    AutoFishDetectorHealth?: AutoFishDetectorHealthApi;
    AutoFishLayout?: AutoFishLayoutApi;
    AutoFishSession?: AutoFishSessionApi;
    AutoFishTiming?: Record<string, any>;
    AutoFishVision?: Record<string, any>;
    AutoFishTravel?: Record<string, any>;
    AutoFishPresence?: Record<string, any>;
    AutoFishLedger?: Record<string, any>;
    AutoFishGameJournal?: Record<string, any>;
    AutoFishGameInventory?: Record<string, any>;
    AutoFishGameInventoryBridge?: Record<string, any>;
    AutoFishInventorySheet?: Record<string, any>;
    AutoFishMissions?: Record<string, any>;
    AutoFishGift?: Record<string, any>;
    AutoFishTrophyStar?: Record<string, any>;
    AutoFishDiagnostics?: Record<string, any>;
    AutoFishReceipt?: Record<string, any>;
    AutoFishLoop?: AutoFishLoopApi;
    __fish?: FishApi | FishCore | null;
    __panel?: PanelApi | null;
    __overnight?: OvernightApi | null;
    __overnightBase?: string;
    __overnightPort?: number;
    __PIXI_DEVTOOLS__?: any;
    __txtBuf?: any[];
    __txtHook?: boolean;
  }

  var Buffer: any;
  declare var module: { exports: any };
  declare var __dirname: string;
  declare var __filename: string;
  declare var require: {
    (id: string): any;
    main?: unknown;
  };
  declare var process: {
    argv: string[];
    env: Record<string, string | undefined>;
    exitCode?: number;
    cwd(): string;
    exit(code?: number): never;
    stdout: { write(chunk: string): boolean };
    stderr: { write(chunk: string): boolean };
    on(event: string, listener: (...args: any[]) => void): any;
  };

declare module 'fs' { const x: any; export = x; }
declare module 'node:fs' { const x: any; export = x; }
declare module 'path' { const x: any; export = x; }
declare module 'node:path' { const x: any; export = x; }
declare module 'http' { const x: any; export = x; }
declare module 'os' { const x: any; export = x; }
declare module 'crypto' { const x: any; export = x; }
declare module 'stream' { const x: any; export = x; }
declare module 'child_process' {
  export const execFileSync: any;
  export const spawnSync: any;
  const x: any;
  export default x;
}
