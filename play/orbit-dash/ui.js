/* Orbit Dash — UI + game flow: menus, hangar, missions, daily wheel, awards, game over, ads, input, main loop. */
(function () {
  'use strict';
  var C = window.__orbitCore, R = window.__orbitRender, G = C.G, save = C.save, D = C.D, M = C.M, $ = C.$, show = C.show, hide = C.hide, on = C.on;
  var DEMO = C.DEMO, busy = false, pendingToasts = [];
  var PANELS = ['menu', 'pause', 'gameover', 'skins', 'missions', 'daily', 'achievements'];
  function hideAll() { PANELS.forEach(hide); }

  // ---------------------------------------------------------------- toasts
  function toast(text, cls, ms) {
    var box = $('toasts'); if (!box) return;
    var el = document.createElement('div'); el.className = 'toast ' + (cls || ''); el.textContent = text; box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320); }, ms || 2300);
  }

  // ---------------------------------------------------------------- skins
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function currentShip() { return byId(D.SHIPS, save.ship) || D.SHIPS[0]; }
  function currentTrail() { return byId(D.TRAILS, save.trail) || D.TRAILS[0]; }
  function isOwned(kind, id) { var list = kind === 'ship' ? save.ships : save.trails; if (list.indexOf(id) >= 0) return true; var t = save.trials[id]; return typeof t === 'number' && t > Date.now(); }
  function isTrial(id) { var t = save.trials[id]; return typeof t === 'number' && t > Date.now(); }
  function validateEquipped() { if (!isOwned('ship', save.ship)) save.ship = 'dart'; if (!isOwned('trail', save.trail)) save.trail = 'spark'; }
  function ownedCount() { return save.ships.length + save.trails.length; }
  function unlockSkin(id) { if (byId(D.SHIPS, id) && save.ships.indexOf(id) < 0) save.ships.push(id); if (byId(D.TRAILS, id) && save.trails.indexOf(id) < 0) save.trails.push(id); }

  // ---------------------------------------------------------------- missions + day stats
  function ensureMissions() {
    var today = C.todayStr();
    if (save.missions.date === today && save.missions.list.length === 3) return;
    var r = C.mulberry(C.hashStr('orbit-dash-' + today)), pool = D.MISSION_TEMPLATES.slice(), list = [];
    while (list.length < 3 && pool.length) {
      var t = pool.splice(Math.floor(r() * pool.length), 1)[0];
      var idx = r() < 0.5 ? 0 : r() < 0.7 ? 1 : 2;
      list.push({ tid: t.id, idx: idx, n: t.n[idx], reward: t.reward[idx], prog: 0, done: false });
    }
    save.missions = { date: today, list: list, day: {}, seen: '' };
    C.persistSoon();
  }
  function dayStat(k, n) { ensureMissions(); save.missions.day[k] = (save.missions.day[k] || 0) + n; }
  function missionsTick() {
    ensureMissions();
    var changed = false;
    save.missions.list.forEach(function (m) {
      if (m.done) return;
      var t = byId(D.MISSION_TEMPLATES, m.tid); if (!t) return;
      var v = t.scope === 'run' ? (G.mode === 'play' || G.mode === 'dying' || G.mode === 'over' ? (G.run[t.stat] || 0) : 0) : (save.missions.day[t.stat] || 0);
      var p = Math.min(m.n, Math.max(m.prog || 0, v));
      if (p !== m.prog) { m.prog = p; changed = true; }
      if (m.prog >= m.n) { m.done = true; save.coins += m.reward; toast('MISSION COMPLETE  +' + m.reward, 'green', 2600); Sound.play('ach'); M.happyTime(); M.track('mission_done', { id: m.tid }); changed = true; }
    });
    if (changed) { C.persistSoon(); refreshMenu(); }
  }
  function missionText(m) { var t = byId(D.MISSION_TEMPLATES, m.tid); return t ? t.text.replace('{n}', m.n) : m.tid; }
  function renderMissions() {
    ensureMissions(); save.missions.seen = C.todayStr(); C.persistSoon();
    var box = $('missions-list'); box.innerHTML = '';
    save.missions.list.forEach(function (m) {
      var el = document.createElement('div'); el.className = 'item' + (m.done ? ' done' : '');
      el.innerHTML = '<div class="ic">' + (m.done ? '✓' : '◎') + '</div><div class="tx"><div class="n">' + missionText(m) + '</div><div class="d">' + (m.done ? 'Complete' : Math.min(m.prog, m.n) + ' / ' + m.n) + '</div><div class="bar"><i style="width:' + Math.round(100 * Math.min(1, m.prog / m.n)) + '%"></i></div></div><div class="rw">+' + m.reward + '</div>';
      box.appendChild(el);
    });
    var now = new Date(), end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), ms = end - now, h = Math.floor(ms / 3600000), mi = Math.floor(ms % 3600000 / 60000);
    $('missions-timer').textContent = 'NEW MISSIONS IN ' + h + 'H ' + String(mi).padStart(2, '0') + 'M';
    refreshMenu();
  }

  // ---------------------------------------------------------------- achievements
  function checkAchievements() {
    var s = save.stats; s.owned = ownedCount(); s.bestStreak = Math.max(s.bestStreak || 0, save.streak.count || 0);
    var any = false;
    D.ACHIEVEMENTS.forEach(function (a) {
      if (save.ach[a.id]) return;
      var ok = false; try { ok = !!a.test(s, G.run); } catch (e) { ok = false; }
      if (!ok) return;
      save.ach[a.id] = Date.now(); any = true;
      if (a.reward) save.coins += a.reward;
      if (a.skin) unlockSkin(a.skin);
      toast('AWARD · ' + a.name + (a.reward ? '  +' + a.reward : a.skin ? '  NEW SKIN' : ''), 'gold', 3000);
      Sound.play('ach'); M.happyTime(); M.track('achievement', { id: a.id });
    });
    if (any) { s.owned = ownedCount(); C.persistSoon(); refreshMenu(); }
  }
  function renderAchievements() {
    var box = $('ach-list'); box.innerHTML = ''; var n = 0;
    D.ACHIEVEMENTS.forEach(function (a) {
      var done = !!save.ach[a.id]; if (done) n++;
      var el = document.createElement('div'); el.className = 'item' + (done ? ' done' : ' locked');
      el.innerHTML = '<div class="ic">' + (done ? '★' : '☆') + '</div><div class="tx"><div class="n">' + a.name + '</div><div class="d">' + a.desc + '</div></div><div class="rw">' + (a.skin ? 'SKIN' : '+' + a.reward) + '</div>';
      box.appendChild(el);
    });
    $('ach-count').textContent = n + ' / ' + D.ACHIEVEMENTS.length;
  }

  // ---------------------------------------------------------------- streak
  function applyStreak() {
    var today = C.todayStr(), yest = C.todayStr(-1), st = save.streak;
    if (st.last === today) return;
    st.count = st.last === yest ? (st.count || 0) + 1 : 1; st.last = today; st.bonusDay = today;
    save.stats.bestStreak = Math.max(save.stats.bestStreak || 0, st.count);
    var bonus = Math.min(st.count, 7) * 10; save.coins += bonus;
    pendingToasts.push(['DAY ' + st.count + ' STREAK  +' + bonus + ' COINS', 'gold']);
    C.persist();
  }
  function renderStreak() {
    var row = $('streak-row'); row.innerHTML = '';
    var cur = save.streak.count || 0;
    for (var i = 1; i <= 7; i++) { var d = document.createElement('div'); d.className = 'day' + (i <= cur ? ' on' : '') + (i === cur ? ' today' : ''); d.textContent = (i * 10); row.appendChild(d); }
  }

  // ---------------------------------------------------------------- wheel
  var wheelBuilt = false, wheelRot = 0;
  function buildWheel() {
    if (wheelBuilt) return; wheelBuilt = true;
    var w = $('wheel'), n = D.WHEEL.length, seg = 360 / n, stops = [];
    D.WHEEL.forEach(function (p, i) { stops.push(p.color + ' ' + (i * seg) + 'deg ' + ((i + 1) * seg) + 'deg'); });
    w.style.background = 'conic-gradient(' + stops.join(',') + ')';
    D.WHEEL.forEach(function (p, i) {
      var l = document.createElement('div'); l.className = 'seg'; l.textContent = p.label;
      l.style.cssText = 'position:absolute;left:calc(50% - 40px);top:calc(50% - 10px);width:80px;height:20px;line-height:20px;text-align:center;transform-origin:50% 50%;transform:rotate(' + (i * seg + seg / 2) + 'deg) translateY(-78px);';
      w.appendChild(l);
    });
  }
  function wheelAvailable() { return save.wheel.last !== C.todayStr(); }
  function renderDaily(opening) {
    buildWheel(); renderStreak();
    var b = $('btn-spin'), avail = wheelAvailable();
    b.disabled = !avail || busy; $('spin-sub').textContent = avail ? (M.host === 'web' ? 'FREE SPIN · BONUS' : 'WATCH AD · FREE PRIZE') : 'COME BACK TOMORROW';
    if (opening) $('wheel-result').textContent = avail ? 'ONE FREE SPIN EVERY DAY' : 'SPUN TODAY';
    refreshMenu();
  }
  function pickPrize() { var total = 0; D.WHEEL.forEach(function (p) { total += p.w; }); var r = C.rng() * total; for (var i = 0; i < D.WHEEL.length; i++) { r -= D.WHEEL[i].w; if (r <= 0) return i; } return 0; }
  async function spin() {
    if (busy || !wheelAvailable()) { Sound.play('deny'); return; }
    busy = true; $('btn-spin').disabled = true; Sound.play('ui');
    var ok = false; try { ok = await M.showRewarded(); } catch (e) { ok = false; }
    if (!ok) { busy = false; toast('NO AD AVAILABLE — TRY AGAIN LATER'); renderDaily(); return; }
    var idx = pickPrize(), seg = 360 / D.WHEEL.length, target = 360 * 6 - (idx * seg + seg / 2);
    var w = $('wheel'); wheelRot = (Math.floor(wheelRot / 360) + 1) * 360 + target; w.style.transform = 'rotate(' + wheelRot + 'deg)';
    $('wheel-result').textContent = 'SPINNING…';
    var ticks = 0, iv = setInterval(function () { Sound.play('spinTick'); if (++ticks > 26) clearInterval(iv); }, 120);
    save.wheel.last = C.todayStr(); C.persist();
    await new Promise(function (r) { setTimeout(r, 3700); });
    var p = D.WHEEL[idx], msg = '';
    if (p.coins) { save.coins += p.coins; msg = '+' + p.coins + ' COINS'; }
    else if (p.boost) { save.boost = 1; msg = 'x2 COINS ON YOUR NEXT RUN'; }
    else if (p.trial) {
      var locked = D.SHIPS.filter(function (s) { return !isOwned('ship', s.id); }).concat(D.TRAILS.filter(function (t) { return !isOwned('trail', t.id); }));
      if (locked.length) { var it = C.pick(locked); save.trials[it.id] = Date.now() + 86400000; if (byId(D.SHIPS, it.id)) save.ship = it.id; else save.trail = it.id; msg = it.name.toUpperCase() + ' UNLOCKED FOR 24H'; }
      else { save.coins += 100; msg = '+100 COINS'; }
    }
    $('wheel-result').textContent = msg; toast(msg, 'gold', 3000); Sound.play('win'); M.happyTime(); M.track('wheel', { prize: p.label });
    busy = false; C.persist(); renderDaily();
  }

  // ---------------------------------------------------------------- hangar
  var skinTab = 'ships';
  function skinCard(kind, item) {
    var owned = isOwned(kind, item.id), equipped = (kind === 'ship' ? save.ship : save.trail) === item.id, trial = isTrial(item.id) && !(kind === 'ship' ? save.ships : save.trails).includes(item.id);
    var card = document.createElement('div'); card.className = 'card' + (equipped ? ' equipped' : '') + (!owned ? ' locked' : '') + (trial ? ' trial' : '');
    var cv = document.createElement('canvas'); cv.width = 144; cv.height = 144; var c = cv.getContext('2d'); c.scale(2, 2);
    if (kind === 'ship') { c.translate(36, 36); c.rotate(-Math.PI / 2); R.drawShipShape(c, item.id, item.color, 2.2, true); }
    else R.drawTrailPreview(c, item.id, '#3cf0ff', 72, 72);
    card.appendChild(cv);
    var n = document.createElement('div'); n.className = 'n'; n.textContent = item.name; card.appendChild(n);
    var d = document.createElement('div'); d.className = 'd'; d.textContent = item.desc; card.appendChild(d);
    var b = document.createElement('button'); b.className = 'btn';
    if (owned) { b.textContent = equipped ? 'EQUIPPED' : 'EQUIP'; if (equipped) b.disabled = true; b.classList.add(equipped ? 'ghost' : 'primary'); b.onclick = function () { Sound.play('ui'); if (kind === 'ship') save.ship = item.id; else save.trail = item.id; C.persistSoon(); renderSkins(); }; }
    else if (item.unlock && item.unlock.coins) { b.textContent = 'BUY ' + item.unlock.coins; b.classList.add(save.coins >= item.unlock.coins ? 'reward' : 'ghost'); b.onclick = function () { buySkin(kind, item); }; }
    else { b.textContent = 'LOCKED'; b.disabled = true; b.classList.add('ghost'); }
    card.appendChild(b);
    if (!owned) { var t = document.createElement('button'); t.className = 'btn try'; t.textContent = M.host === 'web' ? 'TRY 24H' : 'AD · TRY 24H'; t.onclick = function () { trialSkin(kind, item); }; card.appendChild(t); }
    return card;
  }
  function renderSkins() {
    var grid = $('skins-grid'); grid.innerHTML = '';
    var list = skinTab === 'ships' ? D.SHIPS : D.TRAILS, kind = skinTab === 'ships' ? 'ship' : 'trail';
    list.forEach(function (it) { grid.appendChild(skinCard(kind, it)); });
    $('skins-coins').textContent = C.fmt(save.coins);
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-tab') === skinTab); });
    refreshMenu();
  }
  function buySkin(kind, item) {
    var cost = item.unlock.coins;
    if (save.coins < cost) { Sound.play('deny'); toast('NOT ENOUGH COINS — NEED ' + (cost - save.coins) + ' MORE'); return; }
    save.coins -= cost; unlockSkin(item.id); if (kind === 'ship') save.ship = item.id; else save.trail = item.id;
    Sound.play('buy'); toast(item.name.toUpperCase() + ' UNLOCKED', 'green'); M.track('buy_skin', { id: item.id });
    checkAchievements(); C.persist(); renderSkins();
  }
  async function trialSkin(kind, item) {
    if (busy) return; busy = true; Sound.play('ui');
    var ok = false; try { ok = await M.showRewarded(); } catch (e) { ok = false; }
    busy = false;
    if (!ok) { toast('NO AD AVAILABLE — TRY AGAIN LATER'); return; }
    save.trials[item.id] = Date.now() + 86400000; if (kind === 'ship') save.ship = item.id; else save.trail = item.id;
    Sound.play('win'); toast(item.name.toUpperCase() + ' UNLOCKED FOR 24H', 'gold'); M.track('trial_skin', { id: item.id });
    C.persist(); renderSkins();
  }

  // ---------------------------------------------------------------- menu refresh
  function refreshMenu() {
    $('menu-coins-val').textContent = C.fmt(save.coins);
    $('menu-best').textContent = C.fmt(save.best);
    $('menu-streak-val').textContent = save.streak.count || 1;
    $('btn-sound').classList.toggle('off', !save.sfx); $('btn-music').classList.toggle('off', !save.music);
    $('daily-dot').classList.toggle('hidden', !wheelAvailable());
    $('missions-dot').classList.toggle('hidden', save.missions.seen === C.todayStr());
  }

  // ---------------------------------------------------------------- run flow
  function startRun() {
    if (busy) return;
    validateEquipped(); ensureMissions();
    C.resetRun(); G.banked = 0; G.timeBanked = 0; G.mode = 'play';
    hideAll(); show('hud');
    Sound.resume(); if (save.music) Sound.music.start(); Sound.music.setIntensity(0.1);
    save.stats.runs++; dayStat('runs', 1);
    M.gameplayStart(); M.track('run_start');
    missionsTick(); C.persistSoon();
  }
  function finishDeath() {
    G.mode = 'over'; G.timeScale = 1;
    var earned = G.run.coins * (G.boostActive ? 2 : 1), add = earned - (G.banked || 0);
    save.coins += add; G.banked = earned;
    if (G.boostActive && save.boost > 0) save.boost = 0;
    if (G.score > save.best) save.best = G.score;
    save.stats.time += G.run.time - (G.timeBanked || 0); G.timeBanked = G.run.time;
    missionsTick(); checkAchievements(); C.persist();
    // panel
    $('go-label').textContent = G.newBest ? 'NEW BEST!' : 'RUN OVER'; $('go-label').classList.toggle('best', !!G.newBest);
    $('go-score').textContent = C.fmt(G.score); $('go-best').textContent = 'BEST ' + C.fmt(save.best);
    $('go-coins').textContent = '+' + C.fmt(earned); $('go-coins').classList.add('gold');
    $('go-dodged').textContent = C.fmt(G.run.dodged); $('go-near').textContent = C.fmt(G.run.near); $('go-time').textContent = Math.round(G.run.time) + 's';
    var rv = $('btn-revive'); rv.classList.toggle('hidden', G.revivedOnce); rv.disabled = false;
    $('revive-sub').textContent = M.host === 'web' ? 'BONUS · CONTINUE YOUR RUN' : 'WATCH AD · CONTINUE YOUR RUN';
    var db = $('btn-double'); db.disabled = earned <= 0 || G.coinsDoubled; db.classList.toggle('hidden', G.coinsDoubled);
    $('double-sub').textContent = M.host === 'web' ? 'BONUS · +' + C.fmt(earned) : 'WATCH AD · +' + C.fmt(earned);
    $('btn-retry').disabled = false; $('btn-menu').disabled = false;
    var gm = $('go-missions'); gm.innerHTML = '';
    save.missions.list.forEach(function (m) { var el = document.createElement('div'); el.className = 'm' + (m.done ? ' done' : ''); el.innerHTML = '<span>' + missionText(m) + '</span><span>' + (m.done ? 'DONE' : Math.min(m.prog, m.n) + '/' + m.n) + '</span>'; gm.appendChild(el); });
    hide('hud'); show('gameover');
    Sound.music.setIntensity(0.1);
    M.track('run_end', { score: G.score, coins: earned, time: Math.round(G.run.time), revived: G.revivedOnce });
  }
  async function doRevive() {
    if (busy || G.mode !== 'over' || G.revivedOnce) return;
    busy = true; $('btn-revive').disabled = true; Sound.play('ui');
    var ok = false; try { ok = await M.showRewarded(); } catch (e) { ok = false; }
    busy = false;
    if (!ok) { $('btn-revive').disabled = false; toast('NO AD AVAILABLE — TRY AGAIN LATER'); return; }
    C.revive(); missionsTick();
  }
  async function doDouble() {
    if (busy || G.mode !== 'over' || G.coinsDoubled) return;
    busy = true; $('btn-double').disabled = true; Sound.play('ui');
    var ok = false; try { ok = await M.showRewarded(); } catch (e) { ok = false; }
    busy = false;
    if (!ok) { $('btn-double').disabled = false; toast('NO AD AVAILABLE — TRY AGAIN LATER'); return; }
    var earned = G.banked || 0; save.coins += earned; G.coinsDoubled = true; C.persist();
    $('go-coins').textContent = '+' + C.fmt(earned * 2); $('btn-double').classList.add('hidden');
    toast('COINS DOUBLED  +' + C.fmt(earned), 'gold'); Sound.play('win'); M.track('double_coins');
    burstCenter('#ffd23c');
  }
  function burstCenter(color) { var g = C.geo(); C.burst(g.CX, g.CY, 40, color, 220, 3); }
  async function afterGameOver(next) {
    if (busy) return; busy = true;
    $('btn-retry').disabled = true; $('btn-menu').disabled = true; Sound.play('ui');
    try { await M.showInterstitial(); } catch (e) {}
    busy = false;
    if (next === 'retry') startRun(); else toMenu();
  }
  function toMenu() {
    G.mode = 'menu'; G.timeScale = 1; G.hazards.length = 0; G.particles.length = 0; G.floaters.length = 0; G.bannerT = 0;
    G.ship.a = -Math.PI / 2; G.ship.lane = 1; G.ship.r = C.geo().R_OUT; G.ship.fromR = G.ship.r; G.ship.toR = G.ship.r; G.ship.flipT = 1; G.ship.inv = 0;
    hideAll(); hide('hud'); show('menu'); refreshMenu(); Sound.music.setIntensity(0.1);
    while (pendingToasts.length) { var t = pendingToasts.shift(); toast(t[0], t[1], 3200); }
  }
  function pause(silent) {
    if (G.mode !== 'play') return;
    G.mode = 'pause'; if (!silent) show('pause'); hide('hud'); M.gameplayStop();
  }
  function resume() {
    if (G.mode !== 'pause') return;
    G.mode = 'play'; hide('pause'); show('hud'); M.gameplayStart(); last = performance.now(); acc = 0;
  }
  function quitToMenu() { if (G.mode === 'pause') { M.track('quit'); toMenu(); } }

  // ---------------------------------------------------------------- idle (menu) orbit
  var idleT = 0;
  function idleStep(dt) {
    var s = G.ship; s.a += 1.25 * dt;
    if (s.flipT < 1) { s.flipT = Math.min(1, s.flipT + dt / 0.11); s.r = C.lerp(s.fromR, s.toR, 1 - Math.pow(1 - s.flipT, 3)); } else s.r = C.geo().LANE_R[s.lane];
    idleT += dt; if (idleT > 2.1) { idleT = 0; s.lane = 1 - s.lane; s.fromR = s.r; s.toR = C.geo().LANE_R[s.lane]; s.flipT = 0; }
    C.step(dt);
  }

  // ---------------------------------------------------------------- input
  function onTap(e) {
    if (e && e.target && e.target.closest && e.target.closest('button')) return;
    if (G.mode === 'play') C.flip();
  }
  function firstGesture() { Sound.ensure(); Sound.resume(); Sound.setSfx(save.sfx); Sound.setMusic(save.music); if (save.music) Sound.music.start(); }
  function bind() {
    document.addEventListener('pointerdown', firstGesture, { once: true });
    document.addEventListener('keydown', firstGesture, { once: true });
    C.canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); onTap(e); }, { passive: false });
    C.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      var k = e.code;
      if (k === 'Space' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'KeyW' || k === 'KeyS' || k === 'Enter') {
        if (['Space', 'ArrowUp', 'ArrowDown'].indexOf(k) >= 0) e.preventDefault();
        if (G.mode === 'play') C.flip();
        else if (G.mode === 'menu' && !$('menu').classList.contains('hidden')) startRun();
        else if (G.mode === 'pause') resume();
      } else if (k === 'Escape' || k === 'KeyP') { if (G.mode === 'play') pause(); else if (G.mode === 'pause') resume(); else if (G.mode === 'menu') { hideAll(); show('menu'); } }
    });
    on('btn-play', 'click', function () { Sound.play('ui'); startRun(); });
    on('btn-pause', 'click', function () { Sound.play('ui'); pause(); });
    on('btn-resume', 'click', function () { Sound.play('ui'); resume(); });
    on('btn-quit', 'click', function () { Sound.play('uiBack'); quitToMenu(); });
    on('btn-revive', 'click', doRevive);
    on('btn-double', 'click', doDouble);
    on('btn-retry', 'click', function () { afterGameOver('retry'); });
    on('btn-menu', 'click', function () { afterGameOver('menu'); });
    on('btn-skins', 'click', function () { Sound.play('ui'); hideAll(); renderSkins(); show('skins'); });
    on('btn-missions', 'click', function () { Sound.play('ui'); hideAll(); renderMissions(); show('missions'); });
    on('btn-daily', 'click', function () { Sound.play('ui'); hideAll(); renderDaily(true); show('daily'); });
    on('btn-achievements', 'click', function () { Sound.play('ui'); hideAll(); renderAchievements(); show('achievements'); });
    on('btn-spin', 'click', spin);
    on('btn-sound', 'click', function () { save.sfx = !save.sfx; Sound.setSfx(save.sfx); Sound.play('ui'); C.persistSoon(); refreshMenu(); });
    on('btn-music', 'click', function () { save.music = !save.music; Sound.setMusic(save.music); if (!save.music) Sound.music.stop(); Sound.play('ui'); C.persistSoon(); refreshMenu(); });
    document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { Sound.play('uiBack'); hide(b.getAttribute('data-close')); show('menu'); refreshMenu(); }); });
    document.querySelectorAll('.tab').forEach(function (t) { t.addEventListener('click', function () { Sound.play('ui'); skinTab = t.getAttribute('data-tab'); renderSkins(); }); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { if (G.mode === 'play') pause(); } else { last = performance.now(); acc = 0; } });
    window.addEventListener('blur', function () { if (G.mode === 'play') pause(); });
    window.addEventListener('resize', function () { C.resize(); });
    window.addEventListener('beforeunload', function () { C.persist(); });
  }

  // ---------------------------------------------------------------- main loop (fixed-step physics)
  var last = performance.now(), acc = 0, STEP = 1 / 120, missionT = 0, loaded = false;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (G.mode === 'play' || G.mode === 'dying') {
      acc += dt * G.timeScale; var n = 0;
      while (acc >= STEP && n < 40) { C.step(STEP); acc -= STEP; n++; }
      if (G.mode === 'dying') { G.deathT += dt; if (G.deathT >= 1.15) finishDeath(); }
      else { missionT += dt; if (missionT > 0.5) { missionT = 0; missionsTick(); } Sound.music.setIntensity(0.15 + C.difficulty() * 0.85); }
    } else if (G.mode === 'menu') idleStep(dt);
    else if (G.mode === 'over' || G.mode === 'pause') { acc = 0; }
    R.render(dt);
    if (!loaded) { loaded = true; M.loadingFinished(); }
  }

  // ---------------------------------------------------------------- demo staging for marketing shots / tests
  function runDemo() {
    if (DEMO === 'skins') { save.coins = 2480; save.ships.push('wedge', 'needle', 'saucer', 'hex'); save.trails.push('neon', 'ember'); save.ship = 'hex'; D.ACHIEVEMENTS.forEach(function (a) { save.ach[a.id] = 1; }); hideAll(); renderSkins(); show('skins'); return; }
    if (DEMO === 'mid' || DEMO === 'chaos') {
      save.best = DEMO === 'chaos' ? 7120 : 3480; save.coins = 1240; save.ship = DEMO === 'chaos' ? 'blade' : 'dart'; save.ships.push(save.ship); save.trail = DEMO === 'chaos' ? 'prism' : 'neon'; save.trails.push(save.trail);
      startRun(); G.autopilot = true;
      G.passed = DEMO === 'chaos' ? 165 : 48; G.score = DEMO === 'chaos' ? 6890 : 1260; G.run.coins = DEMO === 'chaos' ? 86 : 23; G.bestAtStart = save.best;
      if (DEMO === 'chaos') { G.combo = 9; G.mult = 5; G.comboTimer = 4.5; G.run.maxMult = 5; }
      else { G.combo = 3; G.mult = 2; G.comboTimer = 4; }
      G.head = G.ship.a + 0.9; G.patternsSpawned = 2; C.fillAhead();
      hide('hud');
    }
  }

  // ---------------------------------------------------------------- boot
  async function boot() {
    C.resize(); bind();
    applyStreak(); ensureMissions(); validateEquipped();
    Sound.setSfx(save.sfx); Sound.setMusic(save.music);
    G.mode = 'menu'; G.ship.r = C.geo().R_OUT; G.ship.fromR = G.ship.r; G.ship.toR = G.ship.r;
    hideAll(); show('menu'); refreshMenu();
    requestAnimationFrame(frame);
    M.onAdStart(function () { Sound.mute(); if (G.mode === 'play') { pause(true); G.pausedByAd = true; } });
    M.onAdEnd(function () { Sound.unmute(); if (G.pausedByAd) { G.pausedByAd = false; resume(); } });
    try { await M.init({ gameId: 'orbit-dash' }); } catch (e) {}
    M.track('boot', { host: M.host });
    if (DEMO) runDemo(); else while (pendingToasts.length) { var t = pendingToasts.shift(); toast(t[0], t[1], 3200); }
    checkAchievements();
  }

  window.__orbitUI = { currentShip: currentShip, currentTrail: currentTrail, dayStat: dayStat, checkAchievements: checkAchievements, toast: toast };
  window.__orbit = {
    G: G, save: save, startRun: startRun, die: C.die, flip: C.flip, revive: doRevive, finishDeath: finishDeath, pause: pause, resume: resume, toMenu: toMenu,
    setAutopilot: function (v) { G.autopilot = !!v; }, setPassed: function (n) { G.passed = n; },
    state: function () { return { mode: G.mode, score: G.score, best: save.best, coins: save.coins, runCoins: G.run.coins, passed: G.passed, near: G.run.near, mult: G.mult, revivedOnce: G.revivedOnce, hazards: G.hazards.length, t: G.t, host: M.host, missions: save.missions.list.map(function (m) { return { id: m.tid, prog: m.prog, n: m.n, done: m.done }; }), ach: Object.keys(save.ach).length }; },
    persist: C.persist,
  };
  boot();
})();
