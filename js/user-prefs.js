/* ── MultiCraft Info — préférences enregistrées sur le compte ──────────────
   Le compte est la source de vérité. L'apparence (thème, fond, accent) et les
   récompenses du calendrier de l'avent (cases ouvertes, effets, cosmétique,
   badge) sont enregistrées dans user_metadata.mc_prefs du compte Supabase,
   donc retrouvées sur n'importe quel appareil.

   localStorage reste un miroir, dans les clés que js/theme.js et js/advent.js
   utilisaient déjà : l'affichage est immédiat au chargement, avant même que
   l'auth ne réponde, et un visiteur non connecté garde ses réglages.

   À la connexion :
     • mc_prefs existe        → il remplace le miroir local ;
     • mc_prefs est vide      → le miroir local est envoyé (premier compte lié
                                à cet appareil, on ne perd pas les cases déjà
                                ouvertes) ;
     • autre compte           → le miroir local est effacé, ses préférences à
                                lui arrivent.
   Les modules concernés écoutent l'événement « prefschange » pour relire le
   miroir et se redessiner.
   ───────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const META_KEY = 'mc_prefs';
  const OWNER_KEY = 'mc_prefs_owner';
  const PUSH_DELAY = 600;

  // Chaque réglage : nom dans mc_prefs ↔ clé localStorage existante.
  const FIELDS = [
    { name: 'theme', key: 'mc_theme', list: false },
    { name: 'scheme', key: 'mc_scheme', list: false },
    { name: 'accent', key: 'mc_accent', list: false },
    { name: 'adventUnlocked', key: 'mc_advent_unlocked', list: true },
    { name: 'adventEffects', key: 'mc_advent_effects', list: true },
    { name: 'adventCosmetic', key: 'mc_advent_cosmetic', list: false },
    { name: 'adventBadge', key: 'mc_advent_badge', list: false },
    { name: 'clickSounds', key: 'mc_click_sounds', list: false },
    { name: 'music', key: 'mc_music', list: false }
  ];

  /* ── Miroir local ────────────────────────────────────────────────────── */

  function storage() {
    try { return window.localStorage; } catch (e) { return null; }
  }

  function readKey(key) {
    const store = storage();
    if (!store) return null;
    try { return store.getItem(key); } catch (e) { return null; }
  }

  function writeKey(key, value) {
    const store = storage();
    if (!store) return;
    try {
      if (value === null || value === undefined) store.removeItem(key);
      else store.setItem(key, value);
    } catch (e) { /* stockage indisponible (navigation privée) */ }
  }

  function readList(key) {
    try {
      const value = JSON.parse(readKey(key) || '[]');
      return Array.isArray(value) ? value.filter(function (id) { return typeof id === 'string'; }) : [];
    } catch (e) {
      return [];
    }
  }

  function localSnapshot() {
    const snapshot = {};
    FIELDS.forEach(function (field) {
      if (field.list) {
        snapshot[field.name] = readList(field.key);
      } else {
        const value = readKey(field.key);
        snapshot[field.name] = typeof value === 'string' ? value : '';
      }
    });
    return snapshot;
  }

  function applySnapshot(snapshot) {
    FIELDS.forEach(function (field) {
      if (field.list) {
        const list = snapshot && Array.isArray(snapshot[field.name]) ? snapshot[field.name] : [];
        writeKey(field.key, JSON.stringify(list));
      } else {
        const value = snapshot && typeof snapshot[field.name] === 'string' ? snapshot[field.name] : '';
        writeKey(field.key, value || null);
      }
    });
  }

  /* ── mc_prefs du compte ──────────────────────────────────────────────── */

  function readRemote(user) {
    const raw = user && user.user_metadata ? user.user_metadata[META_KEY] : null;
    if (!raw || typeof raw !== 'object') return null;
    const snapshot = {};
    FIELDS.forEach(function (field) {
      if (field.list) {
        const value = raw[field.name];
        snapshot[field.name] = Array.isArray(value)
          ? value.filter(function (id) { return typeof id === 'string'; })
          : [];
      } else {
        const value = raw[field.name];
        snapshot[field.name] = typeof value === 'string' ? value : '';
      }
    });
    return snapshot;
  }

  function hasContent(snapshot) {
    return !!snapshot && FIELDS.some(function (field) {
      return field.list ? snapshot[field.name].length > 0 : !!snapshot[field.name];
    });
  }

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  /* Une case ouverte le reste : si l'appareil a débloqué quelque chose que le
     compte ignore encore (envoi en cours, événement d'auth concurrent), on
     garde la réunion des deux au lieu d'écraser le déblocage. */
  function mergeUnlocked(remote, local) {
    const merged = {};
    FIELDS.forEach(function (field) { merged[field.name] = remote[field.name]; });
    const union = remote.adventUnlocked.slice();
    local.adventUnlocked.forEach(function (id) {
      if (union.indexOf(id) === -1) union.push(id);
    });
    merged.adventUnlocked = union;
    return merged;
  }

  /* ── Envoi vers le compte ────────────────────────────────────────────── */

  let pushTimer = null;

  function currentUser() {
    if (!window.Deblock || typeof window.Deblock.isLoggedIn !== 'function') return null;
    return window.Deblock.isLoggedIn() ? window.Deblock.getUser() : null;
  }

  function pushNow() {
    const user = currentUser();
    if (!user || !window.Deblock || typeof window.Deblock.updateProfile !== 'function') return;
    const snapshot = localSnapshot();
    const remote = readRemote(user);
    if (remote ? same(remote, snapshot) : !hasContent(snapshot)) return;

    const payload = {};
    payload[META_KEY] = snapshot;
    const result = window.Deblock.updateProfile(payload);
    if (result && typeof result.catch === 'function') {
      result.catch(function (err) {
        console.warn('[Prefs] Enregistrement sur le compte impossible :', err);
      });
    }
  }

  function push() {
    if (!currentUser()) return; // non connecté : le miroir local suffit
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(pushNow, PUSH_DELAY);
  }

  function announce() {
    try {
      document.dispatchEvent(new Event('prefschange'));
    } catch (e) { /* navigateur sans Event constructor */ }
  }

  /* ── Changement de compte ────────────────────────────────────────────── */

  function adopt(user) {
    window.clearTimeout(pushTimer);

    if (!user) return; // déconnecté : le miroir reste affiché, rien n'est envoyé

    const owner = readKey(OWNER_KEY) || '';
    const remote = readRemote(user);

    if (remote && hasContent(remote)) {
      const merged = owner === user.id ? mergeUnlocked(remote, localSnapshot()) : remote;
      if (!same(merged, localSnapshot())) {
        applySnapshot(merged);
        announce();
      }
      if (!same(merged, remote)) pushNow();
    } else if (!owner || owner === user.id) {
      // Premier compte lié à cet appareil : on envoie ce qui est déjà installé.
      if (hasContent(localSnapshot())) pushNow();
    } else {
      // Un autre compte a utilisé cet appareil : ses préférences le remplacent.
      applySnapshot(null);
      announce();
    }

    writeKey(OWNER_KEY, user.id);
  }

  /* ── Démarrage : attendre que js/deblock-auth.js expose Deblock ───────── */

  (function boot() {
    let attempts = 0;

    (function waitForAuth() {
      if (window.Deblock && typeof window.Deblock.onAuthStateChanged === 'function') {
        window.Deblock.onAuthStateChanged(adopt);
        return;
      }
      attempts += 1;
      if (attempts > 240) return; // auth indisponible (CDN bloqué) : tout reste local
      window.setTimeout(waitForAuth, 50);
    })();
  })();

  window.UserPrefs = {
    push: push,
    sync: pushNow,
    snapshot: localSnapshot
  };
})();
