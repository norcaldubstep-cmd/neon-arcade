/* Monetize — unified ad/analytics adapter for HTML5 games on web portals.
 * Zero dependencies. Auto-detects the host and lazy-loads only that host's SDK.
 *
 * Hosts: crazygames | poki | gamedistribution | capacitor (native AdMob bridge) | web (itch / own site / no ads)
 * Force a host for testing with ?host=crazygames (etc.) in the URL. Add ?debug for console logs.
 *
 * API (all safe to call before init; they no-op or fall back):
 *   await Monetize.init({ gameId, gdGameId, fallbackRewarded: 'grant'|'deny' })
 *   Monetize.host                               -> detected host string
 *   Monetize.loadingFinished()                  call once the game is interactive (Poki requires)
 *   Monetize.gameplayStart() / gameplayStop()   call on run start / game over / pause menu
 *   Monetize.happyTime()                        call on big wins (boss kill, level clear, high score)
 *   await Monetize.showInterstitial()           natural break only (game over, level complete). Rate-limited.
 *   const ok = await Monetize.showRewarded()    true = reward earned
 *   Monetize.onAdStart(cb) / Monetize.onAdEnd(cb)   mute audio + pause loop / resume
 *   Monetize.adsBlocked()                       best-effort adblock flag
 *   Monetize.track(name, data)                  lightweight event hook (console in debug)
 */
(function (global) {
  'use strict';
  var qs = new URLSearchParams(global.location ? global.location.search : '');
  var ref = (global.document && global.document.referrer) || '';
  var hostName = (global.location && global.location.hostname) || '';
  var inIframe = (function () { try { return global.self !== global.top; } catch (_) { return true; } })();

  function detectHost() {
    var forced = qs.get('host');
    if (forced) return forced;
    if (global.Capacitor && global.Capacitor.isNativePlatform && global.Capacitor.isNativePlatform()) return 'capacitor';
    var h = (hostName + ' ' + ref).toLowerCase();
    if (h.indexOf('crazygames') !== -1) return 'crazygames';
    if (h.indexOf('poki') !== -1) return 'poki';
    if (h.indexOf('gamedistribution') !== -1) return 'gamedistribution';
    return 'web';
  }

  var state = {
    host: detectHost(), ready: false, debug: qs.has('debug'), sdk: null,
    lastInterstitial: 0, minInterstitialGapMs: 180000, adsBlocked: false,
    fallbackRewarded: 'grant', gameId: '', gdGameId: '', onStart: [], onEnd: [], inAd: false, gdRewarded: false,
  };
  function log() { if (state.debug) console.log.apply(console, ['[Monetize]'].concat([].slice.call(arguments))); }
  function fire(list) { list.forEach(function (fn) { try { fn(); } catch (e) { console.warn(e); } }); }
  function adStart() { if (state.inAd) return; state.inAd = true; fire(state.onStart); }
  function adEnd() { if (!state.inAd) return; state.inAd = false; fire(state.onEnd); }

  function loadScript(src, attrs) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      Object.keys(attrs || {}).forEach(function (k) { s.setAttribute(k, attrs[k]); });
      s.onload = resolve; s.onerror = function () { reject(new Error('script load failed ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function initCrazy() {
    await loadScript('https://sdk.crazygames.com/crazygames-sdk-v3.js');
    await global.CrazyGames.SDK.init();
    state.sdk = global.CrazyGames.SDK;
    if (state.sdk.environment === 'disabled') { log('CrazyGames SDK disabled env'); state.host = 'web'; state.sdk = null; }
  }
  async function initPoki() {
    await loadScript('https://game-cdn.poki.com/scripts/v2/poki-sdk.js');
    await global.PokiSDK.init();
    state.sdk = global.PokiSDK;
    if (state.debug) global.PokiSDK.setDebug(true);
  }
  async function initGD() {
    if (!state.gdGameId) { log('no gdGameId; GD disabled'); state.host = 'web'; return; }
    await new Promise(function (resolve) {
      global.GD_OPTIONS = {
        gameId: state.gdGameId,
        onEvent: function (ev) {
          var n = ev && ev.name;
          if (n === 'SDK_GAME_PAUSE') adStart();
          else if (n === 'SDK_GAME_START') adEnd();
          else if (n === 'SDK_REWARDED_WATCH_COMPLETE') state.gdRewarded = true;
          else if (n === 'SDK_READY') resolve();
          else if (n === 'SDK_ERROR') { state.adsBlocked = true; resolve(); }
        },
      };
      loadScript('https://html5.api.gamedistribution.com/main.min.js', { id: 'gamedistribution-jssdk' }).catch(function () { state.adsBlocked = true; resolve(); });
      setTimeout(resolve, 6000);
    });
    state.sdk = global.gdsdk || null;
  }

  var Monetize = {
    get host() { return state.host; },
    get ready() { return state.ready; },
    get inAd() { return state.inAd; },
    async init(opts) {
      opts = opts || {};
      state.gameId = opts.gameId || state.gameId;
      state.gdGameId = opts.gdGameId || state.gdGameId;
      state.fallbackRewarded = opts.fallbackRewarded || state.fallbackRewarded;
      try {
        if (state.host === 'crazygames') await initCrazy();
        else if (state.host === 'poki') await initPoki();
        else if (state.host === 'gamedistribution') await initGD();
      } catch (e) {
        console.warn('[Monetize] SDK init failed, falling back to web:', e && e.message);
        state.host = 'web'; state.sdk = null; state.adsBlocked = true;
      }
      state.ready = true; log('ready on host', state.host, inIframe ? '(iframe)' : '');
      return state.host;
    },
    loadingFinished() { try { if (state.host === 'poki' && state.sdk) state.sdk.gameLoadingFinished(); } catch (_) {} },
    gameplayStart() { try { if (state.host === 'crazygames' && state.sdk) state.sdk.game.gameplayStart(); else if (state.host === 'poki' && state.sdk) state.sdk.gameplayStart(); } catch (_) {} },
    gameplayStop() { try { if (state.host === 'crazygames' && state.sdk) state.sdk.game.gameplayStop(); else if (state.host === 'poki' && state.sdk) state.sdk.gameplayStop(); } catch (_) {} },
    happyTime() { try { if (state.host === 'crazygames' && state.sdk) state.sdk.game.happytime(); } catch (_) {} },
    adsBlocked() { return state.adsBlocked; },
    onAdStart(cb) { state.onStart.push(cb); },
    onAdEnd(cb) { state.onEnd.push(cb); },
    track(name, data) { log('event', name, data || {}); if (global.__monetizeTrack) { try { global.__monetizeTrack(name, data); } catch (_) {} } },

    async showInterstitial() {
      var now = Date.now();
      if (now - state.lastInterstitial < state.minInterstitialGapMs) { log('interstitial skipped (rate limit)'); return false; }
      if (state.host === 'capacitor' && global.__nativeAds) {
        state.lastInterstitial = now;
        try { adStart(); await global.__nativeAds.showInterstitial(); } catch (_) {} finally { adEnd(); }
        return true;
      }
      if (!state.sdk || state.host === 'web') { log('interstitial no-op on', state.host); return false; }
      state.lastInterstitial = now;
      try {
        if (state.host === 'crazygames') {
          await new Promise(function (res) { state.sdk.ad.requestAd('midgame', { adStarted: adStart, adFinished: function () { adEnd(); res(); }, adError: function (e) { log('ad error', e); adEnd(); res(); } }); });
        } else if (state.host === 'poki') {
          await state.sdk.commercialBreak(adStart); adEnd();
        } else if (state.host === 'gamedistribution') {
          await state.sdk.showAd('interstitial'); adEnd();
        }
        return true;
      } catch (e) { log('interstitial failed', e); adEnd(); return false; }
    },

    async showRewarded() {
      if (state.host === 'capacitor' && global.__nativeAds) {
        try { adStart(); var okN = await global.__nativeAds.showRewarded(); return !!okN; } catch (_) { return false; } finally { adEnd(); }
      }
      if (!state.sdk || state.host === 'web') {
        log('rewarded fallback =', state.fallbackRewarded);
        return state.fallbackRewarded === 'grant';
      }
      try {
        if (state.host === 'crazygames') {
          return await new Promise(function (res) { state.sdk.ad.requestAd('rewarded', { adStarted: adStart, adFinished: function () { adEnd(); res(true); }, adError: function (e) { log('rewarded error', e); adEnd(); res(false); } }); });
        }
        if (state.host === 'poki') { var ok = await state.sdk.rewardedBreak(adStart); adEnd(); return !!ok; }
        if (state.host === 'gamedistribution') { state.gdRewarded = false; await state.sdk.showAd('rewarded'); adEnd(); return !!state.gdRewarded; }
      } catch (e) { log('rewarded failed', e); adEnd(); }
      return false;
    },
  };

  global.Monetize = Monetize;
  if (typeof module !== 'undefined') module.exports = Monetize;
})(typeof window !== 'undefined' ? window : globalThis);
