/* Orbit Dash — rendering: background, core, hazards, ship skins, trails, HUD, effects. */
(function () {
  'use strict';
  var C = window.__orbitCore, G = C.G, ctx = C.ctx, TAU = C.TAU, D = C.D;
  var FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, system-ui, sans-serif';
  var COL = { bg: '#0a0a18', cyan: '#3cf0ff', mag: '#ff3ca6', yel: '#ffd23c', grn: '#5cff8f', vio: '#b06cff', org: '#ff7a3c' };
  function hex2rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function setFont(px, weight) { ctx.font = (weight || 900) + ' ' + Math.round(px) + 'px ' + FONT; }
  function spaced(text, x, y, px, color, spacing, align) {
    setFont(px); ctx.fillStyle = color; ctx.textBaseline = 'middle';
    var sp = (spacing || 0.12) * px, widths = [], total = 0;
    for (var i = 0; i < text.length; i++) { var w = ctx.measureText(text[i]).width; widths.push(w); total += w + (i < text.length - 1 ? sp : 0); }
    var cx = align === 'left' ? x : align === 'right' ? x - total : x - total / 2;
    ctx.textAlign = 'left';
    for (var j = 0; j < text.length; j++) { ctx.fillText(text[j], cx, y); cx += widths[j] + sp; }
    return total;
  }

  // ---------------------------------------------------------------- ship shapes (shared with skin previews)
  function shipPath(c, id) {
    switch (id) {
      case 'wedge': c.moveTo(11, 0); c.lineTo(-9, 9); c.lineTo(-5, 0); c.lineTo(-9, -9); c.closePath(); break;
      case 'needle': c.moveTo(16, 0); c.lineTo(-10, 4); c.lineTo(-12, 0); c.lineTo(-10, -4); c.closePath(); break;
      case 'saucer': c.ellipse(0, 0, 12, 6, 0, 0, TAU); break;
      case 'hex': for (var i = 0; i < 6; i++) { var a = i * TAU / 6; c.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); } c.closePath(); break;
      case 'star': for (var k = 0; k < 10; k++) { var r = k % 2 ? 4.5 : 11, b = k * Math.PI / 5 - Math.PI / 2; c.lineTo(Math.cos(b) * r, Math.sin(b) * r); } c.closePath(); break;
      case 'comet': c.arc(2, 0, 7.5, 0, TAU); break;
      case 'blade': c.moveTo(14, 0); c.lineTo(-4, 8); c.lineTo(-10, 2); c.lineTo(-6, 0); c.lineTo(-10, -2); c.lineTo(-4, -8); c.closePath(); break;
      case 'orb': c.arc(0, 0, 8.5, 0, TAU); break;
      case 'crown': c.moveTo(-9, 7); c.lineTo(-9, -4); c.lineTo(-4, 1); c.lineTo(0, -9); c.lineTo(4, 1); c.lineTo(9, -4); c.lineTo(9, 7); c.closePath(); break;
      case 'ghost': c.moveTo(-9, 7); c.lineTo(-9, -1); c.arc(0, -1, 9, Math.PI, 0); c.lineTo(9, 7); c.lineTo(5, 4); c.lineTo(0, 7); c.lineTo(-5, 4); c.closePath(); break;
      case 'phoenix': c.moveTo(13, 0); c.lineTo(0, 4); c.lineTo(-6, 12); c.lineTo(-8, 3); c.lineTo(-13, 0); c.lineTo(-8, -3); c.lineTo(-6, -12); c.lineTo(0, -4); c.closePath(); break;
      case 'void': c.arc(0, 0, 9, 0, TAU); break;
      default: c.moveTo(13, 0); c.lineTo(-8, 8); c.lineTo(-4, 0); c.lineTo(-8, -8); c.closePath();
    }
  }
  function drawShipShape(c, id, color, scale, glow) {
    c.save(); c.scale(scale, scale);
    c.lineJoin = 'round'; c.lineWidth = 2;
    if (glow) { c.shadowColor = color; c.shadowBlur = 16; }
    c.beginPath(); shipPath(c, id);
    if (id === 'void') { c.strokeStyle = color; c.lineWidth = 3.5; c.stroke(); c.shadowBlur = 0; c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fillStyle = '#fff'; c.fill(); }
    else {
      c.fillStyle = color; c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1.4; c.stroke();
      c.beginPath();
      if (id === 'saucer') c.ellipse(1, -2, 5, 3.2, 0, 0, TAU);
      else if (id === 'orb') c.arc(0, 0, 4, 0, TAU);
      else if (id === 'comet') c.arc(4, -1, 3, 0, TAU);
      else c.arc(3, 0, 2.4, 0, TAU);
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
      if (id === 'comet') { c.beginPath(); c.moveTo(-4, -5); c.lineTo(-18, 0); c.lineTo(-4, 5); c.closePath(); c.fillStyle = hex2rgba(color, 0.55); c.fill(); }
    }
    c.restore();
  }
  // trail preview for hangar cards: a short arc of the given style
  function drawTrailPreview(c, style, color, w, h) {
    var pts = []; for (var i = 0; i < 18; i++) { var t = i / 17; pts.push({ x: w * 0.12 + t * w * 0.76, y: h * 0.5 + Math.sin(t * Math.PI) * -h * 0.22 }); }
    c.save(); c.lineCap = 'round';
    for (var j = 1; j < pts.length; j++) {
      var p = pts[j - 1], q = pts[j], k = j / pts.length;
      if (style === 'ember') { c.globalAlpha = k; c.fillStyle = j % 2 ? '#ff7a3c' : '#ffd23c'; c.beginPath(); c.arc(p.x, p.y + (1 - k) * 6, 1.2 + k * 2.6, 0, TAU); c.fill(); continue; }
      if (style === 'bubbles') { c.globalAlpha = k * 0.8; c.strokeStyle = color; c.lineWidth = 1.2; c.beginPath(); c.arc(p.x, p.y + Math.sin(j) * 3, 2 + (1 - k) * 4, 0, TAU); c.stroke(); continue; }
      if (style === 'glitch') { c.globalAlpha = k; c.fillStyle = j % 3 ? '#3cf0ff' : '#ff3ca6'; var s = 2 + k * 4; c.fillRect(p.x - s / 2, p.y - s / 2 + Math.sin(j * 3) * 3, s * 1.6, s * 0.6); continue; }
      c.globalAlpha = k; c.strokeStyle = style === 'prism' ? 'hsl(' + (j * 20) + ',100%,65%)' : color; c.lineWidth = (style === 'neon' ? 9 : 4) * k + 0.5;
      if (style === 'neon') { c.shadowColor = color; c.shadowBlur = 8; }
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
    }
    c.restore();
  }

  // ---------------------------------------------------------------- background / core / lanes
  var bgT = 0;
  function drawBackground(dt) {
    var g = C.geo(); bgT += dt;
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, g.W, g.H);
    var grd = ctx.createRadialGradient(g.CX, g.CY, g.R_IN * 0.2, g.CX, g.CY, Math.max(g.W, g.H) * 0.75);
    grd.addColorStop(0, '#171640'); grd.addColorStop(0.45, '#0d0d24'); grd.addColorStop(1, '#06060f');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, g.W, g.H);
    if (g.starLayer) { ctx.save(); ctx.translate(g.CX, g.CY); ctx.rotate(bgT * 0.015); ctx.globalAlpha = 0.9; ctx.drawImage(g.starLayer, -g.starLayer.width / 2, -g.starLayer.height / 2); ctx.restore(); }
    ctx.globalCompositeOperation = 'lighter';
    var n1 = ctx.createRadialGradient(g.CX - g.R_OUT * 1.3, g.CY - g.R_OUT * 1.1, 0, g.CX - g.R_OUT * 1.3, g.CY - g.R_OUT * 1.1, g.R_OUT * 1.6); n1.addColorStop(0, 'rgba(60,240,255,0.07)'); n1.addColorStop(1, 'rgba(60,240,255,0)');
    ctx.fillStyle = n1; ctx.fillRect(0, 0, g.W, g.H);
    var n2 = ctx.createRadialGradient(g.CX + g.R_OUT * 1.4, g.CY + g.R_OUT * 1.2, 0, g.CX + g.R_OUT * 1.4, g.CY + g.R_OUT * 1.2, g.R_OUT * 1.7); n2.addColorStop(0, 'rgba(255,60,166,0.07)'); n2.addColorStop(1, 'rgba(255,60,166,0)');
    ctx.fillStyle = n2; ctx.fillRect(0, 0, g.W, g.H);
    ctx.globalCompositeOperation = 'source-over';
  }
  function drawCore(t, intensity) {
    var g = C.geo(), r = g.R_IN * 0.5, pulse = 1 + Math.sin(t * 5) * 0.03 + intensity * 0.04;
    ctx.save(); ctx.translate(g.CX, g.CY);
    var glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.2); glow.addColorStop(0, 'rgba(60,240,255,0.35)'); glow.addColorStop(0.5, 'rgba(60,240,255,0.08)'); glow.addColorStop(1, 'rgba(60,240,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, TAU); ctx.fill();
    var core = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * pulse); core.addColorStop(0, '#dffcff'); core.addColorStop(0.35, '#3cf0ff'); core.addColorStop(1, '#0b5f72');
    ctx.fillStyle = core; ctx.shadowColor = COL.cyan; ctx.shadowBlur = 24 * g.S; ctx.beginPath(); ctx.arc(0, 0, r * pulse, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 2.5 * g.S; ctx.strokeStyle = 'rgba(60,240,255,0.7)'; ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) { var a0 = t * (i % 2 ? -0.9 : 1.3) + i * 2.1; ctx.beginPath(); ctx.arc(0, 0, r * 1.25 + i * 3 * g.S, a0, a0 + 1.4); ctx.stroke(); }
    ctx.lineWidth = 1 * g.S; ctx.strokeStyle = 'rgba(60,240,255,0.25)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function drawLanes() {
    var g = C.geo();
    ctx.save(); ctx.translate(g.CX, g.CY);
    for (var i = 0; i < 2; i++) {
      var active = G.ship.lane === i && (G.mode === 'play' || G.mode === 'menu');
      ctx.lineWidth = active ? 2 * g.S : 1 * g.S; ctx.strokeStyle = active ? 'rgba(60,240,255,0.28)' : 'rgba(120,140,200,0.16)';
      ctx.beginPath(); ctx.arc(0, 0, g.LANE_R[i], 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- hazards
  function hazardAlpha(h) {
    var rel1 = h.a1 - G.ship.a, a = h.alpha;
    if (rel1 < -0.1) a *= C.clamp(1 - (-(rel1 + 0.1)) / 0.35, 0, 1);
    return a;
  }
  function drawHazards(t) {
    var g = C.geo(), hz = G.hazards;
    ctx.save(); ctx.translate(g.CX, g.CY); ctx.lineCap = 'butt';
    for (var i = 0; i < hz.length; i++) {
      var h = hz[i], a = hazardAlpha(h); if (a <= 0 || h.dead) continue;
      ctx.globalAlpha = a;
      if (h.type === 'bar') drawBar(h, g);
      else if (h.type === 'spike') drawSpike(h, g, t);
      else if (h.type === 'swing') drawSwing(h, g);
      else if (h.type === 'laser') drawLaser(h, g, t);
      else if (h.type === 'coin') drawCoin(h, g, t);
      else if (h.type === 'gem') drawGem(h, g, t);
    }
    ctx.globalAlpha = 1; ctx.restore();
  }
  function drawBar(h, g) {
    var pad = 0.012, a0 = h.a0 + pad, a1 = h.a1 - pad;
    ctx.strokeStyle = 'rgba(255,60,166,0.22)'; ctx.lineWidth = g.HZ_HALF * 2 + 10 * g.S; ctx.beginPath(); ctx.arc(0, 0, h.r, a0, a1); ctx.stroke();
    ctx.strokeStyle = '#c21d78'; ctx.lineWidth = g.HZ_HALF * 1.7; ctx.beginPath(); ctx.arc(0, 0, h.r, a0, a1); ctx.stroke();
    ctx.strokeStyle = '#ff3ca6'; ctx.lineWidth = g.HZ_HALF * 1.7 - 5 * g.S; ctx.beginPath(); ctx.arc(0, 0, h.r, a0 + 0.006, a1 - 0.006); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.6 * g.S; ctx.beginPath(); ctx.arc(0, 0, h.r + g.HZ_HALF * 0.55, a0, a1); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, h.r - g.HZ_HALF * 0.55, a0, a1); ctx.stroke();
    ctx.fillStyle = '#ffd6ec';
    ctx.beginPath(); ctx.arc(Math.cos(a0) * h.r, Math.sin(a0) * h.r, 2.2 * g.S, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(Math.cos(a1) * h.r, Math.sin(a1) * h.r, 2.2 * g.S, 0, TAU); ctx.fill();
  }
  function drawSpike(h, g, t) {
    var n = 3, a0 = h.a0, a1 = h.a1, mid = (a0 + a1) / 2, half = g.HZ_HALF * 0.95;
    ctx.fillStyle = '#ffb13c'; ctx.strokeStyle = '#fff1c2'; ctx.lineWidth = 1.2 * g.S; ctx.lineJoin = 'round';
    ctx.shadowColor = '#ffb13c'; ctx.shadowBlur = 10 * g.S;
    ctx.beginPath();
    for (var k = 0; k <= n * 2; k++) { var an = a0 + (a1 - a0) * k / (n * 2), rr = h.r + (k % 2 ? half : half * 0.1); ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
    for (var j = n * 2; j >= 0; j--) { var an2 = a0 + (a1 - a0) * j / (n * 2), rr2 = h.r - (j % 2 ? half : half * 0.1); ctx.lineTo(Math.cos(an2) * rr2, Math.sin(an2) * rr2); }
    ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.6 + Math.sin(t * 9) * 0.3).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(Math.cos(mid) * h.r, Math.sin(mid) * h.r, 2.5 * g.S, 0, TAU); ctx.fill();
  }
  function drawSwing(h, g) {
    var mid = (h.a0 + h.a1) / 2, x = Math.cos(mid) * h.r, y = Math.sin(mid) * h.r, sz = g.HZ_HALF * 1.15;
    ctx.strokeStyle = 'rgba(176,108,255,0.35)'; ctx.lineWidth = 2 * g.S; ctx.setLineDash([3 * g.S, 4 * g.S]);
    ctx.beginPath(); ctx.moveTo(Math.cos(mid) * (g.R_IN - g.HZ_HALF), Math.sin(mid) * (g.R_IN - g.HZ_HALF)); ctx.lineTo(Math.cos(mid) * (g.R_OUT + g.HZ_HALF), Math.sin(mid) * (g.R_OUT + g.HZ_HALF)); ctx.stroke(); ctx.setLineDash([]);
    ctx.save(); ctx.translate(x, y); ctx.rotate(h.spin);
    ctx.shadowColor = COL.vio; ctx.shadowBlur = 14 * g.S;
    ctx.fillStyle = '#8a3cff'; ctx.beginPath(); ctx.moveTo(sz, 0); ctx.lineTo(0, sz * 0.55); ctx.lineTo(-sz, 0); ctx.lineTo(0, -sz * 0.55); ctx.closePath(); ctx.fill();
    ctx.rotate(Math.PI / 2); ctx.fillStyle = '#b06cff'; ctx.beginPath(); ctx.moveTo(sz, 0); ctx.lineTo(0, sz * 0.55); ctx.lineTo(-sz, 0); ctx.lineTo(0, -sz * 0.55); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 3 * g.S, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawLaser(h, g, t) {
    var mid = (h.a0 + h.a1) / 2, cosA = Math.cos(mid), sinA = Math.sin(mid);
    var outer = h.lane === 1, rNode = outer ? g.R_OUT + g.HZ_HALF * 2.1 : g.R_IN - g.HZ_HALF * 2.1;
    var rA = outer ? g.R_OUT - g.HZ_HALF * 1.05 : g.R_IN - g.HZ_HALF * 1.6, rB = outer ? g.R_OUT + g.HZ_HALF * 1.6 : g.R_IN + g.HZ_HALF * 1.05;
    var nx = cosA * rNode, ny = sinA * rNode;
    var hot = h.state !== 'idle', blink = hot ? (0.55 + 0.45 * Math.sin(t * 22)) : 0.45;
    ctx.fillStyle = h.state === 'fire' ? '#fff' : 'rgba(255,122,60,' + blink.toFixed(2) + ')'; ctx.shadowColor = COL.org; ctx.shadowBlur = hot ? 14 * g.S : 4 * g.S;
    ctx.beginPath(); ctx.arc(nx, ny, (hot ? 6 : 4.5) * g.S, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,122,60,0.6)'; ctx.lineWidth = 1.5 * g.S; ctx.beginPath(); ctx.arc(nx, ny, 9 * g.S, 0, TAU); ctx.stroke();
    if (h.state === 'tele') {
      ctx.setLineDash([5 * g.S, 6 * g.S]); ctx.lineDashOffset = -t * 60; ctx.strokeStyle = 'rgba(255,122,60,' + (0.4 + 0.5 * Math.sin(t * 22)).toFixed(2) + ')'; ctx.lineWidth = 2 * g.S;
      ctx.beginPath(); ctx.moveTo(cosA * rA, sinA * rA); ctx.lineTo(cosA * rB, sinA * rB); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,122,60,0.08)'; ctx.beginPath(); ctx.arc(0, 0, rB, h.a0, h.a1); ctx.arc(0, 0, rA, h.a1, h.a0, true); ctx.closePath(); ctx.fill();
    } else if (h.state === 'fire') {
      var age = G.t - h.fireT, w = Math.max(0.5, 1.15 - age * 0.3);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,122,60,0.35)'; ctx.lineWidth = g.HZ_HALF * 1.9 * w; ctx.beginPath(); ctx.moveTo(cosA * rA, sinA * rA); ctx.lineTo(cosA * rB, sinA * rB); ctx.stroke();
      ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = g.HZ_HALF * 0.95 * w; ctx.shadowColor = COL.org; ctx.shadowBlur = 18 * g.S; ctx.beginPath(); ctx.moveTo(cosA * rA, sinA * rA); ctx.lineTo(cosA * rB, sinA * rB); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = g.HZ_HALF * 0.3 * w; ctx.beginPath(); ctx.moveTo(cosA * rA, sinA * rA); ctx.lineTo(cosA * rB, sinA * rB); ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }
  function drawCoin(h, g, t) {
    var bob = Math.sin(t * 4 + h.bob) * 1.5 * g.S, x = Math.cos(h.a0) * (h.r + bob), y = Math.sin(h.a0) * (h.r + bob), r = 5.5 * g.S;
    ctx.fillStyle = '#ffd23c'; ctx.shadowColor = COL.yel; ctx.shadowBlur = 10 * g.S; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff4b8'; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#b97e00'; ctx.lineWidth = 1 * g.S; ctx.beginPath(); ctx.arc(x, y, r * 0.65, 0, TAU); ctx.stroke();
  }
  function drawGem(h, g, t) {
    var x = Math.cos(h.a0) * h.r, y = Math.sin(h.a0) * h.r, r = 8 * g.S;
    ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 + h.bob);
    ctx.fillStyle = '#5cff8f'; ctx.shadowColor = COL.grn; ctx.shadowBlur = 14 * g.S;
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.7, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.7, 0); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.moveTo(0, -r * 0.6); ctx.lineTo(r * 0.3, 0); ctx.lineTo(0, r * 0.1); ctx.lineTo(-r * 0.3, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------- ship + trail
  function drawTrail(style, color) {
    var g = C.geo(), tr = G.trail, n = tr.length; if (n < 2) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var i, p, q, k;
    if (style === 'ember') {
      for (i = 0; i < n - 1; i += 2) { p = tr[i]; k = i / n; ctx.globalAlpha = k * 0.8; ctx.fillStyle = i % 4 ? '#ff7a3c' : '#ffd23c'; ctx.beginPath(); ctx.arc(p.x + Math.sin(i * 1.7) * 3 * g.S, p.y + (n - i) * 0.5 * g.S, (1.2 + k * 2.4) * g.S, 0, TAU); ctx.fill(); }
    } else if (style === 'bubbles') {
      for (i = 0; i < n - 1; i += 2) { p = tr[i]; k = i / n; ctx.globalAlpha = k * 0.7; ctx.strokeStyle = color; ctx.lineWidth = 1.2 * g.S; ctx.beginPath(); ctx.arc(p.x + Math.sin(i * 2.3) * 4 * g.S, p.y + Math.cos(i * 1.9) * 4 * g.S, (2 + (1 - k) * 5) * g.S, 0, TAU); ctx.stroke(); }
    } else if (style === 'glitch') {
      for (i = 0; i < n - 1; i += 2) { p = tr[i]; k = i / n; ctx.globalAlpha = k * 0.85; ctx.fillStyle = i % 4 ? '#3cf0ff' : '#ff3ca6'; var sz = (2 + k * 4) * g.S; ctx.fillRect(p.x + (C.rng() - 0.5) * 6 * g.S - sz / 2, p.y + (C.rng() - 0.5) * 6 * g.S - sz / 2, sz * 1.6, sz * 0.6); }
    } else {
      var wide = style === 'neon', prism = style === 'prism';
      for (i = 1; i < n; i++) {
        p = tr[i - 1]; q = tr[i]; k = i / n;
        ctx.globalAlpha = (wide ? 0.55 : 0.9) * k;
        ctx.strokeStyle = prism ? 'hsl(' + ((i * 14 + G.real * 200) % 360) + ',100%,65%)' : color;
        ctx.lineWidth = (wide ? 11 : 4.5) * k * g.S + 0.5;
        if (wide) { ctx.shadowColor = color; ctx.shadowBlur = 10 * g.S; }
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawShip(t) {
    var g = C.geo(), s = G.ship, skin = window.__orbitUI ? window.__orbitUI.currentShip() : D.SHIPS[0], trail = window.__orbitUI ? window.__orbitUI.currentTrail() : D.TRAILS[0];
    drawTrail(trail.id, skin.color);
    if (G.mode === 'dying' || G.mode === 'over') return;
    var x = C.shipX(), y = C.shipY();
    ctx.save(); ctx.translate(x, y); ctx.rotate(s.a + Math.PI / 2);
    if (s.flipT < 1) ctx.rotate((s.toR > s.fromR ? 1 : -1) * Math.sin(s.flipT * Math.PI) * 0.5);
    if (s.inv > 0 && Math.floor(t * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    if (s.inv > 0) { ctx.strokeStyle = 'rgba(92,255,143,0.6)'; ctx.lineWidth = 2 * g.S; ctx.beginPath(); ctx.arc(0, 0, g.SHIP_R * 2.2, 0, TAU); ctx.stroke(); }
    drawShipShape(ctx, skin.id, skin.color, g.SHIP_R / 10, true);
    ctx.restore();
    if (G.mult > 1 && G.mode === 'play') {
      var frac = C.clamp(G.comboTimer / 4.5, 0, 1);
      ctx.save(); ctx.translate(x, y); ctx.strokeStyle = 'rgba(255,60,166,0.8)'; ctx.lineWidth = 2.5 * g.S; ctx.beginPath(); ctx.arc(0, 0, g.SHIP_R * 2.6, -Math.PI / 2, -Math.PI / 2 + TAU * frac); ctx.stroke(); ctx.restore();
    }
  }
  function drawParticles() {
    var ps = G.particles;
    for (var i = 0; i < ps.length; i++) { var p = ps[i]; ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    ctx.globalAlpha = 1;
  }
  function drawFloaters() {
    var g = C.geo();
    for (var i = 0; i < G.floaters.length; i++) { var f = G.floaters[i]; ctx.globalAlpha = C.clamp(f.life * 1.4, 0, 1); ctx.save(); ctx.shadowColor = f.color; ctx.shadowBlur = 8; spaced(f.text, f.x, f.y, 13 * g.S * f.scale, f.color, 0.08); ctx.restore(); }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- HUD
  function drawHUD() {
    var g = C.geo(), top = 14 + (g.H > g.W ? 14 : 0);
    var scorePx = C.clamp(Math.min(g.W, g.H) * 0.11, 30, 58);
    ctx.save();
    ctx.shadowColor = COL.cyan; ctx.shadowBlur = 16;
    setFont(scorePx); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = '#fff';
    ctx.fillText(C.fmt(G.score), g.CX, top);
    ctx.shadowBlur = 0;
    var bestTxt = G.newBest ? 'NEW BEST' : 'BEST ' + C.fmt(Math.max(C.save.best, G.score));
    spaced(bestTxt, g.CX, top + scorePx + 10, 11 * Math.max(1, g.S * 0.9), G.newBest ? COL.yel : 'rgba(127,139,179,1)', 0.22);
    var cy = top + 16;
    ctx.fillStyle = '#ffd23c'; ctx.shadowColor = COL.yel; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(26, cy, 7, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff4b8'; ctx.beginPath(); ctx.arc(24, cy - 2, 2.6, 0, TAU); ctx.fill();
    setFont(16); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = COL.yel; ctx.fillText(C.fmt(G.run.coins), 40, cy);
    if (G.boostActive) spaced('x2 BOOST', 20, cy + 22, 10, COL.mag, 0.14, 'left');
    if (G.mult > 1) {
      ctx.shadowColor = COL.mag; ctx.shadowBlur = 12;
      spaced('x' + G.mult, g.CX, top + scorePx + 34, 20 * Math.max(1, g.S * 0.9), COL.mag, 0.08);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }
  function drawBanner(dt) {
    if (G.bannerT <= 0) return;
    G.bannerT -= dt;
    var g = C.geo(), life = G.bannerT, a = C.clamp(life * 2, 0, 1), sc = 1 + Math.max(0, life - 2.0) * 1.2;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(g.CX, g.CY - g.R_OUT - 46 * g.S); ctx.scale(sc, sc);
    ctx.shadowColor = COL.yel; ctx.shadowBlur = 30;
    spaced(G.bannerText, 0, 0, C.clamp(g.W * 0.08, 24, 44), COL.yel, 0.2);
    ctx.restore();
  }
  function drawVignetteDanger(intensity) {
    if (intensity <= 0) return;
    var g = C.geo();
    var v = ctx.createRadialGradient(g.CX, g.CY, g.R_OUT * 1.1, g.CX, g.CY, Math.max(g.W, g.H) * 0.8);
    v.addColorStop(0, 'rgba(255,60,166,0)'); v.addColorStop(1, 'rgba(255,60,166,' + (0.18 * intensity).toFixed(3) + ')');
    ctx.fillStyle = v; ctx.fillRect(0, 0, g.W, g.H);
  }

  function render(dt) {
    G.real += dt;
    ctx.save();
    if (G.shake > 0) { ctx.translate((C.rng() - 0.5) * G.shake, (C.rng() - 0.5) * G.shake); G.shake = Math.max(0, G.shake - dt * 40); }
    drawBackground(dt);
    var inten = G.mode === 'play' || G.mode === 'dying' || G.mode === 'pause' ? C.difficulty() : 0.1;
    drawVignetteDanger(G.mode === 'play' ? C.clamp((inten - 0.5) * 2, 0, 1) : 0);
    if (G.mode === 'menu') ctx.globalAlpha = 0.45; // keep the live orbit as a subtle backdrop behind the menu text
    drawLanes();
    drawCore(G.real, inten);
    drawHazards(G.t);
    drawShip(G.real);
    drawParticles();
    ctx.globalAlpha = 1;
    drawFloaters();
    if (G.mode === 'play' || G.mode === 'dying' || G.mode === 'pause' || G.mode === 'over') drawHUD();
    drawBanner(dt);
    ctx.restore();
    var fl = C.$('flash');
    if (G.flash > 0) { G.flash = Math.max(0, G.flash - dt * 2.4); fl.style.background = G.flashColor; fl.style.opacity = (G.flash * 0.55).toFixed(3); }
    else if (fl.style.opacity !== '0') fl.style.opacity = '0';
  }

  window.__orbitRender = { render: render, drawShipShape: drawShipShape, drawTrailPreview: drawTrailPreview, spaced: spaced, COL: COL };
})();
