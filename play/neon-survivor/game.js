/* =========================================================================
   NEON SURVIVOR  —  HTML5 space-shooter survival game
   Vanilla JS, zero dependencies. Ships to web portals (CrazyGames, Poki,
   GameDistribution, itch.io, Newgrounds) and packages as an Android app
   (Capacitor). Ads + analytics go through ./monetize.js (studio adapter).
   Real-money purchases are marked  // [IAP]  and route through the native
   bridge contract window.__nativeIAP (Android only; hidden on web hosts).

   v2: infinite scrolling world + follow camera, biome areas, ship hangar,
       boss fights.
   v3: portal release — Monetize adapter (rewarded / interstitial / events),
       host-aware store, pause-on-hidden, no document.write.
   ========================================================================= */

(() => {
  'use strict';
  const TAU = Math.PI * 2;

  // ---------------------------------------------------------------------
  //  Canvas
  // ---------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);

  // ---------------------------------------------------------------------
  //  Save
  // ---------------------------------------------------------------------
  const SAVE_KEY = 'neon_survivor_save_v2';
  const defaultSave = {
    coins: 0, gems: 0, bestArea: 1, coinMultiplier: 1, muted: false,
    meta: { damage: 0, health: 0, firerate: 0, speed: 0, magnet: 0, luck: 0 },
    ships: { owned: ['scout'], selected: 'scout', levels: {} },
    prestige: { pdmg: 0, php: 0, pcoin: 0, pxp: 0, pstart: 0, pcrit: 0, pmag: 0, pdash: 0 },  // gem-bought permanent power (pay-to-win)
    noAds: false,
    account: { level: 1, xp: 0, prestige: 0 },                      // CoD-style account rank (earned by playing)
    stats: { kills: 0, coins: 0, bosses: 0, deaths: 0, runs: 0, bestCombo: 0, weaponMax: 0, bestRound: 0, bestStage: 0 },
    daily: { last: '', streak: 0 },
    achievements: {},
    name: 'PILOT',
    leaderboard: { survival: [], campaign: [] },
    campaign: { area: 0, stage: 1, isBoss: false },                // checkpoint so death/quit keeps level progress
    missions: { day: '', list: [] },
    adDaily: '',
    modules: { owned: [], equipped: [] },                          // equippable add-ons
    moduleSlots: 2,
    iapOrders: [],                                                 // granted Google Play order ids (dedupes out-of-band 'neon:iap' events)
  };
  const BOT_NAMES = ['VYPER', 'NOVA', 'GHOST', 'ACE', 'RAVEN', 'BLAZE', 'ZERO', 'KRONOS', 'ECHO', 'TITAN', 'REX', 'ONYX', 'FURY', 'HAWK', 'VEX', 'DRAKE', 'NEØN', 'STORM', 'PHNX', 'JINX'];
  function seedLeaderboards(s) {
    if (!s.leaderboard.survival.length) {
      const used = {};
      for (let i = 0; i < 14; i++) { let n; do { n = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)]; } while (used[n]); used[n] = 1; s.leaderboard.survival.push({ name: n, round: 5 + Math.floor(Math.random() * 26), kills: 80 + Math.floor(Math.random() * 900) }); }
      s.leaderboard.survival.sort((a, b) => b.round - a.round || b.kills - a.kills);
    }
    if (!s.leaderboard.campaign.length) {
      const used = {};
      for (let i = 0; i < 14; i++) { let n; do { n = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)]; } while (used[n]); used[n] = 1; const area = 1 + Math.floor(Math.random() * 7); s.leaderboard.campaign.push({ name: n, area, stage: 1 + Math.floor(Math.random() * 4), score: area * 1000 + Math.floor(Math.random() * 900) }); }
      s.leaderboard.campaign.sort((a, b) => b.score - a.score);
    }
  }
  let save = loadSave();
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem('neon_survivor_save_v1');
      if (!raw) { const fresh = structuredClone(defaultSave); seedLeaderboards(fresh); return fresh; }
      const p = JSON.parse(raw);
      const s = { ...structuredClone(defaultSave), ...p,
        meta: { ...defaultSave.meta, ...(p.meta || {}) },
        ships: { ...structuredClone(defaultSave.ships), ...(p.ships || {}) },
        prestige: { ...defaultSave.prestige, ...(p.prestige || {}) },
        account: { ...defaultSave.account, ...(p.account || {}) },
        stats: { ...defaultSave.stats, ...(p.stats || {}) },
        daily: { ...defaultSave.daily, ...(p.daily || {}) },
        achievements: { ...(p.achievements || {}) },
        leaderboard: { survival: (p.leaderboard && p.leaderboard.survival) || [], campaign: (p.leaderboard && p.leaderboard.campaign) || [] },
        campaign: { ...defaultSave.campaign, ...(p.campaign || {}) },
        missions: (p.missions && p.missions.list) ? p.missions : { day: '', list: [] },
        modules: { owned: (p.modules && p.modules.owned) || [], equipped: (p.modules && p.modules.equipped) || [] } };
      if (!s.ships.owned || !s.ships.owned.length) s.ships.owned = ['scout'];
      if (!s.ships.owned.includes(s.ships.selected)) s.ships.selected = 'scout';
      seedLeaderboards(s);
      return s;
    } catch (e) { return structuredClone(defaultSave); }
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

  // ---------------------------------------------------------------------
  //  AUDIO  (procedural)
  // ---------------------------------------------------------------------
  const Sound = (() => {
    let actx = null, master = null, muted = save.muted, musicTimer = null, step = 0;
    function init() { if (actx) return; try { actx = new (window.AudioContext || window.webkitAudioContext)(); master = actx.createGain(); master.gain.value = muted ? 0 : 0.4; master.connect(actx.destination); } catch (e) { actx = null; } }
    function resume() { if (actx && actx.state === 'suspended') actx.resume(); }
    function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.4; }
    function isMuted() { return muted; }
    function tone(o) {
      if (!actx) return;
      const t = actx.currentTime + (o.when || 0);
      const osc = actx.createOscillator(), g = actx.createGain();
      osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.freq, t);
      if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + o.dur);
      const vol = o.vol == null ? 0.3 : o.vol;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (o.attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + o.dur + 0.03);
    }
    function noise(o) {
      if (!actx) return;
      const sr = actx.sampleRate, len = Math.floor(sr * o.dur);
      const buf = actx.createBuffer(1, len, sr), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = actx.createBufferSource(); src.buffer = buf;
      const f = actx.createBiquadFilter(); f.type = o.hp ? 'highpass' : 'lowpass'; f.frequency.value = o.filter || 1000;
      const g = actx.createGain(); g.gain.value = o.vol == null ? 0.3 : o.vol;
      src.connect(f); f.connect(g); g.connect(master); src.start(actx.currentTime + (o.when || 0));
    }
    const sfx = {
      shoot()    { tone({ freq: 720, slideTo: 300, type: 'square', dur: 0.07, vol: 0.045 }); },
      hit()      { tone({ freq: 1100, type: 'square', dur: 0.025, vol: 0.035 }); },
      death()    { noise({ dur: 0.2, vol: 0.15, filter: 1400 }); tone({ freq: 220, slideTo: 55, type: 'sawtooth', dur: 0.2, vol: 0.1 }); },
      bigDeath() { noise({ dur: 0.6, vol: 0.32, filter: 1800 }); tone({ freq: 160, slideTo: 35, type: 'sawtooth', dur: 0.6, vol: 0.22 }); },
      hurt()     { tone({ freq: 180, slideTo: 70, type: 'sawtooth', dur: 0.22, vol: 0.22 }); noise({ dur: 0.1, vol: 0.1, filter: 600 }); },
      coin()     { tone({ freq: 1300, type: 'sine', dur: 0.05, vol: 0.06 }); tone({ freq: 1950, type: 'sine', dur: 0.07, vol: 0.045, when: 0.02 }); },
      level()    { [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.18, vol: 0.12, when: i * 0.07 })); },
      stage()    { [392, 523, 659, 880].forEach((f, i) => tone({ freq: f, type: 'square', dur: 0.2, vol: 0.1, when: i * 0.1 })); },
      area()     { [330, 440, 554, 659, 880].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.25, vol: 0.11, when: i * 0.12 })); },
      boss()     { tone({ freq: 110, type: 'sawtooth', dur: 0.4, vol: 0.2 }); tone({ freq: 110, type: 'sawtooth', dur: 0.4, vol: 0.2, when: 0.45 }); },
      eshoot()   { tone({ freq: 300, slideTo: 160, type: 'sawtooth', dur: 0.12, vol: 0.045 }); },
      explode()  { noise({ dur: 0.3, vol: 0.2, filter: 900 }); tone({ freq: 90, slideTo: 30, type: 'sawtooth', dur: 0.3, vol: 0.15 }); },
      charge()   { tone({ freq: 200, slideTo: 900, type: 'sawtooth', dur: 0.5, vol: 0.12 }); },
      dash()     { noise({ dur: 0.16, vol: 0.13, filter: 2200 }); tone({ freq: 360, slideTo: 820, type: 'sine', dur: 0.16, vol: 0.08 }); },
      laser()    { tone({ freq: 1700, slideTo: 480, type: 'sawtooth', dur: 0.13, vol: 0.08 }); tone({ freq: 2600, slideTo: 1000, type: 'sine', dur: 0.1, vol: 0.045 }); },
      ui()       { tone({ freq: 600, type: 'square', dur: 0.04, vol: 0.06 }); },
    };
    // ---- soundtrack: procedural synthwave, 16th-note grid, 4-bar loop (Am–F–C–G) ----
    const PROG = [
      { bass: 110.00, tones: [220.00, 261.63, 329.63], lead: [659.25, 587.33, 523.25, 659.25] }, // Am
      { bass: 87.31,  tones: [174.61, 220.00, 261.63], lead: [523.25, 587.33, 698.46, 523.25] }, // F
      { bass: 130.81, tones: [261.63, 329.63, 392.00], lead: [523.25, 659.25, 783.99, 659.25] }, // C
      { bass: 98.00,  tones: [196.00, 246.94, 293.66], lead: [587.33, 493.88, 587.33, 783.99] }, // G
    ];
    const LEAD_RHYTHM = [0, 6, 8, 14];   // 16th-note positions the lead plays on (per bar)
    const STEP = 0.1304;                 // 16th note ≈ 115 BPM
    let nextStepTime = 0;
    function noteAt(freq, when, dur, type, vol, slideTo) { tone({ freq, dur, type, vol, slideTo, when: Math.max(0, when - actx.currentTime) }); }
    function fat(freq, when, dur, type, vol) { noteAt(freq, when, dur, type, vol); noteAt(freq * 1.006, when, dur, type, vol * 0.7); } // detuned for thickness
    function nAt(when, dur, vol, filter, hp) { noise({ dur, vol, filter, hp, when: Math.max(0, when - actx.currentTime) }); }
    function musicStep(s, when) {
      const bar = Math.floor(s / 16) % 4, ib = s % 16, ch = PROG[bar];
      // --- drums ---
      if (ib === 0 || ib === 8 || (ib === 14 && bar % 2 === 1)) noteAt(72, when, 0.16, 'sine', 0.15, 28);  // kick
      if (ib === 4 || ib === 12) { nAt(when, 0.13, 0.10, 2400); noteAt(190, when, 0.09, 'triangle', 0.05, 140); } // snare
      if (ib % 2 === 0) nAt(when, 0.03, ib % 4 === 0 ? 0.018 : 0.032, 9000, true);  // hi-hat (accent offbeats)
      // --- bass (8th-note groove with a fifth bounce) ---
      if (ib % 2 === 0) { const b = (ib === 6 || ib === 14) ? ch.bass * 1.5 : ch.bass; fat(b, when, 0.26, 'sawtooth', 0.06); }
      // --- shimmering arp on the offbeats (interlocks with the bass) ---
      if (ib % 2 === 1) noteAt(ch.tones[ib % 3] * 2, when, 0.16, 'triangle', 0.03);
      // --- lead melody ---
      const li = LEAD_RHYTHM.indexOf(ib);
      if (li >= 0) fat(ch.lead[li], when, 0.34, 'sawtooth', 0.05);
      // --- pad chord per bar ---
      if (ib === 0) ch.tones.forEach(f => noteAt(f, when, STEP * 15.5, 'sine', 0.02));
    }
    function startMusic() {
      if (musicTimer || !actx) return;
      step = 0; nextStepTime = actx.currentTime + 0.1;
      musicTimer = setInterval(() => {
        if (!actx) return;
        if (nextStepTime < actx.currentTime) nextStepTime = actx.currentTime + 0.05;   // resync after a tab-throttle gap
        while (nextStepTime < actx.currentTime + 0.2) {   // lookahead scheduler for tight timing
          musicStep(step, nextStepTime);
          nextStepTime += STEP;
          step = (step + 1) % 64;
        }
      }, 40);
    }
    return { init, resume, setMuted, isMuted, sfx, startMusic };
  })();

  // ---------------------------------------------------------------------
  //  Helpers
  // ---------------------------------------------------------------------
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % TAU) - Math.PI; return a + d * t; };
  const tmod = (v, m) => ((v % m) + m) % m;

  // ---------------------------------------------------------------------
  //  MONETIZE bridge  (./monetize.js, shared studio adapter)
  //  Every call is guarded: the game must run identically if the adapter
  //  is missing, not yet initialised, or the portal SDK is blocked.
  // ---------------------------------------------------------------------
  const VERSION = '3.0.0';
  const GD_GAME_ID = '';           // GameDistribution game id (32-hex) — paste after registering the game on gamedistribution.com
  const AD_GEMS = 25;              // daily rewarded-bonus gems (free players: ~25-40 gems/day incl. missions -> a Power Up every 1-2 days)
  const MZ = {
    _playing: false,
    get host() { try { return (window.Monetize && window.Monetize.host) || 'web'; } catch (e) { return 'web'; } },
    isNative() { return MZ.host === 'capacitor'; },
    // true only when a real rewarded placement can be shown. 'web' (itch / own site) has no inventory,
    // and a Capacitor shell without the native ads bridge is treated the same — the UI then says "bonus", never "ad".
    hasAds() { const h = MZ.host; if (h === 'web') return false; if (h === 'capacitor' && !window.__nativeAds) return false; return !!window.Monetize; },
    call(name) { try { const M = window.Monetize; if (M && typeof M[name] === 'function') M[name](); } catch (e) {} },
    // gameplayStart/Stop: the portal SDKs throttle these to one transition per second (and log when you exceed it),
    // so we keep the *desired* state and sync the SDK at most once per second — a stop+start inside 1 s cancels out.
    _sdkPlaying: false, _last: 0, _timer: null,
    _sync() {
      clearTimeout(MZ._timer); MZ._timer = null;
      if (MZ._sdkPlaying === MZ._playing) return;
      const wait = 1050 - (Date.now() - MZ._last);
      if (wait > 0) { MZ._timer = setTimeout(MZ._sync, wait); return; }
      MZ._sdkPlaying = MZ._playing; MZ._last = Date.now(); MZ.call(MZ._playing ? 'gameplayStart' : 'gameplayStop');
    },
    gameplayStart() { if (MZ._playing) return; MZ._playing = true; MZ._sync(); },
    gameplayStop() { if (!MZ._playing) return; MZ._playing = false; MZ._sync(); },
    _lastHappy: 0,
    happyTime() { const now = Date.now(); if (now - MZ._lastHappy < 1100) return; MZ._lastHappy = now; MZ.call('happyTime'); },   // SDKs throttle to 1/s and are meant to be called sparingly
    async interstitial() {
      if (save.noAds || !window.Monetize) return false;
      try { return !!(await window.Monetize.showInterstitial()); } catch (e) { return false; }
    },
    async rewarded() {
      if (!window.Monetize) return false;
      try { return (await window.Monetize.showRewarded()) === true; } catch (e) { return false; }
    },
  };
  // Ad lifecycle: pause the simulation + mute while an ad plays, then restore the previous state and the user's mute preference.
  let adPrevState = null;
  function onAdStart() { adPrevState = state; if (state === STATE.PLAYING) state = STATE.PAUSE; input.active = false; input.keys = {}; Sound.setMuted(true); }
  function onAdEnd() { Sound.setMuted(!!save.muted); if (adPrevState === STATE.PLAYING && state === STATE.PAUSE) { state = STATE.PLAYING; lastT = performance.now(); } adPrevState = null; }

  // ---------------------------------------------------------------------
  //  SHIP DEFINITIONS  (vector art drawn at origin, pointing +x)
  // ---------------------------------------------------------------------
  const SHIPS = [
    { id: 'scout',     name: 'Scout',     desc: 'Fast & nimble. Single blaster.', currency: 'coins', cost: 0,
      weapon: 'single', color: '#2ff3ff', stats: { hp: 85, speed: 1.28, damage: 0.9, fireRate: 1.2 } },
    { id: 'fighter',   name: 'Fighter',   desc: 'Balanced twin cannons.',          currency: 'coins', cost: 600,
      weapon: 'double', color: '#5cff8f', stats: { hp: 110, speed: 1.0, damage: 1.0, fireRate: 1.0 } },
    { id: 'destroyer', name: 'Destroyer', desc: 'Heavy hull, triple spread.',       currency: 'coins', cost: 1800,
      weapon: 'spread', color: '#ff8c3c', stats: { hp: 175, speed: 0.82, damage: 1.35, fireRate: 0.85 } },
    { id: 'phantom',   name: 'Phantom',   desc: 'Glass cannon. Rapid fire.',        currency: 'gems',  cost: 250,
      weapon: 'rapid',  color: '#ff3ca6', stats: { hp: 70, speed: 1.15, damage: 1.15, fireRate: 1.65 } },
    { id: 'vanguard',  name: 'Vanguard',  desc: 'Elite heavy gunship. Big coin investment.', currency: 'coins', cost: 5000,
      weapon: 'spread', color: '#7ca8ff', stats: { hp: 230, speed: 0.9, damage: 1.55, fireRate: 1.0 } },
    { id: 'overlord',  name: 'Overlord',  desc: '★ APEX WARSHIP. Massive hull, triple beams.', currency: 'gems', cost: 600,
      weapon: 'spread', color: '#ffd23c', stats: { hp: 210, speed: 1.0, damage: 1.55, fireRate: 1.35 } },
    { id: 'reaper',    name: 'Reaper',    desc: '★★ Lethal rapid-fire interceptor.',     currency: 'gems', cost: 900,
      weapon: 'rapid',  color: '#ff3c5c', stats: { hp: 100, speed: 1.28, damage: 1.35, fireRate: 1.95 } },
    { id: 'leviathan', name: 'Leviathan', desc: '★★★ Colossal battleship. Walking fortress.', currency: 'gems', cost: 1500,
      weapon: 'spread', color: '#5cffd2', stats: { hp: 320, speed: 0.8, damage: 1.85, fireRate: 1.05 } },
    { id: 'eclipse',   name: 'Eclipse',   desc: '★★★★ The ultimate warship. Peerless.',   currency: 'gems', cost: 2500,
      weapon: 'double', color: '#c77cff', stats: { hp: 280, speed: 1.18, damage: 2.0, fireRate: 1.7 } },
  ];
  const shipById = id => SHIPS.find(s => s.id === id) || SHIPS[0];
  const currentShip = () => shipById(save.ships.selected);
  const shipLevel = id => save.ships.levels[id] || 0;
  const SHIP_MAX_LVL = 12;
  const shipUpCost = id => Math.floor(120 * Math.pow(1.45, shipLevel(id)));

  // ---------------------------------------------------------------------
  //  MODULES (equippable add-ons) — buy with coins/gems, slot a few, passive bonuses every run
  // ---------------------------------------------------------------------
  const MODULES = [
    { id: 'plate',    icon: '🛡️', name: 'Ablative Plating',  desc: '+35 max HP',          currency: 'coins', cost: 400, apply: p => { p.maxHp += 35; p.hp += 35; } },
    { id: 'repair',   icon: '🔧', name: 'Repair Drone',       desc: '+0.6 HP / sec',       currency: 'coins', cost: 650, apply: p => p.regen += 0.6 },
    { id: 'magnet',   icon: '🧲', name: 'Magnet Coil',        desc: '+30% pickup radius',  currency: 'coins', cost: 350, apply: p => p.pickupRadius *= 1.30 },
    { id: 'booster',  icon: '🚀', name: 'Ion Booster',        desc: '+12% move speed',     currency: 'coins', cost: 450, apply: p => p.speed *= 1.12 },
    { id: 'velocity', icon: '💨', name: 'Velocity Driver',    desc: '+30% bullet speed',   currency: 'coins', cost: 400, apply: p => p.bulletSpeed *= 1.30 },
    { id: 'overclk',  icon: '⚡', name: 'Overclock Chip',     desc: '+12% fire rate',      currency: 'coins', cost: 800, apply: p => p.fireRate *= 1.12 },
    { id: 'scope',    icon: '🎯', name: 'Targeting Scope',    desc: '+8% crit chance',     currency: 'gems',  cost: 90,  apply: p => p.crit += 0.08 },
    { id: 'twin',     icon: '🔱', name: 'Twin-Link Mount',    desc: '+1 projectile',       currency: 'gems',  cost: 150, apply: p => p.projectiles += 1 },
    { id: 'pierce',   icon: '🏹', name: 'Penetrator Rounds',  desc: 'Bullets pierce +1',   currency: 'gems',  cost: 110, apply: p => p.pierce += 1 },
    { id: 'frag',     icon: '💥', name: 'Frag Warheads',      desc: 'Bullets explode on hit', currency: 'gems', cost: 160, apply: p => p.explosive += 24 },
    { id: 'vamp',     icon: '🩸', name: 'Vampiric Core',      desc: 'Heal 1 HP per kill',  currency: 'gems',  cost: 140, apply: p => p.lifesteal += 1 },
    { id: 'thruster', icon: '🌀', name: 'Quantum Thruster',   desc: '-0.4s dash cooldown', currency: 'gems',  cost: 120, apply: p => p.dashCdMax = Math.max(0.8, p.dashCdMax - 0.4) },
  ];
  const moduleById = id => MODULES.find(m => m.id === id);
  const ownsModule = id => save.modules.owned.includes(id);
  const isEquipped = id => save.modules.equipped.includes(id);
  function applyModules(p) { for (const id of save.modules.equipped) { const m = moduleById(id); if (m) m.apply(p); } }

  // ----- Pre-rendered craft sprites (detailed, drawn once, blitted rotated) -----
  const SPR = 160, SU = 42, SHIP_DRAW = SPR / SU;   // sprite px, ship-unit px, world draw scale
  const _sprites = {};
  // silhouettes point +x (nose right). {hull, wings?, cockpit:[x,y,r], engines:[[x,y,r]], stripe?, dark?}
  const ART = {
    scout: {
      hull: [[1.35, 0], [0.55, -0.15], [-0.35, -0.2], [-0.72, -0.12], [-0.72, 0.12], [-0.35, 0.2], [0.55, 0.15]],
      wings: [[[-0.05, -0.16], [-0.5, -0.92], [-0.82, -0.82], [-0.42, -0.1]], [[-0.05, 0.16], [-0.5, 0.92], [-0.82, 0.82], [-0.42, 0.1]]],
      cockpit: [0.42, 0, 0.17], engines: [[-0.72, 0, 0.17]],
      stripe: [[1.25, 0], [0.5, -0.045], [-0.55, -0.045], [-0.55, 0.045], [0.5, 0.045]],
    },
    fighter: {
      hull: [[1.2, 0], [0.5, -0.22], [-0.55, -0.26], [-0.86, -0.16], [-0.86, 0.16], [-0.55, 0.26], [0.5, 0.22]],
      wings: [[[-0.05, -0.2], [-0.45, -1.0], [-0.92, -0.95], [-0.96, -0.74], [-0.55, -0.14]], [[-0.05, 0.2], [-0.45, 1.0], [-0.92, 0.95], [-0.96, 0.74], [-0.55, 0.14]]],
      cockpit: [0.42, 0, 0.2], engines: [[-0.86, -0.13, 0.15], [-0.86, 0.13, 0.15]],
      stripe: [[1.1, 0], [0.4, -0.07], [-0.7, -0.07], [-0.7, 0.07], [0.4, 0.07]],
    },
    destroyer: {
      hull: [[1.15, -0.16], [1.15, 0.16], [0.55, 0.5], [-0.9, 0.55], [-0.96, 0.2], [-0.96, -0.2], [-0.9, -0.55], [0.55, -0.5]],
      wings: [[[0.45, -0.5], [0.05, -1.0], [-0.6, -0.95], [-0.55, -0.45]], [[0.45, 0.5], [0.05, 1.0], [-0.6, 0.95], [-0.55, 0.45]]],
      cockpit: [0.55, 0, 0.2], engines: [[-0.96, -0.33, 0.16], [-0.96, 0, 0.19], [-0.96, 0.33, 0.16]],
      stripe: [[1.0, -0.1], [1.0, 0.1], [-0.85, 0.12], [-0.85, -0.12]],
    },
    phantom: {
      hull: [[1.45, 0], [-0.05, -0.5], [-0.95, -0.18], [-0.55, 0], [-0.95, 0.18], [-0.05, 0.5]],
      cockpit: [0.35, 0, 0.15], engines: [[-0.82, -0.12, 0.12], [-0.82, 0.12, 0.12]],
      stripe: [[1.4, 0], [0.0, -0.06], [-0.6, -0.06], [-0.6, 0.06], [0.0, 0.06]], dark: true,
    },
    overlord: {
      hull: [[1.3, 0], [0.85, -0.3], [0.2, -0.34], [-0.5, -0.28], [-1.0, -0.5], [-1.05, -0.22], [-1.05, 0.22], [-1.0, 0.5], [-0.5, 0.28], [0.2, 0.34], [0.85, 0.3]],
      wings: [[[0.2, -0.32], [-0.1, -1.05], [-0.7, -1.1], [-0.95, -0.85], [-0.55, -0.3]], [[0.2, 0.32], [-0.1, 1.05], [-0.7, 1.1], [-0.95, 0.85], [-0.55, 0.3]]],
      cockpit: [0.5, 0, 0.24], engines: [[-1.05, -0.34, 0.17], [-1.05, 0, 0.2], [-1.05, 0.34, 0.17]],
      stripe: [[1.25, 0], [0.4, -0.08], [-1.0, -0.08], [-1.0, 0.08], [0.4, 0.08]],
    },
    vanguard: {
      hull: [[1.2, -0.14], [1.2, 0.14], [0.5, 0.46], [-0.85, 0.5], [-0.95, 0.22], [-0.95, -0.22], [-0.85, -0.5], [0.5, -0.46]],
      wings: [[[0.4, -0.45], [0.1, -0.95], [-0.55, -1.0], [-0.7, -0.7], [-0.5, -0.4]], [[0.4, 0.45], [0.1, 0.95], [-0.55, 1.0], [-0.7, 0.7], [-0.5, 0.4]]],
      cockpit: [0.5, 0, 0.2], engines: [[-0.95, -0.3, 0.16], [-0.95, 0, 0.18], [-0.95, 0.3, 0.16]],
      stripe: [[1.1, -0.08], [1.1, 0.08], [-0.9, 0.1], [-0.9, -0.1]],
    },
    reaper: {
      hull: [[1.5, 0], [0.1, -0.42], [-0.85, -0.16], [-0.5, 0], [-0.85, 0.16], [0.1, 0.42]],
      wings: [[[0.0, -0.3], [-0.7, -0.95], [-1.0, -0.8], [-0.5, -0.18]], [[0.0, 0.3], [-0.7, 0.95], [-1.0, 0.8], [-0.5, 0.18]]],
      cockpit: [0.35, 0, 0.15], engines: [[-0.8, -0.1, 0.12], [-0.8, 0.1, 0.12]],
      stripe: [[1.45, 0], [0.0, -0.05], [-0.7, -0.05], [-0.7, 0.05], [0.0, 0.05]], dark: true,
    },
    leviathan: {
      hull: [[1.35, -0.18], [1.35, 0.18], [0.7, 0.42], [-0.3, 0.5], [-1.15, 0.46], [-1.2, 0.2], [-1.2, -0.2], [-1.15, -0.46], [-0.3, -0.5], [0.7, -0.42]],
      wings: [[[0.3, -0.46], [0.0, -1.1], [-0.8, -1.15], [-1.0, -0.9], [-0.6, -0.42]], [[0.3, 0.46], [0.0, 1.1], [-0.8, 1.15], [-1.0, 0.9], [-0.6, 0.42]]],
      cockpit: [0.55, 0, 0.26], engines: [[-1.2, -0.36, 0.18], [-1.2, -0.12, 0.18], [-1.2, 0.12, 0.18], [-1.2, 0.36, 0.18]],
      stripe: [[1.3, -0.1], [1.3, 0.1], [-1.15, 0.12], [-1.15, -0.12]],
    },
    eclipse: {
      hull: [[1.45, 0], [0.6, -0.26], [-0.3, -0.3], [-0.95, -0.16], [-0.6, 0], [-0.95, 0.16], [-0.3, 0.3], [0.6, 0.26]],
      wings: [[[0.1, -0.28], [-0.3, -1.15], [-0.95, -1.0], [-1.0, -0.7], [-0.6, -0.22]], [[0.1, 0.28], [-0.3, 1.15], [-0.95, 1.0], [-1.0, 0.7], [-0.6, 0.22]]],
      cockpit: [0.45, 0, 0.2], engines: [[-0.95, -0.14, 0.15], [-0.95, 0.14, 0.15]],
      stripe: [[1.4, 0], [0.3, -0.07], [-0.9, -0.07], [-0.9, 0.07], [0.3, 0.07]], dark: true,
    },
  };
  const EART = {
    fighter: { hull: [[1.25, 0], [0.25, -0.5], [-0.55, -0.45], [-0.8, -0.15], [-0.8, 0.15], [-0.55, 0.45], [0.25, 0.5]], cockpit: [0.15, 0, 0.17], engines: [[-0.8, 0, 0.16]] },
    dart:    { hull: [[1.45, 0], [-0.15, -0.32], [-0.8, -0.12], [-0.5, 0], [-0.8, 0.12], [-0.15, 0.32]], cockpit: [0.05, 0, 0.12], engines: [[-0.72, 0, 0.13]] },
    cruiser: { hull: [[1.0, -0.25], [1.0, 0.25], [0.3, 0.6], [-0.86, 0.5], [-0.92, 0.18], [-0.92, -0.18], [-0.86, -0.5], [0.3, -0.6]], cockpit: [0.25, 0, 0.22], engines: [[-0.9, -0.3, 0.15], [-0.9, 0.3, 0.15]] },
  };
  const STEEL = ['#eef2f7', '#aab3c2', '#565d6c'];

  function _path(g, pts) { g.beginPath(); for (let i = 0; i < pts.length; i++) g[i ? 'lineTo' : 'moveTo'](pts[i][0] * SU, pts[i][1] * SU); g.closePath(); }
  function _fillPart(g, pts, palette, accent) {
    let miny = 1e9, maxy = -1e9;
    for (const p of pts) { const y = p[1] * SU; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    if (maxy - miny < 1) maxy = miny + 1;
    const mid = (miny + maxy) / 2;
    const gr = g.createLinearGradient(0, miny, 0, maxy);
    gr.addColorStop(0, palette[0]); gr.addColorStop(0.5, palette[1]); gr.addColorStop(1, palette[2]);
    _path(g, pts);
    g.shadowColor = accent; g.shadowBlur = 9; g.fillStyle = gr; g.fill(); g.shadowBlur = 0;
    g.save(); g.clip();
    const sh = g.createLinearGradient(0, mid, 0, maxy); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.4)');
    g.fillStyle = sh; g.fillRect(-SPR, mid, SPR * 2, maxy - mid);
    const hl = g.createLinearGradient(0, miny, 0, mid); hl.addColorStop(0, 'rgba(255,255,255,0.35)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hl; g.fillRect(-SPR, miny, SPR * 2, mid - miny);
    g.restore();
    _path(g, pts); g.strokeStyle = 'rgba(15,18,26,0.85)'; g.lineWidth = 1.4; g.stroke();
  }
  function _cockpit(g, x, y, r, accent) {
    x *= SU; y *= SU; r *= SU; g.save();
    g.beginPath(); g.ellipse(x, y, r * 1.25, r * 0.85, 0, 0, TAU);
    const gr = g.createLinearGradient(x, y - r, x, y + r); gr.addColorStop(0, '#bff6ff'); gr.addColorStop(0.5, '#1d6f88'); gr.addColorStop(1, '#0a2433');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = accent; g.lineWidth = 1.3; g.shadowColor = accent; g.shadowBlur = 7; g.stroke(); g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(x - r * 0.35, y - r * 0.3, r * 0.35, r * 0.18, -0.5, 0, TAU); g.fill();
    g.restore();
  }
  function _nozzle(g, x, y, r, accent) {
    x *= SU; y *= SU; r *= SU;
    g.fillStyle = '#222732'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = accent; g.shadowColor = accent; g.shadowBlur = 10; g.beginPath(); g.arc(x, y, r * 0.55, 0, TAU); g.fill(); g.shadowBlur = 0;
  }
  const GHOST_PALETTE = ['#bcd6dc', '#5f7882', '#26333a'];   // decayed, spectral hull
  function _makeSprite(art, accent, paletteOverride) {
    const palette = paletteOverride || (art.dark ? ['#6a5270', '#3a2542', '#170d1c'] : STEEL);
    const c = document.createElement('canvas'); c.width = SPR; c.height = SPR;
    const g = c.getContext('2d'); g.translate(SPR / 2, SPR / 2);
    for (const w of art.wings || []) _fillPart(g, w, palette, accent);
    _fillPart(g, art.hull, palette, accent);
    if (art.stripe) { _path(g, art.stripe); g.fillStyle = accent; g.globalAlpha = 0.85; g.shadowColor = accent; g.shadowBlur = 6; g.fill(); g.globalAlpha = 1; g.shadowBlur = 0; }
    for (const e of art.engines || []) _nozzle(g, e[0], e[1], e[2], accent);
    if (art.cockpit) _cockpit(g, art.cockpit[0], art.cockpit[1], art.cockpit[2], accent);
    return c;
  }
  function shipSprite(id) { const k = 's_' + id; if (!_sprites[k]) _sprites[k] = _makeSprite(ART[id] || ART.scout, shipById(id).color); return _sprites[k]; }
  function enemySprite(shape, color) { const k = 'e_' + shape + '_' + color; if (!_sprites[k]) _sprites[k] = _makeSprite(EART[shape], color); return _sprites[k]; }
  function enemyGhostSprite(shape, color) { const k = 'g_' + shape + '_' + color; if (!_sprites[k]) _sprites[k] = _makeSprite(EART[shape], color, GHOST_PALETTE); return _sprites[k]; }
  function drawFlames(art, r, accent) {
    for (const e of art.engines || []) {
      const fx = e[0] * r, fy = e[1] * r, fr = e[2] * r, len = fr * (2 + Math.random() * 1.6);
      ctx.fillStyle = '#fff2a0'; ctx.shadowColor = accent; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(fx, fy - fr * 0.7); ctx.lineTo(fx - len, fy); ctx.lineTo(fx, fy + fr * 0.7); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  // ---------------------------------------------------------------------
  //  AREAS / biomes
  // ---------------------------------------------------------------------
  const AREAS = [
    { name: 'DEEP SPACE',    theme: 'space',     accent: '#2ff3ff', stages: 3, enemies: ['grunt', 'fast', 'shooter'],                         boss: 'warden' },
    { name: 'ASTEROID BELT', theme: 'asteroids', accent: '#ffb13c', stages: 3, enemies: ['grunt', 'tank', 'bomber', 'fast'],                  boss: 'crusher' },
    { name: 'CRIMSON NEBULA',theme: 'nebula',    accent: '#ff3ca6', stages: 4, enemies: ['fast', 'shooter', 'splitter', 'grunt'],             boss: 'hydra' },
    { name: 'PLANET VURN',   theme: 'planet',    accent: '#5cff8f', stages: 4, enemies: ['grunt', 'bomber', 'splitter', 'tank', 'shooter'],   boss: 'titan' },
    { name: 'FROZEN EXPANSE',theme: 'ice',       accent: '#8ce0ff', stages: 4, enemies: ['fast', 'tank', 'shooter', 'grunt'],                 boss: 'frostwarden' },
    { name: 'THE INFERNO',   theme: 'inferno',   accent: '#ff7a2c', stages: 5, enemies: ['bomber', 'grunt', 'fast', 'tank', 'splitter'],      boss: 'inferno' },
    { name: 'THE VOID',      theme: 'void',      accent: '#b07cff', stages: 5, enemies: ['shooter', 'splitter', 'fast', 'bomber', 'tank'],    boss: 'voidmaw' },
    { name: 'GALACTIC CORE', theme: 'core',      accent: '#ffd23c', stages: 5, enemies: ['tank', 'shooter', 'bomber', 'splitter', 'fast', 'grunt'], boss: 'nexus' },
  ];
  const PALETTES = {
    space:     { bg: '#0a0a18', fog: ['rgba(47,243,255,0.05)', 'rgba(255,60,166,0.05)', 'rgba(157,107,255,0.05)'] },
    asteroids: { bg: '#14110e', fog: ['rgba(190,150,90,0.05)', 'rgba(120,90,60,0.06)'] },
    nebula:    { bg: '#190a1e', fog: ['rgba(255,60,166,0.10)', 'rgba(157,107,255,0.08)', 'rgba(47,243,255,0.04)'] },
    planet:    { bg: '#0c1d12', fog: ['rgba(92,255,143,0.05)', 'rgba(60,120,90,0.06)'] },
    ice:       { bg: '#08131f', fog: ['rgba(140,224,255,0.07)', 'rgba(90,170,230,0.05)'] },
    inferno:   { bg: '#1a0905', fog: ['rgba(255,120,40,0.09)', 'rgba(255,50,20,0.06)', 'rgba(255,200,60,0.04)'] },
    void:      { bg: '#05030c', fog: ['rgba(157,107,255,0.07)', 'rgba(60,20,90,0.06)'] },
    core:      { bg: '#0f0a18', fog: ['rgba(255,210,60,0.06)', 'rgba(47,243,255,0.06)', 'rgba(255,60,166,0.05)'] },
  };
  const currentArea = () => AREAS[game.areaIndex % AREAS.length];
  const areaLoop = () => Math.floor(game.areaIndex / AREAS.length);

  // ---------------------------------------------------------------------
  //  Upgrades
  // ---------------------------------------------------------------------
  const META_UPGRADES = [
    { key: 'damage',   icon: '⚔️', name: 'Power',     desc: '+12% base damage',   max: 10, baseCost: 40, growth: 1.5 },
    { key: 'health',   icon: '❤️', name: 'Vitality',  desc: '+15 max health',     max: 10, baseCost: 35, growth: 1.5 },
    { key: 'firerate', icon: '⚡', name: 'Haste',      desc: '+8% fire rate',      max: 10, baseCost: 45, growth: 1.55 },
    { key: 'speed',    icon: '👟', name: 'Swiftness',  desc: '+6% move speed',     max: 8,  baseCost: 35, growth: 1.5 },
    { key: 'magnet',   icon: '🧲', name: 'Magnetism',  desc: '+18% pickup radius', max: 8,  baseCost: 30, growth: 1.45 },
    { key: 'luck',     icon: '🍀', name: 'Fortune',    desc: '+10% coin drops',    max: 8,  baseCost: 50, growth: 1.6 },
  ];
  const metaCost = u => Math.floor(u.baseCost * Math.pow(u.growth, save.meta[u.key]));

  const RUN_UPGRADES = [
    { id: 'dmg',    icon: '⚔️', name: 'Sharper Rounds', desc: '+20% bullet damage',  apply: p => p.damage *= 1.20 },
    { id: 'rate',   icon: '⚡', name: 'Rapid Fire',     desc: '+15% fire rate',      apply: p => p.fireRate *= 1.15 },
    { id: 'multi',  icon: '🔱', name: 'Split Shot',     desc: '+1 projectile',       apply: p => p.projectiles += 1 },
    { id: 'pierce', icon: '🏹', name: 'Piercing',       desc: 'Bullets pierce +1',   apply: p => p.pierce += 1 },
    { id: 'speed',  icon: '👟', name: 'Adrenaline',     desc: '+12% move speed',     apply: p => p.speed *= 1.12 },
    { id: 'hp',     icon: '❤️', name: 'Max HP +25',     desc: 'Heal & raise max HP', apply: p => { p.maxHp += 25; p.hp += 25; } },
    { id: 'regen',  icon: '✨', name: 'Regeneration',   desc: '+0.6 HP / sec',       apply: p => p.regen += 0.6 },
    { id: 'bspeed', icon: '🚀', name: 'Velocity',       desc: '+25% bullet speed',   apply: p => p.bulletSpeed *= 1.25 },
    { id: 'magnet', icon: '🧲', name: 'Magnet',         desc: '+30% pickup radius',  apply: p => p.pickupRadius *= 1.30 },
    { id: 'crit',   icon: '💥', name: 'Critical',       desc: '+8% crit chance',     apply: p => p.crit += 0.08 },
    { id: 'boom',   icon: '🔥', name: 'Explosive Rounds', desc: 'Bullets blast on hit', apply: p => p.explosive += 26 },
    { id: 'leech',  icon: '🩸', name: 'Lifesteal',      desc: 'Heal 1.5 HP per kill', apply: p => p.lifesteal += 1.5 },
  ];

  // ---------------------------------------------------------------------
  //  PRESTIGE  —  gem-bought PERMANENT power (pay-to-win). Applies every run.
  // ---------------------------------------------------------------------
  const PRESTIGE = [
    { key: 'pdmg',   icon: '⚔️', name: 'Overcharge Core', desc: '+15% damage per level',        max: 5, baseCost: 40, growth: 1.6 },
    { key: 'php',    icon: '❤️', name: 'Reinforced Hull', desc: '+20% max HP per level',        max: 5, baseCost: 40, growth: 1.6 },
    { key: 'pcoin',  icon: '💰', name: 'Gold Rush',       desc: '+25% coins earned per level',  max: 5, baseCost: 35, growth: 1.6 },
    { key: 'pxp',    icon: '✨', name: 'Fast Learner',    desc: '+20% XP gain per level',       max: 5, baseCost: 35, growth: 1.6 },
    { key: 'pstart', icon: '🚀', name: 'Head Start',      desc: 'Begin each run with +1 weapon per level', max: 3, baseCost: 90, growth: 2.0 },
    { key: 'pcrit',  icon: '💥', name: 'Targeting Chip',  desc: '+5% crit chance per level',    max: 5, baseCost: 45, growth: 1.6 },
    { key: 'pmag',   icon: '🧲', name: 'Tractor Array',   desc: '+18% pickup radius per level', max: 5, baseCost: 30, growth: 1.5 },
    { key: 'pdash',  icon: '💨', name: 'Thruster Mod',    desc: '-0.3s dash cooldown per level', max: 3, baseCost: 60, growth: 1.8 },
  ];
  const prestigeCost = u => Math.floor(u.baseCost * Math.pow(u.growth, save.prestige[u.key]));

  // ---------------------------------------------------------------------
  //  ACHIEVEMENTS  (one-time, pay coins/gems, pop a toast)
  // ---------------------------------------------------------------------
  const ACHIEVEMENTS = [
    { id: 'kill100',  icon: '💀', name: 'First Blood',      desc: 'Defeat 100 enemies',     get: () => save.stats.kills,        target: 100,  reward: { coins: 60 } },
    { id: 'kill1000', icon: '☠️', name: 'Exterminator',     desc: 'Defeat 1,000 enemies',   get: () => save.stats.kills,        target: 1000, reward: { coins: 300, gems: 10 } },
    { id: 'area2',    icon: '🌌', name: 'Explorer',         desc: 'Reach Area 2',           get: () => save.bestArea,           target: 2,    reward: { coins: 80 } },
    { id: 'area4',    icon: '🪐', name: 'Voyager',          desc: 'Reach Area 4',           get: () => save.bestArea,           target: 4,    reward: { gems: 30 } },
    { id: 'boss5',    icon: '👑', name: 'Boss Slayer',      desc: 'Defeat 5 bosses',        get: () => save.stats.bosses,       target: 5,    reward: { coins: 200, gems: 5 } },
    { id: 'combo20',  icon: '🔥', name: 'Unstoppable',      desc: 'Reach a ×20 combo',      get: () => save.stats.bestCombo,    target: 20,   reward: { coins: 120 } },
    { id: 'rich',     icon: '🏦', name: 'Tycoon',           desc: 'Earn 2,000 coins total', get: () => save.stats.coins,        target: 2000, reward: { gems: 20 } },
    { id: 'ships3',   icon: '🛸', name: 'Fleet Commander',  desc: 'Own 3 ships',            get: () => save.ships.owned.length, target: 3,    reward: { gems: 25 } },
    { id: 'wmax',     icon: '⚔️', name: 'Master at Arms',   desc: 'Max out a weapon',       get: () => save.stats.weaponMax,    target: 1,    reward: { coins: 150 } },
    { id: 'kill5000', icon: '💥', name: 'Annihilator',      desc: 'Defeat 5,000 enemies',   get: () => save.stats.kills,        target: 5000, reward: { gems: 50 } },
    { id: 'combo50',  icon: '⚡', name: 'Combo God',        desc: 'Reach a ×50 combo',      get: () => save.stats.bestCombo,    target: 50,   reward: { gems: 20 } },
    { id: 'boss20',   icon: '🐉', name: 'Titan Hunter',     desc: 'Defeat 20 bosses',       get: () => save.stats.bosses,       target: 20,   reward: { gems: 40 } },
    { id: 'round10',  icon: '🧟', name: 'Survivor',         desc: 'Reach Survival round 10', get: () => save.stats.bestRound,    target: 10,   reward: { coins: 200 } },
    { id: 'round20',  icon: '🧟', name: 'Last Stand',       desc: 'Reach Survival round 20', get: () => save.stats.bestRound,    target: 20,   reward: { gems: 35 } },
    { id: 'round30',  icon: '☣️', name: 'Nightmare',        desc: 'Reach Survival round 30', get: () => save.stats.bestRound,    target: 30,   reward: { gems: 75 } },
    { id: 'runs25',   icon: '🎮', name: 'Veteran',          desc: 'Play 25 runs',           get: () => save.stats.runs,         target: 25,   reward: { coins: 250 } },
    { id: 'prestige1',icon: '⭐', name: 'Prestige',         desc: 'Prestige once',          get: () => save.account.prestige,   target: 1,    reward: { gems: 50 } },
    { id: 'prestige3',icon: '🌟', name: 'Elite',            desc: 'Reach Prestige 3',       get: () => save.account.prestige,   target: 3,    reward: { gems: 150 } },
    { id: 'allships', icon: '🚀', name: 'Full Hangar',      desc: 'Own 5 ships',            get: () => save.ships.owned.length, target: 5,    reward: { gems: 60 } },
  ];
  function grantReward(r) { if (r.coins) save.coins += r.coins; if (r.gems) save.gems += r.gems; }
  function rewardText(r) { return [r.coins ? '● ' + r.coins : '', r.gems ? '◆ ' + r.gems : ''].filter(Boolean).join('  '); }
  function checkAchievements() {
    let any = false;
    for (const a of ACHIEVEMENTS) {
      if (!save.achievements[a.id] && a.get() >= a.target) { save.achievements[a.id] = true; grantReward(a.reward); achievementToast(a); any = true; }
    }
    if (any) { persist(); MZ.happyTime(); }
  }
  function achievementToast(a) {
    const t = document.createElement('div'); t.className = 'toast';
    t.innerHTML = `<span class="toast-ic">${a.icon}</span><div><div class="toast-t">🏆 ${a.name}</div><div class="toast-d">${a.desc} · +${rewardText(a.reward)}</div></div>`;
    document.getElementById('game-wrap').appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 3200);
    Sound.sfx.level();
  }

  // ---------------------------------------------------------------------
  //  DAILY reward (login streak)
  // ---------------------------------------------------------------------
  const DAILY_REWARDS = [ { coins: 50 }, { coins: 75 }, { coins: 110 }, { coins: 150 }, { coins: 200 }, { coins: 280 }, { gems: 25 } ];
  function dstr(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function todayStr() { return dstr(new Date()); }
  function yesterdayStr() { const d = new Date(); d.setDate(d.getDate() - 1); return dstr(d); }
  function dailyAvailable() { return save.daily.last !== todayStr(); }
  function claimDaily() {
    if (!dailyAvailable()) return;
    const streak = (save.daily.last === yesterdayStr()) ? (save.daily.streak || 0) + 1 : 1;
    const reward = DAILY_REWARDS[(streak - 1) % DAILY_REWARDS.length];
    grantReward(reward); save.daily.last = todayStr(); save.daily.streak = streak; persist();
    return { streak, reward };
  }

  // ---------------------------------------------------------------------
  //  ACCOUNT LEVEL + PRESTIGE  (CoD-style rank, earned by playing)
  // ---------------------------------------------------------------------
  const ACCOUNT_MAX = 50;
  const acctXpNeeded = lvl => 80 + lvl * 70;                 // xp to go from lvl -> lvl+1
  const canPrestige = () => save.account.level >= ACCOUNT_MAX;
  const prestigeBonus = () => 1 + save.account.prestige * 0.04;   // +4% dmg & HP per prestige rank
  function addAccountXp(amount) {
    const a = save.account;
    if (a.level >= ACCOUNT_MAX) return;
    a.xp += amount;
    while (a.level < ACCOUNT_MAX && a.xp >= acctXpNeeded(a.level)) {
      a.xp -= acctXpNeeded(a.level); a.level++;
      const reward = (a.level % 10 === 0) ? { gems: 10 } : { coins: a.level * 6 };
      grantReward(reward);
      achievementToast({ icon: '🎖️', name: 'Account Level ' + a.level, desc: 'Rank up reward', reward });
    }
  }
  function doPrestige() {
    if (!canPrestige()) return;
    save.account.prestige++; save.account.level = 1; save.account.xp = 0;
    grantReward({ gems: 50 }); persist(); checkAchievements();
    return save.account.prestige;
  }
  function prestigeBadge() { return save.account.prestige > 0 ? '★'.repeat(Math.min(5, save.account.prestige)) + (save.account.prestige > 5 ? save.account.prestige : '') : ''; }

  // ---------------------------------------------------------------------
  //  DAILY MISSIONS  (rotate each day, progress tracked, claim for rewards)
  // ---------------------------------------------------------------------
  const MISSION_TEMPLATES = [
    { type: 'kills',   mode: 'count', icon: '💀', make: () => { const t = [150, 250, 400][Math.floor(Math.random() * 3)]; return { desc: `Defeat ${t} enemies`, target: t, reward: { coins: 120 } }; } },
    { type: 'bosses',  mode: 'count', icon: '👑', make: () => { const t = [1, 2][Math.floor(Math.random() * 2)]; return { desc: `Defeat ${t} boss${t > 1 ? 'es' : ''}`, target: t, reward: { coins: 150, gems: 3 } }; } },
    { type: 'coins',   mode: 'count', icon: '🪙', make: () => { const t = [500, 1000][Math.floor(Math.random() * 2)]; return { desc: `Earn ${t} coins`, target: t, reward: { gems: 6 } }; } },
    { type: 'round',   mode: 'reach', icon: '🧟', make: () => { const t = [6, 9, 12][Math.floor(Math.random() * 3)]; return { desc: `Reach Survival round ${t}`, target: t, reward: { coins: 160, gems: 4 } }; } },
    { type: 'area',    mode: 'reach', icon: '🌌', make: () => { const t = [2, 3][Math.floor(Math.random() * 2)]; return { desc: `Reach campaign Area ${t}`, target: t, reward: { coins: 140 } }; } },
    { type: 'runs',    mode: 'count', icon: '🎮', make: () => { const t = [2, 3][Math.floor(Math.random() * 2)]; return { desc: `Play ${t} runs`, target: t, reward: { coins: 100 } }; } },
    { type: 'powerups',mode: 'count', icon: '⚡', make: () => { const t = [3, 5][Math.floor(Math.random() * 2)]; return { desc: `Grab ${t} power-ups`, target: t, reward: { coins: 130 } }; } },
  ];
  function refreshMissions() {
    if (save.missions.day === todayStr() && save.missions.list.length) return;
    const pool = [...MISSION_TEMPLATES];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    const list = pool.slice(0, 3).map((tpl, i) => { const m = tpl.make(); return { id: tpl.type + '_' + i, type: tpl.type, mode: tpl.mode, icon: tpl.icon, desc: m.desc, target: m.target, reward: m.reward, progress: 0, claimed: false }; });
    save.missions = { day: todayStr(), list }; persist();
  }
  function missionAdvance(type, amount) {
    // mutate in memory only; flushed by the next persist() (bankCoins, claim, etc.) to avoid per-kill writes
    for (const m of save.missions.list) {
      if (m.type !== type || m.claimed) continue;
      if (m.mode === 'reach') { if (amount > m.progress) m.progress = Math.min(amount, m.target); }
      else m.progress = Math.min(m.target, m.progress + amount);
    }
  }
  function missionsClaimable() { return save.missions.list.some(m => !m.claimed && m.progress >= m.target); }

  // ---------------------------------------------------------------------
  //  Enemies & bosses
  // ---------------------------------------------------------------------
  const ENEMY_TYPES = {
    grunt:    { r: 14, hp: 22,  speed: 72,  dmg: 8,  color: '#ff6b9d', coin: 1, xp: 1, behavior: 'chase',  shape: 'fighter' },
    fast:     { r: 11, hp: 14,  speed: 150, dmg: 6,  color: '#ffd23c', coin: 1, xp: 1, behavior: 'chase',  shape: 'dart' },
    tank:     { r: 26, hp: 120, speed: 46,  dmg: 16, color: '#9d6bff', coin: 3, xp: 3, behavior: 'chase',  shape: 'cruiser' },
    shooter:  { r: 15, hp: 42,  speed: 60,  dmg: 9,  color: '#5cff8f', coin: 2, xp: 2, behavior: 'ranged', shape: 'turret', range: 250, reload: 1.6 },
    bomber:   { r: 16, hp: 30,  speed: 105, dmg: 0,  color: '#ff8c3c', coin: 2, xp: 2, behavior: 'bomber', shape: 'mine', boomDmg: 26, boomR: 80 },
    splitter: { r: 21, hp: 60,  speed: 60,  dmg: 12, color: '#3cffd2', coin: 2, xp: 2, behavior: 'chase',  shape: 'blob', splits: true },
    mini:     { r: 9,  hp: 16,  speed: 125, dmg: 7,  color: '#3cffd2', coin: 1, xp: 1, behavior: 'chase',  shape: 'fighter' },
  };
  const BOSSES = {
    warden:      { name: 'THE WARDEN',  color: '#ff5cf0', hp: 1500, r: 50, speed: 42, dmg: 26, spikes: 7,  patterns: ['radial', 'summon', 'aimed'] },
    crusher:     { name: 'CRUSHER',     color: '#ff8c3c', hp: 2300, r: 58, speed: 50, dmg: 30, spikes: 6,  patterns: ['charge', 'radial', 'charge'] },
    hydra:       { name: 'HYDRA',       color: '#5cff8f', hp: 2700, r: 52, speed: 46, dmg: 28, spikes: 9,  patterns: ['aimed', 'summon', 'radial'] },
    titan:       { name: 'TITAN',       color: '#ff3c3c', hp: 3600, r: 64, speed: 38, dmg: 34, spikes: 8,  patterns: ['radial', 'charge', 'summon', 'aimed'] },
    frostwarden: { name: 'FROST WARDEN',color: '#8ce0ff', hp: 3200, r: 54, speed: 40, dmg: 30, spikes: 12, patterns: ['spiral', 'aimed', 'charge'] },
    inferno:     { name: 'PYRACLAST',   color: '#ff7a2c', hp: 4200, r: 60, speed: 44, dmg: 34, spikes: 10, patterns: ['rings', 'radial', 'summon'] },
    voidmaw:     { name: 'VOIDMAW',     color: '#b07cff', hp: 4800, r: 58, speed: 48, dmg: 32, spikes: 5,  patterns: ['spiral', 'spread', 'summon'] },
    nexus:       { name: 'THE NEXUS',   color: '#ffd23c', hp: 6500, r: 70, speed: 38, dmg: 38, spikes: 14, patterns: ['rings', 'spiral', 'spread', 'charge', 'radial'] },
  };

  // ---------------------------------------------------------------------
  //  Game state
  // ---------------------------------------------------------------------
  const STATE = { MENU: 0, PLAYING: 1, LEVELUP: 2, SHOP: 3, GAMEOVER: 4, STORE: 5, HANGAR: 6, PAUSE: 7 };
  let state = STATE.MENU;
  const cam = { x: 0, y: 0 };

  const game = {
    mode: 'campaign',
    round: 0, roundQuota: 0, roundSpawned: 0, intermission: 0, roundBoss: false, bossMaxTotal: 0,
    areaIndex: 0, stageInArea: 1, isBoss: false,
    time: 0, stageGoal: 30, kills: 0, runCoins: 0,
    spawnTimer: 0,
    player: null, boss: null,
    enemies: [], bullets: [], eBullets: [], gems: [], coins: [],
    particles: [], floaters: [], explosions: [],
    missiles: [], beams: [], arcs: [], powerups: [],
    points: 0, fx: { instakill: 0, dblpoints: 0, frenzy: 0 }, perkBuys: {},
    adReviveUsed: false, adDoubleUsed: false, lastEarned: 0, lbRes: null,
    shake: 0, flash: 0, hitstop: 0, combo: 0, comboTimer: 0,
    theme: 'space', palette: PALETTES.space, bgLayers: [],
  };

  // ---------------------------------------------------------------------
  //  Player
  // ---------------------------------------------------------------------
  function makePlayer() {
    const ship = currentShip(), lvl = shipLevel(ship.id), lvlMul = 1 + lvl * 0.05, m = save.meta, pr = save.prestige;
    const pb = prestigeBonus();                                  // CoD prestige rank bonus (+4%/rank)
    const pHp = (1 + pr.php * 0.20) * pb, pDmg = (1 + pr.pdmg * 0.15) * pb;  // pay-to-win + prestige multipliers
    const maxHp = (ship.stats.hp + m.health * 15) * lvlMul * pHp;
    const baseProj = { single: 1, rapid: 1, double: 2, spread: 3 }[ship.weapon] || 1;
    const player = {
      x: 0, y: 0, r: 16, angle: 0, moving: false,
      shipId: ship.id, color: ship.color, weapon: ship.weapon,
      spreadAng: ship.weapon === 'spread' ? 0.30 : (ship.weapon === 'double' ? 0.12 : 0.15),
      maxHp, hp: maxHp,
      speed: 210 * ship.stats.speed * (1 + m.speed * 0.06),
      damage: 10 * ship.stats.damage * lvlMul * (1 + m.damage * 0.12) * pDmg,
      fireRate: 2.2 * ship.stats.fireRate * (1 + lvl * 0.02) * (1 + m.firerate * 0.08),
      fireCd: 0,
      projectiles: baseProj, pierce: 0, bulletSpeed: 460, bulletLife: 0.85,
      pickupRadius: 70 * (1 + m.magnet * 0.18) * (1 + pr.pmag * 0.18),
      regen: 0, crit: 0.02 + pr.pcrit * 0.05, explosive: 0, lifesteal: 0,
      level: 1, xp: 0, xpNext: 5, iframes: 0,
      weapons: [], orbAngle: 0,
      dashCd: 0, dashCdMax: Math.max(1.0, 2.2 - pr.pdash * 0.3), dashTime: 0, dashVx: 0, dashVy: 0,
    };
    applyModules(player);              // equipped add-ons
    player.hp = player.maxHp;          // start full after HP modules
    return player;
  }

  // ---------------------------------------------------------------------
  //  Input
  // ---------------------------------------------------------------------
  const input = { keys: {}, active: false, ox: 0, oy: 0, cx: 0, cy: 0 };
  function unlockAudio() { Sound.init(); Sound.resume(); if (!Sound.isMuted()) Sound.startMusic(); window.removeEventListener('pointerdown', unlockAudio); window.removeEventListener('keydown', unlockAudio); }
  window.addEventListener('pointerdown', unlockAudio); window.addEventListener('keydown', unlockAudio);
  window.addEventListener('keydown', e => { const k = e.key.toLowerCase(); input.keys[k] = true; if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault(); if (k === ' ' || k === 'shift') triggerDash(); });
  window.addEventListener('keyup', e => { input.keys[e.key.toLowerCase()] = false; });
  function pDown(x, y) { input.active = true; input.ox = x; input.oy = y; input.cx = x; input.cy = y; }
  function pMove(x, y) { if (input.active) { input.cx = x; input.cy = y; } }
  function pUp() { input.active = false; }
  canvas.addEventListener('mousedown', e => pDown(e.clientX, e.clientY));
  window.addEventListener('mousemove', e => pMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', pUp);
  canvas.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; pDown(t.clientX, t.clientY); }, { passive: false });
  canvas.addEventListener('touchmove', e => { e.preventDefault(); const t = e.changedTouches[0]; pMove(t.clientX, t.clientY); }, { passive: false });
  canvas.addEventListener('touchend', e => { e.preventDefault(); pUp(); }, { passive: false });
  function getMoveVector() {
    let dx = 0, dy = 0;
    if (input.keys['w'] || input.keys['arrowup']) dy -= 1;
    if (input.keys['s'] || input.keys['arrowdown']) dy += 1;
    if (input.keys['a'] || input.keys['arrowleft']) dx -= 1;
    if (input.keys['d'] || input.keys['arrowright']) dx += 1;
    if (dx || dy) { const l = Math.hypot(dx, dy); return { x: dx / l, y: dy / l }; }
    if (input.active) {
      const jx = input.cx - input.ox, jy = input.cy - input.oy, l = Math.hypot(jx, jy);
      if (l > 8) { const m = Math.min(l, 60) / 60; return { x: (jx / l) * m, y: (jy / l) * m }; }
    }
    return { x: 0, y: 0 };
  }

  // ---------------------------------------------------------------------
  //  FX spawners
  // ---------------------------------------------------------------------
  function spawnParticles(x, y, color, n, spd = 140) {
    for (let i = 0; i < n; i++) { if (game.particles.length > 420) break; const a = Math.random() * TAU, s = rand(spd * 0.3, spd); game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.7), max: 0.7, color, r: rand(2, 4) }); }
  }
  function addFloater(x, y, text, color, size) { if (game.floaters.length > 70) return; game.floaters.push({ x: x + rand(-6, 6), y, vy: -46, life: 0.8, max: 0.8, text, color, size: size || 14 }); }
  function addExplosion(x, y, radius, color) { game.explosions.push({ x, y, r: 6, max: radius, life: 0.32, maxLife: 0.32, color }); }

  // ---------------------------------------------------------------------
  //  Background build + draw
  // ---------------------------------------------------------------------
  function buildArea(theme) {
    game.theme = theme; game.palette = PALETTES[theme];
    game.bgLayers = [];
    const tile = 420;
    const sparse = (theme === 'nebula' || theme === 'void') ? 9 : theme === 'planet' ? 6 : theme === 'core' ? 30 : 22;
    const starCol = theme === 'ice' ? '#dff2ff' : theme === 'inferno' ? '#ffd9b0' : theme === 'core' ? '#fff3c8' : '#cfeaff';
    for (let layer = 0; layer < 3; layer++) {
      const props = [];
      for (let i = 0; i < sparse; i++) props.push({ x: rand(0, tile), y: rand(0, tile), r: 0.6 + layer * 0.8, tw: rand(0, TAU) });
      game.bgLayers.push({ kind: 'star', props, par: 0.2 + layer * 0.18, tile, col: starCol });
    }
    const rockThemes = {
      asteroids: { n: 8, s: [14, 40], par: 0.85, cols: ['#5a4a38', '#43382b'] },
      planet:    { n: 10, s: [10, 34], par: 1.0, cols: ['#13301d', '#0f2718'] },
      ice:       { n: 9, s: [12, 36], par: 0.85, cols: ['#3a6b8c', '#2a536e'] },
      inferno:   { n: 9, s: [12, 34], par: 0.85, cols: ['#5a1e0e', '#7a2a10'] },
    };
    const rt = rockThemes[theme];
    if (rt) {
      const props = [];
      for (let i = 0; i < rt.n; i++) props.push({ x: rand(0, tile), y: rand(0, tile), s: rand(rt.s[0], rt.s[1]), rot: rand(0, TAU), col: rt.cols[Math.random() > 0.5 ? 0 : 1] });
      game.bgLayers.push({ kind: 'rock', props, par: rt.par, tile });
    }
  }

  function drawBackground() {
    const pal = game.palette;
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
    // fog (distant, screen-space)
    const fogPos = [[0.25, 0.3], [0.78, 0.7], [0.55, 0.12]];
    pal.fog.forEach((c, i) => {
      const px = fogPos[i % fogPos.length][0] * W, py = fogPos[i % fogPos.length][1] * H, rad = Math.max(W, H) * 0.5;
      const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });
    // ground/energy grid (planet & core)
    if (game.theme === 'planet' || game.theme === 'core') {
      ctx.strokeStyle = game.theme === 'core' ? 'rgba(255,210,60,0.08)' : 'rgba(92,255,143,0.07)'; ctx.lineWidth = 1;
      const step = 60, ox = tmod(cam.x, step), oy = tmod(cam.y, step);
      ctx.beginPath();
      for (let x = -ox; x < W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = -oy; y < H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
    }
    // tiled layers
    for (const layer of game.bgLayers) {
      const { props, par, tile } = layer;
      const ox = tmod(cam.x * par, tile), oy = tmod(cam.y * par, tile);
      for (let gx = -tile; gx <= W + tile; gx += tile) {
        for (let gy = -tile; gy <= H + tile; gy += tile) {
          for (const pr of props) {
            const x = gx - ox + pr.x, y = gy - oy + pr.y;
            if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
            if (layer.kind === 'star') {
              const tw = 0.5 + 0.5 * Math.sin(bgT * 2 + pr.tw);
              ctx.globalAlpha = (0.25 + par) * tw; ctx.fillStyle = layer.col || '#cfeaff'; ctx.fillRect(x, y, pr.r, pr.r);
            } else {
              ctx.globalAlpha = 0.5; ctx.save(); ctx.translate(x, y); ctx.rotate(pr.rot + bgT * 0.05);
              ctx.fillStyle = pr.col; ctx.beginPath();
              for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, rr = pr.s * (0.7 + 0.3 * Math.sin(k * 2 + pr.x)); ctx[k === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
              ctx.closePath(); ctx.fill(); ctx.restore();
            }
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------
  //  Spawning
  // ---------------------------------------------------------------------
  function diffScale() {
    if (game.mode === 'survival') return 1 + game.round * 0.11;
    return 1 + game.areaIndex * 0.32 + (game.stageInArea - 1) * 0.08;
  }
  function speedScale() { return game.mode === 'survival' ? (1 + game.round * 0.02) : (1 + game.areaIndex * 0.04); }

  function spawnEnemy(type, x, y) {
    const t = ENEMY_TYPES[type], sc = diffScale();
    game.enemies.push({
      type, x, y, r: t.r, hp: t.hp * sc, maxHp: t.hp * sc,
      speed: t.speed * speedScale(), dmg: t.dmg, color: t.color, coin: t.coin, xp: t.xp,
      behavior: t.behavior, shape: t.shape, range: t.range, reload: t.reload, reloadCd: rand(0.5, t.reload || 1),
      boomDmg: t.boomDmg, boomR: t.boomR, splits: t.splits,
      hitFlash: 0, angle: 0, spin: rand(-2, 2), wob: rand(0, TAU), kx: 0, ky: 0,
    });
  }
  function spawnRing(type) {
    const p = game.player, a = rand(0, TAU), d = Math.hypot(W, H) / 2 + 70;
    spawnEnemy(type, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
  }
  function updateSpawning(dt) {
    if (game.mode === 'survival') return updateSurvivalSpawning(dt);
    if (game.isBoss) return;
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      game.spawnTimer = Math.max(0.3, 0.95 - game.areaIndex * 0.05 - game.time * 0.008);
      const pool = currentArea().enemies;
      spawnRing(pool[Math.floor(Math.random() * pool.length)]);
      if (Math.random() < 0.3 + game.areaIndex * 0.05) spawnRing(pool[0]);
    }
  }
  // ----- Survival (Zombies-style rounds) -----
  function pickSurvivalEnemy() {
    const r = game.round, pool = ['grunt', 'grunt', 'fast'];
    if (r >= 3) pool.push('tank', 'splitter');
    if (r >= 5) pool.push('bomber');
    if (r >= 7) pool.push('shooter', 'fast');
    if (r >= 10) pool.push('tank', 'splitter');
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function updateSurvivalSpawning(dt) {
    if (game.roundSpawned < game.roundQuota) {
      game.spawnTimer -= dt;
      if (game.spawnTimer <= 0) {
        game.spawnTimer = Math.max(0.12, 0.7 - game.round * 0.02);
        // spawn 1-2 at a time as rounds climb (horde feel)
        const burst = 1 + (game.round >= 6 ? 1 : 0);
        for (let i = 0; i < burst && game.roundSpawned < game.roundQuota; i++) { spawnRing(pickSurvivalEnemy()); game.roundSpawned++; }
      }
    }
    // round cleared once the whole horde has spawned and the field is empty → Perk Station
    if (game.roundSpawned >= game.roundQuota && game.enemies.length === 0) {
      const p = game.player; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.12);   // breather heal
      if (game.round > save.stats.bestRound) { save.stats.bestRound = game.round; persist(); checkAchievements(); MZ.happyTime(); showBanner('NEW BEST', 'ROUND ' + game.round, '#ffd23c'); }
      missionAdvance('round', game.round);
      Sound.sfx.stage();
      openPerkStation();
    }
  }
  function nextRound() {
    game.round++;
    game.roundSpawned = 0; game.spawnTimer = 0; game.intermission = 0; game.powerups.length = 0;
    game.roundBoss = (game.round % 5 === 0);
    const themeIdx = Math.floor((game.round - 1) / 5) % AREAS.length;
    game.areaIndex = themeIdx;
    buildArea(AREAS[themeIdx].theme);
    if (game.roundBoss) {
      game.roundQuota = 3 + Math.floor(game.round * 0.6);
      const bossCount = 1 + Math.floor(game.round / 15);   // more bosses the deeper you go
      game.bossMaxTotal = 0;
      const p = game.player, d = Math.hypot(W, H) / 2 + 40;
      for (let i = 0; i < bossCount; i++) {
        const ang = (i / bossCount) * TAU + rand(-0.3, 0.3);
        const be = spawnBoss(AREAS[themeIdx].boss, p.x + Math.cos(ang) * d, p.y + Math.sin(ang) * d);
        game.bossMaxTotal += be.maxHp;
      }
      showBanner('ROUND ' + game.round, bossCount > 1 ? '☠ ' + bossCount + ' BOSSES ☠' : '☠ BOSS ☠', '#ff5c5c');
    } else {
      game.roundQuota = Math.floor(5 + game.round * 2.2);
      bossBar.classList.add('hidden');
      showBanner('ROUND ' + game.round, 'SURVIVE THE HORDE', AREAS[themeIdx].accent);
    }
  }

  // ---------------------------------------------------------------------
  //  Boss
  // ---------------------------------------------------------------------
  function spawnBoss(id, ox, oy) {
    const b = BOSSES[id], p = game.player;
    // survival bosses are tuned smaller (kit-based player, no XP leveling); campaign keeps full scaling
    const sc = game.mode === 'survival' ? (0.45 * (1 + game.round * 0.06)) : (1 + game.areaIndex * 0.45);
    // in survival the boss does NOT endlessly summon — its escort spawns once and stays dead
    const patterns = game.mode === 'survival' ? b.patterns.filter(x => x !== 'summon') : b.patterns;
    const ang = rand(0, TAU), d = Math.hypot(W, H) / 2 + 40;
    const e = {
      type: 'boss', boss: true, bossId: id, name: b.name,
      x: ox != null ? ox : p.x + Math.cos(ang) * d, y: oy != null ? oy : p.y + Math.sin(ang) * d,
      r: b.r, hp: b.hp * sc, maxHp: b.hp * sc, speed: b.speed, dmg: b.dmg, color: b.color, spikes: b.spikes || 10,
      coin: 60 + game.areaIndex * 20, xp: 30, behavior: 'boss', shape: 'boss',
      patterns: patterns.length ? patterns : ['radial', 'aimed'], patIndex: 0, patTimer: 2.2, telegraph: 0, dash: 0, dashVx: 0, dashVy: 0,
      hitFlash: 0, angle: 0, wob: 0, kx: 0, ky: 0, spiralPhase: 0,
    };
    game.enemies.push(e); game.boss = e;
    Sound.sfx.boss();
    bossBar.classList.remove('hidden'); bossNameEl.textContent = b.name;
    return e;
  }
  function bossExecute(e, type) {
    const p = game.player, ai = Math.atan2(p.y - e.y, p.x - e.x);
    if (type === 'radial') {
      const n = 16 + game.areaIndex * 2;
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU + e.wob; game.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 180, vy: Math.sin(a) * 180, r: 7, dmg: e.dmg * 0.5, life: 4 }); }
      Sound.sfx.eshoot();
    } else if (type === 'aimed') {
      for (let i = -2; i <= 2; i++) { const a = ai + i * 0.16; game.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 280, vy: Math.sin(a) * 280, r: 7, dmg: e.dmg * 0.5, life: 4 }); }
      Sound.sfx.eshoot();
    } else if (type === 'summon') {
      const pool = currentArea().enemies;
      for (let i = 0; i < 3; i++) spawnEnemy(pool[Math.floor(Math.random() * pool.length)], e.x + rand(-60, 60), e.y + rand(-60, 60));
    } else if (type === 'spiral') {
      // rotating pinwheel — phase advances each cast so successive volleys form a spiral
      e.spiralPhase = (e.spiralPhase || 0) + 0.5;
      const arms = 3;
      for (let i = 0; i < arms; i++) { const a = e.spiralPhase + i * TAU / arms; game.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, r: 7, dmg: e.dmg * 0.5, life: 5 }); }
      Sound.sfx.eshoot();
    } else if (type === 'rings') {
      // concentric expanding rings (different speeds)
      for (const sp of [120, 175, 230]) { const n = 14 + game.areaIndex; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + e.wob * 0.5; game.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 7, dmg: e.dmg * 0.45, life: 5 }); } }
      Sound.sfx.eshoot();
    } else if (type === 'spread') {
      // wide aimed cone
      for (let i = -4; i <= 4; i++) { const a = ai + i * 0.13; game.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, r: 7, dmg: e.dmg * 0.5, life: 4 }); }
      Sound.sfx.eshoot();
    }
  }
  function updateBoss(e, dt) {
    const p = game.player, ai = Math.atan2(p.y - e.y, p.x - e.x);
    e.wob += dt * 1.5;
    if (e.dash > 0) {
      e.dash -= dt; e.x += e.dashVx * dt; e.y += e.dashVy * dt; e.angle = Math.atan2(e.dashVy, e.dashVx);
      return;
    }
    if (e.telegraph > 0) {
      e.telegraph -= dt; e.hitFlash = 0.1; e.angle = ai;
      if (e.telegraph <= 0) { e.dash = 0.55; const sp = 640; e.dashVx = Math.cos(ai) * sp; e.dashVy = Math.sin(ai) * sp; game.shake = 8; }
      return;
    }
    // normal slow follow
    e.x += Math.cos(ai) * e.speed * dt; e.y += Math.sin(ai) * e.speed * dt; e.angle = ai;
    e.patTimer -= dt;
    if (e.patTimer <= 0) {
      const pat = e.patterns[e.patIndex % e.patterns.length]; e.patIndex++;
      e.patTimer = Math.max(1.3, 2.4 - game.areaIndex * 0.1);
      if (pat === 'charge') { e.telegraph = 0.55; Sound.sfx.charge(); }
      else bossExecute(e, pat);
    }
  }

  // ---------------------------------------------------------------------
  //  Combat
  // ---------------------------------------------------------------------
  function nearestEnemy(x, y) { let best = null, bd = Infinity; for (const e of game.enemies) { const d = dist2(x, y, e.x, e.y); if (d < bd) { bd = d; best = e; } } return best; }
  function nearestEnemyWithin(x, y, range) { let best = null, bd = range * range; for (const e of game.enemies) { const d = dist2(x, y, e.x, e.y); if (d < bd) { bd = d; best = e; } } return best; }
  function fire(p) {
    // blaster only locks on within firing range — enemies must close in (bullets travel ~range, scales with bullet speed)
    const range = p.bulletSpeed * p.bulletLife;
    const target = nearestEnemyWithin(p.x, p.y, range); if (!target) return;
    const baseAng = Math.atan2(target.y - p.y, target.x - p.x), n = p.projectiles;
    for (let i = 0; i < n; i++) {
      const ang = baseAng + (i - (n - 1) / 2) * p.spreadAng, isCrit = Math.random() < p.crit;
      const mx = p.x + Math.cos(ang) * (p.r + 4), my = p.y + Math.sin(ang) * (p.r + 4);
      game.bullets.push({ x: mx, y: my, px: mx, py: my, vx: Math.cos(ang) * p.bulletSpeed, vy: Math.sin(ang) * p.bulletSpeed, r: 5, dmg: p.damage * (isCrit ? 2 : 1), pierce: p.pierce, crit: isCrit, explosive: p.explosive, life: p.bulletLife });
    }
    const mx = p.x + Math.cos(baseAng) * p.r, my = p.y + Math.sin(baseAng) * p.r;
    game.particles.push({ x: mx, y: my, vx: Math.cos(baseAng) * 40, vy: Math.sin(baseAng) * 40, life: 0.08, max: 0.08, color: '#eaffff', r: 5 });
    Sound.sfx.shoot();
  }
  function damageEnemy(e, dmg, crit, fromX, fromY, silent) {
    if (game.fx.instakill > 0 && !e.boss) dmg = e.hp;   // Insta-Kill power-up
    e.hp -= dmg; e.hitFlash = 0.09;
    addFloater(e.x, e.y - e.r, Math.round(dmg), crit ? '#ffd23c' : '#ffffff', crit ? 20 : 14);
    if (!e.boss) { const a = Math.atan2(e.y - fromY, e.x - fromX), kb = crit ? 90 : 45; e.kx += Math.cos(a) * kb; e.ky += Math.sin(a) * kb; }
    if (!silent) Sound.sfx.hit();
    if (e.hp <= 0) killEnemy(e);
  }
  function killEnemy(e) {
    if (e.dead) return; e.dead = true; game.kills++;
    game.combo++; game.comboTimer = 2.6;
    save.stats.kills++;
    addPoints(e.boss ? 500 : e.xp * 12 + 8);   // Zombies-style in-match points
    maybeDropPowerup(e);
    missionAdvance('kills', 1);
    if (game.combo > save.stats.bestCombo) save.stats.bestCombo = game.combo;
    if (e.boss) { save.stats.bosses++; missionAdvance('bosses', 1); }
    checkAchievements();
    const p = game.player; if (p && p.lifesteal) p.hp = Math.min(p.maxHp, p.hp + p.lifesteal);
    const isBoss = e.boss;
    spawnParticles(e.x, e.y, e.color, isBoss ? 60 : 12);
    addExplosion(e.x, e.y, isBoss ? 180 : e.r * 2.4, e.color);
    if (isBoss) { game.shake = 24; game.hitstop = 0.16; game.flash = Math.max(game.flash, 0.4); Sound.sfx.bigDeath(); MZ.happyTime(); }
    else Sound.sfx.death();
    if (e.behavior === 'bomber') explode(e.x, e.y, e.boomR, e.boomDmg, true);
    if (e.splits) for (let i = 0; i < 3; i++) spawnEnemy('mini', e.x + rand(-12, 12), e.y + rand(-12, 12));
    // XP gems only drive the campaign level-up system; survival uses kit + perks + boss rewards
    if (game.mode === 'campaign') game.gems.push({ x: e.x, y: e.y, vx: rand(-30, 30), vy: rand(-30, 30), value: e.xp, r: 5 });
    const amount = Math.round(e.coin * (1 + save.meta.luck * 0.10));
    for (let i = 0; i < amount; i++) game.coins.push({ x: e.x + rand(-8, 8), y: e.y + rand(-8, 8), vx: rand(-50, 50), vy: rand(-50, 50), r: 6 });
    if (isBoss) {
      const moreBosses = game.enemies.some(x => x.boss && !x.dead);
      if (!moreBosses) { game.boss = null; bossBar.classList.add('hidden'); }
      if (game.mode === 'campaign') onBossDefeated();
      else openLevelUp(true);   // survival: one FREE upgrade per boss kill
    }
  }
  function explode(x, y, radius, dmg, hurtSelf) {
    addExplosion(x, y, radius, '#ff8c3c'); spawnParticles(x, y, '#ffb13c', 18, 200);
    game.shake = Math.min(game.shake + 8, 18); Sound.sfx.explode();
    const r2 = radius * radius;
    for (const e of game.enemies) { if (e.dead) continue; if (dist2(x, y, e.x, e.y) < r2) damageEnemy(e, dmg, false, x, y, true); }
    const p = game.player; if (hurtSelf && p && p.iframes <= 0 && dmg > 0 && dist2(x, y, p.x, p.y) < r2) hurtPlayer(dmg * 0.6);
  }
  function hurtPlayer(dmg) {
    const p = game.player; if (!p || p.iframes > 0) return;
    p.hp -= dmg; p.iframes = 0.6;
    game.shake = Math.min(game.shake + 7, 16); game.flash = Math.max(game.flash, 0.35);
    spawnParticles(p.x, p.y, '#ff3c5c', 10); Sound.sfx.hurt();
    if (p.hp <= 0) gameOver();
  }
  function gainXp(p, amount) {
    if (game.mode !== 'campaign') return;   // survival has no XP leveling
    p.xp += amount * (1 + save.prestige.pxp * 0.20);   // pay-to-win XP boost
    while (p.xp >= p.xpNext) { p.xp -= p.xpNext; p.level++; p.xpNext = Math.floor(5 + p.level * 3 + p.level * p.level * 0.5); openLevelUp(); }
  }

  // ---------------------------------------------------------------------
  //  WEAPONS  —  independent systems, each levels up for build variety
  // ---------------------------------------------------------------------
  const MAX_WEAPONS = 5;
  const WEAPONS = {
    missiles:  { name: 'Homing Missiles', icon: '🚀', max: 6, color: '#ff8c3c', lvl: l => `Lv ${l}: ${1 + Math.floor(l / 2)} missiles, ${16 + 8 * l} dmg blast` },
    laser:     { name: 'Laser Beam',      icon: '📡', max: 6, color: '#ff3c6e', lvl: l => `Lv ${l}: ${28 + 12 * l} dmg piercing beam` },
    orbs:      { name: 'Orbital Drones',  icon: '🛰️', max: 5, color: '#5cff8f', lvl: l => `Lv ${l}: ${1 + l} drones circle you` },
    lightning: { name: 'Chain Lightning', icon: '⚡', max: 6, color: '#9d9dff', lvl: l => `Lv ${l}: arcs to ${2 + l} foes, ${18 + 9 * l} dmg` },
    nova:      { name: 'Pulse Nova',      icon: '💫', max: 6, color: '#2ff3ff', lvl: l => `Lv ${l}: ${20 + 10 * l} dmg shockwave` },
  };
  const ownedWeapon = (p, t) => p.weapons.find(w => w.type === t);

  function weaponInterval(w) {
    switch (w.type) {
      case 'missiles':  return Math.max(0.6, 1.5 - 0.1 * w.level);
      case 'laser':     return Math.max(1.0, 2.3 - 0.16 * w.level);
      case 'lightning': return Math.max(0.7, 1.7 - 0.13 * w.level);
      case 'nova':      return Math.max(1.2, 2.9 - 0.16 * w.level);
      default:          return 1;
    }
  }
  const weaponFire = {
    missiles(p, w) {
      const count = 1 + Math.floor(w.level / 2), dmg = 16 + 8 * w.level;
      for (let i = 0; i < count; i++) {
        const a = p.angle + rand(-0.9, 0.9);
        game.missiles.push({ x: p.x, y: p.y, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, speed: 330, dmg, r: 5, life: 3.2, target: null });
      }
      Sound.sfx.shoot();
    },
    laser(p, w) {
      const target = nearestEnemy(p.x, p.y); if (!target) return;
      const ang = Math.atan2(target.y - p.y, target.x - p.x), dmg = 28 + 12 * w.level, half = 8 + w.level * 2, len = 1000;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      for (const e of game.enemies) {
        if (e.dead) continue;
        const ex = e.x - p.x, ey = e.y - p.y, t = ex * dx + ey * dy;
        if (t < 0 || t > len) continue;
        if (Math.abs(ex * dy - ey * dx) < half + e.r) damageEnemy(e, dmg, false, p.x, p.y, true);
      }
      game.beams.push({ x: p.x, y: p.y, ang, len, half, life: 0.16, max: 0.16, color: WEAPONS.laser.color });
      Sound.sfx.laser();
    },
    lightning(p, w) {
      let cur = nearestEnemy(p.x, p.y); if (!cur) return;
      const chains = 2 + w.level, dmg = 18 + 9 * w.level, range2 = 230 * 230, seen = new Set(), pts = [[p.x, p.y]];
      let fx = p.x, fy = p.y;
      for (let k = 0; k < chains && cur; k++) {
        damageEnemy(cur, dmg, false, fx, fy, true); seen.add(cur); pts.push([cur.x, cur.y]); fx = cur.x; fy = cur.y;
        let nx = null, nd = range2;
        for (const e of game.enemies) { if (e.dead || seen.has(e)) continue; const d = dist2(fx, fy, e.x, e.y); if (d < nd) { nd = d; nx = e; } }
        cur = nx;
      }
      game.arcs.push({ pts, life: 0.16, max: 0.16, color: WEAPONS.lightning.color });
      Sound.sfx.eshoot();
    },
    nova(p, w) {
      const radius = 88 + 18 * w.level, dmg = 20 + 10 * w.level, r2 = radius * radius;
      for (const e of game.enemies) { if (e.dead) continue; if (dist2(p.x, p.y, e.x, e.y) < r2) damageEnemy(e, dmg, false, p.x, p.y, true); }
      addExplosion(p.x, p.y, radius, WEAPONS.nova.color); spawnParticles(p.x, p.y, WEAPONS.nova.color, 14, 220);
      game.shake = Math.min(game.shake + 5, 14); Sound.sfx.explode();
    },
  };
  function orbInfo(w) { return { count: 1 + w.level, dmg: 7 + 4 * w.level, radius: 50 + w.level * 4, orbR: 9 }; }

  function updateWeapons(p, dt) {
    p.orbAngle += dt * 2.2;
    for (const w of p.weapons) {
      if (w.type === 'orbs') {
        const info = orbInfo(w);
        w.hitT = (w.hitT || 0) - dt;
        if (w.hitT <= 0) {
          w.hitT = 0.12;
          for (let i = 0; i < info.count; i++) {
            const a = p.orbAngle + i * TAU / info.count, ox = p.x + Math.cos(a) * info.radius, oy = p.y + Math.sin(a) * info.radius;
            for (const e of game.enemies) { if (e.dead) continue; const rr = info.orbR + e.r; if (dist2(ox, oy, e.x, e.y) < rr * rr) damageEnemy(e, info.dmg, false, ox, oy, true); }
          }
        }
        continue;
      }
      w.cd -= dt;
      if (w.cd <= 0) { w.cd = weaponInterval(w); weaponFire[w.type](p, w); }
    }
  }

  function updateMissiles(dt) {
    for (const m of game.missiles) {
      if (!m.target || m.target.dead) m.target = nearestEnemy(m.x, m.y);
      if (m.target) {
        const desired = Math.atan2(m.target.y - m.y, m.target.x - m.x), cur = Math.atan2(m.vy, m.vx), na = lerpAngle(cur, desired, Math.min(1, dt * 6));
        m.vx = Math.cos(na) * m.speed; m.vy = Math.sin(na) * m.speed;
      }
      m.px = m.x; m.py = m.y; m.x += m.vx * dt; m.y += m.vy * dt; m.life -= dt;
      if (game.particles.length < 380) game.particles.push({ x: m.x, y: m.y, vx: 0, vy: 0, life: 0.25, max: 0.25, color: '#ffb13c', r: 3 });
      let hit = false;
      for (const e of game.enemies) { if (e.dead) continue; const rr = e.r + m.r; if (dist2(m.x, m.y, e.x, e.y) < rr * rr) { hit = true; break; } }
      if (hit || m.life <= 0) { explode(m.x, m.y, 52, m.dmg); m.dead = true; }
    }
    game.missiles = game.missiles.filter(m => !m.dead);
    for (const b of game.beams) { b.life -= dt; if (b.life <= 0) b.dead = true; }
    game.beams = game.beams.filter(b => !b.dead);
    for (const a of game.arcs) { a.life -= dt; if (a.life <= 0) a.dead = true; }
    game.arcs = game.arcs.filter(a => !a.dead);
  }

  function triggerDash() {
    if (state !== STATE.PLAYING || !game.player) return;
    const p = game.player; if (p.dashCd > 0 || p.dashTime > 0) return;
    const mv = getMoveVector(); let dx, dy;
    if (mv.x || mv.y) { const l = Math.hypot(mv.x, mv.y); dx = mv.x / l; dy = mv.y / l; } else { dx = Math.cos(p.angle); dy = Math.sin(p.angle); }
    p.dashVx = dx * 860; p.dashVy = dy * 860; p.dashTime = 0.18; p.iframes = Math.max(p.iframes, 0.34); p.dashCd = p.dashCdMax || 2.2;
    spawnParticles(p.x, p.y, p.color, 14, 280); game.shake = Math.min(game.shake + 4, 10); Sound.sfx.dash();
  }

  function drawWeapons(p) {
    // orbital drones
    const ow = ownedWeapon(p, 'orbs');
    if (ow) {
      const info = orbInfo(ow);
      for (let i = 0; i < info.count; i++) {
        const a = p.orbAngle + i * TAU / info.count, ox = p.x + Math.cos(a) * info.radius, oy = p.y + Math.sin(a) * info.radius;
        glowCircle(ox, oy, info.orbR, WEAPONS.orbs.color, 12);
        ctx.fillStyle = '#eafff2'; ctx.beginPath(); ctx.arc(ox, oy, info.orbR * 0.4, 0, TAU); ctx.fill();
      }
    }
    // missiles
    for (const m of game.missiles) {
      const ang = Math.atan2(m.vy, m.vx);
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(ang);
      ctx.fillStyle = '#fff2a0'; ctx.shadowColor = '#ff8c3c'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(-m.r, -m.r * 0.7); ctx.lineTo(-m.r - rand(4, 9), 0); ctx.lineTo(-m.r, m.r * 0.7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#dfe6f0'; ctx.beginPath(); ctx.moveTo(m.r * 1.4, 0); ctx.lineTo(-m.r, -m.r); ctx.lineTo(-m.r, m.r); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.restore();
    }
    // laser beams
    for (const b of game.beams) {
      ctx.save(); ctx.globalAlpha = Math.max(0, b.life / b.max); ctx.translate(b.x, b.y); ctx.rotate(b.ang);
      ctx.fillStyle = b.color; ctx.shadowColor = b.color; ctx.shadowBlur = 16;
      ctx.fillRect(0, -b.half, b.len, b.half * 2);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, -b.half * 0.35, b.len, b.half * 0.7);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.restore();
    }
    // lightning arcs
    for (const a of game.arcs) {
      ctx.globalAlpha = Math.max(0, a.life / a.max); ctx.strokeStyle = a.color; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      ctx.shadowColor = a.color; ctx.shadowBlur = 12; ctx.beginPath();
      for (let i = 0; i < a.pts.length; i++) {
        const cx = a.pts[i][0], cy = a.pts[i][1];
        if (i === 0) ctx.moveTo(cx, cy);
        else {
          const px = a.pts[i - 1][0], py = a.pts[i - 1][1], mx = (px + cx) / 2 + rand(-12, 12), my = (py + cy) / 2 + rand(-12, 12);
          ctx.lineTo(mx, my); ctx.lineTo(cx, cy);
        }
      }
      ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------------
  //  POWER-UPS  (Zombies-style drops) + in-match POINTS
  // ---------------------------------------------------------------------
  const POWERUPS = {
    instakill: { icon: '💀', name: 'INSTA-KILL',    color: '#ff3c3c', dur: 10 },
    dblpoints: { icon: '✕2', name: 'DOUBLE POINTS', color: '#ffd23c', dur: 20 },
    frenzy:    { icon: '🔥', name: 'FRENZY',        color: '#ff8c3c', dur: 8 },
    nuke:      { icon: '💣', name: 'NUKE',          color: '#5cff8f', dur: 0 },
    heal:      { icon: '❤️', name: 'MAX HEAL',      color: '#ff5c8f', dur: 0 },
  };
  const POWERUP_ROLL = ['instakill', 'dblpoints', 'dblpoints', 'frenzy', 'nuke', 'heal', 'heal'];
  function maybeDropPowerup(e) {
    let chance = 0.018;
    if (e.type === 'tank' || e.type === 'bomber' || e.type === 'splitter') chance = 0.07;
    if (e.boss) chance = 1;
    if (Math.random() < chance) {
      const type = POWERUP_ROLL[Math.floor(Math.random() * POWERUP_ROLL.length)];
      game.powerups.push({ x: e.x, y: e.y, type, life: 12, bob: rand(0, TAU) });
    }
  }
  function addPoints(n) { game.points += (game.fx.dblpoints > 0 ? 2 : 1) * n; }
  function applyPowerup(type) {
    const p = game.player, def = POWERUPS[type];
    missionAdvance('powerups', 1);
    if (type === 'nuke') {
      let n = 0;
      for (const e of [...game.enemies]) { if (e.dead || e.boss) continue; e.hp = 0; killEnemy(e); n++; }
      addPoints(n * 20); game.flash = Math.max(game.flash, 0.5); game.shake = 18; Sound.sfx.bigDeath();
    } else if (type === 'heal') {
      p.hp = p.maxHp; spawnParticles(p.x, p.y, '#ff5c8f', 24, 200); Sound.sfx.level();
    } else {
      game.fx[type] = def.dur; Sound.sfx.level();
    }
    powerupToast(def);
  }
  function powerupToast(def) {
    const t = document.createElement('div'); t.className = 'toast'; t.style.borderColor = def.color;
    t.innerHTML = `<span class="toast-ic">${def.icon}</span><div><div class="toast-t" style="color:${def.color}">${def.name}!</div></div>`;
    document.getElementById('game-wrap').appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 2000);
  }
  function updatePowerups(dt) {
    const p = game.player, pr2 = p.pickupRadius * p.pickupRadius;
    for (const u of game.powerups) {
      u.life -= dt; u.bob += dt * 4;
      const d = dist2(u.x, u.y, p.x, p.y);
      if (d < pr2) { const a = Math.atan2(p.y - u.y, p.x - u.x); u.x += Math.cos(a) * 200 * dt; u.y += Math.sin(a) * 200 * dt; }
      if (d < (p.r + 16) * (p.r + 16)) { u.dead = true; applyPowerup(u.type); }
      else if (u.life <= 0) u.dead = true;
    }
    game.powerups = game.powerups.filter(u => !u.dead);
    if (game.fx.instakill > 0) game.fx.instakill -= dt;
    if (game.fx.dblpoints > 0) game.fx.dblpoints -= dt;
    if (game.fx.frenzy > 0) game.fx.frenzy -= dt;
  }
  function drawPowerups() {
    for (const u of game.powerups) {
      const def = POWERUPS[u.type], yo = Math.sin(u.bob) * 4, blink = u.life < 3 ? (Math.sin(u.life * 18) > 0 ? 0.3 : 1) : 1;
      ctx.globalAlpha = blink;
      glowCircle(u.x, u.y + yo, 13, def.color, 16);
      ctx.globalAlpha = blink; ctx.fillStyle = '#06121a'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(def.icon, u.x, u.y + yo + 1);
      ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
    }
  }
  function drawFxBar() {
    const active = [];
    if (game.fx.instakill > 0) active.push(['instakill', game.fx.instakill]);
    if (game.fx.dblpoints > 0) active.push(['dblpoints', game.fx.dblpoints]);
    if (game.fx.frenzy > 0) active.push(['frenzy', game.fx.frenzy]);
    if (!active.length) return;
    ctx.textAlign = 'center'; ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
    const y = game.mode === 'survival' ? 96 : 70;
    active.forEach(([type, t], i) => {
      const def = POWERUPS[type], x = W / 2 + (i - (active.length - 1) / 2) * 90;
      ctx.fillStyle = def.color; ctx.shadowColor = def.color; ctx.shadowBlur = 8;
      ctx.fillText(def.icon + ' ' + Math.ceil(t) + 's', x, y); ctx.shadowBlur = 0;
    });
    ctx.textAlign = 'left';
  }

  // ---------------------------------------------------------------------
  //  Update
  // ---------------------------------------------------------------------
  function update(dt) {
    if (state !== STATE.PLAYING) return;
    const p = game.player;
    if (game.hitstop > 0) { game.hitstop -= dt; return; }
    game.time += dt;

    if (game.mode === 'campaign' && !game.isBoss && game.time >= game.stageGoal) { stageClear(); return; }

    const mv = getMoveVector();
    if (p.dashCd > 0) p.dashCd -= dt;
    if (p.dashTime > 0) {
      p.dashTime -= dt; p.moving = true;
      p.x += p.dashVx * dt; p.y += p.dashVy * dt;
      if (game.particles.length < 400) game.particles.push({ x: p.x, y: p.y, vx: 0, vy: 0, life: 0.22, max: 0.22, color: p.color, r: rand(3, 5) });
    } else {
      p.moving = (mv.x !== 0 || mv.y !== 0);
      p.x += mv.x * p.speed * dt; p.y += mv.y * p.speed * dt;
    }

    // camera follow
    cam.x += (p.x - W / 2 - cam.x) * Math.min(1, dt * 8);
    cam.y += (p.y - H / 2 - cam.y) * Math.min(1, dt * 8);

    const aim = nearestEnemy(p.x, p.y);
    if (aim) p.angle = lerpAngle(p.angle, Math.atan2(aim.y - p.y, aim.x - p.x), 0.25);
    if (p.regen) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
    if (p.iframes > 0) p.iframes -= dt;

    if (p.moving && game.particles.length < 400) {
      const ta = Math.atan2(mv.y, mv.x) + Math.PI;
      game.particles.push({ x: p.x + Math.cos(ta) * p.r, y: p.y + Math.sin(ta) * p.r, vx: Math.cos(ta) * 60 + rand(-20, 20), vy: Math.sin(ta) * 60 + rand(-20, 20), life: 0.25, max: 0.25, color: p.color, r: rand(2, 4) });
    }

    const frenzy = game.fx.frenzy > 0 ? 2.2 : 1;   // Frenzy power-up
    p.fireCd -= dt; if (p.fireCd <= 0) { fire(p); p.fireCd = 1 / (p.fireRate * frenzy); }
    updateWeapons(p, dt);
    updatePowerups(dt);
    updateSpawning(dt);
    if (game.comboTimer > 0) { game.comboTimer -= dt; if (game.comboTimer <= 0) game.combo = 0; }

    const farLimit = (Math.hypot(W, H) * 0.75 + 260); const farLimit2 = farLimit * farLimit;
    for (const e of game.enemies) {
      if (e.hitFlash > 0) e.hitFlash -= dt; e.wob += dt * 6;
      if (e.boss) { updateBoss(e, dt); }
      else {
        const ang = Math.atan2(p.y - e.y, p.x - e.x), distToP = Math.hypot(p.x - e.x, p.y - e.y);
        if (e.behavior === 'ranged') {
          const desired = e.range * 0.7; let s = 1;
          if (distToP < desired - 30) s = -0.8; else if (distToP < desired + 30) s = 0;
          e.x += Math.cos(ang) * e.speed * s * dt; e.y += Math.sin(ang) * e.speed * s * dt;
          e.reloadCd -= dt;
          if (e.reloadCd <= 0 && distToP < e.range * 1.2) { e.reloadCd = e.reload; game.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 230, vy: Math.sin(ang) * 230, r: 6, dmg: e.dmg, life: 3 }); Sound.sfx.eshoot(); }
        } else { e.x += Math.cos(ang) * e.speed * dt; e.y += Math.sin(ang) * e.speed * dt; }
        e.angle = ang;
        e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= 0.86; e.ky *= 0.86;
        // relocate stragglers
        if (dist2(e.x, e.y, p.x, p.y) > farLimit2) { const a = rand(0, TAU), d = Math.hypot(W, H) / 2 + 70; e.x = p.x + Math.cos(a) * d; e.y = p.y + Math.sin(a) * d; }
      }
      // contact
      const rr = e.r + p.r;
      if (dist2(e.x, e.y, p.x, p.y) < rr * rr) {
        if (e.behavior === 'bomber') killEnemy(e);
        else if (p.iframes <= 0) hurtPlayer(e.dmg);
      }
    }

    for (const b of game.bullets) {
      b.px = b.x; b.py = b.y; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0 || dist2(b.x, b.y, p.x, p.y) > 1600 * 1600) { b.dead = true; continue; }
      for (const e of game.enemies) {
        if (e.dead) continue; const rr = e.r + b.r;
        if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
          if (b.explosive > 0) explode(b.x, b.y, 60, b.explosive);
          damageEnemy(e, b.dmg, b.crit, b.px, b.py);
          if (b.pierce > 0) b.pierce--; else { b.dead = true; break; }
        }
      }
    }
    for (const eb of game.eBullets) {
      eb.x += eb.vx * dt; eb.y += eb.vy * dt; eb.life -= dt;
      if (eb.life <= 0) { eb.dead = true; continue; }
      const rr = eb.r + p.r;
      if (dist2(eb.x, eb.y, p.x, p.y) < rr * rr) { eb.dead = true; hurtPlayer(eb.dmg); }
    }
    updateMissiles(dt);

    const pr2 = p.pickupRadius * p.pickupRadius;
    for (const g of game.gems) { const d = dist2(g.x, g.y, p.x, p.y); if (d < pr2) { const a = Math.atan2(p.y - g.y, p.x - g.x); g.x += Math.cos(a) * 340 * dt; g.y += Math.sin(a) * 340 * dt; } if (d < (p.r + g.r) * (p.r + g.r)) { g.dead = true; gainXp(p, g.value); } }
    for (const c of game.coins) { const d = dist2(c.x, c.y, p.x, p.y); if (d < pr2) { const a = Math.atan2(p.y - c.y, p.x - c.x); c.x += Math.cos(a) * 340 * dt; c.y += Math.sin(a) * 340 * dt; } if (d < (p.r + c.r) * (p.r + c.r)) { c.dead = true; game.runCoins += 1; Sound.sfx.coin(); } }

    for (const pt of game.particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= 0.92; pt.vy *= 0.92; pt.life -= dt; if (pt.life <= 0) pt.dead = true; }
    for (const f of game.floaters) { f.y += f.vy * dt; f.vy *= 0.9; f.life -= dt; if (f.life <= 0) f.dead = true; }
    for (const ex of game.explosions) { ex.life -= dt; ex.r = ex.max * (1 - ex.life / ex.maxLife); if (ex.life <= 0) ex.dead = true; }

    game.enemies = game.enemies.filter(e => !e.dead);
    game.bullets = game.bullets.filter(b => !b.dead);
    game.eBullets = game.eBullets.filter(b => !b.dead);
    game.gems = game.gems.filter(g => !g.dead);
    game.coins = game.coins.filter(c => !c.dead);
    game.particles = game.particles.filter(pt => !pt.dead);
    game.floaters = game.floaters.filter(f => !f.dead);
    game.explosions = game.explosions.filter(ex => !ex.dead);

    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 40);
    if (game.flash > 0) game.flash = Math.max(0, game.flash - dt * 1.4);
    updateHud();
  }

  // ---------------------------------------------------------------------
  //  Render
  // ---------------------------------------------------------------------
  let bgT = 0;
  function draw(dt) {
    bgT += dt;
    drawBackground();
    let sx = 0, sy = 0;
    if (game.shake > 0) { sx = rand(-game.shake, game.shake); sy = rand(-game.shake, game.shake); }
    ctx.save(); ctx.translate(-cam.x + sx, -cam.y + sy);

    if (game.player) {
      for (const g of game.gems) glowCircle(g.x, g.y, g.r, '#5cff8f', 10);
      for (const c of game.coins) glowCircle(c.x, c.y, c.r, '#ffd23c', 10);
      for (const ex of game.explosions) { ctx.globalAlpha = Math.max(0, ex.life / ex.maxLife); ctx.beginPath(); ctx.arc(ex.x, ex.y, ex.r, 0, TAU); ctx.strokeStyle = ex.color; ctx.lineWidth = 3; ctx.shadowColor = ex.color; ctx.shadowBlur = 18; ctx.stroke(); ctx.shadowBlur = 0; }
      ctx.globalAlpha = 1;
      { const ebCol = game.mode === 'survival' ? '#7cf0d4' : '#ff5c3c'; for (const eb of game.eBullets) glowCircle(eb.x, eb.y, eb.r, ebCol, 12); }
      for (const e of game.enemies) drawEnemy(e);
      for (const b of game.bullets) { ctx.strokeStyle = b.crit ? '#ffffff' : '#2ff3ff'; ctx.lineWidth = b.r * 1.4; ctx.lineCap = 'round'; ctx.shadowColor = b.crit ? '#fff' : '#2ff3ff'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(b.px, b.py); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.shadowBlur = 0; }
      for (const pt of game.particles) { ctx.globalAlpha = Math.max(0, pt.life / pt.max); glowCircle(pt.x, pt.y, pt.r, pt.color, 6); }
      ctx.globalAlpha = 1;
      drawPowerups();
      drawWeapons(game.player);
      drawPlayer(game.player);
      ctx.textAlign = 'center';
      for (const f of game.floaters) { ctx.globalAlpha = Math.max(0, f.life / f.max); ctx.font = `bold ${f.size}px "Trebuchet MS", sans-serif`; ctx.fillStyle = f.color; ctx.shadowColor = '#000'; ctx.shadowBlur = 4; ctx.fillText(f.text, f.x, f.y); }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }
    ctx.restore();

    if (input.active && state === STATE.PLAYING) {
      ctx.globalAlpha = 0.22;
      ctx.beginPath(); ctx.arc(input.ox, input.oy, 50, 0, TAU); ctx.strokeStyle = '#2ff3ff'; ctx.lineWidth = 3; ctx.stroke();
      const jx = input.cx - input.ox, jy = input.cy - input.oy, l = Math.min(Math.hypot(jx, jy), 50), a = Math.atan2(jy, jx);
      ctx.beginPath(); ctx.arc(input.ox + Math.cos(a) * l, input.oy + Math.sin(a) * l, 22, 0, TAU); ctx.fillStyle = '#2ff3ff'; ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (game.player && state === STATE.PLAYING) drawFxBar();
    if (game.flash > 0) { ctx.fillStyle = `rgba(255,40,70,${game.flash * 0.5})`; ctx.fillRect(0, 0, W, H); }
  }

  function glowCircle(x, y, r, color, blur) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = blur || 14; ctx.fill(); ctx.shadowBlur = 0; }

  function drawPlayer(p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    ctx.globalAlpha = p.iframes > 0 ? (0.4 + 0.3 * Math.sin(bgT * 30)) : 1;
    if (p.moving) drawFlames(ART[p.shipId] || ART.scout, p.r, p.color);
    const D = p.r * SHIP_DRAW; ctx.drawImage(shipSprite(p.shipId), -D / 2, -D / 2, D, D);
    ctx.restore(); ctx.globalAlpha = 1;
  }

  function enemyHpBar(e) {
    if (e.maxHp > 40 && !e.boss) { const w = e.r * 2, h = 4; ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(e.x - w / 2, e.y - e.r - 10, w, h); ctx.fillStyle = '#ff5c5c'; ctx.fillRect(e.x - w / 2, e.y - e.r - 10, w * Math.max(0, e.hp / e.maxHp), h); }
  }
  function ghostPath(pts, R) { ctx.beginPath(); for (let i = 0; i < pts.length; i++) ctx[i ? 'lineTo' : 'moveTo'](pts[i][0] * R, pts[i][1] * R); ctx.closePath(); }
  function drawGhostShip(e) {
    const art = EART[e.shape], R = e.r, flick = 0.5 + 0.4 * Math.sin(bgT * 6 + e.wob);
    ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.angle);
    // glowing translucent spectral hull (the apparition)
    ctx.shadowColor = '#5ff0d4'; ctx.shadowBlur = 22;
    ctx.fillStyle = 'rgba(150,244,224,' + (0.28 + 0.26 * flick).toFixed(2) + ')';
    for (const w of art.wings || []) { ghostPath(w, R); ctx.fill(); }
    ghostPath(art.hull, R); ctx.fill();
    // bright wispy edge — the outline of the spectre
    ctx.shadowBlur = 8; ctx.strokeStyle = 'rgba(228,255,250,' + (0.55 + 0.4 * flick).toFixed(2) + ')'; ctx.lineWidth = 1.6;
    ghostPath(art.hull, R); ctx.stroke();
    // glowing soul-light where the cockpit was
    if (art.cockpit) { ctx.shadowColor = '#eafffb'; ctx.shadowBlur = 12; ctx.fillStyle = 'rgba(240,255,252,0.95)'; ctx.beginPath(); ctx.arc(art.cockpit[0] * R, 0, art.cockpit[2] * R * 0.85, 0, TAU); ctx.fill(); }
    ctx.restore(); ctx.shadowBlur = 0;
  }
  function drawEnemy(e) {
    const ghost = game.mode === 'survival' && !e.boss;   // survival = derelict ghost-ship fleet
    // sprite-based ship enemies
    if (EART[e.shape]) {
      if (ghost) {
        drawGhostShip(e);
      } else {
        ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.angle);
        drawFlames(EART[e.shape], e.r, e.color);
        const D = e.r * SHIP_DRAW; ctx.drawImage(enemySprite(e.shape, e.color), -D / 2, -D / 2, D, D);
        ctx.restore();
      }
      if (e.hitFlash > 0) { ctx.save(); ctx.translate(e.x, e.y); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill(); ctx.restore(); }
      enemyHpBar(e); return;
    }
    // procedural alien shapes (boss / turret / mine / blob)
    const col = e.hitFlash > 0 ? '#ffffff' : (ghost ? '#9ff0dc' : e.color);
    ctx.save(); ctx.translate(e.x, e.y);
    if (ghost) ctx.globalAlpha = 0.4 + 0.22 * Math.sin(bgT * 6 + e.wob);
    ctx.shadowColor = col; ctx.shadowBlur = ghost ? 22 : 14; ctx.fillStyle = col; ctx.strokeStyle = col;
    if (e.shape === 'boss') {
      const spikes = e.spikes || 10, pts = spikes * 2;
      // counter-rotating outer ring for menace + per-boss distinct silhouette
      ctx.save(); ctx.rotate(-e.wob * 0.25);
      ctx.globalAlpha = 0.5; ctx.lineWidth = 3; ctx.strokeStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, e.r * 1.18, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1; ctx.restore();
      ctx.rotate(e.wob * 0.4);
      ctx.beginPath();
      for (let i = 0; i < pts; i++) { const rr = i % 2 === 0 ? e.r : e.r * 0.6; const a = (i / pts) * TAU; ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
      ctx.rotate(-e.wob * 0.4);
      ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, e.r * 0.42, 0, TAU); ctx.fill();
      ctx.fillStyle = e.telegraph > 0 ? '#fff' : '#3a0000'; ctx.beginPath(); ctx.arc(Math.cos(e.angle) * e.r * 0.12, Math.sin(e.angle) * e.r * 0.12, e.r * 0.24, 0, TAU); ctx.fill();
    } else if (e.shape === 'turret') {
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#06121a'; ctx.beginPath(); ctx.arc(0, 0, e.r * 0.55, 0, TAU); ctx.fill();
      ctx.fillStyle = col; ctx.save(); ctx.rotate(e.angle); ctx.fillRect(0, -e.r * 0.18, e.r * 1.2, e.r * 0.36); ctx.restore();
    } else if (e.shape === 'mine') {
      const pulse = 1 + 0.12 * Math.sin(e.wob * 2);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.save(); ctx.rotate(a); ctx.fillRect(e.r * 0.7, -e.r * 0.12, e.r * 0.5, e.r * 0.24); ctx.restore(); }
      ctx.beginPath(); ctx.arc(0, 0, e.r * pulse, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(e.wob * 3); ctx.beginPath(); ctx.arc(0, 0, e.r * 0.35, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    } else { // blob
      ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, rr = e.r * (0.85 + 0.15 * Math.sin(e.wob + i)); ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); }
    ctx.restore();
    enemyHpBar(e);
  }

  // ---------------------------------------------------------------------
  //  HUD + DOM refs
  // ---------------------------------------------------------------------
  const hud = document.getElementById('hud');
  const el = id => document.getElementById(id);
  const comboEl = el('combo'), bossBar = el('boss-bar'), bossNameEl = el('boss-name'), bossFill = el('boss-fill'), bannerEl = el('banner');
  function updateHud() {
    const p = game.player;
    if (game.mode === 'survival') {
      el('lbl-stage').textContent = 'ROUND'; el('lbl-time').textContent = 'LEFT'; el('lbl-coins').textContent = 'POINTS';
      el('hud-stage').textContent = game.round;
      el('hud-time').textContent = (game.roundQuota - game.roundSpawned) + game.enemies.length;
      el('hud-coins').textContent = game.points;
    } else {
      el('lbl-stage').textContent = 'STAGE'; el('lbl-time').textContent = 'TIME'; el('lbl-coins').textContent = 'COINS';
      el('hud-stage').textContent = game.isBoss ? 'BOSS' : (game.areaIndex + 1) + '-' + game.stageInArea;
      el('hud-time').textContent = game.isBoss ? '∞' : Math.max(0, Math.ceil(game.stageGoal - game.time));
      el('hud-coins').textContent = game.runCoins;
    }
    el('hud-kills').textContent = game.kills;
    el('hp-fill').style.width = (100 * Math.max(0, p.hp) / p.maxHp) + '%';
    el('hp-text').textContent = Math.max(0, Math.ceil(p.hp)) + ' / ' + Math.round(p.maxHp);
    if (game.mode === 'survival') {
      const cleared = Math.max(0, Math.min(game.roundQuota, game.roundSpawned - game.enemies.length));
      el('xp-fill').style.width = (game.roundQuota ? 100 * cleared / game.roundQuota : 0) + '%';
      el('xp-text').textContent = game.roundBoss ? 'BOSS HORDE' : 'HORDE';
    } else {
      el('xp-fill').style.width = (100 * p.xp / p.xpNext) + '%';
      el('xp-text').textContent = 'LV ' + p.level;
    }
    if (game.combo >= 3) { comboEl.textContent = 'COMBO ×' + game.combo; comboEl.classList.add('show'); } else comboEl.classList.remove('show');
    if (game.boss) {
      const aliveB = game.enemies.filter(x => x.boss);
      const denom = game.mode === 'survival' && game.bossMaxTotal ? game.bossMaxTotal : (game.boss.maxHp || 1);
      const sum = aliveB.reduce((s, b) => s + Math.max(0, b.hp), 0);
      bossFill.style.width = (100 * sum / denom) + '%';
    }
    if (p.dashCd > 0) { dashBtn.classList.add('cooling'); dashBtn.textContent = p.dashCd.toFixed(1); } else { dashBtn.classList.remove('cooling'); dashBtn.textContent = 'DASH'; }
  }
  let bannerTimer = null;
  function showBanner(sub, main, accent) {
    bannerEl.innerHTML = `<div class="b-sub" style="color:${accent || '#2ff3ff'}">${sub}</div><div class="b-main">${main}</div>`;
    bannerEl.classList.add('show');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => bannerEl.classList.remove('show'), 2200);
  }

  // ---------------------------------------------------------------------
  //  Overlays
  // ---------------------------------------------------------------------
  const overlay = document.getElementById('overlay');
  function showOverlay(html) { overlay.innerHTML = html; overlay.classList.remove('hidden'); }
  function hideOverlay() { overlay.classList.add('hidden'); }
  function walletHtml() { return `<div class="wallet"><span class="wallet-item"><span class="coin-ic">●</span> ${save.coins} coins</span><span class="wallet-item"><span class="gem-ic">◆</span> ${save.gems} gems</span></div>`; }

  function showMenu() {
    MZ.gameplayStop();
    state = STATE.MENU; hud.classList.add('hidden'); comboEl.classList.remove('show'); bossBar.classList.add('hidden'); dashBtn.classList.add('hidden'); menuBtn.classList.add('hidden');
    // clear the live scene so only the starfield shows behind the menu
    game.player = null; game.boss = null;
    game.enemies.length = 0; game.bullets.length = 0; game.eBullets.length = 0;
    game.gems.length = 0; game.coins.length = 0; game.particles.length = 0; game.floaters.length = 0; game.explosions.length = 0;
    game.missiles.length = 0; game.beams.length = 0; game.arcs.length = 0;
    refreshMissions();
    const campProg = (save.campaign.area > 0 || save.campaign.stage > 1 || save.campaign.isBoss);
    const adFree = save.adDaily !== todayStr();
    const missionDot = missionsClaimable() ? ' <span class="dot"></span>' : '';
    showOverlay(`
      <div class="title">NEON<br>SURVIVOR</div>
      <div class="subtitle">SURVIVE · UPGRADE · CONQUER</div>
      <div class="panel">
        ${walletHtml()}
        ${accountHtml()}
        <div class="muted">Best Area <b>${save.bestArea}</b> · Best Round <b>${save.stats.bestRound || 0}</b></div>
        <div class="row">
          <button class="btn" id="btn-play" style="flex:1;">${campProg ? `CONTINUE ${save.campaign.area + 1}-${save.campaign.isBoss ? 'BOSS' : save.campaign.stage} ▶` : 'PLAY CAMPAIGN ▶'}</button>
          <button class="btn pink" id="btn-survival" style="flex:1;">🧟 SURVIVAL</button>
        </div>
        ${campProg ? `<button class="btn secondary" id="btn-camp-reset" style="padding:8px;font-size:13px;">↺ Restart Campaign from Area 1</button>` : ''}
        ${canPrestige() ? `<button class="btn gold" id="btn-prestige">⭐ PRESTIGE — reset to Lvl 1 for +4% permanent power</button>` : ''}
        ${dailyAvailable() ? `<button class="btn gold" id="btn-daily">🎁  CLAIM DAILY REWARD</button>` : ''}
        ${adFree ? `<button class="btn gold" id="btn-ad-gems">${MZ.hasAds() ? '📺 WATCH AD' : '🎁 DAILY BONUS'} → ${AD_GEMS} FREE GEMS</button>` : ''}
        <div class="row">
          <button class="btn secondary" id="btn-missions" style="flex:1;">📋 MISSIONS${missionDot}</button>
          <button class="btn secondary" id="btn-challenges" style="flex:1;">🏆 CHALLENGES</button>
        </div>
        <div class="row">
          <button class="btn secondary" id="btn-hangar" style="flex:1;">🚀 HANGAR</button>
          <button class="btn secondary" id="btn-modules" style="flex:1;">🔧 MODULES</button>
        </div>
        <div class="row">
          <button class="btn secondary" id="btn-upgrades" style="flex:1;">⚙ UPGRADES</button>
          <button class="btn secondary" id="btn-leaderboard" style="flex:1;">🏅 RANKS</button>
        </div>
        <button class="btn gold" id="btn-store">◆ STORE</button>
        <div class="store-note">Drag anywhere to fly · auto-fires at the nearest enemy · Space/Dash to dodge. Campaign = warp through worlds &amp; bosses. Survival = endless zombie-style hordes.<br><span style="opacity:0.6">v${VERSION}</span></div>
      </div>`);
    el('btn-play').onclick = () => { Sound.sfx.ui(); startRun(); };
    el('btn-survival').onclick = () => { Sound.sfx.ui(); startSurvival(); };
    const cr = el('btn-camp-reset');
    if (cr) cr.onclick = () => { save.campaign = { area: 0, stage: 1, isBoss: false }; persist(); Sound.sfx.ui(); showMenu(); };
    el('btn-hangar').onclick = () => { Sound.sfx.ui(); showHangar(); };
    el('btn-modules').onclick = () => { Sound.sfx.ui(); showModules(); };
    el('btn-missions').onclick = () => { Sound.sfx.ui(); showChallenges(); };
    el('btn-challenges').onclick = () => { Sound.sfx.ui(); showChallenges(); };
    el('btn-leaderboard').onclick = () => { Sound.sfx.ui(); showLeaderboard(); };
    el('btn-upgrades').onclick = () => { Sound.sfx.ui(); showUpgradeShop(); };
    el('btn-store').onclick = () => { Sound.sfx.ui(); showStore(); };
    const ag = el('btn-ad-gems');
    if (ag) ag.onclick = () => claimAdGems(showMenu);
    const pb = el('btn-prestige');
    if (pb) pb.onclick = () => { const r = doPrestige(); Sound.sfx.area(); if (r) showBanner('PRESTIGE ' + r, '+' + (r * 4) + '% permanent power · +◆50', '#ffd23c'); showMenu(); };
    const db = el('btn-daily');
    if (db) db.onclick = () => {
      const res = claimDaily(); Sound.sfx.coin();
      if (res) showBanner('DAY ' + res.streak + ' STREAK', '+' + rewardText(res.reward), '#ffd23c');
      checkAchievements(); showMenu();
    };
  }
  function accountHtml() {
    const a = save.account, badge = prestigeBadge(), maxed = a.level >= ACCOUNT_MAX;
    const pct = maxed ? 100 : Math.floor(100 * a.xp / acctXpNeeded(a.level));
    return `<div class="acct">
      <div class="acct-row"><span>${badge ? `<span class="acct-badge">${badge}</span> ` : ''}LEVEL ${a.level}${maxed ? ' · MAX' : ''}</span><span class="acct-xp">${maxed ? 'PRESTIGE READY' : a.xp + '/' + acctXpNeeded(a.level) + ' XP'}</span></div>
      <div class="bar acct-bar"><div class="bar-fill" style="width:${pct}%;background:linear-gradient(90deg,#ffd23c,#ff8c3c)"></div></div>
    </div>`;
  }

  // ----- Hangar -----
  function showHangar() {
    state = STATE.HANGAR;
    const cards = SHIPS.map(s => {
      const owned = save.ships.owned.includes(s.id), selected = save.ships.selected === s.id;
      const lvl = shipLevel(s.id), upCost = shipUpCost(s.id), maxed = lvl >= SHIP_MAX_LVL;
      let action;
      if (!owned) action = `<div class="card-cost" style="color:${s.currency === 'gems' ? 'var(--neon-pink)' : 'var(--neon-yellow)'}">${s.currency === 'gems' ? '◆' : '●'} ${s.cost}</div>`;
      else if (selected) action = `<div class="card-cost" style="color:var(--neon-green)">SELECTED</div>`;
      else action = `<div class="card-cost" style="color:var(--neon-cyan)">TAP</div>`;
      // effective stats at the ship's current level (so upgrades are visible)
      const hpE = Math.round(s.stats.hp * (1 + lvl * 0.05));
      const dmgE = (s.stats.damage * (1 + lvl * 0.05)).toFixed(2);
      const rofE = (s.stats.fireRate * (1 + lvl * 0.02)).toFixed(2);
      const up = lvl > 0 ? ' style="color:var(--neon-green)"' : '';
      const stat = `<span${up}>HP ${hpE} · DMG ${dmgE} · ROF ${rofE}</span> · SPD ${s.stats.speed.toFixed(2)}`;
      return `<div class="card ${owned && !selected ? '' : ''}" data-ship="${s.id}">
        <div class="card-icon"><img class="ship-preview" src="${shipSprite(s.id).toDataURL()}" alt=""></div>
        <div class="card-body">
          <div class="card-name">${s.name} ${owned ? `<span class="tag">Lv ${lvl}/${SHIP_MAX_LVL}</span>` : ''}</div>
          <div class="card-desc">${s.desc}</div>
          <div class="card-desc" style="opacity:0.85">${stat}</div>
          ${owned && !maxed ? `<button class="btn gold ship-up" data-up="${s.id}" style="margin:8px 0 0;padding:8px;font-size:13px;">↑ Upgrade → Lv ${lvl + 1} (+HP/DMG/ROF)  ● ${upCost}</button>` : (owned && maxed ? `<div class="card-desc" style="color:var(--neon-green)">★ MAX LEVEL</div>` : '')}
        </div>
        ${action}
      </div>`;
    }).join('');
    showOverlay(`
      <div class="panel">
        <h2 class="heading">🚀 Hangar</h2>
        <div class="muted">Select a ship, unlock new hulls, and upgrade them.</div>
        ${walletHtml()}
        <div class="cards scroll">${cards}</div>
        <button class="btn secondary" id="btn-back" style="margin-top:14px;">‹ Back</button>
      </div>`);
    overlay.querySelectorAll('.card[data-ship]').forEach(card => {
      card.onclick = ev => {
        if (ev.target.classList.contains('ship-up')) return; // handled below
        const s = shipById(card.dataset.ship);
        if (save.ships.owned.includes(s.id)) { save.ships.selected = s.id; persist(); Sound.sfx.ui(); showHangar(); }
        else { // unlock
          if (s.currency === 'gems' ? save.gems >= s.cost : save.coins >= s.cost) {
            if (s.currency === 'gems') save.gems -= s.cost; else save.coins -= s.cost;
            save.ships.owned.push(s.id); save.ships.selected = s.id; persist(); Sound.sfx.coin(); checkAchievements(); showHangar();
          } else flashNote('Not enough ' + s.currency);
        }
      };
    });
    overlay.querySelectorAll('.ship-up').forEach(b => {
      b.onclick = ev => {
        ev.stopPropagation();
        const id = b.dataset.up, cost = shipUpCost(id);
        if (shipLevel(id) >= SHIP_MAX_LVL) return;
        if (save.coins < cost) { flashNote('Not enough coins'); return; }
        save.coins -= cost; save.ships.levels[id] = shipLevel(id) + 1; persist(); Sound.sfx.coin(); showHangar();
      };
    });
    el('btn-back').onclick = () => { Sound.sfx.ui(); showMenu(); };
  }

  // ----- Upgrade shop -----
  function showUpgradeShop(afterStage) {
    state = STATE.SHOP;
    const cards = META_UPGRADES.map(u => {
      const lvl = save.meta[u.key], maxed = lvl >= u.max, cost = metaCost(u), afford = save.coins >= cost;
      return `<div class="card ${maxed ? 'maxed' : (afford ? '' : 'disabled')}" data-key="${u.key}"><div class="card-icon">${u.icon}</div><div class="card-body"><div class="card-name">${u.name} <span class="tag">Lv ${lvl}/${u.max}</span></div><div class="card-desc">${u.desc}</div></div><div class="card-cost">${maxed ? 'MAX' : '● ' + cost}</div></div>`;
    }).join('');
    showOverlay(`
      <div class="panel">
        <h2 class="heading">⚙ Upgrades</h2>
        <div class="muted">Permanent boosts for every ship. Kept forever.</div>
        ${walletHtml()}
        <div class="cards scroll">${cards}</div>
        <button class="btn ${afterStage ? '' : 'secondary'}" id="btn-back" style="margin-top:14px;">${afterStage ? '▶ Continue' : '‹ Back'}</button>
      </div>`);
    overlay.querySelectorAll('.card[data-key]').forEach(card => {
      card.onclick = () => { const u = META_UPGRADES.find(x => x.key === card.dataset.key), cost = metaCost(u); if (save.meta[u.key] >= u.max || save.coins < cost) return; save.coins -= cost; save.meta[u.key]++; persist(); Sound.sfx.coin(); showUpgradeShop(afterStage); };
    });
    el('btn-back').onclick = () => { Sound.sfx.ui(); if (afterStage) advanceStage(); else showMenu(); };
  }

  // ----- Modules / Add-ons -----
  function showModules() {
    state = STATE.SHOP;
    const used = save.modules.equipped.length, max = save.moduleSlots, slotCost = 100 + max * 120, canBuySlot = max < 6;
    const cards = MODULES.map(mo => {
      const owned = ownsModule(mo.id), equipped = isEquipped(mo.id);
      let action;
      if (!owned) action = `<button class="btn ${mo.currency === 'gems' ? 'pink' : 'gold'} mod-buy" data-id="${mo.id}" style="margin:0;padding:8px 12px;font-size:13px;white-space:nowrap;">${mo.currency === 'gems' ? '◆' : '●'} ${mo.cost}</button>`;
      else if (equipped) action = `<button class="btn gold mod-toggle" data-id="${mo.id}" style="margin:0;padding:8px 12px;font-size:13px;">✓ ON</button>`;
      else action = `<button class="btn secondary mod-toggle" data-id="${mo.id}" style="margin:0;padding:8px 12px;font-size:13px;">EQUIP</button>`;
      return `<div class="card" style="${equipped ? 'border-color:var(--neon-yellow)' : ''}"><div class="card-icon">${mo.icon}</div><div class="card-body"><div class="card-name">${mo.name}${owned ? ' <span class="tag">OWNED</span>' : ''}</div><div class="card-desc">${mo.desc}</div></div>${action}</div>`;
    }).join('');
    showOverlay(`
      <div class="panel">
        <h2 class="heading">🔧 Modules</h2>
        <div class="muted">Equip add-ons into your ship — bonuses apply every run. Slots used: <b style="color:var(--neon-yellow)">${used}/${max}</b></div>
        ${walletHtml()}
        ${canBuySlot ? `<button class="btn pink" id="btn-buy-slot" style="margin:4px 0;padding:10px;font-size:14px;">+ Unlock Module Slot (◆ ${slotCost})</button>` : ''}
        <div class="cards scroll">${cards}</div>
        <button class="btn secondary" id="btn-back" style="margin-top:12px;">‹ Back</button>
      </div>`);
    overlay.querySelectorAll('.mod-buy').forEach(b => b.onclick = () => {
      const mo = moduleById(b.dataset.id);
      if (mo.currency === 'gems' ? save.gems < mo.cost : save.coins < mo.cost) { flashNote('Not enough ' + mo.currency); return; }
      if (mo.currency === 'gems') save.gems -= mo.cost; else save.coins -= mo.cost;
      save.modules.owned.push(mo.id); persist(); Sound.sfx.coin(); showModules();
    });
    overlay.querySelectorAll('.mod-toggle').forEach(b => b.onclick = () => {
      const id = b.dataset.id;
      if (isEquipped(id)) save.modules.equipped = save.modules.equipped.filter(x => x !== id);
      else { if (save.modules.equipped.length >= save.moduleSlots) { flashNote('No free slots — unlock more'); return; } save.modules.equipped.push(id); }
      persist(); Sound.sfx.ui(); showModules();
    });
    const bs = el('btn-buy-slot');
    if (bs) bs.onclick = () => { if (save.gems < slotCost) { flashNote('Not enough gems'); return; } save.gems -= slotCost; save.moduleSlots++; persist(); Sound.sfx.coin(); showModules(); };
    el('btn-back').onclick = () => { Sound.sfx.ui(); showMenu(); };
  }

  // ----- Perk Station (Zombies-style, between survival rounds, spend Points) -----
  const PERKS = [
    { id: 'jugg',  icon: '🛡️', name: 'Aegis Plating', desc: '+45 Max HP & heal',  base: 700,  apply: p => { p.maxHp += 45; p.hp = Math.min(p.maxHp, p.hp + 45); } },
    { id: 'speed', icon: '⚡', name: 'Overclock',     desc: '+20% fire rate',     base: 900,  apply: p => { p.fireRate *= 1.20; } },
    { id: 'dtap',  icon: '⚔️', name: 'Hollowpoint',   desc: '+25% damage',        base: 900,  apply: p => { p.damage *= 1.25; } },
    { id: 'stam',  icon: '🚀', name: 'Afterburner',   desc: '+15% move speed',    base: 600,  apply: p => { p.speed *= 1.15; } },
    { id: 'mule',  icon: '🔱', name: 'Twin Mount',    desc: '+1 projectile',      base: 1100, apply: p => { p.projectiles += 1; } },
  ];
  const perkCost = perk => Math.floor(perk.base * Math.pow(1.5, game.perkBuys[perk.id] || 0));
  const BOX_COST = 1200;
  function openPerkStation() {
    state = STATE.SHOP;
    const p = game.player;
    const cards = PERKS.map(perk => {
      const cost = perkCost(perk), bought = game.perkBuys[perk.id] || 0, afford = game.points >= cost;
      return `<div class="card ${afford ? '' : 'disabled'}" data-perk="${perk.id}"><div class="card-icon">${perk.icon}</div><div class="card-body"><div class="card-name">${perk.name} ${bought ? `<span class="tag">×${bought}</span>` : ''}</div><div class="card-desc">${perk.desc}</div></div><div class="card-cost" style="color:var(--neon-cyan)">⦿ ${cost}</div></div>`;
    }).join('');
    const boxAfford = game.points >= BOX_COST;
    showOverlay(`
      <div class="panel">
        <h2 class="heading">⚙ Refit Bay</h2>
        <div class="muted">Round ${game.round} cleared! Spend Points before the next horde.</div>
        <div class="wallet"><span class="wallet-item"><span style="color:var(--neon-cyan)">⦿</span> ${game.points} points</span></div>
        <div class="cards scroll">
          ${cards}
          <div class="card ${boxAfford ? '' : 'disabled'}" data-box="1"><div class="card-icon">📦</div><div class="card-body"><div class="card-name">Salvage Crate</div><div class="card-desc">Random weapon or weapon upgrade</div></div><div class="card-cost" style="color:var(--neon-pink)">⦿ ${BOX_COST}</div></div>
        </div>
        <button class="btn" id="btn-next-round" style="margin-top:12px;">▶ START ROUND ${game.round + 1}</button>
      </div>`);
    overlay.querySelectorAll('.card[data-perk]').forEach(card => {
      card.onclick = () => { const perk = PERKS.find(x => x.id === card.dataset.perk), cost = perkCost(perk); if (game.points < cost) return; game.points -= cost; perk.apply(p); game.perkBuys[perk.id] = (game.perkBuys[perk.id] || 0) + 1; Sound.sfx.coin(); openPerkStation(); };
    });
    const box = overlay.querySelector('.card[data-box]');
    if (box) box.onclick = () => {
      if (game.points < BOX_COST) return;
      game.points -= BOX_COST; Sound.sfx.level();
      const missing = Object.keys(WEAPONS).filter(t => !ownedWeapon(p, t));
      let msg;
      if (missing.length && p.weapons.length < MAX_WEAPONS) { const t = missing[Math.floor(Math.random() * missing.length)]; p.weapons.push({ type: t, level: 1, cd: 0 }); msg = 'NEW · ' + WEAPONS[t].name; }
      else { const up = p.weapons.filter(w => w.level < WEAPONS[w.type].max); if (up.length) { const w = up[Math.floor(Math.random() * up.length)]; w.level++; msg = WEAPONS[w.type].name + ' Lv ' + w.level; } else { p.damage *= 1.1; msg = '+10% Damage'; } }
      showBanner('SALVAGE CRATE', msg, '#ff3ca6'); openPerkStation();
    };
    el('btn-next-round').onclick = () => { Sound.sfx.ui(); nextRound(); hideOverlay(); state = STATE.PLAYING; lastT = performance.now(); MZ.gameplayStart(); };
  }

  // ----- Rewarded placements (revive / double coins / daily gems) -----
  const Ads = (() => {
    // [ADS] Rewarded flow through the Monetize adapter.
    //  * Host with inventory (CrazyGames / Poki / GameDistribution / Capacitor+__nativeAds): await Monetize.showRewarded().
    //    Grant ONLY on === true; on false show "Ad not available right now" and return to the previous screen without granting.
    //  * Host 'web' (itch.io, Newgrounds, own site): there is no ad inventory, so we show an honest "BONUS" card
    //    (no fake countdown) with a Claim button, then grant. Pausing/muting during real ads is handled by onAdStart/onAdEnd.
    let busy = false;
    function panel(badge, badgeStyle, title, label, body) {
      showOverlay(`<div class="panel"><div class="ad-badge" style="${badgeStyle}">${badge}</div><h2 class="heading">${title}</h2><div class="muted">${label}</div>${body}</div>`);
    }
    function showRewarded(label, onComplete, onCancel) {
      if (busy) return; busy = true;
      const fromState = state;
      const back = () => {
        busy = false;
        if (onCancel) onCancel();
        else if (fromState === STATE.GAMEOVER) renderDeath(game.deathShown || 0);
        else showMenu();
      };
      const grant = () => { busy = false; Sound.sfx.coin(); onComplete(); };
      if (!MZ.hasAds()) {
        panel('BONUS', 'background:var(--neon-green)', '🎁 Bonus', label,
          `<div class="big-stat" id="ad-count">★</div><div class="muted" id="ad-sub">Preparing your bonus…</div><div id="ad-actions" style="min-height:62px;"></div>`);
        setTimeout(() => {
          const a = el('ad-actions'); if (!a) { busy = false; return; }   // screen changed underneath us
          const s = el('ad-sub'); if (s) s.textContent = 'Ready to claim.';
          a.innerHTML = `<button class="btn" id="ad-claim" style="margin-top:12px;">✓ Claim Bonus</button>`;
          el('ad-claim').onclick = grant;
        }, 900);
        return;
      }
      panel('AD', '', '📺 Advertisement', label,
        `<div class="big-stat">…</div><div class="muted">Your reward unlocks when the ad finishes.</div>`);
      let settled = false;
      const settle = ok => { if (settled) return; settled = true; clearTimeout(guard); if (ok) grant(); else { back(); flashNote('Ad not available right now'); } };
      const guard = setTimeout(() => settle(false), 90000);   // never leave the player stuck on a blank ad panel
      MZ.rewarded().then(settle, () => settle(false));
    }
    return { showRewarded, get busy() { return busy; } };
  })();
  function claimAdGems(back) {
    Ads.showRewarded('Earn ' + AD_GEMS + ' free gems', () => {
      save.gems += AD_GEMS; save.adDaily = todayStr(); persist(); checkAchievements();
      showBanner(MZ.hasAds() ? 'AD REWARD' : 'DAILY BONUS', '+◆ ' + AD_GEMS + ' gems', '#ffd23c'); back();
    }, back);
  }

  // ----- Store -----
  // Real-money items exist ONLY on the Capacitor (Android) host. Web portals never show them:
  // gems there come from achievements, daily missions, the login streak and the daily rewarded bonus.
  // SKU list + grant semantics are mirrored in meta.json -> "iap" for the native shell.
  const GEM_PACKS = [
    { sku: 'gems_100',  gems: 100,  price: '$0.99',  label: 'Handful' },
    { sku: 'gems_550',  gems: 550,  price: '$4.99',  label: 'Stack',  bonus: '+10%' },
    { sku: 'gems_1200', gems: 1200, price: '$9.99',  label: 'Chest',  bonus: '+20%' },
    { sku: 'gems_2800', gems: 2800, price: '$19.99', label: 'Vault',  bonus: '+40%' },
    { sku: 'gems_8000', gems: 8000, price: '$49.99', label: 'Galaxy', bonus: '+60%' },
  ];
  const SKU_REMOVE_ADS = 'remove_ads', SKU_STARTER = 'starter_pack';
  const STARTER_GRANT = { gems: 300, coins: 2000 };
  const COIN_EXCHANGES = [
    { gems: 25, coins: 1000 }, { gems: 60, coins: 3000 }, { gems: 150, coins: 9000 },
  ];
  const starterOwned = () => save.coinMultiplier > 1 && save.noAds;
  // [IAP] Native bridge contract (implemented by the Android shell; may be absent):
  //   window.__nativeIAP = { ready: boolean, getPrices(): Promise<Record<sku,string>>, buy(sku): Promise<{ ok: boolean, sku: string }>, restore(): Promise<sku[]> }
  const IAP = (() => {
    let prices = {}, pricesLoaded = false, pending = false;
    const bridge = () => window.__nativeIAP || null;
    const available = () => MZ.isNative() && !!bridge() && bridge().ready !== false;
    async function ensurePrices() {              // resolves true exactly once, when live prices first arrive
      const b = bridge(); if (!b || pricesLoaded || typeof b.getPrices !== 'function') return false;
      pricesLoaded = true;
      try { prices = (await b.getPrices()) || {}; return true; } catch (e) { pricesLoaded = false; return false; }
    }
    const priceOf = (sku, fallback) => prices[sku] || fallback;
    const settled = {};                           // sku -> time buy() resolved ok (ignore the bridge's echo event for ~15 s)
    const recentlySettled = sku => Date.now() - (settled[sku] || 0) < 15000;
    function grant(sku, orderId) {                // the ONLY place purchases turn into inventory
      if (orderId) { save.iapOrders = save.iapOrders || []; if (save.iapOrders.includes(orderId)) return false; save.iapOrders.push(orderId); if (save.iapOrders.length > 50) save.iapOrders.shift(); }
      const pk = GEM_PACKS.find(p => p.sku === sku);
      if (pk) save.gems += pk.gems;                                                                      // consumable
      else if (sku === SKU_REMOVE_ADS) save.noAds = true;                                               // non-consumable
      else if (sku === SKU_STARTER) { save.gems += STARTER_GRANT.gems; save.coins += STARTER_GRANT.coins; save.coinMultiplier = 2; save.noAds = true; }  // non-consumable bundle
      else return false;
      persist(); checkAchievements(); return true;
    }
    async function buy(sku) {
      if (pending) return false;
      if (!available()) { flashNote('Store unavailable right now'); return false; }
      pending = true;
      try {
        const r = await bridge().buy(sku);          // [IAP] Google Play Billing via the native shell
        if (r && r.ok === true) { settled[r.sku || sku] = Date.now(); grant(r.sku || sku, r.orderId); Sound.sfx.coin(); flashNote('Purchase complete — thank you!'); return true; }
        if (r && r.pending) flashNote('Payment pending — you will be credited once it completes');
        else flashNote('Purchase cancelled');
      } catch (e) { flashNote('Purchase failed'); }
      finally { pending = false; }
      return false;
    }
    async function restore() {
      if (!available() || typeof bridge().restore !== 'function') return 0;
      let n = 0;
      try {
        const owned = (await bridge().restore()) || [];
        if (owned.includes(SKU_STARTER) && !starterOwned()) { grant(SKU_STARTER); n++; }
        if (owned.includes(SKU_REMOVE_ADS) && !save.noAds) { grant(SKU_REMOVE_ADS); n++; }
      } catch (e) {}
      return n;
    }
    return { available, ensurePrices, priceOf, buy, restore, grant, recentlySettled };
  })();
  // Native shell events (Android bridge; never fired on web):
  //  'neon:back' — hardware back button. preventDefault() when the game handles it, otherwise the app minimises.
  //  'neon:iap'  — { type: 'ready' | 'purchased' | 'consumable-recovered', sku, orderId } for out-of-band completions (pending payments, recovered consumables).
  window.addEventListener('neon:back', e => {
    if (state === STATE.MENU) return;
    e.preventDefault();
    if (state === STATE.PLAYING) openPause();
    else if (state === STATE.PAUSE) { Sound.sfx.ui(); hideOverlay(); state = STATE.PLAYING; lastT = performance.now(); MZ.gameplayStart(); }
    else if (state === STATE.STORE || state === STATE.HANGAR) { Sound.sfx.ui(); showMenu(); }
    // level-up / death / stage-clear / refit-bay overlays need an explicit choice: swallow the back press
  });
  window.addEventListener('neon:iap', e => {
    const d = (e && e.detail) || {};
    if (d.type === 'ready') { if (state === STATE.STORE) showStore(); return; }
    if ((d.type === 'purchased' || d.type === 'consumable-recovered') && d.sku) {
      if (IAP.recentlySettled(d.sku)) return;                               // already granted by the buy() result
      if (IAP.grant(d.sku, d.orderId)) { Sound.sfx.coin(); showBanner('PURCHASE', 'Thank you!', '#ffd23c'); if (state === STATE.STORE) showStore(); }
    }
  });

  function showStore() {
    state = STATE.STORE;
    const native = MZ.isNative(), iapOk = native && IAP.available();
    if (iapOk) IAP.ensurePrices().then(changed => { if (changed && state === STATE.STORE) showStore(); });   // swap in live prices once they arrive
    const money = (sku, fallback) => iapOk ? IAP.priceOf(sku, fallback) : 'N/A';
    const prestigeHtml = PRESTIGE.map(u => {
      const lvl = save.prestige[u.key], maxed = lvl >= u.max, cost = prestigeCost(u), afford = save.gems >= cost;
      return `<div class="card ${maxed ? 'maxed' : (afford ? '' : 'disabled')}" data-prestige="${u.key}"><div class="card-icon">${u.icon}</div><div class="card-body"><div class="card-name">${u.name} <span class="tag">Lv ${lvl}/${u.max}</span></div><div class="card-desc">${u.desc}</div></div><div class="card-cost" style="color:var(--neon-pink)">${maxed ? 'MAX' : '◆ ' + cost}</div></div>`;
    }).join('');
    const exchangeHtml = COIN_EXCHANGES.map((x, i) => `<div class="card ${save.gems >= x.gems ? '' : 'disabled'}" data-exch="${i}"><div class="card-icon">🪙</div><div class="card-body"><div class="card-name">${x.coins.toLocaleString()} Coins</div><div class="card-desc">Convert gems to coins</div></div><div class="card-cost" style="color:var(--neon-pink)">◆ ${x.gems}</div></div>`).join('');
    const adFree = save.adDaily !== todayStr();
    let topHtml, gemsHtml, note;
    if (native) {
      topHtml = `
          <div class="store-head">🌟 FEATURED</div>
          <div class="card ${iapOk || starterOwned() ? '' : 'disabled'}" data-action="starter" style="border-color:var(--neon-yellow)"><div class="card-icon">🎁</div><div class="card-body"><div class="card-name">Starter Pack <span class="tag">BEST VALUE</span></div><div class="card-desc">${STARTER_GRANT.gems} gems + Coin Doubler + Remove Ads + ${STARTER_GRANT.coins.toLocaleString()} coins</div></div><div class="card-cost" style="color:var(--neon-green)">${starterOwned() ? 'OWNED' : money(SKU_STARTER, '$2.99')}</div></div>
          <div class="card ${iapOk || save.noAds ? '' : 'disabled'}" data-action="noads"><div class="card-icon">🚫</div><div class="card-body"><div class="card-name">Remove Ads ${save.noAds ? '<span class="tag">OWNED</span>' : ''}</div><div class="card-desc">No interstitial ads, ever (bonus videos stay optional)</div></div><div class="card-cost" style="color:var(--neon-green)">${save.noAds ? '✓' : money(SKU_REMOVE_ADS, '$1.99')}</div></div>`;
      gemsHtml = `
          <div class="store-head">◆ BUY GEMS</div>
          ${GEM_PACKS.map((pk, i) => `<div class="card ${iapOk ? '' : 'disabled'}" data-pack="${i}"><div class="card-icon">◆</div><div class="card-body"><div class="card-name">${pk.gems.toLocaleString()} Gems <span class="tag">${pk.label}</span>${pk.bonus ? ` <span class="tag" style="background:rgba(92,255,143,0.15);color:var(--neon-green);border-color:rgba(92,255,143,0.3)">${pk.bonus}</span>` : ''}</div><div class="card-desc">Premium currency</div></div><div class="card-cost" style="color:var(--neon-green)">${money(pk.sku, pk.price)}</div></div>`).join('')}
          <button class="btn secondary" id="btn-restore" style="padding:10px;font-size:13px;">↻ Restore Purchases</button>`;
      note = iapOk ? 'Purchases are processed securely by Google Play. Gems are also earned free through achievements, missions and bonus videos.'
                   : 'Connecting to Google Play… purchases are unavailable until the store is ready. Gems are also earned free through achievements and missions.';
    } else {
      topHtml = '';
      gemsHtml = `
          <div class="store-head">◆ EARN GEMS — free, every day</div>
          ${adFree ? `<button class="btn gold" id="btn-store-bonus" style="margin:4px 0 6px;">${MZ.hasAds() ? '📺 WATCH AD' : '🎁 DAILY BONUS'} → ${AD_GEMS} FREE GEMS</button>` : `<div class="card maxed"><div class="card-icon">✓</div><div class="card-body"><div class="card-name">Daily bonus claimed</div><div class="card-desc">Come back tomorrow for ${AD_GEMS} more gems</div></div></div>`}
          <div class="card" data-goto="challenges"><div class="card-icon">🏆</div><div class="card-body"><div class="card-name">Achievements</div><div class="card-desc">19 challenges pay out up to ◆ 570 gems</div></div><div class="card-cost" style="color:var(--neon-cyan)">VIEW</div></div>
          <div class="card" data-goto="challenges"><div class="card-icon">📋</div><div class="card-body"><div class="card-name">Daily Missions</div><div class="card-desc">3 new missions every day · gems + coins</div></div><div class="card-cost" style="color:var(--neon-cyan)">VIEW</div></div>
          <div class="card maxed"><div class="card-icon">🔥</div><div class="card-body"><div class="card-name">Login Streak</div><div class="card-desc">Day 7 of the streak pays ◆ 25 · every 10 account levels pays ◆ 10</div></div></div>`;
      note = 'Gems are earned in-game through achievements, daily missions, your login streak and the daily bonus. Nothing is sold for real money on this platform.';
    }
    showOverlay(`
      <div class="panel">
        <h2 class="heading">◆ Store</h2>
        ${walletHtml()}
        <div class="cards scroll">
          ${topHtml}
          <div class="store-head">💎 POWER UP — permanent, applies every run</div>
          ${prestigeHtml}
          <div class="card" data-action="double"><div class="card-icon">✖️2</div><div class="card-body"><div class="card-name">Coin Doubler ${save.coinMultiplier > 1 ? '<span class="tag">OWNED</span>' : ''}</div><div class="card-desc">Permanently double all coin drops</div></div><div class="card-cost" style="color:var(--neon-pink)">${save.coinMultiplier > 1 ? '✓' : '◆ 300'}</div></div>
          <div class="store-head">🪙 EXCHANGE — gems to coins</div>
          ${exchangeHtml}
          ${gemsHtml}
        </div>
        <button class="btn secondary" id="btn-back" style="margin-top:14px;">‹ Back</button>
        <div class="store-note">${note}</div>
      </div>`);
    // gem-economy items (all hosts)
    overlay.querySelectorAll('.card[data-prestige]').forEach(card => { card.onclick = () => { const u = PRESTIGE.find(x => x.key === card.dataset.prestige); if (save.prestige[u.key] >= u.max) return; const cost = prestigeCost(u); if (save.gems < cost) { flashNote('Not enough gems'); return; } save.gems -= cost; save.prestige[u.key]++; persist(); Sound.sfx.coin(); showStore(); }; });
    overlay.querySelectorAll('.card[data-exch]').forEach(card => { card.onclick = () => { const x = COIN_EXCHANGES[+card.dataset.exch]; if (save.gems < x.gems) { flashNote('Not enough gems'); return; } save.gems -= x.gems; save.coins += x.coins; persist(); Sound.sfx.coin(); checkAchievements(); showStore(); }; });
    const dbl = overlay.querySelector('.card[data-action="double"]');
    if (dbl) dbl.onclick = () => { if (save.coinMultiplier > 1) return; if (save.gems < 300) { flashNote('Not enough gems'); return; } save.gems -= 300; save.coinMultiplier = 2; persist(); Sound.sfx.coin(); showStore(); };
    // web: free-gem sources
    overlay.querySelectorAll('.card[data-goto="challenges"]').forEach(card => { card.onclick = () => { Sound.sfx.ui(); showChallenges(); }; });
    const sb = el('btn-store-bonus');
    if (sb) sb.onclick = () => claimAdGems(showStore);
    // native: real-money items -> native bridge, grant only on ok === true
    overlay.querySelectorAll('.card[data-pack]').forEach(card => { card.onclick = () => { const pk = GEM_PACKS[+card.dataset.pack]; /* [IAP] */ IAP.buy(pk.sku).then(ok => { if (ok && state === STATE.STORE) showStore(); }); }; });
    const na = overlay.querySelector('.card[data-action="noads"]');
    if (na) na.onclick = () => { if (save.noAds) return; /* [IAP] */ IAP.buy(SKU_REMOVE_ADS).then(ok => { if (ok && state === STATE.STORE) showStore(); }); };
    const sp = overlay.querySelector('.card[data-action="starter"]');
    if (sp) sp.onclick = () => { if (starterOwned()) return; /* [IAP] */ IAP.buy(SKU_STARTER).then(ok => { if (ok && state === STATE.STORE) showStore(); }); };
    const rs = el('btn-restore');
    if (rs) rs.onclick = () => { Sound.sfx.ui(); IAP.restore().then(n => { flashNote(n ? 'Restored ' + n + ' purchase' + (n > 1 ? 's' : '') : 'Nothing to restore'); if (n && state === STATE.STORE) showStore(); }); };
    el('btn-back').onclick = () => { Sound.sfx.ui(); showMenu(); };
  }

  // ----- Challenges / profile -----
  function showChallenges() {
    state = STATE.SHOP;
    refreshMissions();
    const s = save.stats;
    const statRows = `<div class="profile">
      <div class="pf"><b>${s.kills || 0}</b><span>kills</span></div>
      <div class="pf"><b>${s.runs || 0}</b><span>runs</span></div>
      <div class="pf"><b>${s.bosses || 0}</b><span>bosses</span></div>
      <div class="pf"><b>${save.bestArea}</b><span>best area</span></div>
      <div class="pf"><b>×${s.bestCombo || 0}</b><span>best combo</span></div>
      <div class="pf"><b>${s.deaths || 0}</b><span>deaths</span></div>
    </div>`;
    const missionCards = save.missions.list.map((m, i) => {
      const done = m.progress >= m.target, pct = Math.min(100, 100 * m.progress / m.target);
      const action = m.claimed ? `<div class="card-cost" style="color:var(--neon-green)">✓</div>` : (done ? `<button class="btn gold mission-claim" data-i="${i}" style="margin:0;padding:8px 12px;font-size:13px;">CLAIM</button>` : `<div class="card-cost">${m.progress}/${m.target}</div>`);
      return `<div class="card ${m.claimed ? 'maxed' : ''}"><div class="card-icon">${m.icon}</div><div class="card-body"><div class="card-name">${m.desc}</div><div class="card-desc">reward +${rewardText(m.reward)}</div><div class="bar" style="height:8px;margin-top:6px;"><div class="bar-fill" style="width:${pct}%;background:linear-gradient(90deg,#ffd23c,#ff8c3c)"></div></div></div>${action}</div>`;
    }).join('');
    const cards = ACHIEVEMENTS.map(a => {
      const done = !!save.achievements[a.id], prog = Math.min(a.get(), a.target), pct = Math.min(100, 100 * prog / a.target);
      return `<div class="card ${done ? 'maxed' : ''}"><div class="card-icon">${a.icon}</div><div class="card-body"><div class="card-name">${a.name} ${done ? '<span class="tag">✓ DONE</span>' : ''}</div><div class="card-desc">${a.desc} · reward +${rewardText(a.reward)}</div><div class="bar" style="height:8px;margin-top:6px;"><div class="bar-fill" style="width:${pct}%;background:linear-gradient(90deg,#2ff3ff,#5cff8f)"></div></div></div><div class="card-cost">${prog}/${a.target}</div></div>`;
    }).join('');
    showOverlay(`
      <div class="panel">
        <h2 class="heading">🏆 Challenges</h2>
        ${statRows}
        <div class="cards scroll">
          <div class="store-head">📋 DAILY MISSIONS — reset at midnight</div>
          ${missionCards}
          <div class="store-head">🏆 ACHIEVEMENTS</div>
          ${cards}
        </div>
        <button class="btn secondary" id="btn-back" style="margin-top:14px;">‹ Back</button>
      </div>`);
    overlay.querySelectorAll('.mission-claim').forEach(b => {
      b.onclick = () => { const m = save.missions.list[+b.dataset.i]; if (m.claimed || m.progress < m.target) return; m.claimed = true; grantReward(m.reward); persist(); Sound.sfx.coin(); showBanner('MISSION COMPLETE', '+' + rewardText(m.reward), '#ffd23c'); showChallenges(); };
    });
    el('btn-back').onclick = () => { Sound.sfx.ui(); showMenu(); };
  }

  // ----- Leaderboards -----
  function recordLeaderboard() {
    if (game.mode === 'survival') {
      const entry = { name: save.name, round: game.round, kills: game.kills, you: true };
      const lb = save.leaderboard.survival; lb.push(entry);
      lb.sort((a, b) => b.round - a.round || (b.kills || 0) - (a.kills || 0));
      save.leaderboard.survival = lb.slice(0, 25); persist();
      const rank = save.leaderboard.survival.indexOf(entry) + 1;
      return rank > 0 ? { rank, total: save.leaderboard.survival.length } : null;
    } else {
      const score = (game.areaIndex + 1) * 1000 + game.stageInArea * 100 + game.kills;
      const entry = { name: save.name, area: game.areaIndex + 1, stage: game.stageInArea, score, you: true };
      const lb = save.leaderboard.campaign; lb.push(entry);
      lb.sort((a, b) => b.score - a.score);
      save.leaderboard.campaign = lb.slice(0, 25); persist();
      const rank = save.leaderboard.campaign.indexOf(entry) + 1;
      return rank > 0 ? { rank, total: save.leaderboard.campaign.length } : null;
    }
  }
  let lbTab = 'survival';
  function showLeaderboard() {
    state = STATE.SHOP;
    const rows = (mode) => {
      const lb = save.leaderboard[mode];
      return lb.slice(0, 15).map((e, i) => {
        const val = mode === 'survival' ? ('Round ' + e.round) : ('Area ' + e.area + '-' + e.stage);
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
        return `<div class="lb-row ${e.you ? 'you' : ''}"><span class="lb-rank">${medal}</span><span class="lb-name">${e.name}${e.you ? ' (you)' : ''}</span><span class="lb-val">${val}</span></div>`;
      }).join('');
    };
    showOverlay(`
      <div class="panel">
        <h2 class="heading">🏅 Leaderboard</h2>
        <div class="row" style="margin-bottom:8px;">
          <button class="btn ${lbTab === 'survival' ? '' : 'secondary'}" id="tab-surv" style="flex:1;padding:10px;">🧟 SURVIVAL</button>
          <button class="btn ${lbTab === 'campaign' ? '' : 'secondary'}" id="tab-camp" style="flex:1;padding:10px;">🌌 CAMPAIGN</button>
        </div>
        <div class="lb scroll">${rows(lbTab)}</div>
        <div class="name-edit">PILOT NAME <input id="name-input" maxlength="10" value="${save.name}"></div>
        <button class="btn secondary" id="btn-back" style="margin-top:10px;">‹ Back</button>
      </div>`);
    el('tab-surv').onclick = () => { lbTab = 'survival'; Sound.sfx.ui(); showLeaderboard(); };
    el('tab-camp').onclick = () => { lbTab = 'campaign'; Sound.sfx.ui(); showLeaderboard(); };
    const ni = el('name-input');
    ni.onchange = () => { const v = ni.value.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 10) || 'PILOT'; save.name = v; persist(); };
    el('btn-back').onclick = () => { Sound.sfx.ui(); showMenu(); };
  }

  function flashNote(msg) { const n = document.createElement('div'); n.textContent = msg; n.style.cssText = 'position:absolute;top:16%;left:50%;transform:translateX(-50%);background:rgba(255,60,92,0.9);padding:8px 16px;border-radius:10px;font-weight:bold;z-index:50;'; overlay.appendChild(n); setTimeout(() => n.remove(), 1200); }

  // ----- Level up -----
  function openLevelUp(isReward) {
    state = STATE.LEVELUP; Sound.sfx.level();
    const p = game.player, choices = [];
    // upgrade owned weapons
    for (const w of p.weapons) { const m = WEAPONS[w.type]; if (w.level < m.max) choices.push({ icon: m.icon, name: m.name + ' ' + (w.level + 1), desc: m.lvl(w.level + 1), accent: m.color, apply: () => { w.level++; if (w.level >= m.max) { save.stats.weaponMax = 1; checkAchievements(); } } }); }
    // acquire new weapons
    if (p.weapons.length < MAX_WEAPONS) for (const t in WEAPONS) { if (!ownedWeapon(p, t)) { const m = WEAPONS[t]; choices.push({ icon: m.icon, name: 'NEW · ' + m.name, desc: m.lvl(1), accent: m.color, apply: () => p.weapons.push({ type: t, level: 1, cd: 0 }) }); } }
    // stat upgrades (always available, no cap)
    for (const u of RUN_UPGRADES) choices.push({ icon: u.icon, name: u.name, desc: u.desc, apply: () => u.apply(p) });
    // shuffle, take 3
    for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = choices[i]; choices[i] = choices[j]; choices[j] = t; }
    const picks = choices.slice(0, 3);
    const cards = picks.map((c, i) => `<div class="card" data-i="${i}"${c.accent ? ` style="border-color:${c.accent}"` : ''}><div class="card-icon">${c.icon}</div><div class="card-body"><div class="card-name"${c.accent ? ` style="color:${c.accent}"` : ''}>${c.name}</div><div class="card-desc">${c.desc}</div></div></div>`).join('');
    const heading = isReward ? '★ BOSS REWARD' : '⬆ Level ' + p.level + '!';
    const sub = isReward ? 'Free upgrade — choose one' : 'Choose an upgrade';
    showOverlay(`<div class="panel"><h2 class="heading" style="${isReward ? 'color:var(--neon-yellow)' : ''}">${heading}</h2><div class="muted">${sub}</div><div class="cards">${cards}</div></div>`);
    overlay.querySelectorAll('.card[data-i]').forEach(card => { card.onclick = () => { picks[+card.dataset.i].apply(); Sound.sfx.ui(); hideOverlay(); state = STATE.PLAYING; lastT = performance.now(); }; });
  }

  // ----- Stage / area flow -----
  function bankCoins() {
    const earned = Math.round(game.runCoins * save.coinMultiplier * (1 + save.prestige.pcoin * 0.25));  // doubler + pay-to-win coin boost
    save.coins += earned; save.stats.coins += earned; game.runCoins = 0;
    if (game.mode === 'campaign' && game.areaIndex + 1 > save.bestArea) save.bestArea = game.areaIndex + 1;
    addAccountXp(earned); missionAdvance('coins', earned);
    persist(); checkAchievements(); return earned;
  }

  function stageClear() {
    state = STATE.SHOP; Sound.sfx.stage(); MZ.gameplayStop();
    const p = game.player; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.2); // reward heal
    const earned = bankCoins();
    const stageScore = game.areaIndex * 100 + game.stageInArea;                 // "new best stage" moment
    if (stageScore > (save.stats.bestStage || 0)) { save.stats.bestStage = stageScore; persist(); MZ.happyTime(); showBanner('NEW BEST', 'STAGE ' + (game.areaIndex + 1) + '-' + game.stageInArea, '#ffd23c'); }
    const nextLabel = game.stageInArea >= currentArea().stages ? 'Boss Fight' : 'Next Stage';
    showOverlay(`
      <div class="panel">
        <h2 class="heading">✔ Stage ${game.areaIndex + 1}-${game.stageInArea} Clear!</h2>
        <div class="muted">Banked <b style="color:var(--neon-yellow)">${earned}</b> coins · healed 20%</div>
        ${walletHtml()}
        <div class="cards">
          <div class="card" id="card-continue"><div class="card-icon">▶</div><div class="card-body"><div class="card-name">${nextLabel}</div><div class="card-desc">${nextLabel === 'Boss Fight' ? 'Defeat the area boss!' : 'Tougher enemies ahead'}</div></div></div>
          <div class="card" id="card-shop"><div class="card-icon">⚙</div><div class="card-body"><div class="card-name">Spend Coins</div><div class="card-desc">Open the upgrade shop</div></div></div>
          <div class="card" id="card-quit"><div class="card-icon">🏠</div><div class="card-body"><div class="card-name">Bank &amp; Quit</div><div class="card-desc">Return to menu (progress saved)</div></div></div>
        </div>
      </div>`);
    el('card-continue').onclick = () => { Sound.sfx.ui(); advanceStage(); };
    el('card-shop').onclick = () => { Sound.sfx.ui(); showUpgradeShop(true); };
    el('card-quit').onclick = () => { Sound.sfx.ui(); showMenu(); };
  }

  function onBossDefeated() {
    state = STATE.SHOP; Sound.sfx.area(); MZ.gameplayStop();
    const earned = bankCoins();
    const cleared = game.areaIndex + 1;
    showOverlay(`
      <div class="panel">
        <h2 class="heading" style="color:var(--neon-green)">★ AREA ${cleared} CLEARED ★</h2>
        <div class="muted">${currentArea().name} conquered! Banked <b style="color:var(--neon-yellow)">${earned}</b> coins.</div>
        ${walletHtml()}
        <div class="cards">
          <div class="card" id="card-continue"><div class="card-icon">🌌</div><div class="card-body"><div class="card-name">Warp to Area ${cleared + 1}</div><div class="card-desc">${AREAS[(game.areaIndex + 1) % AREAS.length].name}</div></div></div>
          <div class="card" id="card-shop"><div class="card-icon">⚙</div><div class="card-body"><div class="card-name">Spend Coins</div><div class="card-desc">Gear up before you warp</div></div></div>
          <div class="card" id="card-quit"><div class="card-icon">🏠</div><div class="card-body"><div class="card-name">Bank &amp; Quit</div><div class="card-desc">Return to menu (progress saved)</div></div></div>
        </div>
      </div>`);
    el('card-continue').onclick = () => { Sound.sfx.ui(); advanceStage(); };
    el('card-shop').onclick = () => { Sound.sfx.ui(); showUpgradeShop(true); };
    el('card-quit').onclick = () => { Sound.sfx.ui(); showMenu(); };
  }

  function advanceStage() {
    if (game.isBoss) { game.areaIndex++; game.stageInArea = 1; game.isBoss = false; }
    else if (game.stageInArea >= currentArea().stages) { game.isBoss = true; }
    else { game.stageInArea++; }
    startStage();
  }

  function reviveNow() {
    const p = game.player; p.hp = p.maxHp; p.iframes = 2;
    game.enemies = game.enemies.filter(e => e.boss); game.eBullets = [];
    if (game.boss) bossBar.classList.remove('hidden');
    hideOverlay(); state = STATE.PLAYING; lastT = performance.now(); MZ.gameplayStart();
  }
  function gameOver() {
    state = STATE.GAMEOVER; MZ.gameplayStop();
    bossBar.classList.add('hidden');
    save.stats.deaths = (save.stats.deaths || 0) + 1;
    game.lastEarned = bankCoins();
    game.lbRes = recordLeaderboard();
    renderDeath(game.lastEarned);
  }
  let leavingDeath = false;
  function renderDeath(shownEarned) {
    game.deathShown = shownEarned; leavingDeath = false;
    const survival = game.mode === 'survival', canRevive = save.gems >= 50, lbRes = game.lbRes, ads = MZ.hasAds();
    const rankLine = lbRes ? `<div class="rank-reveal">🏅 RANKED #${lbRes.rank}<span> on the ${survival ? 'Survival' : 'Campaign'} board</span></div>` : '';
    const progressLine = survival ? `Survived to Round ${game.round} · ${game.kills} kills` : `Reached Area ${game.areaIndex + 1}, Stage ${game.stageInArea} · ${game.kills} kills`;
    const retryLabel = survival ? '↻ New Survival Run' : '↻ Retry Stage ' + (game.areaIndex + 1) + '-' + (game.isBoss ? 'BOSS' : game.stageInArea);
    showOverlay(`
      <div class="panel">
        <h2 class="heading" style="color:var(--neon-pink)">☠ Ship Destroyed</h2>
        <div class="muted">${progressLine}</div>
        ${rankLine}
        <div class="big-stat">+${shownEarned} ●</div>
        <div class="muted" style="margin-top:4px;">coins banked${survival ? ' · best round ' + save.stats.bestRound : ''}</div>
        ${walletHtml()}
        <div style="margin-top:10px;">
          ${!game.adReviveUsed ? `<button class="btn pink" id="btn-ad-revive">${ads ? '📺 Revive — FREE (watch ad)' : '🎁 Revive — FREE bonus'}</button>` : ''}
          ${(!game.adDoubleUsed && game.lastEarned > 0) ? `<button class="btn gold" id="btn-ad-double">${ads ? '📺' : '🎁'} Double Coins (+${game.lastEarned})</button>` : ''}
          ${canRevive ? `<button class="btn secondary" id="btn-revive">◆ Revive (50 gems)</button>` : ''}
          <button class="btn secondary" id="btn-lb" style="margin-top:4px;">🏅 Leaderboard</button>
          <button class="btn" id="btn-retry">${retryLabel}</button>
          <button class="btn secondary" id="btn-death-menu">🏠 Menu</button>
        </div>
      </div>`);
    const backToDeath = () => { state = STATE.GAMEOVER; renderDeath(shownEarned); };
    const ar = el('btn-ad-revive');
    if (ar) ar.onclick = () => { if (leavingDeath) return; Ads.showRewarded(ads ? 'Watch to revive your ship' : 'Revive your ship and keep going', () => { game.adReviveUsed = true; reviveNow(); }, backToDeath); };
    const ad = el('btn-ad-double');
    if (ad) ad.onclick = () => { if (leavingDeath) return; Ads.showRewarded(ads ? 'Watch to double your coins' : 'Double the coins you just banked', () => { save.coins += game.lastEarned; save.stats.coins += game.lastEarned; game.adDoubleUsed = true; persist(); state = STATE.GAMEOVER; renderDeath(shownEarned + game.lastEarned); }, backToDeath); };
    if (canRevive) el('btn-revive').onclick = () => { if (leavingDeath) return; save.gems -= 50; persist(); reviveNow(); };
    el('btn-lb').onclick = () => { if (leavingDeath) return; Sound.sfx.ui(); lbTab = survival ? 'survival' : 'campaign'; showLeaderboard(); };
    // Leaving the death screen is the ONE interstitial placement: the player has seen their stats and had the revive offer.
    // Never at run start, never during the revive decision. Monetize rate-limits it (≥2.5 min apart) and no-ops on 'web'.
    const leave = next => {
      if (leavingDeath) return; leavingDeath = true; Sound.sfx.ui();
      overlay.querySelectorAll('button').forEach(b => { b.disabled = true; b.style.opacity = '0.6'; });
      MZ.interstitial().then(() => { leavingDeath = false; next(); }, () => { leavingDeath = false; next(); });
    };
    el('btn-retry').onclick = () => leave(() => { if (survival) startSurvival(); else { game.player = makePlayer(); startStage(); } });   // retry the exact stage (keeps level progress)
    el('btn-death-menu').onclick = () => leave(showMenu);   // (was id="btn-menu", which collided with the in-game ☰ button and never fired)
  }

  // ----- Run/stage setup -----
  function grantHeadStart() {
    const heads = save.prestige.pstart, types = Object.keys(WEAPONS);   // pay-to-win head start weapons
    for (let i = 0; i < heads && i < types.length; i++) game.player.weapons.push({ type: types[i], level: 1, cd: 0 });
  }
  function resetField() {
    game.enemies.length = 0; game.bullets.length = 0; game.eBullets.length = 0;
    game.gems.length = 0; game.coins.length = 0; game.particles.length = 0; game.floaters.length = 0; game.explosions.length = 0;
    game.missiles.length = 0; game.beams.length = 0; game.arcs.length = 0; game.powerups.length = 0;
    game.points = 0; game.fx.instakill = 0; game.fx.dblpoints = 0; game.fx.frenzy = 0; game.perkBuys = {};
    game.boss = null; game.spawnTimer = 0; game.combo = 0; game.comboTimer = 0;
    game.shake = 0; game.flash = 0; game.hitstop = 0; game.time = 0;
    const p = game.player; p.x = 0; p.y = 0; p.fireCd = 0; p.dashTime = 0; p.dashCd = 0; cam.x = -W / 2; cam.y = -H / 2;
  }
  function startRun() {
    game.mode = 'campaign';
    // resume from saved checkpoint so campaign progress isn't lost on death
    game.areaIndex = save.campaign.area || 0; game.stageInArea = save.campaign.stage || 1; game.isBoss = !!save.campaign.isBoss;
    game.runCoins = 0; game.player = makePlayer();
    save.stats.runs = (save.stats.runs || 0) + 1; missionAdvance("runs", 1); game.adReviveUsed = false; game.adDoubleUsed = false;
    grantHeadStart();
    startStage();
  }
  function startStage() {
    const area = currentArea();
    if (game.mode === 'campaign') { save.campaign = { area: game.areaIndex, stage: game.stageInArea, isBoss: game.isBoss }; missionAdvance('area', game.areaIndex + 1); persist(); }
    resetField();
    buildArea(area.theme);
    if (game.isBoss) { spawnBoss(area.boss); showBanner('BOSS', BOSSES[area.boss].name, '#ff5c5c'); }
    else { game.stageGoal = 24 + game.stageInArea * 3 + game.areaIndex * 2; bossBar.classList.add('hidden'); if (game.stageInArea === 1) showBanner('AREA ' + (game.areaIndex + 1), area.name, area.accent); }
    hideOverlay(); hud.classList.remove('hidden'); dashBtn.classList.remove('hidden'); menuBtn.classList.remove('hidden'); updateHud();
    state = STATE.PLAYING; lastT = performance.now(); MZ.gameplayStart();
  }
  function startSurvival() {
    game.mode = 'survival';
    game.runCoins = 0; game.player = makePlayer();
    save.stats.runs = (save.stats.runs || 0) + 1; missionAdvance("runs", 1); game.adReviveUsed = false; game.adDoubleUsed = false;
    grantHeadStart();
    game.round = 0; game.roundSpawned = 0; game.roundQuota = 0; game.intermission = 0; game.roundBoss = false;
    resetField();
    hideOverlay(); hud.classList.remove('hidden'); dashBtn.classList.remove('hidden'); menuBtn.classList.remove('hidden');
    state = STATE.PLAYING; lastT = performance.now(); MZ.gameplayStart();
    nextRound();          // spawns round 1
    updateHud();
  }

  // ----- In-game pause menu (bottom-left button) -----
  const menuBtn = el('btn-menu');
  function toggleSound() {
    save.muted = !save.muted; persist(); Sound.init(); Sound.setMuted(save.muted);
    if (!save.muted) { Sound.resume(); Sound.startMusic(); Sound.sfx.ui(); }
  }
  function openPause() {
    if (state !== STATE.PLAYING) return;
    state = STATE.PAUSE; MZ.gameplayStop();
    input.active = false; input.keys = {};        // drop held keys/touches so nothing is "stuck" when we resume
    showOverlay(`
      <div class="panel">
        <h2 class="heading">⏸ Paused</h2>
        <div class="toggle-row"><span>🔊 Sound</span><button class="btn ${save.muted ? 'secondary' : ''}" id="pz-sound" style="width:auto;margin:0;padding:8px 18px;">${save.muted ? 'OFF' : 'ON'}</button></div>
        <button class="btn" id="pz-resume">▶ Resume</button>
        <button class="btn secondary" id="pz-menu">🏠 Main Menu</button>
        ${(MZ.isNative() && window.__nativeAds && window.__nativeAds.privacyOptionsRequired) ? `<button class="btn secondary" id="pz-privacy" style="padding:8px;font-size:13px;">🔒 Privacy options</button>` : ''}
        <div class="store-note">Quitting to the menu banks your coins. Campaign keeps your level progress.</div>
      </div>`);
    el('pz-sound').onclick = () => { toggleSound(); openPause(); };
    const pp = el('pz-privacy');   // UMP consent entry point (EEA) — Android only
    if (pp) pp.onclick = () => { try { window.__nativeAds.showPrivacyOptions(); } catch (e) {} };
    el('pz-resume').onclick = () => { Sound.sfx.ui(); hideOverlay(); state = STATE.PLAYING; lastT = performance.now(); MZ.gameplayStart(); };
    el('pz-menu').onclick = () => { Sound.sfx.ui(); bankCoins(); showMenu(); };
  }
  menuBtn.addEventListener('click', e => { e.preventDefault(); Sound.sfx.ui(); openPause(); });
  // Tab hidden / app backgrounded mid-run -> pause menu (portal requirement). Skipped while an ad owns the screen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === STATE.PLAYING && !(window.Monetize && window.Monetize.inAd)) openPause();
  });

  // ----- Dash button -----
  const dashBtn = el('btn-dash');
  dashBtn.addEventListener('touchstart', e => { e.preventDefault(); triggerDash(); }, { passive: false });
  dashBtn.addEventListener('mousedown', e => { e.preventDefault(); triggerDash(); });

  // ----- Loop -----
  let lastT = performance.now();
  function loop(now) {
    let dt = (now - lastT) / 1000; lastT = now; if (dt > 0.05) dt = 0.05;
    update(dt); draw(dt); requestAnimationFrame(loop);
  }

  // ----- Boot -----
  resize();
  buildArea('space');
  showMenu();
  requestAnimationFrame(loop);
  // Monetize adapter: init in the background (portal SDKs can take a few seconds) — the menu is already interactive.
  if (window.Monetize) {
    try {
      window.Monetize.onAdStart(onAdStart);
      window.Monetize.onAdEnd(onAdEnd);
      window.Monetize.init({ gameId: 'neon-survivor', gdGameId: GD_GAME_ID, fallbackRewarded: 'grant' })
        .then(() => { try { window.Monetize.loadingFinished(); } catch (e) {} })
        .catch(() => {});
    } catch (e) {}
  }
  // Debug / automation handles (used by test/playtest.mjs and marketing/shot.html; harmless in production).
  window.__neon = {
    game, save, persist, AREAS, BOSSES, WEAPONS, SHIPS, ART, STATE, VERSION,
    startSurvival, startRun, startStage, showMenu, showStore, showHangar, showChallenges, openPause, gameOver, reviveNow, spawnBoss, spawnEnemy, spawnRing, hurtPlayer, showBanner,
    Ads, MZ, IAP, get state() { return state; },
  };
})();
