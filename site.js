/* Neon Arcade hub — tiny progressive enhancement. No dependencies, no network. */
(function () {
  'use strict';
  var doc = document;

  // Fullscreen toggle for the game frame. Falls back to opening the raw game URL
  // where the Fullscreen API is unavailable (iOS Safari for non-video elements).
  doc.querySelectorAll('[data-fullscreen]').forEach(function (btn) {
    var target = doc.querySelector(btn.getAttribute('data-fullscreen'));
    if (!target) return;
    var iframe = target.querySelector('iframe');
    var req = target.requestFullscreen || target.webkitRequestFullscreen;
    if (!req) {
      btn.addEventListener('click', function () { if (iframe) window.location.href = iframe.getAttribute('src'); });
      return;
    }
    btn.addEventListener('click', function () {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
        return;
      }
      try {
        var p = req.call(target, { navigationUI: 'hide' });
        if (p && p.catch) p.catch(function () { if (iframe) window.location.href = iframe.getAttribute('src'); });
        if (iframe) setTimeout(function () { try { iframe.focus(); } catch (_) {} }, 50);
      } catch (_) {
        if (iframe) window.location.href = iframe.getAttribute('src');
      }
    });
  });

  // Keep keyboard focus on the game once it has loaded so arrow keys reach it immediately.
  var frame = doc.getElementById('game-iframe');
  if (frame) {
    frame.addEventListener('load', function () { try { frame.focus(); } catch (_) {} });
    frame.addEventListener('mouseenter', function () { try { frame.focus(); } catch (_) {} });
  }
})();
