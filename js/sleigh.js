/* ── MultiCraft Info — Traîneau du père Noël ───────────────────────────────
   Traîneau volant, indépendant du calendrier de l'avent : il ne se débloque
   pas, il ne se règle pas. Il traverse l'écran au hasard le 24 et le 25
   décembre uniquement (heure locale du visiteur), puis plus du tout.

   Cadence : un passage toutes les 15 à 35 secondes environ, après un premier
   délai de 4 à 10 secondes. Chaque passage tire au sort sa direction (gauche
   vers droite ou l'inverse), sa hauteur (sous la barre de navigation, dans le
   tiers supérieur de l'écran) et sa durée de traversée (12 à 17 secondes).

   Le traîneau est posé dans une couche fixe, sans clic (pointer-events:none)
   et masquée aux lecteurs d'écran. Rien n'est affiché si le visiteur a
   demandé moins de mouvements (prefers-reduced-motion).

   Styles : section « Traîneau du père Noël » dans style.css.
   Diagnostic console : Sleigh.active() dit si on est le 24 ou le 25,
   Sleigh.fly() lance un passage tout de suite.
   ───────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const FIRST_DELAY = [4000, 10000];   // premier passage : 4 à 10 s après le chargement
  const NEXT_DELAY = [15000, 35000];   // puis un passage toutes les 15 à 35 s
  const FLIGHT_TIME = [12000, 17000];  // traversée complète de l'écran

  const reduceMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  let layer = null;
  let timer = null;
  let flying = false;

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  /* Le traîneau ne sort que le 24 et le 25 décembre. */
  function isSleighDay(now) {
    const date = now || new Date();
    return date.getMonth() === 11 && (date.getDate() === 24 || date.getDate() === 25);
  }

  /* Hauteur de passage : sous la barre de navigation (sticky, z-index 100 ;
     la couche du traîneau est à 92, donc posé plus haut il passerait derrière)
     et dans le tiers supérieur de l'écran. */
  function skyRange() {
    const bar = document.querySelector('.site-header, .legal-nav');
    const rect = bar ? bar.getBoundingClientRect() : null;
    const barBottom = rect && rect.height ? Math.round(rect.bottom) : 0;
    const height = window.innerHeight || 800;
    const min = Math.max(8, barBottom + 10);
    const max = Math.max(min + 24, Math.min(Math.round(height * 0.4), min + 220));
    return [min, Math.min(max, Math.round(height * 0.62))];
  }

  /* Dessin : deux rennes (dont Rudolph et son nez rouge), un traîneau rouge
     à patins dorés, le père Noël avec sa hotte et sa barbe, et quelques
     étincelles qui traînent derrière. Le groupe du renne est défini une fois
     dans <defs> puis réutilisé par <use>. */
  const SLEIGH_SVG =
    '<svg class="santa-sleigh__art" viewBox="-38 -6 400 136" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<defs>' +
        '<g id="sleigh-deer">' +
          '<g fill="none" stroke="#5e3c1e" stroke-width="2.4" stroke-linecap="round">' +
            '<path d="M38 -33 C34 -45 28 -51 20 -55"/>' +
            '<path d="M34 -41 C30 -47 24 -49 20 -48"/>' +
            '<path d="M42 -34 C46 -45 52 -51 60 -54"/>' +
            '<path d="M48 -42 C52 -46 58 -47 62 -46"/>' +
          '</g>' +
          '<g fill="none" stroke-linecap="round">' +
            '<path d="M-22 4 C-34 14 -44 20 -54 26" stroke="#744a27" stroke-width="4.6"/>' +
            '<path d="M-18 8 C-28 18 -38 24 -48 32" stroke="#8a5a32" stroke-width="5"/>' +
            '<path d="M20 4 C32 10 44 14 56 18" stroke="#8a5a32" stroke-width="5"/>' +
            '<path d="M18 8 C30 16 40 20 50 26" stroke="#744a27" stroke-width="4.6"/>' +
          '</g>' +
          '<path d="M-26 -4 C-36 -10 -40 -2 -34 5 Z" fill="#8a5a32"/>' +
          '<ellipse cx="0" cy="0" rx="27" ry="12" fill="#8a5a32"/>' +
          '<path d="M14 -4 C20 -16 28 -24 36 -28 L46 -20 C38 -12 32 0 26 8 Z" fill="#8a5a32"/>' +
          '<ellipse cx="44" cy="-26" rx="12" ry="8" fill="#8a5a32"/>' +
          '<path d="M36 -32 L29 -41 L41 -35 Z" fill="#744a27"/>' +
          '<circle cx="46" cy="-29" r="1.6" fill="#1a1a1a"/>' +
          '<circle cx="56" cy="-23" r="8" fill="#ff3b30" opacity="0.32"/>' +
          '<circle cx="56" cy="-23" r="4" fill="#ff3b30"/>' +
          '<path d="M26 -18 C30 -8 30 2 26 8" fill="none" stroke="#f2c94c" stroke-width="2.4" stroke-linecap="round"/>' +
        '</g>' +
      '</defs>' +
      '<g fill="#ffe08a">' +
        '<path class="sleigh-spark" d="M-32 44 l1.8 4.6 4.6 1.8 -4.6 1.8 -1.8 4.6 -1.8 -4.6 -4.6 -1.8 4.6 -1.8z"/>' +
        '<path class="sleigh-spark" d="M-20 70 l1.5 3.8 3.8 1.5 -3.8 1.5 -1.5 3.8 -1.5 -3.8 -3.8 -1.5 3.8 -1.5z"/>' +
        '<path class="sleigh-spark" d="M-28 98 l1.3 3.2 3.2 1.3 -3.2 1.3 -1.3 3.2 -1.3 -3.2 -3.2 -1.3 3.2 -1.3z"/>' +
        '<path class="sleigh-spark" d="M-36 18 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2z"/>' +
        '<path class="sleigh-spark" d="M-12 112 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2z"/>' +
      '</g>' +
      '<use href="#sleigh-deer" transform="translate(204 62) scale(0.94)"/>' +
      '<use href="#sleigh-deer" transform="translate(294 54)"/>' +
      '<path d="M36 84 C24 74 26 58 38 54 C40 47 50 49 50 56 C60 59 60 75 50 84 Z" fill="#a8703a"/>' +
      '<path d="M38 54 C42 60 46 62 52 61" fill="none" stroke="#7a4f24" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M60 84 C58 68 64 54 76 52 C88 54 94 68 92 84 Z" fill="#c0182a"/>' +
      '<rect x="62" y="70" width="28" height="5" rx="1" fill="#2a2320"/>' +
      '<rect x="73" y="69" width="6" height="7" rx="1" fill="#f2c94c"/>' +
      '<path d="M86 62 C96 64 102 70 106 76" fill="none" stroke="#c0182a" stroke-width="7" stroke-linecap="round"/>' +
      '<circle cx="107" cy="77" r="4" fill="#f6efe6"/>' +
      '<circle cx="76" cy="42" r="10" fill="#f2c6a0"/>' +
      '<path d="M65 44 C63 60 89 60 87 44 C84 50 80 50 78 46 C74 52 70 50 68 46 C67 50 65 48 65 44 Z" fill="#fbfbfb"/>' +
      '<path d="M64 38 C64 26 86 22 92 30 L100 26 C96 34 90 38 86 40 Z" fill="#c0182a"/>' +
      '<rect x="63" y="35" width="25" height="6" rx="3" fill="#fff"/>' +
      '<circle cx="100" cy="27" r="4" fill="#fff"/>' +
      '<circle cx="83" cy="41" r="1.4" fill="#2a2320"/>' +
      '<path d="M20 64 C18 82 36 94 70 94 C96 94 116 86 132 72 L126 60 C112 74 92 80 66 78 C44 76 30 70 20 64 Z" fill="#c0182a"/>' +
      '<path d="M20 64 C8 54 2 62 10 72 C14 76 20 74 22 70" fill="none" stroke="#c0182a" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M32 86 C58 94 92 92 122 78" fill="none" stroke="#f2c94c" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M16 62 C30 70 46 76 66 78 C92 80 116 74 126 60" fill="none" stroke="#f2c94c" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M46 104 L48 92 M100 101 L102 88" fill="none" stroke="#f2c94c" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M12 110 C52 122 96 118 130 98" fill="none" stroke="#f2c94c" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M12 110 C2 106 0 94 10 88" fill="none" stroke="#f2c94c" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M112 74 C132 84 158 74 180 62 C212 68 242 60 278 54" fill="none" stroke="#6b4423" stroke-width="2" stroke-linecap="round"/>' +
    '</svg>';

  function ensureLayer() {
    if (layer && layer.isConnected) return layer;
    layer = document.createElement('div');
    layer.className = 'sleigh-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    return layer;
  }

  /* Lance un passage. Sans option, tout est tiré au sort. Retourne la durée
     de la traversée en millisecondes. */
  function fly(options) {
    const opts = options || {};
    const host = ensureLayer();
    const slay = document.createElement('div');
    const duration = opts.duration || Math.round(rand(FLIGHT_TIME[0], FLIGHT_TIME[1]));
    const reverse = typeof opts.reverse === 'boolean' ? opts.reverse : Math.random() < 0.5;
    const range = skyRange();
    const top = typeof opts.top === 'number' ? opts.top : rand(range[0], range[1]);

    slay.className = 'santa-sleigh' + (reverse ? ' santa-sleigh--reverse' : '');
    slay.style.top = Math.round(top) + 'px';
    slay.style.setProperty('--sleigh-duration', duration + 'ms');
    slay.innerHTML = '<div class="santa-sleigh__bob">' + SLEIGH_SVG + '</div>';

    host.appendChild(slay);

    let removed = false;
    function cleanup() {
      if (removed) return;
      removed = true;
      if (slay.parentNode) slay.parentNode.removeChild(slay);
      if (layer && !layer.childElementCount) {
        layer.remove();
        layer = null;
      }
    }

    slay.addEventListener('animationend', function (event) {
      if (event.target === slay && event.animationName === 'santaSleighFly') cleanup();
    });
    // Filet de sécurité : si l'événement n'arrive pas (onglet en arrière-plan).
    window.setTimeout(cleanup, duration + 1200);

    return duration;
  }

  function canShow() {
    return isSleighDay() && !(reduceMotion && reduceMotion.matches);
  }

  function schedule(delay) {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, delay);
  }

  function run() {
    if (!isSleighDay()) {
      schedule(60000); // on revérifie la date, au cas où minuit est passé
      return;
    }
    if (canShow() && !document.hidden && !flying) {
      flying = true;
      const duration = fly();
      window.setTimeout(function () { flying = false; }, duration + 2000);
    }
    schedule(Math.round(rand(NEXT_DELAY[0], NEXT_DELAY[1])));
  }

  /* Redémarre la boucle si le visiteur change la préférence de mouvement ou
     revient sur l'onglet. */
  function rescheduleFirst() {
    if (!isSleighDay()) return;
    schedule(Math.round(rand(FIRST_DELAY[0], FIRST_DELAY[1])));
  }

  if (reduceMotion && reduceMotion.addEventListener) {
    reduceMotion.addEventListener('change', function () {
      if (reduceMotion.matches) window.clearTimeout(timer);
      else rescheduleFirst();
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && isSleighDay() && !flying) {
      // Au retour sur l'onglet, un passage peut arriver plus vite.
      window.clearTimeout(timer);
      schedule(Math.round(rand(1500, 5000)));
    }
  });

  // API de dépannage (console) : Sleigh.fly() lance un passage à la demande.
  window.Sleigh = {
    active: isSleighDay,
    fly: fly
  };

  if (isSleighDay() && canShow()) {
    schedule(Math.round(rand(FIRST_DELAY[0], FIRST_DELAY[1])));
  }
})();
