/* ── MultiCraft Info — Œuf de Pâques « père Noël » ─────────────────────────
   Hors calendrier : rien à débloquer, rien à régler. Le 24 et le 25 décembre
   uniquement (heure locale du visiteur), taper le mot « Noël » dans la barre
   de recherche des serveurs (#server-search), dans n'importe laquelle des
   langues du site, fait surgir un père Noël géant au milieu de l'écran avec
   un « Ho ho ho ! » sonore.

   Le mot est comparé sans tenir compte de la casse, des accents ni des
   espaces autour. Le père Noël reste affiché environ 5 secondes ; un clic
   ou la touche Échap le referme tout de suite. Rien ne se déclenche deux
   fois pour la même saisie : il faut modifier le texte pour retenter.

   Son : /ho-ho-ho.mp3 (voix générée pour le site).
   Styles : section « Œuf de Pâques du père Noël » dans style.css.
   Diagnostic console : SantaEgg.active() dit si on est le 24 ou le 25,
   SantaEgg.show() affiche le père Noël tout de suite.
   ───────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const SHOW_TIME = 5000; // durée d'affichage en millisecondes
  const SOUND_URL = '/ho-ho-ho.mp3';
  const SOUND_VOLUME = 0.85;

  /* Le mot « Noël » dans toutes les langues du site (fr, en, es, de, pt, nl,
     ru, uk, tr, zh, ja, ko, hi, bn, ar, id, br, nrm), plus « Noel » sans
     tréma et « Xmas ». La comparaison se fait sur le texte normalisé. */
  const WORDS = [
    'noel', 'christmas', 'xmas',
    'navidad', 'weihnachten', 'natal', 'kerstmis', 'kerst',
    'рождество', 'різдво', 'noel', 'クリスマス', '圣诞节', '聖誕節',
    '크리스마스', 'क्रिसमस', 'বড়দিন', 'ক্রিসমাস',
    'عيد الميلاد', 'الكريسماس', 'nedeleg', 'noué'
  ];

  const reduceMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  let layer = null;
  let timer = null;
  let audio = null;
  let lastMatched = '';

  function normalize(text) {
    let value = String(text == null ? '' : text).trim().toLowerCase();
    if (value.normalize) {
      value = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return value.replace(/\s+/g, ' ');
  }

  const NORMALIZED_WORDS = WORDS.map(normalize);

  /* Le père Noël ne sort que le 24 et le 25 décembre. */
  function isChristmasDay(now) {
    const date = now || new Date();
    return date.getMonth() === 11 && (date.getDate() === 24 || date.getDate() === 25);
  }

  function isMatch(text) {
    const value = normalize(text);
    return value !== '' && NORMALIZED_WORDS.indexOf(value) !== -1;
  }

  /* Dessin : un père Noël en pied, bonnet rouge à pompon, grande barbe
     blanche, manteau rouge à ceinture dorée, une main levée pour saluer. */
  const SANTA_SVG =
    '<svg class="santa-egg__art" viewBox="0 0 420 460" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<defs>' +
        '<radialGradient id="santa-egg-skin" cx="42%" cy="35%" r="75%">' +
          '<stop offset="0%" stop-color="#ffd9b8"/>' +
          '<stop offset="100%" stop-color="#f0b892"/>' +
        '</radialGradient>' +
      '</defs>' +
      '<path d="M132 292 C104 278 80 252 68 220" fill="none" stroke="#a51024" stroke-width="38" stroke-linecap="round"/>' +
      '<circle cx="54" cy="186" r="25" fill="#a51024"/>' +
      '<circle cx="68" cy="208" r="22" fill="#fbfbfb"/>' +
      '<path d="M282 292 C306 300 326 320 338 348" fill="none" stroke="#a51024" stroke-width="38" stroke-linecap="round"/>' +
      '<circle cx="344" cy="360" r="22" fill="#a51024"/>' +
      '<circle cx="336" cy="346" r="21" fill="#fbfbfb"/>' +
      '<path d="M112 292 C112 262 148 244 210 244 C272 244 308 262 308 292 L318 412 C276 430 144 430 102 412 Z" fill="#c0182a"/>' +
      '<path d="M102 408 C146 428 274 428 318 408 L322 434 C276 454 144 454 98 434 Z" fill="#fbfbfb"/>' +
      '<path d="M150 250 C172 268 248 268 270 250" fill="none" stroke="#fbfbfb" stroke-width="20" stroke-linecap="round"/>' +
      '<rect x="116" y="356" width="188" height="24" rx="5" fill="#2a2320"/>' +
      '<rect x="188" y="346" width="44" height="44" rx="8" fill="#f2c94c"/>' +
      '<rect x="199" y="358" width="22" height="20" rx="3" fill="#2a2320"/>' +
      '<circle cx="210" cy="292" r="8" fill="#f2c94c"/>' +
      '<circle cx="210" cy="322" r="8" fill="#f2c94c"/>' +
      '<circle cx="210" cy="176" r="62" fill="url(#santa-egg-skin)"/>' +
      '<circle cx="150" cy="182" r="12" fill="#f0b892"/>' +
      '<circle cx="270" cy="182" r="12" fill="#f0b892"/>' +
      '<path d="M150 184 C138 230 158 270 184 292 C194 302 190 330 206 350 C209 355 213 355 216 350 C232 330 228 302 238 292 C264 270 282 230 270 184 C260 204 238 212 210 212 C182 212 160 204 150 184 Z" fill="#fbfbfb"/>' +
      '<path d="M176 250 C184 268 182 288 196 306 M244 250 C236 268 238 288 224 306" fill="none" stroke="#e2e6ee" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M180 164 C186 156 196 155 202 160" fill="none" stroke="#fbfbfb" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M218 160 C224 155 234 156 240 164" fill="none" stroke="#fbfbfb" stroke-width="9" stroke-linecap="round"/>' +
      '<circle cx="190" cy="180" r="7" fill="#2a2320"/>' +
      '<circle cx="230" cy="180" r="7" fill="#2a2320"/>' +
      '<circle cx="188" cy="178" r="2.2" fill="#fff"/>' +
      '<circle cx="228" cy="178" r="2.2" fill="#fff"/>' +
      '<ellipse cx="172" cy="200" rx="13" ry="9" fill="#f4979a" opacity="0.65"/>' +
      '<ellipse cx="248" cy="200" rx="13" ry="9" fill="#f4979a" opacity="0.65"/>' +
      '<path d="M210 222 C194 206 170 208 156 224 C174 238 198 234 210 226 C222 234 246 238 264 224 C250 208 226 206 210 222 Z" fill="#ffffff"/>' +
      '<circle cx="210" cy="212" r="18" fill="#e0353b"/>' +
      '<ellipse cx="204" cy="206" rx="6" ry="4" fill="#ff8a8e" opacity="0.8"/>' +
      '<path d="M152 140 C150 96 182 62 226 58 C262 54 292 74 304 104 C324 102 348 116 358 140 C336 132 314 128 292 134 C246 146 196 152 158 148 Z" fill="#c0182a"/>' +
      '<path d="M150 140 C190 122 240 118 276 134" fill="none" stroke="#fbfbfb" stroke-width="32" stroke-linecap="round"/>' +
      '<circle cx="360" cy="150" r="22" fill="#fbfbfb"/>' +
    '</svg>';

  function close() {
    window.clearTimeout(timer);
    timer = null;
    document.removeEventListener('keydown', onKeyDown);
    if (audio) {
      try { audio.pause(); } catch (e) { /* lecture déjà terminée */ }
      audio = null;
    }
    if (!layer) return;
    const current = layer;
    layer = null;
    current.classList.add('santa-egg-layer--out');
    window.setTimeout(function () {
      if (current.parentNode) current.parentNode.removeChild(current);
    }, 380);
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') close();
  }

  /* Affiche le père Noël en grand et lance le « Ho ho ho ! ». */
  function show() {
    close();
    layer = document.createElement('div');
    layer.className = 'santa-egg-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = SANTA_SVG;
    layer.addEventListener('click', close);
    document.body.appendChild(layer);
    document.addEventListener('keydown', onKeyDown);

    try {
      audio = new Audio(SOUND_URL);
      audio.volume = SOUND_VOLUME;
      const result = audio.play();
      if (result && typeof result.catch === 'function') {
        result.catch(function () { /* lecture refusée par le navigateur */ });
      }
    } catch (e) {
      audio = null;
    }

    const current = layer;
    timer = window.setTimeout(function () {
      if (layer === current) close();
    }, SHOW_TIME);
    return current;
  }

  /* Saisie dans la barre de recherche des serveurs. On écoute sur document
     pour que le champ soit trouvé même s'il est recréé plus tard. */
  document.addEventListener('input', function (event) {
    const target = event.target;
    if (!target || target.id !== 'server-search') return;
    if (!isChristmasDay()) return;
    if (isMatch(target.value)) {
      const value = normalize(target.value);
      if (value === lastMatched) return;
      lastMatched = value;
      show();
    } else {
      lastMatched = '';
    }
  });

  // API de dépannage (console) : SantaEgg.show() affiche le père Noël.
  window.SantaEgg = {
    active: isChristmasDay,
    show: show,
    words: NORMALIZED_WORDS.slice()
  };
})();
