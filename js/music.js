/* ── MultiCraft Info — musique de fond ─────────────────────────────────────
   La musique du site est découpée en 5 fichiers (voir scripts/download-music.sh)
   et lue à la suite, en boucle. Un seul morceau est téléchargé à la fois : le
   premier extrait démarre tout de suite, les suivants arrivent ensuite, ce qui
   évite d'attendre un gros fichier avant la première note.

   Le réglage « Musique du site » du menu Paramètres vit dans localStorage
   (mc_music = 'off') et suit le compte via js/user-prefs.js.

   Les navigateurs refusent la lecture automatique avant une interaction.
   On tente donc la lecture au chargement ; si elle est refusée, le premier
   clic (ou touche du clavier) la lance.
   ───────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var STORAGE_KEY = 'mc_music';
  var TRACKS = [
    '/music/pixel-christmas-march-1.m4a',
    '/music/pixel-christmas-march-2.m4a',
    '/music/pixel-christmas-march-3.m4a',
    '/music/pixel-christmas-march-4.m4a',
    '/music/pixel-christmas-march-5.m4a'
  ];
  var TARGET_VOLUME = 0.35;
  var FADE_IN_MS = 1500;
  var FADE_OUT_MS = 600;

  var audio = new Audio();
  audio.preload = 'auto';

  // Second élément : télécharge l'extrait suivant pendant la lecture de
  // l'extrait courant. Le changement de piste est alors instantané.
  var preloader = new Audio();
  preloader.preload = 'auto';

  var index = 0;
  var playing = false;
  var fadeToken = 0;
  var armed = false;
  // null = pas encore vérifié, true = fichiers présents, false = absents.
  var available = null;

  function enabled() {
    try { return localStorage.getItem(STORAGE_KEY) !== 'off'; } catch (e) { return true; }
  }

  function stopFade() { fadeToken += 1; }

  function fadeTo(target, duration, done) {
    stopFade();
    var token = fadeToken;
    var from = audio.volume;
    var start = 0;
    if (typeof performance !== 'undefined' && performance.now) start = performance.now();

    function step(now) {
      if (token !== fadeToken) return;
      var elapsed = (now || 0) - start;
      var ratio = duration > 0 ? Math.min(1, elapsed / duration) : 1;
      audio.volume = Math.max(0, Math.min(1, from + (target - from) * ratio));
      if (ratio < 1) {
        window.requestAnimationFrame(step);
      } else if (done) {
        done();
      }
    }
    window.requestAnimationFrame(step);
  }

  function preloadNext() {
    var next = TRACKS[(index + 1) % TRACKS.length];
    if (preloader.getAttribute('src') !== next) preloader.src = next;
  }

  // Les fichiers n'existent qu'une fois scripts/download-music.sh lancé.
  // Le manifeste dit s'ils sont là : sans lui, on ne demande rien (pas de
  // 404 à chaque visite) et le réglage reste affiché mais sans effet.
  function checkAvailable(done) {
    if (available !== null) { done(available); return; }
    if (typeof fetch !== 'function') { available = false; done(false); return; }
    fetch('/music/manifest.json', { cache: 'no-store' }).then(function (response) {
      available = response.ok;
      done(available);
    }).catch(function () {
      available = false;
      done(false);
    });
  }

  function playCurrent() {
    audio.src = TRACKS[index];
    audio.volume = 0;
    preloadNext();
    var result = audio.play();
    if (result && typeof result.catch === 'function') {
      result.catch(function () {
        // Lecture automatique refusée : on attend une interaction.
        playing = false;
        armAutostart();
      });
    }
  }

  function start() {
    if (!enabled() || playing) return;
    playing = true;
    checkAvailable(function (ok) {
      if (!playing) return;
      if (!ok) { playing = false; paint(); return; }
      playCurrent();
    });
  }

  function stop() {
    if (!playing) return;
    playing = false;
    disarmAutostart();
    var duration = FADE_OUT_MS;
    fadeTo(0, duration, function () {
      if (!playing) audio.pause();
    });
  }

  function toggleFadeIn() {
    audio.volume = 0;
    fadeTo(TARGET_VOLUME, FADE_IN_MS);
  }

  audio.addEventListener('playing', function () {
    if (playing) toggleFadeIn();
    preloadNext();
  });

  audio.addEventListener('ended', function () {
    if (!playing) return;
    index = (index + 1) % TRACKS.length;
    playCurrent();
  });

  audio.addEventListener('error', function () {
    // Fichier illisible ou absent : on s'arrête sans boucle d'erreurs.
    available = false;
    playing = false;
    paint();
  });

  /* ── Lecture après la première interaction (politique des navigateurs) ── */

  var UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchstart'];

  function unlock() {
    disarmAutostart();
    if (enabled()) start();
  }

  function armAutostart() {
    if (armed) return;
    armed = true;
    UNLOCK_EVENTS.forEach(function (name) {
      window.addEventListener(name, unlock, { once: true, passive: true });
    });
  }

  function disarmAutostart() {
    if (!armed) return;
    armed = false;
    UNLOCK_EVENTS.forEach(function (name) {
      window.removeEventListener(name, unlock);
    });
  }

  /* ── Réglage dans le menu Paramètres ─────────────────────────────────── */

  var toggleBtn = document.getElementById('settings-music-toggle');

  function paint() {
    if (toggleBtn) toggleBtn.setAttribute('aria-checked', enabled() ? 'true' : 'false');
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      var next = !enabled();
      try {
        localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
      } catch (e) { /* stockage indisponible : la session en cours suit le choix */ }
      paint();
      if (next) start(); else stop();
      if (window.UserPrefs && typeof UserPrefs.push === 'function') UserPrefs.push();
    });
    paint();
  }

  // Le compte vient d'être lu (connexion, autre appareil) : on relit le choix.
  document.addEventListener('prefschange', function () {
    paint();
    if (enabled()) start(); else stop();
  });

  /* ── Démarrage ──────────────────────────────────────────────────────── */

  if (enabled()) {
    start();
    // Si la lecture est refusée, start() arme déjà l'attente d'un clic.
  }

  window.SiteMusic = {
    isEnabled: enabled,
    start: start,
    stop: stop,
    tracks: TRACKS.slice(),
    // Utile pour la console : morceau en cours, position, état.
    current: function () { return { index: index, time: audio.currentTime, playing: !audio.paused }; }
  };
})();
