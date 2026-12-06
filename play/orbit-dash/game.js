/* Orbit Dash — one-touch orbital dodger. Vanilla JS + Canvas, zero deps.
 * Part 1: boot, RNG, save, geometry, run state, pattern sequencer, fixed-step physics. */
(function () {
  'use strict';
  var D = window.OrbitData, BEAT = D.BEAT, TAU = Math.PI * 2;
  var SAVE_KEY = 'orbit-dash_save_v1';
  var qs = new URLSearchParams(location.search);
  var DEMO = qs.get('demo') || '';
  var HAS_MONETIZE = !!window.Monetize;
  var M = window.Monetize || { init: function () { return Promise.resolve('web'); }, loadingFinished: function () {}, gameplayStart: function () {}, gameplayStop: function () {}, happyTime: function () {}, showInterstitial: function () { return Promise.resolve(false); }, showRewarded: function () { return Promise.resolve(true); }, onAdStart: function () {}, onAdEnd: function () {}, track: function () {}, host: 'web' };

  // ---------------------------------------------------------------- utils
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function mulberry(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hashStr(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  var rng = qs.get('seed') ? mulberry(hashStr(qs.get('seed'))) : Math.random;
  function rnd(a, b) { return a + rng() * (b - a); }
  function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }
  function todayStr(offsetDays) { var d = new Date(); if (offsetDays) d.setDate(d.getDate() + offsetDays); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function $(id) { return document.getElementById(id); }
  function show(id) { var el = $(id); if (el) el.classList.remove('hidden'); }
  function hide(id) { var el = $(id); if (el) el.classList.add('hidden'); }
  function on(id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); }

  // ---------------------------------------------------------------- save
  function defaultSave() {
    return {
      v: 1, coins: 0, best: 0, ship: 'dart', trail: 'spark', sfx: true, music: true, boost: 0,
      stats: { runs: 0, dodged: 0, coinsTotal: 0, flips: 0, revives: 0, near: 0, gems: 0, bestStreak: 0, owned: 2, time: 0 },
      ach: {}, ships: ['dart'], trails: ['spark'], trials: {},
      streak: { count: 0, last: '', bonusDay: '' },
      missions: { date: '', list: [], day: {}, seen: '' },
      wheel: { last: '' },
    };
  }
  function loadSave() {
    var base = defaultSave();
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return base;
      // merge with type guards so a corrupt/partial save never crashes the game
      var out = base;
      ['coins', 'best', 'boost'].forEach(function (k) { if (typeof s[k] === 'number' && isFinite(s[k])) out[k] = Math.max(0, Math.floor(s[k])); });
      ['ship', 'trail'].forEach(function (k) { if (typeof s[k] === 'string') out[k] = s[k]; });
      ['sfx', 'music'].forEach(function (k) { if (typeof s[k] === 'boolean') out[k] = s[k]; });
      if (s.stats && typeof s.stats === 'object') Object.keys(out.stats).forEach(function (k) { if (typeof s.stats[k] === 'number' && isFinite(s.stats[k])) out.stats[k] = s.stats[k]; });
      if (s.ach && typeof s.ach === 'object') out.ach = s.ach;
      if (Array.isArray(s.ships)) out.ships = s.ships.filter(function (x) { return typeof x === 'string'; }); if (out.ships.indexOf('dart') < 0) out.ships.push('dart');
      if (Array.isArray(s.trails)) out.trails = s.trails.filter(function (x) { return typeof x === 'string'; }); if (out.trails.indexOf('spark') < 0) out.trails.push('spark');
      if (s.trials && typeof s.trials === 'object') out.trials = s.trials;
      if (s.streak && typeof s.streak === 'object') { out.streak.count = typeof s.streak.count === 'number' ? s.streak.count : 0; out.streak.last = typeof s.streak.last === 'string' ? s.streak.last : ''; out.streak.bonusDay = typeof s.streak.bonusDay === 'string' ? s.streak.bonusDay : ''; }
      if (s.missions && typeof s.missions === 'object') { out.missions.date = typeof s.missions.date === 'string' ? s.missions.date : ''; out.missions.list = Array.isArray(s.missions.list) ? s.missions.list : []; out.missions.day = (s.missions.day && typeof s.missions.day === 'object') ? s.missions.day : {}; out.missions.seen = typeof s.missions.seen === 'string' ? s.missions.seen : ''; }
      if (s.wheel && typeof s.wheel === 'object' && typeof s.wheel.last === 'string') out.wheel.last = s.wheel.last;
      return out;
    } catch (e) { return base; }
  }
  var save = loadSave();
  var saveTimer = 0;
  function persist() { if (DEMO) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  function persistSoon() { if (saveTimer) return; saveTimer = setTimeout(function () { saveTimer = 0; persist(); }, 250); }

  // ---------------------------------------------------------------- canvas + geometry
  var canvas = $('game'), ctx = canvas.getContext('2d', { alpha: false });
  var W = 0, H = 0, DPR = 1, CX = 0, CY = 0, R_OUT = 170, R_IN = 110, R_MID = 140, LANE_GAP = 60, S = 1;
  var LANE_R = [R_IN, R_OUT];
  var HZ_HALF, SHIP_R, HIT_DIST, NEAR_DIST;
  var starLayer = null;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    CX = W / 2;
    var portrait = H > W;
    R_OUT = clamp(Math.min(W * 0.40, H * (portrait ? 0.30 : 0.34)), 96, 300);
    CY = portrait ? H * 0.52 : H * 0.5;
    R_IN = R_OUT * 0.64; R_MID = (R_IN + R_OUT) / 2; LANE_GAP = R_OUT - R_IN;
    LANE_R = [R_IN, R_OUT];
    S = R_OUT / 170;
    HZ_HALF = 15 * S; SHIP_R = 10 * S; HIT_DIST = HZ_HALF + SHIP_R * 0.6; NEAR_DIST = HIT_DIST + 13 * S;
    buildStars();
  }
  function buildStars() {
    var size = Math.ceil(Math.hypot(W, H)) + 40;
    starLayer = document.createElement('canvas'); starLayer.width = size; starLayer.height = size;
    var c = starLayer.getContext('2d'); var r = mulberry(1337);
    for (var i = 0; i < 160; i++) {
      var x = r() * size, y = r() * size, rad = r() * 1.6 + 0.3, a = r() * 0.6 + 0.2;
      c.fillStyle = 'rgba(' + (r() < 0.2 ? '60,240,255' : r() < 0.3 ? '255,60,166' : '220,230,255') + ',' + a.toFixed(2) + ')';
      c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill();
    }
  }

  // ---------------------------------------------------------------- run state
  var G = {
    mode: 'boot', t: 0, real: 0, timeScale: 1,
    ship: { a: -Math.PI / 2, lane: 1, r: 0, fromR: 0, toR: 0, flipT: 1, inv: 0 },
    omega: 2, head: 0, hazards: [], passed: 0, score: 0, combo: 0, comboTimer: 0, mult: 1,
    run: { score: 0, coins: 0, near: 0, flips: 0, maxMult: 1, gems: 0, time: 0, dodged: 0 },
    revived: false, revivedOnce: false, bestAtStart: 0, newBest: false, bannerT: 0, bannerText: '',
    shake: 0, flash: 0, flashColor: '#fff', deathT: 0, trail: [], particles: [], floaters: [], lastPatterns: [],
    coinsDoubled: false, autopilot: false, demoLock: false, boostActive: false, pausedByAd: false, pausedByHidden: false,
    idle: 0,
  };
  var LEAD = TAU * 0.8;

  function difficulty() { return clamp(G.passed / 140, 0, 1); }
  function tierFor(d) { return d < 0.14 ? 1 : d < 0.33 ? 2 : d < 0.55 ? 3 : d < 0.8 ? 4 : 5; }
  function omegaFor(d) { var base = lerp(1.85, 3.35, Math.pow(d, 0.85)); var over = clamp((G.passed - 140) / 300, 0, 1) * 0.35; return base + over; }

  function resetRun() {
    G.t = 0; G.timeScale = 1; G.hazards.length = 0; G.passed = 0; G.score = 0; G.combo = 0; G.comboTimer = 0; G.mult = 1;
    G.run = { score: 0, coins: 0, near: 0, flips: 0, maxMult: 1, gems: 0, time: 0, dodged: 0 };
    G.revived = false; G.revivedOnce = false; G.newBest = false; G.bannerT = 0; G.coinsDoubled = false; G.deathT = 0;
    G.ship.a = -Math.PI / 2; G.ship.lane = 1; G.ship.r = R_OUT; G.ship.fromR = R_OUT; G.ship.toR = R_OUT; G.ship.flipT = 1; G.ship.inv = 0;
    G.omega = omegaFor(0); G.head = G.ship.a + 3.2; G.trail.length = 0; G.particles.length = 0; G.floaters.length = 0; G.lastPatterns.length = 0; G.patternsSpawned = 0;
    G.bestAtStart = save.best;
    G.boostActive = save.boost > 0;
  }

  // ---------------------------------------------------------------- hazards + sequencer
  function mkHazard(type, a0, len, lane, opts) {
    opts = opts || {};
    var h = { type: type, a0: a0, a1: a0 + len, lane: lane, t0: G.t, alpha: 0, passed: false, dead: false, minClear: 1e9, tracked: false, state: 'idle', fireT: 0 };
    if (type === 'swing') { h.period = opts.period || 1.5; h.phase = (opts.phase != null ? opts.phase : rng()) * TAU; h.r = swingR(h, G.t); h.locked = swingLocked(h.r); h.spin = 0; }
    else if (type === 'coin' || type === 'gem') { h.r = LANE_R[lane]; h.bob = rng() * TAU; }
    else h.r = LANE_R[lane];
    return h;
  }
  // Spacing scale: pattern positions (not hazard lengths) stretch with ship speed so tap windows stay human-sized
  // (~110-150 ms) while the ramp still feels faster. k = (omega / omega0) ^ 0.45.
  function spacingScale() { return Math.pow(omegaFor(difficulty()) / 1.85, 0.45); }
  function placePattern(p, mirror, head, k) {
    for (var i = 0; i < p.items.length; i++) {
      var it = p.items[i], type = it[0], at = it[1], lane = it[2], len = it[3] || 0, opts = it[4] || {};
      if (lane === 0 || lane === 1) { if (mirror) lane = 1 - lane; }
      var a0 = head + at * BEAT * k;
      if (type === 'coins') { for (var c = 0; c < (opts.n || 3); c++) G.hazards.push(mkHazard('coin', a0 + c * (opts.gap || 0.6) * BEAT * k, 0, lane, opts)); }
      else if (type === 'coin' || type === 'gem') G.hazards.push(mkHazard(type, a0, 0, lane, opts));
      else if (type === 'swing') G.hazards.push(mkHazard('swing', a0, len * BEAT, 2, opts));
      else G.hazards.push(mkHazard(type, a0, len * BEAT, lane, opts));
    }
  }
  function choosePattern(tier) {
    var cands = [], weights = [], total = 0;
    for (var i = 0; i < D.PATTERNS.length; i++) {
      var p = D.PATTERNS[i], dt = tier - p.tier;
      if (dt < 0 || dt > 2) continue;
      if (G.lastPatterns.indexOf(p.id) >= 0) continue;
      var w = dt === 0 ? 6 : dt === 1 ? 3 : 1;
      if (p.id === 'coin-arc') w = tier >= 3 ? 1.5 : 2;
      cands.push(p); weights.push(w); total += w;
    }
    if (!cands.length) return D.PATTERNS[0];
    var r = rng() * total;
    for (var j = 0; j < cands.length; j++) { r -= weights[j]; if (r <= 0) return cands[j]; }
    return cands[cands.length - 1];
  }
  function fillAhead() {
    while (G.head < G.ship.a + LEAD) {
      var d = difficulty(), tier = tierFor(d), k = spacingScale();
      // gentle on-ramp: the first two patterns of every run teach collecting, then a single bar
      var p = G.patternsSpawned === 0 ? D.PATTERNS[3] : G.patternsSpawned === 1 ? D.PATTERNS[0] : choosePattern(tier);
      placePattern(p, rng() < 0.5, G.head, k);
      G.patternsSpawned++;
      G.lastPatterns.push(p.id); if (G.lastPatterns.length > 3) G.lastPatterns.shift();
      var gap = lerp(3.2, 1.3, d) + rnd(-0.2, 0.4);
      G.head += (p.len * k + gap * k) * BEAT;
    }
  }
  // Swing blade: parks on a lane (deadly, "locked") then hops to the other lane over SWING_HOP seconds with a
  // smoothstep, during which it is harmless. The harmless window (~0.2 s) is longer than any ship crossing time,
  // so there is always a safe lane: be on the lane the blade is leaving.
  var SWING_HOP = 0.42;
  function smooth(u) { return u * u * (3 - 2 * u); }
  function swingPos(h, t) {
    var ph = (h.phase / TAU + t / h.period) % 1, tr = SWING_HOP / h.period, s;
    if (ph < 0.5 - tr) s = -1;
    else if (ph < 0.5) s = -1 + 2 * smooth((ph - (0.5 - tr)) / tr);
    else if (ph < 1 - tr) s = 1;
    else s = 1 - 2 * smooth((ph - (1 - tr)) / tr);
    return s;
  }
  function swingR(h, t) { return R_MID + (LANE_GAP / 2) * swingPos(h, t); }
  function swingLocked(r) { return Math.min(Math.abs(r - R_IN), Math.abs(r - R_OUT)) < 10 * S; }

  // ---------------------------------------------------------------- scoring
  function addScore(n) { G.score += n; G.run.score = G.score; if (!G.newBest && G.score > G.bestAtStart && G.bestAtStart > 0) onNewBest(); }
  function bumpCombo() {
    G.combo++; G.comboTimer = 4.5;
    var m = Math.min(5, 1 + Math.floor(G.combo / 2));
    if (m > G.mult) { G.mult = m; G.run.maxMult = Math.max(G.run.maxMult, m); Sound.play('combo', m); floater('x' + m + ' COMBO', shipX(), shipY() - 34 * S, '#ff3ca6', 1.3); }
  }
  function shipX() { return CX + Math.cos(G.ship.a) * G.ship.r; }
  function shipY() { return CY + Math.sin(G.ship.a) * G.ship.r; }
  function floater(text, x, y, color, scale) { x = clamp(x, 80 * S, W - 80 * S); G.floaters.push({ text: text, x: x, y: y, vy: -42 * S, life: 1, color: color || '#fff', scale: scale || 1 }); if (G.floaters.length > 20) G.floaters.shift(); }
  function burst(x, y, n, color, speed, size) { for (var i = 0; i < n; i++) { if (G.particles.length > 320) G.particles.shift(); var an = rng() * TAU, sp = rnd(0.3, 1) * (speed || 120) * S; G.particles.push({ x: x, y: y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, life: 1, decay: rnd(1.2, 2.6), color: color, size: (size || 3) * S * rnd(0.6, 1.3) }); } }

  // ---------------------------------------------------------------- input: flip
  function flip() {
    if (G.mode !== 'play') return;
    var s = G.ship;
    s.lane = 1 - s.lane; s.fromR = s.r; s.toR = LANE_R[s.lane]; s.flipT = 0;
    G.run.flips++; save.stats.flips++;
    Sound.play('flip');
    burst(shipX(), shipY(), 3, currentShip().color, 60, 2);
  }

  // ---------------------------------------------------------------- fixed step
  var FLIP_TIME = 0.11;
  function step(dt) {
    G.t += dt; G.run.time = G.t;
    var s = G.ship;
    if (G.mode === 'play') {
      G.omega = omegaFor(difficulty());
      s.a += G.omega * dt;
      if (s.flipT < 1) { s.flipT = Math.min(1, s.flipT + dt / FLIP_TIME); s.r = lerp(s.fromR, s.toR, easeOut(s.flipT)); }
      if (s.inv > 0) s.inv -= dt;
      if (G.comboTimer > 0) { G.comboTimer -= dt; if (G.comboTimer <= 0) { G.combo = 0; G.mult = 1; } }
      if (G.autopilot) autopilot();
      fillAhead();
      updateHazards(dt);
    } else if (G.mode === 'dying') {
      for (var i = 0; i < G.hazards.length; i++) { var h = G.hazards[i]; if (h.type === 'swing') { h.r = swingR(h, G.t); h.locked = swingLocked(h.r); h.spin += dt * 4; } }
    }
    // trail
    G.trail.push({ x: shipX(), y: shipY(), a: s.a }); if (G.trail.length > 26) G.trail.shift();
    // particles & floaters
    for (var p = G.particles.length - 1; p >= 0; p--) { var q = G.particles[p]; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.985; q.vy *= 0.985; q.life -= dt * q.decay; if (q.life <= 0) G.particles.splice(p, 1); }
    for (var f = G.floaters.length - 1; f >= 0; f--) { var fl = G.floaters[f]; fl.y += fl.vy * dt; fl.life -= dt * 0.9; if (fl.life <= 0) G.floaters.splice(f, 1); }
  }

  function updateHazards(dt) {
    var s = G.ship, sa = s.a, shipHalfAng = (SHIP_R * 0.9) / s.r, dead = false;
    for (var i = G.hazards.length - 1; i >= 0; i--) {
      var h = G.hazards[i];
      if (h.alpha < 1) h.alpha = Math.min(1, (G.t - h.t0) / 0.35);
      var rel0 = h.a0 - sa, rel1 = h.a1 - sa;
      if (rel1 < -0.45) { G.hazards.splice(i, 1); continue; } // behind ship, gone
      if (h.type === 'coin' || h.type === 'gem') {
        if (!h.dead && Math.abs(rel0) < shipHalfAng + 0.08 && Math.abs(s.r - h.r) < HIT_DIST + 6 * S) collect(h);
        continue;
      }
      if (h.type === 'swing') { h.r = swingR(h, G.t); h.spin += dt * 4; h.locked = swingLocked(h.r); }
      if (h.type === 'laser') {
        if (h.state === 'idle' && rel0 < 1.9) { h.state = 'tele'; Sound.play('laserTele'); }
        if (h.state === 'tele' && rel0 < 0.75) { h.state = 'fire'; h.fireT = G.t; Sound.play('laserFire'); G.shake = Math.max(G.shake, 3); }
      }
      var deadly = h.type === 'laser' ? h.state === 'fire' : h.type === 'swing' ? h.locked : true;
      // overlap window (with a small lead so a late flip still counts as a near miss)
      if (!h.passed && rel0 < shipHalfAng + 0.35 && rel1 > -shipHalfAng && (h.type !== 'swing' || h.locked)) {
        var clear = Math.abs(s.r - h.r);
        if (rel0 < shipHalfAng && rel1 > -shipHalfAng) { // actual angular overlap
          if (deadly && clear < HIT_DIST && s.inv <= 0) { dead = true; }
          h.minClear = Math.min(h.minClear, clear);
        } else if (clear < NEAR_DIST) h.minClear = Math.min(h.minClear, clear + 4 * S);
      }
      if (!h.passed && rel1 < -shipHalfAng) { // cleared it
        h.passed = true; G.passed++; G.run.dodged++; save.stats.dodged++; dayStat('dodged', 1);
        var near = h.minClear < NEAR_DIST;
        if (near) { G.run.near++; save.stats.near++; bumpCombo(); addScore(10 * G.mult + 15 * G.mult); Sound.play('near', G.combo); floater('NEAR MISS +' + (25 * G.mult), shipX(), shipY() - 22 * S, '#3cf0ff', 1); burst(shipX(), shipY(), 8, '#3cf0ff', 140, 2.5); G.shake = Math.max(G.shake, 2.5); }
        else { addScore(10 * G.mult); Sound.play('tick', G.combo); }
      }
    }
    if (dead) die();
  }
  function collect(h) {
    h.dead = true;
    var x = CX + Math.cos(h.a0) * h.r, y = CY + Math.sin(h.a0) * h.r;
    if (h.type === 'gem') { G.run.coins += 5; G.run.gems++; save.stats.gems++; dayStat('gems', 1); bumpCombo(); addScore(25 * G.mult); Sound.play('gem'); floater('GEM +5', x, y - 10 * S, '#5cff8f', 1.1); burst(x, y, 12, '#5cff8f', 110, 3); }
    else { G.run.coins += 1; G.comboTimer = Math.max(G.comboTimer, 1.5); addScore(5 * G.mult); Sound.play('coin', G.run.coins); burst(x, y, 5, '#ffd23c', 80, 2.2); }
    dayStat('coins', h.type === 'gem' ? 5 : 1);
    save.stats.coinsTotal += (h.type === 'gem' ? 5 : 1);
  }

  // Autopilot (demo shots + tests): flip away from whatever blocks the current lane ahead.
  function autopilot() {
    // Look at the nearest hazard that is not yet cleared; if it blocks the lane we are heading to, flip now.
    var s = G.ship, shipHalf = (SHIP_R * 0.9) / s.r, best = null, bestRel = 1e9;
    for (var i = 0; i < G.hazards.length; i++) {
      var h = G.hazards[i]; if (h.type === 'coin' || h.type === 'gem' || h.passed) continue;
      var rel0 = h.a0 - s.a, rel1 = h.a1 - s.a; if (rel1 < -shipHalf || rel0 > 1.2) continue;
      if (rel0 < bestRel) { bestRel = rel0; best = h; }
    }
    if (!best) return;
    var blocked = [false, false];
    if (best.type === 'swing') {
      var ta = Math.max(0, bestRel - shipHalf) / G.omega, tb = Math.max(0, best.a1 - s.a + shipHalf) / G.omega;
      for (var q = 0; q <= 6; q++) { var r = swingR(best, G.t + ta + (tb - ta) * q / 6); if (Math.abs(r - R_IN) < 12 * S) blocked[0] = true; if (Math.abs(r - R_OUT) < 12 * S) blocked[1] = true; }
    }
    else blocked[best.lane] = true;
    if (blocked[s.lane] && !blocked[1 - s.lane]) flip();
  }

  // ---------------------------------------------------------------- death / revive
  function die() {
    if (G.mode !== 'play') return;
    G.mode = 'dying'; G.deathT = 0; G.timeScale = 0.12;
    Sound.play('die'); G.shake = 16; G.flash = 0.9; G.flashColor = '#ff3ca6';
    burst(shipX(), shipY(), 70, currentShip().color, 260, 3.5); burst(shipX(), shipY(), 30, '#ffffff', 160, 2);
    M.gameplayStop(); M.track('death', { score: G.score, passed: G.passed, time: Math.round(G.t) });
  }
  function revive() {
    G.revived = true; G.revivedOnce = true; save.stats.revives++; dayStat('revives', 1);
    var s = G.ship;
    for (var i = G.hazards.length - 1; i >= 0; i--) { var h = G.hazards[i]; if (h.type === 'coin' || h.type === 'gem') continue; if (h.a1 > s.a - 0.6 && h.a0 < s.a + 2.4) G.hazards.splice(i, 1); }
    s.inv = 2.2; G.timeScale = 1; G.mode = 'play'; G.combo = 0; G.mult = 1; G.comboTimer = 0;
    Sound.play('revive'); G.flash = 0.6; G.flashColor = '#5cff8f'; burst(shipX(), shipY(), 40, '#5cff8f', 200, 3);
    floater('REVIVED!', shipX(), shipY() - 30 * S, '#5cff8f', 1.4);
    hide('gameover'); show('hud');
    M.gameplayStart(); M.track('revive');
    checkAchievements();
    persistSoon();
  }
  function onNewBest() {
    G.newBest = true; G.bannerText = 'NEW BEST!'; G.bannerT = 2.4;
    Sound.play('best'); G.flash = 0.5; G.flashColor = '#ffd23c'; G.shake = Math.max(G.shake, 5);
    burst(CX, CY, 50, '#ffd23c', 240, 3);
    M.happyTime(); M.track('new_best', { score: G.score });
  }

  // expose for part 2
  window.__orbitCore = { G: G, save: save, persist: persist, persistSoon: persistSoon, resetRun: resetRun, flip: flip, step: step, die: die, revive: revive, addScore: addScore, difficulty: difficulty, tierFor: tierFor,
    geo: function () { return { W: W, H: H, CX: CX, CY: CY, R_OUT: R_OUT, R_IN: R_IN, R_MID: R_MID, S: S, HZ_HALF: HZ_HALF, SHIP_R: SHIP_R, LANE_R: LANE_R, DPR: DPR, starLayer: starLayer }; },
    resize: resize, ctx: ctx, canvas: canvas, M: M, D: D, qs: qs, DEMO: DEMO, rng: rng, rnd: rnd, pick: pick, clamp: clamp, lerp: lerp, fmt: fmt, todayStr: todayStr, hashStr: hashStr, mulberry: mulberry,
    $: $, show: show, hide: hide, on: on, floater: floater, burst: burst, shipX: shipX, shipY: shipY, swingR: swingR, bumpCombo: bumpCombo, fillAhead: fillAhead, LEAD: LEAD, TAU: TAU, BEAT: BEAT, omegaFor: omegaFor };
  // forward declarations filled in part 2
  function currentShip() { return window.__orbitUI ? window.__orbitUI.currentShip() : D.SHIPS[0]; }
  function dayStat(k, n) { if (window.__orbitUI) window.__orbitUI.dayStat(k, n); }
  function checkAchievements() { if (window.__orbitUI) window.__orbitUI.checkAchievements(); }
})();
