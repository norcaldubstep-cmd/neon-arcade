/* Orbit Dash — procedural Web Audio: SFX + sequenced synth music. No audio files. */
(function (global) {
  'use strict';
  var ctx = null, master = null, sfxBus = null, musBus = null, comp = null;
  var sfxOn = true, musOn = true, muted = false;
  var music = { playing: false, step: 0, nextTime: 0, timer: null, bpm: 112, intensity: 0, bar: 0 };

  function ensure() {
    if (ctx) return ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9;
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.18;
      sfxBus = ctx.createGain(); sfxBus.gain.value = sfxOn ? 1 : 0;
      musBus = ctx.createGain(); musBus.gain.value = musOn ? 0.55 : 0;
      sfxBus.connect(comp); musBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }
  function resume() { var c = ensure(); if (c && c.state === 'suspended') { c.resume().catch(function () {}); } }
  function now() { return ctx ? ctx.currentTime : 0; }

  // --- primitive voices ------------------------------------------------------
  function tone(opts) {
    if (!ctx || !sfxOn || muted) return;
    var t = now() + (opts.delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = opts.type || 'sine';
    o.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t + (opts.dur || 0.1));
    var a = opts.a || 0.003, d = opts.dur || 0.1, v = opts.v || 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    var dest = opts.bus || sfxBus;
    if (opts.filter) { var f = ctx.createBiquadFilter(); f.type = opts.filter.type || 'lowpass'; f.frequency.value = opts.filter.f || 2000; f.Q.value = opts.filter.q || 1; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(dest);
    o.start(t); o.stop(t + d + 0.02);
  }
  var noiseBuf = null;
  function noise(opts) {
    if (!ctx || !sfxOn || muted) return;
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.0, ctx.sampleRate); var ch = noiseBuf.getChannelData(0); for (var i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
    var t = now() + (opts.delay || 0);
    var s = ctx.createBufferSource(); s.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = opts.type || 'bandpass'; f.frequency.setValueAtTime(opts.f0 || 1200, t); if (opts.f1) f.frequency.exponentialRampToValueAtTime(opts.f1, t + opts.dur); f.Q.value = opts.q || 0.8;
    var g = ctx.createGain(); var v = opts.v || 0.2, d = opts.dur || 0.2;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (opts.a || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(opts.bus || sfxBus); s.start(t); s.stop(t + d + 0.02);
  }

  // --- SFX --------------------------------------------------------------------
  var SFX = {
    flip: function () { noise({ f0: 900, f1: 2600, dur: 0.09, v: 0.12, q: 1.2 }); tone({ type: 'triangle', f0: 420, f1: 760, dur: 0.08, v: 0.08 }); },
    tick: function (combo) { var c = Math.min(combo || 0, 16); var f = 520 * Math.pow(1.0595, c); tone({ type: 'square', f0: f, f1: f * 1.15, dur: 0.06, v: 0.07, filter: { f: 3200 } }); tone({ type: 'sine', f0: f * 2, dur: 0.05, v: 0.04 }); },
    near: function (combo) { var c = Math.min(combo || 0, 14); var f = 880 * Math.pow(1.0595, c); tone({ type: 'sawtooth', f0: f * 0.5, f1: f * 1.6, dur: 0.16, v: 0.1, filter: { f: 4000 } }); tone({ type: 'sine', f0: f, f1: f * 2, dur: 0.14, v: 0.09, delay: 0.02 }); noise({ f0: 2400, f1: 6000, dur: 0.12, v: 0.08 }); },
    coin: function (n) { var k = Math.min(n || 0, 12); var f = 1046 * Math.pow(1.0595, (k * 2) % 14); tone({ type: 'sine', f0: f, dur: 0.09, v: 0.12 }); tone({ type: 'sine', f0: f * 1.5, dur: 0.12, v: 0.1, delay: 0.05 }); },
    gem: function () { [0, 0.06, 0.12, 0.18].forEach(function (d, i) { tone({ type: 'triangle', f0: 1046 * [1, 1.25, 1.5, 2][i], dur: 0.18, v: 0.11, delay: d }); }); },
    laserTele: function () { tone({ type: 'square', f0: 220, f1: 440, dur: 0.22, v: 0.045, filter: { f: 1200 } }); },
    laserFire: function () { noise({ type: 'highpass', f0: 1500, dur: 0.22, v: 0.12 }); tone({ type: 'sawtooth', f0: 180, f1: 60, dur: 0.25, v: 0.1, filter: { f: 900 } }); },
    die: function () { noise({ type: 'lowpass', f0: 3000, f1: 120, dur: 0.7, v: 0.5, q: 0.4 }); tone({ type: 'sawtooth', f0: 220, f1: 28, dur: 0.75, v: 0.3, filter: { f: 700 } }); tone({ type: 'square', f0: 110, f1: 20, dur: 0.6, v: 0.2, delay: 0.03 }); },
    revive: function () { [0, 0.08, 0.16, 0.24, 0.32].forEach(function (d, i) { tone({ type: 'triangle', f0: 392 * Math.pow(1.0595, [0, 4, 7, 12, 16][i]), dur: 0.3, v: 0.12, delay: d }); }); noise({ f0: 400, f1: 4000, dur: 0.5, v: 0.08 }); },
    best: function () { var seq = [0, 4, 7, 12, 7, 12, 16, 19]; seq.forEach(function (s, i) { tone({ type: 'square', f0: 523 * Math.pow(1.0595, s), dur: 0.22, v: 0.09, delay: i * 0.07, filter: { f: 3000 } }); tone({ type: 'sine', f0: 523 * Math.pow(1.0595, s) / 2, dur: 0.22, v: 0.06, delay: i * 0.07 }); }); },
    ach: function () { [0, 7, 12].forEach(function (s, i) { tone({ type: 'triangle', f0: 659 * Math.pow(1.0595, s), dur: 0.35, v: 0.11, delay: i * 0.09 }); }); },
    ui: function () { tone({ type: 'sine', f0: 660, f1: 880, dur: 0.06, v: 0.08 }); },
    uiBack: function () { tone({ type: 'sine', f0: 520, f1: 380, dur: 0.07, v: 0.07 }); },
    buy: function () { [0, 0.07, 0.14].forEach(function (d, i) { tone({ type: 'sine', f0: [784, 988, 1318][i], dur: 0.14, v: 0.12, delay: d }); }); },
    deny: function () { tone({ type: 'square', f0: 160, f1: 120, dur: 0.14, v: 0.09, filter: { f: 800 } }); },
    spinTick: function () { tone({ type: 'square', f0: 1400, dur: 0.025, v: 0.05, filter: { f: 4000 } }); },
    win: function () { [0, 4, 7, 12, 16, 19, 24].forEach(function (s, i) { tone({ type: 'triangle', f0: 440 * Math.pow(1.0595, s), dur: 0.26, v: 0.1, delay: i * 0.06 }); }); },
    combo: function (m) { var base = 660 * Math.pow(1.0595, Math.min(m, 6) * 3); tone({ type: 'triangle', f0: base, f1: base * 1.5, dur: 0.2, v: 0.12 }); tone({ type: 'sine', f0: base * 2, dur: 0.25, v: 0.07, delay: 0.05 }); },
    countdown: function () { tone({ type: 'sine', f0: 880, dur: 0.1, v: 0.1 }); },
  };

  // --- Music: 16-step sequencer, intensity-driven ------------------------------
  var ROOT = 55; // A1
  var PROG = [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [7, 10, 14, 17]]; // minor-ish neon pads
  var ARP = [0, 7, 12, 15, 19, 15, 12, 7, 0, 7, 12, 19, 24, 19, 12, 7];
  function mt(semi, oct) { return ROOT * Math.pow(2, (semi + (oct || 0) * 12) / 12); }
  function musicTone(type, f0, f1, t, dur, v, filt) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (filt) { var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filt; f.Q.value = 2; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(musBus); o.start(t); o.stop(t + dur + 0.02);
  }
  function musicNoise(t, dur, v, hp) {
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.0, ctx.sampleRate); var ch = noiseBuf.getChannelData(0); for (var i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; var f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 6000;
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(musBus); s.start(t); s.stop(t + dur + 0.02);
  }
  function scheduleStep(step, t) {
    var bar = Math.floor(step / 16), s = step % 16, chord = PROG[bar % 4], inten = music.intensity;
    var stepDur = 60 / music.bpm / 4;
    // kick on 1 and 3 (+ offbeats at high intensity)
    if (s % 8 === 0 || (inten > 0.6 && s === 10) || (inten > 0.85 && s === 14)) musicTone('sine', 150, 40, t, 0.22, 0.5);
    // hats
    if (s % 2 === 1) musicNoise(t, 0.04, 0.05 + inten * 0.05, 7000);
    if (inten > 0.4 && s % 4 === 2) musicNoise(t, 0.12, 0.06, 3000); // snare-ish
    // bass
    if (s % 4 === 0 || (inten > 0.5 && s % 4 === 2)) musicTone('sawtooth', mt(chord[0], 0), null, t, stepDur * 1.8, 0.16, 500 + inten * 900);
    // pad on bar start
    if (s === 0) chord.forEach(function (n) { musicTone('triangle', mt(n, 2), null, t, stepDur * 15, 0.035 + inten * 0.02, 1800); });
    // arp (denser with intensity)
    var arpOn = inten > 0.15 ? (s % 2 === 0 || inten > 0.55) : (s % 4 === 0);
    if (arpOn) musicTone('square', mt(chord[0] + ARP[s] % 24, 2), null, t, stepDur * 0.9, 0.045 + inten * 0.03, 2600 + inten * 2400);
    // lead sparkle at high intensity
    if (inten > 0.7 && (s === 6 || s === 13)) musicTone('sine', mt(chord[(s >> 2) % 4], 4), mt(chord[(s >> 2) % 4], 4) * 1.01, t, stepDur * 2, 0.05);
  }
  function tickMusic() {
    if (!music.playing || !ctx) return;
    var ahead = 0.25, stepDur = 60 / music.bpm / 4;
    while (music.nextTime < ctx.currentTime + ahead) {
      scheduleStep(music.step, music.nextTime);
      music.nextTime += stepDur; music.step++;
    }
  }
  function startMusic() {
    if (!ensure() || music.playing) return;
    music.playing = true; music.step = 0; music.nextTime = ctx.currentTime + 0.05;
    music.timer = setInterval(tickMusic, 80);
  }
  function stopMusic() { music.playing = false; if (music.timer) clearInterval(music.timer); music.timer = null; }
  function setIntensity(v) { music.intensity = Math.max(0, Math.min(1, v)); music.bpm = 108 + Math.round(music.intensity * 44); }

  function applyGains() {
    if (!ctx) return;
    var t = ctx.currentTime;
    sfxBus.gain.setTargetAtTime(sfxOn && !muted ? 1 : 0, t, 0.02);
    musBus.gain.setTargetAtTime(musOn && !muted ? 0.55 : 0, t, 0.05);
  }

  global.Sound = {
    ensure: ensure, resume: resume,
    get ctx() { return ctx; },
    play: function (name, arg) { if (!ctx) return; try { var f = SFX[name]; if (f) f(arg); } catch (e) {} },
    music: { start: startMusic, stop: stopMusic, setIntensity: setIntensity, get playing() { return music.playing; } },
    setSfx: function (on) { sfxOn = !!on; applyGains(); },
    setMusic: function (on) { musOn = !!on; applyGains(); if (musOn && !muted && !music.playing && ctx) startMusic(); },
    get sfxOn() { return sfxOn; }, get musicOn() { return musOn; },
    mute: function () { muted = true; applyGains(); },
    unmute: function () { muted = false; applyGains(); },
    get muted() { return muted; },
    suspend: function () { if (ctx && ctx.state === 'running') ctx.suspend().catch(function () {}); },
  };
})(window);
