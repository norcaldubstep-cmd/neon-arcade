/* Orbit Dash — content data: hazard patterns, skins, trails, achievements, missions, wheel prizes.
 * Angular unit for patterns is the BEAT (20 degrees; 18 beats per lap).
 * Item format: [type, atBeat, lane, lenBeats, opts]  lane: 0 = inner, 1 = outer, 2 = swing/any
 * Types: bar | spike | swing | laser | coin | gem | coins (opts: {n, gap})
 * The sequencer mirrors lanes (0<->1) at random so every pattern plays both ways. */
(function (global) {
  'use strict';

  var PATTERNS = [
    // ---- Tier 1: learn the flip ----
    { id: 'solo-bar', name: 'Solo Bar', tier: 1, len: 3.5, items: [['bar', 0, 0, 2], ['coins', 0.2, 1, 0, { n: 3, gap: 0.7 }]] },
    { id: 'twin-steps', name: 'Twin Steps', tier: 1, len: 6.5, items: [['bar', 0, 0, 1.5], ['coins', 2.0, 0, 0, { n: 2, gap: 0.6 }], ['bar', 3.6, 1, 1.5], ['coins', 5.4, 1, 0, { n: 2, gap: 0.6 }]] },
    { id: 'spike-trio', name: 'Spike Trio', tier: 1, len: 5, items: [['spike', 0, 0, 0.6], ['spike', 1.6, 0, 0.6], ['spike', 3.2, 0, 0.6], ['coins', 0.3, 1, 0, { n: 4, gap: 0.9 }]] },
    { id: 'coin-arc', name: 'Coin Arc', tier: 1, len: 4.5, items: [['coins', 0, 0, 0, { n: 6, gap: 0.65 }]] },
    { id: 'long-wall', name: 'Long Wall', tier: 1, len: 5.5, items: [['bar', 0, 0, 4], ['coins', 0.4, 1, 0, { n: 3, gap: 0.8 }], ['gem', 3.2, 1, 0]] },
    { id: 'gem-step', name: 'Gem Step', tier: 1, len: 5, items: [['bar', 0, 1, 1.2], ['gem', 2.4, 1, 0], ['bar', 3.4, 0, 1.2]] },

    // ---- Tier 2: rhythm ----
    { id: 'zigzag', name: 'Zigzag', tier: 2, len: 9.5, items: [['bar', 0, 0, 1.2], ['bar', 2.4, 1, 1.2], ['bar', 4.8, 0, 1.2], ['bar', 7.2, 1, 1.2], ['coin', 1.8, 1, 0], ['coin', 4.2, 0, 0], ['coin', 6.6, 1, 0]] },
    { id: 'pincer', name: 'Pincer', tier: 2, len: 6.5, items: [['bar', 0, 0, 2], ['bar', 3.1, 1, 2], ['coins', 0.3, 1, 0, { n: 2, gap: 0.7 }], ['gem', 4.0, 0, 0]] },
    { id: 'spike-alt', name: 'Spike Alternator', tier: 2, len: 8, items: [['spike', 0, 0, 0.6], ['spike', 1.7, 1, 0.6], ['spike', 3.4, 0, 0.6], ['spike', 5.1, 1, 0.6], ['coins', 6.2, 0, 0, { n: 3, gap: 0.6 }]] },
    { id: 'swing-intro', name: 'Swing Intro', tier: 2, len: 5, items: [['coins', 0, 1, 0, { n: 2, gap: 0.6 }], ['swing', 2.2, 2, 0.9, { period: 1.9 }], ['coin', 4.2, 0, 0]] },
    { id: 'gem-trap', name: 'Gem Trap', tier: 2, len: 6, items: [['bar', 0, 0, 1], ['gem', 1.7, 0, 0], ['bar', 2.8, 1, 1.2], ['coins', 4.4, 0, 0, { n: 2, gap: 0.6 }]] },

    // ---- Tier 3: reaction ----
    { id: 'laser-alley', name: 'Laser Alley', tier: 3, len: 10, items: [['laser', 2, 0, 0.5], ['coin', 3.6, 1, 0], ['laser', 5, 1, 0.5], ['coin', 6.6, 0, 0], ['laser', 8, 0, 0.5]] },
    { id: 'stutter', name: 'Stutter', tier: 3, len: 9.5, items: [['bar', 0, 0, 0.8], ['bar', 1.9, 1, 0.8], ['bar', 3.8, 0, 0.8], ['bar', 5.7, 1, 0.8], ['bar', 7.6, 0, 0.8], ['gem', 8.8, 1, 0]] },
    { id: 'swing-pair', name: 'Swing Pair', tier: 3, len: 7.5, items: [['swing', 1, 2, 0.9, { period: 2.0, phase: 0 }], ['coin', 2.9, 0, 0], ['swing', 4.6, 2, 0.9, { period: 2.0, phase: 0.5 }]] },
    { id: 'wall-spikes', name: 'Wall & Spikes', tier: 3, len: 7.5, items: [['bar', 0, 0, 3], ['coins', 0.3, 1, 0, { n: 3, gap: 0.8 }], ['spike', 4.3, 1, 0.6], ['spike', 5.7, 1, 0.6], ['gem', 5.0, 0, 0]] },
    { id: 'coin-gauntlet', name: 'Coin Gauntlet', tier: 3, len: 10, items: [['coins', 0, 0, 0, { n: 4, gap: 0.6 }], ['bar', 2.9, 0, 1.5], ['coins', 5.0, 1, 0, { n: 4, gap: 0.6 }], ['bar', 7.8, 1, 1.5]] },

    // ---- Tier 4: pressure ----
    { id: 'laser-storm', name: 'Laser Storm', tier: 4, len: 8.5, items: [['laser', 1.5, 0, 0.5], ['laser', 3.2, 1, 0.5], ['laser', 4.9, 0, 0.5], ['laser', 6.6, 1, 0.5], ['gem', 7.8, 0, 0]] },
    { id: 'swing-alley', name: 'Swing Alley', tier: 4, len: 9, items: [['swing', 1, 2, 0.9, { period: 1.9 }], ['bar', 3.6, 0, 1.5], ['coin', 3.9, 1, 0], ['coin', 4.6, 1, 0], ['swing', 6.8, 2, 0.9, { period: 1.7, phase: 0.3 }]] },
    { id: 'rapid-zig', name: 'Rapid Zig', tier: 4, len: 11, items: [['bar', 0, 0, 0.7], ['bar', 1.8, 1, 0.7], ['bar', 3.6, 0, 0.7], ['bar', 5.4, 1, 0.7], ['bar', 7.2, 0, 0.7], ['bar', 9.0, 1, 0.7]] },
    { id: 'spike-field', name: 'Spike Field', tier: 4, len: 11, items: [['spike', 0, 0, 0.6], ['spike', 1.7, 1, 0.6], ['spike', 3.4, 0, 0.6], ['gem', 4.6, 1, 0], ['spike', 5.6, 1, 0.6], ['spike', 7.3, 0, 0.6], ['spike', 9.0, 1, 0.6], ['coin', 10.2, 0, 0]] },
    { id: 'hidden-laser', name: 'Hidden Laser', tier: 4, len: 8.5, items: [['bar', 0, 0, 2], ['coin', 2.6, 1, 0], ['laser', 3.8, 1, 0.5], ['bar', 5.6, 0, 2], ['coin', 6.2, 1, 0]] },

    // ---- Tier 5: mastery ----
    { id: 'chaos-mix', name: 'Chaos Mix', tier: 5, len: 13, items: [['spike', 0, 0, 0.6], ['bar', 1.9, 1, 1.0], ['laser', 4.2, 0, 0.5], ['swing', 6.4, 2, 0.9, { period: 1.8 }], ['bar', 8.6, 1, 0.9], ['spike', 10.8, 0, 0.6], ['gem', 12.2, 1, 0]] },
    { id: 'double-swing', name: 'Double Swing', tier: 5, len: 6.5, items: [['swing', 1.2, 2, 0.9, { period: 1.8, phase: 0 }], ['swing', 3.4, 2, 0.9, { period: 1.8, phase: 0.5 }], ['gem', 5.4, 0, 0]] },
    { id: 'laser-weave', name: 'Laser Weave', tier: 5, len: 9.5, items: [['laser', 1.2, 0, 0.5], ['laser', 2.9, 1, 0.5], ['laser', 4.6, 0, 0.5], ['laser', 6.3, 1, 0.5], ['laser', 8.0, 0, 0.5]] },
    { id: 'wall-run', name: 'Wall Run', tier: 5, len: 12, items: [['bar', 0, 0, 6], ['coins', 0.4, 1, 0, { n: 4, gap: 0.8 }], ['gem', 4.4, 1, 0], ['bar', 7.3, 1, 2.2], ['spike', 10.8, 0, 0.6]] },
    { id: 'final-approach', name: 'Final Approach', tier: 5, len: 14.5, items: [['bar', 0, 1, 0.8], ['bar', 2.0, 0, 0.8], ['spike', 4.0, 1, 0.6], ['laser', 5.9, 0, 0.5], ['bar', 7.7, 1, 1.2], ['swing', 10.3, 2, 0.9, { period: 1.7 }], ['bar', 12.6, 0, 1.0], ['gem', 13.0, 1, 0]] },
  ];

  // Ship skins. unlock: { coins: n } | { ach: id } | null (default)
  var SHIPS = [
    { id: 'dart', name: 'Dart', desc: 'Standard issue', color: '#3cf0ff', unlock: null },
    { id: 'wedge', name: 'Wedge', desc: 'Wide and steady', color: '#5cff8f', unlock: { coins: 150 } },
    { id: 'needle', name: 'Needle', desc: 'Thin. Fast-looking.', color: '#ff3ca6', unlock: { coins: 250 } },
    { id: 'saucer', name: 'Saucer', desc: 'Classic visitor', color: '#ffd23c', unlock: { coins: 400 } },
    { id: 'hex', name: 'Hex', desc: 'Six sides, zero fear', color: '#a86cff', unlock: { coins: 500 } },
    { id: 'star', name: 'Star', desc: 'Five points of style', color: '#fff27a', unlock: { coins: 650 } },
    { id: 'comet', name: 'Comet', desc: 'Burning bright', color: '#ff8a3c', unlock: { coins: 800 } },
    { id: 'blade', name: 'Blade', desc: 'Cuts the orbit', color: '#7af5ff', unlock: { coins: 1000 } },
    { id: 'orb', name: 'Orb', desc: 'Pure energy', color: '#ffffff', unlock: { coins: 1200 } },
    { id: 'crown', name: 'Crown', desc: 'Score 5000 in a run', color: '#ffd23c', unlock: { ach: 'score_5000' } },
    { id: 'ghost', name: 'Ghost', desc: '25 near misses in a run', color: '#c8f7ff', unlock: { ach: 'near_25' } },
    { id: 'phoenix', name: 'Phoenix', desc: 'Revive from the ashes', color: '#ff5c3c', unlock: { ach: 'revive_1' } },
    { id: 'void', name: 'Void', desc: '7-day streak', color: '#ff3ca6', unlock: { ach: 'streak_7' } },
  ];
  var TRAILS = [
    { id: 'spark', name: 'Spark', desc: 'Clean neon line', unlock: null },
    { id: 'neon', name: 'Neon Wide', desc: 'Thick glowing ribbon', unlock: { coins: 200 } },
    { id: 'ember', name: 'Ember', desc: 'Falling fire motes', unlock: { coins: 350 } },
    { id: 'prism', name: 'Prism', desc: 'Rainbow shimmer', unlock: { coins: 600 } },
    { id: 'bubbles', name: 'Bubbles', desc: 'Pop pop pop', unlock: { coins: 750 } },
    { id: 'glitch', name: 'Glitch', desc: 'Reach x5 combo', unlock: { ach: 'combo_5' } },
  ];

  // Achievements: test(stats, run) -> boolean. reward: { coins } or { skin } (skin unlock is handled via ach id)
  var ACHIEVEMENTS = [
    { id: 'first_flight', name: 'First Flight', desc: 'Finish your first run', reward: 20, test: function (s) { return s.runs >= 1; } },
    { id: 'dodger_100', name: 'Dodger', desc: 'Dodge 100 hazards total', reward: 50, test: function (s) { return s.dodged >= 100; } },
    { id: 'dodger_1000', name: 'Untouchable', desc: 'Dodge 1,000 hazards total', reward: 150, test: function (s) { return s.dodged >= 1000; } },
    { id: 'score_500', name: 'Warming Up', desc: 'Score 500 in one run', reward: 50, test: function (s, r) { return r.score >= 500; } },
    { id: 'score_2000', name: 'Orbital', desc: 'Score 2,000 in one run', reward: 100, test: function (s, r) { return r.score >= 2000; } },
    { id: 'score_5000', name: 'Crowned', desc: 'Score 5,000 in one run', reward: 0, skin: 'crown', test: function (s, r) { return r.score >= 5000; } },
    { id: 'near_10', name: 'Close Shave', desc: '10 near misses in one run', reward: 60, test: function (s, r) { return r.near >= 10; } },
    { id: 'near_25', name: 'Ghost Protocol', desc: '25 near misses in one run', reward: 0, skin: 'ghost', test: function (s, r) { return r.near >= 25; } },
    { id: 'combo_5', name: 'Overclock', desc: 'Reach a x5 multiplier', reward: 0, skin: 'glitch', test: function (s, r) { return r.maxMult >= 5; } },
    { id: 'coins_500', name: 'Hoarder', desc: 'Collect 500 coins total', reward: 80, test: function (s) { return s.coinsTotal >= 500; } },
    { id: 'streak_7', name: 'Regular', desc: 'Keep a 7-day streak', reward: 0, skin: 'void', test: function (s) { return s.bestStreak >= 7; } },
    { id: 'revive_1', name: 'Phoenix', desc: 'Revive from a crash', reward: 0, skin: 'phoenix', test: function (s) { return s.revives >= 1; } },
    { id: 'survive_180', name: 'Marathon', desc: 'Survive 3 minutes in one run', reward: 150, test: function (s, r) { return r.time >= 180; } },
    { id: 'collector_5', name: 'Collector', desc: 'Own 5 ships or trails', reward: 100, test: function (s) { return s.owned >= 5; } },
    { id: 'runs_50', name: 'Veteran', desc: 'Play 50 runs', reward: 200, test: function (s) { return s.runs >= 50; } },
    { id: 'flips_1000', name: 'Flip Master', desc: 'Flip 1,000 times total', reward: 80, test: function (s) { return s.flips >= 1000; } },
  ];

  // Daily mission templates. scope: 'run' (reset each run) | 'day' (cumulative today). tiers of n/reward.
  var MISSION_TEMPLATES = [
    { id: 'coins_day', scope: 'day', stat: 'coins', text: 'Collect {n} coins today', n: [60, 120, 200], reward: [40, 70, 110] },
    { id: 'near_run', scope: 'run', stat: 'near', text: '{n} near misses in one run', n: [5, 10, 15], reward: [50, 80, 120] },
    { id: 'score_run', scope: 'run', stat: 'score', text: 'Score {n} in one run', n: [300, 800, 1500], reward: [40, 80, 130] },
    { id: 'runs_day', scope: 'day', stat: 'runs', text: 'Play {n} runs today', n: [3, 5, 8], reward: [30, 50, 80] },
    { id: 'dodge_day', scope: 'day', stat: 'dodged', text: 'Dodge {n} hazards today', n: [50, 120, 250], reward: [40, 70, 110] },
    { id: 'combo_run', scope: 'run', stat: 'maxMult', text: 'Reach a x{n} multiplier', n: [3, 4, 5], reward: [50, 80, 120] },
    { id: 'time_run', scope: 'run', stat: 'time', text: 'Survive {n} seconds', n: [45, 90, 150], reward: [40, 80, 130] },
    { id: 'gems_day', scope: 'day', stat: 'gems', text: 'Collect {n} gems today', n: [3, 6, 10], reward: [40, 70, 100] },
    { id: 'flips_run', scope: 'run', stat: 'flips', text: 'Flip {n} times in one run', n: [40, 80, 120], reward: [40, 70, 100] },
    { id: 'revive_day', scope: 'day', stat: 'revives', text: 'Revive once today', n: [1, 1, 1], reward: [60, 60, 60] },
  ];

  var WHEEL = [
    { label: '25', coins: 25, color: '#1d4e8a', w: 22 },
    { label: '100', coins: 100, color: '#19b9d6', w: 12 },
    { label: '50', coins: 50, color: '#7a2ca0', w: 20 },
    { label: 'x2 RUN', boost: true, color: '#e0208a', w: 12 },
    { label: '75', coins: 75, color: '#1d4e8a', w: 14 },
    { label: '250', coins: 250, color: '#ffb200', w: 5 },
    { label: 'TRIAL', trial: true, color: '#2e9e5f', w: 9 },
    { label: '150', coins: 150, color: '#7a2ca0', w: 6 },
  ];

  global.OrbitData = { PATTERNS: PATTERNS, SHIPS: SHIPS, TRAILS: TRAILS, ACHIEVEMENTS: ACHIEVEMENTS, MISSION_TEMPLATES: MISSION_TEMPLATES, WHEEL: WHEEL, BEAT: Math.PI / 9 };
})(window);
