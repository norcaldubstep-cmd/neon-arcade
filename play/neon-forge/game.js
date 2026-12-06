/* ============================================================================
   NEON FORGE — idle star-metal foundry
   Vanilla JS + Canvas + Web Audio. Zero dependencies, no network, no fonts.
   Runs from file://, inside iframes, desktop + touch.
   ============================================================================ */
(function () {
'use strict';

/*BALANCE-START*/
var BALANCE = {
  costGrowth: 1.15,
  tapBase: 1,
  stardustBonus: 0.03,
  achBonus: 0.01,
  streakBonus: 0.03, streakMaxDays: 7, streakMinutes: 10,
  ascend: { minRun: 1e7, divisor: 1.8e5, exp: 0.4 },
  heat: { perTap: 0.05, decayPerSec: 0.12, overdriveSec: 8, cooldownSec: 20, mult: 3 },
  frenzy: { mult: 2, durationSec: 240 },
  timeWarp: { hours: 2, cooldownSec: 1200 },
  fluxWarpMinutes: 15,
  offline: { baseCapH: 2, perLevelH: 2, minShowSec: 60 },
  milestones: [25, 50, 100, 150, 200, 250, 300, 400, 500],
  alloyMilestones: [1e3, 1e6, 1e9, 1e12, 1e15, 1e18, 1e21, 1e24, 1e27, 1e30],
  generators: [
    { id: 'drone',    name: 'Scrap Drone',         cost: 10,     prod: 0.6,   color: '#3cf0ff', shape: 0, desc: 'Scavenges hull fragments from derelict ships.' },
    { id: 'smelter',  name: 'Arc Smelter',         cost: 120,    prod: 5,     color: '#ffd23c', shape: 3, desc: 'Electric arcs melt scrap into glowing Alloy.' },
    { id: 'crucible', name: 'Plasma Crucible',     cost: 1400,   prod: 40,    color: '#ff3ca6', shape: 4, desc: 'Magnetically bottled plasma refines the melt.' },
    { id: 'kiln',     name: 'Fusion Kiln',         cost: 16000,  prod: 300,   color: '#5cff8f', shape: 6, desc: 'Deuterium fire, hotter than the skin of a star.' },
    { id: 'refinery', name: 'Ion Refinery',        cost: 190000, prod: 2400,  color: '#9b7bff', shape: 5, desc: 'Strips impurities atom by atom.' },
    { id: 'press',    name: 'Graviton Press',      cost: 2.3e6,  prod: 19000, color: '#ff8f3c', shape: 8, desc: 'Folds metal under artificial gravity.' },
    { id: 'reactor',  name: 'Antimatter Reactor',  cost: 2.8e7,  prod: 1.5e5, color: '#3cffd9', shape: 7, desc: 'Annihilation powers the entire forge deck.' },
    { id: 'foundry',  name: 'Dark Matter Foundry', cost: 3.5e8,  prod: 1.2e6, color: '#ff5c7a', shape: 1, desc: 'Casts Alloy from the stuff between galaxies.' },
    { id: 'quantum',  name: 'Quantum Forge',       cost: 4.5e9,  prod: 1.0e7, color: '#c8ff3c', shape: 9, desc: 'Smelts every possible Alloy at once.' },
    { id: 'core',     name: 'Singularity Core',    cost: 6.0e10, prod: 9.0e7, color: '#ffffff', shape: 2, desc: 'A tame black hole. Mostly tame.' }
  ],
  upgrades: [
    { id: 'tap1', name: 'Hardened Tongs', desc: 'Tap power x2.', cost: 50, kind: 'tap', mult: 2, unlock: { taps: 10 } },
    { id: 'tap2', name: 'Plasma Hammer', desc: 'Tap power x2.', cost: 2500, kind: 'tap', mult: 2, unlock: { taps: 100 } },
    { id: 'tap3', name: 'Resonant Strikes', desc: 'Each tap also earns 2% of your income per second.', cost: 50000, kind: 'tapPct', pct: 0.02, unlock: { taps: 300 } },
    { id: 'tap4', name: 'Singing Anvil', desc: 'Taps earn a further 3% of income per second.', cost: 5e6, kind: 'tapPct', pct: 0.03, unlock: { upg: 'tap3', taps: 1000 } },
    { id: 'g0a', name: 'Swarm Logic', desc: 'Scrap Drones x2.', cost: 400, kind: 'gen', gen: 0, mult: 2, unlock: { gen: 0, count: 5 } },
    { id: 'g0b', name: 'Drone Hive', desc: 'Scrap Drones x2.', cost: 25000, kind: 'gen', gen: 0, mult: 2, unlock: { gen: 0, count: 25 } },
    { id: 'g1a', name: 'Twin Arcs', desc: 'Arc Smelters x2.', cost: 3000, kind: 'gen', gen: 1, mult: 2, unlock: { gen: 1, count: 5 } },
    { id: 'g1b', name: 'Superconducting Coils', desc: 'Arc Smelters x2.', cost: 120000, kind: 'gen', gen: 1, mult: 2, unlock: { gen: 1, count: 25 } },
    { id: 'g2a', name: 'Magnetic Confinement', desc: 'Plasma Crucibles x2.', cost: 30000, kind: 'gen', gen: 2, mult: 2, unlock: { gen: 2, count: 5 } },
    { id: 'g3a', name: 'Deuterium Feed', desc: 'Fusion Kilns x2.', cost: 350000, kind: 'gen', gen: 3, mult: 2, unlock: { gen: 3, count: 5 } },
    { id: 'g4a', name: 'Ion Cascade', desc: 'Ion Refineries x2.', cost: 4e6, kind: 'gen', gen: 4, mult: 2, unlock: { gen: 4, count: 5 } },
    { id: 'g5a', name: 'Tidal Lock', desc: 'Graviton Presses x2.', cost: 5e7, kind: 'gen', gen: 5, mult: 2, unlock: { gen: 5, count: 5 } },
    { id: 'g6a', name: 'Positron Lattice', desc: 'Antimatter Reactors x2.', cost: 6e8, kind: 'gen', gen: 6, mult: 2, unlock: { gen: 6, count: 5 } },
    { id: 'g7a', name: 'Event Horizon Tap', desc: 'Dark Matter Foundries x2.', cost: 8e9, kind: 'gen', gen: 7, mult: 2, unlock: { gen: 7, count: 5 } },
    { id: 'g8a', name: 'Entangled Cores', desc: 'Quantum Forges x2.', cost: 1e11, kind: 'gen', gen: 8, mult: 2, unlock: { gen: 8, count: 5 } },
    { id: 'g9a', name: 'Hawking Bloom', desc: 'Singularity Cores x2.', cost: 1.3e12, kind: 'gen', gen: 9, mult: 2, unlock: { gen: 9, count: 5 } },
    { id: 'all1', name: 'Thermal Lattice', desc: 'All production +25%.', cost: 10000, kind: 'all', mult: 1.25, unlock: { gensTotal: 20 } },
    { id: 'all2', name: 'Neon Coolant', desc: 'All production +25%.', cost: 1e6, kind: 'all', mult: 1.25, unlock: { gensTotal: 60 } },
    { id: 'all3', name: 'Stellar Catalyst', desc: 'All production +50%.', cost: 2.5e8, kind: 'all', mult: 1.5, unlock: { gensTotal: 120 } },
    { id: 'all4', name: 'Forge Hymn', desc: 'All production +50%.', cost: 5e10, kind: 'all', mult: 1.5, unlock: { gensTotal: 200 } },
    { id: 'heat1', name: 'Bellows', desc: 'Taps build Heat 50% faster.', cost: 5000, kind: 'heatTap', mult: 1.5, unlock: { od: 1 } },
    { id: 'heat2', name: 'Insulated Core', desc: 'Heat decays 40% slower.', cost: 200000, kind: 'heatDecay', mult: 0.6, unlock: { od: 3 } },
    { id: 'syn1', name: 'Drone Relay', desc: 'Each Arc Smelter boosts Scrap Drones +5%.', cost: 75000, kind: 'synGen', gen: 0, src: 1, pct: 0.05, unlock: { gen: 1, count: 10 } },
    { id: 'syn2', name: 'Reactor Feedback', desc: 'Each Antimatter Reactor boosts all production +1%.', cost: 2e9, kind: 'synAll', src: 6, pct: 0.01, unlock: { gen: 6, count: 10 } }
  ],
  starChart: [
    { id: 'head', name: 'Head Start', desc: 'Begin every run with starting Alloy.', costs: [2, 4, 8, 16, 32], values: [1e3, 1e4, 1e5, 1e6, 1e7] },
    { id: 'hammer', name: 'Heavy Hammer', desc: 'Tap power x2 per level.', costs: [2, 4, 8, 16, 32] },
    { id: 'autobuy', name: 'Auto-Forge', desc: 'Automatically buys the cheapest generator every 2 s. Toggle on the Forge tab.', costs: [5] },
    { id: 'sleep', name: 'Deep Sleep', desc: 'Offline earnings cap +2 h per level (base 2 h, max 8 h).', costs: [3, 8, 20] },
    { id: 'odcore', name: 'Overdrive Core', desc: 'Overdrive lasts +4 s per level.', costs: [4, 10, 25] },
    { id: 'cooling', name: 'Rapid Cooling', desc: 'Overdrive cooldown halved.', costs: [6] },
    { id: 'flux', name: 'Flux Condenser', desc: 'Unlocks Flux, a rare second currency, and the Flux Market.', costs: [6] },
    { id: 'stellar', name: 'Stellar Alloy', desc: 'All production +10% per level.', costs: [3, 5, 7, 10, 15, 22, 33, 50, 75, 110] },
    { id: 'vault', name: 'Blueprint Vault', desc: 'Keep all purchased Alloy upgrades through Ascension.', costs: [25] }
  ],
  fluxShop: [
    { id: 'warp', name: 'Flux Warp', desc: 'Instantly gain 15 minutes of production.', cost: 5, growth: 1, repeat: true },
    { id: 'infusion', name: 'Flux Infusion', desc: 'All production +25%, permanent.', cost: 8, growth: 1.6, repeat: true },
    { id: 'crit', name: 'Lucky Sparks', desc: '5% of taps crit for x10.', cost: 15 },
    { id: 'hyper', name: 'Hyper Overdrive', desc: 'Overdrive multiplier x3 becomes x4.', cost: 30 },
    { id: 'magnet', name: 'Flux Magnet', desc: 'Overdrives grant +1 extra Flux.', cost: 20 }
  ],
  achievements: [
    { id: 'a01', name: 'First Spark', desc: 'Tap the forge.', stat: 'taps', gte: 1 },
    { id: 'a02', name: 'Hammer Time', desc: 'Tap 100 times.', stat: 'taps', gte: 100 },
    { id: 'a03', name: 'Arm of Steel', desc: 'Tap 1,000 times.', stat: 'taps', gte: 1000 },
    { id: 'a04', name: 'Buzzing', desc: 'Own a Scrap Drone.', gen: 0, gte: 1 },
    { id: 'a05', name: 'Swarm', desc: 'Own 10 Scrap Drones.', gen: 0, gte: 10 },
    { id: 'a06', name: 'Industrialist', desc: 'Own 50 generators.', gensTotal: 50 },
    { id: 'a07', name: 'Megafactory', desc: 'Own 200 generators.', gensTotal: 200, big: true },
    { id: 'a08', name: 'Full Spectrum', desc: 'Own one of every generator.', allTiers: true, big: true },
    { id: 'a09', name: 'Pocket Change', desc: 'Smelt 1K Alloy, all time.', life: 1e3 },
    { id: 'a10', name: 'Millionaire', desc: 'Smelt 1M Alloy, all time.', life: 1e6, big: true },
    { id: 'a11', name: 'Billionaire', desc: 'Smelt 1B Alloy, all time.', life: 1e9, big: true },
    { id: 'a12', name: 'Trillion Club', desc: 'Smelt 1T Alloy, all time.', life: 1e12, big: true },
    { id: 'a13', name: 'Red Line', desc: 'Trigger Overdrive.', stat: 'overdrives', gte: 1 },
    { id: 'a14', name: 'Volcanic', desc: 'Trigger 10 Overdrives.', stat: 'overdrives', gte: 10 },
    { id: 'a15', name: 'Born Again', desc: 'Ascend for the first time.', stat: 'ascensions', gte: 1, big: true },
    { id: 'a16', name: 'Cycle of Stars', desc: 'Ascend 5 times.', stat: 'ascensions', gte: 5, big: true },
    { id: 'a17', name: 'Dusted', desc: 'Earn 50 Stardust, all time.', stardustTotal: 50 },
    { id: 'a18', name: 'Tinkerer', desc: 'Buy 10 upgrades.', stat: 'upgradesBought', gte: 10 },
    { id: 'a19', name: 'Regular', desc: 'Reach a 3-day streak.', streak: 3 },
    { id: 'a20', name: 'Sleeper Agent', desc: 'Claim offline earnings.', stat: 'offlineClaims', gte: 1 },
    { id: 'a21', name: 'Powerhouse', desc: 'Reach 1M Alloy per second.', stat: 'maxIncome', gte: 1e6, big: true },
    { id: 'a22', name: 'Condensed', desc: 'Earn your first Flux.', stat: 'fluxEarned', gte: 1 },
    { id: 'a23', name: 'Collector', desc: 'Own 10 of every generator.', allTiersN: 10, big: true },
    { id: 'a24', name: 'Supernova', desc: 'Reach 1B Alloy per second.', stat: 'maxIncome', gte: 1e9, big: true }
  ]
};
/*BALANCE-END*/

/* ===================== UTILS ===================== */
var TAU = Math.PI * 2;
var FONT = "'Segoe UI', system-ui, -apple-system, sans-serif";
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rnd(a, b) { return a + Math.random() * (b - a); }
function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function setText(node, txt) { if (node && node.__t !== txt) { node.__t = txt; node.textContent = txt; } }
function setHTML(node, html) { if (node && node.__h !== html) { node.__h = html; node.innerHTML = html; } }
var qs = new URLSearchParams(location.search);
var DEMO = qs.get('demo');
var SAVE_KEY = 'neon-forge_save_v1';
var VERSION = '1.0.0';
var SUF = ['', 'K', 'M', 'B', 'T'];
var S = null;                 // game state
var noPersist = !!DEMO;

function suffix(t) {
  if (t < SUF.length) return SUF[t];
  var i = t - SUF.length;
  return String.fromCharCode(97 + Math.floor(i / 26) % 26) + String.fromCharCode(97 + (i % 26));
}
function fmt(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '0';
  if (n < 0) return '-' + fmt(-n);
  if (n < 1000) return String(Math.floor(n));
  if (S && S.settings.format === 'sci') return n.toExponential(2).replace('e+', 'e');
  var t = Math.floor(Math.log10(n) / 3);
  var m = n / Math.pow(10, t * 3);
  if (m >= 999.5) { t++; m /= 1000; }
  return (m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2)) + suffix(t);
}
function fmtRate(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '0';
  if (n === 0) return '0';
  if (n < 10) return n.toFixed(2).replace(/\.?0+$/, '');
  if (n < 1000) return n.toFixed(1).replace(/\.0$/, '');
  return fmt(n);
}
function fmtTime(s) {
  s = Math.max(0, Math.ceil(s));
  if (s >= 3600) { var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h + 'h ' + m + 'm'; }
  if (s >= 60) { var mm = Math.floor(s / 60), r = s % 60; return mm + ':' + (r < 10 ? '0' : '') + r; }
  return s + 's';
}
function fmtPct(x) { return (x >= 10 ? Math.round(x * 100) : Math.round(x * 1000) / 10) + '%'; }
function hexToRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; var n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgba(hex, a) { var c = hexToRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
function mix(h1, h2, t) { var a = hexToRgb(h1), b = hexToRgb(h2); t = clamp(t, 0, 1); return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')'; }

var SHAPES = [
  'circle(50% at 50% 50%)',
  'polygon(50% 0%, 100% 100%, 0% 100%)',
  'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
  'inset(8% round 14%)',
  'polygon(50% 0%, 100% 38%, 82% 100%, 18% 100%, 0% 38%)',
  'polygon(25% 5%, 75% 5%, 100% 50%, 75% 95%, 25% 95%, 0% 50%)',
  'polygon(50% 0%, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0% 50%, 39% 39%)',
  'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
  'polygon(50% 0%, 63% 35%, 100% 35%, 70% 57%, 81% 91%, 50% 70%, 19% 91%, 30% 57%, 0% 35%, 37% 35%)',
  'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)'
];

/* ===================== STATE ===================== */
function DEFAULT() {
  return {
    v: 1, alloy: 0, runAlloy: 0, lifeAlloy: 0,
    gens: BALANCE.generators.map(function () { return 0; }),
    upg: {}, stardust: 0, stardustTotal: 0, chart: {}, flux: 0, fluxShop: {}, ach: {},
    stats: { taps: 0, crits: 0, overdrives: 0, ascensions: 0, playSec: 0, upgradesBought: 0, offlineClaims: 0, maxIncome: 0, fluxEarned: 0, bestRun: 0, bestStardust: 0, rewarded: 0 },
    heat: 0, odLeft: 0, odCool: 0, frenzyLeft: 0, warpCool: 0,
    streak: { last: '', count: 0 },
    settings: { sound: true, music: true, format: 'short', autobuy: true, buyMode: 1 },
    tut: 0, mile: 0, newAch: 0, t: 0, inc: 0, created: Date.now()
  };
}
function sanitize(raw) {
  var d = DEFAULT();
  if (!raw || typeof raw !== 'object') return d;
  var num = function (v, def, min) { return (typeof v === 'number' && isFinite(v) && v >= (min == null ? 0 : min)) ? v : def; };
  var obj = function (v) { return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; };
  d.alloy = num(raw.alloy, 0); d.runAlloy = num(raw.runAlloy, 0); d.lifeAlloy = num(raw.lifeAlloy, 0);
  if (Array.isArray(raw.gens)) d.gens = d.gens.map(function (_, i) { return Math.floor(num(raw.gens[i], 0)); });
  var ru = obj(raw.upg); BALANCE.upgrades.forEach(function (u) { if (ru[u.id]) d.upg[u.id] = true; });
  d.stardust = Math.floor(num(raw.stardust, 0)); d.stardustTotal = Math.floor(num(raw.stardustTotal, 0));
  var rc = obj(raw.chart); BALANCE.starChart.forEach(function (c) { var l = Math.floor(num(rc[c.id], 0)); if (l > 0) d.chart[c.id] = Math.min(l, c.costs.length); });
  d.flux = Math.floor(num(raw.flux, 0));
  var rf = obj(raw.fluxShop); BALANCE.fluxShop.forEach(function (f) { var l = Math.floor(num(rf[f.id], 0)); if (l > 0) d.fluxShop[f.id] = f.repeat ? l : 1; });
  var ra = obj(raw.ach); BALANCE.achievements.forEach(function (a) { if (ra[a.id]) d.ach[a.id] = num(ra[a.id], 1); });
  var rs = obj(raw.stats); Object.keys(d.stats).forEach(function (k) { d.stats[k] = num(rs[k], d.stats[k]); });
  d.heat = clamp(num(raw.heat, 0), 0, 1); d.odLeft = num(raw.odLeft, 0); d.odCool = num(raw.odCool, 0); d.frenzyLeft = num(raw.frenzyLeft, 0); d.warpCool = num(raw.warpCool, 0);
  var st = obj(raw.streak); d.streak.last = typeof st.last === 'string' ? st.last : ''; d.streak.count = Math.floor(num(st.count, 0));
  var se = obj(raw.settings); d.settings.sound = se.sound !== false; d.settings.music = se.music !== false; d.settings.format = se.format === 'sci' ? 'sci' : 'short'; d.settings.autobuy = se.autobuy !== false;
  d.settings.buyMode = (se.buyMode === 10 || se.buyMode === 100 || se.buyMode === 'max') ? se.buyMode : 1;
  d.tut = Math.floor(num(raw.tut, 0)); d.mile = Math.floor(num(raw.mile, 0)); d.newAch = Math.floor(num(raw.newAch, 0));
  d.t = num(raw.t, 0); d.inc = num(raw.inc, 0); d.created = num(raw.created, Date.now());
  return d;
}
function load() {
  var raw = null, txt = null;
  try { txt = localStorage.getItem(SAVE_KEY); if (txt) raw = JSON.parse(txt); }
  catch (e) { raw = null; try { localStorage.setItem(SAVE_KEY + '_corrupt', txt || ''); } catch (_) {} }
  return sanitize(raw);
}
function save() {
  if (noPersist || !S) return false;
  S.t = Date.now(); S.inc = steadyIncome();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); return true; } catch (e) { return false; }
}

/* ===================== ECONOMY ===================== */
function lvl(id) { return S.chart[id] || 0; }
function totalGens() { var n = 0; for (var i = 0; i < S.gens.length; i++) n += S.gens[i]; return n; }
function achCount() { return Object.keys(S.ach).length; }
function fluxUnlocked() { return lvl('flux') > 0; }
function odMult() { return BALANCE.heat.mult + (S.fluxShop.hyper ? 1 : 0); }
function genMult(i) {
  var m = 1, c = S.gens[i], k, u;
  for (k = 0; k < BALANCE.milestones.length; k++) { if (c >= BALANCE.milestones[k]) m *= 2; else break; }
  for (k = 0; k < BALANCE.upgrades.length; k++) {
    u = BALANCE.upgrades[k]; if (!S.upg[u.id]) continue;
    if (u.kind === 'gen' && u.gen === i) m *= u.mult;
    else if (u.kind === 'synGen' && u.gen === i) m *= 1 + u.pct * S.gens[u.src];
  }
  return m;
}
function baseGlobalMult() {
  var m = 1 + BALANCE.stardustBonus * S.stardustTotal;
  m *= 1 + BALANCE.achBonus * achCount();
  for (var k = 0; k < BALANCE.upgrades.length; k++) {
    var u = BALANCE.upgrades[k]; if (!S.upg[u.id]) continue;
    if (u.kind === 'all') m *= u.mult; else if (u.kind === 'synAll') m *= 1 + u.pct * S.gens[u.src];
  }
  m *= Math.pow(1.1, lvl('stellar'));
  m *= Math.pow(1.25, S.fluxShop.infusion || 0);
  m *= 1 + BALANCE.streakBonus * Math.min(S.streak.count, BALANCE.streakMaxDays);
  return m;
}
function buffMult() { var m = 1; if (S.frenzyLeft > 0) m *= BALANCE.frenzy.mult; if (S.odLeft > 0) m *= odMult(); return m; }
function genRate(i) { return BALANCE.generators[i].prod * S.gens[i] * genMult(i); }
function rawIncome() { var s = 0; for (var i = 0; i < S.gens.length; i++) s += genRate(i); return s; }
function steadyIncome() { return rawIncome() * baseGlobalMult(); }
function income() { return steadyIncome() * buffMult(); }
function tapValue() {
  var base = BALANCE.tapBase * Math.pow(2, lvl('hammer')), pct = 0;
  for (var k = 0; k < BALANCE.upgrades.length; k++) {
    var u = BALANCE.upgrades[k]; if (!S.upg[u.id]) continue;
    if (u.kind === 'tap') base *= u.mult; else if (u.kind === 'tapPct') pct += u.pct;
  }
  return base * buffMult() + income() * pct;
}
function heatPerTap() { var v = BALANCE.heat.perTap; BALANCE.upgrades.forEach(function (u) { if (S.upg[u.id] && u.kind === 'heatTap') v *= u.mult; }); return v; }
function heatDecay() { var v = BALANCE.heat.decayPerSec; BALANCE.upgrades.forEach(function (u) { if (S.upg[u.id] && u.kind === 'heatDecay') v *= u.mult; }); return v; }
function odDuration() { return BALANCE.heat.overdriveSec + 4 * lvl('odcore'); }
function odCooldown() { return BALANCE.heat.cooldownSec * (lvl('cooling') ? 0.5 : 1); }
function offlineCapSec() { return (BALANCE.offline.baseCapH + BALANCE.offline.perLevelH * lvl('sleep')) * 3600; }
function genCost(i, n) { var g = BALANCE.generators[i], r = BALANCE.costGrowth; n = n || 1; return g.cost * Math.pow(r, S.gens[i]) * (Math.pow(r, n) - 1) / (r - 1); }
function maxAffordable(i) {
  var g = BALANCE.generators[i], r = BALANCE.costGrowth, cur = g.cost * Math.pow(r, S.gens[i]);
  var n = Math.floor(Math.log(S.alloy * (r - 1) / cur + 1) / Math.log(r));
  while (n > 0 && genCost(i, n) > S.alloy) n--;
  return Math.max(0, n);
}
function stardustFor(run) { var a = BALANCE.ascend; if (run < a.minRun) return 0; return Math.floor(Math.pow(run / a.divisor, a.exp)); }
function startingAlloy() { var l = lvl('head'); return l ? BALANCE.starChart[0].values[l - 1] : 0; }
function fluxCost(f) { return Math.ceil(f.cost * Math.pow(f.growth || 1, S.fluxShop[f.id] || 0)); }
function upgUnlocked(u) {
  var c = u.unlock || {};
  if (c.gen != null && S.gens[c.gen] < c.count) return false;
  if (c.taps && S.stats.taps < c.taps) return false;
  if (c.gensTotal && totalGens() < c.gensTotal) return false;
  if (c.od && S.stats.overdrives < c.od) return false;
  if (c.upg && !S.upg[c.upg]) return false;
  return true;
}
function upgradesAvailable() { return BALANCE.upgrades.filter(function (u) { return !S.upg[u.id] && upgUnlocked(u); }).sort(function (a, b) { return a.cost - b.cost; }); }
function addAlloy(v) { if (!(v > 0)) return; S.alloy += v; S.runAlloy += v; S.lifeAlloy += v; }
function addFlux(n) { if (!fluxUnlocked() || n <= 0) return; S.flux += n; S.stats.fluxEarned += n; }

/* ===================== SOUND ===================== */
var Sound = (function () {
  var ctx = null, master = null, sfx = null, mus = null, muted = false, timer = null, nextT = 0, step = 0;
  var CHORDS = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];
  var BPM = 92, STEP = 60 / BPM / 2;
  function midi(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function init() {
    if (ctx) { if (ctx.state === 'suspended') { try { ctx.resume().catch(function () {}); } catch (_) {} } applyMusic(); return; }
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = 0.5; sfx.connect(master);
      mus = ctx.createGain(); mus.gain.value = 0; mus.connect(master);
    } catch (e) { ctx = null; return; }
    applyMusic();
  }
  function ok(isMusic) { return ctx && !muted && (isMusic ? S.settings.music : S.settings.sound); }
  function tone(o) {
    var isMusic = o.dest === mus; if (!ok(isMusic)) return;
    var t0 = ctx.currentTime + (o.when || 0), dur = o.t || 0.1;
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, o.f), t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.g || 0.3, t0 + (o.a || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(o.dest || sfx);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  function noise(o) {
    if (!ok(false)) return;
    var t = o.t || 0.08, len = Math.max(1, Math.floor(ctx.sampleRate * t));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'highpass'; f.frequency.value = o.freq || 2000; f.Q.value = o.q || 0.7;
    if (o.freq2) f.frequency.exponentialRampToValueAtTime(o.freq2, ctx.currentTime + (o.when || 0) + t);
    var g = ctx.createGain(); g.gain.value = o.g || 0.2;
    src.connect(f); f.connect(g); g.connect(sfx);
    src.start(ctx.currentTime + (o.when || 0));
  }
  function playStep(s, t) {
    var when = t - ctx.currentTime, bar = Math.floor(s / 16) % 4, chord = CHORDS[bar], inBar = s % 16;
    if (inBar === 0) {
      for (var k = 0; k < chord.length; k++) tone({ type: 'sawtooth', f: midi(chord[k] - 12), t: STEP * 16, a: 1.4, g: 0.022, when: when, dest: mus });
      tone({ type: 'sine', f: midi(chord[0] - 24), t: STEP * 6, a: 0.02, g: 0.14, when: when, dest: mus });
    }
    if (inBar === 8) tone({ type: 'sine', f: midi(chord[0] - 24 + (bar % 2 ? 7 : 0)), t: STEP * 5, a: 0.02, g: 0.11, when: when, dest: mus });
    var pat = [0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 3], idx = pat[inBar];
    var note = idx === 3 ? chord[0] + 12 : chord[idx];
    if (inBar % 2 === 0 || (s % 5 === 0)) tone({ type: 'triangle', f: midi(note + 12), t: 0.38, a: 0.01, g: 0.075, when: when, dest: mus });
    if (inBar % 4 === 2 && ((s * 7) % 11) < 4) tone({ type: 'sine', f: midi(chord[(s >> 2) % 3] + 24), t: 0.9, a: 0.03, g: 0.03, when: when, dest: mus });
  }
  function schedule() {
    if (!ctx || !musicWanted()) return;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.35) { playStep(step, nextT); step = (step + 1) % 64; nextT += STEP; }
  }
  function musicWanted() { return !!(S && S.settings.music && !muted && started && !adPaused && !hidden); }
  function applyMusic() {
    if (!ctx) return;
    var want = musicWanted();
    try { mus.gain.cancelScheduledValues(ctx.currentTime); mus.gain.setTargetAtTime(want ? 0.55 : 0, ctx.currentTime, 0.4); } catch (_) {}
    if (want && !timer) { nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 100); }
    else if (!want && timer) { clearInterval(timer); timer = null; }
  }
  function setMuted(b) { muted = !!b; if (master) { try { master.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.05); } catch (_) {} } applyMusic(); }
  return {
    init: init, applyMusic: applyMusic, setMuted: setMuted,
    tap: function (crit, od) {
      var p = rnd(0.92, 1.08);
      noise({ t: 0.05, g: 0.1, freq: od ? 2600 : 3200 });
      tone({ type: 'triangle', f: (od ? 1500 : 1900) * p, f2: 700 * p, t: 0.09, g: 0.1 });
      if (crit) { tone({ type: 'square', f: 600, f2: 1400, t: 0.22, g: 0.1, when: 0.02 }); tone({ type: 'sine', f: 1800, t: 0.3, g: 0.12, when: 0.05 }); }
    },
    buy: function () { tone({ type: 'sine', f: 520, t: 0.09, g: 0.18 }); tone({ type: 'sine', f: 780, t: 0.12, g: 0.16, when: 0.07 }); },
    upgrade: function () { [660, 880, 1320].forEach(function (f, i) { tone({ type: 'triangle', f: f, t: 0.16, g: 0.16, when: i * 0.07 }); }); },
    ach: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone({ type: 'sine', f: f, t: 0.28, g: 0.16, when: i * 0.09 }); tone({ type: 'sawtooth', f: f / 2, t: 0.22, g: 0.03, when: i * 0.09 }); }); },
    odStart: function () { tone({ type: 'sawtooth', f: 120, f2: 900, t: 0.55, g: 0.2 }); noise({ type: 'lowpass', freq: 400, freq2: 6000, t: 0.5, g: 0.18 }); tone({ type: 'sine', f: 440, f2: 880, t: 0.6, g: 0.1, when: 0.1 }); },
    odEnd: function () { tone({ type: 'sawtooth', f: 600, f2: 180, t: 0.35, g: 0.12 }); },
    ascend: function () {
      tone({ type: 'sine', f: 180, f2: 1800, t: 1.4, g: 0.22, a: 0.1 }); noise({ type: 'bandpass', freq: 300, freq2: 5000, t: 1.2, g: 0.2, q: 1.2 });
      [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone({ type: 'triangle', f: f, t: 0.8, g: 0.12, when: 0.5 + i * 0.1 }); });
    },
    milestone: function () { [523, 659, 784, 1046].forEach(function (f) { tone({ type: 'sine', f: f, t: 0.7, g: 0.08, a: 0.02 }); }); },
    warp: function () { noise({ type: 'bandpass', freq: 300, freq2: 4500, t: 0.6, g: 0.2, q: 1.5 }); tone({ type: 'sine', f: 300, f2: 1200, t: 0.6, g: 0.12 }); },
    deny: function () { tone({ type: 'square', f: 160, f2: 110, t: 0.12, g: 0.06 }); },
    click: function () { tone({ type: 'sine', f: 900, t: 0.04, g: 0.06 }); }
  };
})();

/* ===================== FX / CANVAS ===================== */
var cv = $('#forge'), g2 = cv.getContext('2d');
var W = 1, H = 1, DPR = 1, geom = { cx: 0, cy: 0, R: 60 };
var stars = [], sparks = [], floaters = [], rings = [], embers = [];
var tapPulse = 0, time = 0, INC = 0, emberAcc = 0;
var overlayTop = $('.forge-top'), overlayBottom = $('.forge-bottom');
for (var si = 0; si < 110; si++) stars.push({ x: Math.random(), y: Math.random(), r: rnd(0.6, 2.2), sp: rnd(0.4, 1.8), p: rnd(0, TAU), c: ['#ffffff', '#bfefff', '#ffd9f0', '#3cf0ff'][si % 4] });

function resize() {
  var r = cv.parentElement.getBoundingClientRect();
  W = Math.max(1, Math.floor(r.width)); H = Math.max(1, Math.floor(r.height));
  DPR = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.floor(W * DPR); cv.height = Math.floor(H * DPR);
  layoutForge();
}
function layoutForge() {
  var top = overlayTop ? overlayTop.offsetHeight + 14 : 110, bot = overlayBottom ? overlayBottom.offsetHeight + 14 : 130;
  var band = Math.max(80, H - top - bot);
  geom.cx = W / 2; geom.cy = top + band / 2;
  geom.R = clamp(Math.min(W * 0.2, band * 0.38), 34, 150);
}
function drawShape(c, shape, r, x, y, rot) {
  c.save(); c.translate(x, y); c.rotate(rot || 0); c.beginPath();
  var n, k, a;
  switch (shape) {
    case 0: c.arc(0, 0, r, 0, TAU); break;
    case 1: n = 3; break; case 2: n = 4; break; case 3: n = 4; rot = Math.PI / 4; break; case 4: n = 5; break; case 5: n = 6; break; case 7: n = 8; break; case 9: n = 6; rot = Math.PI / 6; break;
    case 6: for (k = 0; k < 8; k++) { a = k * Math.PI / 4 - Math.PI / 2; var rr = k % 2 ? r * 0.42 : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); break;
    case 8: for (k = 0; k < 10; k++) { a = k * Math.PI / 5 - Math.PI / 2; var r2 = k % 2 ? r * 0.48 : r; c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); } c.closePath(); break;
  }
  if (n) { c.rotate(rot && shape !== 1 ? rot : 0); for (k = 0; k < n; k++) { a = k * TAU / n - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }
  c.fill(); c.restore();
}
function spawnSparks(x, y, n, colors, speed) {
  for (var i = 0; i < n; i++) {
    if (sparks.length > 400) sparks.shift();
    var a = rnd(0, TAU), sp = rnd(0.3, 1) * speed;
    sparks.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - speed * 0.3, life: rnd(0.4, 0.9), max: 0.9, c: colors[i % colors.length], s: rnd(1.5, 3.2) });
  }
}
function spawnFloater(x, y, text, color, size) {
  if (floaters.length > 40) floaters.shift();
  floaters.push({ x: x + rnd(-10, 10), y: y, vy: -70, life: 1, max: 1, text: text, c: color, size: size || 16 });
}
function spawnRing(x, y, color, r0, speed) { rings.push({ x: x, y: y, r: r0 || 10, v: speed || 300, life: 0.7, max: 0.7, c: color }); }
function floatCenter(text, color, size) { spawnFloater(geom.cx, geom.cy - geom.R * 1.2, text, color || '#ffd23c', size || 22); }
function shakePane() { var p = $('#forge-pane'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); }
function flash(color) { var f = $('#flash'); f.style.background = color || '#fff'; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }

function render(dt) {
  var c = g2; c.setTransform(DPR, 0, 0, DPR, 0, 0); c.clearRect(0, 0, W, H);
  var od = S.odLeft > 0, inten = clamp(Math.log10(INC + 1) / 11, 0.1, 1);
  var cx = geom.cx, cy = geom.cy, R = geom.R, i, k;
  // starfield
  for (i = 0; i < stars.length; i++) { var s = stars[i]; s.p += dt * s.sp; c.globalAlpha = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(s.p)); c.fillStyle = s.c; c.fillRect(s.x * W, s.y * H, s.r, s.r); }
  c.globalAlpha = 1;
  // core colour
  var coreCol = od ? '#ff3ca6' : inten < 0.55 ? mix('#ff8f3c', '#ffd23c', inten / 0.55) : mix('#ffd23c', '#c8fbff', (inten - 0.55) / 0.45);
  // ambient glow
  var glowR = R * (2.1 + 1.1 * inten + (od ? 0.7 : 0) + tapPulse * 0.4);
  var gr = c.createRadialGradient(cx, cy, R * 0.5, cx, cy, glowR);
  gr.addColorStop(0, coreCol.replace('rgb(', 'rgba(').replace(')', ',' + (0.2 + 0.4 * inten) + ')').replace('#ff3ca6', 'rgba(255,60,166,0.6)'));
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = gr; c.fillRect(cx - glowR, cy - glowR, glowR * 2, glowR * 2);
  // orbits
  for (i = 0; i < S.gens.length; i++) {
    if (S.gens[i] <= 0) continue;
    var g = BALANCE.generators[i], rad = R * (1.45 + 0.21 * i), n = Math.min(S.gens[i], 8), sp = (i % 2 ? -1 : 1) * 0.55 / (1 + i * 0.28);
    c.strokeStyle = rgba(g.color, 0.12); c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, rad, 0, TAU); c.stroke();
    c.fillStyle = rgba(g.color, 0.95);
    var sz = (3.2 + i * 0.45) * clamp(R / 90, 0.7, 1.4);
    for (k = 0; k < n; k++) { var ang = time * sp + k * TAU / n + i * 0.7; drawShape(c, g.shape, sz, cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, ang + time); }
  }
  // forge body
  c.save(); c.translate(cx, cy); var sc = 1 + 0.08 * tapPulse; c.scale(sc, sc);
  c.lineWidth = R * 0.085; c.strokeStyle = '#262b52'; c.beginPath(); c.arc(0, 0, R * 1.08, 0, TAU); c.stroke();
  if (!od) {
    var frac = S.odCool > 0 ? 0 : S.heat;
    if (frac > 0.005) { c.lineCap = 'round'; c.strokeStyle = mix('#ff8f3c', '#ffffff', frac); c.beginPath(); c.arc(0, 0, R * 1.08, -Math.PI / 2, -Math.PI / 2 + TAU * frac); c.stroke(); }
    if (S.odCool > 0) { c.lineCap = 'round'; c.strokeStyle = 'rgba(60,240,255,0.5)'; c.beginPath(); c.arc(0, 0, R * 1.08, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - S.odCool / odCooldown())); c.stroke(); }
  } else { c.strokeStyle = 'rgba(255,60,166,' + (0.55 + 0.45 * Math.abs(Math.sin(time * 10))) + ')'; c.beginPath(); c.arc(0, 0, R * 1.08, 0, TAU); c.stroke(); }
  var bg = c.createRadialGradient(0, -R * 0.2, R * 0.1, 0, 0, R); bg.addColorStop(0, '#1d2250'); bg.addColorStop(1, '#0a0b1f');
  c.fillStyle = bg; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
  var coreR = R * (0.62 + 0.03 * Math.sin(time * 3) + 0.08 * tapPulse);
  var cg = c.createRadialGradient(0, 0, 0, 0, 0, coreR * 1.3);
  cg.addColorStop(0, 'rgba(255,255,255,0.95)'); cg.addColorStop(0.3, coreCol); cg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = cg; c.beginPath(); c.arc(0, 0, coreR * 1.3, 0, TAU); c.fill();
  c.setLineDash([R * 0.12, R * 0.08]); c.lineDashOffset = -time * R * 0.45; c.lineWidth = 2;
  c.strokeStyle = od ? 'rgba(255,60,166,0.85)' : 'rgba(60,240,255,0.55)'; c.beginPath(); c.arc(0, 0, R * 0.87, 0, TAU); c.stroke(); c.setLineDash([]);
  c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.arc(0, 0, R * 0.72, 0, TAU); c.stroke();
  c.restore();
  // embers
  emberAcc += dt * (1 + 9 * inten) * (started ? 1 : 0);
  while (emberAcc >= 1 && embers.length < 90) { emberAcc--; embers.push({ x: cx + rnd(-R * 0.5, R * 0.5), y: cy + rnd(-R * 0.3, R * 0.3), vx: rnd(-12, 12), vy: rnd(-70, -30), life: rnd(0.8, 1.8), max: 1.8, s: rnd(1, 2.6), c: od ? '#ff3ca6' : inten > 0.6 ? '#3cf0ff' : '#ffb347' }); }
  if (emberAcc > 3) emberAcc = 0;
  c.globalCompositeOperation = 'lighter';
  for (i = embers.length - 1; i >= 0; i--) { var e = embers[i]; e.life -= dt; if (e.life <= 0) { embers.splice(i, 1); continue; } e.x += (e.vx + Math.sin(time * 3 + i) * 10) * dt; e.y += e.vy * dt; c.globalAlpha = clamp(e.life / e.max, 0, 1) * 0.8; c.fillStyle = e.c; c.fillRect(e.x, e.y, e.s, e.s); }
  for (i = sparks.length - 1; i >= 0; i--) { var p = sparks[i]; p.life -= dt; if (p.life <= 0) { sparks.splice(i, 1); continue; } p.vy += 700 * dt; p.x += p.vx * dt; p.y += p.vy * dt; c.globalAlpha = clamp(p.life / p.max, 0, 1); c.strokeStyle = p.c; c.lineWidth = p.s; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); c.stroke(); }
  for (i = rings.length - 1; i >= 0; i--) { var rg = rings[i]; rg.life -= dt; if (rg.life <= 0) { rings.splice(i, 1); continue; } rg.r += rg.v * dt; c.globalAlpha = clamp(rg.life / rg.max, 0, 1) * 0.8; c.strokeStyle = rg.c; c.lineWidth = 3; c.beginPath(); c.arc(rg.x, rg.y, rg.r, 0, TAU); c.stroke(); }
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // floaters
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (i = floaters.length - 1; i >= 0; i--) { var f = floaters[i]; f.life -= dt * 0.9; if (f.life <= 0) { floaters.splice(i, 1); continue; } f.y += f.vy * dt; c.globalAlpha = clamp(f.life / f.max, 0, 1); c.font = '900 ' + f.size + 'px ' + FONT; c.fillStyle = f.c; c.shadowColor = f.c; c.shadowBlur = 10; c.fillText(f.text, f.x, f.y); }
  c.shadowBlur = 0; c.globalAlpha = 1;
  tapPulse = Math.max(0, tapPulse - dt * 4.5);
}

/* play screen background */
var pcv = $('#play-bg'), pctx = pcv.getContext('2d'), pstars = [];
for (var pi = 0; pi < 160; pi++) pstars.push({ x: Math.random(), y: Math.random(), r: rnd(0.5, 2), p: rnd(0, TAU), sp: rnd(0.5, 2) });
function renderPlay(dt) {
  var w = pcv.clientWidth || 1, h = pcv.clientHeight || 1;
  if (pcv.width !== w || pcv.height !== h) { pcv.width = w; pcv.height = h; }
  var c = pctx; c.clearRect(0, 0, w, h);
  for (var i = 0; i < pstars.length; i++) { var s = pstars[i]; s.p += dt * s.sp; c.globalAlpha = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(s.p)); c.fillStyle = i % 5 === 0 ? '#3cf0ff' : '#fff'; c.fillRect(s.x * w, s.y * h, s.r, s.r); }
  c.globalAlpha = 1;
  var g = c.createRadialGradient(w / 2, h * 0.55, 10, w / 2, h * 0.55, Math.max(w, h) * 0.5);
  g.addColorStop(0, 'rgba(255,60,166,' + (0.16 + 0.06 * Math.sin(time * 1.5)) + ')'); g.addColorStop(0.5, 'rgba(60,240,255,0.06)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}

/* ===================== UI: TOASTS / MODALS ===================== */
var toastsEl = $('#toasts');
function toast(title, msg, cls) {
  var t = el('div', 'toast ' + (cls || ''), '<b>' + title + '</b>' + (msg || ''));
  toastsEl.appendChild(t);
  while (toastsEl.children.length > 4) toastsEl.removeChild(toastsEl.firstChild);
  setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3600);
}
var modalRoot = $('#modal-root'), modalEl = $('#modal'), modalTitle = $('#modal-title'), modalBody = $('#modal-body'), modalActions = $('#modal-actions');
var modalOpen = false, modalQueue = [], modalOnClose = null, modalClosable = true;
function adTag() { return (window.Monetize && Monetize.host !== 'web') ? 'WATCH AD' : 'FREE'; }
function openModal(o) {
  if (modalOpen) { modalQueue.push(o); return; }
  modalOpen = true; modalRoot.classList.remove('hidden');
  modalEl.className = 'modal' + (o.tone ? ' ' + o.tone : '');
  modalTitle.textContent = o.title || ''; modalBody.innerHTML = o.html || ''; modalActions.innerHTML = '';
  (o.buttons || []).forEach(function (b) {
    var btn = el('button', 'mbtn ' + (b.cls || ''));
    btn.innerHTML = b.label + (b.sub ? '<small>' + b.sub + '</small>' : '') + (b.ad ? '<em class="ad-tag">' + adTag() + '</em>' : '');
    if (b.id) btn.id = b.id;
    btn.addEventListener('click', function () { Sound.click(); var r = b.onClick ? b.onClick(btn) : undefined; if (r !== false && !b.keepOpen) closeModal(); });
    modalActions.appendChild(btn);
  });
  modalOnClose = o.onClose || null; modalClosable = o.closable !== false;
  if (o.onOpen) o.onOpen(modalBody);
  syncGameplay();
}
function closeModal() {
  if (!modalOpen) return;
  modalOpen = false; modalRoot.classList.add('hidden');
  var cb = modalOnClose; modalOnClose = null; if (cb) cb();
  syncGameplay();
  if (modalQueue.length) openModal(modalQueue.shift());
}
$('#modal-backdrop').addEventListener('click', function () { if (modalClosable) closeModal(); });

/* ===================== UI: BUILD ===================== */
var genRows = [], upgRows = [], upgKey = '', chartRows = [], chartKey = '', fluxRows = [], fluxKey = '', achTiles = {};
var genList = $('#gen-list'), upgList = $('#upg-list'), chartList = $('#chart-list'), fluxList = $('#flux-list'), achGrid = $('#ach-grid');
var activeTab = 'forge';

function buildGenList() {
  genList.innerHTML = ''; genRows = [];
  BALANCE.generators.forEach(function (g, i) {
    var row = el('div', 'row gen-row');
    row.innerHTML = '<div class="gen-icon" style="--c:' + g.color + '"><i style="clip-path:' + SHAPES[g.shape] + '"></i><span class="cnt">0</span></div>' +
      '<div class="row-main"><div class="row-name">' + g.name + '<span class="lvl"></span></div><div class="row-sub"></div></div>' +
      '<button class="buy-btn" aria-label="Buy ' + g.name + '"><span class="cost"></span><span class="qty"></span></button>';
    var btn = $('.buy-btn', row);
    btn.addEventListener('click', function () { if (buyGen(i, S.settings.buyMode)) { row.classList.remove('flashbuy'); void row.offsetWidth; row.classList.add('flashbuy'); } });
    genList.appendChild(row);
    genRows.push({ row: row, cnt: $('.cnt', row), lvl: $('.lvl', row), sub: $('.row-sub', row), btn: btn, cost: $('.cost', row), qty: $('.qty', row) });
  });
}
function revealed(i) { return i === 0 || S.gens[i] > 0 || S.lifeAlloy >= BALANCE.generators[i].cost * 0.15; }
function updateGenRows() {
  var mode = S.settings.buyMode, gm = baseGlobalMult() * buffMult(), maxRev = 0, i;
  for (i = 0; i < S.gens.length; i++) if (revealed(i)) maxRev = i;
  for (i = 0; i < genRows.length; i++) {
    var r = genRows[i], g = BALANCE.generators[i], show = i <= maxRev + 1;
    r.row.classList.toggle('hidden', !show); if (!show) continue;
    var locked = i > maxRev, cnt = S.gens[i];
    r.row.classList.toggle('locked', locked);
    setText(r.cnt, String(cnt));
    var next = null; for (var k = 0; k < BALANCE.milestones.length; k++) if (BALANCE.milestones[k] > cnt) { next = BALANCE.milestones[k]; break; }
    setText(r.lvl, cnt ? (next ? cnt + '/' + next : 'MAX') : '');
    r.lvl.title = next ? 'Own ' + next + ' for x2 production' : '';
    var each = g.prod * genMult(i) * gm;
    setHTML(r.sub, locked ? 'Unlocks at ' + fmt(g.cost * 0.15) + ' Alloy earned' : cnt ? '<b>' + fmtRate(each * cnt) + '</b> /s total &middot; ' + fmtRate(each) + ' each' : fmtRate(each) + ' /s each &mdash; ' + g.desc);
    var n = mode === 'max' ? maxAffordable(i) : mode, cost, ok;
    if (mode === 'max') { ok = n >= 1; if (!ok) n = 1; cost = genCost(i, n); setText(r.qty, ok ? 'MAX ×' + n : 'MAX'); }
    else { cost = genCost(i, n); ok = S.alloy >= cost; setText(r.qty, '×' + n); }
    setText(r.cost, fmt(cost));
    ok = ok && !locked;
    r.btn.classList.toggle('ok', ok); r.btn.disabled = !ok; r.row.classList.toggle('afford', ok);
  }
}
function upgColor(u) {
  if (u.kind === 'tap' || u.kind === 'tapPct') return '#ffd23c';
  if (u.kind === 'gen' || u.kind === 'synGen') return BALANCE.generators[u.gen].color;
  if (u.kind === 'all' || u.kind === 'synAll') return '#ff3ca6';
  return '#5cff8f';
}
function refreshUpgrades(force) {
  var avail = upgradesAvailable(), key = avail.map(function (u) { return u.id; }).join(',');
  if (force || key !== upgKey) {
    upgKey = key; upgList.innerHTML = ''; upgRows = [];
    if (!avail.length) upgList.appendChild(el('div', 'empty', 'No upgrades available yet. Build more generators and keep tapping.'));
    avail.forEach(function (u) {
      var row = el('div', 'row upg-row');
      row.innerHTML = '<div class="gen-icon" style="--c:' + upgColor(u) + '"><i style="clip-path:' + SHAPES[5] + '"></i></div>' +
        '<div class="row-main"><div class="row-name">' + u.name + '</div><div class="row-sub">' + u.desc + '</div></div>' +
        '<button class="buy-btn yel"><span class="cost">' + fmt(u.cost) + '</span><span class="qty">BUY</span></button>';
      var btn = $('.buy-btn', row); btn.addEventListener('click', function () { buyUpgrade(u.id); });
      upgList.appendChild(row); upgRows.push({ row: row, btn: btn, u: u });
    });
    var owned = BALANCE.upgrades.filter(function (u) { return S.upg[u.id]; });
    $('#upg-owned').innerHTML = owned.length ? owned.map(function (u) { return '<span title="' + u.desc + '">' + u.name + '</span>'; }).join('') : '<div class="empty">Nothing purchased yet.</div>';
    setText($('#upg-owned-count'), owned.length + ' / ' + BALANCE.upgrades.length);
  }
  var affordable = 0;
  upgRows.forEach(function (r) { var ok = S.alloy >= r.u.cost; if (ok) affordable++; r.btn.classList.toggle('ok', ok); r.btn.disabled = !ok; r.row.classList.toggle('afford', ok); });
  setText($('#upg-count'), avail.length ? avail.length + ' available' : '');
  var badge = $('#badge-upgrades'); badge.classList.toggle('hidden', affordable === 0); setText(badge, String(affordable));
}
function chartDesc(c, l) {
  if (c.id === 'head') { var v = c.values[Math.min(l, c.values.length - 1)]; return c.desc + ' Next: start with ' + fmt(v) + ' Alloy.'; }
  return c.desc;
}
function refreshChart(force) {
  var key = BALANCE.starChart.map(function (c) { return lvl(c.id); }).join(',');
  if (force || key !== chartKey) {
    chartKey = key; chartList.innerHTML = ''; chartRows = [];
    BALANCE.starChart.forEach(function (c) {
      var l = lvl(c.id), max = l >= c.costs.length, row = el('div', 'row chart-row');
      row.innerHTML = '<div class="gen-icon" style="--c:#ff3ca6"><i style="clip-path:' + SHAPES[8] + '"></i>' + (c.costs.length > 1 ? '<span class="cnt">' + l + '/' + c.costs.length + '</span>' : '') + '</div>' +
        '<div class="row-main"><div class="row-name">' + c.name + (l ? '<span class="lvl">Lv ' + l + '</span>' : '') + '</div><div class="row-sub">' + chartDesc(c, l) + '</div></div>' +
        '<button class="buy-btn mag' + (max ? ' done' : '') + '"><span class="cost">' + (max ? 'MAXED' : '★' + c.costs[l]) + '</span><span class="qty">' + (max ? 'OWNED' : 'BUY') + '</span></button>';
      var btn = $('.buy-btn', row); if (max) btn.disabled = true; else btn.addEventListener('click', function () { buyChart(c.id); });
      chartList.appendChild(row); chartRows.push({ row: row, btn: btn, c: c, max: max });
    });
  }
  var canBuy = 0;
  chartRows.forEach(function (r) { if (r.max) return; var ok = S.stardust >= r.c.costs[lvl(r.c.id)]; if (ok) canBuy++; r.btn.classList.toggle('ok', ok); r.btn.disabled = !ok; r.row.classList.toggle('afford', ok); });
  setText($('#chart-stardust'), '★' + S.stardust + ' to spend');
  return canBuy;
}
function refreshFlux(force) {
  var key = BALANCE.fluxShop.map(function (f) { return S.fluxShop[f.id] || 0; }).join(',');
  if (force || key !== fluxKey) {
    fluxKey = key; fluxList.innerHTML = ''; fluxRows = [];
    BALANCE.fluxShop.forEach(function (f) {
      var n = S.fluxShop[f.id] || 0, done = !f.repeat && n > 0, row = el('div', 'row flux-row');
      row.innerHTML = '<div class="gen-icon" style="--c:#3cf0ff"><i style="clip-path:' + SHAPES[2] + '"></i>' + (f.repeat && n ? '<span class="cnt">' + n + '</span>' : '') + '</div>' +
        '<div class="row-main"><div class="row-name">' + f.name + '</div><div class="row-sub">' + f.desc + '</div></div>' +
        '<button class="buy-btn' + (done ? ' done' : '') + '"><span class="cost">' + (done ? 'OWNED' : '◆' + fluxCost(f)) + '</span><span class="qty">' + (done ? '' : 'BUY') + '</span></button>';
      var btn = $('.buy-btn', row); if (done) btn.disabled = true; else btn.addEventListener('click', function () { buyFlux(f.id); });
      fluxList.appendChild(row); fluxRows.push({ row: row, btn: btn, f: f, done: done });
    });
  }
  var canBuy = 0;
  fluxRows.forEach(function (r) { if (r.done) return; var ok = S.flux >= fluxCost(r.f); if (ok) canBuy++; r.btn.classList.toggle('ok', ok); r.btn.disabled = !ok; r.row.classList.toggle('afford', ok); });
  setText($('#flux-bal'), '◆' + S.flux); setText($('#flux-earned'), String(S.stats.fluxEarned));
  var b = $('#badge-flux'); b.classList.toggle('hidden', canBuy === 0 || activeTab === 'flux'); setText(b, String(canBuy));
}
function buildAch() {
  achGrid.innerHTML = ''; achTiles = {};
  BALANCE.achievements.forEach(function (a) {
    var t = el('div', 'ach', '<div class="ach-name">' + a.name + '</div><div class="ach-desc">' + a.desc + '</div>');
    achGrid.appendChild(t); achTiles[a.id] = t;
  });
}
function refreshAch() {
  var n = achCount();
  BALANCE.achievements.forEach(function (a) { achTiles[a.id].classList.toggle('on', !!S.ach[a.id]); });
  setText($('#ach-count'), n + ' / ' + BALANCE.achievements.length);
  setText($('#ach-bonus'), 'Each achievement grants +' + Math.round(BALANCE.achBonus * 100) + '% income. Current bonus: +' + Math.round(n * BALANCE.achBonus * 100) + '%');
}
function refreshStats() {
  var rows = [
    ['Play time', fmtTime(S.stats.playSec)], ['Taps', fmt(S.stats.taps)], ['Crits', fmt(S.stats.crits)], ['Overdrives', fmt(S.stats.overdrives)],
    ['Ascensions', String(S.stats.ascensions)], ['Lifetime Stardust', '★' + S.stardustTotal], ['Best run', fmt(S.stats.bestRun) + ' Alloy'], ['Lifetime Alloy', fmt(S.lifeAlloy)],
    ['Peak income', fmtRate(S.stats.maxIncome) + ' /s'], ['Upgrades bought', String(S.stats.upgradesBought)], ['Daily streak', S.streak.count + ' day' + (S.streak.count === 1 ? '' : 's')], ['Offline claims', String(S.stats.offlineClaims)],
    ['Bonuses claimed', String(S.stats.rewarded)], ['Flux earned', String(S.stats.fluxEarned)], ['Offline cap', fmtTime(offlineCapSec())], ['Version', VERSION]
  ];
  setHTML($('#stats-list'), rows.map(function (r) { return '<div><span>' + r[0] + '</span><span>' + r[1] + '</span></div>'; }).join(''));
}
function setTab(name) {
  activeTab = name;
  $$('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.tab === name); });
  $$('.tab-body').forEach(function (b) { b.classList.toggle('active', b.id === 'tab-' + name); });
  if (name === 'awards') { S.newAch = 0; refreshAch(); refreshStats(); }
  if (name === 'ascend') refreshChart(true);
  if (name === 'flux') refreshFlux(true);
  updateUI();
}
function buildUI() {
  buildGenList(); buildAch(); refreshUpgrades(true); refreshChart(true); refreshFlux(true); refreshAch(); refreshStats();
  $$('.tab').forEach(function (t) { t.addEventListener('click', function () { Sound.click(); setTab(t.dataset.tab); }); });
  $$('#buy-mode button').forEach(function (b) {
    b.addEventListener('click', function () { Sound.click(); S.settings.buyMode = b.dataset.mode === 'max' ? 'max' : Number(b.dataset.mode); syncBuyMode(); updateGenRows(); });
  });
  syncBuyMode();
  $('#btn-autobuy').addEventListener('click', function () { S.settings.autobuy = !S.settings.autobuy; Sound.click(); syncAutobuyChip(); });
  $('#btn-settings').addEventListener('click', openSettings);
  $('#btn-ascend').addEventListener('click', openAscendModal);
  $('#btn-ascend-quick').addEventListener('click', function () { setTab('ascend'); openAscendModal(); });
  $('#btn-frenzy').addEventListener('click', onFrenzy);
  $('#btn-warp').addEventListener('click', onWarp);
  $('#btn-play').addEventListener('click', start);
  cv.addEventListener('pointerdown', function (e) { if (e.button != null && e.button !== 0) return; var r = cv.getBoundingClientRect(); tap(e.clientX - r.left, e.clientY - r.top); });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('keydown', function (e) {
    if (e.code === 'Escape') { if (modalOpen && modalClosable) closeModal(); return; }
    if (!started || modalOpen) return;
    if (e.code === 'Space' || e.code === 'Enter') { if (e.target && e.target.tagName === 'BUTTON') return; e.preventDefault(); tap(geom.cx + rnd(-10, 10), geom.cy + rnd(-10, 10)); }
  });
  window.addEventListener('resize', resize);
}
function syncBuyMode() { $$('#buy-mode button').forEach(function (b) { var m = b.dataset.mode === 'max' ? 'max' : Number(b.dataset.mode); b.classList.toggle('active', m === S.settings.buyMode); }); }
function syncAutobuyChip() { var c = $('#btn-autobuy'); c.classList.toggle('hidden', !lvl('autobuy')); c.classList.toggle('on', S.settings.autobuy); c.innerHTML = 'AUTO <b>' + (S.settings.autobuy ? 'ON' : 'OFF') + '</b>'; }

/* ===================== UI: UPDATE ===================== */
var HINTS = [
  { text: 'TAP THE FORGE TO SMELT ALLOY', done: function () { return S.stats.taps >= 5; } },
  { text: 'BUY A SCRAP DRONE &mdash; IT SMELTS FOR YOU', done: function () { return totalGens() >= 1; }, pulseRow: 0 },
  { text: 'TAP FAST TO FILL HEAT &rarr; OVERDRIVE ×3', done: function () { return S.stats.overdrives >= 1 || S.stats.taps >= 150; } },
  { text: 'UPGRADES TAB: MULTIPLIERS AWAIT', done: function () { return S.stats.upgradesBought >= 1; }, when: function () { return upgradesAvailable().some(function (u) { return u.cost <= S.alloy; }); }, pulseTab: 'upgrades' },
  { text: 'ASCEND FOR STARDUST &mdash; PERMANENT +3% EACH', done: function () { return S.stats.ascensions >= 1; }, when: function () { return stardustFor(S.runAlloy) > 0; }, pulseTab: 'ascend' }
];
var hintEl = $('#hint');
function updateHint() {
  while (S.tut < HINTS.length && HINTS[S.tut].done()) S.tut++;
  genRows.forEach(function (r) { r.row.classList.remove('pulse'); });
  $$('.tab').forEach(function (t) { t.classList.remove('pulse'); });
  if (S.tut >= HINTS.length) { hintEl.classList.add('hidden'); return; }
  var h = HINTS[S.tut];
  if (h.when && !h.when()) { hintEl.classList.add('hidden'); return; }
  hintEl.classList.remove('hidden'); setHTML(hintEl, h.text);
  if (h.pulseRow != null && genRows[h.pulseRow]) genRows[h.pulseRow].row.classList.add('pulse');
  if (h.pulseTab && activeTab !== h.pulseTab) { var tb = $('.tab[data-tab="' + h.pulseTab + '"]'); if (tb) tb.classList.add('pulse'); }
}
var statAcc = 0;
function updateUI() {
  var inc = income(); INC = inc;
  if (inc > S.stats.maxIncome) S.stats.maxIncome = inc;
  setText($('#hud-alloy'), fmt(S.alloy)); setText($('#hud-income'), fmtRate(inc) + '/s');
  setText($('#hud-stardust'), '★' + S.stardust);
  $('#hud-stardust-wrap').classList.toggle('show-always', S.stardustTotal > 0);
  var fu = fluxUnlocked();
  $('#hud-flux-wrap').classList.toggle('hidden', !fu); setText($('#hud-flux'), '◆' + S.flux);
  $('#tab-btn-flux').classList.toggle('hidden', !fu);
  setText($('#big-alloy'), fmt(S.alloy)); setText($('#big-income'), '+' + fmtRate(inc));
  // buffs
  var buffs = '';
  if (S.frenzyLeft > 0) buffs += '<span class="buff frenzy">FRENZY ×' + BALANCE.frenzy.mult + ' · ' + fmtTime(S.frenzyLeft) + '</span>';
  if (S.odLeft > 0) buffs += '<span class="buff od">OVERDRIVE ×' + odMult() + '</span>';
  if (S.streak.count > 1) buffs += '<span class="buff streak">DAY ' + S.streak.count + ' STREAK +' + Math.round(BALANCE.streakBonus * Math.min(S.streak.count, BALANCE.streakMaxDays) * 100) + '%</span>';
  setHTML($('#buff-row'), buffs);
  // heat
  var fill = $('#heat-fill'), hl = $('#heat-label');
  if (S.odLeft > 0) { fill.style.width = (100 * S.odLeft / odDuration()) + '%'; fill.className = 'od'; hl.className = 'od'; setText(hl, 'OVERDRIVE ×' + odMult()); setText($('#heat-pct'), fmtTime(S.odLeft)); }
  else if (S.odCool > 0) { fill.style.width = (100 * (1 - S.odCool / odCooldown())) + '%'; fill.className = 'cool'; hl.className = ''; setText(hl, 'COOLING'); setText($('#heat-pct'), fmtTime(S.odCool)); }
  else { fill.style.width = (100 * S.heat) + '%'; fill.className = ''; hl.className = ''; setText(hl, 'HEAT'); setText($('#heat-pct'), Math.round(S.heat * 100) + '%'); }
  // boosts
  var fb = $('#btn-frenzy'), wb = $('#btn-warp');
  fb.classList.toggle('active', S.frenzyLeft > 0);
  setText($('#frenzy-sub'), S.frenzyLeft > 0 ? 'Active · ' + fmtTime(S.frenzyLeft) + ' left' : 'Double income for ' + Math.round(BALANCE.frenzy.durationSec / 60) + ' min');
  var steady = steadyIncome();
  wb.disabled = S.warpCool > 0 || steady <= 0; wb.classList.toggle('active', S.warpCool > 0);
  setText($('#warp-sub'), S.warpCool > 0 ? 'Ready in ' + fmtTime(S.warpCool) : steady <= 0 ? 'Needs income first' : 'Claim ' + BALANCE.timeWarp.hours + ' h of production (+' + fmt(steady * BALANCE.timeWarp.hours * 3600) + ')');
  // ascension
  var gain = stardustFor(S.runAlloy), canAsc = gain >= 1;
  var aq = $('#btn-ascend-quick'); aq.classList.toggle('hidden', !canAsc || activeTab === 'ascend' || modalOpen); setText($('#ascend-quick-gain'), '★' + gain);
  var bAsc = $('#badge-ascend'); var chartBuy = refreshChart(false);
  var ascBadge = (canAsc ? 1 : 0) + chartBuy; bAsc.classList.toggle('hidden', ascBadge === 0 || activeTab === 'ascend'); setText(bAsc, canAsc ? '★' : String(chartBuy));
  if (activeTab === 'ascend') {
    setText($('#asc-run'), fmt(S.runAlloy)); setText($('#asc-gain'), '★' + gain);
    setText($('#asc-bonus'), '+' + Math.round(S.stardustTotal * BALANCE.stardustBonus * 100) + '% → +' + Math.round((S.stardustTotal + gain) * BALANCE.stardustBonus * 100) + '%');
    var prog = canAsc ? 100 : clamp(100 * Math.log10(S.runAlloy + 1) / Math.log10(BALANCE.ascend.minRun), 0, 100);
    $('#asc-progress').style.width = prog + '%';
    var a = BALANCE.ascend, nextN = gain + 1, needNext = Math.pow(nextN, 1 / a.exp) * a.divisor;
    setText($('#asc-req'), canAsc ? 'Next Stardust at ' + fmt(Math.max(needNext, a.minRun)) + ' Alloy this run.' : 'Reach ' + fmt(a.minRun) + ' Alloy this run to ascend (' + fmt(S.runAlloy) + ' so far).');
    var ab = $('#btn-ascend'); ab.disabled = !canAsc; setText(ab, canAsc ? 'ASCEND FOR ★' + gain : 'ASCEND');
  }
  if (activeTab === 'forge') updateGenRows();
  refreshUpgrades(false);
  if (fu) refreshFlux(false);
  var ba = $('#badge-awards'); ba.classList.toggle('hidden', S.newAch === 0 || activeTab === 'awards'); setText(ba, String(S.newAch));
  if (activeTab === 'awards') { refreshAch(); statAcc += 0.1; if (statAcc >= 1) { statAcc = 0; refreshStats(); } }
  syncAutobuyChip();
  checkAch(); checkMilestones(); updateHint();
  layoutForge();
}
function refreshAll() { refreshUpgrades(true); refreshChart(true); refreshFlux(true); refreshAch(); refreshStats(); syncBuyMode(); updateUI(); }

/* ===================== ACTIONS ===================== */
function tap(x, y) {
  if (!started || adPaused) return;
  Sound.init();
  var v = tapValue(), crit = false;
  if (S.fluxShop.crit && Math.random() < 0.05) { v *= 10; crit = true; S.stats.crits++; }
  addAlloy(v); S.stats.taps++;
  var od = S.odLeft > 0;
  if (!od && S.odCool <= 0) { S.heat += heatPerTap(); if (S.heat >= 1) startOverdrive(); }
  tapPulse = 1;
  spawnSparks(x, y, od ? 18 : 10, od ? ['#ff3ca6', '#ffffff', '#ffd23c'] : ['#ffd23c', '#ff8f3c', '#ffffff', '#3cf0ff'], od ? 420 : 300);
  spawnFloater(x, y - 14, (crit ? 'CRIT! ' : '') + '+' + fmt(v), crit ? '#ffd23c' : od ? '#ff9ad3' : '#ffffff', crit ? 24 : 16);
  Sound.tap(crit, od);
}
function startOverdrive() {
  S.heat = 1; S.odLeft = odDuration(); S.stats.overdrives++;
  flash('#ff3ca6'); shakePane(); spawnRing(geom.cx, geom.cy, '#ff3ca6', geom.R, 500); spawnRing(geom.cx, geom.cy, '#ffffff', geom.R * 0.6, 350);
  spawnSparks(geom.cx, geom.cy, 60, ['#ff3ca6', '#ffffff', '#ffd23c'], 520);
  Sound.odStart(); toast('OVERDRIVE', 'Income ×' + odMult() + ' for ' + Math.round(odDuration()) + ' seconds!', 'mag');
  Monetize.track('overdrive', { n: S.stats.overdrives });
}
function endOverdrive() {
  S.odLeft = 0; S.heat = 0; S.odCool = odCooldown(); Sound.odEnd();
  if (fluxUnlocked()) { var n = 1 + (S.fluxShop.magnet ? 1 : 0); addFlux(n); floatCenter('+' + n + ' ◆ FLUX', '#3cf0ff', 18); }
}
function buyGen(i, mode, quiet) {
  var n = mode === 'max' ? maxAffordable(i) : mode, cost;
  if (n < 1) { if (!quiet) Sound.deny(); return false; }
  cost = genCost(i, n);
  if (cost > S.alloy) { if (!quiet) Sound.deny(); return false; }
  S.alloy -= cost; S.gens[i] += n;
  if (!quiet) { Sound.buy(); spawnRing(geom.cx, geom.cy, BALANCE.generators[i].color, geom.R * 1.1, 260); }
  if (activeTab === 'forge') updateGenRows();
  return true;
}
function buyUpgrade(id) {
  var u = null; for (var k = 0; k < BALANCE.upgrades.length; k++) if (BALANCE.upgrades[k].id === id) u = BALANCE.upgrades[k];
  if (!u || S.upg[id] || !upgUnlocked(u)) { Sound.deny(); return false; }
  if (S.alloy < u.cost) { Sound.deny(); return false; }
  S.alloy -= u.cost; S.upg[id] = true; S.stats.upgradesBought++;
  Sound.upgrade(); toast('UPGRADE', u.name + ' — ' + u.desc, 'grn'); spawnRing(geom.cx, geom.cy, '#ffd23c', geom.R, 420);
  refreshUpgrades(true); Monetize.track('upgrade', { id: id });
  return true;
}
function buyChart(id) {
  var c = null; BALANCE.starChart.forEach(function (x) { if (x.id === id) c = x; });
  if (!c) return false;
  var l = lvl(id); if (l >= c.costs.length) { Sound.deny(); return false; }
  var cost = c.costs[l]; if (S.stardust < cost) { Sound.deny(); return false; }
  S.stardust -= cost; S.chart[id] = l + 1;
  Sound.upgrade(); toast('STAR CHART', c.name + (c.costs.length > 1 ? ' Lv ' + (l + 1) : '') + ' unlocked', 'mag');
  if (id === 'flux') { toast('FLUX UNLOCKED', 'A new tab appeared. Overdrives now condense Flux.', 'grn'); flash('#3cf0ff'); }
  if (id === 'autobuy') toast('AUTO-FORGE ONLINE', 'Buying the cheapest generator every 2 s. Toggle it on the Forge tab.', 'grn');
  refreshChart(true); refreshFlux(true); syncAutobuyChip(); updateUI(); Monetize.track('starchart', { id: id, lvl: l + 1 });
  return true;
}
function buyFlux(id) {
  var f = null; BALANCE.fluxShop.forEach(function (x) { if (x.id === id) f = x; });
  if (!f) return false;
  var n = S.fluxShop[id] || 0; if (!f.repeat && n > 0) { Sound.deny(); return false; }
  var cost = fluxCost(f); if (S.flux < cost) { Sound.deny(); return false; }
  S.flux -= cost; S.fluxShop[id] = n + 1;
  if (id === 'warp') { var amt = steadyIncome() * 60 * BALANCE.fluxWarpMinutes; addAlloy(amt); floatCenter('+' + fmt(amt), '#3cf0ff', 24); Sound.warp(); toast('FLUX WARP', '+' + fmt(amt) + ' Alloy — ' + BALANCE.fluxWarpMinutes + ' minutes of production', 'grn'); }
  else { Sound.upgrade(); toast('FLUX MARKET', f.name + ' — ' + f.desc, 'grn'); }
  refreshFlux(true); updateUI(); Monetize.track('flux_buy', { id: id });
  return true;
}
function autoBuy() {
  if (!lvl('autobuy') || !S.settings.autobuy) return;
  var best = -1, bestCost = Infinity;
  for (var i = 0; i < S.gens.length; i++) { if (!revealed(i)) continue; var c = genCost(i, 1); if (c <= S.alloy && c < bestCost) { bestCost = c; best = i; } }
  if (best >= 0) buyGen(best, 1, true);
}
var adBusy = false;
function rewarded(name, grant) {
  if (adBusy) return Promise.resolve(false);
  adBusy = true; Sound.init(); Monetize.track('rewarded_request', { placement: name });
  var p; try { p = Promise.resolve(Monetize.showRewarded()); } catch (e) { p = Promise.resolve(false); }
  return p.catch(function () { return false; }).then(function (ok) {
    adBusy = false;
    if (ok === true) { S.stats.rewarded++; grant(); Monetize.track('rewarded_granted', { placement: name }); save(); return true; }
    toast('NO BONUS', 'The bonus was not available. Try again in a moment.', 'warn'); return false;
  });
}
function onFrenzy() {
  if (S.frenzyLeft > 0) { toast('FRENZY ACTIVE', fmtTime(S.frenzyLeft) + ' remaining.', 'warn'); return; }
  rewarded('frenzy', function () { S.frenzyLeft = BALANCE.frenzy.durationSec; flash('#ffd23c'); Sound.warp(); spawnSparks(geom.cx, geom.cy, 50, ['#ffd23c', '#fff'], 450); toast('FRENZY ×' + BALANCE.frenzy.mult, Math.round(BALANCE.frenzy.durationSec / 60) + ' minutes of double income!', 'grn'); });
}
function onWarp() {
  if (S.warpCool > 0) { toast('RECHARGING', 'Time Warp ready in ' + fmtTime(S.warpCool) + '.', 'warn'); return; }
  var steady = steadyIncome(); if (steady <= 0) { toast('NO INCOME', 'Build a generator first.', 'warn'); return; }
  rewarded('timewarp', function () {
    var amt = steadyIncome() * BALANCE.timeWarp.hours * 3600; addAlloy(amt); S.warpCool = BALANCE.timeWarp.cooldownSec;
    flash('#3cf0ff'); Sound.warp(); floatCenter('+' + fmt(amt), '#3cf0ff', 26); spawnRing(geom.cx, geom.cy, '#3cf0ff', geom.R, 600);
    toast('TIME WARP', '+' + fmt(amt) + ' Alloy — ' + BALANCE.timeWarp.hours + ' hours of production', 'grn');
  });
}
function openAscendModal() {
  var gain = stardustFor(S.runAlloy); if (gain < 1) { Sound.deny(); return; }
  var surge = Math.floor(gain * 1.5), now = Math.round(S.stardustTotal * BALANCE.stardustBonus * 100);
  openModal({
    title: 'ASCEND #' + (S.stats.ascensions + 1), tone: 'mag',
    html: '<p>Collapse the forge into Stardust. Alloy, generators' + (lvl('vault') ? '' : ' and upgrades') + ' reset' + (startingAlloy() ? ' (Head Start: begin with ' + fmt(startingAlloy()) + ' Alloy)' : '') + '. Stardust is forever.</p>' +
      '<div class="huge mag">★' + gain + '<small>STARDUST</small></div>' +
      '<div class="kv"><div><span class="lbl">Bonus now</span><span class="val">+' + now + '%</span></div>' +
      '<div><span class="lbl">Bonus after</span><span class="val c-yel">+' + Math.round((S.stardustTotal + gain) * BALANCE.stardustBonus * 100) + '%</span></div>' +
      '<div><span class="lbl">This run</span><span class="val">' + fmt(S.runAlloy) + '</span></div></div>',
    buttons: [
      { label: 'STARDUST SURGE +50%', cls: 'yel', ad: true, sub: 'Ascend with ★' + surge + ' instead of ★' + gain, keepOpen: true, onClick: function (btn) { btn.disabled = true; rewarded('ascend_surge', function () { closeModal(); doAscend(surge, true); }).then(function (ok) { if (!ok) btn.disabled = false; }); } },
      { label: 'ASCEND NOW', cls: 'mag', sub: '+★' + gain + ' Stardust', onClick: function () { doAscend(gain, false); } },
      { label: 'NOT YET' }
    ]
  });
}
function doAscend(gain, surged) {
  var run = S.runAlloy;
  S.stats.ascensions++; S.stats.bestRun = Math.max(S.stats.bestRun, run); S.stats.bestStardust = Math.max(S.stats.bestStardust, gain);
  S.stardust += gain; S.stardustTotal += gain;
  addFlux(fluxUnlocked() ? 3 : 0);
  S.alloy = startingAlloy(); S.runAlloy = 0; S.gens = S.gens.map(function () { return 0; });
  if (!lvl('vault')) S.upg = {};
  S.heat = 0; S.odLeft = 0; S.odCool = 0;
  sparks.length = 0; embers.length = 0;
  flash('#ff3ca6'); shakePane(); Sound.ascend();
  spawnSparks(geom.cx, geom.cy, 160, ['#ff3ca6', '#ffffff', '#3cf0ff', '#ffd23c'], 700);
  spawnRing(geom.cx, geom.cy, '#ff3ca6', geom.R, 700); spawnRing(geom.cx, geom.cy, '#ffffff', geom.R * 0.5, 500); spawnRing(geom.cx, geom.cy, '#3cf0ff', geom.R * 0.2, 350);
  floatCenter('+★' + gain + ' STARDUST', '#ff3ca6', 28);
  toast('ASCENDED', '+★' + gain + (surged ? ' (Surged!)' : '') + ' · income bonus now +' + Math.round(S.stardustTotal * BALANCE.stardustBonus * 100) + '%', 'mag');
  Monetize.happyTime(); Monetize.track('ascend', { gain: gain, run: run, n: S.stats.ascensions });
  refreshAll(); save();
  setTimeout(function () { try { Promise.resolve(Monetize.showInterstitial()).catch(function () {}); } catch (_) {} }, 900);
}
function checkMilestones() {
  var ms = BALANCE.alloyMilestones;
  while (S.mile < ms.length && S.lifeAlloy >= ms[S.mile]) {
    var v = ms[S.mile]; S.mile++;
    if (started && !DEMO) { flash('#3cf0ff'); Sound.milestone(); toast('MILESTONE', fmt(v) + ' Alloy smelted, all time!', 'mag'); Monetize.happyTime(); }
  }
}
function achMet(a) {
  if (a.stat) return S.stats[a.stat] >= a.gte;
  if (a.gen != null) return S.gens[a.gen] >= a.gte;
  if (a.gensTotal) return totalGens() >= a.gensTotal;
  if (a.allTiers) return S.gens.every(function (c) { return c > 0; });
  if (a.allTiersN) return S.gens.every(function (c) { return c >= a.allTiersN; });
  if (a.life) return S.lifeAlloy >= a.life;
  if (a.stardustTotal) return S.stardustTotal >= a.stardustTotal;
  if (a.streak) return S.streak.count >= a.streak;
  return false;
}
function checkAch() {
  for (var k = 0; k < BALANCE.achievements.length; k++) {
    var a = BALANCE.achievements[k]; if (S.ach[a.id] || !achMet(a)) continue;
    S.ach[a.id] = Date.now(); S.newAch++;
    if (started) {
      toast('ACHIEVEMENT', a.name + ' — ' + a.desc + ' (+' + Math.round(BALANCE.achBonus * 100) + '% income)', 'ach'); Sound.ach();
      if (fluxUnlocked()) addFlux(2);
      if (a.big) { flash('#ffd23c'); Monetize.happyTime(); }
      Monetize.track('achievement', { id: a.id });
    }
  }
}

/* ===================== OFFLINE / STREAK ===================== */
function advanceTimers(gap) {
  S.frenzyLeft = Math.max(0, S.frenzyLeft - gap); S.warpCool = Math.max(0, S.warpCool - gap);
  if (S.odLeft > 0) { S.odLeft = Math.max(0, S.odLeft - gap); if (S.odLeft === 0) { S.heat = 0; S.odCool = odCooldown(); } }
  S.odCool = Math.max(0, S.odCool - gap); if (S.odCool === 0 && S.odLeft === 0) S.heat = Math.max(0, S.heat - heatDecay() * gap);
}
function computeOffline(gapSec) {
  var cap = offlineCapSec(), eff = Math.min(gapSec, cap), inc = S.inc > 0 ? S.inc : steadyIncome();
  return { gap: gapSec, eff: eff, capped: gapSec > cap, earned: inc * eff };
}
function claimOffline(v, doubled) {
  addAlloy(v); S.stats.offlineClaims++; floatCenter('+' + fmt(v), '#ffd23c', 26); Sound.buy();
  toast('CLAIMED', '+' + fmt(v) + ' Alloy' + (doubled ? ' (doubled!)' : ''), 'grn');
}
function showWelcome(off) {
  openModal({
    title: 'WELCOME BACK', tone: 'yel', closable: false,
    html: '<p>You were away for <b>' + fmtTime(off.gap) + '</b>' + (off.capped ? ' &mdash; earnings capped at <b>' + fmtTime(off.eff) + '</b>. Extend the cap with Deep Sleep in the Star Chart.' : '. The forge kept smelting.') + '</p>' +
      '<div class="huge">+' + fmt(off.earned) + '<small>ALLOY EARNED WHILE AWAY</small></div>',
    buttons: [
      { label: 'CLAIM ×2', cls: 'yel', ad: true, sub: 'Double your offline earnings', keepOpen: true, onClick: function (btn) { btn.disabled = true; rewarded('offline_double', function () { claimOffline(off.earned * 2, true); closeModal(); }).then(function (ok) { if (!ok) btn.disabled = false; }); } },
      { label: 'CLAIM', cls: 'primary', onClick: function () { claimOffline(off.earned, false); } }
    ]
  });
}
function dayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function checkStreak() {
  var today = dayKey(new Date());
  if (S.streak.last === today) return null;
  var y = new Date(); y.setDate(y.getDate() - 1);
  var first = !S.streak.last, wasYesterday = S.streak.last === dayKey(y);
  S.streak.count = wasYesterday ? S.streak.count + 1 : 1; S.streak.last = today;
  if (first) return null;
  var inc = S.inc > 0 ? S.inc : steadyIncome();
  return { count: S.streak.count, bonus: inc * 60 * BALANCE.streakMinutes * Math.min(S.streak.count, BALANCE.streakMaxDays), flux: fluxUnlocked() ? S.streak.count : 0 };
}
function applyStreak(st) {
  if (!st) return;
  if (st.bonus > 0) { addAlloy(st.bonus); floatCenter('+' + fmt(st.bonus), '#5cff8f', 22); }
  if (st.flux > 0) addFlux(st.flux);
  toast('DAY ' + st.count + ' STREAK', (st.bonus > 0 ? '+' + fmt(st.bonus) + ' Alloy bonus' : 'Come back tomorrow for more') + (st.flux ? ' · +' + st.flux + ' Flux' : '') + ' · income +' + Math.round(BALANCE.streakBonus * Math.min(st.count, BALANCE.streakMaxDays) * 100) + '%', 'grn');
  Monetize.track('streak', { day: st.count });
}

/* ===================== SETTINGS ===================== */
function openSettings() {
  Sound.init();
  function tog(id, name, sub, on, cls) { return '<div class="setting"><div class="name">' + name + '<small>' + sub + '</small></div><button class="toggle ' + (cls || '') + (on ? ' on' : '') + '" data-set="' + id + '">' + (on ? 'ON' : 'OFF') + '</button></div>'; }
  openModal({
    title: 'SETTINGS',
    html: tog('sound', 'Sound effects', 'Taps, purchases, fanfares', S.settings.sound) + tog('music', 'Music', 'Ambient forge synth', S.settings.music) +
      '<div class="setting"><div class="name">Number format<small>Short (1.5M) or scientific (1.5e6)</small></div><button class="toggle on" data-set="format">' + (S.settings.format === 'sci' ? 'SCI' : 'SHORT') + '</button></div>' +
      '<div class="setting"><div class="name">Save<small>Autosaves every 10 s and when you leave</small></div><button class="toggle on" data-set="save">SAVE NOW</button></div>' +
      '<div class="setting"><div class="name">Hard reset<small>Erase everything, including Stardust</small></div><button class="toggle danger" data-set="reset">RESET</button></div>' +
      '<p class="card-sub" style="margin-top:12px">Neon Forge v' + VERSION + ' · Neon Arcade · ' + fmtTime(S.stats.playSec) + ' played</p>',
    buttons: [{ label: 'DONE', cls: 'primary' }],
    onOpen: function (body) {
      var resetArmed = 0;
      $$('.toggle', body).forEach(function (b) {
        b.addEventListener('click', function () {
          var k = b.dataset.set; Sound.click();
          if (k === 'sound' || k === 'music') { S.settings[k] = !S.settings[k]; b.classList.toggle('on', S.settings[k]); b.textContent = S.settings[k] ? 'ON' : 'OFF'; Sound.applyMusic(); }
          else if (k === 'format') { S.settings.format = S.settings.format === 'sci' ? 'short' : 'sci'; b.textContent = S.settings.format === 'sci' ? 'SCI' : 'SHORT'; updateUI(); }
          else if (k === 'save') { b.textContent = save() ? 'SAVED' : 'FAILED'; setTimeout(function () { b.textContent = 'SAVE NOW'; }, 1200); }
          else if (k === 'reset') {
            if (Date.now() - resetArmed < 5000) { hardReset(); closeModal(); }
            else { resetArmed = Date.now(); b.textContent = 'CONFIRM?'; setTimeout(function () { if (b.parentNode) b.textContent = 'RESET'; resetArmed = 0; }, 5000); }
          }
        });
      });
    }
  });
}
function hardReset() {
  try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
  var settings = S.settings; S = DEFAULT(); S.settings = settings; S.tut = 0;
  sparks.length = 0; floaters.length = 0; rings.length = 0;
  refreshAll(); setTab('forge'); save(); toast('RESET', 'A fresh forge awaits.', 'warn');
}

/* ===================== LOOP / LIFECYCLE ===================== */
var started = false, adPaused = false, hidden = document.hidden, hiddenAt = 0, gpActive = false;
var last = 0, uiAcc = 0, saveAcc = 0, autoAcc = 0, pendingOffline = null, pendingStreak = null;
function syncGameplay() {
  var want = started && !modalOpen && !hidden && !adPaused;
  if (want && !gpActive) { gpActive = true; Monetize.gameplayStart(); }
  else if (!want && gpActive) { gpActive = false; Monetize.gameplayStop(); }
}
function simulate(dt) {
  S.stats.playSec += dt;
  INC = income(); addAlloy(INC * dt);
  if (S.odLeft > 0) { S.odLeft -= dt; if (S.odLeft <= 0) endOverdrive(); }
  else if (S.odCool > 0) { S.odCool = Math.max(0, S.odCool - dt); S.heat = 0; }
  else if (S.heat > 0) S.heat = Math.max(0, S.heat - heatDecay() * dt);
  if (S.frenzyLeft > 0) { S.frenzyLeft -= dt; if (S.frenzyLeft <= 0) { S.frenzyLeft = 0; toast('FRENZY OVER', 'Income back to normal. Grab another when you like.', 'warn'); } }
  if (S.warpCool > 0) S.warpCool = Math.max(0, S.warpCool - dt);
  autoAcc += dt; if (autoAcc >= 2) { autoAcc = 0; autoBuy(); }
  saveAcc += dt; if (saveAcc >= 10) { saveAcc = 0; save(); }
}
function frame(ts) {
  requestAnimationFrame(frame);
  if (!last) last = ts;
  var dt = (ts - last) / 1000; last = ts; if (dt > 0.25) dt = 0.25; if (dt < 0) dt = 0;
  time += dt;
  if (hidden) return;
  if (!started && !DEMO) renderPlay(dt);
  if (adPaused) return;
  if (started) simulate(dt);
  render(dt);
  uiAcc += dt; if (uiAcc >= 0.1) { uiAcc = 0; if (started) updateUI(); }
}
function start() {
  if (started) return;
  started = true; Sound.init();
  var ps = $('#play-screen'); ps.classList.add('out'); setTimeout(function () { ps.classList.add('hidden'); }, 500);
  resize(); syncGameplay(); Monetize.track('game_start', { ascensions: S.stats.ascensions });
  if (pendingOffline && pendingOffline.earned > 0) { showWelcome(pendingOffline); } pendingOffline = null;
  if (pendingStreak) { applyStreak(pendingStreak); pendingStreak = null; }
  updateUI(); save();
}
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { hidden = true; hiddenAt = Date.now(); save(); syncGameplay(); Sound.applyMusic(); }
  else {
    hidden = false; last = 0;
    var gap = hiddenAt ? (Date.now() - hiddenAt) / 1000 : 0; hiddenAt = 0;
    if (started && gap > 2) {
      advanceTimers(gap);
      var off = computeOffline(gap);
      if (gap >= BALANCE.offline.minShowSec && off.earned > 0) showWelcome(off); else addAlloy(off.earned);
    }
    syncGameplay(); Sound.applyMusic(); resize();
  }
});
window.addEventListener('pagehide', function () { save(); });
window.addEventListener('beforeunload', function () { save(); });
Monetize.onAdStart(function () { adPaused = true; Sound.setMuted(true); save(); syncGameplay(); });
Monetize.onAdEnd(function () { adPaused = false; last = 0; Sound.setMuted(false); syncGameplay(); });

/* ===================== DEMO / DEBUG ===================== */
function applyDemo(kind) {
  var d = DEFAULT(); d.settings = S ? S.settings : d.settings; S = d;
  var buyAllUpgradesUnder = function (max) { BALANCE.upgrades.forEach(function (u) { if (u.cost <= max && upgUnlocked(u)) { S.upg[u.id] = true; S.stats.upgradesBought++; } }); };
  var unlockAch = function (n) { for (var i = 0; i < n && i < BALANCE.achievements.length; i++) S.ach[BALANCE.achievements[i].id] = Date.now(); };
  if (kind === 'early') {
    S.alloy = 142; S.runAlloy = 380; S.lifeAlloy = 380; S.gens[0] = 6; S.gens[1] = 1; S.stats.taps = 64; S.tut = 2; S.heat = 0.45; S.mile = 0; unlockAch(1); S.ach.a04 = Date.now(); S.ach.a09 = Date.now();
  } else if (kind === 'mid') {
    S.gens = [112, 86, 64, 48, 35, 22, 12, 6, 2, 0]; S.alloy = 3.1e8; S.runAlloy = 2.4e9; S.lifeAlloy = 2.4e9;
    S.stats.taps = 2400; S.stats.overdrives = 14; S.tut = 99; S.mile = 2; S.frenzyLeft = 171; S.odLeft = 6; S.heat = 1; S.stats.playSec = 1900;
    buyAllUpgradesUnder(1e8); unlockAch(11); S.streak.count = 3;
  } else if (kind === 'ascend') {
    S.gens = [230, 190, 160, 140, 120, 95, 70, 45, 26, 12]; S.alloy = 4.8e12; S.runAlloy = 9.6e12; S.lifeAlloy = 3.1e13;
    S.stardust = 41; S.stardustTotal = 212; S.chart = { head: 3, hammer: 3, autobuy: 1, sleep: 2, odcore: 1, flux: 1, stellar: 4 }; S.flux = 23; S.stats.fluxEarned = 61;
    S.stats.ascensions = 5; S.stats.taps = 9100; S.stats.overdrives = 48; S.tut = 99; S.mile = 5; S.stats.playSec = 14000; S.streak.count = 5;
    buyAllUpgradesUnder(Infinity); unlockAch(17);
  }
  S.mile = 0; checkMilestones(); S.newAch = 0;
}
var demoTapTimer = null;
function runDemo(kind) {
  applyDemo(kind); refreshAll();
  if (!started) { started = true; $('#play-screen').classList.add('hidden'); resize(); updateUI(); }
  if (demoTapTimer) clearInterval(demoTapTimer);
  demoTapTimer = setInterval(function () { if (!modalOpen || kind === 'ascend') { var saveHeat = S.heat, od = S.odLeft; tap(geom.cx + rnd(-geom.R * 0.5, geom.R * 0.5), geom.cy + rnd(-geom.R * 0.4, geom.R * 0.4)); if (kind !== 'early') { S.heat = saveHeat; S.odLeft = od; } } }, 260);
  if (kind === 'ascend') { setTab('ascend'); setTimeout(openAscendModal, 400); }
  if (kind === 'mid') setTimeout(function () { setTab('forge'); }, 50);
}
window.__forge = {
  version: VERSION, balance: BALANCE,
  state: function () { return S; },
  income: function () { return income(); },
  tapValue: function () { return tapValue(); },
  stardustFor: stardustFor,
  save: save, load: function () { S = load(); refreshAll(); return S; },
  tap: function () { tap(geom.cx, geom.cy); },
  buyGen: function (i, n) { return buyGen(i, n || 1); },
  buyUpgrade: buyUpgrade, buyChart: buyChart, buyFlux: buyFlux,
  ascend: function () { var g = stardustFor(S.runAlloy); if (g > 0) doAscend(g, false); return g; },
  cheat: function (patch) { Object.keys(patch || {}).forEach(function (k) { S[k] = patch[k]; }); refreshAll(); return S; },
  demo: runDemo, start: start, isStarted: function () { return started; }, modalOpen: function () { return modalOpen; }, closeModal: closeModal,
  fmt: fmt
};

/* ===================== BOOT ===================== */
S = load();
buildUI(); resize();
if (!DEMO && S.t > 0) {
  var gap0 = (Date.now() - S.t) / 1000;
  if (gap0 > 2) {
    advanceTimers(gap0);
    var off0 = computeOffline(gap0);
    if (gap0 >= BALANCE.offline.minShowSec && off0.earned > 0) pendingOffline = off0; else addAlloy(off0.earned);
  }
}
if (!DEMO) pendingStreak = checkStreak(); else S.streak.last = dayKey(new Date());
if (S.stats.ascensions > 0 || totalGens() > 0) setText($('#play-foot'), 'Welcome back, Forgemaster · ' + fmt(S.lifeAlloy) + ' Alloy smelted all time');
Monetize.init({ gameId: 'neon-forge' }).then(function () { Monetize.loadingFinished(); if (Monetize.host !== 'web') $$('.ad-tag').forEach(function (t) { t.textContent = 'WATCH AD'; }); }).catch(function () {});
requestAnimationFrame(frame);
if (DEMO) setTimeout(function () { runDemo(DEMO); }, 50);
})();
