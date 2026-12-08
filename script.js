/* ==========================================================================
   Rock Paper Scissors Arcade — Complete Vanilla JavaScript Engine
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     Constants & Domain Definitions
     ------------------------------------------------------------------------ */
  const STORAGE_KEY = 'rps_arcade_state_v1';
  const MOVES = ['rock', 'paper', 'scissors'];

  const MOVE_META = {
    rock: { label: 'Rock', emoji: '🪨', beats: 'scissors', verb: 'crushes' },
    paper: { label: 'Paper', emoji: '📄', beats: 'rock', verb: 'covers' },
    scissors: { label: 'Scissors', emoji: '✂️', beats: 'paper', verb: 'cuts' },
  };

  const COUNTER_MOVE = {
    rock: 'paper',
    paper: 'scissors',
    scissors: 'rock',
  };

  const DIFFICULTY_LABELS = {
    easy: 'Easy AI',
    medium: 'Medium AI',
    hard: 'Hard AI',
  };

  const MOTIVATIONAL_MESSAGES = {
    win: [
      'Sharp instinct! Keep the momentum rolling.',
      'Brilliant read — you outsmarted the arena!',
      'Clean victory! Your timing is locked in.',
      'Masterful move. Ready to extend your streak?',
      'Precision play! That round was all yours.',
      'Unstoppable rhythm — keep pressing the advantage!',
    ],
    loss: [
      'Close clash! Switch up your pattern next round.',
      'Shake it off — every champion bounces back.',
      'Tough break! Surprise them with an unexpected pick.',
      'Reset your rhythm and take the next round!',
      'A minor setback. Your comeback starts right now.',
      'Read their pace and turn the tide on the next throw.',
    ],
    draw: [
      'Great minds think alike! Go again to break the tie.',
      'Deadlock! Who blinks first on the next throw?',
      'Perfect mirror match — the tension is rising!',
      'Evenly matched! Break the stalemate next round.',
      'Neck and neck! One smart call takes the lead.',
    ],
    pvpWin: [
      'What a clutch reveal! Ready for the rematch?',
      'Pure mind games! Can the challenger strike back?',
      'Decisive round! Keep the rivalry going.',
      'Outplayed in style! Next round is up for grabs.',
    ],
  };

  /* ------------------------------------------------------------------------
     Default State & Persistence (localStorage)
     ------------------------------------------------------------------------ */
  function createFreshTransitions() {
    return {
      rock: { rock: 0, paper: 0, scissors: 0 },
      paper: { rock: 0, paper: 0, scissors: 0 },
      scissors: { rock: 0, paper: 0, scissors: 0 },
    };
  }

  function createDefaultState() {
    return {
      theme: 'dark',
      soundEnabled: true,
      mode: 'pvc', // 'pvc' | 'pvp'
      difficulty: 'medium', // 'easy' | 'medium' | 'hard'
      scores: {
        pvc: { p1Wins: 0, p2Wins: 0, draws: 0, rounds: 0, streak: 0 },
        pvp: { p1Wins: 0, p2Wins: 0, draws: 0, rounds: 0, streak: 0 },
      },
      stats: {
        totalGames: 0,
        pvcWins: 0,
        pvcLosses: 0,
        pvcDraws: 0,
        bestStreak: 0,
        moveCounts: { rock: 0, paper: 0, scissors: 0 },
        playerMoveHistory: [],
        transitions: createFreshTransitions(),
      },
      history: [],
    };
  }

  function loadState() {
    const fallback = createDefaultState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;

      const merged = {
        theme: parsed.theme === 'light' ? 'light' : 'dark',
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
        mode: parsed.mode === 'pvp' ? 'pvp' : 'pvc',
        difficulty: ['easy', 'medium', 'hard'].includes(parsed.difficulty) ? parsed.difficulty : 'medium',
        scores: {
          pvc: { ...fallback.scores.pvc, ...(parsed.scores?.pvc || {}) },
          pvp: { ...fallback.scores.pvp, ...(parsed.scores?.pvp || {}) },
        },
        stats: {
          ...fallback.stats,
          ...(parsed.stats || {}),
          moveCounts: {
            ...fallback.stats.moveCounts,
            ...(parsed.stats?.moveCounts || {}),
          },
          playerMoveHistory: Array.isArray(parsed.stats?.playerMoveHistory)
            ? parsed.stats.playerMoveHistory.filter((m) => MOVES.includes(m)).slice(-30)
            : [],
          transitions: {
            rock: { ...fallback.stats.transitions.rock, ...(parsed.stats?.transitions?.rock || {}) },
            paper: { ...fallback.stats.transitions.paper, ...(parsed.stats?.transitions?.paper || {}) },
            scissors: { ...fallback.stats.transitions.scissors, ...(parsed.stats?.transitions?.scissors || {}) },
          },
        },
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, 10) : [],
      };
      return merged;
    } catch {
      return fallback;
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota or storage restriction errors silently
    }
  }

  /* ------------------------------------------------------------------------
     Runtime State
     ------------------------------------------------------------------------ */
  let state = loadState();
  let currentView = 'home'; // 'home' | 'game' | 'stats' | 'rules'
  let roundPhase = 'idle'; // 'idle' | 'p1_locked' | 'counting' | 'revealed'
  let pendingP1Move = null;
  let lastLockTime = 0;
  let countdownTimers = [];
  let toastTimer = null;
  let lastMessageMap = { win: '', loss: '', draw: '', pvpWin: '' };
  let activeConfirmAction = null;

  /* ------------------------------------------------------------------------
     Web Audio API Synthesized Sound Engine
     ------------------------------------------------------------------------ */
  class SoundEngine {
    constructor() {
      this.ctx = null;
    }

    ensureContext() {
      if (!state.soundEnabled) return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    tone(freq, duration, type = 'sine', volume = 0.08, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }

    playSelect() {
      this.tone(520, 0.09, 'triangle', 0.075, 0);
      this.tone(740, 0.08, 'sine', 0.05, 0.04);
    }

    playLock() {
      this.tone(440, 0.09, 'sine', 0.07, 0);
      this.tone(660, 0.12, 'triangle', 0.07, 0.07);
    }

    playCountdownTick(step) {
      const pitches = { 3: 392, 2: 493.88, 1: 587.33 };
      if (pitches[step]) {
        this.tone(pitches[step], 0.11, 'triangle', 0.085, 0);
      } else {
        // SHOOT!
        this.tone(783.99, 0.15, 'triangle', 0.09, 0);
        this.tone(1046.5, 0.18, 'sine', 0.08, 0.03);
      }
    }

    playWin() {
      this.tone(523.25, 0.13, 'triangle', 0.09, 0);
      this.tone(659.25, 0.13, 'triangle', 0.09, 0.09);
      this.tone(783.99, 0.14, 'triangle', 0.09, 0.18);
      this.tone(1046.5, 0.28, 'sine', 0.11, 0.27);
    }

    playLoss() {
      this.tone(369.99, 0.16, 'sawtooth', 0.045, 0);
      this.tone(311.13, 0.18, 'sawtooth', 0.045, 0.13);
      this.tone(246.94, 0.28, 'triangle', 0.06, 0.26);
    }

    playDraw() {
      this.tone(440, 0.13, 'sine', 0.07, 0);
      this.tone(440, 0.16, 'triangle', 0.065, 0.14);
    }

    playUiClick() {
      this.tone(480, 0.055, 'sine', 0.045, 0);
    }
  }

  const sfx = new SoundEngine();

  /* ------------------------------------------------------------------------
     HTML5 Canvas Confetti Celebration Engine
     ------------------------------------------------------------------------ */
  const confettiCanvas = document.getElementById('confetti-canvas');
  const confettiCtx = confettiCanvas ? confettiCanvas.getContext('2d') : null;
  let confettiParticles = [];
  let confettiFrameId = null;

  function resizeConfettiCanvas() {
    if (!confettiCanvas) return;
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
  }

  function launchConfetti() {
    if (!confettiCanvas || !confettiCtx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    resizeConfettiCanvas();
    const colors = ['#22d3ee', '#3b82f6', '#a855f7', '#34d399', '#fbbf24', '#f472b6'];
    const count = 95;
    const w = confettiCanvas.width;
    const h = confettiCanvas.height;

    for (let i = 0; i < count; i += 1) {
      const fromLeft = i % 2 === 0;
      const startX = fromLeft ? w * 0.15 + Math.random() * (w * 0.2) : w * 0.65 + Math.random() * (w * 0.2);
      const angle = fromLeft
        ? -Math.PI / 2 + (Math.random() * 0.85 - 0.2)
        : -Math.PI / 2 - (Math.random() * 0.85 - 0.2);
      const speed = 7 + Math.random() * 9;

      confettiParticles.push({
        x: startX,
        y: h * 0.58 + Math.random() * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        width: 7 + Math.random() * 6,
        height: 4 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.24,
        opacity: 1,
        gravity: 0.24 + Math.random() * 0.08,
        drag: 0.985,
      });
    }

    if (!confettiFrameId) {
      confettiFrameId = window.requestAnimationFrame(stepConfetti);
    }
  }

  function stepConfetti() {
    if (!confettiCtx || !confettiCanvas) return;
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

    const remaining = [];
    for (let i = 0; i < confettiParticles.length; i += 1) {
      const p = confettiParticles[i];
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.rotationSpeed;

      if (p.y > confettiCanvas.height * 0.82) {
        p.opacity -= 0.025;
      }

      if (p.opacity > 0.02 && p.y < confettiCanvas.height + 40) {
        confettiCtx.save();
        confettiCtx.translate(p.x, p.y);
        confettiCtx.rotate(p.rotation);
        confettiCtx.globalAlpha = Math.max(0, p.opacity);
        confettiCtx.fillStyle = p.color;
        confettiCtx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
        confettiCtx.restore();
        remaining.push(p);
      }
    }

    confettiParticles = remaining;
    if (confettiParticles.length > 0) {
      confettiFrameId = window.requestAnimationFrame(stepConfetti);
    } else {
      confettiFrameId = null;
      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }
  }

  window.addEventListener('resize', resizeConfettiCanvas);

  /* ------------------------------------------------------------------------
     DOM Elements Cache
     ------------------------------------------------------------------------ */
  const els = {
    html: document.documentElement,
    views: {
      home: document.getElementById('home-view'),
      game: document.getElementById('game-view'),
      stats: document.getElementById('stats-view'),
      rules: document.getElementById('rules-view'),
    },
    navLinks: document.querySelectorAll('[data-nav]'),
    topNavButtons: document.querySelectorAll('.top-nav .nav-link'),
    soundBtn: document.getElementById('sound-toggle-btn'),
    soundLabel: document.getElementById('sound-toggle-label'),
    themeBtn: document.getElementById('theme-toggle-btn'),
    themeLabel: document.getElementById('theme-toggle-label'),

    // Home elements
    homeTotalGames: document.getElementById('home-total-games'),
    homeWinRate: document.getElementById('home-win-rate'),
    homeBestStreak: document.getElementById('home-best-streak'),
    btnPlayGame: document.getElementById('btn-play-game'),
    btnPlayComputer: document.getElementById('btn-play-computer'),
    btnTwoPlayer: document.getElementById('btn-two-player'),
    btnHowToPlay: document.getElementById('btn-how-to-play'),
    quickMoveCards: document.querySelectorAll('[data-quick-move]'),

    // Arena toolbar & scoreboard
    modePvcBtn: document.getElementById('mode-pvc-btn'),
    modePvpBtn: document.getElementById('mode-pvp-btn'),
    difficultyGroup: document.getElementById('difficulty-group'),
    pvpInfoGroup: document.getElementById('pvp-info-group'),
    difficultyBtns: document.querySelectorAll('[data-difficulty]'),

    labelP1Wins: document.getElementById('label-p1-wins'),
    labelP2Wins: document.getElementById('label-p2-wins'),
    scoreP1Wins: document.getElementById('score-p1-wins'),
    scoreP2Wins: document.getElementById('score-p2-wins'),
    scoreDraws: document.getElementById('score-draws'),
    scoreTotalRounds: document.getElementById('score-total-rounds'),
    scoreWinStreak: document.getElementById('score-win-streak'),

    // Arena stage
    turnBanner: document.getElementById('turn-banner'),
    p1Card: document.getElementById('p1-card'),
    p2Card: document.getElementById('p2-card'),
    p1Name: document.getElementById('p1-name'),
    p2Name: document.getElementById('p2-name'),
    p1StateText: document.getElementById('p1-state-text'),
    p2StateText: document.getElementById('p2-state-text'),
    p1Display: document.getElementById('p1-display'),
    p2Display: document.getElementById('p2-display'),
    p1MoveIcon: document.getElementById('p1-move-icon'),
    p2MoveIcon: document.getElementById('p2-move-icon'),
    p1MoveLabel: document.getElementById('p1-move-label'),
    p2MoveLabel: document.getElementById('p2-move-label'),

    vsBadge: document.getElementById('vs-badge'),
    countdownStage: document.getElementById('countdown-stage'),
    countdownText: document.getElementById('countdown-text'),
    resultBox: document.getElementById('result-box'),
    resultHeadline: document.getElementById('result-headline'),
    resultReason: document.getElementById('result-reason'),
    resultMotivation: document.getElementById('result-motivation'),

    moveBtns: document.querySelectorAll('.move-btn'),
    btnNextRound: document.getElementById('btn-next-round'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    btnChangeMode: document.getElementById('btn-change-mode'),
    btnResetScore: document.getElementById('btn-reset-score'),
    btnBackHome: document.getElementById('btn-back-home'),
    arenaHistoryList: document.getElementById('arena-history-list'),

    // Stats view
    statWinPercent: document.getElementById('stat-win-percent'),
    statTotalGames: document.getElementById('stat-total-games'),
    statWldSummary: document.getElementById('stat-wld-summary'),
    statBestStreak: document.getElementById('stat-best-streak'),
    statCurrentStreakNote: document.getElementById('stat-current-streak-note'),
    statFavoriteMove: document.getElementById('stat-favorite-move'),
    statFavoriteCount: document.getElementById('stat-favorite-count'),
    distRockVal: document.getElementById('dist-rock-val'),
    distPaperVal: document.getElementById('dist-paper-val'),
    distScissorsVal: document.getElementById('dist-scissors-val'),
    distRockBar: document.getElementById('dist-rock-bar'),
    distPaperBar: document.getElementById('dist-paper-bar'),
    distScissorsBar: document.getElementById('dist-scissors-bar'),
    statsHistoryList: document.getElementById('stats-history-list'),
    btnResetAllStats: document.getElementById('btn-reset-all-stats'),

    // Rules view
    btnRulesPlay: document.getElementById('btn-rules-play'),

    // Modal & Toast
    confirmModal: document.getElementById('confirm-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalMessage: document.getElementById('modal-message'),
    modalCancelBtn: document.getElementById('modal-cancel-btn'),
    modalConfirmBtn: document.getElementById('modal-confirm-btn'),
    toast: document.getElementById('toast'),
  };

  /* ------------------------------------------------------------------------
     Utility Helpers
     ------------------------------------------------------------------------ */
  function randomChoice(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function pickMotivationalMessage(category) {
    const pool = MOTIVATIONAL_MESSAGES[category] || MOTIVATIONAL_MESSAGES.draw;
    const filtered = pool.filter((msg) => msg !== lastMessageMap[category]);
    const picked = randomChoice(filtered.length > 0 ? filtered : pool);
    lastMessageMap[category] = picked;
    return picked;
  }

  function showToast(message) {
    if (!els.toast) return;
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    els.toast.textContent = message;
    els.toast.hidden = false;
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
  }

  function clearCountdownTimers() {
    countdownTimers.forEach((id) => window.clearTimeout(id));
    countdownTimers = [];
  }

  function bumpElement(el) {
    if (!el) return;
    el.classList.remove('is-bumped');
    // Force reflow to restart animation smoothly
    void el.offsetWidth;
    el.classList.add('is-bumped');
  }

  /* ------------------------------------------------------------------------
     Fair Computer Opponent AI (Easy / Medium / Hard)
     IMPORTANT: Only inspects PAST player moves — never peeks at current move!
     ------------------------------------------------------------------------ */
  function chooseComputerMove(difficulty) {
    const history = state.stats.playerMoveHistory;

    // Easy: Pure uniform random
    if (difficulty === 'easy' || history.length === 0) {
      return randomChoice(MOVES);
    }

    // Medium: Pattern-aware based on recent rounds (balanced with randomness)
    if (difficulty === 'medium') {
      if (Math.random() < 0.45) {
        return randomChoice(MOVES);
      }

      const last = history[history.length - 1];
      const prev = history.length >= 2 ? history[history.length - 2] : null;

      // If player repeated the same move twice, predict a continuation or switch
      if (prev && prev === last) {
        return Math.random() < 0.65 ? COUNTER_MOVE[last] : randomChoice(MOVES);
      }

      // Check recent 4-move window for a favorite pick
      const recentWindow = history.slice(-4);
      const counts = { rock: 0, paper: 0, scissors: 0 };
      recentWindow.forEach((m) => {
        counts[m] += 1;
      });
      const predicted = MOVES.reduce((best, move) => (counts[move] > counts[best] ? move : best), last);
      return COUNTER_MOVE[predicted];
    }

    // Hard: Adaptive 1st-order Markov transition + frequency strategy, kept fair
    if (difficulty === 'hard') {
      // 32% stochastic play ensures fairness and prevents guaranteed wins
      if (Math.random() < 0.32) {
        return randomChoice(MOVES);
      }

      const last = history[history.length - 1];
      const transitionRow = state.stats.transitions[last];
      const totalTransitions = transitionRow
        ? transitionRow.rock + transitionRow.paper + transitionRow.scissors
        : 0;

      let predictedMove = null;

      if (totalTransitions >= 2) {
        // Pick the player's most likely next move after `last`
        let maxCount = -1;
        let candidates = [];
        MOVES.forEach((move) => {
          const val = transitionRow[move];
          if (val > maxCount) {
            maxCount = val;
            candidates = [move];
          } else if (val === maxCount) {
            candidates.push(move);
          }
        });
        predictedMove = randomChoice(candidates);
      } else {
        // Fall back to player's overall most frequent move
        const mc = state.stats.moveCounts;
        let maxFreq = -1;
        let candidates = [];
        MOVES.forEach((move) => {
          if (mc[move] > maxFreq) {
            maxFreq = mc[move];
            candidates = [move];
          } else if (mc[move] === maxFreq) {
            candidates.push(move);
          }
        });
        predictedMove = randomChoice(candidates);
      }

      return COUNTER_MOVE[predictedMove];
    }

    return randomChoice(MOVES);
  }

  /* ------------------------------------------------------------------------
     Game Logic & Outcome Evaluation
     ------------------------------------------------------------------------ */
  function evaluateRound(p1Move, p2Move) {
    if (p1Move === p2Move) {
      return {
        outcome: 'draw',
        reason: `Both chose ${MOVE_META[p1Move].label} — stalemate!`,
      };
    }

    if (MOVE_META[p1Move].beats === p2Move) {
      return {
        outcome: 'p1',
        reason: `${MOVE_META[p1Move].label} ${MOVE_META[p1Move].verb} ${MOVE_META[p2Move].label}!`,
      };
    }

    return {
      outcome: 'p2',
      reason: `${MOVE_META[p2Move].label} ${MOVE_META[p2Move].verb} ${MOVE_META[p1Move].label}!`,
    };
  }

  /* ------------------------------------------------------------------------
     Theme & Sound Preferences
     ------------------------------------------------------------------------ */
  function applyTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    els.html.setAttribute('data-theme', state.theme);
    const isDark = state.theme === 'dark';
    els.themeBtn.setAttribute('aria-pressed', String(isDark));
    els.themeLabel.textContent = isDark ? 'Dark' : 'Light';
    saveState();
  }

  function applySoundPreference(enabled) {
    state.soundEnabled = Boolean(enabled);
    els.soundBtn.setAttribute('aria-pressed', String(state.soundEnabled));
    els.soundLabel.textContent = state.soundEnabled ? 'Sound On' : 'Sound Off';
    saveState();
  }

  /* ------------------------------------------------------------------------
     Navigation & View Management
     ------------------------------------------------------------------------ */
  function navigateTo(viewName) {
    if (!els.views[viewName]) return;

    // Cancel any running countdown safely if navigating away from game
    if (currentView === 'game' && viewName !== 'game' && roundPhase === 'counting') {
      clearCountdownTimers();
      resetArenaStage();
    }

    currentView = viewName;

    Object.entries(els.views).forEach(([key, section]) => {
      const isTarget = key === viewName;
      section.hidden = !isTarget;
      section.classList.toggle('is-visible', isTarget);
    });

    els.topNavButtons.forEach((btn) => {
      const active = btn.dataset.nav === viewName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });

    if (viewName === 'home') {
      renderHomeMetrics();
    } else if (viewName === 'game') {
      renderArenaChrome();
      renderScoreboard(false);
      renderHistoryLists();
    } else if (viewName === 'stats') {
      renderStatsView();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------------
     Rendering: Home Metrics, Arena Chrome, Scoreboard, History, Stats
     ------------------------------------------------------------------------ */
  function computeWinPercent() {
    const decided = state.stats.pvcWins + state.stats.pvcLosses + state.stats.pvcDraws;
    if (decided === 0) return 0;
    return Math.round((state.stats.pvcWins / decided) * 100);
  }

  function renderHomeMetrics() {
    els.homeTotalGames.textContent = String(state.stats.totalGames);
    els.homeWinRate.textContent = `${computeWinPercent()}%`;
    els.homeBestStreak.textContent = String(state.stats.bestStreak);
  }

  function renderArenaChrome() {
    const isPvp = state.mode === 'pvp';

    // Mode segmented buttons
    els.modePvcBtn.classList.toggle('is-active', !isPvp);
    els.modePvcBtn.setAttribute('aria-selected', String(!isPvp));
    els.modePvpBtn.classList.toggle('is-active', isPvp);
    els.modePvpBtn.setAttribute('aria-selected', String(isPvp));

    // Difficulty vs 2P indicator
    els.difficultyGroup.hidden = isPvp;
    els.pvpInfoGroup.hidden = !isPvp;

    els.difficultyBtns.forEach((btn) => {
      const active = btn.dataset.difficulty === state.difficulty;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });

    // Scoreboard & combatant labels
    els.labelP1Wins.textContent = isPvp ? 'Player 1 Wins' : 'Your Wins';
    els.labelP2Wins.textContent = isPvp ? 'Player 2 Wins' : 'Computer Wins';
    els.p1Name.textContent = isPvp ? 'Player 1' : 'You';
    els.p2Name.textContent = isPvp ? 'Player 2' : 'Computer';

    if (roundPhase === 'idle') {
      els.p1StateText.textContent = isPvp ? 'Your Turn' : 'Ready';
      els.p2StateText.textContent = isPvp ? 'Waiting' : DIFFICULTY_LABELS[state.difficulty];
      els.p2MoveIcon.textContent = isPvp ? '❔' : '🤖';
      els.p2MoveLabel.textContent = isPvp ? 'Waiting for Turn' : 'Ready to Battle';
      els.p1Card.classList.toggle('is-active-turn', isPvp);
      els.p2Card.classList.remove('is-active-turn');
      els.turnBanner.textContent = isPvp
        ? "Player 1's Turn — Choose your move (kept hidden from Player 2)"
        : 'Choose Rock, Paper, or Scissors to start the round!';
      els.turnBanner.className = isPvp ? 'turn-banner is-highlight-p1' : 'turn-banner';
    }
  }

  function renderScoreboard(animateChanges = false, changedKeys = []) {
    const current = state.scores[state.mode];
    const mappings = [
      { key: 'p1Wins', el: els.scoreP1Wins, val: current.p1Wins },
      { key: 'p2Wins', el: els.scoreP2Wins, val: current.p2Wins },
      { key: 'draws', el: els.scoreDraws, val: current.draws },
      { key: 'rounds', el: els.scoreTotalRounds, val: current.rounds },
      { key: 'streak', el: els.scoreWinStreak, val: current.streak },
    ];

    mappings.forEach(({ key, el, val }) => {
      el.textContent = String(val);
      if (animateChanges && changedKeys.includes(key)) {
        bumpElement(el);
      }
    });

    els.scoreWinStreak.classList.toggle('is-hot', current.streak >= 2);
  }

  function buildHistoryRowMarkup(entry) {
    const p1Meta = MOVE_META[entry.p1Move];
    const p2Meta = MOVE_META[entry.p2Move];
    const isPvp = entry.mode === 'pvp';

    let outcomeClass = 'is-draw';
    let outcomeLabel = 'Draw';
    if (entry.outcome === 'p1') {
      outcomeClass = 'is-win';
      outcomeLabel = isPvp ? 'Player 1 Won' : 'You Won';
    } else if (entry.outcome === 'p2') {
      outcomeClass = 'is-loss';
      outcomeLabel = isPvp ? 'Player 2 Won' : 'Computer Won';
    }

    const modeMeta = isPvp
      ? 'Two Player'
      : `vs ${DIFFICULTY_LABELS[entry.difficulty] || 'Computer'}`;

    const row = document.createElement('div');
    row.className = 'history-row';

    const numSpan = document.createElement('span');
    numSpan.className = 'history-round-num tabular-nums';
    numSpan.textContent = `#${entry.roundNum}`;

    const matchupSpan = document.createElement('span');
    matchupSpan.className = 'history-matchup';
    matchupSpan.innerHTML = `${p1Meta.emoji} ${p1Meta.label} <span class="history-vs-sep">vs</span> ${p2Meta.emoji} ${p2Meta.label}`;

    const metaSpan = document.createElement('span');
    metaSpan.className = 'history-meta';
    metaSpan.textContent = `${modeMeta} · ${entry.reason}`;

    const outcomeSpan = document.createElement('span');
    outcomeSpan.className = `history-outcome ${outcomeClass}`;
    outcomeSpan.textContent = outcomeLabel;

    row.append(numSpan, matchupSpan, metaSpan, outcomeSpan);
    return row;
  }

  function renderHistoryLists() {
    const targets = [els.arenaHistoryList, els.statsHistoryList];
    targets.forEach((container) => {
      if (!container) return;
      container.innerHTML = '';

      if (state.history.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'history-empty';
        empty.textContent = 'No rounds recorded yet. Play a round to see your last 10 clashes here.';
        container.appendChild(empty);
        return;
      }

      state.history.slice(0, 10).forEach((entry) => {
        container.appendChild(buildHistoryRowMarkup(entry));
      });
    });
  }

  function renderStatsView() {
    const winPct = computeWinPercent();
    els.statWinPercent.textContent = `${winPct}%`;
    els.statTotalGames.textContent = String(state.stats.totalGames);
    els.statWldSummary.textContent = `${state.stats.pvcWins}W · ${state.stats.pvcLosses}L · ${state.stats.pvcDraws}D (vs AI)`;
    els.statBestStreak.textContent = String(state.stats.bestStreak);
    els.statCurrentStreakNote.textContent = `Current vs AI streak: ${state.scores.pvc.streak}`;

    const mc = state.stats.moveCounts;
    const totalMoves = mc.rock + mc.paper + mc.scissors;

    if (totalMoves === 0) {
      els.statFavoriteMove.textContent = '—';
      els.statFavoriteCount.textContent = 'No rounds played yet';
    } else {
      const fav = MOVES.reduce((best, m) => (mc[m] > mc[best] ? m : best), 'rock');
      const favPct = Math.round((mc[fav] / totalMoves) * 100);
      els.statFavoriteMove.textContent = `${MOVE_META[fav].emoji} ${MOVE_META[fav].label}`;
      els.statFavoriteCount.textContent = `Chosen ${mc[fav]} times (${favPct}%)`;
    }

    const rockPct = totalMoves ? Math.round((mc.rock / totalMoves) * 100) : 0;
    const paperPct = totalMoves ? Math.round((mc.paper / totalMoves) * 100) : 0;
    const scissorsPct = totalMoves ? Math.round((mc.scissors / totalMoves) * 100) : 0;

    els.distRockVal.textContent = `${mc.rock} (${rockPct}%)`;
    els.distPaperVal.textContent = `${mc.paper} (${paperPct}%)`;
    els.distScissorsVal.textContent = `${mc.scissors} (${scissorsPct}%)`;

    els.distRockBar.style.width = `${rockPct}%`;
    els.distPaperBar.style.width = `${paperPct}%`;
    els.distScissorsBar.style.width = `${scissorsPct}%`;

    renderHistoryLists();
  }

  /* ------------------------------------------------------------------------
     Arena Stage Control & Countdown Flow
     ------------------------------------------------------------------------ */
  function setMoveButtonsDisabled(disabled) {
    els.moveBtns.forEach((btn) => {
      btn.disabled = disabled;
    });
  }

  function clearMoveButtonSelection() {
    els.moveBtns.forEach((btn) => btn.classList.remove('is-selected'));
  }

  function resetArenaStage() {
    clearCountdownTimers();
    roundPhase = 'idle';
    pendingP1Move = null;
    setMoveButtonsDisabled(false);
    clearMoveButtonSelection();

    const isPvp = state.mode === 'pvp';

    els.p1Card.classList.remove('is-winner', 'is-loser', 'is-draw', 'is-locked', 'is-active-turn');
    els.p2Card.classList.remove('is-winner', 'is-loser', 'is-draw', 'is-locked', 'is-active-turn');
    els.p1Display.classList.remove('is-shaking', 'is-revealing');
    els.p2Display.classList.remove('is-shaking', 'is-revealing');

    els.p1MoveIcon.textContent = '❔';
    els.p1MoveLabel.textContent = 'Awaiting Move';
    els.p2MoveIcon.textContent = isPvp ? '❔' : '🤖';
    els.p2MoveLabel.textContent = isPvp ? 'Waiting for Turn' : 'Ready to Battle';

    els.vsBadge.hidden = false;
    els.countdownStage.hidden = true;
    els.resultBox.hidden = true;

    renderArenaChrome();
  }

  function showCountdownStep(text, isShoot = false) {
    els.countdownStage.hidden = false;
    els.countdownText.textContent = text;
    els.countdownText.classList.toggle('is-shoot', isShoot);

    // Restart pop animation cleanly
    els.countdownText.style.animation = 'none';
    void els.countdownText.offsetWidth;
    els.countdownText.style.animation = '';
  }

  function runClashSequence(p1Move, p2Move) {
    clearCountdownTimers();
    roundPhase = 'counting';
    setMoveButtonsDisabled(true);

    els.p1Card.classList.remove('is-winner', 'is-loser', 'is-draw', 'is-active-turn');
    els.p2Card.classList.remove('is-winner', 'is-loser', 'is-draw', 'is-active-turn');
    els.p1Card.classList.add('is-locked');
    els.p2Card.classList.add('is-locked');

    els.p1StateText.textContent = 'Locked In';
    els.p2StateText.textContent = 'Locked In';
    els.p1MoveIcon.textContent = '✊';
    els.p2MoveIcon.textContent = '✊';
    els.p1MoveLabel.textContent = 'Get Ready...';
    els.p2MoveLabel.textContent = 'Get Ready...';
    els.p1Display.classList.add('is-shaking');
    els.p2Display.classList.add('is-shaking');

    els.vsBadge.hidden = true;
    els.resultBox.hidden = true;
    els.turnBanner.textContent = '3... 2... 1... SHOOT!';
    els.turnBanner.className = 'turn-banner';

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stepMs = reducedMotion ? 160 : 300;

    // Step 1: 3
    showCountdownStep('3', false);
    sfx.playCountdownTick(3);

    // Step 2: 2
    countdownTimers.push(
      window.setTimeout(() => {
        showCountdownStep('2', false);
        sfx.playCountdownTick(2);
      }, stepMs)
    );

    // Step 3: 1
    countdownTimers.push(
      window.setTimeout(() => {
        showCountdownStep('1', false);
        sfx.playCountdownTick(1);
      }, stepMs * 2)
    );

    // Step 4: SHOOT!
    countdownTimers.push(
      window.setTimeout(() => {
        showCountdownStep('SHOOT!', true);
        sfx.playCountdownTick('shoot');
      }, stepMs * 3)
    );

    // Step 5: Reveal moves and resolve round
    countdownTimers.push(
      window.setTimeout(() => {
        revealAndResolveRound(p1Move, p2Move);
      }, stepMs * 3 + (reducedMotion ? 140 : 260))
    );
  }

  function revealAndResolveRound(p1Move, p2Move) {
    roundPhase = 'revealed';
    const isPvp = state.mode === 'pvp';
    const { outcome, reason } = evaluateRound(p1Move, p2Move);

    // Stop shaking and animate reveal
    els.p1Display.classList.remove('is-shaking');
    els.p2Display.classList.remove('is-shaking');
    els.p1Card.classList.remove('is-locked');
    els.p2Card.classList.remove('is-locked');

    els.p1MoveIcon.textContent = MOVE_META[p1Move].emoji;
    els.p1MoveLabel.textContent = MOVE_META[p1Move].label;
    els.p2MoveIcon.textContent = MOVE_META[p2Move].emoji;
    els.p2MoveLabel.textContent = MOVE_META[p2Move].label;

    els.p1Display.classList.remove('is-revealing');
    els.p2Display.classList.remove('is-revealing');
    void els.p1Display.offsetWidth;
    els.p1Display.classList.add('is-revealing');
    els.p2Display.classList.add('is-revealing');

    // Hide countdown, reveal result banner
    els.countdownStage.hidden = true;
    els.resultBox.hidden = false;

    const modeScore = state.scores[state.mode];
    modeScore.rounds += 1;
    state.stats.totalGames += 1;
    const changedKeys = ['rounds'];

    // Update AI learning strictly AFTER computer already chose its move
    if (!isPvp) {
      const prevPlayerMove =
        state.stats.playerMoveHistory.length > 0
          ? state.stats.playerMoveHistory[state.stats.playerMoveHistory.length - 1]
          : null;
      if (prevPlayerMove && state.stats.transitions[prevPlayerMove]) {
        state.stats.transitions[prevPlayerMove][p1Move] += 1;
      }
      state.stats.playerMoveHistory.push(p1Move);
      if (state.stats.playerMoveHistory.length > 30) {
        state.stats.playerMoveHistory.shift();
      }
      state.stats.moveCounts[p1Move] += 1;
    } else {
      state.stats.moveCounts[p1Move] += 1;
    }

    // Apply outcome styling, scoring, sound, and confetti
    let headline = "IT'S A DRAW!";
    let headlineClass = 'is-draw';
    let motivation = pickMotivationalMessage('draw');

    if (outcome === 'p1') {
      modeScore.p1Wins += 1;
      modeScore.streak += 1;
      changedKeys.push('p1Wins', 'streak');

      if (!isPvp) {
        state.stats.pvcWins += 1;
        if (modeScore.streak > state.stats.bestStreak) {
          state.stats.bestStreak = modeScore.streak;
        }
        headline = 'YOU WIN!';
        motivation = pickMotivationalMessage('win');
      } else {
        if (modeScore.streak > state.stats.bestStreak) {
          state.stats.bestStreak = modeScore.streak;
        }
        headline = 'PLAYER 1 WINS!';
        motivation = pickMotivationalMessage('pvpWin');
      }

      headlineClass = 'is-win';
      els.p1Card.classList.add('is-winner');
      els.p2Card.classList.add('is-loser');
      els.p1StateText.textContent = 'Winner';
      els.p2StateText.textContent = 'Defeated';
      sfx.playWin();
      launchConfetti();
    } else if (outcome === 'p2') {
      modeScore.p2Wins += 1;
      modeScore.streak = 0;
      changedKeys.push('p2Wins', 'streak');

      if (!isPvp) {
        state.stats.pvcLosses += 1;
        headline = 'YOU LOSE!';
        headlineClass = 'is-loss';
        motivation = pickMotivationalMessage('loss');
        sfx.playLoss();
      } else {
        headline = 'PLAYER 2 WINS!';
        headlineClass = 'is-win';
        motivation = pickMotivationalMessage('pvpWin');
        sfx.playWin();
        launchConfetti();
      }

      els.p2Card.classList.add('is-winner');
      els.p1Card.classList.add('is-loser');
      els.p2StateText.textContent = 'Winner';
      els.p1StateText.textContent = 'Defeated';
    } else {
      modeScore.draws += 1;
      changedKeys.push('draws');
      if (!isPvp) {
        state.stats.pvcDraws += 1;
      }
      els.p1Card.classList.add('is-draw');
      els.p2Card.classList.add('is-draw');
      els.p1StateText.textContent = 'Draw';
      els.p2StateText.textContent = 'Draw';
      sfx.playDraw();
    }

    els.resultHeadline.textContent = headline;
    els.resultHeadline.className = `result-headline ${headlineClass}`;
    els.resultReason.textContent = reason;
    els.resultMotivation.textContent = motivation;

    // Record round in last-10 history
    const historyEntry = {
      id: Date.now(),
      roundNum: state.stats.totalGames,
      mode: state.mode,
      difficulty: state.difficulty,
      p1Move,
      p2Move,
      outcome,
      reason,
      timestamp: Date.now(),
    };
    state.history.unshift(historyEntry);
    if (state.history.length > 10) {
      state.history = state.history.slice(0, 10);
    }

    saveState();
    renderScoreboard(true, changedKeys);
    renderHistoryLists();
    renderHomeMetrics();

    if (isPvp) {
      // In 2P mode, require clicking Next Round / Play Again so P2 doesn't accidentally input P1's next move
      els.turnBanner.textContent = 'Round complete! Click "Next Round" when Player 1 is ready.';
      els.turnBanner.className = 'turn-banner';
      setMoveButtonsDisabled(true);
    } else {
      // In PvC mode, allow instant next pick OR clicking Next Round
      els.turnBanner.textContent = 'Round complete! Pick another move immediately or click Next Round.';
      els.turnBanner.className = 'turn-banner';
      setMoveButtonsDisabled(false);
    }
  }

  /* ------------------------------------------------------------------------
     Player Move Input Handling (Anti-Double-Click Protected)
     ------------------------------------------------------------------------ */
  function handleMoveSelection(move) {
    if (!MOVES.includes(move)) return;

    // Strict input lock during active countdown
    if (roundPhase === 'counting') return;

    // In Two Player mode after reveal, prevent accidental pick until Next Round
    if (state.mode === 'pvp' && roundPhase === 'revealed') return;

    // Debounce accidental double-tap during P1 -> P2 turn transition
    if (state.mode === 'pvp' && roundPhase === 'p1_locked' && Date.now() - lastLockTime < 280) {
      return;
    }

    if (state.mode === 'pvc') {
      // Player vs Computer: Compute AI choice fairly BEFORE updating player history
      sfx.playSelect();
      clearMoveButtonSelection();
      const activeBtn = document.querySelector(`.move-btn[data-move="${move}"]`);
      if (activeBtn) activeBtn.classList.add('is-selected');

      const computerMove = chooseComputerMove(state.difficulty);
      runClashSequence(move, computerMove);
      return;
    }

    // Two Player Mode: Turn-based hidden selections
    if (roundPhase === 'idle') {
      pendingP1Move = move;
      roundPhase = 'p1_locked';
      lastLockTime = Date.now();
      sfx.playLock();
      clearMoveButtonSelection();

      // Hide Player 1's selection cleanly
      els.p1Card.classList.remove('is-active-turn');
      els.p1Card.classList.add('is-locked');
      els.p1StateText.textContent = 'Hidden';
      els.p1MoveIcon.textContent = '🔒';
      els.p1MoveLabel.textContent = 'Move Locked In';

      // Activate Player 2 turn prompt
      els.p2Card.classList.add('is-active-turn');
      els.p2StateText.textContent = 'Your Turn';
      els.p2MoveIcon.textContent = '❔';
      els.p2MoveLabel.textContent = 'Select Move';

      els.turnBanner.textContent = "Player 2's Turn — Pick your move to reveal both together!";
      els.turnBanner.className = 'turn-banner is-highlight-p2';
      return;
    }

    if (roundPhase === 'p1_locked' && pendingP1Move) {
      const p1Choice = pendingP1Move;
      pendingP1Move = null;
      sfx.playSelect();
      runClashSequence(p1Choice, move);
    }
  }

  /* ------------------------------------------------------------------------
     Mode & Difficulty Switching
     ------------------------------------------------------------------------ */
  function setGameMode(newMode, announce = true) {
    const validMode = newMode === 'pvp' ? 'pvp' : 'pvc';
    state.mode = validMode;
    saveState();
    resetArenaStage();
    renderScoreboard(false);
    if (announce) {
      showToast(validMode === 'pvp' ? 'Switched to Two Player Mode' : 'Switched to Player vs Computer');
    }
  }

  function setDifficulty(newDiff) {
    if (!['easy', 'medium', 'hard'].includes(newDiff)) return;
    if (state.difficulty === newDiff) return;
    state.difficulty = newDiff;
    saveState();
    renderArenaChrome();
    sfx.playUiClick();
    showToast(`Difficulty set to ${DIFFICULTY_LABELS[newDiff]}`);
  }

  /* ------------------------------------------------------------------------
     Custom Accessible Confirmation Modal
     ------------------------------------------------------------------------ */
  function openConfirmModal({ title, message, confirmLabel = 'Confirm Reset', onConfirm }) {
    activeConfirmAction = onConfirm;
    els.modalTitle.textContent = title;
    els.modalMessage.textContent = message;
    els.modalConfirmBtn.textContent = confirmLabel;
    els.confirmModal.hidden = false;
    els.modalCancelBtn.focus();
  }

  function closeConfirmModal() {
    els.confirmModal.hidden = true;
    activeConfirmAction = null;
  }

  function performScoreReset() {
    state.scores[state.mode] = {
      p1Wins: 0,
      p2Wins: 0,
      draws: 0,
      rounds: 0,
      streak: 0,
    };
    saveState();
    resetArenaStage();
    renderScoreboard(true, ['p1Wins', 'p2Wins', 'draws', 'rounds', 'streak']);
    sfx.playUiClick();
    showToast('Scoreboard reset to zero');
  }

  function performResetAllStatistics() {
    const preservedTheme = state.theme;
    const preservedSound = state.soundEnabled;
    const preservedMode = state.mode;
    const preservedDifficulty = state.difficulty;

    state = createDefaultState();
    state.theme = preservedTheme;
    state.soundEnabled = preservedSound;
    state.mode = preservedMode;
    state.difficulty = preservedDifficulty;

    saveState();
    resetArenaStage();
    renderScoreboard(false);
    renderHomeMetrics();
    renderStatsView();
    sfx.playUiClick();
    showToast('All statistics and match history cleared');
  }

  /* ------------------------------------------------------------------------
     Event Listeners Wiring
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Top bar & cross-view navigation links
    els.navLinks.forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playUiClick();
        navigateTo(btn.dataset.nav);
      });
    });

    // Sound toggle
    els.soundBtn.addEventListener('click', () => {
      applySoundPreference(!state.soundEnabled);
      if (state.soundEnabled) {
        sfx.playSelect();
      }
      showToast(state.soundEnabled ? 'Sound effects enabled' : 'Sound effects muted');
    });

    // Theme toggle (Light / Dark)
    els.themeBtn.addEventListener('click', () => {
      sfx.playUiClick();
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      showToast(state.theme === 'dark' ? 'Dark Mode activated' : 'Light Mode activated');
    });

    // Home screen buttons
    els.btnPlayGame.addEventListener('click', () => {
      sfx.playSelect();
      navigateTo('game');
      resetArenaStage();
    });

    els.btnPlayComputer.addEventListener('click', () => {
      sfx.playSelect();
      setGameMode('pvc', false);
      navigateTo('game');
    });

    els.btnTwoPlayer.addEventListener('click', () => {
      sfx.playSelect();
      setGameMode('pvp', false);
      navigateTo('game');
    });

    els.btnHowToPlay.addEventListener('click', () => {
      sfx.playUiClick();
      navigateTo('rules');
    });

    // Clicking one of the 3 animated home icons jumps right into a round with that move!
    els.quickMoveCards.forEach((card) => {
      card.addEventListener('click', () => {
        const move = card.dataset.quickMove;
        if (!MOVES.includes(move)) return;
        setGameMode('pvc', false);
        navigateTo('game');
        handleMoveSelection(move);
      });
    });

    // Arena mode segmented switch
    els.modePvcBtn.addEventListener('click', () => {
      if (state.mode !== 'pvc') {
        sfx.playUiClick();
        setGameMode('pvc', true);
      }
    });

    els.modePvpBtn.addEventListener('click', () => {
      if (state.mode !== 'pvp') {
        sfx.playUiClick();
        setGameMode('pvp', true);
      }
    });

    // Difficulty selector buttons
    els.difficultyBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        setDifficulty(btn.dataset.difficulty);
      });
    });

    // Rock, Paper, Scissors move buttons
    els.moveBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        handleMoveSelection(btn.dataset.move);
      });
    });

    // Game control buttons
    els.btnNextRound.addEventListener('click', () => {
      sfx.playUiClick();
      resetArenaStage();
    });

    els.btnPlayAgain.addEventListener('click', () => {
      sfx.playSelect();
      resetArenaStage();
      showToast('Arena ready — choose your move!');
    });

    els.btnChangeMode.addEventListener('click', () => {
      sfx.playUiClick();
      setGameMode(state.mode === 'pvc' ? 'pvp' : 'pvc', true);
    });

    els.btnResetScore.addEventListener('click', () => {
      sfx.playUiClick();
      const modeName = state.mode === 'pvp' ? 'Two Player' : 'Player vs Computer';
      openConfirmModal({
        title: `Reset ${modeName} Score?`,
        message: `Are you sure you want to reset the ${modeName} scoreboard (wins, draws, total rounds, and active win streak)?`,
        confirmLabel: 'Reset Score',
        onConfirm: performScoreReset,
      });
    });

    els.btnBackHome.addEventListener('click', () => {
      sfx.playUiClick();
      navigateTo('home');
    });

    // Stats view: Reset All Statistics
    els.btnResetAllStats.addEventListener('click', () => {
      sfx.playUiClick();
      openConfirmModal({
        title: 'Reset All Statistics?',
        message:
          'This will permanently clear all saved scores, win percentages, best streaks, move distribution, and the last 10 rounds history.',
        confirmLabel: 'Reset Everything',
        onConfirm: performResetAllStatistics,
      });
    });

    // Rules view CTA
    els.btnRulesPlay.addEventListener('click', () => {
      sfx.playSelect();
      navigateTo('game');
      resetArenaStage();
    });

    // Confirmation modal handlers
    els.modalCancelBtn.addEventListener('click', () => {
      sfx.playUiClick();
      closeConfirmModal();
    });

    els.modalConfirmBtn.addEventListener('click', () => {
      const action = activeConfirmAction;
      closeConfirmModal();
      if (typeof action === 'function') {
        action();
      }
    });

    els.confirmModal.addEventListener('click', (event) => {
      if (event.target === els.confirmModal) {
        closeConfirmModal();
      }
    });

    // Global keyboard controls
    document.addEventListener('keydown', (event) => {
      if (!els.confirmModal.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeConfirmModal();
        }
        return;
      }

      if (currentView !== 'game') return;

      // Ignore if typing inside an input or pressing modifier keys
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === 'r' || key === '1') {
        event.preventDefault();
        handleMoveSelection('rock');
      } else if (key === 'p' || key === '2') {
        event.preventDefault();
        handleMoveSelection('paper');
      } else if (key === 's' || key === '3') {
        event.preventDefault();
        handleMoveSelection('scissors');
      } else if ((key === 'enter' || key === ' ') && roundPhase === 'revealed') {
        event.preventDefault();
        sfx.playUiClick();
        resetArenaStage();
      }
    });
  }

  /* ------------------------------------------------------------------------
     App Initialization
     ------------------------------------------------------------------------ */
  function init() {
    applyTheme(state.theme);
    applySoundPreference(state.soundEnabled);
    renderHomeMetrics();
    renderArenaChrome();
    renderScoreboard(false);
    renderHistoryLists();
    renderStatsView();
    resizeConfettiCanvas();
    bindEvents();
  }

  init();
})();
