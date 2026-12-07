/* ── MultiCraft Info — Calendrier de l'avent ───────────────────────────────
   Ouvert du 1er au 25 décembre uniquement. Une case par jour, et chaque case
   débloque une récompense : effet visuel pour tout le site, couleur d'accent
   Material, cosmétique posé sur la photo de profil, ou badge à côté du pseudo.

   Les récompenses débloquées restent utilisables toute l'année ; seul le
   calendrier disparaît le 26 décembre (la section et son lien de navigation
   sont retirés du DOM avant que script.js ne lise les pages).

   Stockage : les récompenses sont enregistrées sur le compte de l'utilisateur
   (user_metadata.mc_prefs, via js/user-prefs.js) et recopiées dans
   localStorage, même clés qu'avant, pour un affichage immédiat au chargement
   et pour les visiteurs non connectés :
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
        zone ; les chapeaux débordent au-dessus du cercle) ─────────────────
     Icônes libres redimensionnées et repositionnées sur la grille 0–100
     pour coiffer la photo de profil. Sources, auteurs et licences dans la
     section « Credits » de README.md :
       santa, elf, crown, party   game-icons.net — CC BY 3.0 (Delapouite, Lorc)
       antlers                    UIX Icons — MIT (MD Rakib Shekh)
       halo                       Iconoir — MIT
       tophat, scarf              Twemoji — CC BY 4.0
       frame                      MingCute — Apache-2.0 (MingCute Design)
     ─────────────────────────────────────────────────────────────────── */

  const COSMETIC_SVG = {
    "santa":
      '<g transform="translate(15.94 -20.06) scale(0.1330)" style="color:#d92b2b"><path fill="currentColor" d="M69.74 20.72c-3.15 10.72 1.76 22.4 4.88 33.09c-11.63-2.31-23.04-7.52-34.08-4.61c-11.93 3.87 24.98 22.96 27.56 24.5c-7.8 7.69-16.56 13.37-21.19 22.81c11.48 3.69 26.31.72 36.45-1.18c3.19 8.27 10.8 29.87 20.14 26.27c11.7-4.6 15.8-23.88 19.1-34.52c9.3-1.7 27.2.97 27.4-7.43c.2-10.49-13.3-18.5-19.9-24.98c3.9-7.84 19.3-24.86 11.7-29.93c-13.7-4.28-27.8 7.76-38.9 16.42c-6.44-8.91-28.9-28.2-33.16-20.44m89.56 75.13c-7.2 5.05-15.2 7.25-23.4 8.45c-2.2 6.1-4.8 10.6-7.4 15.7c28.4 92.3 44.2 178 8.1 286.1c15.4.6 29.2 4.8 43.2 10.6c13.4-9.5 31.2-21.9 46-24.8c23.1-1.9 42.9 2.9 64.2 9.1c13.2-12.1 33.3-25.7 49.1-27.2c16.3.1 30.4 4.4 44.7 8.8c6.4-3.3 10.2-9.5 15-14.2c-58.4-122.2-125.4-213.6-239.5-272.55M417.6 377.6c-11 6.3-17.8 17.1-24 27c-15.7-4.3-36.9-13.7-53-12.9c-18.9 4.1-33.6 17.2-45.6 29.8c-10.5-3.3-20.6-6.2-29-8.2c-13.1-3-29.1-5.1-37-3.6c-18.1 5.6-33.1 17.2-46.7 27.9c-14.3-6.2-28.5-12.5-43.5-13.5c-5.1-.2-8.7.7-10.2 1.7c-8.6 5.9-19.7 20.9-24.2 34.8C101 471 101 484 110 488.8c14.5 2.3 27.8-6 38.9-13.1c11.2 5.5 30.9 17.7 43.1 17.4c17.3-4.6 32.9-13.7 47.1-22.2c9.3 8.7 26.7 22.5 39.3 21.7c17.9-5.2 29.1-21.5 37.7-35.6c17 5.8 53.5 14.1 67.5 3.9c9.8-7.6 2.9-19.9.2-28.5c12.7 4.7 26.8 9.2 37.9 10.8c19.1.6 37.8 2 19.6-18.3l-12.7-13.2c13.6-1.5 33-3.4 42.6-9.5c4.9-3 2-8.5-.4-11.1c-2.7-2.9-7.8-6.1-14-8.5c-13.2-3.8-26.3-7-39.2-5"/></g>',
    "antlers":
      '<g transform="translate(21.56 -12.06) scale(2.3704)" style="color:#8a5a2b"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m12 20.5l-3.25-6L5.5 10l-2-6m5.25 10.5l1-5.5M5.5 10l1.75-5.5m4.75 16l3.25-6L18.5 10l2-6m-5.25 10.5l-1-5.5m4.25 1l-1.75-5.5"/></g>',
    "elf":
      '<g transform="translate(26.34 -7.66) scale(0.0924)" style="color:#1f8f4d"><path fill="currentColor" d="M281.49 19.312c-25.16.153-60.41 33.046-86.097 68.937a143 143 0 0 1 11.492 10.948c9.436 10.03 18.148 21.76 26.144 34.612c11.52-18.005 23.463-33.81 35.724-46.87c19.07-20.313 39.165-34.398 60.04-38.75c-12.726-17.32-28.263-28.186-47.304-28.878zm62.834 45.406q-1.244.006-2.506.04l-.062.003l-.063.003c-18.105.263-38.738 12.047-59.816 34.498c-21.08 22.452-42.23 55.034-61.672 94.063c-28.845 57.905-53.972 129.98-71.225 204.586c5.495 10.445 12.004 20.354 20.075 29.96c4.482-18.25 14.135-38.246 32.02-51.773l11.165-8.445l3.05 13.664c1.618 7.257 7.71 21.177 15.42 34.185c5.756 9.713 12.564 19.186 18.634 25.864c13.73-16.182 20.832-43.925 28.193-62.412l4.42-11.097l9.45 7.308c10.392 8.04 19.526 19.733 26.765 31.813c3.71 6.193 6.887 12.395 9.336 18.402c12.077-14.887 20.38-32.92 27.04-51.215c-5.102-12.048-10.1-24.147-14.43-36.09c-6.996-19.307-12.32-38.26-13.337-56.4c-1.015-18.14 2.522-35.792 13.533-50.525c7.97-10.666 18.658-17.79 30.794-17.98c12.137-.187 23.963 6.146 35.348 17.265c18.01 17.59 36.405 48.284 55.545 94.338c1.338-54.69-3.184-113.508-17.436-161.142c-8.99-30.052-21.805-55.49-38.615-72.785c-16.285-16.753-35.92-26.245-61.626-26.125zm-205.11 18.18c-4.463.04-8.997.646-13.614 1.85c-47.61 12.428-68.494 50.477-77.536 97.667c-4.09 21.355-5.4 44.255-5.253 66.65q2.336.055 4.602.368c1.754-6.153 3.62-12.048 5.688-17.498c4.876-12.862 10.612-23.867 19.453-31.336c8.84-7.47 21.574-9.996 34.144-5.492c26.76 9.59 40.14 35.794 45.24 66.176c2.492 14.844 3.214 31.024 2.723 47.744c14.29-44.75 31.076-86.877 49.434-123.73c5.95-11.945 12.066-23.322 18.32-34.076c-8.792-15.234-18.415-28.824-28.64-39.692c-15.944-16.95-32.47-27.154-50.124-28.486q-2.206-.166-4.437-.146zm232.173 148.27c-5.544.085-10.803 2.923-16.655 10.753a49 49 0 0 0-3.164 4.817c7.204 9.21 14.374 19.512 21.377 30.682a40.5 40.5 0 0 1 12.393-2.665c-1.107-12.588-2.46-26.452-4.14-40.98c-3.758-1.902-7.04-2.65-9.81-2.608zm-329.56 35.87c-12.81 0-23 10.19-23 23s10.19 23 23 23c12.808 0 23-10.19 23-23s-10.192-23-23-23m345.75 25.652c-12.808 0-23 10.19-23 23s10.192 23 23 23c12.81 0 23-10.19 23-23s-10.19-23-23-23m82.597 56.465c-12.81 0-23 10.19-23 23s10.19 23 23 23s23-10.19 23-23s-10.19-23-23-23m-99.31 32.643c-8.713 23.945-20.526 48.82-41.428 67.93l-12.512 11.437l-2.465-16.77c-.916-6.226-5.35-17.525-11.728-28.167c-3.786-6.32-8.287-12.394-12.898-17.62c-6.213 19.202-14.643 45.832-34.68 62.348l-5.763 4.75l-5.73-4.787c-10.268-8.58-20.073-22.133-28.435-36.24c-5.068-8.55-9.358-17.036-12.623-24.948c-11.832 14.45-17.72 34.36-18.62 48.398l-1.246 19.457l-14-13.568c-18.337-17.774-30.744-36.71-40.152-56.956l-11.453 48.67c-.337 5.734-.657 12.613-.34 18.48c.332 6.097 2.332 10.952 1.98 10.55c4.148 4.767 20.086 11.37 42.304 14.553c22.218 3.185 50.507 4.065 80.176 2.844c59.338-2.44 124.766-13.612 159.164-29.15c4.968-2.245 13.87-15.99.5-35.91l-.014-.02z"/></g>',
    "crown":
      '<g transform="translate(26.34 -8.52) scale(0.0922)" style="color:#f2c94c"><path fill="currentColor" d="m408.256 119.46l-37.7 52.165l19.57 44.426l34.8-37.214l-16.67-59.375zm86.074 12.513L384.44 249.498L334.01 135.02l-75.162 132.947l-86.948-131.78l-33.334 114.122L17.922 132.83l39.3 127.6c1.945-.348 3.94-.54 5.98-.54c18.812 0 34.26 15.452 34.26 34.262c0 13.823-8.346 25.822-20.235 31.22l5.337 17.33c12.425 25.466 71.863 45.152 176.582 47.206c110.805 2.174 178.12-17.54 189.854-47.207h-.002l4.357-20.26c-16.836-2.114-30.02-16.612-30.02-33.986c0-18.81 15.45-34.262 34.263-34.262c3.513 0 6.91.54 10.11 1.54l26.622-123.762zm-391.77 2.04l1.22 56.337l25.56 24.89l9.592-32.842l-36.37-48.386zm150.585 2.91l-24.483 51.36l28.955 43.885l24.922-44.08l-29.395-51.166zm204.453 135.962c-8.712 0-15.575 6.862-15.575 15.572s6.863 15.574 15.575 15.574s15.572-6.863 15.572-15.573s-6.86-15.572-15.572-15.572zM63.2 278.58c-8.71 0-15.573 6.864-15.573 15.574s6.862 15.573 15.574 15.573s15.573-6.862 15.573-15.573s-6.86-15.574-15.572-15.574zm130.33 17.842c18.812 0 34.26 15.45 34.26 34.262c0 18.81-15.448 34.26-34.26 34.26c-18.813 0-34.262-15.45-34.262-34.26s15.45-34.262 34.26-34.262zm131.234 0c18.812 0 34.26 15.45 34.26 34.262c0 18.81-15.448 34.26-34.26 34.26c-18.813 0-34.262-15.45-34.262-34.26s15.45-34.262 34.262-34.262m-131.235 18.69c-8.713 0-15.573 6.86-15.573 15.572c0 8.71 6.86 15.574 15.572 15.574c8.71 0 15.572-6.864 15.572-15.574s-6.86-15.573-15.573-15.573zm131.234 0c-8.712 0-15.573 6.86-15.573 15.572c0 8.71 6.862 15.574 15.574 15.574s15.574-6.864 15.574-15.574s-6.862-15.573-15.574-15.573z"/></g>',
    "halo":
      '<g transform="translate(27.74 -12.26) scale(1.8551)" style="color:#ffd75e"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2S2 6.477 2 12s4.477 10 10 10"/></g>',
    "tophat":
      '<g transform="translate(28.00 -9.00) scale(1.2222)" style="color:#22252c"><path fill="#31373d" d="M30.198 27.385L32 3.816a3 3 0 0 0-.021-.373c.003-.033.021-.075.021-.11C32 1.529 25.731.066 18 .066c-7.732 0-14 1.462-14 3.267c0 .035.017.068.022.102Q4.001 3.599 4 3.8l1.802 23.585C2.298 28.295 0 29.576 0 31c0 2.762 8.611 5 18 5s18-2.238 18-5c0-1.424-2.298-2.705-5.802-3.615"/><path fill="#66757f" d="M17.536 6.595c-4.89 0-8.602-.896-10.852-1.646a1 1 0 1 1 .632-1.898c2.889.963 10.762 2.891 21.421-.016a1 1 0 1 1 .525 1.93c-4.406 1.202-8.347 1.63-11.726 1.63"/><path fill="#744eaa" d="m30.198 27.385l.446-5.829c-7.705 2.157-17.585 2.207-25.316-.377l.393 5.142c.069.304.113.65.113 1.076c0 1.75 1.289 2.828 2.771 3.396c4.458 1.708 13.958 1.646 18.807.149c1.467-.453 2.776-1.733 2.776-3.191c0-.119.015-.241.024-.361z"/></g>',
    "party":
      '<g transform="translate(20.31 -15.13) scale(0.1127)" style="color:#7c5cff"><path fill="currentColor" d="M233 25.93L153.2 220.3l25.3 4.6l25.2-23.9l4.6 34.5l30.5 16.6l-31.3 15l-6.3 34.1l-24-25.1l-34.4 4.5l16.5-30.6l-9.8-20.6l-62.33 151.7c-2.47 12.6.28 22 7.44 30.9c7.29 9 19.69 17 35.89 23.2q10.8 4.2 23.4 7.2l3.1-9.9l-24.4-32.6l40.7-.6l23.5-33.2l13.2 38.5l38.9 12.1l-32.7 24.4l.1 10.1c13.2.8 26.7 1 40.2.6c46.6-1.3 93.1-9.2 124.6-21.6c15.8-6.2 27.7-13.6 33.9-20.7s7.6-12.5 4.5-20.5L301.3 158.8l-4.5-.2l-21.8 27l-9.1-33.5l-32.5-12.4l29.1-19l1.7-34.09zm74.7 247.97l25.5 31.8l40.7-1.8l-22.4 34l14.3 38.1l-39.3-10.7l-31.8 25.4l-1.9-40.7l-34-22.4l38.1-14.4zm129 133.6c-1.8 5-4.5 9.7-8.1 13.8c-1.9 2.2-4.1 4.3-6.5 6.3c.3 4.5-.1 8.5-1.1 12c-2.7 10.2-9.7 17.5-21.8 23.1c-24.2 11.2-67.6 12.5-114 5.9c-.5-.1-1-.2-1.5-.2c-8.8.7-17.8 1.1-26.7 1.4c-19.5.5-39.1 0-57.9-1.8c27 8 55.7 14.4 83.6 18.4c48.1 6.8 93.4 6.9 124.1-7.4c15.4-7.1 27.3-18.7 31.6-34.7c2.9-10.9 2.3-23.1-1.7-36.8"/></g>',
    "scarf":
      '<g transform="translate(18.10 54.65) scale(1.7383)" style="color:#d92b2b"><path fill="#a0041e" d="M13 2c-1 1-2.576 5.03-3 8c-1 7-1 18-1 18s2 1 4 1s1 1 6 1c0 0-1.89-22.92 1-27c1.77-2.499-6-2-7-1"/><path fill="#dd2e44" d="M10.409 5.73C8.143 7.036 7.424 9.03 7 12c-1 7-1 18-1 18s2 1 4 1s1 1 6 1c0 0-2-23 1-27s-5.366.024-6.591.73"/><path fill="#a0041e" d="M13.483 4.274s-2.649 1.212-3.074 1.456c-1.423.82-2.235 1.913-2.748 3.347c1.884.775 5.204 1.09 7.98 1.188c.01-.096 1.588-1.099 1.588-1.099l.001-4.493z"/><path fill="#dd2e44" d="M28.982 1.641C28.075-1.118 22.63.722 19 .722c-3.692 0-9.016-1.84-9.939.92c-.923 2.759-4.615 5.518.923 6.438S19 9 19 9s3.63 0 9.075-.92s1.815-3.679.907-6.439"/><path fill="#a0041e" d="M26.385.866c-.923 0-3.693.751-7.385.751S12.538.866 11.615.866S12.538 2.638 19 2.638S27.308.866 26.385.866"/><path fill="#dd2e44" d="M6.257 34.718a.5.5 0 0 1-.497-.452c-.058-.595-.072-2.676.234-3.841a.499.499 0 1 1 .966.254c-.273 1.04-.25 3.03-.206 3.491a.5.5 0 0 1-.45.546zm1.569.382a.5.5 0 0 1-.497-.452c-.057-.584-.066-2.515.246-3.829a.495.495 0 0 1 .602-.371a.5.5 0 0 1 .371.601c-.276 1.166-.272 3.002-.224 3.503a.5.5 0 0 1-.45.546zm1.683.348a.5.5 0 0 1-.497-.452c-.044-.453-.099-2.601.226-3.977a.496.496 0 0 1 .602-.372a.5.5 0 0 1 .372.601c-.276 1.171-.25 3.176-.204 3.652a.5.5 0 0 1-.45.546zm1.857.169a.5.5 0 0 1-.5-.5c0-.309-.007-.587-.013-.851c-.022-.911-.042-1.697.242-2.928a.5.5 0 1 1 .975.225c-.256 1.107-.239 1.801-.217 2.679c.007.271.014.558.014.875a.5.5 0 0 1-.501.5m1.873.371a.5.5 0 0 1-.497-.452c-.054-.56-.014-2.362.214-3.625a.5.5 0 0 1 .984.178c-.223 1.234-.244 2.93-.204 3.351a.5.5 0 0 1-.45.546zm2.209-.094a.5.5 0 0 1-.497-.452c-.034-.349-.021-1.142-.007-2.06c.008-.502.016-1.022.016-1.477a.5.5 0 0 1 1 0c0 .459-.008.984-.016 1.492c-.013.813-.026 1.655.002 1.948a.5.5 0 0 1-.45.546z"/><path fill="#a0041e" d="M18.599 34.338a.5.5 0 0 1-.497-.452a51 51 0 0 1-.143-3.535a.5.5 0 0 1 1 0c0 1.225.091 2.947.138 3.439a.5.5 0 0 1-.45.546zm-1.645-.094a.5.5 0 0 1-.497-.452a51 51 0 0 1-.143-3.536a.5.5 0 0 1 1 0c0 1.226.091 2.948.138 3.44a.5.5 0 0 1-.45.546z"/></g>',
    "frame":
      '<g transform="translate(-7.28 -7.28) scale(4.7732)" style="color:#f2c94c"><path fill="currentColor" d="M6.73 8.983c.295 1.021.22 1.757-.1 2.752c.915.738 1.313 1.473 1.588 2.598c.754.159 1.407.452 1.995.958c.449.385.85.825 1.093 1.371c.728 1.642.047 3.815-1.59 4.622c-.264.131-.548.248-.849.207a1.01 1.01 0 0 1-.805-1.338c.178-.48.469-.478.846-.705c.242-.146.373-.352.512-.589c-1.48.727-2.878.527-4.133-.55c-.444-.381-1.105-.984-1.029-1.627c.024-.198.109-.34.208-.506c-.477-.19-.9-.43-1.267-.798a3.9 3.9 0 0 1-.681-.947c-.269-.516-.714-1.728-.456-2.327c.11-.254.293-.386.522-.522c-.353-.466-.627-.931-.746-1.51c-.187-.909.004-1.894.395-2.725c.129-.275.266-.547.533-.711c.242-.148.475-.152.747-.126c-.021-.374-.046-.479.008-.857c.169-1.196 1.01-2.198 2.013-2.82c.33-.205.667-.379 1.063-.275c.454.119.781.574 1.045.934C9.09 5.471 8.655 7.534 6.73 8.983M20.487 6.51c.272-.026.505-.022.747.126c.267.164.404.436.533.711c.391.831.583 1.816.395 2.725c-.119.579-.393 1.044-.746 1.51c.229.136.412.268.522.522c.258.599-.187 1.811-.456 2.327c-.18.346-.405.67-.681.947c-.367.368-.79.608-1.267.798c.099.166.184.308.208.506c.076.643-.585 1.246-1.029 1.627c-1.255 1.077-2.653 1.277-4.133.55c.139.237.27.443.512.589c.377.227.668.225.846.705a1.01 1.01 0 0 1-.805 1.338c-.301.041-.585-.076-.849-.207c-1.637-.807-2.318-2.98-1.59-4.622c.243-.546.644-.986 1.093-1.371c.588-.506 1.241-.799 1.995-.958c.275-1.125.674-1.86 1.588-2.598c-.32-.995-.395-1.731-.1-2.752c-1.925-1.449-2.36-3.512-.912-5.491c.264-.36.591-.815 1.045-.934c.396-.104.733.07 1.063.275c1.003.622 1.844 1.624 2.013 2.82c.054.378.029.483.008.857"/></g>',
  };

  /* ── Textes du module (une entrée par langue du site) ───────────────────
     Le calendrier est autonome : ses libellés et ceux de ses 25 récompenses
     vivent ici plutôt que dans les fichiers de /locales, qu'il faudrait sinon
     compléter à chaque nouvelle case. Les clés sont identiques d'une langue à
     l'autre ; une langue absente retombe sur le français. */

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
      settingsHint: 'Débloqués au calendrier de l’avent et enregistrés sur votre compte.',
      profileTitle: 'Cosmétiques de Noël',
      profileHint: 'Débloqués au calendrier de l’avent et enregistrés sur votre compte.',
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
      settingsHint: 'Unlocked in the advent calendar and saved to your account.',
      profileTitle: 'Christmas cosmetics',
      profileHint: 'Unlocked in the advent calendar and saved to your account.',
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
    },
    es: {
      nav: 'Calendario de Adviento',
      title: 'Calendario de Adviento',
      subtitle: 'Una casilla por día, del 1 al 25 de diciembre. Cada casilla desbloquea un efecto, un color o un cosmético para todo el año.',
      progress: '{n} / 25 casillas abiertas',
      day: 'Día {n}',
      tileOpen: 'Por abrir',
      tileOpened: 'Abierta',
      tileLocked: 'Cerrada',
      lockedNote: 'Esta casilla se abre el {day} de diciembre.',
      claimedNote: '¡Casilla del {day} de diciembre abierta!',
      settingsTitle: 'Efectos navideños',
      settingsHint: 'Desbloqueados en el calendario de Adviento. Se guardan en este dispositivo.',
      profileTitle: 'Cosméticos navideños',
      profileHint: 'Desbloqueados en el calendario de Adviento y aplicados en este dispositivo.',
      cosmeticNone: 'Ninguno',
      badgeTitle: 'Insignia',
      badgeNone: 'Sin insignia',
      actionEffectOn: 'Activar',
      actionEffectOff: 'Desactivar',
      actionWear: 'Poner',
      actionRemove: 'Quitar',
      actionAccent: 'Aplicar',
      accentActive: 'Acento activo',
      accentNeedsMaterial: 'Los colores de acento se aplican al tema Material (botón Ajustes).',
      effect: 'Efecto',
      cosmetic: 'Cosmético',
      accent: 'Color',
      badge: 'Insignia',
      close: 'Cerrar'
    },
    de: {
      nav: 'Adventskalender',
      title: 'Adventskalender',
      subtitle: 'Jeden Tag ein Türchen, vom 1. bis 25. Dezember. Jedes Türchen schaltet einen Effekt, eine Farbe oder ein Kosmetik-Item für das ganze Jahr frei.',
      progress: '{n} / 25 Türchen geöffnet',
      day: 'Tag {n}',
      tileOpen: 'Zu öffnen',
      tileOpened: 'Geöffnet',
      tileLocked: 'Geschlossen',
      lockedNote: 'Dieses Türchen öffnet sich am {day}. Dezember.',
      claimedNote: 'Türchen vom {day}. Dezember geöffnet!',
      settingsTitle: 'Weihnachtseffekte',
      settingsHint: 'Im Adventskalender freigeschaltet. Wird auf diesem Gerät gespeichert.',
      profileTitle: 'Weihnachts-Kosmetik',
      profileHint: 'Im Adventskalender freigeschaltet und auf diesem Gerät angewendet.',
      cosmeticNone: 'Keins',
      badgeTitle: 'Abzeichen',
      badgeNone: 'Kein Abzeichen',
      actionEffectOn: 'Aktivieren',
      actionEffectOff: 'Deaktivieren',
      actionWear: 'Anlegen',
      actionRemove: 'Entfernen',
      actionAccent: 'Anwenden',
      accentActive: 'Akzent aktiv',
      accentNeedsMaterial: 'Akzentfarben gelten für das Material-Theme (Einstellungen-Button).',
      effect: 'Effekt',
      cosmetic: 'Kosmetik',
      accent: 'Farbe',
      badge: 'Abzeichen',
      close: 'Schließen'
    },
    pt: {
      nav: 'Calendário do Advento',
      title: 'Calendário do Advento',
      subtitle: 'Uma caixa por dia, de 1 a 25 de dezembro. Cada caixa desbloqueia um efeito, uma cor ou um cosmético para o ano todo.',
      progress: '{n} / 25 caixas abertas',
      day: 'Dia {n}',
      tileOpen: 'Para abrir',
      tileOpened: 'Aberta',
      tileLocked: 'Fechada',
      lockedNote: 'Esta caixa abre em {day} de dezembro.',
      claimedNote: 'Caixa de {day} de dezembro aberta!',
      settingsTitle: 'Efeitos de Natal',
      settingsHint: 'Desbloqueados no calendário do Advento. Salvos neste dispositivo.',
      profileTitle: 'Cosméticos de Natal',
      profileHint: 'Desbloqueados no calendário do Advento e aplicados neste dispositivo.',
      cosmeticNone: 'Nenhum',
      badgeTitle: 'Selo',
      badgeNone: 'Sem selo',
      actionEffectOn: 'Ativar',
      actionEffectOff: 'Desativar',
      actionWear: 'Usar',
      actionRemove: 'Remover',
      actionAccent: 'Aplicar',
      accentActive: 'Destaque ativo',
      accentNeedsMaterial: 'As cores de destaque aplicam-se ao tema Material (botão Configurações).',
      effect: 'Efeito',
      cosmetic: 'Cosmético',
      accent: 'Cor',
      badge: 'Selo',
      close: 'Fechar'
    },
    nl: {
      nav: 'Adventskalender',
      title: 'Adventskalender',
      subtitle: 'Elke dag een vakje, van 1 tot 25 december. Elk vakje ontgrendelt een effect, een kleur of een cosmeticum voor het hele jaar.',
      progress: '{n} / 25 vakjes geopend',
      day: 'Dag {n}',
      tileOpen: 'Te openen',
      tileOpened: 'Geopend',
      tileLocked: 'Gesloten',
      lockedNote: 'Dit vakje opent op {day} december.',
      claimedNote: 'Vakje van {day} december geopend!',
      settingsTitle: 'Kerst-effecten',
      settingsHint: 'Ontgrendeld in de adventskalender. Opgeslagen op dit apparaat.',
      profileTitle: 'Kerst-cosmetica',
      profileHint: 'Ontgrendeld in de adventskalender en toegepast op dit apparaat.',
      cosmeticNone: 'Geen',
      badgeTitle: 'Badge',
      badgeNone: 'Geen badge',
      actionEffectOn: 'Aanzetten',
      actionEffectOff: 'Uitzetten',
      actionWear: 'Dragen',
      actionRemove: 'Verwijderen',
      actionAccent: 'Toepassen',
      accentActive: 'Accent actief',
      accentNeedsMaterial: 'Accentkleuren gelden voor het Material-thema (knop Instellingen).',
      effect: 'Effect',
      cosmetic: 'Cosmeticum',
      accent: 'Kleur',
      badge: 'Badge',
      close: 'Sluiten'
    },
    ru: {
      nav: 'Адвент-календарь',
      title: 'Адвент-календарь',
      subtitle: 'По одному окошку в день, с 1 по 25 декабря. Каждое открывает эффект, цвет или косметику на весь год.',
      progress: 'Открыто {n} из 25 окошек',
      day: 'День {n}',
      tileOpen: 'Открыть',
      tileOpened: 'Открыто',
      tileLocked: 'Закрыто',
      lockedNote: 'Это окошко откроется {day} декабря.',
      claimedNote: 'Окошко за {day} декабря открыто!',
      settingsTitle: 'Новогодние эффекты',
      settingsHint: 'Открываются в адвент-календаре. Сохраняются на этом устройстве.',
      profileTitle: 'Новогодняя косметика',
      profileHint: 'Открывается в адвент-календаре и применяется на этом устройстве.',
      cosmeticNone: 'Нет',
      badgeTitle: 'Значок',
      badgeNone: 'Без значка',
      actionEffectOn: 'Включить',
      actionEffectOff: 'Выключить',
      actionWear: 'Надеть',
      actionRemove: 'Снять',
      actionAccent: 'Применить',
      accentActive: 'Акцент включён',
      accentNeedsMaterial: 'Цвета акцента применяются в теме Material (кнопка «Настройки»).',
      effect: 'Эффект',
      cosmetic: 'Косметика',
      accent: 'Цвет',
      badge: 'Значок',
      close: 'Закрыть'
    },
    uk: {
      nav: 'Адвент-календар',
      title: 'Адвент-календар',
      subtitle: 'По одному віконцю щодня, з 1 по 25 грудня. Кожне відкриває ефект, колір або косметику на цілий рік.',
      progress: 'Відкрито {n} з 25 віконець',
      day: 'День {n}',
      tileOpen: 'Відкрити',
      tileOpened: 'Відкрито',
      tileLocked: 'Зачинено',
      lockedNote: 'Це віконце відкриється {day} грудня.',
      claimedNote: 'Віконце за {day} грудня відкрито!',
      settingsTitle: 'Різдвяні ефекти',
      settingsHint: 'Відкриваються в адвент-календарі. Зберігаються на цьому пристрої.',
      profileTitle: 'Різдвяна косметика',
      profileHint: 'Відкривається в адвент-календарі й застосовується на цьому пристрої.',
      cosmeticNone: 'Немає',
      badgeTitle: 'Значок',
      badgeNone: 'Без значка',
      actionEffectOn: 'Увімкнути',
      actionEffectOff: 'Вимкнути',
      actionWear: 'Вдягнути',
      actionRemove: 'Зняти',
      actionAccent: 'Застосувати',
      accentActive: 'Акцент увімкнено',
      accentNeedsMaterial: 'Кольори акценту застосовуються в темі Material (кнопка «Налаштування»).',
      effect: 'Ефект',
      cosmetic: 'Косметика',
      accent: 'Колір',
      badge: 'Значок',
      close: 'Закрити'
    },
    tr: {
      nav: 'Yılbaşı takvimi',
      title: 'Yılbaşı takvimi',
      subtitle: '1–25 Aralık arasında her gün bir kutu. Her kutu, yıl boyunca kalacak bir efekt, renk veya süs açıyor.',
      progress: '{n} / 25 kutu açıldı',
      day: '{n}. gün',
      tileOpen: 'Açılacak',
      tileOpened: 'Açıldı',
      tileLocked: 'Kapalı',
      lockedNote: 'Bu kutu {day} Aralık’ta açılır.',
      claimedNote: '{day} Aralık kutusu açıldı!',
      settingsTitle: 'Yılbaşı efektleri',
      settingsHint: 'Yılbaşı takviminde açılır. Bu cihazda saklanır.',
      profileTitle: 'Yılbaşı süsleri',
      profileHint: 'Yılbaşı takviminde açılır ve bu cihazda uygulanır.',
      cosmeticNone: 'Yok',
      badgeTitle: 'Rozet',
      badgeNone: 'Rozetsiz',
      actionEffectOn: 'Aç',
      actionEffectOff: 'Kapat',
      actionWear: 'Tak',
      actionRemove: 'Çıkar',
      actionAccent: 'Uygula',
      accentActive: 'Vurgu aktif',
      accentNeedsMaterial: 'Vurgu renkleri Material temasında geçerlidir (Ayarlar düğmesi).',
      effect: 'Efekt',
      cosmetic: 'Süs',
      accent: 'Renk',
      badge: 'Rozet',
      close: 'Kapat'
    },
    id: {
      nav: 'Kalender Natal',
      title: 'Kalender Natal',
      subtitle: 'Satu kotak per hari, dari 1 hingga 25 Desember. Setiap kotak membuka efek, warna, atau kosmetik yang tersimpan sepanjang tahun.',
      progress: '{n} / 25 kotak dibuka',
      day: 'Hari {n}',
      tileOpen: 'Belum dibuka',
      tileOpened: 'Sudah dibuka',
      tileLocked: 'Terkunci',
      lockedNote: 'Kotak ini terbuka pada {day} Desember.',
      claimedNote: 'Kotak tanggal {day} Desember terbuka!',
      settingsTitle: 'Efek Natal',
      settingsHint: 'Dibuka di kalender Natal. Disimpan di perangkat ini.',
      profileTitle: 'Kosmetik Natal',
      profileHint: 'Dibuka di kalender Natal dan diterapkan di perangkat ini.',
      cosmeticNone: 'Tidak ada',
      badgeTitle: 'Lencana',
      badgeNone: 'Tanpa lencana',
      actionEffectOn: 'Aktifkan',
      actionEffectOff: 'Matikan',
      actionWear: 'Pakai',
      actionRemove: 'Lepas',
      actionAccent: 'Terapkan',
      accentActive: 'Aksen aktif',
      accentNeedsMaterial: 'Warna aksen berlaku pada tema Material (tombol Pengaturan).',
      effect: 'Efek',
      cosmetic: 'Kosmetik',
      accent: 'Warna',
      badge: 'Lencana',
      close: 'Tutup'
    },
    zh: {
      nav: '圣诞日历',
      title: '圣诞日历',
      subtitle: '12月1日至25日每天一个格子。每个格子解锁一个效果、一种颜色或一件装饰，可保留一整年。',
      progress: '已打开 {n} / 25 个格子',
      day: '第 {n} 天',
      tileOpen: '待打开',
      tileOpened: '已打开',
      tileLocked: '未解锁',
      lockedNote: '这个格子将在12月{day}日打开。',
      claimedNote: '12月{day}日的格子已打开！',
      settingsTitle: '圣诞效果',
      settingsHint: '在圣诞日历中解锁。保存在本设备上。',
      profileTitle: '圣诞装饰',
      profileHint: '在圣诞日历中解锁，并应用在本设备上。',
      cosmeticNone: '无',
      badgeTitle: '徽章',
      badgeNone: '无徽章',
      actionEffectOn: '开启',
      actionEffectOff: '关闭',
      actionWear: '佩戴',
      actionRemove: '取下',
      actionAccent: '应用',
      accentActive: '强调色已启用',
      accentNeedsMaterial: '强调色适用于 Material 主题（设置按钮）。',
      effect: '效果',
      cosmetic: '装饰',
      accent: '颜色',
      badge: '徽章',
      close: '关闭'
    },
    ja: {
      nav: 'アドベントカレンダー',
      title: 'アドベントカレンダー',
      subtitle: '12月1日から25日まで1日1つずつ。開けるとエフェクト、カラー、コスメが手に入り、一年中使えます。',
      progress: '{n} / 25 個開けました',
      day: '{n}日目',
      tileOpen: '開けられます',
      tileOpened: '開けました',
      tileLocked: 'ロック中',
      lockedNote: 'このボックスは12月{day}日に開けられます。',
      claimedNote: '12月{day}日のボックスを開けました！',
      settingsTitle: 'クリスマスエフェクト',
      settingsHint: 'アドベントカレンダーで解除。この端末に保存されます。',
      profileTitle: 'クリスマスコスメ',
      profileHint: 'アドベントカレンダーで解除され、この端末に適用されます。',
      cosmeticNone: 'なし',
      badgeTitle: 'バッジ',
      badgeNone: 'バッジなし',
      actionEffectOn: 'オンにする',
      actionEffectOff: 'オフにする',
      actionWear: 'つける',
      actionRemove: '外す',
      actionAccent: '適用',
      accentActive: 'アクセント有効',
      accentNeedsMaterial: 'アクセントカラーは Material テーマ（設定ボタン）に適用されます。',
      effect: 'エフェクト',
      cosmetic: 'コスメ',
      accent: 'カラー',
      badge: 'バッジ',
      close: '閉じる'
    },
    ko: {
      nav: '어드벤트 달력',
      title: '어드벤트 달력',
      subtitle: '12월 1일부터 25일까지 하루에 하나씩. 칸을 열면 효과, 색상, 꾸미기 아이템이 해제되어 1년 내내 사용할 수 있습니다.',
      progress: '{n} / 25칸 열림',
      day: '{n}일',
      tileOpen: '열 수 있음',
      tileOpened: '열림',
      tileLocked: '잠김',
      lockedNote: '이 칸은 12월 {day}일에 열립니다.',
      claimedNote: '12월 {day}일 칸을 열었습니다!',
      settingsTitle: '크리스마스 효과',
      settingsHint: '어드벤트 달력에서 해제됩니다. 이 기기에 저장됩니다.',
      profileTitle: '크리스마스 꾸미기',
      profileHint: '어드벤트 달력에서 해제되어 이 기기에 적용됩니다.',
      cosmeticNone: '없음',
      badgeTitle: '배지',
      badgeNone: '배지 없음',
      actionEffectOn: '켜기',
      actionEffectOff: '끄기',
      actionWear: '착용',
      actionRemove: '벗기',
      actionAccent: '적용',
      accentActive: '강조 색 사용 중',
      accentNeedsMaterial: '강조 색은 Material 테마(설정 버튼)에 적용됩니다.',
      effect: '효과',
      cosmetic: '꾸미기',
      accent: '색상',
      badge: '배지',
      close: '닫기'
    },
    hi: {
      nav: 'क्रिसमस कैलेंडर',
      title: 'क्रिसमस कैलेंडर',
      subtitle: '1 से 25 दिसंबर तक हर दिन एक खाना। हर खाने से एक इफ़ेक्ट, रंग या कॉस्मेटिक खुलता है जो पूरे साल रहता है।',
      progress: '{n} / 25 खाने खुले',
      day: 'दिन {n}',
      tileOpen: 'खोलना बाकी',
      tileOpened: 'खुला',
      tileLocked: 'बंद',
      lockedNote: 'यह खाना {day} दिसंबर को खुलेगा।',
      claimedNote: '{day} दिसंबर का खाना खुल गया!',
      settingsTitle: 'क्रिसमस इफ़ेक्ट',
      settingsHint: 'क्रिसमस कैलेंडर में अनलॉक होते हैं। इस डिवाइस पर सेव रहते हैं।',
      profileTitle: 'क्रिसमस कॉस्मेटिक',
      profileHint: 'क्रिसमस कैलेंडर में अनलॉक होकर इस डिवाइस पर लागू होते हैं।',
      cosmeticNone: 'कोई नहीं',
      badgeTitle: 'बैज',
      badgeNone: 'बिना बैज',
      actionEffectOn: 'चालू करें',
      actionEffectOff: 'बंद करें',
      actionWear: 'पहनें',
      actionRemove: 'हटाएँ',
      actionAccent: 'लागू करें',
      accentActive: 'एक्सेंट चालू',
      accentNeedsMaterial: 'एक्सेंट रंग Material थीम (सेटिंग्स बटन) पर लागू होते हैं।',
      effect: 'इफ़ेक्ट',
      cosmetic: 'कॉस्मेटिक',
      accent: 'रंग',
      badge: 'बैज',
      close: 'बंद करें'
    },
    bn: {
      nav: 'ক্রিসমাস ক্যালেন্ডার',
      title: 'ক্রিসমাস ক্যালেন্ডার',
      subtitle: '১ থেকে ২৫ ডিসেম্বর পর্যন্ত প্রতিদিন একটি ঘর। প্রতিটি ঘর খুললে একটি ইফেক্ট, রং বা কসমেটিক পাওয়া যায়, যা সারা বছর থাকে।',
      progress: '{n} / ২৫টি ঘর খোলা',
      day: '{n}তম দিন',
      tileOpen: 'খোলা বাকি',
      tileOpened: 'খোলা',
      tileLocked: 'বন্ধ',
      lockedNote: 'এই ঘরটি {day} ডিসেম্বর খুলবে।',
      claimedNote: '{day} ডিসেম্বরের ঘর খোলা হয়েছে!',
      settingsTitle: 'ক্রিসমাস ইফেক্ট',
      settingsHint: 'ক্রিসমাস ক্যালেন্ডারে আনলক হয়। এই ডিভাইসে সংরক্ষিত থাকে।',
      profileTitle: 'ক্রিসমাস কসমেটিক',
      profileHint: 'ক্রিসমাস ক্যালেন্ডারে আনলক হয়ে এই ডিভাইসে প্রয়োগ হয়।',
      cosmeticNone: 'কিছুই না',
      badgeTitle: 'ব্যাজ',
      badgeNone: 'ব্যাজ ছাড়া',
      actionEffectOn: 'চালু করুন',
      actionEffectOff: 'বন্ধ করুন',
      actionWear: 'পরুন',
      actionRemove: 'খুলে ফেলুন',
      actionAccent: 'প্রয়োগ করুন',
      accentActive: 'অ্যাকসেন্ট চালু',
      accentNeedsMaterial: 'অ্যাকসেন্ট রং Material থিমে (সেটিংস বোতাম) প্রযোজ্য।',
      effect: 'ইফেক্ট',
      cosmetic: 'কসমেটিক',
      accent: 'রং',
      badge: 'ব্যাজ',
      close: 'বন্ধ করুন'
    },
    ar: {
      nav: 'تقويم عيد الميلاد',
      title: 'تقويم عيد الميلاد',
      subtitle: 'مربع واحد كل يوم، من 1 إلى 25 ديسمبر. كل مربع يفتح تأثيرًا أو لونًا أو زينة تبقى معك طوال السنة.',
      progress: '{n} / 25 مربعًا مفتوحًا',
      day: 'اليوم {n}',
      tileOpen: 'للفتح',
      tileOpened: 'مفتوح',
      tileLocked: 'مغلق',
      lockedNote: 'يُفتح هذا المربع في {day} ديسمبر.',
      claimedNote: 'تم فتح مربع {day} ديسمبر!',
      settingsTitle: 'تأثيرات عيد الميلاد',
      settingsHint: 'تُفتح في تقويم عيد الميلاد. محفوظة على هذا الجهاز.',
      profileTitle: 'زينة عيد الميلاد',
      profileHint: 'تُفتح في تقويم عيد الميلاد وتُطبَّق على هذا الجهاز.',
      cosmeticNone: 'لا شيء',
      badgeTitle: 'شارة',
      badgeNone: 'بلا شارة',
      actionEffectOn: 'تفعيل',
      actionEffectOff: 'إيقاف',
      actionWear: 'ارتداء',
      actionRemove: 'إزالة',
      actionAccent: 'تطبيق',
      accentActive: 'اللون المميز مفعّل',
      accentNeedsMaterial: 'ألوان التمييز تُطبَّق على سمة Material (زر الإعدادات).',
      effect: 'تأثير',
      cosmetic: 'زينة',
      accent: 'لون',
      badge: 'شارة',
      close: 'إغلاق'
    },
    br: {
      nav: 'Kalendar an Advant',
      title: 'Kalendar an Advant',
      subtitle: 'Ul log bemdez, eus ar 1añ d’ar 25 a viz Kerzu. Pep log a zigor un efed, ul liv pe ur c’hinkladur a bad a-hed ar bloaz.',
      progress: '{n} / 25 log digoret',
      day: 'Devezh {n}',
      tileOpen: 'Da zigeriñ',
      tileOpened: 'Digoret',
      tileLocked: 'Prennet',
      lockedNote: 'Ar log-mañ a zigor d’an {day} a viz Kerzu.',
      claimedNote: 'Log d’an {day} a viz Kerzu digoret !',
      settingsTitle: 'Efedoù Nedeleg',
      settingsHint: 'Dizoloet e-barzh kalendar an Advant. Enrollaet war an drobarzhell-mañ.',
      profileTitle: 'Kinkladoù Nedeleg',
      profileHint: 'Dizoloet e-barzh kalendar an Advant hag implijet war an drobarzhell-mañ.',
      cosmeticNone: 'Hini ebet',
      badgeTitle: 'Badge',
      badgeNone: 'Badge ebet',
      actionEffectOn: 'Enaouiñ',
      actionEffectOff: 'Dizenaouiñ',
      actionWear: 'Dougen',
      actionRemove: 'Lemel',
      actionAccent: 'Implijout',
      accentActive: 'Liv an implijout oberiant',
      accentNeedsMaterial: 'Al livioù implijout a ya gant neuz Material (bouton Arventennoù).',
      effect: 'Efed',
      cosmetic: 'Kinkladur',
      accent: 'Liv',
      badge: 'Badge',
      close: 'Serriñ'
    },
    nrm: {
      nav: 'Calendri d’l’Avant',
      title: 'Calendri d’l’Avant',
      subtitle: 'Eune case par jou, du 1er au 25 déchimbe. Chaqu’case débloque eun effet, eune couleur ou eun cosmétique à garder toute l’année.',
      progress: '{n} / 25 cases ouvertes',
      day: 'Jou {n}',
      tileOpen: 'À ouvri',
      tileOpened: 'Ouverte',
      tileLocked: 'Fermée',
      lockedNote: 'C’te case s’ouvre l’{day} déchimbe.',
      claimedNote: 'Case du {day} déchimbe ouverte !',
      settingsTitle: 'Effets d’Noé',
      settingsHint: 'Débloqués dans l’calendri d’l’Avant. Enregistrés sus c’t’appareil.',
      profileTitle: 'Cosmétiques d’Noé',
      profileHint: 'Débloqués dans l’calendri d’l’Avant et appliqués sus c’t’appareil.',
      cosmeticNone: 'Aucun',
      badgeTitle: 'Badge',
      badgeNone: 'Sans badge',
      actionEffectOn: 'Activer',
      actionEffectOff: 'Désactiver',
      actionWear: 'Porter',
      actionRemove: 'R’tirer',
      actionAccent: 'Appliquer',
      accentActive: 'Accent actif',
      accentNeedsMaterial: 'Les couleurs d’accent s’appliquent au thème Material (bouton Paramètres).',
      effect: 'Effet',
      cosmetic: 'Cosmétique',
      accent: 'Couleur',
      badge: 'Badge',
      close: 'Fermer'
    }
  };

  /* ── Noms et descriptions des 25 récompenses, par langue ────────────────
     Les textes fr / en restent dans ITEMS ci-dessus (littéral le plus lisible
     pour l'auteur) ; cette table apporte les autres langues sous la forme
     [nom, description]. Une langue ou une récompense absente retombe sur le
     français. */

  const ITEM_TEXT = {
    es: {
      'effect-snow': ['Nieve invernal', 'Copos de nieve caen suavemente por todas las páginas del sitio.'],
      'cosmetic-santa': ['Sombrero de Papá Noel', 'Un gorro rojo con pompón blanco sobre tu foto de perfil.'],
      'accent-noel': ['Rojo navideño', 'Un color de acento rojo abeto para el tema Material.'],
      'cosmetic-antlers': ['Cuernos de reno', 'Una cornamenta dorada de reno para tu avatar.'],
      'effect-lights': ['Guirnalda luminosa', 'Una guirnalda brilla en la parte superior de todas las páginas.'],
      'accent-gold': ['Oro festivo', 'Un color de acento oro festivo para el tema Material.'],
      'cosmetic-elf': ['Sombrero de elfo', 'El gorro verde con cascabel de los elfos del taller.'],
      'effect-aurora': ['Aurora boreal', 'Velos de aurora boreal bailan detrás de la página.'],
      'cosmetic-crown': ['Corona de hielo', 'Una corona dorada para reinar sobre el invierno.'],
      'effect-ornaments': ['Regalos flotantes', 'Regalos y bolas de Navidad flotan lentamente hacia arriba.'],
      'accent-ice': ['Azul glacial', 'Un color de acento azul glacial para el tema Material.'],
      'effect-candy': ['Marco de caramelo', 'Un marco a rayas de caramelo alrededor de la ventana.'],
      'cosmetic-halo': ['Aureola dorada', 'Una aureola dorada flotando sobre tu cabeza.'],
      'effect-stars': ['Estrellas titilantes', 'Un cielo de estrellas que titilan sin parar.'],
      'cosmetic-tophat': ['Sombrero de copa', 'Un sombrero de copa negro con cinta roja.'],
      'cosmetic-party': ['Sombrero de fiesta', 'Un sombrero de fiesta de lunares para las grandes ocasiones.'],
      'accent-ginger': ['Pan de jengibre', 'Un color de acento pan de jengibre para el tema Material.'],
      'cosmetic-scarf': ['Bufanda navideña', 'Una bufanda a rayas rojas y blancas alrededor del cuello.'],
      'effect-confetti': ['Confeti', 'Confeti de colores cae sin parar.'],
      'effect-glow': ['Brillo de velas', 'Un brillo cálido de velas en las esquinas de la pantalla.'],
      'badge-elf': ['Insignia Elfo oficial', 'La insignia «Elfo oficial» junto a tu nombre.'],
      'badge-snowman': ['Insignia Muñeco de nieve', 'La insignia «Muñeco de nieve» junto a tu nombre.'],
      'badge-tree': ['Insignia Árbol decorado', 'La insignia «Árbol decorado» junto a tu nombre.'],
      'badge-bell': ['Insignia Campana de Navidad', 'La insignia «Campana de Navidad» junto a tu nombre.'],
      'cosmetic-frame': ['Marco dorado', 'Un marco dorado brillante alrededor de tu foto de perfil. ¡Feliz Navidad!']
    },
    de: {
      'effect-snow': ['Winterschnee', 'Schneeflocken rieseln sanft über jede Seite der Website.'],
      'cosmetic-santa': ['Weihnachtsmannmütze', 'Eine rote Mütze mit weißem Bommel auf deinem Profilbild.'],
      'accent-noel': ['Weihnachtsrot', 'Eine tannenrote Akzentfarbe für das Material-Theme.'],
      'cosmetic-antlers': ['Rentiergeweih', 'Ein goldenes Rentiergeweih für deinen Avatar.'],
      'effect-lights': ['Lichterkette', 'Eine Lichterkette funkelt oben auf jeder Seite.'],
      'accent-gold': ['Festliches Gold', 'Eine festliche goldene Akzentfarbe für das Material-Theme.'],
      'cosmetic-elf': ['Elfenmütze', 'Die grüne Mütze mit Glöckchen der Werkstattelfen.'],
      'effect-aurora': ['Polarlicht', 'Polarlichtschleier tanzen hinter der Seite.'],
      'cosmetic-crown': ['Eiskrone', 'Eine goldene Krone, um über den Winter zu herrschen.'],
      'effect-ornaments': ['Schwebende Geschenke', 'Geschenke und Weihnachtskugeln schweben langsam nach oben.'],
      'accent-ice': ['Eisiges Blau', 'Eine eisig blaue Akzentfarbe für das Material-Theme.'],
      'effect-candy': ['Zuckerstangenrahmen', 'Ein gestreifter Zuckerstangenrahmen um das Fenster.'],
      'cosmetic-halo': ['Goldener Heiligenschein', 'Ein goldener Heiligenschein über deinem Kopf.'],
      'effect-stars': ['Funkelnde Sterne', 'Ein Sternenhimmel, der ohne Pause funkelt.'],
      'cosmetic-tophat': ['Zylinder', 'Ein schwarzer Zylinder mit rotem Band.'],
      'cosmetic-party': ['Partyhut', 'Ein gepunkteter Partyhut für die großen Anlässe.'],
      'accent-ginger': ['Lebkuchen', 'Eine lebkuchenfarbene Akzentfarbe für das Material-Theme.'],
      'cosmetic-scarf': ['Weihnachtsschal', 'Ein rot-weiß gestreifter Schal um den Hals.'],
      'effect-confetti': ['Konfetti', 'Buntes Konfetti rieselt endlos herab.'],
      'effect-glow': ['Kerzenschein', 'Ein warmer Kerzenschein in den Ecken des Bildschirms.'],
      'badge-elf': ['Abzeichen „Offizieller Elf“', 'Das Abzeichen „Offizieller Elf“ neben deinem Namen.'],
      'badge-snowman': ['Schneemann-Abzeichen', 'Das Abzeichen „Schneemann“ neben deinem Namen.'],
      'badge-tree': ['Abzeichen „Geschmückter Baum“', 'Das Abzeichen „Geschmückter Baum“ neben deinem Namen.'],
      'badge-bell': ['Abzeichen „Weihnachtsglocke“', 'Das Abzeichen „Weihnachtsglocke“ neben deinem Namen.'],
      'cosmetic-frame': ['Goldener Rahmen', 'Ein funkelnder goldener Rahmen um dein Profilbild. Frohe Weihnachten!']
    },
    pt: {
      'effect-snow': ['Neve de inverno', 'Flocos de neve caem suavemente em todas as páginas do site.'],
      'cosmetic-santa': ['Chapéu de Papai Noel', 'Um gorro vermelho com pompom branco na sua foto de perfil.'],
      'accent-noel': ['Vermelho de Natal', 'Uma cor de destaque vermelho-abeto para o tema Material.'],
      'cosmetic-antlers': ['Galhadas de rena', 'Galhadas de rena douradas para o seu avatar.'],
      'effect-lights': ['Pisca-pisca', 'Um pisca-pisca brilha no topo de todas as páginas.'],
      'accent-gold': ['Ouro festivo', 'Uma cor de destaque dourado festivo para o tema Material.'],
      'cosmetic-elf': ['Chapéu de duende', 'O gorro verde com guizo dos duendes da oficina.'],
      'effect-aurora': ['Aurora boreal', 'Véus de aurora boreal dançam atrás da página.'],
      'cosmetic-crown': ['Coroa de gelo', 'Uma coroa dourada para reinar sobre o inverno.'],
      'effect-ornaments': ['Presentes flutuantes', 'Presentes e bolas de Natal flutuam lentamente para cima.'],
      'accent-ice': ['Azul glacial', 'Uma cor de destaque azul glacial para o tema Material.'],
      'effect-candy': ['Moldura de bengala doce', 'Uma moldura listrada de bengala doce ao redor da janela.'],
      'cosmetic-halo': ['Auréola dourada', 'Uma auréola dourada flutuando sobre a sua cabeça.'],
      'effect-stars': ['Estrelas cintilantes', 'Um céu de estrelas cintilando sem parar.'],
      'cosmetic-tophat': ['Cartola', 'Uma cartola preta com fita vermelha.'],
      'cosmetic-party': ['Chapéu de festa', 'Um chapéu de festa de bolinhas para as grandes ocasiões.'],
      'accent-ginger': ['Pão de gengibre', 'Uma cor de destaque de pão de gengibre para o tema Material.'],
      'cosmetic-scarf': ['Cachecol de Natal', 'Um cachecol listrado de vermelho e branco ao redor do pescoço.'],
      'effect-confetti': ['Confete', 'Confetes coloridos caem sem fim.'],
      'effect-glow': ['Luz de velas', 'Um brilho quente de velas nos cantos da tela.'],
      'badge-elf': ['Selo Duende oficial', 'O selo «Duende oficial» ao lado do seu nome.'],
      'badge-snowman': ['Selo Boneco de neve', 'O selo «Boneco de neve» ao lado do seu nome.'],
      'badge-tree': ['Selo Árvore decorada', 'O selo «Árvore decorada» ao lado do seu nome.'],
      'badge-bell': ['Selo Sino de Natal', 'O selo «Sino de Natal» ao lado do seu nome.'],
      'cosmetic-frame': ['Moldura dourada', 'Uma moldura dourada cintilante ao redor da sua foto de perfil. Feliz Natal!']
    },
    nl: {
      'effect-snow': ['Wintersneeuw', 'Sneeuwvlokken dwarrelen zachtjes over elke pagina van de site.'],
      'cosmetic-santa': ['Kerstmuts', 'Een rode muts met witte pompon op je profielfoto.'],
      'accent-noel': ['Kerstrood', 'Een kerstrode accentkleur voor het Material-thema.'],
      'cosmetic-antlers': ['Rendiergewei', 'Een gouden rendiergewei voor je avatar.'],
      'effect-lights': ['Slingerverlichting', 'Een lichtslinger fonkelt bovenaan elke pagina.'],
      'accent-gold': ['Feestelijk goud', 'Een feestelijke gouden accentkleur voor het Material-thema.'],
      'cosmetic-elf': ['Elfenmuts', 'De groene muts met belletje van de elfen uit de werkplaats.'],
      'effect-aurora': ['Noorderlicht', 'Noorderlichtgordijnen dansen achter de pagina.'],
      'cosmetic-crown': ['IJskroon', 'Een gouden kroon om over de winter te heersen.'],
      'effect-ornaments': ['Zwevende cadeautjes', 'Cadeautjes en kerstballen zweven langzaam omhoog.'],
      'accent-ice': ['IJzig blauw', 'Een ijzig blauwe accentkleur voor het Material-thema.'],
      'effect-candy': ['Zuurstoklijst', 'Een gestreepte zuurstoklijst rond het venster.'],
      'cosmetic-halo': ['Gouden aureool', 'Een gouden aureool boven je hoofd.'],
      'effect-stars': ['Twinkelende sterren', 'Een sterrenhemel die onophoudelijk twinkelt.'],
      'cosmetic-tophat': ['Hoge hoed', 'Een zwarte hoge hoed met een rood lint.'],
      'cosmetic-party': ['Feesthoedje', 'Een feesthoedje met stippen voor de grote gelegenheden.'],
      'accent-ginger': ['Peperkoek', 'Een peperkoekkleurige accentkleur voor het Material-thema.'],
      'cosmetic-scarf': ['Kerstsjaal', 'Een rood-wit gestreepte sjaal om je nek.'],
      'effect-confetti': ['Confetti', 'Kleurrijke confetti blijft maar vallen.'],
      'effect-glow': ['Kaarsgloed', 'Een warme kaarsgloed in de hoeken van het scherm.'],
      'badge-elf': ['Badge Officiële elf', 'De badge «Officiële elf» naast je naam.'],
      'badge-snowman': ['Badge Sneeuwpop', 'De badge «Sneeuwpop» naast je naam.'],
      'badge-tree': ['Badge Versierde boom', 'De badge «Versierde boom» naast je naam.'],
      'badge-bell': ['Badge Kerstklok', 'De badge «Kerstklok» naast je naam.'],
      'cosmetic-frame': ['Gouden lijst', 'Een fonkelende gouden lijst rond je profielfoto. Vrolijk kerstfeest!']
    },
    ru: {
      'effect-snow': ['Зимний снег', 'Снежинки тихо падают на всех страницах сайта.'],
      'cosmetic-santa': ['Шапка Деда Мороза', 'Красная шапка с белым помпоном на вашей аватарке.'],
      'accent-noel': ['Рождественский красный', 'Красный акцентный цвет для темы Material.'],
      'cosmetic-antlers': ['Оленьи рога', 'Золотые оленьи рога для вашего аватара.'],
      'effect-lights': ['Гирлянда', 'Гирлянда переливается вверху каждой страницы.'],
      'accent-gold': ['Праздничное золото', 'Праздничный золотой акцентный цвет для темы Material.'],
      'cosmetic-elf': ['Колпак эльфа', 'Зелёный колпак с бубенчиком, как у мастеровых эльфов.'],
      'effect-aurora': ['Северное сияние', 'Полотна северного сияния танцуют за страницей.'],
      'cosmetic-crown': ['Ледяная корона', 'Золотая корона, чтобы править зимой.'],
      'effect-ornaments': ['Парящие подарки', 'Подарки и ёлочные шары медленно поднимаются вверх.'],
      'accent-ice': ['Ледяной синий', 'Ледяной синий акцентный цвет для темы Material.'],
      'effect-candy': ['Рамка-карамель', 'Полосатая карамельная рамка вокруг окна.'],
      'cosmetic-halo': ['Золотой нимб', 'Золотой нимб над вашей головой.'],
      'effect-stars': ['Мерцающие звёзды', 'Звёздное небо, которое мерцает без остановки.'],
      'cosmetic-tophat': ['Цилиндр', 'Чёрный цилиндр с красной лентой.'],
      'cosmetic-party': ['Праздничный колпак', 'Колпак в горошек для больших событий.'],
      'accent-ginger': ['Пряничный', 'Пряничный акцентный цвет для темы Material.'],
      'cosmetic-scarf': ['Новогодний шарф', 'Красно-белый полосатый шарф на шее.'],
      'effect-confetti': ['Конфетти', 'Разноцветное конфетти падает без конца.'],
      'effect-glow': ['Свет свечей', 'Тёплое свечное сияние по углам экрана.'],
      'badge-elf': ['Значок «Официальный эльф»', 'Значок «Официальный эльф» рядом с вашим именем.'],
      'badge-snowman': ['Значок «Снеговик»', 'Значок «Снеговик» рядом с вашим именем.'],
      'badge-tree': ['Значок «Украшенная ёлка»', 'Значок «Украшенная ёлка» рядом с вашим именем.'],
      'badge-bell': ['Значок «Рождественский колокольчик»', 'Значок «Рождественский колокольчик» рядом с вашим именем.'],
      'cosmetic-frame': ['Золотая рамка', 'Сияющая золотая рамка вокруг вашей аватарки. С Рождеством!']
    },
    uk: {
      'effect-snow': ['Зимовий сніг', 'Сніжинки тихо падають на всіх сторінках сайту.'],
      'cosmetic-santa': ['Шапка Святого Миколая', 'Червона шапка з білим помпоном на вашому аватарі.'],
      'accent-noel': ['Різдвяний червоний', 'Червоний акцентний колір для теми Material.'],
      'cosmetic-antlers': ['Оленячі роги', 'Золоті оленячі роги для вашого аватара.'],
      'effect-lights': ['Гірлянда', 'Гірлянда мерехтить угорі кожної сторінки.'],
      'accent-gold': ['Святкове золото', 'Святковий золотий акцентний колір для теми Material.'],
      'cosmetic-elf': ['Ковпак ельфа', 'Зелений ковпак із дзвіночком, як у майстерні ельфів.'],
      'effect-aurora': ['Північне сяйво', 'Завіси північного сяйва танцюють за сторінкою.'],
      'cosmetic-crown': ['Крижана корона', 'Золота корона, щоб панувати над зимою.'],
      'effect-ornaments': ['Ширяючі подарунки', 'Подарунки та ялинкові кульки повільно піднімаються вгору.'],
      'accent-ice': ['Крижаний синій', 'Крижаний синій акцентний колір для теми Material.'],
      'effect-candy': ['Рамка-карамель', 'Смугаста карамельна рамка довкола вікна.'],
      'cosmetic-halo': ['Золотий німб', 'Золотий німб над вашою головою.'],
      'effect-stars': ['Мерехтливі зорі', 'Небо із зір, що мерехтять без упину.'],
      'cosmetic-tophat': ['Циліндр', 'Чорний циліндр із червоною стрічкою.'],
      'cosmetic-party': ['Святковий ковпак', 'Ковпак у горошок для великих подій.'],
      'accent-ginger': ['Пряник', 'Пряниковий акцентний колір для теми Material.'],
      'cosmetic-scarf': ['Різдвяний шарф', 'Червоно-білий смугастий шарф на шиї.'],
      'effect-confetti': ['Конфеті', 'Різнобарвне конфеті падає без упину.'],
      'effect-glow': ['Світло свічок', 'Тепле світло свічок по кутах екрана.'],
      'badge-elf': ['Значок «Офіційний ельф»', 'Значок «Офіційний ельф» поруч із вашим ім’ям.'],
      'badge-snowman': ['Значок «Сніговик»', 'Значок «Сніговик» поруч із вашим ім’ям.'],
      'badge-tree': ['Значок «Прикрашена ялинка»', 'Значок «Прикрашена ялинка» поруч із вашим ім’ям.'],
      'badge-bell': ['Значок «Різдвяний дзвіночок»', 'Значок «Різдвяний дзвіночок» поруч із вашим ім’ям.'],
      'cosmetic-frame': ['Золота рамка', 'Сяюча золота рамка довкола вашого аватара. Веселого Різдва!']
    },
    tr: {
      'effect-snow': ['Kış karı', 'Kar taneleri sitenin her sayfasına usulca yağıyor.'],
      'cosmetic-santa': ['Noel Baba şapkası', 'Profil fotoğrafında beyaz ponponlu kırmızı bir şapka.'],
      'accent-noel': ['Yılbaşı kırmızısı', 'Material teması için çam kırmızısı bir vurgu rengi.'],
      'cosmetic-antlers': ['Geyik boynuzu', 'Avatarın için altın rengi geyik boynuzları.'],
      'effect-lights': ['Işık zinciri', 'Her sayfanın üstünde parlayan bir ışık zinciri.'],
      'accent-gold': ['Şenlik altını', 'Material teması için şenlikli altın bir vurgu rengi.'],
      'cosmetic-elf': ['Elf şapkası', 'Atölye elflerinin çıngıraklı yeşil şapkası.'],
      'effect-aurora': ['Kuzey ışıkları', 'Sayfanın arkasında dans eden kuzey ışıkları.'],
      'cosmetic-crown': ['Buz tacı', 'Kışa hükmetmek için altın bir taç.'],
      'effect-ornaments': ['Uçuşan hediyeler', 'Hediyeler ve yılbaşı süsleri ağır ağır yukarı süzülüyor.'],
      'accent-ice': ['Buzul mavisi', 'Material teması için buzul mavisi bir vurgu rengi.'],
      'effect-candy': ['Şeker çubuğu çerçevesi', 'Pencereyi saran çizgili şeker çubuğu çerçevesi.'],
      'cosmetic-halo': ['Altın hale', 'Başının üstünde süzülen altın bir hale.'],
      'effect-stars': ['Pırıldayan yıldızlar', 'Durmadan pırıldayan bir yıldız gökyüzü.'],
      'cosmetic-tophat': ['Silindir şapka', 'Kırmızı kurdeleli siyah bir silindir şapka.'],
      'cosmetic-party': ['Parti şapkası', 'Büyük günler için puantiyeli bir parti şapkası.'],
      'accent-ginger': ['Zencefilli kurabiye', 'Material teması için zencefilli kurabiye rengi bir vurgu rengi.'],
      'cosmetic-scarf': ['Yılbaşı atkısı', 'Boynunda kırmızı-beyaz çizgili bir atkı.'],
      'effect-confetti': ['Konfeti', 'Rengârenk konfeti hiç durmadan yağıyor.'],
      'effect-glow': ['Mum ışığı', 'Ekranın köşelerinde sıcak bir mum ışığı.'],
      'badge-elf': ['«Resmî elf» rozeti', 'Adının yanında «Resmî elf» rozeti.'],
      'badge-snowman': ['«Kardan adam» rozeti', 'Adının yanında «Kardan adam» rozeti.'],
      'badge-tree': ['«Süslenmiş ağaç» rozeti', 'Adının yanında «Süslenmiş ağaç» rozeti.'],
      'badge-bell': ['«Yılbaşı çanı» rozeti', 'Adının yanında «Yılbaşı çanı» rozeti.'],
      'cosmetic-frame': ['Altın çerçeve', 'Profil fotoğrafının etrafında pırıldayan altın bir çerçeve. Mutlu Noeller!']
    },
    id: {
      'effect-snow': ['Salju musim dingin', 'Kepingan salju berjatuhan lembut di semua halaman situs.'],
      'cosmetic-santa': ['Topi Sinterklas', 'Topi merah berjumbai putih di foto profil Anda.'],
      'accent-noel': ['Merah Natal', 'Warna aksen merah pohon Natal untuk tema Material.'],
      'cosmetic-antlers': ['Tanduk rusa', 'Tanduk rusa berwarna emas untuk avatar Anda.'],
      'effect-lights': ['Lampu hias', 'Lampu hias berkelip di bagian atas setiap halaman.'],
      'accent-gold': ['Emas meriah', 'Warna aksen emas meriah untuk tema Material.'],
      'cosmetic-elf': ['Topi peri', 'Topi hijau bergemerincing milik para peri bengkel.'],
      'effect-aurora': ['Aurora borealis', 'Tirai aurora menari di belakang halaman.'],
      'cosmetic-crown': ['Mahkota es', 'Mahkota emas untuk menguasai musim dingin.'],
      'effect-ornaments': ['Hadiah melayang', 'Hadiah dan bola Natal melayang perlahan ke atas.'],
      'accent-ice': ['Biru glasial', 'Warna aksen biru glasial untuk tema Material.'],
      'effect-candy': ['Bingkai permen', 'Bingkai bercorak permen di sekeliling jendela.'],
      'cosmetic-halo': ['Halo emas', 'Halo emas melayang di atas kepala Anda.'],
      'effect-stars': ['Bintang berkelip', 'Langit penuh bintang yang berkelip tanpa henti.'],
      'cosmetic-tophat': ['Topi tinggi', 'Topi tinggi hitam dengan pita merah.'],
      'cosmetic-party': ['Topi pesta', 'Topi pesta bermotif polkadot untuk acara besar.'],
      'accent-ginger': ['Roti jahe', 'Warna aksen roti jahe untuk tema Material.'],
      'cosmetic-scarf': ['Syal Natal', 'Syal bergaris merah dan putih di leher.'],
      'effect-confetti': ['Konfeti', 'Konfeti warna-warni terus berjatuhan.'],
      'effect-glow': ['Cahaya lilin', 'Cahaya lilin yang hangat di sudut-sudut layar.'],
      'badge-elf': ['Lencana Peri resmi', 'Lencana «Peri resmi» di samping nama Anda.'],
      'badge-snowman': ['Lencana Manusia salju', 'Lencana «Manusia salju» di samping nama Anda.'],
      'badge-tree': ['Lencana Pohon hias', 'Lencana «Pohon hias» di samping nama Anda.'],
      'badge-bell': ['Lencana Lonceng Natal', 'Lencana «Lonceng Natal» di samping nama Anda.'],
      'cosmetic-frame': ['Bingkai emas', 'Bingkai emas berkilau di sekeliling foto profil Anda. Selamat Natal!']
    },
    zh: {
      'effect-snow': ['冬日飘雪', '雪花轻轻飘落在网站的每一页上。'],
      'cosmetic-santa': ['圣诞帽', '一顶带白色绒球的红帽子，戴在你的头像上。'],
      'accent-noel': ['圣诞红', '适用于 Material 主题的圣诞红强调色。'],
      'cosmetic-antlers': ['驯鹿角', '为你的头像准备的镀金驯鹿角。'],
      'effect-lights': ['彩灯串', '一条灯串在每页顶部闪烁。'],
      'accent-gold': ['节日金', '适用于 Material 主题的节日金强调色。'],
      'cosmetic-elf': ['精灵帽', '工坊精灵戴的绿色铃铛帽。'],
      'effect-aurora': ['北极光', '极光光幕在页面背后舞动。'],
      'cosmetic-crown': ['冰冠', '一顶统治寒冬的金色王冠。'],
      'effect-ornaments': ['漂浮礼物', '礼物和圣诞球缓缓向上升起。'],
      'accent-ice': ['冰川蓝', '适用于 Material 主题的冰川蓝强调色。'],
      'effect-candy': ['拐杖糖边框', '环绕窗口的拐杖糖条纹边框。'],
      'cosmetic-halo': ['金色光环', '在你头顶漂浮的金色光环。'],
      'effect-stars': ['闪耀星辰', '不断闪烁的星空。'],
      'cosmetic-tophat': ['礼帽', '一顶系红色缎带的黑色礼帽。'],
      'cosmetic-party': ['派对帽', '适合大日子的圆点派对帽。'],
      'accent-ginger': ['姜饼色', '适用于 Material 主题的姜饼色强调色。'],
      'cosmetic-scarf': ['圣诞围巾', '一条红白条纹围巾围在脖子上。'],
      'effect-confetti': ['彩纸屑', '彩色纸屑不停地落下。'],
      'effect-glow': ['烛光', '屏幕四角温暖的烛光。'],
      'badge-elf': ['官方精灵徽章', '在你的昵称旁显示「官方精灵」徽章。'],
      'badge-snowman': ['雪人徽章', '在你的昵称旁显示「雪人」徽章。'],
      'badge-tree': ['装饰树徽章', '在你的昵称旁显示「装饰树」徽章。'],
      'badge-bell': ['圣诞铃徽章', '在你的昵称旁显示「圣诞铃」徽章。'],
      'cosmetic-frame': ['金色相框', '为你的头像加上一圈闪耀的金色相框。圣诞快乐！']
    },
    ja: {
      'effect-snow': ['冬の雪', 'サイトのすべてのページに雪の結晶が静かに舞います。'],
      'cosmetic-santa': ['サンタ帽', '白いポンポン付きの赤い帽子をプロフィール画像に。'],
      'accent-noel': ['クリスマスレッド', 'Material テーマ用のクリスマスレッドのアクセントカラー。'],
      'cosmetic-antlers': ['トナカイの角', 'アバター用の金色のトナカイの角。'],
      'effect-lights': ['イルミネーション', 'すべてのページ上部で電飾がきらめきます。'],
      'accent-gold': ['フェスティブゴールド', 'Material テーマ用の華やかなゴールドのアクセントカラー。'],
      'cosmetic-elf': ['エルフの帽子', '工房のエルフがかぶる緑の鈴付き帽子。'],
      'effect-aurora': ['オーロラ', 'ページの背後でオーロラの幕が踊ります。'],
      'cosmetic-crown': ['氷の王冠', '冬を治める金色の王冠。'],
      'effect-ornaments': ['浮かぶ贈り物', '贈り物とクリスマスボールがゆっくりと浮かび上がります。'],
      'accent-ice': ['氷河のブルー', 'Material テーマ用の氷河のようなブルーのアクセントカラー。'],
      'effect-candy': ['キャンディケインの枠', 'ウィンドウを囲むキャンディケインの縞模様の枠。'],
      'cosmetic-halo': ['金色の後光', '頭上の金色の後光。'],
      'effect-stars': ['きらめく星', '絶えずまたたく星空。'],
      'cosmetic-tophat': ['シルクハット', '赤いリボンの黒いシルクハット。'],
      'cosmetic-party': ['パーティーハット', '特別な日のための水玉模様のパーティーハット。'],
      'accent-ginger': ['ジンジャーブレッド', 'Material テーマ用のジンジャーブレッド色のアクセントカラー。'],
      'cosmetic-scarf': ['クリスマスマフラー', '首に巻く赤と白の縞模様のマフラー。'],
      'effect-confetti': ['紙吹雪', 'カラフルな紙吹雪が絶え間なく降り続けます。'],
      'effect-glow': ['キャンドルの灯り', '画面の四隅に灯る温かなキャンドルの光。'],
      'badge-elf': ['「公式エルフ」バッジ', '名前の横に「公式エルフ」バッジを表示。'],
      'badge-snowman': ['「雪だるま」バッジ', '名前の横に「雪だるま」バッジを表示。'],
      'badge-tree': ['「飾り付けした木」バッジ', '名前の横に「飾り付けした木」バッジを表示。'],
      'badge-bell': ['「クリスマスベル」バッジ', '名前の横に「クリスマスベル」バッジを表示。'],
      'cosmetic-frame': ['金色のフレーム', 'プロフィール画像の周りを輝く金色のフレームで飾ります。メリークリスマス！']
    },
    ko: {
      'effect-snow': ['겨울 눈', '사이트의 모든 페이지에 눈송이가 조용히 내립니다.'],
      'cosmetic-santa': ['산타 모자', '프로필 사진 위에 흰 방울이 달린 빨간 모자.'],
      'accent-noel': ['크리스마스 레드', 'Material 테마용 크리스마스 레드 강조 색.'],
      'cosmetic-antlers': ['순록 뿔', '아바타를 위한 황금 순록 뿔.'],
      'effect-lights': ['조명 줄', '모든 페이지 위쪽에서 조명 줄이 반짝입니다.'],
      'accent-gold': ['축제의 골드', 'Material 테마용 축제 분위기의 골드 강조 색.'],
      'cosmetic-elf': ['엘프 모자', '공방 엘프의 방울 달린 초록 모자.'],
      'effect-aurora': ['오로라', '페이지 뒤에서 오로라 장막이 춤춥니다.'],
      'cosmetic-crown': ['얼음 왕관', '겨울을 다스리는 황금 왕관.'],
      'effect-ornaments': ['떠오르는 선물', '선물과 크리스마스 공이 천천히 위로 떠오릅니다.'],
      'accent-ice': ['빙하 블루', 'Material 테마용 빙하 블루 강조 색.'],
      'effect-candy': ['캔디 케인 테두리', '창을 둘러싸는 캔디 케인 줄무늬 테두리.'],
      'cosmetic-halo': ['황금 후광', '머리 위에 떠 있는 황금 후광.'],
      'effect-stars': ['반짝이는 별', '끊임없이 반짝이는 별들의 하늘.'],
      'cosmetic-tophat': ['실크햇', '빨간 리본이 달린 검은 실크햇.'],
      'cosmetic-party': ['파티 모자', '큰 날을 위한 물방울무늬 파티 모자.'],
      'accent-ginger': ['진저브레드', 'Material 테마용 진저브레드 색 강조 색.'],
      'cosmetic-scarf': ['크리스마스 목도리', '목에 두르는 빨강·하양 줄무늬 목도리.'],
      'effect-confetti': ['색종이 조각', '알록달록한 색종이가 끝없이 내립니다.'],
      'effect-glow': ['촛불 빛', '화면 모서리에 따뜻한 촛불 빛.'],
      'badge-elf': ['「공식 엘프」 배지', '이름 옆에 표시되는 「공식 엘프」 배지.'],
      'badge-snowman': ['「눈사람」 배지', '이름 옆에 표시되는 「눈사람」 배지.'],
      'badge-tree': ['「장식한 나무」 배지', '이름 옆에 표시되는 「장식한 나무」 배지.'],
      'badge-bell': ['「크리스마스 종」 배지', '이름 옆에 표시되는 「크리스마스 종」 배지.'],
      'cosmetic-frame': ['황금 액자', '프로필 사진을 감싸는 반짝이는 황금 액자. 메리 크리스마스!']
    },
    hi: {
      'effect-snow': ['सर्दियों की बर्फ़', 'साइट के हर पेज पर बर्फ़ के टुकड़े धीरे-धीरे गिरते हैं।'],
      'cosmetic-santa': ['सांता टोपी', 'आपकी प्रोफ़ाइल तस्वीर पर सफ़ेद पोम-पोम वाली लाल टोपी।'],
      'accent-noel': ['क्रिसमस लाल', 'Material थीम के लिए क्रिसमस-लाल एक्सेंट रंग।'],
      'cosmetic-antlers': ['हिरण के सींग', 'आपके अवतार के लिए सुनहरे हिरण के सींग।'],
      'effect-lights': ['रोशनी की लड़ी', 'हर पेज के ऊपर रोशनी की लड़ी चमकती है।'],
      'accent-gold': ['त्योहारी सुनहरा', 'Material थीम के लिए त्योहारी सुनहरा एक्सेंट रंग।'],
      'cosmetic-elf': ['एल्फ टोपी', 'कारीगर एल्फ़ की घंटी वाली हरी टोपी।'],
      'effect-aurora': ['उत्तरी रोशनी', 'पेज के पीछे उत्तरी रोशनी के परदे नाचते हैं।'],
      'cosmetic-crown': ['बर्फ़ीला ताज', 'सर्दी पर राज करने के लिए सुनहरा ताज।'],
      'effect-ornaments': ['उड़ते तोहफ़े', 'तोहफ़े और क्रिसमस की गेंदें धीरे-धीरे ऊपर उड़ती हैं।'],
      'accent-ice': ['हिमनद नीला', 'Material थीम के लिए हिमनद जैसा नीला एक्सेंट रंग।'],
      'effect-candy': ['कैंडी केन फ़्रेम', 'विंडो के चारों ओर धारीदार कैंडी केन फ़्रेम।'],
      'cosmetic-halo': ['सुनहरा प्रभामंडल', 'आपके सिर के ऊपर तैरता सुनहरा प्रभामंडल।'],
      'effect-stars': ['टिमटिमाते तारे', 'लगातार टिमटिमाते तारों का आसमान।'],
      'cosmetic-tophat': ['ऊँची टोपी', 'लाल फ़ीते वाली काली ऊँची टोपी।'],
      'cosmetic-party': ['पार्टी टोपी', 'बड़े मौकों के लिए बिंदुओं वाली पार्टी टोपी।'],
      'accent-ginger': ['अदरक की रोटी', 'Material थीम के लिए अदरक की रोटी जैसा एक्सेंट रंग।'],
      'cosmetic-scarf': ['क्रिसमस दुपट्टा', 'गले में लाल-सफ़ेद धारीदार दुपट्टा।'],
      'effect-confetti': ['कन्फ़ेटी', 'रंग-बिरंगी कन्फ़ेटी बिना रुके गिरती रहती है।'],
      'effect-glow': ['मोमबत्ती की लौ', 'स्क्रीन के कोनों में मोमबत्तियों की गर्म रोशनी।'],
      'badge-elf': ['「आधिकारिक एल्फ़」 बैज', 'आपके नाम के बगल में 「आधिकारिक एल्फ़」 बैज।'],
      'badge-snowman': ['「स्नोमैन」 बैज', 'आपके नाम के बगल में 「स्नोमैन」 बैज।'],
      'badge-tree': ['「सजा पेड़」 बैज', 'आपके नाम के बगल में 「सजा पेड़」 बैज।'],
      'badge-bell': ['「क्रिसमस घंटी」 बैज', 'आपके नाम के बगल में 「क्रिसमस घंटी」 बैज।'],
      'cosmetic-frame': ['सुनहरा फ़्रेम', 'आपकी प्रोफ़ाइल तस्वीर के चारों ओर चमकता सुनहरा फ़्रेम। क्रिसमस की शुभकामनाएँ!']
    },
    bn: {
      'effect-snow': ['শীতের বরফ', 'সাইটের প্রতিটি পাতায় আলতো করে বরফকুচি পড়ে।'],
      'cosmetic-santa': ['সান্তা টুপি', 'আপনার প্রোফাইল ছবিতে সাদা পম-পমযুক্ত লাল টুপি।'],
      'accent-noel': ['ক্রিসমাস লাল', 'Material থিমের জন্য ক্রিসমাস-লাল অ্যাকসেন্ট রং।'],
      'cosmetic-antlers': ['হরিণের শিং', 'আপনার অ্যাভাটারের জন্য সোনালি হরিণের শিং।'],
      'effect-lights': ['আলোর মালা', 'প্রতিটি পাতার উপরে আলোর মালা জ্বলে থাকে।'],
      'accent-gold': ['উৎসবের সোনালি', 'Material থিমের জন্য উৎসবের সোনালি অ্যাকসেন্ট রং।'],
      'cosmetic-elf': ['এলফ টুপি', 'কারিগর এলফদের ঘণ্টাযুক্ত সবুজ টুপি।'],
      'effect-aurora': ['সুমেরু আলো', 'পাতার পেছনে সুমেরু আলোর পর্দা নাচে।'],
      'cosmetic-crown': ['বরফের মুকুট', 'শীতের উপর রাজত্ব করার সোনালি মুকুট।'],
      'effect-ornaments': ['ভাসমান উপহার', 'উপহার ও ক্রিসমাস বল ধীরে ধীরে উপরে ভাসে।'],
      'accent-ice': ['হিমবাহ নীল', 'Material থিমের জন্য হিমবাহ-নীল অ্যাকসেন্ট রং।'],
      'effect-candy': ['ক্যান্ডি কেইন ফ্রেম', 'জানালার চারপাশে ডোরাকাটা ক্যান্ডি কেইন ফ্রেম।'],
      'cosmetic-halo': ['সোনালি হ্যালো', 'আপনার মাথার উপরে ভাসমান সোনালি হ্যালো।'],
      'effect-stars': ['ঝিকমিক তারা', 'অবিরাম ঝিকমিক করা তারাভরা আকাশ।'],
      'cosmetic-tophat': ['উঁচু টুপি', 'লাল ফিতাযুক্ত কালো উঁচু টুপি।'],
      'cosmetic-party': ['পার্টি টুপি', 'বড় দিনগুলোর জন্য ফোঁটাযুক্ত পার্টি টুপি।'],
      'accent-ginger': ['আদা রুটি', 'Material থিমের জন্য আদা রুটির মতো অ্যাকসেন্ট রং।'],
      'cosmetic-scarf': ['ক্রিসমাস মাফলার', 'গলায় লাল-সাদা ডোরাকাটা মাফলার।'],
      'effect-confetti': ['কনফেটি', 'রঙিন কনফেটি থামে না পড়তেই থাকে।'],
      'effect-glow': ['মোমবাতির আলো', 'স্ক্রিনের কোণে উষ্ণ মোমবাতির আলো।'],
      'badge-elf': ['「সরকারি এলফ」 ব্যাজ', 'আপনার নামের পাশে 「সরকারি এলফ」 ব্যাজ।'],
      'badge-snowman': ['「স্নোম্যান」 ব্যাজ', 'আপনার নামের পাশে 「স্নোম্যান」 ব্যাজ।'],
      'badge-tree': ['「সাজানো গাছ」 ব্যাজ', 'আপনার নামের পাশে 「সাজানো গাছ」 ব্যাজ।'],
      'badge-bell': ['「ক্রিসমাস ঘণ্টা」 ব্যাজ', 'আপনার নামের পাশে 「ক্রিসমাস ঘণ্টা」 ব্যাজ।'],
      'cosmetic-frame': ['সোনালি ফ্রেম', 'আপনার প্রোফাইল ছবির চারপাশে ঝলমলে সোনালি ফ্রেম। শুভ বড়দিন!']
    },
    ar: {
      'effect-snow': ['ثلج الشتاء', 'تتساقط رقائق الثلج بلطف على كل صفحات الموقع.'],
      'cosmetic-santa': ['قبعة بابا نويل', 'قبعة حمراء بكرية بيضاء على صورة ملفك الشخصي.'],
      'accent-noel': ['أحمر عيد الميلاد', 'لون تمييز أحمر عيد الميلاد لسمة Material.'],
      'cosmetic-antlers': ['قرون الرنة', 'قرون رنة ذهبية لصورتك الرمزية.'],
      'effect-lights': ['سلسلة أضواء', 'سلسلة أضواء تلمع في أعلى كل صفحة.'],
      'accent-gold': ['ذهب احتفالي', 'لون تمييز ذهبي احتفالي لسمة Material.'],
      'cosmetic-elf': ['قبعة الجنّي', 'القبعة الخضراء بالجرس التي يرتديها جنود الورشة.'],
      'effect-aurora': ['الشفق القطبي', 'ستائر الشفق القطبي ترقص خلف الصفحة.'],
      'cosmetic-crown': ['تاج الجليد', 'تاج ذهبي لتحكم على الشتاء.'],
      'effect-ornaments': ['هدايا طائرة', 'الهدايا وكريات عيد الميلاد تطفو ببطء إلى الأعلى.'],
      'accent-ice': ['أزرق جليدي', 'لون تمييز أزرق جليدي لسمة Material.'],
      'effect-candy': ['إطار عصا الحلوى', 'إطار مخطط بعصا الحلوى حول النافذة.'],
      'cosmetic-halo': ['هالة ذهبية', 'هالة ذهبية تطفو فوق رأسك.'],
      'effect-stars': ['نجوم متلألئة', 'سماء من نجوم تتلألأ بلا توقف.'],
      'cosmetic-tophat': ['قبعة عالية', 'قبعة عالية سوداء بشريط أحمر.'],
      'cosmetic-party': ['قبعة حفلة', 'قبعة حفلة منقطة للمناسبات الكبيرة.'],
      'accent-ginger': ['خبز الزنجبيل', 'لون تمييز بلون خبز الزنجبيل لسمة Material.'],
      'cosmetic-scarf': ['وشاح عيد الميلاد', 'وشاح مخطط بالأحمر والأبيض حول الرقبة.'],
      'effect-confetti': ['قصاصات ملونة', 'قصاصات ورقية ملونة تتساقط بلا نهاية.'],
      'effect-glow': ['ضوء الشموع', 'وهج شموع دافئ في زوايا الشاشة.'],
      'badge-elf': ['شارة «الجنّي الرسمي»', 'شارة «الجنّي الرسمي» بجانب اسمك.'],
      'badge-snowman': ['شارة «رجل الثلج»', 'شارة «رجل الثلج» بجانب اسمك.'],
      'badge-tree': ['شارة «الشجرة المزينة»', 'شارة «الشجرة المزينة» بجانب اسمك.'],
      'badge-bell': ['شارة «جرس عيد الميلاد»', 'شارة «جرس عيد الميلاد» بجانب اسمك.'],
      'cosmetic-frame': ['إطار ذهبي', 'إطار ذهبي لامع حول صورة ملفك الشخصي. عيد ميلاد سعيد!']
    },
    br: {
      'effect-snow': ['Erc’h ar goañv', 'Flakennoù erc’h a gouezh sioul war holl bajennoù al lec’hienn.'],
      'cosmetic-santa': ['Bonned Tad Nedeleg', 'Ur boned ruz gant ur bombolenn wenn war ho skeudenn brofil.'],
      'accent-noel': ['Ruz Nedeleg', 'Ul liv implijout ruz-sapin evit neuz Material.'],
      'cosmetic-antlers': ['Kern karv Nedeleg', 'Kernioù karv Nedeleg aour evit ho avatar.'],
      'effect-lights': ['Girlandenn gouloù', 'Ur girlandenn a lintr e laez pep pajenn.'],
      'accent-gold': ['Aour gouel', 'Ul liv implijout aour-gouel evit neuz Material.'],
      'cosmetic-elf': ['Kasketenn elfin', 'Ar boned glas gant ur c’hloc’h eus elfed an atalier.'],
      'effect-aurora': ['Gouloù an hanternoz', 'Gouelioù gouloù an hanternoz a zañs adrek ar bajenn.'],
      'cosmetic-crown': ['Kurunenn skorn', 'Ur gurunenn aour evit ren war ar goañv.'],
      'effect-ornaments': ['Profadoù war-neuñv', 'Profadoù ha bouloù Nedeleg a savont goustadik war-du an nec’h.'],
      'accent-ice': ['Glas skornek', 'Ul liv implijout glas-skornek evit neuz Material.'],
      'effect-candy': ['Stern bazh-sukr', 'Ur stern gant bandennoù bazh-sukr tro-dro d’ar prenestr.'],
      'cosmetic-halo': ['Aureolenn aour', 'Un aureolenn aour o neunv a-us ho penn.'],
      'effect-stars': ['Stered lintrus', 'Un oabl steredennoù a lintr dibaouez.'],
      'cosmetic-tophat': ['Tog uhel', 'Un tog uhel du gant ur seizenn ruz.'],
      'cosmetic-party': ['Tog gouel', 'Un tog gouel gant pikoù evit an darvoudoù bras.'],
      'accent-ginger': ['Bara mel', 'Ul liv implijout bara-mel evit neuz Material.'],
      'cosmetic-scarf': ['Skarf Nedeleg', 'Ur skarf gant bandennoù ruz ha gwenn tro-dro d’ho gouzoug.'],
      'effect-confetti': ['Konfeti', 'Konfeti liesliv a gouezh dibaouez.'],
      'effect-glow': ['Sklêrijenn goulaouennoù', 'Ur sklêrijenn domm goulaouennoù e kornioù ar skramm.'],
      'badge-elf': ['Badge Elfin ofisiel', 'Ar badge « Elfin ofisiel » e-kichen ho anv.'],
      'badge-snowman': ['Badge Den-erc’h', 'Ar badge « Den-erc’h » e-kichen ho anv.'],
      'badge-tree': ['Badge Gwezenn ginklet', 'Ar badge « Gwezenn ginklet » e-kichen ho anv.'],
      'badge-bell': ['Badge Kloc’h Nedeleg', 'Ar badge « Kloc’h Nedeleg » e-kichen ho anv.'],
      'cosmetic-frame': ['Stern aour', 'Ur stern aour lintrus tro-dro d’ho skeudenn brofil. Nedeleg laouen!']
    },
    nrm: {
      'effect-snow': ['Né de l’hiver', 'Dé flocons d’né tombent douchement sus toutes les pages du site.'],
      'cosmetic-santa': ['Bonnet d’père Noé', 'Un bonnet rouge aveu eun pompon blanc sus vot’ photo d’profil.'],
      'accent-noel': ['Rouge d’Noé', 'Eune couleur d’accent rouge sapin pour l’thème Material.'],
      'cosmetic-antlers': ['Bois d’renne', 'Dé bois d’renne dorés pour vot’ avatar.'],
      'effect-lights': ['Guirlande d’lumières', 'Eune guirlande qui brille en haut d’chaque page.'],
      'accent-gold': ['Or d’fête', 'Eune couleur d’accent or d’fête pour l’thème Material.'],
      'cosmetic-elf': ['Bonnet d’lutin', 'L’bonnet vert aveu eune clochette dé lutins d’l’atelier.'],
      'effect-aurora': ['Aurore boréale', 'Dé voiles d’aurore boréale dansent derrière la page.'],
      'cosmetic-crown': ['Couronne d’glace', 'Eune couronne dorée pour régner sus l’hiver.'],
      'effect-ornaments': ['Cadeaux flottants', 'Dé cadeaux et dé boules d’Noé montent douchement.'],
      'accent-ice': ['Bleu glacial', 'Eune couleur d’accent bleu glacial pour l’thème Material.'],
      'effect-candy': ['Cadre en sucre d’orge', 'Un cadre rayé en sucre d’orge autour d’la fenêtre.'],
      'cosmetic-halo': ['Auréole dorée', 'Eune auréole dorée au-dessus d’vot’ tête.'],
      'effect-stars': ['Étoiles scintillantes', 'Un ciel d’étoiles qui scintillent sans arrêt.'],
      'cosmetic-tophat': ['Haut-d’forme', 'Un haut-d’forme noir aveu un ruban rouge.'],
      'cosmetic-party': ['Chapeau d’fête', 'Un chapeau d’fête à pois pour les grandes occasions.'],
      'accent-ginger': ['Pain d’épice', 'Eune couleur d’accent pain d’épice pour l’thème Material.'],
      'cosmetic-scarf': ['Écharpe d’Noé', 'Eune écharpe rayée rouge et blanc autour du cou.'],
      'effect-confetti': ['Confettis', 'Dé confettis colorés tombent sans fin.'],
      'effect-glow': ['Lueur d’bougies', 'Eune lueur chaude d’bougies dans les coins d’l’écran.'],
      'badge-elf': ['Badge Lutin officiel', 'L’badge « Lutin officiel » à côté d’vot’ nom.'],
      'badge-snowman': ['Badge Bonhomme d’né', 'L’badge « Bonhomme d’né » à côté d’vot’ nom.'],
      'badge-tree': ['Badge Sapin décoré', 'L’badge « Sapin décoré » à côté d’vot’ nom.'],
      'badge-bell': ['Badge Cloche d’Noé', 'L’badge « Cloche d’Noé » à côté d’vot’ nom.'],
      'cosmetic-frame': ['Cadre doré', 'Un cadre doré qui étincelle autour d’vot’ photo d’profil. Joyeux Noé !']
    }
  };

  /* ── Utilitaires ─────────────────────────────────────────────────────── */

  // Langue du site ramenée à une clé de TEXT / ITEM_TEXT : les variantes
  // régionales réutilisent leur langue de base (« es-MX » → « es »,
  // « pt-BR » → « pt ») ; tout code inconnu retombe sur le français.
  function langKey() {
    const lang = String((window.i18n && window.i18n.lang) || 'fr').toLowerCase();
    if (TEXT[lang]) return lang;
    const base = lang.split('-')[0];
    return TEXT[base] ? base : 'fr';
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
    const lang = langKey();
    const table = ITEM_TEXT[lang];
    const row = table && table[item.id];
    if (row) return (field === 'name' ? row[0] : row[1]) || item[field].fr;
    return item[field][lang] || item[field].fr;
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

  // Le compte garde les récompenses : on demande l'envoi à js/user-prefs.js.
  function syncAccount() {
    if (window.UserPrefs && window.UserPrefs.push) window.UserPrefs.push();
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

  /* Voiles d'aurore boréale : ils ont leur propre couche dans le fond de la
     page (style.css). Posés sur .ambient-bg, ils disparaissaient avec le thème
     Material, qui masque ce conteneur. */
  let auroraLayer = null;

  function ensureAuroraLayer() {
    if (auroraLayer && auroraLayer.isConnected) return auroraLayer;
    auroraLayer = document.createElement('div');
    auroraLayer.className = 'advent-aurora-veils';
    auroraLayer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(auroraLayer);
    return auroraLayer;
  }

  /* La guirlande est accrochée sous la barre de navigation : le header est
     sticky au-dessus de la couche d'effets (z-index 100 contre 90), donc à la
     hauteur 0 les ampoules étaient cachées derrière le menu. */
  function headerBottom() {
    const header = document.querySelector('.site-header');
    const rect = header ? header.getBoundingClientRect() : null;
    return rect && rect.height ? Math.round(rect.bottom + 4) : 14;
  }

  function positionLights() {
    if (!layerHost) return;
    const layer = layerHost.querySelector('.advent-layer--lights');
    if (!layer) return;
    layer.style.setProperty('--advent-lights-top', headerBottom() + 'px');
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

    positionLights();
  }

  function applyEffects() {
    const root = document.documentElement;
    root.classList.toggle('advent-candy', hasEffect('effect-candy'));
    root.classList.toggle('advent-aurora', hasEffect('effect-aurora'));
    ensureAuroraLayer();
    buildEffectLayers();
  }

  function setEffect(id, on) {
    const index = activeEffects.indexOf(id);
    if (on && index === -1) activeEffects.push(id);
    else if (!on && index !== -1) activeEffects.splice(index, 1);
    store(EFFECT_KEY, activeEffects);
    syncAccount();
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
    const worn = item && item.type === 'cosmetic' ? item.id : '';

    if (worn) {
      const profileWrap = document.querySelector('.profile-avatar-preview-wrap');
      if (profileWrap) profileWrap.appendChild(cosmeticLayer(item));

      const chip = document.querySelector('.deblock-user-info');
      if (chip) chip.appendChild(cosmeticLayer(item, 'advent-cosmetic-layer--mini'));
    }

    /* Les avatars du chat sont déjà affichés : ils se rhabillent sans attendre
       le prochain rendu des messages. */
    try {
      document.dispatchEvent(new CustomEvent('adventcosmeticchange', { detail: { id: worn } }));
    } catch (e) { /* navigateur sans CustomEvent */ }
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
    syncAccount();
    renderCosmetics();
    renderProfileSection();
    renderCalendar();
  }

  function setBadge(id) {
    wornBadge = itemById(id) && itemById(id).type === 'badge' ? id : '';
    storeString(BADGE_KEY, wornBadge);
    syncAccount();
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
    syncAccount();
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

  /* Le compte vient d'être lu (connexion, autre appareil) : on relit le miroir
     local et on redessine calendrier, effets, cosmétique et badge. */
  function reloadFromAccount() {
    unlocked = readList(UNLOCK_KEY);
    activeEffects = readList(EFFECT_KEY).filter(function (id) {
      const item = itemById(id);
      return !!(item && item.type === 'effect');
    });
    wornCosmetic = readString(COSMETIC_KEY);
    wornBadge = readString(BADGE_KEY);
    if (!itemById(wornCosmetic)) wornCosmetic = '';
    if (!itemById(wornBadge)) wornBadge = '';
    applyEffects();
    renderCosmetics();
    renderBadge();
    renderAllTexts();
  }

  document.addEventListener('prefschange', reloadFromAccount);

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

    // Le header est sticky et se compacte au défilement : la guirlande le suit.
    window.addEventListener('scroll', positionLights, { passive: true });
    if (window.ResizeObserver) {
      new ResizeObserver(positionLights).observe(document.body);
    }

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
    /* Cosmétique porté et son dessin, pour les avatars du chat (script.js). */
    worn: function () { return wornCosmetic; },
    cosmeticLayer: function (id, extraClass) {
      const item = itemById(id);
      return item && item.type === 'cosmetic' ? cosmeticLayer(item, extraClass) : null;
    },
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
      syncAccount();
      applyEffects();
      renderCosmetics();
      renderBadge();
      renderAllTexts();
    }
  };

  init();
})();
