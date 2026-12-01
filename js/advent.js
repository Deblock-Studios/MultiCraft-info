/* ── MultiCraft Info — Calendrier de l'avent ───────────────────────────────
   Ouvert du 1er au 25 décembre uniquement. Une case par jour, et chaque case
   débloque une récompense : effet visuel pour tout le site, couleur d'accent
   Material, cosmétique posé sur la photo de profil, ou badge à côté du pseudo.

   Les récompenses débloquées restent utilisables toute l'année ; seul le
   calendrier disparaît le 26 décembre (la section et son lien de navigation
   sont retirés du DOM avant que script.js ne lise les pages).

   Stockage local, même principe que mc_theme / mc_scheme de js/theme.js :
     mc_advent_unlocked   ids des récompenses débloquées
     mc_advent_effects    effets visuels activés
     mc_advent_cosmetic   cosmétique porté sur la photo de profil
     mc_advent_badge      badge affiché à côté du pseudo

   Les accents de Noël sont déclarés dans js/theme.js (marqués « seasonal ») ;
   ce module se contente de révéler leurs pastilles dans le menu Paramètres
   une fois la case correspondante ouverte.
   ───────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const UNLOCK_KEY = 'mc_advent_unlocked';
  const EFFECT_KEY = 'mc_advent_effects';
  const COSMETIC_KEY = 'mc_advent_cosmetic';
  const BADGE_KEY = 'mc_advent_badge';
  const LAST_DAY = 25;

  /* ── Les 25 récompenses ─────────────────────────────────────────────── */

  const ITEMS = [
    {
      day: 1, id: 'effect-snow', type: 'effect', effect: 'snow', icon: '❄️',
      name: { fr: 'Neige hivernale', en: 'Winter snow' },
      desc: {
        fr: 'Des flocons tombent doucement sur toutes les pages du site.',
        en: 'Snowflakes drift gently across every page of the site.'
      }
    },
    {
      day: 2, id: 'cosmetic-santa', type: 'cosmetic', face: 'santa', icon: '🎅',
      name: { fr: 'Chapeau de père Noël', en: 'Santa hat' },
      desc: {
        fr: 'Un bonnet rouge à pompon blanc posé sur votre photo de profil.',
        en: 'A red hat with a white pom-pom on your profile picture.'
      }
    },
    {
      day: 3, id: 'accent-noel', type: 'accent', accent: 'noel', icon: '🔴',
      name: { fr: 'Rouge Noël', en: 'Christmas red' },
      desc: {
        fr: 'Une couleur d’accent rouge sapin pour le thème Material.',
        en: 'A Christmas-red accent colour for the Material theme.'
      }
    },
    {
      day: 4, id: 'cosmetic-antlers', type: 'cosmetic', face: 'antlers', icon: '🦌',
      name: { fr: 'Bois de renne', en: 'Reindeer antlers' },
      desc: {
        fr: 'Des bois de renne dorés pour votre avatar.',
        en: 'Golden reindeer antlers for your avatar.'
      }
    },
    {
      day: 5, id: 'effect-lights', type: 'effect', effect: 'lights', icon: '💡',
      name: { fr: 'Guirlande lumineuse', en: 'String lights' },
      desc: {
        fr: 'Une guirlande scintille en haut de l’écran, sur toutes les pages.',
        en: 'A string of lights sparkles across the top of every page.'
      }
    },
    {
      day: 6, id: 'accent-gold', type: 'accent', accent: 'gold', icon: '🟡',
      name: { fr: 'Or festif', en: 'Festive gold' },
      desc: {
        fr: 'Une couleur d’accent or festif pour le thème Material.',
        en: 'A festive gold accent colour for the Material theme.'
      }
    },
    {
      day: 7, id: 'cosmetic-elf', type: 'cosmetic', face: 'elf', icon: '🧝',
      name: { fr: 'Chapeau de lutin', en: 'Elf hat' },
      desc: {
        fr: 'Le chapeau vert à clochette des lutins de l’atelier.',
        en: 'The green bell-tipped hat of the workshop elves.'
      }
    },
    {
      day: 8, id: 'effect-aurora', type: 'effect', effect: 'aurora', icon: '🌌',
      name: { fr: 'Aurore boréale', en: 'Northern lights' },
      desc: {
        fr: 'Des voiles d’aurore boréale dansent derrière la page.',
        en: 'Aurora veils dance behind the page.'
      }
    },
    {
      day: 9, id: 'cosmetic-crown', type: 'cosmetic', face: 'crown', icon: '👑',
      name: { fr: 'Couronne de glace', en: 'Ice crown' },
      desc: {
        fr: 'Une couronne dorée pour régner sur l’hiver.',
        en: 'A golden crown to rule over winter.'
      }
    },
    {
      day: 10, id: 'effect-ornaments', type: 'effect', effect: 'ornaments', icon: '🎁',
      name: { fr: 'Cadeaux flottants', en: 'Floating gifts' },
      desc: {
        fr: 'Des cadeaux et des boules de Noël flottent vers le haut.',
        en: 'Gifts and baubles float slowly upwards.'
      }
    },
    {
      day: 11, id: 'accent-ice', type: 'accent', accent: 'ice', icon: '🟦',
      name: { fr: 'Bleu glacial', en: 'Glacial blue' },
      desc: {
        fr: 'Une couleur d’accent bleu glacial pour le thème Material.',
        en: 'A glacial blue accent colour for the Material theme.'
      }
    },
    {
      day: 12, id: 'effect-candy', type: 'effect', effect: 'candy', icon: '🍬',
      name: { fr: 'Cadre sucre d’orge', en: 'Candy-cane frame' },
      desc: {
        fr: 'Un cadre rayé sucre d’orge autour de la fenêtre.',
        en: 'A candy-cane striped frame around the window.'
      }
    },
    {
      day: 13, id: 'cosmetic-halo', type: 'cosmetic', face: 'halo', icon: '😇',
      name: { fr: 'Auréole dorée', en: 'Golden halo' },
      desc: {
        fr: 'Une auréole dorée au-dessus de votre tête.',
        en: 'A golden halo floating above your head.'
      }
    },
    {
      day: 14, id: 'effect-stars', type: 'effect', effect: 'stars', icon: '🌟',
      name: { fr: 'Étoiles scintillantes', en: 'Twinkling stars' },
      desc: {
        fr: 'Un ciel d’étoiles qui scintillent en continu.',
        en: 'A sky of stars twinkling non-stop.'
      }
    },
    {
      day: 15, id: 'cosmetic-tophat', type: 'cosmetic', face: 'tophat', icon: '🎩',
      name: { fr: 'Haut-de-forme', en: 'Top hat' },
      desc: {
        fr: 'Un haut-de-forme noir au ruban rouge.',
        en: 'A black top hat with a red ribbon.'
      }
    },
    {
      day: 16, id: 'cosmetic-party', type: 'cosmetic', face: 'party', icon: '🎉',
      name: { fr: 'Chapeau de fête', en: 'Party hat' },
      desc: {
        fr: 'Un chapeau de fête à pois pour les grandes occasions.',
        en: 'A polka-dot party hat for the big occasions.'
      }
    },
    {
      day: 17, id: 'accent-ginger', type: 'accent', accent: 'ginger', icon: '🍪',
      name: { fr: 'Pain d’épice', en: 'Gingerbread' },
      desc: {
        fr: 'Une couleur d’accent pain d’épice pour le thème Material.',
        en: 'A gingerbread accent colour for the Material theme.'
      }
    },
    {
      day: 18, id: 'cosmetic-scarf', type: 'cosmetic', face: 'scarf', icon: '🧣',
      name: { fr: 'Écharpe de Noël', en: 'Christmas scarf' },
      desc: {
        fr: 'Une écharpe rayée rouge et blanc autour du cou.',
        en: 'A red-and-white striped scarf around the neck.'
      }
    },
    {
      day: 19, id: 'effect-confetti', type: 'effect', effect: 'confetti', icon: '🎊',
      name: { fr: 'Confettis', en: 'Confetti' },
      desc: {
        fr: 'Des confettis colorés retombent sans fin.',
        en: 'Colourful confetti keeps falling.'
      }
    },
    {
      day: 20, id: 'effect-glow', type: 'effect', effect: 'glow', icon: '🕯️',
      name: { fr: 'Lueur de bougies', en: 'Candle glow' },
      desc: {
        fr: 'Une lueur chaude de bougies dans les coins de l’écran.',
        en: 'A warm candle glow in the corners of the screen.'
      }
    },
    {
      day: 21, id: 'badge-elf', type: 'badge', glyph: '🧝', icon: '🧝',
      name: { fr: 'Badge Lutin officiel', en: 'Official elf badge' },
      desc: {
        fr: 'Le badge « Lutin officiel » à côté de votre pseudo.',
        en: 'The “Official elf” badge next to your name.'
      }
    },
    {
      day: 22, id: 'badge-snowman', type: 'badge', glyph: '⛄', icon: '⛄',
      name: { fr: 'Badge Bonhomme de neige', en: 'Snowman badge' },
      desc: {
        fr: 'Le badge « Bonhomme de neige » à côté de votre pseudo.',
        en: 'The “Snowman” badge next to your name.'
      }
    },
    {
      day: 23, id: 'badge-tree', type: 'badge', glyph: '🎄', icon: '🎄',
      name: { fr: 'Badge Sapin décoré', en: 'Decorated tree badge' },
      desc: {
        fr: 'Le badge « Sapin décoré » à côté de votre pseudo.',
        en: 'The “Decorated tree” badge next to your name.'
      }
    },
    {
      day: 24, id: 'badge-bell', type: 'badge', glyph: '🔔', icon: '🔔',
      name: { fr: 'Badge Cloche de Noël', en: 'Christmas bell badge' },
      desc: {
        fr: 'Le badge « Cloche de Noël » à côté de votre pseudo.',
        en: 'The “Christmas bell” badge next to your name.'
      }
    },
    {
      day: 25, id: 'cosmetic-frame', type: 'cosmetic', face: 'frame', icon: '🖼️',
      name: { fr: 'Cadre doré', en: 'Golden frame' },
      desc: {
        fr: 'Un cadre doré étincelant autour de votre photo de profil. Joyeux Noël !',
        en: 'A sparkling golden frame around your profile picture. Merry Christmas!'
      }
    }
  ];

  /* ── Dessins des cosmétiques (viewBox 0 0 100 100, l'avatar remplit la
        zone ; les chapeaux débordent au-dessus du cercle) ───────────────── */

  const COSMETIC_SVG = {
    santa:
      '<path d="M24 29 C28 13 46 3 66 3 L86 5 C79 9 75 15 73 21 C59 17 43 20 35 30 Z" fill="#d92b2b"/>' +
      '<circle cx="87" cy="7" r="7" fill="#ffffff"/>' +
      '<rect x="20" y="26" width="50" height="10" rx="5" fill="#ffffff"/>',
    antlers:
      '<g fill="none" stroke="#8a5a2b" stroke-width="4.5" stroke-linecap="round">' +
      '<path d="M33 26 C27 18 25 12 22 6"/>' +
      '<path d="M27 20 L18 17"/>' +
      '<path d="M24 13 L16 7"/>' +
      '<path d="M67 26 C73 18 75 12 78 6"/>' +
      '<path d="M73 20 L82 17"/>' +
      '<path d="M76 13 L84 7"/>' +
      '</g>',
    elf:
      '<path d="M23 27 C27 13 44 4 60 3 L70 6 C61 10 53 16 47 27 Z" fill="#1f8f4d"/>' +
      '<circle cx="72" cy="6" r="5" fill="#f2c94c"/>' +
      '<rect x="19" y="25" width="52" height="9" rx="4.5" fill="#ffffff"/>',
    crown:
      '<path d="M27 30 L27 14 L37 22 L45 9 L53 22 L61 9 L69 22 L73 14 L73 30 Z" fill="#f2c94c" ' +
      'stroke="#c99a22" stroke-width="2" stroke-linejoin="round"/>' +
      '<circle cx="37" cy="26" r="2.4" fill="#d92b2b"/>' +
      '<circle cx="50" cy="26" r="2.4" fill="#4b8ef7"/>' +
      '<circle cx="63" cy="26" r="2.4" fill="#2f9e63"/>',
    halo:
      '<ellipse cx="50" cy="15" rx="22" ry="6.5" fill="none" stroke="#ffd75e" stroke-width="9" opacity="0.18"/>' +
      '<ellipse cx="50" cy="15" rx="20" ry="5.5" fill="none" stroke="#ffd75e" stroke-width="4"/>',
    tophat:
      '<ellipse cx="50" cy="32" rx="27" ry="7" fill="#15171c"/>' +
      '<rect x="33" y="6" width="34" height="26" rx="3" fill="#1b1e24"/>' +
      '<rect x="33" y="21" width="34" height="6" fill="#d92b2b"/>',
    party:
      '<path d="M50 3 L33 32 L67 32 Z" fill="#7c5cff"/>' +
      '<circle cx="47" cy="14" r="2.6" fill="#ffd75e"/>' +
      '<circle cx="54" cy="21" r="2.2" fill="#ffffff"/>' +
      '<circle cx="43" cy="26" r="2.2" fill="#ffd75e"/>' +
      '<circle cx="56" cy="28" r="1.8" fill="#ffffff"/>',
    scarf:
      '<rect x="13" y="77" width="74" height="16" rx="8" fill="#d92b2b"/>' +
      '<rect x="25" y="77" width="5" height="16" fill="#ffffff" opacity="0.85"/>' +
      '<rect x="40" y="77" width="5" height="16" fill="#ffffff" opacity="0.85"/>' +
      '<rect x="55" y="77" width="5" height="16" fill="#ffffff" opacity="0.85"/>' +
      '<rect x="70" y="77" width="5" height="16" fill="#ffffff" opacity="0.85"/>',
    frame:
      '<circle cx="50" cy="50" r="47" fill="none" stroke="#f2c94c" stroke-width="4"/>' +
      '<circle cx="50" cy="50" r="42.5" fill="none" stroke="#fff3c4" stroke-width="1.6" ' +
      'stroke-dasharray="3 7" opacity="0.9"/>' +
      '<path d="M50 0 L53 5 L58 6 L54 10 L55 15 L50 12 L45 15 L46 10 L42 6 L47 5 Z" fill="#fff3c4"/>' +
      '<circle cx="6" cy="50" r="2.5" fill="#fff3c4"/>' +
      '<circle cx="94" cy="50" r="2.5" fill="#fff3c4"/>'
  };

  /* ── Textes du module (fr / en) ────────────────────────────────────────
     Le calendrier est autonome : ses libellés et ceux de ses 25 récompenses
     vivent ici plutôt que dans les 17 fichiers de /locales, qu'il faudrait
     sinon compléter à chaque nouvelle case. */

  const TEXT = {
    fr: {
      nav: 'Calendrier de l’avent',
      title: 'Calendrier de l’avent',
      subtitle: 'Une case par jour, du 1er au 25 décembre. Chaque case débloque un effet, une couleur ou un cosmétique à garder toute l’année.',
      progress: '{n} / 25 cases ouvertes',
      day: 'Jour {n}',
      tileOpen: 'À ouvrir',
      tileOpened: 'Ouvert',
      tileLocked: 'Fermé',
      lockedNote: 'Cette case s’ouvre le {day} décembre.',
      claimedNote: 'Case du {day} décembre ouverte !',
      settingsTitle: 'Effets de Noël',
      settingsHint: 'Débloqués au calendrier de l’avent. Enregistrés sur cet appareil.',
      profileTitle: 'Cosmétiques de Noël',
      profileHint: 'Débloqués au calendrier de l’avent et appliqués sur cet appareil.',
      cosmeticNone: 'Aucun',
      badgeTitle: 'Badge',
      badgeNone: 'Sans badge',
      actionEffectOn: 'Activer',
      actionEffectOff: 'Désactiver',
      actionWear: 'Porter',
      actionRemove: 'Retirer',
      actionAccent: 'Appliquer',
      accentActive: 'Accent actif',
      accentNeedsMaterial: 'Les couleurs d’accent s’appliquent au thème Material (bouton Paramètres).',
      effect: 'Effet',
      cosmetic: 'Cosmétique',
      accent: 'Couleur',
      badge: 'Badge',
      close: 'Fermer'
    },
    en: {
      nav: 'Advent calendar',
      title: 'Advent calendar',
      subtitle: 'One box a day, from 1 to 25 December. Each one unlocks an effect, a colour or a cosmetic you keep all year.',
      progress: '{n} / 25 boxes opened',
      day: 'Day {n}',
      tileOpen: 'To open',
      tileOpened: 'Opened',
      tileLocked: 'Locked',
      lockedNote: 'This box opens on {day} December.',
      claimedNote: 'Box for {day} December opened!',
      settingsTitle: 'Christmas effects',
      settingsHint: 'Unlocked in the advent calendar. Saved on this device.',
      profileTitle: 'Christmas cosmetics',
      profileHint: 'Unlocked in the advent calendar and applied on this device.',
      cosmeticNone: 'None',
      badgeTitle: 'Badge',
      badgeNone: 'No badge',
      actionEffectOn: 'Turn on',
      actionEffectOff: 'Turn off',
      actionWear: 'Wear',
      actionRemove: 'Remove',
      actionAccent: 'Apply',
      accentActive: 'Accent active',
      accentNeedsMaterial: 'Accent colours apply to the Material theme (Settings button).',
      effect: 'Effect',
      cosmetic: 'Cosmetic',
      accent: 'Colour',
      badge: 'Badge',
      close: 'Close'
    }
  };

  /* ── Utilitaires ─────────────────────────────────────────────────────── */

  function langKey() {
    const lang = (window.i18n && window.i18n.lang) || 'fr';
    return String(lang).toLowerCase().indexOf('en') === 0 ? 'en' : 'fr';
  }

  function T(key, vars) {
    const table = TEXT[langKey()] || TEXT.fr;
    let text = table[key] || TEXT.fr[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        text = text.split('{' + name + '}').join(vars[name]);
      });
    }
    return text;
  }

  function itemText(item, field) {
    return item[field][langKey()] || item[field].fr;
  }

  function itemById(id) {
    for (let i = 0; i < ITEMS.length; i++) {
      if (ITEMS[i].id === id) return ITEMS[i];
    }
    return null;
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* stockage indisponible */ }
  }

  function readList(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(value) ? value : [];
    } catch (e) {
      return [];
    }
  }

  function readString(key) {
    try {
      const value = localStorage.getItem(key);
      return typeof value === 'string' ? value : '';
    } catch (e) {
      return '';
    }
  }

  function storeString(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (e) { /* stockage indisponible */ }
  }

  /* ── État ────────────────────────────────────────────────────────────── */

  let unlocked = readList(UNLOCK_KEY);
  let activeEffects = readList(EFFECT_KEY).filter(function (id) {
    const item = itemById(id);
    return !!(item && item.type === 'effect');
  });
  let wornCosmetic = readString(COSMETIC_KEY);
  let wornBadge = readString(BADGE_KEY);

  if (!itemById(wornCosmetic)) wornCosmetic = '';
  if (!itemById(wornBadge)) wornBadge = '';

  function isUnlocked(id) {
    return unlocked.indexOf(id) !== -1;
  }

  function hasEffect(id) {
    return activeEffects.indexOf(id) !== -1;
  }

  function unlockedItems(type) {
    return ITEMS.filter(function (item) {
      return (!type || item.type === type) && isUnlocked(item.id);
    });
  }

  /* ── Date : le calendrier n'existe que du 1er au 25 décembre ─────────── */

  function todayDate() {
    return new Date();
  }

  function isSeason() {
    const date = todayDate();
    return date.getMonth() === 11 && date.getDate() >= 1 && date.getDate() <= 25;
  }

  function currentDay() {
    return isSeason() ? todayDate().getDate() : 0;
  }

  function canOpen(day) {
    return isSeason() && day >= 1 && day <= currentDay();
  }

  /* ── Effets visuels ──────────────────────────────────────────────────── */

  const reduceMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  let layerHost = null;

  function ensureLayerHost() {
    if (layerHost) return layerHost;
    layerHost = document.createElement('div');
    layerHost.className = 'advent-effects';
    layerHost.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layerHost);
    return layerHost;
  }

  function buildSnow(count) {
    const layer = document.createElement('div');
    layer.className = 'advent-layer advent-layer--snow';
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('span');
      flake.className = 'advent-flake';
      flake.textContent = '❄';
      flake.style.left = rand(-4, 100).toFixed(2) + '%';
      flake.style.fontSize = rand(7, 19).toFixed(1) + 'px';
      flake.style.opacity = rand(0.25, 0.85).toFixed(2);
      flake.style.setProperty('--y', rand(0, 96).toFixed(1) + 'vh');
      flake.style.animationDuration = rand(9, 22).toFixed(1) + 's';
      flake.style.animationDelay = (-rand(0, 22)).toFixed(1) + 's';
      flake.style.setProperty('--drift', rand(-6, 6).toFixed(1) + 'vw');
      layer.appendChild(flake);
    }
    return layer;
  }

  function buildStars(count) {
    const layer = document.createElement('div');
    layer.className = 'advent-layer advent-layer--stars';
    for (let i = 0; i < count; i++) {
      const star = document.createElement('span');
      star.className = 'advent-star';
      star.style.left = rand(0, 100).toFixed(2) + '%';
      star.style.top = rand(0, 100).toFixed(2) + '%';
      star.style.setProperty('--size', rand(2, 5).toFixed(1) + 'px');
      star.style.animationDelay = (-rand(0, 4)).toFixed(1) + 's';
      star.style.animationDuration = rand(2.2, 4.5).toFixed(1) + 's';
      layer.appendChild(star);
    }
    return layer;
  }

  function buildConfetti(count) {
    const layer = document.createElement('div');
    layer.className = 'advent-layer advent-layer--confetti';
    const colors = ['#d92b2b', '#f2c94c', '#2f9e63', '#4b8ef7', '#ffffff', '#ec4899'];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('span');
      piece.className = 'advent-confetti';
      piece.style.left = rand(-4, 100).toFixed(2) + '%';
      piece.style.background = colors[i % colors.length];
      piece.style.opacity = rand(0.45, 0.9).toFixed(2);
      piece.style.setProperty('--y', rand(0, 96).toFixed(1) + 'vh');
      piece.style.setProperty('--spin', rand(180, 720).toFixed(0) + 'deg');
      piece.style.animationDuration = rand(6, 14).toFixed(1) + 's';
      piece.style.animationDelay = (-rand(0, 14)).toFixed(1) + 's';
      layer.appendChild(piece);
    }
    return layer;
  }

  function buildOrnaments(count) {
    const layer = document.createElement('div');
    layer.className = 'advent-layer advent-layer--ornaments';
    const glyphs = ['🎁', '🎄', '⭐', '🔔', '🍬'];
    for (let i = 0; i < count; i++) {
      const ornament = document.createElement('span');
      ornament.className = 'advent-ornament';
      ornament.textContent = glyphs[i % glyphs.length];
      ornament.style.left = rand(0, 96).toFixed(2) + '%';
      ornament.style.fontSize = rand(14, 30).toFixed(0) + 'px';
      ornament.style.opacity = rand(0.35, 0.75).toFixed(2);
      ornament.style.setProperty('--y', rand(0, 96).toFixed(1) + 'vh');
      ornament.style.animationDuration = rand(16, 34).toFixed(1) + 's';
      ornament.style.animationDelay = (-rand(0, 34)).toFixed(1) + 's';
      layer.appendChild(ornament);
    }
    return layer;
  }

  function buildLights() {
    const layer = document.createElement('div');
    layer.className = 'advent-layer advent-layer--lights';
    const height = 74;
    const width = Math.max(window.innerWidth || 1024, 320);
    const count = Math.max(8, Math.round(width / 54));
    const sag = function (ratio) {
      return 10 + Math.sin(ratio * Math.PI) * 34;
    };

    // Le fil suit exactement la courbe des ampoules.
    let points = [];
    for (let i = 0; i <= 40; i++) {
      const ratio = i / 40;
      points.push((ratio * 1000).toFixed(1) + ',' + sag(ratio).toFixed(1));
    }
    layer.innerHTML =
      '<svg class="advent-wire" viewBox="0 0 1000 ' + height + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polyline points="' + points.join(' ') + '" fill="none" stroke="#3d4a58" stroke-width="2"/>' +
      '</svg>';

    const colors = ['#ff4d4d', '#ffd93d', '#4ade80', '#60a5fa', '#f472b6'];
    for (let i = 0; i < count; i++) {
      const ratio = (i + 0.5) / count;
      const bulb = document.createElement('span');
      bulb.className = 'advent-bulb';
      bulb.style.left = (ratio * 100).toFixed(2) + '%';
      bulb.style.top = (sag(ratio) + 3).toFixed(1) + 'px';
      bulb.style.color = colors[i % colors.length];
      bulb.style.animationDelay = (-rand(0, 3)).toFixed(2) + 's';
      layer.appendChild(bulb);
    }
    return layer;
  }

  function buildGlow() {
    const layer = document.createElement('div');
    layer.className = 'advent-layer advent-layer--glow';
    return layer;
  }

  function buildEffectLayers() {
    const host = ensureLayerHost();
    host.innerHTML = '';

    const many = reduceMotion && reduceMotion.matches ? 0.5 : 1;

    if (hasEffect('effect-snow')) host.appendChild(buildSnow(Math.round(70 * many)));
    if (hasEffect('effect-stars')) host.appendChild(buildStars(Math.round(90 * many)));
    if (hasEffect('effect-confetti')) host.appendChild(buildConfetti(Math.round(48 * many)));
    if (hasEffect('effect-ornaments')) host.appendChild(buildOrnaments(Math.round(16 * many)));
    if (hasEffect('effect-lights')) host.appendChild(buildLights());
    if (hasEffect('effect-glow')) host.appendChild(buildGlow());
  }

  function applyEffects() {
    const root = document.documentElement;
    root.classList.toggle('advent-candy', hasEffect('effect-candy'));
    root.classList.toggle('advent-aurora', hasEffect('effect-aurora'));
    buildEffectLayers();
  }

  function setEffect(id, on) {
    const index = activeEffects.indexOf(id);
    if (on && index === -1) activeEffects.push(id);
    else if (!on && index !== -1) activeEffects.splice(index, 1);
    store(EFFECT_KEY, activeEffects);
    applyEffects();
    renderCalendar();
    renderSettings();
  }

  /* ── Cosmétiques de la photo de profil ───────────────────────────────── */

  function cosmeticMarkup(face) {
    const inner = COSMETIC_SVG[face];
    if (!inner) return '';
    return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      inner + '</svg>';
  }

  function cosmeticLayer(item, extraClass) {
    const layer = document.createElement('span');
    layer.className = 'advent-cosmetic-layer' + (extraClass ? ' ' + extraClass : '');
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = cosmeticMarkup(item.face);
    return layer;
  }

  function clearCosmeticHosts() {
    const hosts = [
      document.querySelector('.profile-avatar-preview-wrap'),
      document.querySelector('.deblock-user-info')
    ];
    hosts.forEach(function (host) {
      if (!host) return;
      const layers = host.querySelectorAll('.advent-cosmetic-layer');
      Array.prototype.forEach.call(layers, function (node) { node.remove(); });
    });
  }

  function renderCosmetics() {
    clearCosmeticHosts();
    const item = itemById(wornCosmetic);
    if (!item || item.type !== 'cosmetic') return;

    const profileWrap = document.querySelector('.profile-avatar-preview-wrap');
    if (profileWrap) profileWrap.appendChild(cosmeticLayer(item));

    const chip = document.querySelector('.deblock-user-info');
    if (chip) chip.appendChild(cosmeticLayer(item, 'advent-cosmetic-layer--mini'));
  }

  function renderBadge() {
    const nameEl = document.getElementById('deblock-username');
    if (!nameEl) return;
    const existing = nameEl.querySelector('.advent-badge-inline');
    if (existing) existing.remove();
    const item = itemById(wornBadge);
    if (!item || item.type !== 'badge') return;
    const badge = document.createElement('span');
    badge.className = 'advent-badge-inline';
    badge.textContent = item.glyph;
    badge.title = itemText(item, 'name');
    nameEl.appendChild(badge);
  }

  function setCosmetic(id) {
    wornCosmetic = itemById(id) && itemById(id).type === 'cosmetic' ? id : '';
    storeString(COSMETIC_KEY, wornCosmetic);
    renderCosmetics();
    renderProfileSection();
    renderCalendar();
  }

  function setBadge(id) {
    wornBadge = itemById(id) && itemById(id).type === 'badge' ? id : '';
    storeString(BADGE_KEY, wornBadge);
    renderBadge();
    renderProfileSection();
    renderCalendar();
  }

  /* ── Calendrier ──────────────────────────────────────────────────────── */

  const grid = document.getElementById('advent-grid');
  const progressEl = document.getElementById('advent-progress');
  const noteEl = document.getElementById('advent-note');
  const modal = document.getElementById('advent-modal');
  const modalEyebrow = document.getElementById('advent-modal-eyebrow');
  const modalIcon = document.getElementById('advent-modal-icon');
  const modalTitle = document.getElementById('advent-modal-title');
  const modalDesc = document.getElementById('advent-modal-desc');
  const modalHint = document.getElementById('advent-modal-hint');
  const modalAction = document.getElementById('advent-modal-action');

  let openDay = 0;
  let lastFocused = null;

  function isItemActive(item) {
    if (item.type === 'effect') return hasEffect(item.id);
    if (item.type === 'cosmetic') return wornCosmetic === item.id;
    if (item.type === 'badge') return wornBadge === item.id;
    if (item.type === 'accent') {
      return !!(window.Theme && Theme.getAccent && Theme.getAccent() === item.accent);
    }
    return false;
  }

  function renderCalendar() {
    if (!grid) return;
    const day = currentDay();

    grid.innerHTML = '';
    ITEMS.forEach(function (item) {
      const state = item.day > day
        ? 'locked'
        : (isUnlocked(item.id) ? 'claimed' : 'available');

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'advent-tile is-' + state;
      tile.dataset.day = String(item.day);
      if (item.day === day) tile.classList.add('is-today');
      if (isItemActive(item)) tile.classList.add('is-active');

      const label = T('day', { n: item.day }) + ' — ' +
        (state === 'locked' ? T('tileLocked') : (state === 'claimed' ? T('tileOpened') : T('tileOpen')));
      tile.setAttribute('aria-label', label);

      const num = document.createElement('span');
      num.className = 'advent-tile-num';
      num.textContent = (item.day < 10 ? '0' : '') + item.day;

      const face = document.createElement('span');
      face.className = 'advent-tile-face';
      face.setAttribute('aria-hidden', 'true');
      face.textContent = state === 'locked' ? '🔒' : item.icon;

      const caption = document.createElement('span');
      caption.className = 'advent-tile-label';
      caption.textContent = state === 'locked'
        ? T('tileLocked')
        : (state === 'claimed' ? T('tileOpened') : T('tileOpen'));

      tile.appendChild(num);
      tile.appendChild(face);
      tile.appendChild(caption);
      grid.appendChild(tile);
    });

    if (progressEl) {
      progressEl.textContent = T('progress', { n: unlockedItems().length });
    }
  }

  function note(text) {
    if (!noteEl) return;
    noteEl.textContent = text || '';
    noteEl.hidden = !text;
  }

  function claim(day) {
    const item = ITEMS[day - 1];
    if (!item || isUnlocked(item.id) || !canOpen(day)) return false;
    unlocked.push(item.id);
    store(UNLOCK_KEY, unlocked);
    return true;
  }

  function actionFor(item) {
    if (item.type === 'effect') {
      const on = hasEffect(item.id);
      return {
        label: on ? T('actionEffectOff') : T('actionEffectOn'),
        hint: '',
        run: function () { setEffect(item.id, !on); }
      };
    }
    if (item.type === 'cosmetic') {
      const on = wornCosmetic === item.id;
      return {
        label: on ? T('actionRemove') : T('actionWear'),
        hint: '',
        run: function () { setCosmetic(on ? '' : item.id); }
      };
    }
    if (item.type === 'badge') {
      const on = wornBadge === item.id;
      return {
        label: on ? T('actionRemove') : T('actionWear'),
        hint: '',
        run: function () { setBadge(on ? '' : item.id); }
      };
    }
    if (item.type === 'accent') {
      const on = !!(window.Theme && Theme.getAccent && Theme.getAccent() === item.accent);
      const material = !!(window.Theme && Theme.get && Theme.get() === 'material');
      return {
        label: on ? T('accentActive') : T('actionAccent'),
        hint: material ? '' : T('accentNeedsMaterial'),
        disabled: on,
        run: function () {
          if (window.Theme && Theme.setAccent) Theme.setAccent(item.accent);
        }
      };
    }
    return { label: '', hint: '', run: function () {} };
  }

  function fillModal(day, isNew) {
    const item = ITEMS[day - 1];
    if (!item) return;

    if (modalEyebrow) {
      modalEyebrow.textContent = T('day', { n: day }) + ' · ' + T(item.type);
    }
    if (modalIcon) modalIcon.textContent = item.icon;
    if (modalTitle) modalTitle.textContent = itemText(item, 'name');
    if (modalDesc) modalDesc.textContent = itemText(item, 'desc');

    if (!modalAction) return;
    modalAction.hidden = !isUnlocked(item.id);
    if (modalAction.hidden) return;

    const action = actionFor(item);
    modalAction.textContent = action.label;
    modalAction.disabled = !!action.disabled;
    modalAction.onclick = function () {
      action.run();
      fillModal(day, false);
    };

    if (modalHint) {
      modalHint.hidden = !action.hint;
      modalHint.textContent = action.hint || '';
    }
  }

  function openModal(day) {
    const item = ITEMS[day - 1];
    if (!item || !modal) return;

    const isNew = claim(day);
    if (!canOpen(day)) return;

    openDay = day;
    lastFocused = document.activeElement;
    modal.hidden = false;
    const card = modal.querySelector('.advent-modal-card');
    if (card) card.focus();

    renderCalendar();
    renderSettings();
    renderProfileSection();
    renderAccentSwatches();
    fillModal(day, isNew);

    if (isNew && noteEl) note(T('claimedNote', { day: day }));
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    openDay = 0;
    if (lastFocused && lastFocused.focus) lastFocused.focus();
  }

  if (grid) {
    grid.addEventListener('click', function (event) {
      const tile = event.target.closest('.advent-tile');
      if (!tile) return;
      const day = parseInt(tile.dataset.day, 10);
      if (!canOpen(day)) {
        note(T('lockedNote', { day: day }));
        tile.classList.add('is-refused');
        window.setTimeout(function () { tile.classList.remove('is-refused'); }, 500);
        return;
      }
      note('');
      openModal(day);
    });
  }

  if (modal) {
    modal.addEventListener('click', function (event) {
      if (event.target.closest('[data-advent-close]')) closeModal();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !modal.hidden) closeModal();
    });
  }

  /* ── Réglages : effets débloqués dans le menu Paramètres ─────────────── */

  const settingsSection = document.getElementById('settings-advent');
  const settingsTitle = document.getElementById('settings-advent-title');
  const settingsHintEl = document.getElementById('settings-advent-hint');
  const settingsList = document.getElementById('settings-advent-list');

  function renderSettings() {
    if (!settingsSection || !settingsList) return;
    const effects = unlockedItems('effect');

    if (settingsTitle) settingsTitle.textContent = T('settingsTitle');
    if (settingsHintEl) settingsHintEl.textContent = T('settingsHint');
    settingsSection.hidden = effects.length === 0;
    if (!effects.length) return;

    settingsList.innerHTML = '';
    effects.forEach(function (item) {
      const on = hasEffect(item.id);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'settings-item';
      row.setAttribute('role', 'switch');
      row.setAttribute('aria-checked', on ? 'true' : 'false');
      row.dataset.effect = item.id;
      row.innerHTML =
        '<span class="settings-item-icon" aria-hidden="true">' + item.icon + '</span>' +
        '<span class="settings-item-copy"><strong>' + itemText(item, 'name') + '</strong></span>' +
        '<span class="settings-check" aria-hidden="true">✓</span>';
      settingsList.appendChild(row);
    });
  }

  if (settingsList) {
    settingsList.addEventListener('click', function (event) {
      const row = event.target.closest('[data-effect]');
      if (!row) return;
      setEffect(row.dataset.effect, !hasEffect(row.dataset.effect));
    });
  }

  /* ── Profil : cosmétiques et badges débloqués ────────────────────────── */

  const profileSection = document.getElementById('advent-profile-section');
  const profileTitle = document.getElementById('advent-profile-title');
  const profileHintEl = document.getElementById('advent-profile-hint');
  const cosmeticGrid = document.getElementById('advent-cosmetic-grid');
  const badgeGrid = document.getElementById('advent-badge-grid');
  const badgeTitle = document.getElementById('advent-badge-title');

  function choicePreview(item) {
    const preview = document.createElement('span');
    preview.className = 'advent-choice-preview';
    preview.innerHTML = '<span class="advent-choice-face" aria-hidden="true"></span>';
    if (item && item.face) preview.appendChild(cosmeticLayer(item, 'advent-cosmetic-layer--preview'));
    return preview;
  }

  function renderProfileSection() {
    if (!profileSection) return;
    const cosmetics = unlockedItems('cosmetic');
    const badges = unlockedItems('badge');
    const hasSomething = cosmetics.length > 0 || badges.length > 0;

    profileSection.hidden = !hasSomething;
    if (!hasSomething) return;

    if (profileTitle) profileTitle.textContent = T('profileTitle');
    if (profileHintEl) profileHintEl.textContent = T('profileHint');
    if (badgeTitle) badgeTitle.textContent = T('badgeTitle');

    /* Cosmétiques */
    if (cosmeticGrid) {
      cosmeticGrid.innerHTML = '';
      const none = document.createElement('button');
      none.type = 'button';
      none.className = 'advent-choice' + (wornCosmetic ? '' : ' is-active');
      none.dataset.cosmeticChoice = '';
      none.setAttribute('aria-pressed', wornCosmetic ? 'false' : 'true');
      none.appendChild(choicePreview(null));
      const noneName = document.createElement('span');
      noneName.className = 'advent-choice-name';
      noneName.textContent = T('cosmeticNone');
      none.appendChild(noneName);
      cosmeticGrid.appendChild(none);

      cosmetics.forEach(function (item) {
        const on = wornCosmetic === item.id;
        const choice = document.createElement('button');
        choice.type = 'button';
        choice.className = 'advent-choice' + (on ? ' is-active' : '');
        choice.dataset.cosmeticChoice = item.id;
        choice.setAttribute('aria-pressed', on ? 'true' : 'false');
        choice.appendChild(choicePreview(item));
        const name = document.createElement('span');
        name.className = 'advent-choice-name';
        name.textContent = itemText(item, 'name');
        choice.appendChild(name);
        cosmeticGrid.appendChild(choice);
      });
    }

    /* Badges */
    if (badgeGrid) {
      badgeGrid.innerHTML = '';
      const none = document.createElement('button');
      none.type = 'button';
      none.className = 'advent-badge-choice' + (wornBadge ? '' : ' is-active');
      none.dataset.badgeChoice = '';
      none.setAttribute('aria-pressed', wornBadge ? 'false' : 'true');
      none.textContent = T('badgeNone');
      badgeGrid.appendChild(none);

      badges.forEach(function (item) {
        const on = wornBadge === item.id;
        const choice = document.createElement('button');
        choice.type = 'button';
        choice.className = 'advent-badge-choice' + (on ? ' is-active' : '');
        choice.dataset.badgeChoice = item.id;
        choice.setAttribute('aria-pressed', on ? 'true' : 'false');
        choice.textContent = item.glyph + ' ' + itemText(item, 'name');
        badgeGrid.appendChild(choice);
      });
    }
  }

  if (profileSection) {
    profileSection.addEventListener('click', function (event) {
      const cosmeticChoice = event.target.closest('[data-cosmetic-choice]');
      if (cosmeticChoice) {
        setCosmetic(cosmeticChoice.dataset.cosmeticChoice);
        return;
      }
      const badgeChoice = event.target.closest('[data-badge-choice]');
      if (badgeChoice) setBadge(badgeChoice.dataset.badgeChoice);
    });
  }

  /* ── Pastilles des couleurs de Noël dans le menu Paramètres ──────────── */

  function renderAccentSwatches() {
    Array.prototype.forEach.call(document.querySelectorAll('.advent-accent'), function (swatch) {
      const accent = swatch.getAttribute('data-accent-choice');
      const item = itemById('accent-' + accent);
      swatch.hidden = !(item && isUnlocked(item.id));

      if (window.Theme && Theme.getAccent) {
        swatch.setAttribute('aria-checked', Theme.getAccent() === accent ? 'true' : 'false');
      }
      if (item) {
        const label = itemText(item, 'name');
        swatch.setAttribute('aria-label', label);
        swatch.title = label;
      }
    });
  }

  /* Le thème Material coche ses pastilles lui-même ; on se contente de
     rafraîchir notre état quand un choix est fait dans le menu. */
  document.addEventListener('click', function (event) {
    if (event.target.closest && event.target.closest('[data-accent-choice]')) {
      renderAccentSwatches();
      if (openDay) fillModal(openDay, false);
      renderCalendar();
    }
  });

  /* ── Déblocage tardif : deps de script.js (auth) ─────────────────────── */

  function renderAllTexts() {
    const navLink = document.querySelector('.advent-nav-link');
    if (navLink && !navLink.hidden) navLink.textContent = T('nav');

    const titleEl = document.getElementById('advent-title');
    if (titleEl) titleEl.textContent = T('title');
    const subtitleEl = document.getElementById('advent-subtitle');
    if (subtitleEl) subtitleEl.textContent = T('subtitle');

    renderCalendar();
    renderSettings();
    renderProfileSection();
    renderAccentSwatches();
    if (openDay) fillModal(openDay, false);
  }

  /* Le badge est ajouté dans #deblock-username, que script.js réécrit à
     chaque changement de compte : on le repose après coup. */
  try {
    if (window.Deblock && Deblock.onAuthStateChanged) {
      Deblock.onAuthStateChanged(function () {
        window.setTimeout(renderBadge, 0);
      });
    }
  } catch (e) { /* auth indisponible */ }

  /* ── Démarrage ───────────────────────────────────────────────────────── */

  function init() {
    const navLink = document.querySelector('.advent-nav-link');

    if (!isSeason()) {
      // Hors saison le calendrier n'existe pas : la section et son lien sont
      // retirés avant que script.js n'établisse sa table de pages.
      const page = document.getElementById('page-avent');
      if (page) page.remove();
      if (navLink) navLink.remove();
    } else if (navLink) {
      navLink.hidden = false;
      navLink.textContent = T('nav');
    }

    renderAllTexts();
    applyEffects();
    renderCosmetics();
    renderBadge();

    const rebuild = function () { buildEffectLayers(); };
    let resizeTimer = null;
    window.addEventListener('resize', function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(rebuild, 220);
    });

    document.addEventListener('langchange', renderAllTexts);
    window.addEventListener('langchange', renderAllTexts);

  }

  // API de dépannage (console) :
  //   Advent.unlock(3)  ouvre la case du 3 ; Advent.reset() efface tout.
  window.Advent = {
    items: ITEMS,
    isSeason: isSeason,
    today: currentDay,
    unlocked: function () { return unlocked.slice(); },
    unlock: function (day) {
      if (claim(day)) { renderAllTexts(); applyEffects(); }
    },
    reset: function () {
      unlocked = [];
      activeEffects = [];
      wornCosmetic = '';
      wornBadge = '';
      store(UNLOCK_KEY, []);
      store(EFFECT_KEY, []);
      storeString(COSMETIC_KEY, '');
      storeString(BADGE_KEY, '');
      applyEffects();
      renderCosmetics();
      renderBadge();
      renderAllTexts();
    }
  };

  init();
})();
