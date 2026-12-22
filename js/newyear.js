/* ── MultiCraft Info — Feux d'artifice du Nouvel An ──
   Actif uniquement du 1er au 6 janvier 2027 (date de l'ordinateur).
   Affiche « Bonne année ! » au-dessus du titre de l'accueil et un feu
   d'artifice pendant 7 secondes au démarrage du site. */
(function () {
  'use strict';

  function isNewYearWindow(now) {
    return now.getFullYear() === 2027 &&
      now.getMonth() === 0 &&
      now.getDate() >= 1 &&
      now.getDate() <= 6;
  }

  if (!isNewYearWindow(new Date())) return;

  function showGreeting() {
    var el = document.getElementById('new-year-greeting');
    if (el) el.hidden = false;
  }

  function launchFireworks() {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;

    var canvas = document.createElement('canvas');
    canvas.id = 'new-year-fireworks';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) { canvas.remove(); return; }

    var DURATION = 7000;
    var start = performance.now();
    var raf = 0;
    var particles = [];
    var lastBurst = 0;
    var colors = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#c084fc', '#f472b6', '#fde047'];

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    function burst(x, y) {
      var color = colors[Math.floor(Math.random() * colors.length)];
      var count = 34 + Math.floor(Math.random() * 20);
      var speed = 1.6 + Math.random() * 1.8;
      for (var i = 0; i < count; i++) {
        var a = (Math.PI * 2 * i) / count + Math.random() * 0.2;
        var v = speed * (0.35 + Math.random() * 0.85);
        particles.push({
          x: x,
          y: y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          life: 1,
          decay: 0.011 + Math.random() * 0.012,
          color: color,
          size: 1.4 + Math.random() * 1.6
        });
      }
    }

    function cleanup() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      canvas.remove();
    }

    function frame(t) {
      var elapsed = t - start;
      var w = window.innerWidth;
      var h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      // Nouvelles salves régulières tant que le feu d'artifice tourne.
      if (elapsed < 5600 && t - lastBurst > 240) {
        lastBurst = t;
        burst(w * (0.12 + Math.random() * 0.76), h * (0.12 + Math.random() * 0.45));
      }

      // Disparition douce la dernière seconde.
      var fade = elapsed > 6000 ? Math.max(0, 1 - (elapsed - 6000) / 1000) : 1;

      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.028;
        p.vx *= 0.992;
        p.vy *= 0.992;
        p.life -= p.decay;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life) * fade;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + p.life * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (elapsed < DURATION) raf = requestAnimationFrame(frame);
      else cleanup();
    }

    raf = requestAnimationFrame(frame);
  }

  function start() {
    showGreeting();
    launchFireworks();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
