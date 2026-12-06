/* Neon Merge — physics drop-and-merge puzzle (Neon Arcade).
 * Vanilla JS + Canvas. Zero dependencies, no network, procedural art + Web Audio SFX/music.
 * Physics: own position-based circle solver (8 substeps, mass-weighted projection, restitution,
 * Coulomb-ish friction, sleeping). See README.md for the tier table and tuning notes.
 */
(function () {
'use strict';

var SLUG = 'neon-merge';
var SAVE_KEY = SLUG + '_save_v1';
var VERSION = '1.0.0';

/* ------------------------------------------------------------------ constants */
// World space: container interior is 400 wide x 500 tall, origin at the top-left of the
// container at danger-line height. y grows downward; the floor is at y = 500.
var WORLD = { w: 400, h: 500, dropY: -78 };

var TIERS = [
  { name: 'Spark',    r: 12,  color: '#dafcff', dark: '#5fb9cc', pts: 0 },
  { name: 'Mote',     r: 16,  color: '#3cf0ff', dark: '#0e86a0', pts: 4 },
  { name: 'Glint',    r: 20,  color: '#5cff8f', dark: '#128f45', pts: 10 },
  { name: 'Pulsar',   r: 26,  color: '#ffd23c', dark: '#a0720a', pts: 20 },
  { name: 'Comet',    r: 33,  color: '#ff8a3c', dark: '#a03f0a', pts: 36 },
  { name: 'Nova',     r: 41,  color: '#ff3ca6', dark: '#860d52', pts: 60 },
  { name: 'Quasar',   r: 51,  color: '#b45cff', dark: '#52179a', pts: 100 },
  { name: 'Nebula',   r: 63,  color: '#4c7dff', dark: '#17339a', pts: 160 },
  { name: 'Giant',    r: 78,  color: '#3cffd8', dark: '#0c8a72', pts: 250 },
  { name: 'Blazar',   r: 96,  color: '#ff4c5c', dark: '#880d18', pts: 400 },
  { name: 'Neon Sun', r: 118, color: '#fff0a8', dark: '#c48a12', pts: 650 }
];
var MAX_TIER = TIERS.length;           // 11
var SUN_BONUS = 2500;                  // two Neon Suns touching -> supernova, both vanish
var DROP_TIERS = 5;                    // tiers 1..5 are droppable
var DROP_WEIGHTS = [30, 26, 20, 14, 10];
var COMBO_WINDOW = 1.2;                // seconds between merges to keep a chain alive
var COMBO_MAX_STEPS = 8;               // multiplier = 1 + 0.25 * min(combo - 1, 8)  ->  max x3
var OVER_WARN = 0.4;                   // seconds above the line before the warning glow
var OVER_LIMIT = 2.0;                  // seconds above the line before game over
var DROP_COOLDOWN = 0.5;
var COIN_DIVISOR = 25;                 // coins = score / 25

var PHYS = {
  gravity: 1600, substeps: 8, iters: 2,
  rest: 0.12, restThresh: 90,          // restitution and the approach speed needed to bounce
  mu: 0.5, muWall: 0.35,               // friction coefficients
  drag: 0.12,                          // linear air drag per second
  maxCorr: 0.35,                       // max positional correction per contact per iteration (world units) unless the
                                       // bodies really approached that fast: tames the "shove" when a merged orb spawns overlapping
  sleepSpeed: 7, sleepTime: 0.45,      // speed (px/s) & time under it before sleeping
  wakeDisp: 0.12, wakeSpeed: 35        // displacement / neighbour speed that wakes a sleeper
};

/* ------------------------------------------------------------------ utils */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function fmt(n) { n = Math.round(n); return isFinite(n) ? n.toLocaleString('en-US') : '0'; }
function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function Rng(seed) { this.s = (seed >>> 0) || 1; }
Rng.prototype.next = function () {
  var t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function dateKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function todayKey() { return dateKey(new Date()); }
function yesterdayKey() { var d = new Date(); d.setDate(d.getDate() - 1); return dateKey(d); }
var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function prettyDate(key) { var p = key.split('-'); return MONTHS[(+p[1] - 1) || 0] + ' ' + (+p[2]); }

function hexToRgb(hex) {
  var h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  var n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) { var c = hexToRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
function mix(hexA, hexB, t) {
  var a = hexToRgb(hexA), b = hexToRgb(hexB);
  return 'rgb(' + Math.round(lerp(a[0], b[0], t)) + ',' + Math.round(lerp(a[1], b[1], t)) + ',' + Math.round(lerp(a[2], b[2], t)) + ')';
}
function lighten(hex, t) { return mix(hex, '#ffffff', t); }
function darken(hex, t) { return mix(hex, '#05060f', t); }

/* ------------------------------------------------------------------ save */
function defaultSave() {
  return {
    v: 1, best: 0, coins: 0, skin: 'neon', skins: ['neon'], ach: {},
    settings: { sound: true, music: true },
    stats: { games: 0, merges: 0, maxTier: 0, undos: 0, dailies: 0, drops: 0, bestCombo: 0, continues: 0, suns: 0 },
    daily: { best: {}, played: {} },
    streak: { last: '', count: 0, bonusDay: '' },
    tutorial: false
  };
}
function isObj(o) { return o && typeof o === 'object' && !Array.isArray(o); }
function num(v, d) { return (typeof v === 'number' && isFinite(v) && v >= 0) ? v : d; }
function loadSave() {
  var d = defaultSave(), p = null;
  try { var raw = localStorage.getItem(SAVE_KEY); if (raw) p = JSON.parse(raw); } catch (e) { p = null; }
  if (!isObj(p)) return d;
  d.best = num(p.best, 0); d.coins = num(p.coins, 0);
  if (Array.isArray(p.skins)) d.skins = p.skins.filter(function (s) { return typeof s === 'string'; });
  if (d.skins.indexOf('neon') < 0) d.skins.unshift('neon');
  d.skin = (typeof p.skin === 'string' && d.skins.indexOf(p.skin) >= 0) ? p.skin : 'neon';
  if (isObj(p.ach)) d.ach = p.ach;
  if (isObj(p.settings)) { d.settings.sound = p.settings.sound !== false; d.settings.music = p.settings.music !== false; }
  if (isObj(p.stats)) for (var k in d.stats) d.stats[k] = num(p.stats[k], 0);
  if (isObj(p.daily)) { if (isObj(p.daily.best)) d.daily.best = p.daily.best; if (isObj(p.daily.played)) d.daily.played = p.daily.played; }
  if (isObj(p.streak)) { d.streak.last = typeof p.streak.last === 'string' ? p.streak.last : ''; d.streak.count = num(p.streak.count, 0); d.streak.bonusDay = typeof p.streak.bonusDay === 'string' ? p.streak.bonusDay : ''; }
  d.tutorial = !!p.tutorial;
  return d;
}
var save = loadSave();
var saveTimer = 0;
function writeSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage full / disabled: ignore */ }
}
function scheduleSave() { if (saveTimer) return; saveTimer = setTimeout(function () { saveTimer = 0; writeSave(); }, 250); }

/* ------------------------------------------------------------------ audio */
var NOTE = function (n) { return 440 * Math.pow(2, (n - 69) / 12); }; // midi -> Hz
var PENTA = [0, 2, 4, 7, 9];                                           // major pentatonic offsets
var Sound = {
  ctx: null, master: null, sfxGain: null, musGain: null,
  muted: false, musicOn: save.settings.music, soundOn: save.settings.sound,
  musicTimer: 0, nextBeat: 0, beat: 0, musicNodes: null,
  init: function () {
    if (this.ctx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      var ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = 1; this.master.connect(ctx.destination);
      this.sfxGain = ctx.createGain(); this.sfxGain.gain.value = this.soundOn ? 0.9 : 0; this.sfxGain.connect(this.master);
      this.musGain = ctx.createGain(); this.musGain.gain.value = this.musicOn ? 0.55 : 0; this.musGain.connect(this.master);
      this.startMusic();
    } catch (e) { this.ctx = null; }
  },
  resume: function () { if (this.ctx && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} } },
  setMuted: function (m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02); },
  setSound: function (on) { this.soundOn = on; if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.02); },
  setMusic: function (on) { this.musicOn = on; if (this.musGain) this.musGain.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.1); },
  // tone({ f, f2, type, t (dur), a (attack), g (gain), dest, delay })
  tone: function (o) {
    var ctx = this.ctx; if (!ctx) return;
    var t0 = ctx.currentTime + (o.delay || 0), dur = o.t || 0.2;
    var osc = ctx.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + dur);
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.g || 0.2, t0 + (o.a || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(o.dest || this.sfxGain);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  },
  noise: function (o) {
    var ctx = this.ctx; if (!ctx) return;
    var dur = o.t || 0.15, t0 = ctx.currentTime + (o.delay || 0);
    var len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f || 800, t0);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.f2), t0 + dur);
    var g = ctx.createGain(); g.gain.setValueAtTime(o.g || 0.2, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(o.dest || this.sfxGain); src.start(t0); src.stop(t0 + dur + 0.02);
  },
  play: function (name, p) {
    if (!this.ctx || !this.soundOn) return;
    p = p || {};
    switch (name) {
      case 'drop': this.noise({ f: 600, f2: 120, t: 0.12, g: 0.12 }); this.tone({ f: 220, f2: 90, t: 0.1, g: 0.08 }); break;
      case 'land': this.noise({ f: 900, f2: 200, t: 0.06, g: 0.05 }); break;
      case 'merge': {
        var tier = p.tier || 2, combo = p.combo || 1;
        var step = PENTA[(tier - 2) % 5] + 12 * Math.floor((tier - 2) / 5) + Math.min(combo - 1, 6) * 2;
        var f = NOTE(60 + step);
        this.tone({ f: f * 0.5, f2: f * 0.25, t: 0.18, g: 0.16, type: 'sine' });                  // pop body
        this.tone({ f: f, type: 'triangle', t: 0.35 + tier * 0.03, g: 0.18, a: 0.01 });            // chime
        this.tone({ f: f * 2, type: 'sine', t: 0.25, g: 0.07, delay: 0.03 });                      // sparkle
        if (tier >= 7) { this.tone({ f: f * 0.25, f2: f * 0.125, type: 'sine', t: 0.45, g: 0.22 }); this.noise({ f: 2500, f2: 300, t: 0.3, g: 0.08, type: 'bandpass' }); }
        break;
      }
      case 'sun': {
        var base = NOTE(72);
        [0, 4, 7, 12, 16].forEach(function (s, i) { this.tone({ f: base * Math.pow(2, s / 12), type: 'triangle', t: 1.2, g: 0.14, a: 0.02, delay: i * 0.07 }); }, this);
        this.noise({ f: 3000, f2: 200, t: 0.9, g: 0.14 }); this.tone({ f: 80, f2: 30, t: 0.8, g: 0.3 });
        break;
      }
      case 'combo': this.tone({ f: NOTE(84 + Math.min(p.n || 0, 8)), type: 'square', t: 0.08, g: 0.05 }); break;
      case 'warn': this.tone({ f: 180, f2: 150, type: 'sawtooth', t: 0.14, g: 0.05 }); break;
      case 'over': this.tone({ f: 330, f2: 60, type: 'sawtooth', t: 1.1, g: 0.18 }); this.noise({ f: 1200, f2: 80, t: 1.0, g: 0.14 }); break;
      case 'best': [0, 4, 7, 12].forEach(function (s, i) { this.tone({ f: NOTE(76 + s), type: 'triangle', t: 0.5, g: 0.16, delay: i * 0.09 }); }, this); break;
      case 'click': this.tone({ f: 900, f2: 600, type: 'square', t: 0.05, g: 0.05 }); break;
      case 'coin': this.tone({ f: 1320, type: 'square', t: 0.06, g: 0.05 }); this.tone({ f: 1760, type: 'square', t: 0.1, g: 0.05, delay: 0.06 }); break;
      case 'unlock': [0, 7, 12, 19].forEach(function (s, i) { this.tone({ f: NOTE(72 + s), type: 'triangle', t: 0.4, g: 0.14, delay: i * 0.07 }); }, this); break;
      case 'undo': this.tone({ f: 500, f2: 900, type: 'triangle', t: 0.18, g: 0.1 }); break;
      case 'zap': this.noise({ f: 4000, f2: 400, t: 0.25, g: 0.14, type: 'bandpass' }); this.tone({ f: 1200, f2: 200, type: 'sawtooth', t: 0.22, g: 0.08 }); break;
    }
  },
  // Generative ambient loop: pad chords + pentatonic arpeggio, scheduled with lookahead.
  CHORDS: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
  startMusic: function () {
    if (!this.ctx || this.musicTimer) return;
    var self = this; this.nextBeat = this.ctx.currentTime + 0.1; this.beat = 0;
    this.musicTimer = setInterval(function () { self.scheduleMusic(); }, 90);
  },
  scheduleMusic: function () {
    var ctx = this.ctx; if (!ctx || document.hidden) return;
    var spb = 60 / 88 / 2; // eighth notes @ 88 bpm
    while (this.nextBeat < ctx.currentTime + 0.25) {
      var b = this.beat, chord = this.CHORDS[Math.floor(b / 16) % 4];
      if (b % 16 === 0) { // pad
        for (var i = 0; i < chord.length; i++) this.tone({ f: NOTE(chord[i]), type: 'triangle', t: spb * 16, a: 0.6, g: 0.045, dest: this.musGain, delay: this.nextBeat - ctx.currentTime });
        this.tone({ f: NOTE(chord[0] - 12), type: 'sine', t: spb * 16, a: 0.3, g: 0.07, dest: this.musGain, delay: this.nextBeat - ctx.currentTime });
      }
      if (b % 2 === 0 || (b * 7) % 5 === 1) { // arpeggio pluck
        var n = chord[(b * 3 + Math.floor(b / 4)) % chord.length] + 12 * (1 + ((b >> 3) & 1));
        this.tone({ f: NOTE(n), type: 'triangle', t: 0.32, a: 0.01, g: 0.05, dest: this.musGain, delay: this.nextBeat - ctx.currentTime });
      }
      this.nextBeat += spb; this.beat++;
    }
  }
};

/* ------------------------------------------------------------------ physics */
var nextBodyId = 1;
function Body(tier, x, y) {
  this.id = nextBodyId++;
  this.tier = tier;
  var r = TIERS[tier - 1].r;
  this.r = r; this.m = r * r; this.invM = 1 / (r * r);
  this.x = x; this.y = y; this.px = x; this.py = y;
  this.vx = 0; this.vy = 0;
  this.ang = 0; this.av = 0;
  this.sleeping = false; this.sleepT = 0; this.disp = 0;
  this.vxPre = 0; this.vyPre = 0; this.merging = false;
  this.touched = false;        // has collided with anything since it was dropped
  this.overT = 0;              // seconds spent above the danger line
  this.born = 0;               // game time of creation (spawn pop animation)
  this.face = Math.random() * 100; // blink phase offset (visual only)
}
function cloneBody(b) { var c = new Body(b.tier, b.x, b.y); for (var k in b) c[k] = b[k]; return c; }

var world = {
  bodies: [], sorted: [], dirty: true,
  cA: [], cB: [], vn0: [], pen0: [],
  merges: []
};
function wake(b) { b.sleeping = false; b.sleepT = 0; b.disp = 0; }
function wakeAll() { var bs = world.bodies; for (var i = 0; i < bs.length; i++) wake(bs[i]); }
function sortByLeft(arr) {
  for (var i = 1; i < arr.length; i++) {
    var v = arr[i], k = v.x - v.r, j = i - 1;
    while (j >= 0 && arr[j].x - arr[j].r > k) { arr[j + 1] = arr[j]; j--; }
    arr[j + 1] = v;
  }
}
// One physics frame of length dt (split into PHYS.substeps). Fills world.merges with same-tier
// touching pairs [a, b, a, b, ...]; each body appears at most once.
function physicsStep(dt) {
  var bodies = world.bodies, n = bodies.length;
  if (world.dirty || world.sorted.length !== n) { world.sorted.length = 0; for (var q = 0; q < n; q++) world.sorted.push(bodies[q]); world.dirty = false; }
  var sorted = world.sorted, cA = world.cA, cB = world.cB, vn0 = world.vn0, pen0 = world.pen0;
  var merges = world.merges; merges.length = 0;
  var sub = PHYS.substeps, h = dt / sub, g = PHYS.gravity, W = WORLD.w, H = WORLD.h;
  var dragK = 1 - PHYS.drag * h, mu = PHYS.mu, muW = PHYS.muWall, rest = PHYS.rest, rth = PHYS.restThresh, maxCorr = PHYS.maxCorr;
  var i, j, a, b, dx, dy, d, d2, rs, nx, ny, w, corr, c, cn;

  for (var s = 0; s < sub; s++) {
    // integrate
    for (i = 0; i < n; i++) {
      b = bodies[i]; b.px = b.x; b.py = b.y;
      if (b.sleeping) continue;
      b.vy += g * h; b.vx *= dragK; b.vy *= dragK;
      b.vxPre = b.vx; b.vyPre = b.vy;
      b.x += b.vx * h; b.y += b.vy * h;
      b.ang += b.av * h; b.av *= 1 - 1.2 * h;
    }
    // broadphase (sweep on x) -> candidate contacts with pre-solve normal velocity & penetration
    sortByLeft(sorted);
    cn = 0;
    for (i = 0; i < n; i++) {
      a = sorted[i]; var amax = a.x + a.r + 0.6;
      for (j = i + 1; j < n; j++) {
        b = sorted[j];
        if (b.x - b.r > amax) break;
        dx = b.x - a.x; dy = b.y - a.y; rs = a.r + b.r + 0.6; d2 = dx * dx + dy * dy;
        if (d2 < rs * rs) {
          d = Math.sqrt(d2) || 0.0001; nx = dx / d; ny = dy / d;
          cA[cn] = a; cB[cn] = b;
          vn0[cn] = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          pen0[cn] = Math.max(0, a.r + b.r - d);
          cn++;
        }
      }
    }
    // position solve: mass-weighted projection, then walls
    for (var it = 0; it < PHYS.iters; it++) {
      for (c = 0; c < cn; c++) {
        a = cA[c]; b = cB[c];
        dx = b.x - a.x; dy = b.y - a.y; d2 = dx * dx + dy * dy; rs = a.r + b.r;
        if (d2 >= rs * rs) continue;
        d = Math.sqrt(d2);
        if (d < 1e-4) { dx = (a.id & 1) ? 0.01 : -0.01; dy = -0.01; d = 0.01414; }
        nx = dx / d; ny = dy / d; w = a.invM + b.invM;
        var pen = rs - d, maxc = Math.max(maxCorr, -vn0[c] * h * 1.5);
        corr = (pen < maxc ? pen : maxc) / w;
        a.x -= nx * corr * a.invM; a.y -= ny * corr * a.invM;
        b.x += nx * corr * b.invM; b.y += ny * corr * b.invM;
      }
      for (i = 0; i < n; i++) {
        b = bodies[i];
        var mcx = Math.max(maxCorr, Math.abs(b.vxPre) * h * 1.5), mcy = Math.max(maxCorr, Math.abs(b.vyPre) * h * 1.5);
        if (b.x < b.r) b.x += Math.min(b.r - b.x, mcx); else if (b.x > W - b.r) b.x -= Math.min(b.x - (W - b.r), mcx);
        if (b.y > H - b.r) b.y -= Math.min(b.y - (H - b.r), mcy);
      }
    }
    // velocities from positions; sleepers that got displaced wake up
    for (i = 0; i < n; i++) {
      b = bodies[i]; var mx = b.x - b.px, my = b.y - b.py;
      if (b.sleeping) {
        // leaky accumulator: steady micro-pushes from resting neighbours decay away, real shoves wake
        b.disp = b.disp * 0.85 + Math.abs(mx) + Math.abs(my);
        if (b.disp > PHYS.wakeDisp) { wake(b); b.vx = mx / h; b.vy = my / h; }
        continue;
      }
      b.vx = mx / h; b.vy = my / h;
    }
    // velocity pass: restitution, friction, spin, wake propagation, merge detection
    for (c = 0; c < cn; c++) {
      a = cA[c]; b = cB[c];
      dx = b.x - a.x; dy = b.y - a.y; d2 = dx * dx + dy * dy; rs = a.r + b.r;
      if (d2 > (rs + 0.3) * (rs + 0.3)) continue;      // separated after the solve
      d = Math.sqrt(d2) || 0.0001; nx = dx / d; ny = dy / d;
      a.touched = true; b.touched = true;
      if (a.sleeping !== b.sleeping) {
        var aw = a.sleeping ? b : a, sl = a.sleeping ? a : b;
        if (aw.vx * aw.vx + aw.vy * aw.vy > PHYS.wakeSpeed * PHYS.wakeSpeed) wake(sl);
      }
      var rvx = b.vx - a.vx, rvy = b.vy - a.vy, vn = rvx * nx + rvy * ny, v0 = vn0[c];
      w = a.invM + b.invM; var ka = a.invM / w, kb = b.invM / w;
      var dvn = 0;
      if (v0 < -rth) { var target = -rest * v0; if (vn < target) dvn = target - vn; }
      var tx = -ny, ty = nx, vt = rvx * tx + rvy * ty;
      var fmax = mu * (Math.max(0, -v0) + pen0[c] / h);
      var dvt = clamp(-vt, -fmax, fmax);
      a.vx -= (nx * dvn + tx * dvt) * ka; a.vy -= (ny * dvn + ty * dvt) * ka;
      b.vx += (nx * dvn + tx * dvt) * kb; b.vy += (ny * dvn + ty * dvt) * kb;
      // visual spin: ease angular velocity toward the rolling rate
      if (!a.sleeping) a.av += (vt / a.r - a.av) * 0.12;
      if (!b.sleeping) b.av += (vt / b.r - b.av) * 0.12;
      if (a.tier === b.tier && d <= rs + 0.25 && !a.merging && !b.merging) {
        a.merging = true; b.merging = true; merges.push(a, b);
      }
    }
    // walls: restitution (from the pre-solve velocity) + friction (floor & side walls)
    for (i = 0; i < n; i++) {
      b = bodies[i]; if (b.sleeping) continue;
      if (b.y >= H - b.r - 0.01) { // floor
        b.touched = true;
        var vin = b.vyPre; // downward speed before the projection removed it
        if (vin > rth) b.vy = -rest * vin;
        var impulse = Math.max(0, vin) + g * h;
        b.vx += clamp(-b.vx, -muW * impulse, muW * impulse);
        b.av += (b.vx / b.r - b.av) * 0.15;
      }
      if (b.x <= b.r + 0.01 || b.x >= W - b.r - 0.01) { // side walls
        b.touched = true;
        var dir = b.x <= b.r + 0.01 ? 1 : -1, vxin = -dir * b.vxPre; // speed into the wall
        if (vxin > rth) b.vx = dir * rest * vxin;
        var imp = Math.max(0, vxin) + g * h * 0.2;
        b.vy += clamp(-b.vy, -muW * imp, muW * imp) * 0.5;
        b.av += (dir * b.vy / b.r - b.av) * 0.1;
      }
    }
    // clear merge marks (pairs are already recorded) and run sleep timers
    for (i = 0; i < n; i++) {
      b = bodies[i]; b.merging = false;
      if (b.sleeping) continue;
      var sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 < PHYS.sleepSpeed * PHYS.sleepSpeed && b.touched) {
        b.sleepT += h;
        if (b.sleepT > PHYS.sleepTime) { b.sleeping = true; b.vx = 0; b.vy = 0; b.av *= 0.5; b.disp = 0; }
      } else b.sleepT = 0;
    }
  }
  // de-duplicate merges (a body may have been recorded in two substeps)
  if (merges.length > 2) {
    var seen = {}, out = [];
    for (i = 0; i < merges.length; i += 2) {
      a = merges[i]; b = merges[i + 1];
      if (seen[a.id] || seen[b.id]) continue;
      seen[a.id] = seen[b.id] = true; out.push(a, b);
    }
    merges.length = 0; for (i = 0; i < out.length; i++) merges.push(out[i]);
  }
}
function removeBody(b) { var bs = world.bodies, i = bs.indexOf(b); if (i >= 0) bs.splice(i, 1); world.dirty = true; }
function addBody(b) { world.bodies.push(b); world.dirty = true; return b; }

/* ------------------------------------------------------------------ effects */
var particles = [], popups = [], rings = [], flashes = [];
var shake = { t: 0, amp: 0, x: 0, y: 0 };
function spawnParticles(x, y, color, count, speed, size, life) {
  for (var i = 0; i < count; i++) {
    var ang = Math.random() * Math.PI * 2, sp = speed * (0.35 + Math.random() * 0.85);
    particles.push({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - speed * 0.15, life: life * (0.6 + Math.random() * 0.6), t: 0,
      size: size * (0.5 + Math.random()), color: Math.random() < 0.25 ? '#ffffff' : color, spin: Math.random() * 6 });
  }
  if (particles.length > 600) particles.splice(0, particles.length - 600);
}
function spawnPopup(x, y, text, color, scale) { popups.push({ x: x, y: y, text: text, color: color || '#fff', t: 0, life: 0.95, scale: scale || 1 }); }
function spawnRing(x, y, r, color, width) { rings.push({ x: x, y: y, r0: r, r1: r * 2.3 + 20, color: color, t: 0, life: 0.45, width: width || 4 }); }
function addShake(amp) { shake.amp = Math.max(shake.amp, amp); shake.t = Math.max(shake.t, 0.32); }
function spawnFlash(color, alpha) { flashes.push({ color: color, a: alpha, t: 0, life: 0.5 }); }
function updateEffects(dt) {
  var i;
  for (i = particles.length - 1; i >= 0; i--) {
    var p = particles[i]; p.t += dt; if (p.t >= p.life) { particles.splice(i, 1); continue; }
    p.vy += 500 * dt; p.vx *= 1 - 2.2 * dt; p.vy *= 1 - 1.4 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  }
  for (i = popups.length - 1; i >= 0; i--) { popups[i].t += dt; if (popups[i].t >= popups[i].life) popups.splice(i, 1); }
  for (i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t >= rings[i].life) rings.splice(i, 1); }
  for (i = flashes.length - 1; i >= 0; i--) { flashes[i].t += dt; if (flashes[i].t >= flashes[i].life) flashes.splice(i, 1); }
  if (shake.t > 0) { shake.t -= dt; var k = Math.max(0, shake.t / 0.32) * shake.amp; shake.x = (Math.random() * 2 - 1) * k; shake.y = (Math.random() * 2 - 1) * k; if (shake.t <= 0) { shake.amp = 0; shake.x = shake.y = 0; } }
}

/* ------------------------------------------------------------------ skins */
// Each skin draws the orb body (cached as a sprite) and optionally a live face.
function circlePath(ctx, R) { ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.closePath(); }
var SKINS = [
  { id: 'neon', name: 'NEON', cost: 0, desc: 'Classic glow orbs with faces.', face: 'cute',
    draw: function (ctx, R, t) {
      var g = ctx.createRadialGradient(-R * 0.32, -R * 0.36, R * 0.05, 0, 0, R);
      g.addColorStop(0, lighten(t.color, 0.6)); g.addColorStop(0.55, t.color); g.addColorStop(1, t.dark);
      ctx.shadowBlur = R * 0.55; ctx.shadowColor = t.color; ctx.fillStyle = g; circlePath(ctx, R); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, R * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.28)'; circlePath(ctx, R - ctx.lineWidth / 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-R * 0.36, -R * 0.42, R * 0.3, R * 0.17, -0.7, 0, Math.PI * 2); ctx.fill();
    } },
  { id: 'candy', name: 'CANDY', cost: 400, desc: 'Glossy pastel sweets, blushing.', face: 'kawaii',
    draw: function (ctx, R, t) {
      var base = mix(t.color, '#ffffff', 0.3);
      var g = ctx.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R);
      g.addColorStop(0, lighten(t.color, 0.75)); g.addColorStop(0.6, base); g.addColorStop(1, mix(t.dark, '#ffffff', 0.15));
      ctx.shadowBlur = R * 0.35; ctx.shadowColor = rgba(t.color, 0.8); ctx.fillStyle = g; circlePath(ctx, R); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(-R * 0.38, -R * 0.4, R * 0.26, R * 0.15, -0.75, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(R * 0.3, -R * 0.55, R * 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = Math.max(1, R * 0.05); ctx.strokeStyle = rgba(t.dark, 0.35); circlePath(ctx, R - ctx.lineWidth / 2); ctx.stroke();
    } },
  { id: 'planet', name: 'PLANETS', cost: 650, desc: 'Banded worlds with rings and craters.', face: null,
    draw: function (ctx, R, t, tier) {
      var hasRing = tier % 3 === 1 && tier > 1;
      if (hasRing) { ctx.save(); ctx.rotate(-0.35); ctx.lineWidth = R * 0.14; ctx.strokeStyle = rgba(t.color, 0.55); ctx.beginPath(); ctx.ellipse(0, 0, R * 1.55, R * 0.42, 0, Math.PI, Math.PI * 2); ctx.stroke(); ctx.restore(); }
      ctx.save(); circlePath(ctx, R); ctx.clip();
      ctx.fillStyle = t.color; ctx.fillRect(-R, -R, 2 * R, 2 * R);
      var bands = 3 + (tier % 3); ctx.save(); ctx.rotate(0.18);
      for (var i = 0; i < bands; i++) { var y0 = -R + (2 * R / bands) * i, hgt = (2 * R / bands) * (0.4 + ((i * 7) % 3) * 0.15); ctx.fillStyle = i % 2 ? rgba(t.dark, 0.45) : 'rgba(255,255,255,0.12)'; ctx.fillRect(-R * 1.5, y0, 3 * R, hgt); }
      ctx.restore();
      if (tier % 2 === 0) for (var k = 0; k < 3; k++) { var cx = Math.cos(k * 2.1 + tier) * R * 0.5, cy = Math.sin(k * 2.1 + tier) * R * 0.5; ctx.fillStyle = rgba(t.dark, 0.5); ctx.beginPath(); ctx.arc(cx, cy, R * (0.09 + k * 0.04), 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(cx - R * 0.02, cy - R * 0.03, R * (0.06 + k * 0.03), 0, Math.PI * 2); ctx.fill(); }
      var sh = ctx.createRadialGradient(-R * 0.4, -R * 0.4, R * 0.2, 0, 0, R * 1.05); sh.addColorStop(0, 'rgba(255,255,255,0.22)'); sh.addColorStop(0.55, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)');
      ctx.fillStyle = sh; ctx.fillRect(-R, -R, 2 * R, 2 * R);
      ctx.restore();
      ctx.shadowBlur = R * 0.3; ctx.shadowColor = rgba(t.color, 0.7); ctx.lineWidth = Math.max(1, R * 0.05); ctx.strokeStyle = rgba(t.color, 0.9); circlePath(ctx, R - ctx.lineWidth / 2); ctx.stroke(); ctx.shadowBlur = 0;
      if (hasRing) { ctx.save(); ctx.rotate(-0.35); ctx.lineWidth = R * 0.14; ctx.strokeStyle = rgba(t.color, 0.75); ctx.beginPath(); ctx.ellipse(0, 0, R * 1.55, R * 0.42, 0, 0, Math.PI); ctx.stroke(); ctx.restore(); }
    } },
  { id: 'pixel', name: 'PIXEL', cost: 900, desc: 'Chunky 8-bit sprites.', face: 'pixel',
    draw: function (ctx, R, t) {
      var px = Math.max(6, Math.round(R / 3.2)); // pixels across the radius
      var c = document.createElement('canvas'); c.width = c.height = px * 2; var g = c.getContext('2d');
      g.translate(px, px);
      g.fillStyle = t.dark; g.beginPath(); g.arc(0, 0, px, 0, Math.PI * 2); g.fill();
      g.fillStyle = t.color; g.beginPath(); g.arc(-px * 0.08, -px * 0.08, px * 0.86, 0, Math.PI * 2); g.fill();
      g.fillStyle = lighten(t.color, 0.55); g.beginPath(); g.arc(-px * 0.3, -px * 0.3, px * 0.42, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.fillRect(-px * 0.55, -px * 0.6, Math.max(1, px * 0.2), Math.max(1, px * 0.2));
      ctx.imageSmoothingEnabled = false;
      ctx.shadowBlur = R * 0.3; ctx.shadowColor = rgba(t.color, 0.8);
      ctx.drawImage(c, -R, -R, 2 * R, 2 * R);
      ctx.shadowBlur = 0; ctx.imageSmoothingEnabled = true;
    } },
  { id: 'void', name: 'VOID', cost: 1400, desc: 'Dark cores, bright rims, starlight.', face: 'glow',
    draw: function (ctx, R, t, tier) {
      ctx.shadowBlur = R * 0.7; ctx.shadowColor = t.color;
      ctx.fillStyle = mix('#0a0a18', t.color, 0.18); circlePath(ctx, R); ctx.fill(); ctx.shadowBlur = 0;
      var g = ctx.createRadialGradient(R * 0.2, R * 0.2, 0, 0, 0, R); g.addColorStop(0, rgba(t.color, 0.4)); g.addColorStop(0.7, rgba(t.color, 0.05)); g.addColorStop(1, rgba(t.color, 0));
      ctx.fillStyle = g; circlePath(ctx, R); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (var i = 0; i < 4 + tier; i++) { var a = i * 2.39996 + tier, rr = R * (0.15 + 0.7 * ((i * 0.618) % 1)); ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, Math.max(0.6, R * 0.035), 0, Math.PI * 2); ctx.fill(); }
      ctx.lineWidth = Math.max(1.5, R * 0.1); ctx.strokeStyle = t.color; ctx.shadowBlur = R * 0.4; ctx.shadowColor = t.color; circlePath(ctx, R - ctx.lineWidth / 2); ctx.stroke(); ctx.shadowBlur = 0;
    } },
  { id: 'chrome', name: 'CHROME', cost: 2200, desc: 'Liquid-metal shine, tier engraved.', face: null,
    draw: function (ctx, R, t, tier) {
      var g = ctx.createLinearGradient(0, -R, 0, R);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, lighten(t.color, 0.45)); g.addColorStop(0.46, t.color); g.addColorStop(0.5, t.dark); g.addColorStop(0.72, t.color); g.addColorStop(1, lighten(t.color, 0.5));
      ctx.shadowBlur = R * 0.35; ctx.shadowColor = rgba(t.color, 0.8); ctx.fillStyle = g; circlePath(ctx, R); ctx.fill(); ctx.shadowBlur = 0;
      ctx.save(); circlePath(ctx, R); ctx.clip(); ctx.rotate(-0.6); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(-R * 1.5, -R * 0.75, 3 * R, R * 0.12); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-R * 1.5, -R * 0.55, 3 * R, R * 0.05); ctx.restore();
      ctx.lineWidth = Math.max(1, R * 0.06); ctx.strokeStyle = rgba(t.dark, 0.7); circlePath(ctx, R - ctx.lineWidth / 2); ctx.stroke();
      if (R >= 14) { ctx.fillStyle = 'rgba(10,10,24,0.55)'; ctx.font = '900 ' + Math.round(R * 0.7) + 'px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(tier), 0, R * 0.05); }
    } }
];
function skinById(id) { for (var i = 0; i < SKINS.length; i++) if (SKINS[i].id === id) return SKINS[i]; return SKINS[0]; }

var spriteCache = {}, spriteCount = 0;
// Returns { c: canvas, half: px } for the orb body at screen radius R (bucketed to keep the cache small).
function getSprite(skinId, tier, R) {
  var Rb = Math.max(3, Math.round(R * 2) / 2);
  var key = skinId + '|' + tier + '|' + Rb;
  var sp = spriteCache[key]; if (sp) return sp;
  if (spriteCount > 220) { spriteCache = {}; spriteCount = 0; }
  var pad = Math.ceil(Rb * 0.75 + 6), size = Math.ceil((Rb + pad) * 2);
  var c = document.createElement('canvas'); c.width = c.height = size;
  var ctx = c.getContext('2d'); ctx.translate(size / 2, size / 2);
  skinById(skinId).draw(ctx, Rb, TIERS[tier - 1], tier);
  sp = { c: c, half: size / 2 }; spriteCache[key] = sp; spriteCount++;
  return sp;
}
// Live face (not cached so it can blink and glance).
function drawFace(ctx, R, tier, kind, t, phase, lookX, lookY) {
  if (R < 5) return;
  var blink = ((t * 0.9 + phase) % 3.7) > 3.52;
  var ex = R * 0.3, ey = -R * 0.12, er = R * (kind === 'kawaii' ? 0.19 : 0.15);
  var tcol = TIERS[tier - 1].dark;
  if (kind === 'glow') {
    ctx.fillStyle = TIERS[tier - 1].color; ctx.shadowBlur = R * 0.3; ctx.shadowColor = ctx.fillStyle;
    for (var s = -1; s <= 1; s += 2) { ctx.beginPath(); if (blink) ctx.ellipse(s * ex, ey, er * 0.9, er * 0.15, 0, 0, Math.PI * 2); else ctx.ellipse(s * ex + lookX * R * 0.05, ey, er * 0.7, er * 0.9, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.shadowBlur = 0; return;
  }
  if (kind === 'pixel') {
    var p = Math.max(1, R * 0.14); ctx.fillStyle = '#0a0a18';
    if (blink) { ctx.fillRect(-ex - p, ey, p * 2, p * 0.6); ctx.fillRect(ex - p, ey, p * 2, p * 0.6); }
    else { ctx.fillRect(-ex - p * 0.7, ey - p, p * 1.4, p * 2); ctx.fillRect(ex - p * 0.7, ey - p, p * 1.4, p * 2); ctx.fillStyle = '#fff'; ctx.fillRect(-ex - p * 0.7, ey - p, p * 0.6, p * 0.6); ctx.fillRect(ex - p * 0.7, ey - p, p * 0.6, p * 0.6); }
    ctx.fillStyle = '#0a0a18'; ctx.fillRect(-p * 1.5, R * 0.3, p * 3, p * 0.6);
    return;
  }
  // cute / kawaii
  for (var sx = -1; sx <= 1; sx += 2) {
    var cx = sx * ex, cy = ey;
    if (blink) { ctx.strokeStyle = tcol; ctx.lineWidth = Math.max(1, R * 0.06); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - er, cy); ctx.lineTo(cx + er, cy); ctx.stroke(); continue; }
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(cx, cy, er, er * 1.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#141428'; ctx.beginPath(); ctx.arc(cx + lookX * er * 0.35, cy + lookY * er * 0.35 + er * 0.1, er * 0.58, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx + lookX * er * 0.35 - er * 0.22, cy + lookY * er * 0.35 - er * 0.2, er * 0.22, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = rgba(tcol, 0.85); ctx.lineWidth = Math.max(1, R * 0.06); ctx.lineCap = 'round';
  ctx.beginPath();
  if (kind === 'kawaii') { ctx.arc(0, R * 0.22, R * 0.2, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke(); ctx.fillStyle = 'rgba(255,80,140,0.35)'; ctx.beginPath(); ctx.ellipse(-R * 0.5, R * 0.18, R * 0.14, R * 0.09, 0, 0, Math.PI * 2); ctx.ellipse(R * 0.5, R * 0.18, R * 0.14, R * 0.09, 0, 0, Math.PI * 2); ctx.fill(); }
  else { ctx.arc(0, R * 0.2, R * 0.17, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); }
}
// Draw a full orb (body sprite + face) at screen coords. Used by the game, the skins menu and marketing art.
function drawOrb(ctx, x, y, R, tier, skinId, ang, t, phase, lookX, lookY, scale) {
  var sp = getSprite(skinId, tier, R);
  var sc = scale || 1;
  ctx.save(); ctx.translate(x, y); if (ang) ctx.rotate(ang); if (sc !== 1) ctx.scale(sc, sc);
  var Rb = Math.max(3, Math.round(R * 2) / 2), k = R / Rb;
  ctx.drawImage(sp.c, -sp.half * k, -sp.half * k, sp.c.width * k, sp.c.height * k);
  var kind = skinById(skinId).face;
  if (kind) drawFace(ctx, R, tier, kind, t || 0, phase || 0, lookX || 0, lookY || 0);
  ctx.restore();
}

/* ------------------------------------------------------------------ achievements */
var ACH = [
  { id: 'first_merge', name: 'FIRST LIGHT', desc: 'Make your first merge.', coins: 20, ico: '✨', cond: function () { return save.stats.merges >= 1; } },
  { id: 'pulsar', name: 'PULSAR BORN', desc: 'Create a Pulsar.', coins: 30, ico: '☀', cond: function () { return save.stats.maxTier >= 4; } },
  { id: 'nova', name: 'GOING NOVA', desc: 'Create a Nova.', coins: 50, ico: '★', cond: function () { return save.stats.maxTier >= 6; } },
  { id: 'nebula', name: 'NEBULA WEAVER', desc: 'Create a Nebula.', coins: 80, ico: '☁', cond: function () { return save.stats.maxTier >= 8; } },
  { id: 'blazar', name: 'BLAZAR', desc: 'Create a Blazar.', coins: 120, ico: '☢', cond: function () { return save.stats.maxTier >= 10; } },
  { id: 'sun', name: 'SUPERNOVA', desc: 'Create a Neon Sun.', coins: 300, ico: '☉', cond: function () { return save.stats.maxTier >= 11; } },
  { id: 'chain3', name: 'CHAIN REACTION', desc: 'Land a 3-merge combo.', coins: 30, ico: '⚡', cond: function () { return save.stats.bestCombo >= 3; } },
  { id: 'chain5', name: 'CASCADE', desc: 'Land a 5-merge combo.', coins: 100, ico: '⚔', cond: function () { return save.stats.bestCombo >= 5; } },
  { id: 'score1k', name: 'THOUSANDAIRE', desc: 'Score 1,000 in one run.', coins: 40, ico: '1K', cond: function () { return save.best >= 1000; } },
  { id: 'score5k', name: 'FIVE GRAND', desc: 'Score 5,000 in one run.', coins: 100, ico: '5K', cond: function () { return save.best >= 5000; } },
  { id: 'score10k', name: 'TEN THOUSAND SUNS', desc: 'Score 10,000 in one run.', coins: 250, ico: '10K', cond: function () { return save.best >= 10000; } },
  { id: 'drops100', name: 'MARATHON', desc: 'Drop 100 orbs in one run.', coins: 50, ico: '∞', cond: function () { return run && run.drops >= 100; } },
  { id: 'packed', name: 'PACKED HOUSE', desc: 'Hold 45 orbs in the container at once.', coins: 60, ico: '▦', cond: function () { return run && run.maxBodies >= 45; } },
  { id: 'daily1', name: 'DAILY DRIVER', desc: 'Finish a daily challenge.', coins: 40, ico: '⚑', cond: function () { return save.stats.dailies >= 1; } },
  { id: 'daily5', name: 'REGULAR', desc: 'Finish 5 daily challenges.', coins: 120, ico: '⚑', cond: function () { return save.stats.dailies >= 5; } },
  { id: 'skins3', name: 'COLLECTOR', desc: 'Unlock 3 orb skins.', coins: 80, ico: '♥', cond: function () { return save.skins.length >= 3; } },
  { id: 'streak3', name: 'HAT TRICK', desc: 'Play 3 days in a row.', coins: 60, ico: '♠', cond: function () { return save.streak.count >= 3; } },
  { id: 'undo5', name: 'TIME LORD', desc: 'Undo 5 drops (all time).', coins: 40, ico: '↶', cond: function () { return save.stats.undos >= 5; } }
];
function checkAchievements() {
  for (var i = 0; i < ACH.length; i++) {
    var a = ACH[i]; if (save.ach[a.id]) continue;
    var ok = false; try { ok = a.cond(); } catch (e) { ok = false; }
    if (ok) { save.ach[a.id] = Date.now(); save.coins += a.coins; toast('AWARD: <b>' + a.name + '</b> +' + a.coins + ' coins'); Sound.play('unlock'); Monetize.track('achievement', { id: a.id }); scheduleSave(); }
  }
}

/* ------------------------------------------------------------------ game state */
var canvas = document.getElementById('c');
var ctx = canvas ? canvas.getContext('2d') : null;
var phase = 'menu';        // menu | playing | paused | over
var run = null;            // current run
var time = 0;              // game time (seconds, only advances while playing)
var wall = 0;              // wall-clock seconds since boot (effects/UI animation)
var aimX = WORLD.w / 2, keys = {}, pointerDown = false, pointerId = -1, adPaused = false, autoStep = true;
var dangerLevel = 0;       // 0..1 for the red glow
var hostIsWeb = true;
var tutorialStep = save.tutorial ? 99 : 0, tutorialT = 0;

function rollTier(rng) {
  var total = 0, i; for (i = 0; i < DROP_TIERS; i++) total += DROP_WEIGHTS[i];
  var r = rng.next() * total;
  for (i = 0; i < DROP_TIERS; i++) { r -= DROP_WEIGHTS[i]; if (r < 0) return i + 1; }
  return 1;
}
function newRun(mode) {
  var seed = mode === 'daily' ? hashStr('neon-merge:' + todayKey()) : (Math.random() * 4294967295) >>> 0;
  var rng = new Rng(seed);
  var r = { mode: mode, seed: seed, rng: rng, dateKey: todayKey(), score: 0, combo: 0, comboT: 0, bestCombo: 0, drops: 0, merges: 0, maxTier: 0, maxBodies: 0,
    cur: 1, next: 1, cooldown: 0.25, queued: false, snap: null, canUndo: false, freeUndo: 1, continued: false, coins: 0, doubled: false, newBest: false, over: false, overT: 0,
    dropped: null, maxOver: 0, startedAt: Date.now(), lastDanger: 0 };
  r.cur = rollTier(rng); r.next = rollTier(rng);
  return r;
}
function startRun(mode) {
  run = newRun(mode);
  world.bodies.length = 0; world.dirty = true;
  particles.length = 0; popups.length = 0; rings.length = 0; flashes.length = 0;
  time = 0; aimX = WORLD.w / 2; dangerLevel = 0; pointerDown = false;
  if (mode === 'daily') { save.daily.played[run.dateKey] = (save.daily.played[run.dateKey] || 0) + 1; pruneDaily(); scheduleSave(); }
  setPhase('playing');
  Monetize.gameplayStart(); Monetize.track('run_start', { mode: mode });
  updateHud();
}
function pruneDaily() {
  var keys = Object.keys(save.daily.best).sort(); while (keys.length > 60) delete save.daily.best[keys.shift()];
  keys = Object.keys(save.daily.played).sort(); while (keys.length > 60) delete save.daily.played[keys.shift()];
}
function setPhase(p) {
  phase = p;
  showScreen(p === 'menu' ? 'scr-menu' : p === 'paused' ? 'scr-pause' : p === 'over' ? 'scr-over' : null);
  var hud = document.getElementById('hud'); if (hud) hud.classList.toggle('hidden', !(p === 'playing' || p === 'paused'));
  if (canvas) canvas.style.cursor = p === 'playing' ? 'crosshair' : 'default';
}
var screens = ['scr-menu', 'scr-pause', 'scr-over', 'scr-skins', 'scr-ach'];
function showScreen(id) {
  for (var i = 0; i < screens.length; i++) { var el = document.getElementById(screens[i]); if (el) el.classList.toggle('hidden', screens[i] !== id); }
  if (id === 'scr-menu') refreshMenu();
}

/* ------------------------------------------------------------------ drops, undo, merges */
function snapshot() {
  return { bodies: world.bodies.map(cloneBody), score: run.score, combo: run.combo, comboT: run.comboT, cur: run.cur, next: run.next, rng: run.rng.s, drops: run.drops, merges: run.merges, maxTier: run.maxTier };
}
function restore(sn) {
  world.bodies = sn.bodies.map(cloneBody); world.dirty = true;
  run.score = sn.score; run.combo = sn.combo; run.comboT = sn.comboT; run.cur = sn.cur; run.next = sn.next; run.rng.s = sn.rng; run.drops = sn.drops; run.merges = sn.merges; run.maxTier = sn.maxTier;
  for (var i = 0; i < world.bodies.length; i++) { world.bodies[i].overT = 0; }
  run.dropped = null; run.cooldown = 0.2; dangerLevel = 0;
  particles.length = 0; popups.length = 0; rings.length = 0;
}
function canDrop() { return phase === 'playing' && run && run.cooldown <= 0 && !adPaused; }
function drop(x, force) {
  if (!run || phase !== 'playing') return false;
  if (!force && adPaused) return false;
  if (!force && run.cooldown > 0) { if (run.cooldown <= 0.2) run.queued = true; return false; } // input buffer
  var tier = run.cur, r = TIERS[tier - 1].r;
  x = clamp(typeof x === 'number' ? x : aimX, r, WORLD.w - r);
  run.snap = snapshot(); run.canUndo = true;
  var b = addBody(new Body(tier, x, WORLD.dropY)); b.born = time; b.vy = 40;
  run.dropped = b; run.drops++; save.stats.drops++;
  run.cur = run.next; run.next = rollTier(run.rng); run.cooldown = DROP_COOLDOWN;
  Sound.play('drop');
  if (tutorialStep === 0) { tutorialStep = 1; tutorialT = 0; }
  updateHud();
  return true;
}
function doUndo() {
  if (!run || !run.canUndo || !run.snap || phase !== 'playing') return false;
  restore(run.snap); run.snap = null; run.canUndo = false;
  save.stats.undos++; scheduleSave();
  Sound.play('undo'); spawnFlash('#3cf0ff', 0.18); toast('UNDONE');
  checkAchievements(); updateHud();
  return true;
}
function clearSmallest(count) {
  if (!run || phase !== 'playing' || world.bodies.length === 0) return 0;
  var list = world.bodies.slice().filter(function (b) { return b.touched; });
  list.sort(function (a, b) { return a.tier - b.tier || a.y - b.y; });
  var n = Math.min(count, list.length);
  for (var i = 0; i < n; i++) { var b = list[i]; popBody(b, '#ffd23c'); removeBody(b); }
  wakeAll(); run.canUndo = false; run.snap = null;
  for (var k = 0; k < world.bodies.length; k++) world.bodies[k].overT = 0;
  Sound.play('zap'); addShake(6);
  return n;
}
function popBody(b, color) {
  spawnParticles(b.x, b.y, color || TIERS[b.tier - 1].color, 10 + b.tier * 2, 220 + b.tier * 20, 3, 0.5);
  spawnRing(b.x, b.y, b.r, color || TIERS[b.tier - 1].color, 3);
}
function processMerges() {
  var m = world.merges; if (!m.length) return;
  for (var i = 0; i < m.length; i += 2) {
    var a = m[i], b = m[i + 1];
    if (world.bodies.indexOf(a) < 0 || world.bodies.indexOf(b) < 0) continue;
    var tier = a.tier, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, vx = (a.vx + b.vx) / 2, vy = (a.vy + b.vy) / 2;
    removeBody(a); removeBody(b);
    run.merges++; save.stats.merges++;
    // combo bookkeeping
    run.combo = run.comboT > 0 ? run.combo + 1 : 1; run.comboT = COMBO_WINDOW;
    if (run.combo > run.bestCombo) run.bestCombo = run.combo;
    if (run.combo > save.stats.bestCombo) save.stats.bestCombo = run.combo;
    var mult = 1 + 0.25 * Math.min(run.combo - 1, COMBO_MAX_STEPS), pts, color; // caps at x3
    if (tier >= MAX_TIER) { // supernova: both suns vanish
      pts = Math.round(SUN_BONUS * mult); color = '#ffffff';
      spawnParticles(x, y, '#fff0a8', 160, 700, 6, 1.2); spawnParticles(x, y, '#ff3ca6', 60, 500, 4, 1.0);
      spawnRing(x, y, 118, '#ffffff', 10); spawnRing(x, y, 60, '#ffd23c', 6); spawnFlash('#ffffff', 0.75); addShake(22);
      spawnPopup(x, y - 40, 'SUPERNOVA!', '#ffd23c', 1.8);
      Sound.play('sun'); Monetize.happyTime(); Monetize.track('supernova');
    } else {
      var nt = tier + 1, T = TIERS[nt - 1];
      pts = Math.round(T.pts * mult); color = T.color;
      var nb = addBody(new Body(nt, x, y)); nb.vx = vx; nb.vy = vy - 30; nb.born = time; nb.touched = true;
      spawnParticles(x, y, T.color, 14 + nt * 3, 160 + nt * 28, 2.5 + nt * 0.25, 0.55 + nt * 0.03);
      spawnRing(x, y, T.r, T.color, 3 + nt * 0.4);
      if (nt >= 7) addShake(Math.min(16, (nt - 6) * 3.2));
      if (nt > run.maxTier) run.maxTier = nt;
      if (nt > save.stats.maxTier) save.stats.maxTier = nt;
      if (nt === MAX_TIER) { save.stats.suns++; spawnFlash('#fff0a8', 0.55); spawnPopup(x, y - T.r - 10, 'NEON SUN!', '#ffd23c', 1.6); Sound.play('sun'); Monetize.happyTime(); Monetize.track('neon_sun'); }
      else Sound.play('merge', { tier: nt, combo: run.combo });
    }
    run.score += pts;
    spawnPopup(x, y - 10, '+' + fmt(pts), color, 1 + Math.min(0.6, tier * 0.06));
    if (run.combo >= 2) { spawnPopup(x, y - 30 - TIERS[Math.min(tier, MAX_TIER - 1)].r * 0.6, 'COMBO x' + run.combo, '#ff3ca6', 0.9 + Math.min(0.5, run.combo * 0.06)); Sound.play('combo', { n: run.combo }); }
    if (tutorialStep === 1) { tutorialStep = 2; tutorialT = 0; }
    wakeAll();
  }
  m.length = 0;
  if (run.score > save.best && !run.newBest && save.best > 0) { run.newBest = true; spawnPopup(WORLD.w / 2, 120, 'NEW BEST!', '#ffd23c', 1.6); Sound.play('best'); Monetize.happyTime(); }
  checkAchievements(); updateHud();
}

/* ------------------------------------------------------------------ per-frame update */
var STEP = 1 / 60;
function update(dt) {
  if (!run || phase !== 'playing') return;
  time += dt;
  if (run.cooldown > 0) { run.cooldown -= dt; if (run.cooldown <= 0 && run.queued) { run.queued = false; drop(aimX); } }
  if (run.comboT > 0) { run.comboT -= dt; if (run.comboT <= 0) run.combo = 0; }
  if (keys.left || keys.right) { var r = TIERS[run.cur - 1].r; aimX = clamp(aimX + ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * 420 * dt, r, WORLD.w - r); }
  if (tutorialStep < 99) tutorialT += dt;
  if (tutorialStep === 2 && tutorialT > 4) { tutorialStep = 99; save.tutorial = true; scheduleSave(); }

  physicsStep(dt);
  if (run.dropped && run.dropped.touched) { Sound.play('land'); run.dropped = null; }
  processMerges();

  // danger & game over
  var bs = world.bodies, maxOver = 0, near = false;
  for (var i = 0; i < bs.length; i++) {
    var b = bs[i];
    if (b.touched && b.y - b.r < 0) { b.overT += dt; if (b.overT > maxOver) maxOver = b.overT; }
    else b.overT = 0;
    if (b.touched && b.y - b.r < 60) near = true;
  }
  if (bs.length > run.maxBodies) run.maxBodies = bs.length;
  run.maxOver = maxOver;
  var dl = maxOver > OVER_WARN ? clamp((maxOver - OVER_WARN) / (OVER_LIMIT - OVER_WARN), 0.25, 1) : (near ? 0.12 : 0);
  dangerLevel += (dl - dangerLevel) * Math.min(1, dt * 8);
  if (maxOver > OVER_WARN && time - run.lastDanger > 0.5) { run.lastDanger = time; Sound.play('warn'); }
  var clearBtn = document.getElementById('btn-clear'); if (clearBtn) clearBtn.classList.toggle('hidden', !(near || maxOver > 0));
  if (maxOver >= OVER_LIMIT) gameOver();
}

/* ------------------------------------------------------------------ game over / continue */
function computeCoins() { return Math.floor(run.score / COIN_DIVISOR) + (run.mode === 'daily' ? 25 : 0); }
function gameOver() {
  if (!run || phase !== 'playing') return;
  run.over = true; run.canUndo = false;
  Monetize.gameplayStop(); Sound.play('over'); addShake(10); spawnFlash('#ff3c5c', 0.35);
  for (var i = 0; i < world.bodies.length; i++) { var b = world.bodies[i]; if (b.y - b.r < 0) popBody(b, '#ff4c5c'); }
  run.coins = computeCoins(); save.coins += run.coins;
  var isBest = run.score > save.best; if (isBest) { save.best = run.score; Monetize.happyTime(); }
  if (run.mode === 'daily') { var k = run.dateKey; if (run.score > (save.daily.best[k] || 0)) save.daily.best[k] = run.score; save.stats.dailies++; }
  save.stats.games++;
  checkAchievements(); writeSave();
  Monetize.track('game_over', { score: run.score, mode: run.mode, drops: run.drops, maxTier: run.maxTier });
  fillOverScreen(isBest);
  setPhase('over');
  if (isBest && save.stats.games > 1) Sound.play('best');
}
function fillOverScreen(isBest) {
  var $ = function (id) { return document.getElementById(id); };
  $('over-newbest').classList.toggle('hidden', !isBest);
  $('over-title').textContent = run.mode === 'daily' ? 'DAILY COMPLETE' : 'GAME OVER';
  $('over-score').textContent = fmt(run.score);
  $('over-best').textContent = fmt(run.mode === 'daily' ? (save.daily.best[run.dateKey] || run.score) : save.best);
  $('over-tier').textContent = run.maxTier ? TIERS[run.maxTier - 1].name.toUpperCase() : '-';
  $('over-merges').textContent = fmt(run.merges);
  $('over-combo').textContent = 'x' + run.bestCombo;
  $('over-coins').textContent = fmt(run.coins);
  $('btn-double').classList.toggle('hidden', run.doubled || run.coins <= 0);
  $('btn-continue').classList.toggle('hidden', run.continued);
}
function continueRun() {
  if (!run || phase !== 'over' || run.continued) return false;
  run.continued = true; save.stats.continues++;
  var removed = 0;
  for (var i = world.bodies.length - 1; i >= 0; i--) { var b = world.bodies[i]; if (b.y - b.r < 70) { popBody(b, '#5cff8f'); removeBody(b); removed++; } }
  if (removed === 0) { // nothing above: clear the top third as a fallback
    var list = world.bodies.slice().sort(function (a, c) { return a.y - c.y; }).slice(0, Math.max(1, Math.ceil(world.bodies.length / 3)));
    for (var k = 0; k < list.length; k++) { popBody(list[k], '#5cff8f'); removeBody(list[k]); }
  }
  for (var j = 0; j < world.bodies.length; j++) world.bodies[j].overT = 0;
  wakeAll(); run.over = false; run.maxOver = 0; dangerLevel = 0; run.cooldown = 0.6; run.canUndo = false; run.snap = null;
  Sound.play('zap'); spawnFlash('#5cff8f', 0.3);
  setPhase('playing'); Monetize.gameplayStart(); Monetize.track('continue');
  updateHud();
  return true;
}

/* ------------------------------------------------------------------ rewarded / interstitial */
var adBusy = false;
function rewarded(kind, onOk) {
  if (adBusy) return Promise.resolve(false);
  adBusy = true; Monetize.track('rewarded_request', { kind: kind });
  var p; try { p = Promise.resolve(Monetize.showRewarded()); } catch (e) { p = Promise.resolve(false); }
  return p.then(function (ok) {
    adBusy = false;
    if (ok === true) { Monetize.track('rewarded_granted', { kind: kind }); onOk(); return true; }
    toast('NO REWARD THIS TIME'); return false;
  }, function () { adBusy = false; toast('NO REWARD THIS TIME'); return false; });
}
function interstitialThen(fn) {
  if (adBusy) return; adBusy = true;
  var p; try { p = Promise.resolve(Monetize.showInterstitial()); } catch (e) { p = Promise.resolve(false); }
  var done = false, finish = function () { if (done) return; done = true; adBusy = false; fn(); };
  p.then(finish, finish); setTimeout(finish, 15000); // never strand the player if the SDK hangs
}

/* ------------------------------------------------------------------ toast / hud / menu DOM */
var toastTimer = 0;
function toast(html) {
  var el = document.getElementById('toast'); if (!el) return;
  el.innerHTML = html; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
}
function updateHud() {
  var undo = document.getElementById('btn-undo'), tag = document.getElementById('undo-tag');
  if (undo && run) {
    undo.disabled = !(run.canUndo && phase === 'playing');
    var free = run.freeUndo > 0;
    tag.textContent = free ? 'FREE' : (hostIsWeb ? 'BONUS' : 'AD');
    tag.classList.toggle('ad', !free && !hostIsWeb);
  }
  var ct = document.getElementById('clear-tag'); if (ct) { ct.textContent = hostIsWeb ? 'BONUS' : 'AD'; ct.classList.toggle('ad', !hostIsWeb); }
  ['double-tag', 'continue-tag'].forEach(function (id) { var e = document.getElementById(id); if (e) { e.textContent = hostIsWeb ? 'BONUS' : 'AD'; e.classList.toggle('ad', !hostIsWeb); } });
}
function refreshMenu() {
  var $ = function (id) { return document.getElementById(id); };
  $('m-best').textContent = fmt(save.best); $('m-coins').textContent = fmt(save.coins); $('m-streak').textContent = save.streak.count + 'd';
  var k = todayKey(), db = save.daily.best[k];
  $('daily-sub').textContent = prettyDate(k) + (db ? ' · BEST ' + fmt(db) : ' · SAME ORBS FOR EVERYONE');
  setToggle('tg-sound', Sound.soundOn); setToggle('tg-music', Sound.musicOn); setToggle('tg-sound2', Sound.soundOn); setToggle('tg-music2', Sound.musicOn);
}
function setToggle(id, on) { var el = document.getElementById(id); if (!el) return; el.classList.toggle('off', !on); el.querySelector('b').textContent = on ? 'ON' : 'OFF'; }

/* ------------------------------------------------------------------ skins & awards screens */
function buildSkins() {
  var grid = document.getElementById('skin-grid'); if (!grid) return;
  grid.innerHTML = '';
  document.getElementById('skins-coins').textContent = fmt(save.coins);
  SKINS.forEach(function (sk) {
    var owned = save.skins.indexOf(sk.id) >= 0, selected = save.skin === sk.id, can = save.coins >= sk.cost;
    var card = document.createElement('div');
    card.className = 'skin-card' + (selected ? ' selected' : '') + (owned ? '' : ' locked') + (!owned && !can ? ' cant' : '');
    var cv = document.createElement('canvas'); cv.width = 180; cv.height = 110; card.appendChild(cv);
    var g = cv.getContext('2d');
    g.fillStyle = '#0a0a18'; g.fillRect(0, 0, 180, 110);
    drawOrb(g, 44, 66, 28, 4, sk.id, -0.2, wall, 1, 0.2, 0.1);
    drawOrb(g, 128, 60, 36, 6, sk.id, 0.25, wall, 2, -0.2, 0.1);
    drawOrb(g, 88, 84, 18, 2, sk.id, 0, wall, 3, 0, -0.2);
    var name = document.createElement('div'); name.className = 'sk-name'; name.textContent = sk.name; card.appendChild(name);
    var desc = document.createElement('div'); desc.className = 'sk-desc'; desc.textContent = sk.desc; card.appendChild(desc);
    var cta = document.createElement('div'); cta.className = 'sk-cta';
    cta.innerHTML = selected ? 'SELECTED' : owned ? 'SELECT' : '<span class="coin-ico"></span>' + fmt(sk.cost);
    card.appendChild(cta);
    card.addEventListener('click', function () {
      Sound.init(); Sound.play('click');
      if (owned) { save.skin = sk.id; spriteCache = {}; spriteCount = 0; scheduleSave(); buildSkins(); return; }
      if (save.coins >= sk.cost) { save.coins -= sk.cost; save.skins.push(sk.id); save.skin = sk.id; spriteCache = {}; spriteCount = 0; Sound.play('unlock'); toast('UNLOCKED <b>' + sk.name + '</b>'); Monetize.track('skin_unlock', { id: sk.id }); checkAchievements(); writeSave(); buildSkins(); }
      else toast('NEED <b>' + fmt(sk.cost - save.coins) + '</b> MORE COINS');
    });
    grid.appendChild(card);
  });
}
function buildAch() {
  var list = document.getElementById('ach-list'); if (!list) return;
  list.innerHTML = ''; var done = 0;
  ACH.forEach(function (a) {
    var ok = !!save.ach[a.id]; if (ok) done++;
    var el = document.createElement('div'); el.className = 'ach' + (ok ? ' done' : '');
    el.innerHTML = '<div class="ach-ico">' + (ok ? a.ico : '?') + '</div><div class="ach-txt"><div class="ach-name">' + a.name + '</div><div class="ach-desc">' + a.desc + '</div></div><div class="ach-rw">' + (ok ? 'DONE' : '+' + a.coins) + '</div>';
    list.appendChild(el);
  });
  document.getElementById('ach-count').textContent = done + '/' + ACH.length;
}

/* ------------------------------------------------------------------ streak */
function applyStreak() {
  var t = todayKey(), y = yesterdayKey(), s = save.streak;
  if (s.last === t) return;
  s.count = s.last === y ? s.count + 1 : 1; s.last = t;
  if (s.bonusDay !== t) { s.bonusDay = t; var bonus = 30 + 15 * Math.min(s.count, 10); save.coins += bonus; setTimeout(function () { toast('DAY ' + s.count + ' STREAK <b>+' + bonus + ' COINS</b>'); }, 900); }
  checkAchievements(); scheduleSave();
}

/* ------------------------------------------------------------------ layout */
var L = { s: 1, ox: 0, oy: 0, wide: false, cw: 0, ch: 0, dpr: 1 };
var bgCanvas = null, stars = [];
function resize() {
  if (!canvas) return;
  var cw = Math.max(200, window.innerWidth || document.documentElement.clientWidth), ch = Math.max(200, window.innerHeight || document.documentElement.clientHeight);
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  L.cw = cw; L.ch = ch; L.dpr = dpr; bgCanvas = null;
  layout();
}
function layout() {
  var cw = L.cw, ch = L.ch, wide = cw / ch > 1.15, s;
  L.wide = wide;
  if (wide) { s = Math.min(ch / 680, cw / 1120); L.oy = ch - 30 * s - WORLD.h * s; }
  else { s = Math.min(cw / 480, ch / 740); var hl = ch / s; var top = Math.min(Math.max((hl - 500) / 2 + 50, 220), hl - 36 - 500); L.oy = top * s; }
  L.s = s; L.ox = (cw - WORLD.w * s) / 2;
  if (stars.length === 0) for (var i = 0; i < 110; i++) stars.push({ x: Math.random(), y: Math.random(), r: 0.4 + Math.random() * 1.3, p: Math.random() * 6.28, sp: 0.5 + Math.random() * 1.5 });
}
function sx(x) { return L.ox + x * L.s; }
function sy(y) { return L.oy + y * L.s; }
function fontStr(px, weight) { return (weight || 700) + ' ' + Math.round(px) + 'px "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif'; }
function label(str, x, y, px, color, align, weight, spacing, glow) {
  ctx.font = fontStr(px, weight); ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  try { ctx.letterSpacing = (spacing || 0) + 'px'; } catch (e) {}
  if (glow) { ctx.shadowBlur = glow; ctx.shadowColor = color; }
  ctx.fillStyle = color; ctx.fillText(str, x, y); ctx.shadowBlur = 0;
  try { ctx.letterSpacing = '0px'; } catch (e2) {}
}

/* ------------------------------------------------------------------ render */
function drawBackground() {
  var cw = L.cw, ch = L.ch;
  if (!bgCanvas) {
    bgCanvas = document.createElement('canvas'); bgCanvas.width = Math.max(1, Math.round(cw / 2)); bgCanvas.height = Math.max(1, Math.round(ch / 2));
    var g = bgCanvas.getContext('2d'), w = bgCanvas.width, h = bgCanvas.height, m = Math.max(w, h);
    g.fillStyle = '#0a0a18'; g.fillRect(0, 0, w, h);
    var blobs = [[0.15, 0.2, 0.55, '#ff3ca6', 0.16], [0.85, 0.75, 0.6, '#3cf0ff', 0.13], [0.5, 0.5, 0.75, '#5a3cff', 0.12], [0.8, 0.1, 0.35, '#ffd23c', 0.06]];
    for (var i = 0; i < blobs.length; i++) { var b = blobs[i], rg = g.createRadialGradient(b[0] * w, b[1] * h, 0, b[0] * w, b[1] * h, b[2] * m); rg.addColorStop(0, rgba(b[3], b[4])); rg.addColorStop(1, rgba(b[3], 0)); g.fillStyle = rg; g.fillRect(0, 0, w, h); }
    var vg = g.createRadialGradient(w / 2, h / 2, m * 0.25, w / 2, h / 2, m * 0.8); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bgCanvas, 0, 0, cw, ch);
  ctx.fillStyle = '#ffffff';
  for (var k = 0; k < stars.length; k++) { var st = stars[k], a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(wall * st.sp + st.p)); ctx.globalAlpha = a * 0.8; ctx.beginPath(); ctx.arc(st.x * cw, st.y * ch, st.r, 0, 6.2832); ctx.fill(); }
  ctx.globalAlpha = 1;
}
function drawContainer() {
  var s = L.s, x0 = sx(0), y0 = sy(0), x1 = sx(WORLD.w), y1 = sy(WORLD.h), lw = Math.max(2, 3 * s);
  // glass interior
  var g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(30,36,90,0.22)'); g.addColorStop(1, 'rgba(18,22,60,0.5)');
  ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = 'rgba(60,240,255,0.05)'; ctx.lineWidth = 1; ctx.beginPath();
  for (var gx = 50; gx < WORLD.w; gx += 50) { ctx.moveTo(sx(gx), y0); ctx.lineTo(sx(gx), y1); }
  for (var gy = 50; gy < WORLD.h; gy += 50) { ctx.moveTo(x0, sy(gy)); ctx.lineTo(x1, sy(gy)); }
  ctx.stroke();
  // danger glow inside the top of the container
  if (dangerLevel > 0.02) { var dg = ctx.createLinearGradient(0, y0, 0, y0 + 120 * s); dg.addColorStop(0, 'rgba(255,60,90,' + (0.45 * dangerLevel * (0.75 + 0.25 * Math.sin(wall * 9))) + ')'); dg.addColorStop(1, 'rgba(255,60,90,0)'); ctx.fillStyle = dg; ctx.fillRect(x0, y0, x1 - x0, 120 * s); }
  // walls (neon) with faint extensions above the line
  var wallCol = dangerLevel > 0.3 ? mix('#3cf0ff', '#ff3c5c', (dangerLevel - 0.3) / 0.7) : '#3cf0ff';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  var ext = ctx.createLinearGradient(0, y0 - 110 * s, 0, y0); ext.addColorStop(0, rgba('#3cf0ff', 0)); ext.addColorStop(1, rgba('#3cf0ff', 0.35));
  ctx.strokeStyle = ext; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0 - 110 * s); ctx.lineTo(x0, y0); ctx.moveTo(x1, y0 - 110 * s); ctx.lineTo(x1, y0); ctx.stroke();
  ctx.shadowBlur = 14 * s; ctx.shadowColor = wallCol; ctx.strokeStyle = wallCol; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y0); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1, lw * 0.35); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y0); ctx.stroke();
  // danger line
  // cyan when safe, blending to red only once an orb is actually over the line
  var lineMix = clamp((dangerLevel - 0.1) * 1.6, 0, 1), lc = hexToRgb('#3cf0ff'), rc = hexToRgb('#ff3c5c');
  var lineCol = 'rgba(' + Math.round(lerp(lc[0], rc[0], lineMix)) + ',' + Math.round(lerp(lc[1], rc[1], lineMix)) + ',' + Math.round(lerp(lc[2], rc[2], lineMix)) + ',' + (0.45 + 0.55 * lineMix) + ')';
  ctx.setLineDash([8 * s, 7 * s]); ctx.lineDashOffset = -wall * 30 * s; ctx.strokeStyle = lineCol; ctx.lineWidth = Math.max(1.5, 2 * s);
  if (dangerLevel > 0.05) { ctx.shadowBlur = 12 * s * dangerLevel; ctx.shadowColor = '#ff3c5c'; }
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
  if (dangerLevel > 0.3 && phase === 'playing') label('DANGER', (x0 + x1) / 2, y0 - 14 * s, 13 * s, rgba('#ff5c6c', 0.6 + 0.4 * Math.sin(wall * 10)), 'center', 900, 4 * s, 10 * s);
}
function drawBodies() {
  var bs = world.bodies, s = L.s, skin = save.skin, t = wall;
  var lxSrc = run ? aimX : WORLD.w / 2;
  for (var i = 0; i < bs.length; i++) {
    var b = bs[i], R = b.r * s, age = time - b.born, sc = 1;
    if (age >= 0 && age < 0.28 && b.born > 0) { var k = age / 0.28; sc = 0.55 + 0.45 * (1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2)); }
    var lookX = clamp((lxSrc - b.x) / 220, -1, 1), lookY = clamp((WORLD.dropY - b.y) / 420, -1, 0.3);
    if (b.overT > OVER_WARN) { ctx.save(); ctx.globalAlpha = 0.6 * Math.abs(Math.sin(wall * 10)); ctx.fillStyle = '#ff3c5c'; ctx.beginPath(); ctx.arc(sx(b.x), sy(b.y), R * 1.18 * sc, 0, 6.2832); ctx.fill(); ctx.restore(); }
    drawOrb(ctx, sx(b.x), sy(b.y), R, b.tier, skin, b.ang, t, b.face, lookX, lookY, sc);
  }
}
function landingY(x, r) {
  var best = WORLD.h - r, bs = world.bodies;
  for (var i = 0; i < bs.length; i++) { var b = bs[i], dx = Math.abs(b.x - x), rs = b.r + r; if (dx < rs) { var y = b.y - Math.sqrt(rs * rs - dx * dx); if (y < best) best = y; } }
  return Math.max(WORLD.dropY, best);
}
function drawPreview() {
  if (!run) return;
  var s = L.s, tier = run.cur, T = TIERS[tier - 1], r = T.r, x = clamp(aimX, r, WORLD.w - r);
  var appear = run.cooldown > 0 ? 1 - clamp(run.cooldown / DROP_COOLDOWN, 0, 1) : 1;
  if (appear < 0.3) return;
  var k = (appear - 0.3) / 0.7, sc = 0.5 + 0.5 * Math.min(1, k * 1.15), bob = Math.sin(wall * 3) * 2 * s;
  var py = sy(WORLD.dropY) + bob, px = sx(x);
  // guide line + ghost
  var ly = landingY(x, r);
  ctx.save(); ctx.globalAlpha = 0.28 * k; ctx.setLineDash([6 * s, 8 * s]); ctx.strokeStyle = T.color; ctx.lineWidth = Math.max(1, 1.5 * s);
  ctx.beginPath(); ctx.moveTo(px, py + r * s * sc); ctx.lineTo(px, sy(ly)); ctx.stroke(); ctx.setLineDash([]);
  ctx.globalAlpha = 0.14 * k; ctx.fillStyle = T.color; ctx.beginPath(); ctx.arc(px, sy(ly), r * s, 0, 6.2832); ctx.fill();
  ctx.restore();
  // held orb + holder arc
  ctx.save(); ctx.globalAlpha = 0.35; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, 1.5 * s); ctx.beginPath(); ctx.arc(px, py, r * s * sc + 6 * s, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); ctx.restore();
  drawOrb(ctx, px, py, r * s, tier, save.skin, 0, wall, 7, 0, 0.6, sc);
}
function drawEffects() {
  var s = L.s, i;
  for (i = 0; i < rings.length; i++) { var rg = rings[i], k = rg.t / rg.life; ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = rg.color; ctx.lineWidth = Math.max(1, rg.width * (1 - k) * s); ctx.shadowBlur = 10 * s; ctx.shadowColor = rg.color; ctx.beginPath(); ctx.arc(sx(rg.x), sy(rg.y), lerp(rg.r0, rg.r1, Math.sqrt(k)) * s, 0, 6.2832); ctx.stroke(); }
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'lighter';
  for (i = 0; i < particles.length; i++) { var p = particles[i], pk = 1 - p.t / p.life; ctx.globalAlpha = pk; ctx.fillStyle = p.color; var ps = p.size * s * (0.5 + pk * 0.5); ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), ps, 0, 6.2832); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  for (i = 0; i < popups.length; i++) { var pu = popups[i], uk = pu.t / pu.life, rise = 46 * s * (1 - Math.pow(1 - uk, 2)); var pop = uk < 0.15 ? 0.6 + uk / 0.15 * 0.5 : 1.1 - (uk - 0.15) * 0.1; ctx.globalAlpha = uk > 0.6 ? 1 - (uk - 0.6) / 0.4 : 1; label(pu.text, sx(pu.x), sy(pu.y) - rise, 17 * s * pu.scale * pop, pu.color, 'center', 900, 1.5 * s, 12 * s); }
  ctx.globalAlpha = 1;
}
function drawFlashes() { for (var i = 0; i < flashes.length; i++) { var f = flashes[i]; ctx.globalAlpha = f.a * (1 - f.t / f.life); ctx.fillStyle = f.color; ctx.fillRect(0, 0, L.cw, L.ch); } ctx.globalAlpha = 1; }
function drawLadder(cx, cy, vertical, span) {
  var s = L.s, n = MAX_TIER, reached = run ? Math.max(run.maxTier, DROP_TIERS) : DROP_TIERS;
  var tot = 0, radii = [], i; for (i = 0; i < n; i++) { radii.push((4.2 + i * 1.25) * s); tot += radii[i] * 2 + 7 * s; }
  var scale = Math.min(1, span / tot), pos = -tot * scale / 2;
  for (i = 0; i < n; i++) {
    var R = radii[i] * scale, c = pos + R + 3.5 * s * scale, x = vertical ? cx : cx + c, y = vertical ? cy + c : cy;
    pos += (R * 2 + 7 * s * scale);
    var lit = i + 1 <= reached; ctx.globalAlpha = lit ? 1 : 0.22;
    drawOrb(ctx, x, y, R, i + 1, save.skin, 0, wall, i, 0, 0);
    if (run && run.maxTier === i + 1 && run.maxTier > DROP_TIERS) { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(wall * 5); ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = Math.max(1, 1.5 * s); ctx.beginPath(); ctx.arc(x, y, R + 4 * s, 0, 6.2832); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
}
function drawHud() {
  if (!run) return;
  var s = L.s, cw = L.cw, u = Math.max(0.7, s);
  var best = run.mode === 'daily' ? Math.max(save.daily.best[run.dateKey] || 0, run.score) : Math.max(save.best, run.score);
  var scoreCol = run.newBest ? '#ffd23c' : '#ffffff';
  if (!L.wide) {
    label('SCORE', cw / 2, 14 + 6 * u, 10 * u, 'rgba(60,240,255,0.85)', 'center', 800, 3 * u);
    label(fmt(run.score), cw / 2, 40 * u + 6, 34 * u, scoreCol, 'center', 900, 1 * u, 6 * u);
    var rowY = Math.max(96, sy(0) - 150 * s), lx = sx(0) + 6 * s, rx = sx(WORLD.w) - 6 * s;
    label('BEST', lx, rowY, 10 * u, 'rgba(154,163,199,0.9)', 'left', 800, 2.5 * u);
    label(fmt(best), lx, rowY + 17 * u, 16 * u, '#ffffff', 'left', 800, 0.5 * u);
    label('NEXT', rx, rowY, 10 * u, 'rgba(154,163,199,0.9)', 'right', 800, 2.5 * u);
    var nr = TIERS[run.next - 1].r; var nR = Math.min(nr, 26) * s * 0.9;
    ctx.globalAlpha = 0.25; ctx.strokeStyle = '#3cf0ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(rx - 22 * u, rowY + 28 * u, 24 * u, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
    drawOrb(ctx, rx - 22 * u, rowY + 28 * u, nR, run.next, save.skin, 0, wall, 11, 0, 0.4);
    if (run.mode === 'daily') label('DAILY · ' + prettyDate(run.dateKey), cw / 2, sy(WORLD.h) + 16 * s, 10 * u, 'rgba(255,60,166,0.9)', 'center', 800, 3 * u);
    var bottomRoom = (L.ch - sy(WORLD.h)) / s;
    if (bottomRoom >= 80) drawLadder(cw / 2, sy(WORLD.h) + (run.mode === 'daily' ? 56 : 44) * s, false, 380 * s);
  } else {
    var lcx = sx(0) - 150 * s, rcx = sx(WORLD.w) + 150 * s, top = sy(0) + 10 * s;
    label('SCORE', lcx, top, 12 * u, 'rgba(60,240,255,0.85)', 'center', 800, 4 * u);
    label(fmt(run.score), lcx, top + 32 * u, 40 * u, scoreCol, 'center', 900, 1 * u, 7 * u);
    label('BEST', lcx, top + 78 * u, 11 * u, 'rgba(154,163,199,0.9)', 'center', 800, 3 * u);
    label(fmt(best), lcx, top + 100 * u, 20 * u, '#ffffff', 'center', 800, 0.5 * u);
    label(run.mode === 'daily' ? 'DAILY · ' + prettyDate(run.dateKey) : 'CLASSIC', lcx, top + 136 * u, 11 * u, run.mode === 'daily' ? 'rgba(255,60,166,0.9)' : 'rgba(154,163,199,0.7)', 'center', 800, 3 * u);
    label('NEXT', rcx, top, 12 * u, 'rgba(154,163,199,0.9)', 'center', 800, 4 * u);
    ctx.globalAlpha = 0.25; ctx.strokeStyle = '#3cf0ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(rcx, top + 52 * u, 36 * u, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
    drawOrb(ctx, rcx, top + 52 * u, Math.min(TIERS[run.next - 1].r, 30) * s, run.next, save.skin, 0, wall, 11, 0, 0.4);
    label('ORBS', rcx, top + 112 * u, 11 * u, 'rgba(154,163,199,0.9)', 'center', 800, 3 * u);
    drawLadder(rcx, top + 128 * u + (WORLD.h * s - 150 * u) / 2, true, WORLD.h * s - 150 * u);
    if (run.combo >= 2) { var pk2 = 1 + 0.08 * Math.sin(wall * 14); label('COMBO x' + run.combo, lcx, top + 190 * u, 22 * u * pk2, '#ff3ca6', 'center', 900, 2 * u, 14 * u); }
  }
  if (run.combo >= 2 && !L.wide) { var pk = 1 + 0.08 * Math.sin(wall * 14); label('COMBO x' + run.combo, cw / 2, sy(0) - 22 * s, 18 * u * pk, '#ff3ca6', 'center', 900, 2 * u, 12 * u); }
  // tutorial
  if (tutorialStep < 99 && phase === 'playing') {
    var msg = tutorialStep === 0 ? (L.wide ? 'MOVE TO AIM · CLICK TO DROP' : 'DRAG TO AIM · RELEASE TO DROP') : tutorialStep === 1 ? 'TOUCH TWO OF A KIND TO MERGE' : 'KEEP THE STACK BELOW THE LINE';
    var ta = 0.55 + 0.45 * Math.sin(wall * 3);
    label(msg, (sx(0) + sx(WORLD.w)) / 2, sy(0) + 130 * s, 13 * u, 'rgba(255,255,255,' + ta + ')', 'center', 800, 3 * u, 10 * u);
    if (tutorialStep === 0) label('▼', (sx(0) + sx(WORLD.w)) / 2, sy(0) + 155 * s + Math.sin(wall * 4) * 4 * s, 14 * u, 'rgba(60,240,255,' + ta + ')', 'center', 800, 0);
  }
}
function render() {
  if (!ctx) return;
  ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  drawBackground();
  ctx.save(); ctx.translate(shake.x, shake.y);
  drawContainer(); drawBodies();
  if (phase === 'playing' || phase === 'paused') drawPreview();
  drawEffects();
  ctx.restore();
  if (phase !== 'menu') drawHud();
  drawFlashes();
}

/* ------------------------------------------------------------------ menu ambience */
var demoT = 0;
function menuDemoStep(dt) {
  demoT += dt;
  if (demoT > 0.9 && world.bodies.length < 14) { demoT = 0; var b = addBody(new Body(1 + Math.floor(Math.random() * 5), 40 + Math.random() * 320, WORLD.dropY)); b.born = -1; }
  physicsStep(dt);
  var m = world.merges;
  for (var i = 0; i < m.length; i += 2) {
    var a = m[i], c = m[i + 1]; if (world.bodies.indexOf(a) < 0 || world.bodies.indexOf(c) < 0 || a.tier >= MAX_TIER) continue;
    var nt = a.tier + 1, x = (a.x + c.x) / 2, y = (a.y + c.y) / 2; removeBody(a); removeBody(c);
    var nb = addBody(new Body(nt, x, y)); nb.touched = true; nb.born = -1; spawnParticles(x, y, TIERS[nt - 1].color, 12, 160, 2.5, 0.5); spawnRing(x, y, TIERS[nt - 1].r, TIERS[nt - 1].color, 3); wakeAll();
  }
  m.length = 0;
}
function seedMenuDemo() { world.bodies.length = 0; world.dirty = true; demoT = 10; }

/* ------------------------------------------------------------------ flow */
function pauseGame() {
  if (phase !== 'playing') return;
  setPhase('paused'); Monetize.gameplayStop(); pointerDown = false; keys = {};
  var el = document.getElementById('pause-info'); if (el) el.textContent = 'SCORE ' + fmt(run.score) + ' · ' + (run.mode === 'daily' ? 'DAILY CHALLENGE' : 'CLASSIC');
  refreshMenu();
}
function resumeGame() {
  if (phase !== 'paused') return;
  setPhase('playing'); run.cooldown = Math.max(run.cooldown, 0.25); pointerDown = false; Monetize.gameplayStart(); updateHud();
}
function gotoMenu() {
  if (phase === 'playing') Monetize.gameplayStop();
  run = null; dangerLevel = 0; particles.length = 0; popups.length = 0; rings.length = 0;
  seedMenuDemo(); setPhase('menu');
}

/* ------------------------------------------------------------------ input */
function toWorldX(e) { return (e.clientX - L.ox) / L.s; }
function setAim(x) { if (!run) return; var r = TIERS[run.cur - 1].r; aimX = clamp(x, r, WORLD.w - r); }
function bindInput() {
  canvas.addEventListener('pointerdown', function (e) {
    if (phase !== 'playing') return;
    e.preventDefault(); pointerDown = true; pointerId = e.pointerId; setAim(toWorldX(e)); Sound.init(); Sound.resume();
  });
  window.addEventListener('pointermove', function (e) {
    if (phase !== 'playing') return;
    if (pointerDown || e.pointerType === 'mouse') setAim(toWorldX(e));
  });
  var release = function (e) {
    if (!pointerDown || (e.pointerId !== undefined && e.pointerId !== pointerId)) return;
    pointerDown = false;
    if (phase !== 'playing') return;
    if (e.type === 'pointerup') { setAim(toWorldX(e)); drop(); }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; e.preventDefault(); }
    else if (k === ' ' || k === 'Enter' || k === 'ArrowDown' || k === 's' || k === 'S') {
      e.preventDefault();
      if (phase === 'playing' && !e.repeat) drop();
      else if (phase === 'menu' && k === 'Enter' && !e.repeat) { var pb = document.getElementById('btn-play'); if (pb && !pb.closest('.hidden')) pb.click(); }
    }
    else if (k === 'Escape' || k === 'p' || k === 'P') { if (phase === 'playing') pauseGame(); else if (phase === 'paused') resumeGame(); }
    else if ((k === 'z' || k === 'Z') && phase === 'playing') { var ub = document.getElementById('btn-undo'); if (ub && !ub.disabled) ub.click(); }
  });
  window.addEventListener('keyup', function (e) { var k = e.key; if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false; if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false; });
  window.addEventListener('blur', function () { keys = {}; pointerDown = false; });
  document.addEventListener('visibilitychange', function () { if (document.hidden && phase === 'playing') pauseGame(); });
}

/* ------------------------------------------------------------------ UI wiring */
function on(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', function (e) { Sound.init(); Sound.resume(); Sound.play('click'); fn(e); }); }
function bindUI() {
  on('btn-play', function () { startRun('classic'); });
  on('btn-daily', function () { startRun('daily'); });
  on('btn-skins', function () { buildSkins(); showScreen('scr-skins'); });
  on('btn-ach', function () { buildAch(); showScreen('scr-ach'); });
  on('btn-skins-back', function () { showScreen('scr-menu'); });
  on('btn-ach-back', function () { showScreen('scr-menu'); });
  var tgS = function () { Sound.setSound(!Sound.soundOn); save.settings.sound = Sound.soundOn; scheduleSave(); refreshMenu(); };
  var tgM = function () { Sound.setMusic(!Sound.musicOn); save.settings.music = Sound.musicOn; scheduleSave(); refreshMenu(); };
  on('tg-sound', tgS); on('tg-sound2', tgS); on('tg-music', tgM); on('tg-music2', tgM);
  on('btn-pause', pauseGame); on('btn-resume', resumeGame);
  on('btn-restart', function () { startRun(run ? run.mode : 'classic'); });
  on('btn-quit', gotoMenu);
  on('btn-undo', function () {
    if (!run || !run.canUndo || phase !== 'playing') return;
    if (run.freeUndo > 0) { run.freeUndo--; doUndo(); return; }
    rewarded('undo', doUndo);
  });
  on('btn-clear', function () { if (phase !== 'playing') return; rewarded('clear', function () { clearSmallest(3); toast('CLEARED 3 ORBS'); }); });
  on('btn-double', function () {
    if (!run || run.doubled) return;
    rewarded('double', function () { run.doubled = true; save.coins += run.coins; writeSave(); document.getElementById('over-coins').textContent = fmt(run.coins * 2); document.getElementById('btn-double').classList.add('hidden'); Sound.play('coin'); toast('COINS DOUBLED <b>+' + fmt(run.coins) + '</b>'); });
  });
  on('btn-continue', function () { if (!run || run.continued) return; rewarded('continue', function () { continueRun(); }); });
  on('btn-retry', function () { var mode = run ? run.mode : 'classic'; interstitialThen(function () { startRun(mode); }); });
  on('btn-menu2', function () { interstitialThen(gotoMenu); });
}

/* ------------------------------------------------------------------ demo staging (marketing shots) */
function stageDemo(name) {
  startRun('classic'); autoStep = true; tutorialStep = 99;
  var layoutRows = [[1, 20], [2, 50], [3, 80], [4, 120], [5, 160], [6, 210], [7, 260], [8, 330], [9, 410]];
  function place(tier, x, y) { var b = addBody(new Body(tier, x, y)); b.touched = true; b.born = -1; return b; }
  // bottom-up plausible stack; no two same-tier orbs can touch (else the demo chain-merges itself)
  if (name === 'merge') {
    place(8, 70, 437); place(7, 185, 449); place(6, 280, 459); place(5, 355, 467);   // floor row (no Giants: the merge pair is staged below)
    place(4, 130, 350); place(3, 235, 380); place(2, 320, 400);
  } else {
    place(9, 80, 422); place(8, 210, 437); place(7, 330, 449);                       // row A (floor)
    place(6, 150, 325); place(5, 265, 350); place(4, 360, 372);                      // row B
    place(7, 60, 290); place(3, 205, 270); place(2, 250, 290); place(3, 320, 305);   // row C
    place(1, 120, 250); place(4, 170, 225); place(1, 290, 250); place(2, 365, 262);  // row D
    place(3, 60, 215); place(2, 215, 195);
  }
  void layoutRows;
  run.score = 3485; run.maxTier = 9; run.drops = 64; run.merges = 41; save.best = Math.max(save.best, 5120);
  for (var i = 0; i < 180; i++) { physicsStep(STEP); world.merges.length = 0; }
  wakeAll();
  for (var j = 0; j < 60; j++) { physicsStep(STEP); world.merges.length = 0; }
  if (name === 'merge') {
    // rest a Giant on the stack, drop a second Giant beside it and freeze just after the merge burst
    place(9, 120, 230);
    for (var q = 0; q < 120; q++) { physicsStep(STEP); world.merges.length = 0; }
    run.cur = 9; run.next = 6; aimX = 205; drop(205, true); run.combo = 2; run.comboT = COMBO_WINDOW; run.cur = 3;
    var fired = false, guard = 0;
    while (!fired && guard++ < 400) { var before = run.merges; update(STEP); updateEffects(STEP); if (run.merges > before) fired = true; }
    for (var k = 0; k < 6; k++) { update(STEP); updateEffects(STEP); }
    autoStep = false;
  } else if (name === 'skins') {
    save.coins = 1240; save.skins = ['neon', 'candy', 'planet']; save.skin = 'candy'; spriteCache = {};
    autoStep = false; buildSkins(); showScreen('scr-skins'); document.getElementById('hud').classList.add('hidden');
  } else {
    run.cur = 4; run.next = 2; aimX = 150; run.cooldown = 0;
  }
  updateHud();
}

/* ------------------------------------------------------------------ debug / test API */
function tierCounts() { var c = []; for (var i = 0; i <= MAX_TIER; i++) c.push(0); for (var j = 0; j < world.bodies.length; j++) c[world.bodies[j].tier]++; return c; }
window.__merge = {
  version: VERSION, TIERS: TIERS, WORLD: WORLD, PHYS: PHYS,
  state: function () {
    return { phase: phase, host: Monetize.host, score: run ? run.score : 0, best: save.best, coins: save.coins, cur: run ? run.cur : 0, next: run ? run.next : 0, canDrop: canDrop(), cooldown: run ? run.cooldown : 0,
      combo: run ? run.combo : 0, bestCombo: run ? run.bestCombo : 0, drops: run ? run.drops : 0, merges: run ? run.merges : 0, maxTier: run ? run.maxTier : 0, maxOver: run ? run.maxOver : 0, dangerLevel: dangerLevel,
      canUndo: !!(run && run.canUndo), freeUndo: run ? run.freeUndo : 0, continued: !!(run && run.continued), mode: run ? run.mode : null, seed: run ? run.seed : 0,
      tierCounts: tierCounts(), bodyCount: world.bodies.length, sleeping: world.bodies.filter(function (b) { return b.sleeping; }).length,
      bodies: world.bodies.map(function (b) { return { id: b.id, tier: b.tier, x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: b.r, sleeping: b.sleeping, overT: b.overT, touched: b.touched }; }),
      save: JSON.parse(JSON.stringify(save)), tutorialStep: tutorialStep };
  },
  start: function (mode) { Sound.init(); startRun(mode || 'classic'); },
  drop: function (x, force) { return drop(x, force); },
  setCurrent: function (t) { if (run) run.cur = clamp(t | 0, 1, MAX_TIER); },
  setNext: function (t) { if (run) run.next = clamp(t | 0, 1, MAX_TIER); },
  spawn: function (tier, x, y) { var b = addBody(new Body(clamp(tier | 0, 1, MAX_TIER), x, y)); b.born = time; return b.id; },
  tick: function (seconds) { var n = Math.max(1, Math.round((seconds || STEP) / STEP)); for (var i = 0; i < n; i++) { if (phase === 'playing') update(STEP); updateEffects(STEP); if (phase !== 'playing') break; } return phase; },
  setAuto: function (on) { autoStep = !!on; return autoStep; },
  undo: function () { return doUndo(); },
  clear3: function () { return clearSmallest(3); },
  forceGameOver: function () { gameOver(); return phase; },
  continueRun: function () { return continueRun(); },
  pause: pauseGame, resume: resumeGame, menu: gotoMenu,
  stage: stageDemo,
  settled: function () { for (var i = 0; i < world.bodies.length; i++) { var b = world.bodies[i]; if (!b.sleeping && (b.vx * b.vx + b.vy * b.vy) > 400) return false; } return true; },
  benchmark: function (n, frames) {
    n = n || 60; frames = frames || 300;
    var saved = world.bodies; world.bodies = []; world.dirty = true;
    var rng = new Rng(12345), cols = 8;
    for (var i = 0; i < n; i++) { var tier = 1 + Math.floor(rng.next() * 6), col = i % cols, row = Math.floor(i / cols); addBody(new Body(tier, 30 + col * 48 + rng.next() * 6, 470 - row * 55 - rng.next() * 10)); }
    for (var w = 0; w < 90; w++) physicsStep(STEP); // settle (not measured)
    var times = [], sum = 0, max = 0;
    for (var f = 0; f < frames; f++) {
      if (f % 45 === 0) { var b = addBody(new Body(1 + (f % 5), 60 + (f % 7) * 40, WORLD.dropY)); b.vy = 60; if (world.bodies.length > n + 6) removeBody(world.bodies[0]); }
      var t0 = performance.now(); physicsStep(STEP); var ms = performance.now() - t0; times.push(ms); sum += ms; if (ms > max) max = ms;
    }
    var nan = false, escaped = false;
    for (var k = 0; k < world.bodies.length; k++) { var q = world.bodies[k]; if (!isFinite(q.x) || !isFinite(q.y)) nan = true; if (q.x < q.r - 1 || q.x > WORLD.w - q.r + 1 || q.y > WORLD.h - q.r + 1) escaped = true; }
    times.sort(function (a, c) { return a - c; });
    var res = { bodies: world.bodies.length, frames: frames, avgMs: sum / frames, maxMs: max, p95Ms: times[Math.floor(frames * 0.95)], nan: nan, escaped: escaped, substeps: PHYS.substeps };
    world.bodies = saved; world.dirty = true;
    return res;
  }
};
window.NeonMergeArt = { drawOrb: drawOrb, TIERS: TIERS, SKINS: SKINS, getSprite: getSprite };

/* ------------------------------------------------------------------ main loop + boot */
var last = 0, acc = 0, loaded = false;
function frame(ts) {
  requestAnimationFrame(frame);
  if (!last) last = ts;
  var dt = Math.min(0.05, (ts - last) / 1000); last = ts; wall += dt;
  if (!adPaused && autoStep) {
    acc += dt; var steps = 0;
    while (acc >= STEP && steps < 4) {
      if (phase === 'playing') update(STEP); else if (phase === 'menu') menuDemoStep(STEP);
      acc -= STEP; steps++;
    }
    if (steps >= 4) acc = 0;
    updateEffects(dt);
  }
  render();
  if (!loaded) { loaded = true; Monetize.loadingFinished(); }
}
function boot() {
  if (!canvas || !ctx) return;
  resize(); window.addEventListener('resize', resize); window.addEventListener('orientationchange', function () { setTimeout(resize, 50); });
  bindInput(); bindUI();
  Monetize.onAdStart(function () { adPaused = true; Sound.setMuted(true); });
  Monetize.onAdEnd(function () { adPaused = false; Sound.setMuted(false); last = 0; });
  var initP; try { initP = Promise.resolve(Monetize.init({ gameId: SLUG })); } catch (e) { initP = Promise.resolve('web'); }
  initP.then(function (h) { hostIsWeb = (h || Monetize.host) === 'web'; updateHud(); }, function () { hostIsWeb = true; });
  var qs = new URLSearchParams(location.search), demo = qs.get('demo');
  if (!demo) applyStreak();
  refreshMenu(); seedMenuDemo(); setPhase('menu'); updateHud();
  if (demo) { writeSave = function () {}; scheduleSave = function () {}; setTimeout(function () { stageDemo(demo); }, 60); }
  requestAnimationFrame(frame);
}
boot();
})();
