(function () {
  'use strict';

  /* ── Datacenters ── */
  const DATACENTERS = [
{ host: 'r1.multicraft.network', testHost: 'r1.multicraft.network', location: 'Falkenstein, Allemagne', provider: 'Hetzner' },
{ host: 'r3.multicraft.network', testHost: 'r3.multicraft.network', location: 'Falkenstein, Allemagne', provider: 'Hetzner' },
{ host: 'r6.multicraft.network', testHost: 'r6.multicraft.network', location: 'Hong Kong', provider: 'Hetzner' },
{ host: 'r7.multicraft.network', testHost: 'r7.multicraft.network', location: 'Naaldwijk, Pays-Bas', provider: 'WorldStream' },
{ host: 'r8.multicraft.network', testHost: 'r8.multicraft.network', location: 'Helsinki, Finlande', provider: 'Hetzner' },
{ host: 'menu1.multicraft.network', testHost: 'menu1.multicraft.network', location: 'Nuremberg, Allemagne', provider: 'Netcup' },
{ host: 'menu2.multicraft.network', testHost: 'menu2.multicraft.network', location: 'Nuremberg, Allemagne', provider: 'Netcup' },
{ host: 'menu3.multicraft.network', testHost: 'menu3.multicraft.network', location: 'Helsinki, Finlande', provider: 'Hetzner' },
{ host: 'menu4.multicraft.network', testHost: 'menu4.multicraft.network', location: 'Manassas, États-Unis', provider: 'Netcup' },
{ host: 'menu5.multicraft.network', testHost: 'menu5.multicraft.network', location: 'Moscou, Russie', provider: 'JSC Timeweb' },
{ host: 'mch.multicraft.network', testHost: 'mch.multicraft.network', location: 'Viriginie, États-Unis', provider: 'Netcup' },
{ host: 'mchstorage2.multicraft.network', testHost: 'mchstorage2.multicraft.network', location: 'Helsinki, Finlande', provider: 'Hetzner' }
  ];

  /* ── Supabase ── */
  const SUPABASE_URL = 'https://rdtvftclctwfqtpkbzlf.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJkdHZmdGNsY3R3ZnF0cGtiemxmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ3MTc0MjksImV4cCI6MjEwMDI5MzQyOX0.DIsdZkJaoziW2OI2hbDalDl0IQCGPF3QRcBhKT7GW7o';

  /* ── State ── */
  let chatMessages = [];

  /* ── Préférence locale des hublots (indépendante du compte) ── */
  const PORTHOLES_STORAGE_KEY = 'mc_show_portholes';

  function arePortholesEnabled() {
    try {
      return localStorage.getItem(PORTHOLES_STORAGE_KEY) === 'true';
    } catch (e) {
      return false;
    }
  }

  /* L'interrupteur est un <md-switch> de Material Web (propriété « selected »)
       une fois le composant enregistré par le navigateur, une case à coquer
       simple tant que le CDN n'a pas répondu. On lit donc l'état courant à
       chaque appel plutôt que de le déduire au chargement. */
  function isToggleOn(toggle) {
    if (!toggle) return false;
    return typeof toggle.selected === 'boolean' ? toggle.selected : !!toggle.checked;
  }

  function applyPortholePreference() {
    const enabled = arePortholesEnabled();
    // Les hublots sont réservés aux comptes connectés : déconnecté, ils ne
    // s'affichent jamais, même si la préférence locale est activée.
    const loggedIn = !!(window.Deblock && Deblock.getUser());
    document.body.classList.toggle('show-portholes', enabled && loggedIn);
    const toggle = document.getElementById('settings-portholes-toggle');
    if (toggle) toggle.setAttribute('aria-checked', enabled ? 'true' : 'false');
  }

  function setPortholesEnabled(enabled) {
    try {
      localStorage.setItem(PORTHOLES_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch (e) {
      // Ignore storage errors (for example, private browsing restrictions).
    }
    applyPortholePreference();
  }

  /* Réglage « Afficher des hublots » : bouton du menu Paramètres (style). */
  (function initPortholeSetting() {
    const toggle = document.getElementById('settings-portholes-toggle');
    if (!toggle) return;
    toggle.addEventListener('click', function () {
      setPortholesEnabled(!arePortholesEnabled());
    });
    applyPortholePreference();
    document.addEventListener('prefschange', applyPortholePreference);
  })();

  /* ── Redirection inter-sites (vers MultiDB) ── */
  let pendingRedirect = null;
  let redirectHandled = false;

  /* ── Double authentification (2FA / TOTP) ──
     mfaPendingFactor contient l'identifiant du facteur vérifié tant que le
     code à 6 chiffres n'a pas été validé. Tant qu'il est défini, la session
     (aal1) n'est pas considérée comme ouverte sur le site. */
  let mfaPendingFactor = null;
  let authInFlight = false;

  /* ── Gestion des rôles ── */
  let userRoles = [];
  let rolesCache = null;
  let rolesCacheTime = 0;
  const ROLES_CACHE_DURATION = 60000;

  /* ── Variables globales pour le chat ── */
  let currentChatTab = 'global';
  let currentPrivatePartner = null;
  let chatMessagesEl = null;
  let chatInput = null;
  let chatSendBtn = null;
  let chatOpen = false;
  let chatPollingInterval = null;
  let isPolling = false;

  /* ── Suivi des messages non lus (point vert du bouton Chat) ── */
  let lastSeenChatTimestamp = localStorage.getItem('mc_chat_last_seen');
  if (!lastSeenChatTimestamp) {
    lastSeenChatTimestamp = new Date().toISOString();
    localStorage.setItem('mc_chat_last_seen', lastSeenChatTimestamp);
  }

  /* ── Helper: get authenticated headers for Supabase REST calls ── */
  function getApiHeaders() {
    return Deblock && Deblock.getApiHeaders ? Deblock.getApiHeaders() : {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    };
  }

  /* ── Helper: fetch with a timeout, so a stalled network can never leave
     the page stuck on "Chargement…" forever. ── */
  function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs || 12000);
    return fetch(url, Object.assign({}, options, { signal: controller.signal }))
      .then(function (res) { clearTimeout(timer); return res; })
      .catch(function (err) {
        clearTimeout(timer);
        throw err;
      });
  }

  /* ── Helper: appels à l'API serveurs ──
     Les requêtes passent par /api (même origine) : la fonction Edge Netlify
     `api-proxy` les signe et les relaie au Worker Cloudflare. Le navigateur
     ne connaît donc ni l'URL du Worker ni aucun secret.

     Deux garde-fous côté client (confort, pas sécurité) :
       - espacement minimal entre deux appels → évite les rafales
         accidentelles (scroll rapide, changement de filtre) qui
         déclencheraient le rate limiting (429) ;
       - une seule reprise automatique sur 429, après le délai Retry-After. */
  const API_MIN_INTERVAL_MS = 150;
  let apiLastCallAt = 0;
  let apiQueue = Promise.resolve();

  function apiFetch(url, options, timeoutMs) {
    const run = apiQueue.then(function () {
      const wait = Math.max(0, apiLastCallAt + API_MIN_INTERVAL_MS - Date.now());
      return new Promise(function (resolve) { setTimeout(resolve, wait); })
        .then(function () {
          apiLastCallAt = Date.now();
          return fetchWithTimeout(url, options, timeoutMs);
        })
        .then(function (res) {
          if (res.status !== 429) return res;
          const retryAfter = parseInt(res.headers.get('Retry-After'), 10);
          const delay = Math.min(5000, Math.max(500, (retryAfter || 2) * 1000));
          return new Promise(function (resolve) { setTimeout(resolve, delay); })
            .then(function () { return fetchWithTimeout(url, options, timeoutMs); });
        });
    });
    // La file ne doit jamais rester bloquée par une requête en échec.
    apiQueue = run.then(function () {}, function () {});
    return run;
  }

  /* ── Dictionnaire des mots interdits ──
     Stocké encodé en base64 pour que les mots eux-mêmes n'apparaissent
     jamais en clair dans le code source. Format décodé, une entrée par ligne :
     "mot<TAB>catégorie". */
  const BAD_WORDS_DATA = 'Y29ubmFyZAlpbnN1bHRlCmNvbglpbnN1bHRlCnB1dGUJaW5zdWx0ZQpwcm9zdGl0dcOpZQlpbnN1bHRlCnNhbG9wZQlpbnN1bHRlCmVuY3Vsw6kJaW5zdWx0ZQpmZHAJaW5zdWx0ZQpiYXRhcmQJaW5zdWx0ZQpiw6J0YXJkCWluc3VsdGUKbWVyZGUJdnVsZ2FyaXTDqQpwdXRhaW4JdnVsZ2FyaXTDqQpib3JkZWwJdnVsZ2FyaXTDqQpmb3V0cmUJdnVsZ2FyaXTDqQpuaXF1ZQlpbnN1bHRlCm5pawlpbnN1bHRlCmJhaXNlCXZ1bGdhcml0w6kKbsOoZ3JlCXJhY2lzdGUKbmVncm8JcmFjaXN0ZQpib3Vnbm91bGUJcmFjaXN0ZQpiaWNvdAlyYWNpc3RlCnJhdG9uCXJhY2lzdGUKeW91cGluCXJhY2lzdGUKZmV1aglyYWNpc3RlCnBlZMOpCWhvbW9waG9iZQpww6lkw6kJaG9tb3Bob2JlCmdvdWluZQlob21vcGhvYmUKdGFybG91emUJaG9tb3Bob2JlCnBkCWhvbW9waG9iZQpjMG5uYXJkCWluc3VsdGUKYzBuCWluc3VsdGUKZjB1dHJlCXZ1bGdhcml0w6kKbjFxdWUJaW5zdWx0ZQpzNGxvcGUJaW5zdWx0ZQpiNHRhcmQJaW5zdWx0ZQpmdWNrCXZ1bGdhcml0w6kKc2hpdAl2dWxnYXJpdMOpCmJpdGNoCWluc3VsdGUKYmFzdGFyZAlpbnN1bHRlCmFzc2hvbGUJaW5zdWx0ZQptb3RoZXJmdWNrZXIJaW5zdWx0ZQptZglpbnN1bHRlCmIxdGNoCWluc3VsdGUKNHNzaDBsZQlpbnN1bHRlCmY0Z2cwdAlob21vcGhvYmUKc2FsYXVkCWluc3VsdGUKc2Fsb3BhcmQJaW5zdWx0ZQpjb25uYXNzZQlpbnN1bHRlCmdyb2duYXNzZQlpbnN1bHRlCnDDqXRhc3NlCWluc3VsdGUKdHJhw65uw6llCWluc3VsdGUKdHJhaW7DqWUJaW5zdWx0ZQpjaGllbm5lCWluc3VsdGUKc3VjZXVyCWluc3VsdGUKc3VjZXVzZQlpbnN1bHRlCmJyYW5sZXVyCWluc3VsdGUKYnJhbmxldXNlCWluc3VsdGUKdHJvdWR1YwlpbnN1bHRlCnRyb3UgZHUgY3VsCWluc3VsdGUKdHJvdWR1Y3VsCWluc3VsdGUKZW5jdWxldXIJaW5zdWx0ZQplbmN1bGV1c2UJaW5zdWx0ZQpkw6liaWxlCWluc3VsdGUKZGViaWxlCWluc3VsdGUKaWRpb3QJaW5zdWx0ZQppbWLDqWNpbGUJaW5zdWx0ZQppbWJlY2lsZQlpbnN1bHRlCmNyw6l0aW4JaW5zdWx0ZQpjcmV0aW4JaW5zdWx0ZQphYnJ1dGkJaW5zdWx0ZQ==';

  const BAD_WORDS = (function () {
    const bytes = Uint8Array.from(atob(BAD_WORDS_DATA), function (c) { return c.charCodeAt(0); });
    const dict = {};
    new TextDecoder('utf-8').decode(bytes).split('\n').forEach(function (line) {
      if (!line) return;
      const sep = line.indexOf('\t');
      dict[line.slice(0, sep)] = line.slice(sep + 1);
    });
    return dict;
  })();

  /* ── Fonctions de filtrage ── */
  function hasBadWords(text) {
    const lowerText = text.toLowerCase();
    for (const [badWord, category] of Object.entries(BAD_WORDS)) {
      const regex = new RegExp('\\b' + badWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      if (regex.test(lowerText)) return { found: true, word: badWord, category: category };
      if (lowerText.includes(badWord.toLowerCase())) return { found: true, word: badWord, category: category };
    }
    return { found: false };
  }

  function censorMessage(text) {
    let censored = text;
    for (const [badWord] of Object.entries(BAD_WORDS)) {
      const regex = new RegExp('\\b' + badWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
      censored = censored.replace(regex, '***');
      const simpleRegex = new RegExp(badWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      censored = censored.replace(simpleRegex, '***');
    }
    return censored;
  }

  function showTemporaryNotification(message, isSuccess) {
    const notification = document.createElement('div');
    notification.className = 'chat-notification' + (isSuccess ? ' success' : '');
    notification.textContent = message;
    notification.style.cssText = `
      position: absolute;
      bottom: 100%;
      left: 50%;
      transform: translateX(-50%);
      margin-bottom: 10px;
      background: ${isSuccess ? 'rgba(74, 222, 128, 0.9)' : 'rgba(248, 113, 113, 0.9)'};
      color: white;
      padding: 6px 14px;
      border-radius: 8px;
      font-size: 0.8rem;
      animation: fadeIn 0.3s ease;
      white-space: nowrap;
      z-index: 10;
    `;
    const chatFooter = document.querySelector('.chat-footer');
    if (chatFooter) {
      chatFooter.style.position = 'relative';
      chatFooter.appendChild(notification);
      setTimeout(() => {
        notification.style.opacity = '0';
        notification.style.transition = 'opacity 0.3s ease';
        setTimeout(() => notification.remove(), 300);
      }, 3000);
    }
  }

  /* ── Fonctions Rôles (remplace l'ancien système admins) ── */
  async function fetchUserRoles() {
    try {
      const now = Date.now();
      if (rolesCache && (now - rolesCacheTime) < ROLES_CACHE_DURATION) return rolesCache;
      const url = SUPABASE_URL + '/rest/v1/user_roles?select=user_id,role_id';
      const res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 15000);
      if (res.status === 404) { rolesCache = []; rolesCacheTime = now; userRoles = []; return []; }
      if (!res.ok) throw new Error('Erreur chargement rôles (' + res.status + ')');
      const roles = await res.json();
      rolesCache = roles || [];
      rolesCacheTime = now;
      userRoles = (roles || []).map(function (r) { return r.user_id; });
      return roles || [];
    } catch (err) {
      console.error('Erreur chargement rôles:', err);
      if (!rolesCache) { rolesCache = []; userRoles = []; }
      return rolesCache;
    }
  }

  /* Roles: 1=user, 2=moderator, 3=admin, 4=owner (table 'roles') */
  function isAdminUser(userId) {
    if (!userId) return false;
    // Check if user has role 'admin' or 'owner' in user_roles
    if (!rolesCache) return false;
    return rolesCache.some(function (r) { return r.user_id === userId && (r.role_id === 3 || r.role_id === 4); });
  }

  function getUserRole(userId) {
    if (!userId || !rolesCache) return null;
    const entry = rolesCache.find(function (r) { return r.user_id === userId; });
    return entry ? entry.role_id : null;
  }

  function canModerate(userId) {
    if (!userId) return false;
    const role = getUserRole(userId);
    return role === 2 || role === 3 || role === 4;
  }

  async function isUserBanned(userId) {
    try {
      // Délégué au module Deblock (chec fail-open si la table est absente)
      return !!(await Deblock.checkBan(userId));
    } catch (err) { console.error('Erreur vérification bannissement:', err); return false; }
  }

  async function banChatUser(userId, reason) {
    const currentUser = Deblock.getUser();
    if (!currentUser || !isAdminUser(currentUser.id)) {
      showTemporaryNotification('❌ Seul un admin peut bannir');
      return;
    }
    try {
      await Deblock.banUser(userId, reason || 'Comportement inapproprié');
      const messagesToRemove = chatMessages.filter(function (m) { return m.user_id === userId; });
      messagesToRemove.forEach(function (msg) { removeMessageFromUI(msg.id); });
      showTemporaryNotification('✅ Compte banni !', true);
    } catch (err) {
      console.error('Erreur bannissement:', err);
      showTemporaryNotification('❌ Erreur lors du bannissement');
    }
  }

  async function unbanChatUser(userId) {
    const currentUser = Deblock.getUser();
    if (!currentUser || !isAdminUser(currentUser.id)) {
      showTemporaryNotification('❌ Seul un admin peut débannir');
      return;
    }
    try {
      await Deblock.unbanUser(userId);
      showTemporaryNotification('✅ Compte débanni !', true);
    } catch (err) {
      console.error('Erreur débannissement:', err);
      showTemporaryNotification('❌ Erreur lors du débannissement');
    }
  }

  /* Bandeau plein écran affiché quand un compte vient d'être banni */
  function showBanNotice(ban) {
    var old = document.getElementById('ban-notice');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'ban-notice';
    el.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:10000;' +
      'max-width:min(92vw,460px);background:rgba(248,113,113,0.97);color:#fff;padding:12px 16px;' +
      'border-radius:10px;font-size:0.85rem;line-height:1.45;box-shadow:0 8px 24px rgba(0,0,0,0.35);' +
      'display:flex;gap:12px;align-items:flex-start;animation:fadeIn 0.3s ease;';
    var text = document.createElement('span');
    text.textContent = '🚫 Votre compte a été banni' +
      (ban && ban.reason ? ' : ' + ban.reason : '') +
      '. Vous avez été déconnecté.';
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Fermer');
    close.style.cssText = 'background:none;border:none;color:#fff;cursor:pointer;font-size:0.9rem;padding:0 2px;flex-shrink:0;';
    close.addEventListener('click', function () { el.remove(); });
    el.appendChild(text);
    el.appendChild(close);
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.remove(); }, 15000);
  }

  /* ── Deblock Auth ── */
  function updateDeblockUI() {
    const loginBtn = document.getElementById('deblock-login-btn');
    const userInfo = document.getElementById('deblock-user-info');
    const avatarEl = document.getElementById('deblock-avatar');
    const usernameEl = document.getElementById('deblock-username');

    // Session en attente de 2FA : le site ne l'affiche pas comme ouverte.
    const user = Deblock.getUser() && !mfaPendingFactor ? Deblock.getUser() : null;

    if (user) {
      if (loginBtn) loginBtn.style.display = 'none';
      if (userInfo) {
        userInfo.removeAttribute('hidden');
        userInfo.style.display = 'flex';
      }
      if (avatarEl) {
        const avatarUrl = Deblock.getAvatarUrl();
        if (avatarUrl) avatarEl.src = avatarUrl;
        else avatarEl.removeAttribute('src');
        avatarEl.alt = Deblock.getDisplayName();
      }
      if (usernameEl) usernameEl.textContent = Deblock.getDisplayName();
    } else {
      if (loginBtn) loginBtn.style.display = '';
      if (userInfo) {
        userInfo.setAttribute('hidden', '');
        userInfo.style.display = 'none';
      }
    }

    // Connexion/déconnexion : met à jour l'affichage des hublots (compte requis).
    applyPortholePreference();
    updateChatAuthState();
  }

  /* ── Auth page (Compte Deblock) ── */
  function openAuthPage() {
    // Une nouvelle connexion annule une éventuelle vérification 2FA en attente.
    mfaPendingFactor = null;
    // Reset to login mode
    document.getElementById('deblock-login-mode').hidden = false;
    document.getElementById('deblock-signup-mode').hidden = true;
    document.getElementById('deblock-forgot-mode').hidden = true;
    document.getElementById('deblock-mfa-mode').hidden = true;
    document.getElementById('deblock-mfa-code').value = '';
    document.getElementById('deblock-auth-loading').hidden = true;
    document.getElementById('deblock-login-error').hidden = true;
    document.getElementById('deblock-email').value = '';
    document.getElementById('deblock-password').value = '';
    // Ferme les popups éventuellement ouvertes (détails serveur, joueurs)
    var sm = document.getElementById('server-modal');
    var pm = document.getElementById('players-modal');
    if (sm) sm.hidden = true;
    if (pm) pm.hidden = true;
    document.body.classList.remove('modal-open');
    navigate('compte');
  }

  function showLoginError(msg) {
    const errEl = document.getElementById('deblock-login-error');
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.hidden = false;
  }

  function showAuthLoading(show) {
    document.getElementById('deblock-auth-loading').hidden = !show;
    document.getElementById('deblock-login-mode').hidden = show;
    document.getElementById('deblock-signup-mode').hidden = true;
    document.getElementById('deblock-forgot-mode').hidden = true;
    document.getElementById('deblock-mfa-mode').hidden = true;
  }

  /* ── 2FA : écran de vérification + contrôle du niveau de session ── */
  function showAuthMfa(factorId) {
    mfaPendingFactor = factorId || null;
    document.getElementById('deblock-auth-loading').hidden = true;
    document.getElementById('deblock-login-mode').hidden = true;
    document.getElementById('deblock-signup-mode').hidden = true;
    document.getElementById('deblock-forgot-mode').hidden = true;
    document.getElementById('deblock-login-error').hidden = true;
    const mode = document.getElementById('deblock-mfa-mode');
    if (mode) mode.hidden = false;
    const input = document.getElementById('deblock-mfa-code');
    if (input) {
      input.value = '';
      setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
    }
  }

  /* Après une connexion ou une session restaurée depuis l'URL : détermine si
     le compte a un facteur vérifié alors que la session n'est qu'en aal1. */
  async function checkMfaGate() {
    if (!window.DeblockMFA) { mfaPendingFactor = null; return null; }
    try {
      const res = await DeblockMFA.gate();
      mfaPendingFactor = res && res.needs ? res.factorId : null;
    } catch (e) {
      mfaPendingFactor = null;
    }
    return mfaPendingFactor;
  }

  function mfaText(key) {
    return window.i18n ? window.i18n.t('deblock.' + key) : '';
  }

  async function completeLogin() {
    if (pendingRedirect) {
      redirectHandled = true;
      var target = await Deblock.buildAuthRedirect(pendingRedirect);
      window.location.replace(target);
      return;
    }
    navigate('accueil');
  }

  function readPendingRedirect() {
    pendingRedirect = null;
    try {
      var param = new URLSearchParams(window.location.search).get('redirect');
      if (!param) return null;
      var target = decodeURIComponent(param);
      var allowed = ['https://multi-db-beta.vercel.app', 'https://multidb.vercel.app', 'http://localhost:', 'http://127.0.0.1:'].some(function (origin) {
        return target.indexOf(origin) === 0;
      });
      if (allowed) pendingRedirect = target;
    } catch (e) {
      pendingRedirect = null;
    }
    return pendingRedirect;
  }

  function maybeRedirectToMultiDB() {
    if (redirectHandled) return;
    if (authInFlight || mfaPendingFactor) return;
    if (!pendingRedirect || !Deblock.getUser()) return;
    redirectHandled = true;
    Deblock.buildAuthRedirect(pendingRedirect).then(function (url) {
      window.location.replace(url);
    });
  }

  function initDeblockAuth() {
    readPendingRedirect();
    // Wait for Deblock module to be ready
    Deblock.ready().then(async function () {
      // Session restaurée depuis l'URL (?access_token=…) : elle peut être en
      // aal1 alors que le compte a la 2FA. On vérifie avant toute redirection.
      await checkMfaGate();

      // Initial UI update
      updateDeblockUI();
      fetchUserRoles();
      initProfilePage();

      if (mfaPendingFactor) {
        navigate('compte');
        showAuthMfa(mfaPendingFactor);
        return;
      }

      // Déjà connecté sur MultiCraft-Info et venu de MultiDB → renvoyer les jetons
      maybeRedirectToMultiDB();

      // Listen for auth state changes
      Deblock.onAuthStateChanged(function () {
        maybeRedirectToMultiDB();
        updateDeblockUI();
        if (chatOpen && chatMessagesEl) {
          loadChatMessagesForTab(currentChatTab, currentPrivatePartner);
        }
      });

      // Un compte banni pendant la session → bandeau + la session est coupée par Deblock
      if (Deblock.onBanStateChanged) {
        Deblock.onBanStateChanged(function (ban) {
          if (ban) {
            showBanNotice(ban);
            updateDeblockUI();
            if (chatOpen) closeChat();
          }
        });
      }
    });

    // ── Login modal event listeners ──
    document.addEventListener('click', function (e) {

      // Open auth page
      if (e.target.closest('#deblock-login-btn') || e.target.closest('#chat-widget-login-btn')) {
        e.preventDefault();
        if (Deblock.getUser()) return;
        openAuthPage();
      }

      // Logout
      if (e.target.closest('#deblock-logout-btn')) {
        Deblock.logout().catch(console.error);
        if (chatOpen) {
          closeChat();
        }
      }

      // Switch to signup mode
      if (e.target.closest('#deblock-show-signup')) {
        e.preventDefault();
        document.getElementById('deblock-login-mode').hidden = true;
        document.getElementById('deblock-signup-mode').hidden = false;
        document.getElementById('deblock-login-error').hidden = true;
        document.getElementById('deblock-signup-pseudo').value = '';
        document.getElementById('deblock-signup-email').value = '';
        document.getElementById('deblock-signup-password').value = '';
        document.getElementById('deblock-signup-confirm').value = '';
      }

      // Switch to login mode
      if (e.target.closest('#deblock-show-login')) {
        e.preventDefault();
        document.getElementById('deblock-signup-mode').hidden = true;
        document.getElementById('deblock-login-mode').hidden = false;
        document.getElementById('deblock-login-error').hidden = true;
      }

      // Switch to forgot password mode
      if (e.target.closest('#deblock-show-forgot')) {
        e.preventDefault();
        document.getElementById('deblock-login-mode').hidden = true;
        document.getElementById('deblock-forgot-mode').hidden = false;
        document.getElementById('deblock-login-error').hidden = true;
        document.getElementById('deblock-forgot-email').value = '';
      }

      // Back to login from forgot mode
      if (e.target.closest('#deblock-back-to-login')) {
        e.preventDefault();
        document.getElementById('deblock-forgot-mode').hidden = true;
        document.getElementById('deblock-login-mode').hidden = false;
        document.getElementById('deblock-login-error').hidden = true;
      }

      // Password toggle
      if (e.target.closest('#deblock-password-toggle')) {
        const pwInput = document.getElementById('deblock-password');
        if (pwInput.type === 'password') {
          pwInput.type = 'text';
          e.target.textContent = '🙈';
        } else {
          pwInput.type = 'password';
          e.target.textContent = '👁';
        }
      }
    });

    // ── Login submit ──
    document.getElementById('deblock-login-submit').addEventListener('click', async function () {
      const email = document.getElementById('deblock-email').value.trim();
      const password = document.getElementById('deblock-password').value;
      if (!email || !password) { showLoginError('Veuillez remplir tous les champs.'); return; }
      showAuthLoading(true);
      authInFlight = true;
      try {
        await Deblock.login(email, password);
        const factorId = await checkMfaGate();
        authInFlight = false;
        // Compte avec 2FA : le code est demandé avant de laisser entrer.
        if (factorId) {
          updateDeblockUI();
          showAuthMfa(factorId);
          return;
        }
        await completeLogin();
      } catch (err) {
        authInFlight = false;
        showAuthLoading(false);
        showLoginError(err.message || 'Erreur de connexion');
      }
    });

    // ── 2FA submit ──
    document.getElementById('deblock-mfa-submit').addEventListener('click', async function () {
      const input = document.getElementById('deblock-mfa-code');
      const code = (input ? input.value : '').replace(/\s+/g, '');
      if (!/^\d{6}$/.test(code)) { showLoginError(mfaText('mfaNeedCode')); return; }
      if (!mfaPendingFactor || !window.DeblockMFA) { showLoginError(mfaText('mfaError')); return; }
      const btn = this;
      btn.disabled = true;
      document.getElementById('deblock-login-error').hidden = true;
      try {
        await DeblockMFA.verify(mfaPendingFactor, code);
        mfaPendingFactor = null;
        updateDeblockUI();
        await completeLogin();
      } catch (err) {
        showLoginError(/invalid|code/i.test(String((err && err.message) || '')) ? mfaText('mfaBadCode') : mfaText('mfaError'));
      } finally {
        btn.disabled = false;
      }
    });

    // ── 2FA : annuler et fermer la session en attente ──
    document.getElementById('deblock-mfa-cancel').addEventListener('click', async function (e) {
      e.preventDefault();
      mfaPendingFactor = null;
      try { await Deblock.logout(); } catch (err) { /* ignore */ }
      updateDeblockUI();
      openAuthPage();
    });

    // ── Signup submit ──
    document.getElementById('deblock-signup-submit').addEventListener('click', async function () {
      const pseudo = document.getElementById('deblock-signup-pseudo').value.trim();
      const email = document.getElementById('deblock-signup-email').value.trim();
      const password = document.getElementById('deblock-signup-password').value;
      const confirm = document.getElementById('deblock-signup-confirm').value;
      if (!email || !password) { showLoginError('Veuillez remplir tous les champs.'); return; }
      if (password.length < 6) { showLoginError('Le mot de passe doit contenir au moins 6 caractères.'); return; }
      if (password !== confirm) { showLoginError('Les mots de passe ne correspondent pas.'); return; }
      const consent = document.getElementById('deblock-signup-consent');
      if (consent && !consent.checked) {
        showLoginError(window.i18n ? window.i18n.t('deblock.consentRequired') : 'Veuillez accepter la politique de confidentialité et les conditions d\'utilisation.');
        return;
      }
      showAuthLoading(true);
      try {
        var signupRedirect = pendingRedirect
          ? (window.location.origin + '/compte?redirect=' + encodeURIComponent(pendingRedirect))
          : undefined;
        await Deblock.signUp(email, password, pseudo || null, signupRedirect);
        showAuthLoading(false);
        showLoginError('✅ Compte cr\u00e9\u00e9 ! V\u00e9rifiez votre email pour confirmer votre inscription.');
      } catch (err) {
        showAuthLoading(false);
        showLoginError(err.message || 'Erreur lors de l\'inscription');
      }
    });

    // ── Forgot password submit ──
    document.getElementById('deblock-forgot-submit').addEventListener('click', async function () {
      const email = document.getElementById('deblock-forgot-email').value.trim();
      if (!email) { showLoginError('Veuillez entrer votre email.'); return; }
      showAuthLoading(true);
      try {
        var forgotRedirect = pendingRedirect
          ? (window.location.origin + '/compte?redirect=' + encodeURIComponent(pendingRedirect))
          : undefined;
        await Deblock.sendMagicLink(email, forgotRedirect);
        navigate('accueil');
        showTemporaryNotification('✅ Lien de réinitialisation envoyé par email', true);
      } catch (err) {
        showAuthLoading(false);
        showLoginError(err.message || 'Erreur lors de l\'envoi');
      }
    });

    // ── Allow Enter key to submit ──
    document.getElementById('deblock-password').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') document.getElementById('deblock-login-submit').click();
    });
    document.getElementById('deblock-mfa-code').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') document.getElementById('deblock-mfa-submit').click();
    });
    document.getElementById('deblock-signup-confirm').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') document.getElementById('deblock-signup-submit').click();
    });
    document.getElementById('deblock-forgot-email').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') document.getElementById('deblock-forgot-submit').click();
    });


  }

  /* ── Profile Management ── */
  var profilePageInitialized = false;

  function refreshProfileData() {
    const user = Deblock.getUser();
    if (!user) return;
    const pseudoInput = document.getElementById('profile-pseudo');
    const emailInput = document.getElementById('profile-email');
    if (pseudoInput) pseudoInput.value = Deblock.getDisplayName() || '';
    if (emailInput) emailInput.value = user.email || '';
    // Refresh avatar preview
    const avatarPreviewEl = document.getElementById('profile-avatar-preview');
    if (avatarPreviewEl) {
      const avatarUrl = Deblock.getAvatarUrl();
      if (avatarUrl) avatarPreviewEl.src = avatarUrl;
      else avatarPreviewEl.removeAttribute('src');
    }
    // Clear password fields
    const newPwdInput = document.getElementById('profile-new-password');
    const confirmPwdInput = document.getElementById('profile-confirm-password');
    if (newPwdInput) newPwdInput.value = '';
    if (confirmPwdInput) confirmPwdInput.value = '';
    // Reset delete flow
    const deleteBtn = document.getElementById('profile-delete-btn');
    const deleteCancel = document.getElementById('profile-delete-cancel');
    const deleteConfirm = document.getElementById('profile-delete-confirm');
    if (deleteBtn) deleteBtn.hidden = false;
    if (deleteCancel) deleteCancel.hidden = true;
    if (deleteConfirm) deleteConfirm.hidden = true;
    // Keep local preferences in sync when returning to the profile page.
    applyPortholePreference();
    // Hide status message
    const msgEl = document.getElementById('profile-status-msg');
    if (msgEl) msgEl.hidden = true;
  }

  function initProfilePage() {
    if (profilePageInitialized) return;
    profilePageInitialized = true;

    const profilePage = document.getElementById('page-profil');
    if (!profilePage) return;

    const msgEl = document.getElementById('profile-status-msg');

    /* ── Avatar upload ── */
    (function initAvatarSection() {
      const previewEl   = document.getElementById('profile-avatar-preview');
      const inputEl     = document.getElementById('profile-avatar-input');
      const saveBtn     = document.getElementById('profile-avatar-save');
      const removeBtn   = document.getElementById('profile-avatar-remove');
      const progressWrap = document.getElementById('profile-avatar-progress');
      const progressBar  = progressWrap && progressWrap.querySelector('.profile-avatar-progress-bar');

      const MAX_BYTES = 2 * 1024 * 1024; // 2 Mo
      let pendingFile = null;

      /* Affiche l'avatar actuel */
      function loadCurrentAvatar() {
        if (!previewEl) return;
        const url = Deblock.getAvatarUrl();
        if (url) {
          // Ne jamais réaffecter `src = ''` dans onerror : l'URL vide se résout
          // vers la page elle-même, qui échoue à nouveau et relance onerror en
          // boucle. Cela maintenait le `load` de la page en attente à l'infini.
          previewEl.onerror = function () {
            previewEl.onerror = null;
            previewEl.removeAttribute('src');
          };
          previewEl.src = url;
        } else {
          previewEl.onerror = null;
          previewEl.removeAttribute('src');
        }
      }
      loadCurrentAvatar();

      /* Sélection d'un fichier */
      if (inputEl) {
        inputEl.addEventListener('change', function () {
          const file = inputEl.files && inputEl.files[0];
          if (!file) return;
          if (file.size > MAX_BYTES) {
            showAvatarMsg(window.i18n ? window.i18n.t('profile.avatarTooBig') : '❌ Image trop lourde (max 2 Mo).', false);
            inputEl.value = '';
            return;
          }
          pendingFile = file;
          if (saveBtn) saveBtn.disabled = false;
          /* Aperçu local */
          const reader = new FileReader();
          reader.onload = function (e) {
            if (previewEl) previewEl.src = e.target.result;
          };
          reader.readAsDataURL(file);
        });
      }

      /* Enregistrer */
      if (saveBtn) {
        saveBtn.addEventListener('click', async function () {
          if (!pendingFile) return;
          saveBtn.disabled = true;
          setProgress(10);
          try {
            const avatarUrl = await uploadAvatarWithFallback(pendingFile);
            setProgress(90);
            /* Sauvegarde de l'URL dans les métadonnées Supabase Auth */
            await Deblock.updateProfile({ avatar_url: avatarUrl });
            setProgress(100);
            pendingFile = null;
            inputEl.value = '';
            updateDeblockUI();
            showAvatarMsg(window.i18n ? window.i18n.t('profile.avatarSaved') : '✓ Photo de profil mise à jour !', true);
          } catch (err) {
            showAvatarMsg('❌ ' + (err.message || 'Erreur lors de l\'upload.'), false);
          } finally {
            setTimeout(function () { setProgress(0); progressWrap.hidden = true; }, 1200);
            if (saveBtn) saveBtn.disabled = !pendingFile;
          }
        });
      }

      /* Supprimer */
      if (removeBtn) {
        removeBtn.addEventListener('click', async function () {
          try {
            await Deblock.updateProfile({ avatar_url: '' });
            if (previewEl) previewEl.removeAttribute('src');
            pendingFile = null;
            if (inputEl) inputEl.value = '';
            if (saveBtn) saveBtn.disabled = true;
            updateDeblockUI();
            showAvatarMsg(window.i18n ? window.i18n.t('profile.avatarRemoved') : '✓ Photo supprimée.', true);
          } catch (err) {
            showAvatarMsg('❌ ' + (err.message || 'Erreur.'), false);
          }
        });
      }

      function setProgress(pct) {
        if (!progressWrap || !progressBar) return;
        progressWrap.hidden = pct === 0;
        progressBar.style.width = pct + '%';
      }

      function showAvatarMsg(msg, ok) {
        /* Réutilise la zone de statut globale du profil */
        if (!msgEl) return;
        msgEl.textContent = msg;
        msgEl.hidden = false;
        msgEl.style.color = ok ? 'var(--green, #4ade80)' : 'var(--red, #ef4444)';
        setTimeout(function () { msgEl.hidden = true; }, 4000);
      }

      /* ── Upload : Supabase Storage → fallback CatBox ── */
      async function uploadAvatarWithFallback(file) {
        /* 1. Essai Supabase Storage */
        try {
          const url = await uploadToSupabase(file);
          if (url) return url;
        } catch (e) {
          console.warn('[Avatar] Supabase Storage échoué, bascule sur CatBox :', e.message);
        }
        /* 2. Fallback CatBox */
        return await uploadToCatBox(file);
      }

      async function uploadToSupabase(file) {
        const client = Deblock.getClient();
        if (!client) throw new Error('Client Supabase non disponible');
        const user = Deblock.getUser();
        if (!user) throw new Error('Non authentifié');

        const ext = file.name.split('.').pop() || 'jpg';
        const path = 'avatars/' + user.id + '.' + ext;

        const { error } = await client.storage
          .from('avatars')
          .upload(path, file, { upsert: true, contentType: file.type });

        if (error) throw new Error(error.message);

        const { data } = client.storage.from('avatars').getPublicUrl(path);
        if (!data || !data.publicUrl) throw new Error('URL publique introuvable');
        /* Ajoute un cache-buster pour forcer le rechargement de l'image */
        return data.publicUrl + '?t=' + Date.now();
      }

      async function uploadToCatBox(file) {
        // CatBox bloque le CORS direct depuis le navigateur - on passe par des proxies

        // Proxy 1 : corsproxy.io
        try {
          const f1 = new FormData();
          f1.append('reqtype', 'fileupload');
          f1.append('fileToUpload', file);
          const r1 = await fetch('https://corsproxy.io/?url=https://catbox.moe/user/api.php', { method: 'POST', body: f1 });
          if (r1.ok) { const u1 = (await r1.text()).trim(); if (u1.startsWith('https://')) return u1; }
        } catch (_) {}

        // Proxy 2 : crossorigin.me
        try {
          const f2 = new FormData();
          f2.append('reqtype', 'fileupload');
          f2.append('fileToUpload', file);
          const r2 = await fetch('https://crossorigin.me/https://catbox.moe/user/api.php', { method: 'POST', body: f2 });
          if (r2.ok) { const u2 = (await r2.text()).trim(); if (u2.startsWith('https://')) return u2; }
        } catch (_) {}

        throw new Error('Upload impossible (CORS). Active le bucket Supabase Storage "avatars" pour résoudre ce problème.');
      }
    })();

    function showProfileMsg(msg, isSuccess) {
      if (!msgEl) return;
      msgEl.textContent = msg;
      msgEl.hidden = false;
      msgEl.style.color = isSuccess ? 'var(--green, #4ade80)' : 'var(--red, #ef4444)';
      setTimeout(function () { msgEl.hidden = true; }, 4000);
    }

    // Save pseudo
    document.getElementById('profile-save-pseudo').addEventListener('click', async function () {
      const pseudoInput = document.getElementById('profile-pseudo');
      const newPseudo = pseudoInput ? pseudoInput.value.trim() : '';
      if (!newPseudo) { showProfileMsg('Le pseudo ne peut pas \u00eatre vide.'); return; }
      try {
        await Deblock.updateProfile({ display_name: newPseudo });
        updateDeblockUI();
        showProfileMsg(window.i18n ? window.i18n.t('profile.pseudoChanged') : '\u2713 Pseudo mis \u00e0 jour !', true);
      } catch (err) {
        showProfileMsg((window.i18n ? window.i18n.t('profile.error') : 'Erreur : ') + (err.message || ''));
      }
    });

    // Save email
    document.getElementById('profile-save-email').addEventListener('click', async function () {
      const emailInput = document.getElementById('profile-email');
      const newEmail = emailInput ? emailInput.value.trim() : '';
      if (!newEmail) { showProfileMsg('L\'email ne peut pas \u00eatre vide.'); return; }
      try {
        await Deblock.updateEmail(newEmail);
        showProfileMsg(window.i18n ? window.i18n.t('profile.emailChanged') : '\u2713 Email de confirmation envoy\u00e9.', true);
      } catch (err) {
        showProfileMsg((window.i18n ? window.i18n.t('profile.error') : 'Erreur : ') + (err.message || ''));
      }
    });

    // Save password
    document.getElementById('profile-save-password').addEventListener('click', async function () {
      const newPwdInput = document.getElementById('profile-new-password');
      const confirmPwdInput = document.getElementById('profile-confirm-password');
      const pwd = newPwdInput ? newPwdInput.value : '';
      const confirm = confirmPwdInput ? confirmPwdInput.value : '';
      if (!pwd || pwd.length < 6) { showProfileMsg('Le mot de passe doit contenir au moins 6 caract\u00e8res.'); return; }
      if (pwd !== confirm) { showProfileMsg('Les mots de passe ne correspondent pas.'); return; }
      try {
        await Deblock.updatePassword(pwd);
        if (newPwdInput) newPwdInput.value = '';
        if (confirmPwdInput) confirmPwdInput.value = '';
        showProfileMsg(window.i18n ? window.i18n.t('profile.passwordChanged') : '\u2713 Mot de passe chang\u00e9 !', true);
      } catch (err) {
        showProfileMsg((window.i18n ? window.i18n.t('profile.error') : 'Erreur : ') + (err.message || ''));
      }
    });

    // Enter key on confirm password triggers save
    if (document.getElementById('profile-confirm-password')) {
      document.getElementById('profile-confirm-password').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') document.getElementById('profile-save-password').click();
      });
    }

    /* ── Double authentification (TOTP) ── */
    (function initMfaSection() {
      const api = window.DeblockMFA || null;
      const section = document.querySelector('.profile-mfa-section');
      if (!api || !section) return;

      const badge = document.getElementById('profile-mfa-badge');
      const startBtn = document.getElementById('profile-mfa-start');
      const qrEl = document.getElementById('profile-mfa-qr');
      const secretEl = document.getElementById('profile-mfa-secret');
      const codeInput = document.getElementById('profile-mfa-code');
      const verifyBtn = document.getElementById('profile-mfa-verify');
      const cancelBtn = document.getElementById('profile-mfa-cancel');
      const verifyError = document.getElementById('profile-mfa-verify-error');
      const offInput = document.getElementById('profile-mfa-off-code');
      const offBtn = document.getElementById('profile-mfa-disable');
      const offError = document.getElementById('profile-mfa-off-error');
      const sinceEl = document.getElementById('profile-mfa-since');
      let setupFactor = null;
      let activeFactor = null;

      function mfaText(key) {
        return window.i18n ? window.i18n.t('profile.' + key) : '';
      }
      function setMsg(el, text) {
        if (!el) return;
        el.textContent = text || '';
        el.hidden = !text;
      }
      function setState(state) {
        section.querySelectorAll('[data-mfa-state]').forEach(function (el) {
          el.hidden = el.getAttribute('data-mfa-state') !== state;
        });
        if (badge) badge.hidden = state !== 'on';
      }
      function mfaErrorText(err) {
        const all = String((err && err.code) || '') + ' ' + String((err && err.message) || '');
        if (/invalid|totp|code|verification/i.test(all)) return mfaText('mfaBadCode');
        return mfaText('mfaError');
      }
      function readCode(input) {
        return (input ? input.value : '').replace(/\s+/g, '');
      }
      function paintMfa() {
        api.list().then(function (factors) {
          activeFactor = factors.verified.length ? factors.verified[0].id : null;
          if (setupFactor) return;
          setState(activeFactor ? 'on' : 'off');
          if (!activeFactor) return;
          const raw = factors.verified[0].created_at || factors.verified[0].updated_at || '';
          const date = raw ? new Date(raw) : null;
          if (sinceEl) {
            sinceEl.textContent = date && !isNaN(date.getTime())
              ? mfaText('mfaSince') + date.toLocaleDateString()
              : '';
          }
        }).catch(function () { /* liste indisponible : carte inchangée */ });
      }

      if (startBtn) startBtn.addEventListener('click', function () {
        setMsg(verifyError, '');
        startBtn.disabled = true;
        api.list()
          .then(function (factors) {
            /* Supprime les facteurs non vérifiés d'un essai précédent */
            return Promise.all(factors.unverified.map(function (f) {
              return api.unenroll(f.id).catch(function () { return null; });
            }));
          })
          .then(function () { return api.enroll(); })
          .then(function (res) {
            setupFactor = res.factorId;
            if (qrEl) {
              qrEl.textContent = '';
              if (res.qr) {
                const img = document.createElement('img');
                img.alt = 'QR code';
                img.src = res.qr;
                qrEl.appendChild(img);
              }
            }
            if (secretEl) secretEl.textContent = res.secret || '—';
            setState('setup');
            if (codeInput) {
              codeInput.value = '';
              try { codeInput.focus(); } catch (e) { /* ignore */ }
            }
          })
          .catch(function () { setMsg(verifyError, mfaText('mfaSetupFailed')); })
          .then(function () { startBtn.disabled = false; });
      });

      if (verifyBtn) verifyBtn.addEventListener('click', async function () {
        const code = readCode(codeInput);
        if (!/^\d{6}$/.test(code)) { setMsg(verifyError, mfaText('mfaNeedCode')); return; }
        if (!setupFactor) { setMsg(verifyError, mfaText('mfaError')); return; }
        verifyBtn.disabled = true;
        setMsg(verifyError, '');
        try {
          await api.verify(setupFactor, code);
          activeFactor = setupFactor;
          setupFactor = null;
          if (codeInput) codeInput.value = '';
          setState('on');
          showProfileMsg(mfaText('mfaActive'), true);
          paintMfa();
        } catch (err) {
          setMsg(verifyError, mfaErrorText(err));
        } finally {
          verifyBtn.disabled = false;
        }
      });

      if (cancelBtn) cancelBtn.addEventListener('click', function () {
        const id = setupFactor;
        setupFactor = null;
        setMsg(verifyError, '');
        if (codeInput) codeInput.value = '';
        setState('off');
        if (id) api.unenroll(id).catch(function () { /* ignore */ });
      });

      if (offBtn) offBtn.addEventListener('click', async function () {
        const code = readCode(offInput);
        if (!/^\d{6}$/.test(code)) { setMsg(offError, mfaText('mfaNeedCode')); return; }
        if (!activeFactor) return;
        offBtn.disabled = true;
        setMsg(offError, '');
        try {
          await api.verify(activeFactor, code);
          await api.unenroll(activeFactor);
          activeFactor = null;
          if (offInput) offInput.value = '';
          setState('off');
          showProfileMsg(mfaText('mfaDisabled'), true);
        } catch (err) {
          setMsg(offError, mfaErrorText(err));
        } finally {
          offBtn.disabled = false;
        }
      });

      if (codeInput) codeInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); if (verifyBtn) verifyBtn.click(); }
      });
      if (offInput) offInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); if (offBtn) offBtn.click(); }
      });

      paintMfa();
    })();

    // Delete account flow
    const deleteBtn = document.getElementById('profile-delete-btn');
    const deleteCancel = document.getElementById('profile-delete-cancel');
    const deleteConfirm = document.getElementById('profile-delete-confirm');

    deleteBtn.addEventListener('click', function () {
      deleteBtn.hidden = true;
      if (deleteCancel) deleteCancel.hidden = false;
      if (deleteConfirm) deleteConfirm.hidden = false;
    });

    if (deleteCancel) {
      deleteCancel.addEventListener('click', function () {
        deleteCancel.hidden = true;
        deleteConfirm.hidden = true;
        if (deleteBtn) deleteBtn.hidden = false;
      });
    }

    if (deleteConfirm) {
      deleteConfirm.addEventListener('click', async function () {
        try {
          await Deblock.deleteAccount();
          showProfileMsg(window.i18n ? window.i18n.t('profile.deleted') : '\u2713 Compte supprim\u00e9.', true);
          setTimeout(function () {
            navigate('accueil');
            updateDeblockUI();
          }, 1500);
        } catch (err) {
          showProfileMsg((window.i18n ? window.i18n.t('profile.error') : 'Erreur : ') + (err.message || ''));
          if (deleteCancel) deleteCancel.hidden = true;
          if (deleteConfirm) deleteConfirm.hidden = true;
          if (deleteBtn) deleteBtn.hidden = false;
        }
      });
    }
  }

  /* ── Navigation SPA ── */  /* ── Navigation SPA ── */
  const pages = {
    accueil: document.getElementById('page-accueil'),
    'mises-a-jour': document.getElementById('page-mises-a-jour'),
    serveurs: document.getElementById('page-serveurs'),
    stats: document.getElementById('page-stats'),
    'le-jeu': document.getElementById('page-le-jeu'),
    // Calendrier de l'avent : la section n'existe qu'en décembre (js/advent.js
    // la retire du DOM hors saison, la route /avent retombe alors sur l'accueil).
    avent: document.getElementById('page-avent'),
    profil: document.getElementById('page-profil'),
    compte: document.getElementById('page-compte'),
  };
  const legacyPageRedirects = { 'info-du-jeu': 'le-jeu', telecharger: 'le-jeu' };

  // Titre de l'onglet du navigateur, dérivé des libellés i18n (FR/EN).
  // (Les aperçus serveur de netlify/edge-functions/meta.js restent en français.)
  const PAGE_TITLE_KEYS = {
    accueil: null,
    'mises-a-jour': 'nav.updates',
    serveurs: 'nav.servers',
    stats: 'nav.stats',
    'le-jeu': 'nav.theGame',
    profil: 'nav.profile',
    compte: 'deblock.loginTitle',
  };

  function getPageTitle(pageId) {
    const base = 'MultiCraft Info';
    const key = PAGE_TITLE_KEYS[pageId];
    if (!key) return base;
    const label = (window.i18n && window.i18n.t(key)) || '';
    // Le moteur i18n renvoie la clé telle quelle tant que le dictionnaire n'est
    // pas chargé : dans ce cas on n'affiche que le titre de base (jamais
    // « MultiCraft Info - nav.serveurs » dans l'onglet).
    if (!label || label === key) return base;
    return base + ' - ' + label;
  }

  const navLinks = document.querySelectorAll('[data-nav]');
  const navToggle = document.querySelector('.nav-toggle');
  const mainNav = document.querySelector('.main-nav');

  function navigateTo(pageId) {
    if (!pages[pageId]) return;
    document.title = getPageTitle(pageId);
    Object.values(pages).forEach(function (p) { if (p) p.classList.remove('active'); });
    if (pages[pageId]) pages[pageId].classList.add('active');
    document.querySelectorAll('.nav-link').forEach(function (link) {
      if (link.dataset.nav === pageId) link.classList.add('active');
      else link.classList.remove('active');
    });
    if (mainNav) mainNav.classList.remove('open');
    if (navToggle) { navToggle.classList.remove('open'); navToggle.setAttribute('aria-expanded', 'false'); }
    if (window.AppMenu) window.AppMenu.close();
    if (pageId === 'mises-a-jour' && !updatesLoaded) loadUpdates();
    else if (pageId === 'mises-a-jour') {
      const targetFolder = requestedUpdateFolder();
      if (updatesLoaded) setUpdateOpen(targetFolder, false);
      focusUpdatePost(targetFolder);
    }
    if (pageId === 'le-jeu' && !datacentersLoaded) renderDatacenters();
    if (pageId === 'serveurs' && !serversLoaded) loadServers();
    if (pageId === 'stats' && !statsLoaded) loadStats();
    if (pageId === 'le-jeu' && !downloadsLoaded) loadDownloads();
    if (pageId === 'le-jeu') loadUserLocation();
    if (pageId === 'profil') {
      document.getElementById('app').style.display = 'none';
      refreshProfileData();
    } else {
      document.getElementById('app').style.display = '';
    }
    // Lien de partage : focusUpdatePost place la fiche, on ne remonte pas en haut.
    if (!(pageId === 'mises-a-jour' && requestedUpdateFolder())) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    updateScrollTopBtn();
  }

  function pagePath(pageId) {
    // La langue par défaut du site (fr) n'apparaît pas dans l'URL ; les autres
    // langues utilisent leur code comme préfixe (/en/…, /ja/…, /pt-BR/…).
    const lang = (window.i18n && window.i18n.lang) || 'fr';
    const defaultLang = (window.i18n && window.i18n.defaultLang) || 'fr';
    const langPrefix = lang === defaultLang ? '' : '/' + lang;
    if (pageId === 'accueil') return langPrefix || '/';
    return langPrefix + '/' + pageId;
  }

  function currentPageFromPath() {
    const path = (location.pathname || '/').replace(/\/+$/, '') || '/';
    // Retire un éventuel préfixe de langue (/en/…, /ja/…, /pt-BR/…) avant de
    // déterminer la page : /ja/serveurs et /serveurs donnent la même page.
    const segments = path.split('/').filter(Boolean);
    const first = segments[0];
    const rest = (first && window.i18n && window.i18n.isLang(first)) ? segments.slice(1) : segments;
    if (rest.length === 0) return 'accueil';
    const slug = rest[rest.length - 1];
    return legacyPageRedirects[slug] || slug;
  }

  function navigate(pageId) {
    const target = legacyPageRedirects[pageId] || pageId;
    // 2FA en attente : aucune autre page que l'écran de vérification.
    if (mfaPendingFactor && target !== 'compte') {
      navigateTo('compte');
      showAuthMfa(mfaPendingFactor);
      return;
    }
    if (target === 'compte' && Deblock && Deblock.getUser() && !mfaPendingFactor) {
      history.replaceState(null, '', pagePath('profil'));
      navigateTo('profil');
      return;
    }
    if (!pages[target]) return navigateTo('accueil');
    history.pushState({ page: target }, '', pagePath(target));
    navigateTo(target);
  }

  function handleRoute() {
    const target = currentPageFromPath();
    if (mfaPendingFactor && target !== 'compte') {
      navigateTo('compte');
      showAuthMfa(mfaPendingFactor);
      return;
    }
    if (target === 'compte' && Deblock && Deblock.getUser() && !mfaPendingFactor) {
      history.replaceState(null, '', pagePath('profil'));
      navigateTo('profil');
      return;
    }
    if (pages[target]) navigateTo(target);
    else navigateTo('accueil');
  }

  navLinks.forEach(function (el) {
    el.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(el.dataset.nav);
    });
  });

  window.addEventListener('popstate', handleRoute);

  if (navToggle && mainNav) {
    navToggle.addEventListener('click', function () {
      const open = mainNav.classList.toggle('open');
      navToggle.classList.toggle('open', open);
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }

  /* ── Cursor halo ── */
  const halo = document.getElementById('cursor-halo');
  const size = 100 / 2;
  let haloX = 0, haloY = 0, targetX = 0, targetY = 0, rafId = null;

  function isDesktopPointer() { return window.matchMedia('(hover: hover) and (pointer: fine)').matches; }

  function animateHalo() {
    haloX += (targetX - haloX) * 0.08;
    haloY += (targetY - haloY) * 0.08;
    halo.style.transform = 'translate(' + (haloX - size) + 'px, ' + (haloY - size) + 'px)';
    rafId = requestAnimationFrame(animateHalo);
  }

  function initCursorHalo() {
    if (!isDesktopPointer() || !halo) return;
    document.body.classList.add('cursor-active');
    if (!rafId) rafId = requestAnimationFrame(animateHalo);
    document.addEventListener('mousemove', function (e) { targetX = e.clientX; targetY = e.clientY; });
    document.addEventListener('mouseleave', function () { document.body.classList.remove('cursor-active'); });
    document.addEventListener('mouseenter', function () { if (isDesktopPointer()) document.body.classList.add('cursor-active'); });
  }

  /* ── Markdown parser ── */
  function parseFrontmatter(raw) {
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (!match) return { meta: {}, body: raw.trim() };
    const meta = {};
    match[1].split('\n').forEach(function (line) {
      const idx = line.indexOf(':');
      if (idx === -1) return;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if (val.startsWith('[') && val.endsWith(']')) {
        val = val.slice(1, -1).split(',').map(function (s) { return s.trim().replace(/^["']|["']$/g, ''); }).filter(Boolean);
      } else { val = val.replace(/^["']|["']$/g, ''); }
      meta[key] = val;
    });
    return { meta: meta, body: match[2].trim() };
  }

  function escapeHtml(str) {
    if (str === undefined || str === null) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderMarkdown(md) {
    if (!md) return '';
    const lines = md.split('\n');
    const html = [];
    let inCode = false, codeBuffer = [], listType = null;

    function closeList() { if (listType === 'ul') { html.push('</ul>'); listType = null; } else if (listType === 'ol') { html.push('</ol>'); listType = null; } }

    function inline(text) {
      if (!text) return '';
      return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('```')) {
        closeList();
        if (inCode) { html.push('<pre><code>' + escapeHtml(codeBuffer.join('\n')) + '</code></pre>'); codeBuffer = []; inCode = false; }
        else { inCode = true; }
        continue;
      }
      if (inCode) { codeBuffer.push(line); continue; }
      if (/^---+\$/.test(line.trim())) { closeList(); html.push('<hr>'); continue; }
      const h3 = line.match(/^### (.+)/);
      if (h3) { closeList(); html.push('<h3>' + inline(h3[1]) + '</h3>'); continue; }
      const h2 = line.match(/^## (.+)/);
      if (h2) { closeList(); html.push('<h2>' + inline(h2[1]) + '</h2>'); continue; }
      const bq = line.match(/^> (.+)/);
      if (bq) { closeList(); html.push('<blockquote>' + inline(bq[1]) + '</blockquote>'); continue; }
      const ul = line.match(/^[-*] (.+)/);
      if (ul) { if (listType !== 'ul') { closeList(); html.push('<ul>'); listType = 'ul'; } html.push('<li>' + inline(ul[1]) + '</li>'); continue; }
      const ol = line.match(/^\d+\. (.+)/);
      if (ol) { if (listType !== 'ol') { closeList(); html.push('<ol>'); listType = 'ol'; } html.push('<li>' + inline(ol[1]) + '</li>'); continue; }
      if (line.trim() === '') { closeList(); continue; }
      closeList();
      html.push('<p>' + inline(line) + '</p>');
    }
    closeList();
    if (inCode && codeBuffer.length) html.push('<pre><code>' + escapeHtml(codeBuffer.join('\n')) + '</code></pre>');
    return html.join('\n');
  }

  function formatDate(dateStr) {
    try {
      const d = new Date(dateStr);
      const locale = (window.i18n && window.i18n.lang) || 'fr';
      return d.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    } catch (e) { return dateStr; }
  }

  /* ── Updates loader ── */
  let updatesLoaded = false;
  const updatesContainer = document.getElementById('updates-container');
  const UPDATES_PER_BATCH = 7;
  let updatesAllPosts = [];
  let updatesDisplayed = 0;
  let updatesSentinel = null;
  // Fiche ouverte dans le flux (une seule à la fois) et filtres de recherche.
  let updatesOpenFolder = '';
  let updatesQuery = '';
  let updatesFilter = 'all';
  let updatesFilterLoading = false;
  let updatesFilterToken = 0;
  let updatesObserver = null;
  let updatesScrollHandler = null;
  // Chargement des articles à la demande : un lot à la fois. Le jeton invalide
  // les lots encore en vol quand la page est rechargée (changement de langue).
  let updatesLoadToken = 0;
  let updatesRendering = false;

  /* Code du fichier de traduction à charger pour la langue courante :
     pt-BR → pt, es-MX → es, ja → ja. fr et en n'ont pas de fichier traduit
     (post.md et post-en.md sont les sources). Le breton et le normand n'ont pas
     de traduction : leurs articles restent en français. */
  function updatesLangFile() {
    var lang = String(window.i18n.lang || 'fr').toLowerCase();
    if (lang === 'br' || lang === 'nrm') return 'fr';
    var entry = (window.i18n.languages || []).find(function (l) {
      return String(l.code).toLowerCase() === lang;
    });
    if (entry && entry.file) return entry.file;
    return lang.split('-')[0];
  }
  
  /* Un article manquant ne renvoie pas 404 : _redirects contient un rewrite
     « catch-all » vers index.html, donc /updates/.../post-de.md inexistant
     répond 200 avec le HTML de la page d'accueil. Sans ce contrôle, c'est
     l'index du site qui s'affiche dans les mises à jour. */
  function isMarkdownPost(text) {
    if (typeof text !== 'string' || !text.trim()) return false;
    var head = text.trim().slice(0, 300).toLowerCase();
    return head.indexOf('<!doctype') !== 0 && head.indexOf('<html') !== 0;
  }

  /* Cache local des fiches : le texte d'un article déjà reçu est relu depuis
     localStorage, sans requête. Une entrée expire au bout d'un jour, pour
     qu'une correction du fichier finisse par arriver. Le stockage peut être
     plein ou interdit (navigation privée) : le cache est alors simplement
     ignoré et le réseau fait le travail. */
  const UPDATES_CACHE_KEY = 'mc_updates_posts_v1';
  const UPDATES_CACHE_TTL = 24 * 60 * 60 * 1000;
  const UPDATES_CACHE_MAX_ENTRIES = 40;
  let updatesPostCache = null;

  function updatesCacheRead() {
    if (updatesPostCache) return updatesPostCache;
    updatesPostCache = {};
    try {
      const raw = localStorage.getItem(UPDATES_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') updatesPostCache = parsed;
    } catch (e) { /* stockage indisponible ou illisible */ }
    return updatesPostCache;
  }

  function updatesCacheWrite(cache) {
    try {
      localStorage.setItem(UPDATES_CACHE_KEY, JSON.stringify(cache));
      return;
    } catch (e) { /* quota plein : on garde les entrées les plus récentes */ }
    const keys = Object.keys(cache).sort(function (a, b) {
      return (cache[b].t || 0) - (cache[a].t || 0);
    }).slice(0, UPDATES_CACHE_MAX_ENTRIES);
    const smaller = {};
    keys.forEach(function (key) { smaller[key] = cache[key]; });
    updatesPostCache = smaller;
    try { localStorage.setItem(UPDATES_CACHE_KEY, JSON.stringify(smaller)); } catch (e2) { /* ignore */ }
  }

  function updatesCacheGet(path) {
    const cache = updatesCacheRead();
    const entry = cache[path];
    if (!entry || typeof entry.text !== 'string') return null;
    if (typeof entry.t !== 'number' || (Date.now() - entry.t) > UPDATES_CACHE_TTL) {
      delete cache[path];
      return null;
    }
    return entry.text;
  }

  function updatesCacheSet(path, text) {
    const cache = updatesCacheRead();
    cache[path] = { t: Date.now(), text: text };
    updatesCacheWrite(cache);
  }

  /* Renvoie { text } quand le fichier est lisible, { text: null, retry: true }
     quand le réseau a échoué (coupure, 5xx) et { text: null } quand le fichier
     n'existe pas. La différence compte sur un téléphone : une coupure ne doit
     pas faire disparaître la fiche de la liste. */
  async function fetchUpdatePost(folder, fileName) {
    const path = '/updates/' + folder + '/' + fileName;
    const cached = updatesCacheGet(path);
    if (cached && isMarkdownPost(cached)) return { text: cached };
    try {
      const res = await fetch(path);
      if (!res.ok) return { text: null, retry: res.status >= 500 || res.status === 429 };
      const text = await res.text();
      if (!isMarkdownPost(text)) {
        console.warn('[updates] ' + folder + '/' + fileName + ' : contenu HTML ignoré');
        return { text: null };
      }
      updatesCacheSet(path, text);
      return { text: text };
    } catch (e) { return { text: null, retry: true }; }
  }

  /* ── Index des mises à jour ──
     updates/index.json est écrit par scripts/translate-updates.mjs : il donne la
     date et les langues de chaque fiche. La liste est construite à partir de cet
     index, et le texte d'un article (post.md ou sa traduction) n'est téléchargé
     qu'au moment où sa fiche s'affiche. Avant, les 58 articles partaient tous en
     même temps au chargement de la page. Le manifeste reste la source de vérité
     de la liste : une fiche absente du manifeste n'est pas affichée. */
  async function fetchUpdatesIndex() {
    try {
      const res = await fetch('/updates/index.json');
      if (!res.ok) return null;
      const list = await res.json();
      if (!Array.isArray(list)) return null;
      const byId = {};
      list.forEach(function (entry) {
        if (entry && entry.slug) byId[entry.slug] = entry;
      });
      return byId;
    } catch (e) { return null; }
  }

  /* ── Taille des images et vignettes ──
     updates/media.json est écrit par scripts/optimize-updates-images.py : il
     donne la taille d'origine de chaque fichier et les variantes WebP écrites
     à côté (1.png.480.webp, 1.png.1280.webp). Une fiche ajoutée depuis n'a pas
     d'entrée : son image d'origine s'affiche, simplement sans vignette. */
  let updatesMedia = null;

  async function fetchUpdatesMedia() {
    try {
      const res = await fetch('/updates/media.json');
      if (!res.ok) return null;
      const data = await res.json();
      return data && typeof data === 'object' ? data : null;
    } catch (e) { return null; }
  }

  function updateMediaEntry(folder, file, dir) {
    if (!updatesMedia) return null;
    const entry = updatesMedia[folder + '/' + (dir || 'images') + '/' + file];
    return entry && typeof entry === 'object' ? entry : null;
  }

  /* Balise d'une image de fiche. Les variantes WebP partent en srcset : le
     navigateur prend la 480 px dans la grille et la 1 280 px pour une image
     seule. width/height réservent la place avant le chargement, donc la page
     ne saute plus quand les images arrivent. data-full est la version du zoom. */
  function updateImageHtml(folder, file, count) {
    const single = count === 1;
    const base = '/updates/' + folder + '/images/' + file;
    const entry = updateMediaEntry(folder, file);
    if (!entry) {
      return '<img src="' + base + '" alt="" loading="lazy" decoding="async">';
    }
    const candidates = Array.isArray(entry.v) ? entry.v.map(function (v) {
      return { url: base + '.' + v[0] + '.webp', width: v[0] };
    }) : [];
    if (!candidates.length) {
      return '<img src="' + base + '" width="' + entry.w + '" height="' + entry.h +
        '" alt="" loading="lazy" decoding="async">';
    }
    const full = candidates[candidates.length - 1].url;
    const srcset = candidates.map(function (c) { return c.url + ' ' + c.width + 'w'; }).join(', ');
    // Largeur affichée, pour que le navigateur choisisse la bonne vignette :
    // 520 px pour une image seule, sinon la largeur d'une colonne de la grille.
    const sizes = single
      ? '(max-width: 768px) calc(100vw - 3rem), 520px'
      : '(max-width: 768px) calc(100vw - 3rem), calc((100vw - 8rem) / ' + count + ')';
    return '<img src="' + full + '" srcset="' + srcset + '" sizes="' + sizes +
      '" width="' + entry.w + '" height="' + entry.h +
      '" alt="" loading="lazy" decoding="async" data-full="' + full + '">';
  }

  /* Balise d'une vidéo de fiche. Les versions allégées sont écrites par
     scripts/optimize-updates-videos.py : 1.mp4.light.mp4 et une image d'arrêt.
     Une vidéo ordinaire attend le clic (preload="none") ; un GIF converti
     tourne tout seul, en silence et en boucle, comme avant la conversion. */
  function updateVideoHtml(folder, file, dir) {
    // Les vidéos d'une fiche vivent dans « videos/ » (champ videos du
    // frontmatter) ; une vidéo listée dans « images/ » reste acceptée.
    const kind = dir === 'videos' ? 'videos' : 'images';
    const prefix = '/updates/' + folder + '/' + kind + '/';
    const base = prefix + file;
    const entry = updateMediaEntry(folder, file, kind);
    const dims = entry ? ' width="' + entry.w + '" height="' + entry.h + '"' : '';
    if (!entry || typeof entry.light !== 'string') {
      return '<video src="' + base + '" controls preload="metadata" playsinline' + dims + '></video>';
    }
    const poster = typeof entry.poster === 'string' ? ' poster="' + prefix + entry.poster + '"' : '';
    if (entry.loop) {
      // Un GIF doit bouger tout seul : avec preload="none" le navigateur
      // affiche l'image d'arrêt et ne démarre pas la lecture.
      return '<video src="' + prefix + entry.light + '"' + poster +
        ' autoplay muted loop playsinline preload="auto" data-autoplay="1"' + dims + '></video>';
    }
    return '<video src="' + prefix + entry.light + '"' + poster +
      ' controls playsinline preload="none"' + dims + '></video>';
  }

  /* Fichiers d'un article, dans l'ordre de préférence : langue courante, puis
     anglais, puis français. Le fichier anglais s'appelle « post-en.md » (les
     autres sont « post.<langue>.md »). availableLangs vient de l'index : il évite
     de demander une traduction qui n'existe pas, car une requête manquante ne
     renvoie pas 404 mais la page d'accueil (voir isMarkdownPost). */
  function updateCandidateFiles(post) {
    var langFile = updatesLangFile();
    if (langFile === 'fr') return ['post.md'];
    var langs = post.availableLangs;
    var has = function (code) { return !langs || langs.indexOf(code) !== -1; };
    var files = [];
    if (langFile === 'en') {
      // Deux orthographes existent pour l'anglais. L'index ne connaît que
      // « post.en.md » : quand il ne la liste pas, on essaie « post-en.md »
      // d'abord, pour éviter une requête qui répond la page d'accueil.
      if (has('en')) files.push('post.en.md', 'post-en.md');
      else files.push('post-en.md', 'post.en.md');
    } else if (has(langFile)) {
      files.push('post.' + langFile + '.md', 'post-en.md');
    } else {
      files.push('post-en.md');
    }
    files.push('post.md');
    return files.filter(function (file, i) { return files.indexOf(file) === i; });
  }

  /* Télécharge et analyse le texte d'un article, une seule fois.
     « ok »    : fiche prête à afficher ;
     « missing » : aucun fichier lisible, la fiche est retirée de la liste ;
     « retry »   : coupure réseau, la fiche reste dans la liste et sera
                   retentée (deux essais, puis abandon). */
  async function loadUpdatePostBody(post) {
    if (post.bodyLoaded) return post.bodyOk ? 'ok' : 'missing';
    post.bodyLoaded = true;
    const candidates = updateCandidateFiles(post);
    let networkError = false;
    for (let i = 0; i < candidates.length; i++) {
      const result = await fetchUpdatePost(post.folder, candidates[i]);
      if (result.retry) networkError = true;
      if (!result.text) continue;
      const parsed = parseFrontmatter(result.text);
      post.body = parsed.body;
      post.title = parsed.meta.title || post.title;
      post.date = parsed.meta.date || post.date || post.folder.split('-').slice(0, 3).join('-');
      post.images = Array.isArray(parsed.meta.images) ? parsed.meta.images : parsed.meta.images ? [parsed.meta.images] : [];
      post.videos = Array.isArray(parsed.meta.videos) ? parsed.meta.videos : parsed.meta.videos ? [parsed.meta.videos] : [];
      post.bodyOk = true;
      return 'ok';
    }
    if (networkError) {
      post.loadAttempts = (post.loadAttempts || 0) + 1;
      if (post.loadAttempts <= 2) {
        post.bodyLoaded = false;
        return 'retry';
      }
    }
    post.bodyOk = false;
    post.bodyLoaded = true;
    return 'missing';
  }

  async function loadUpdates() {
    const token = ++updatesLoadToken;
    updatesRendering = false;
    resetUpdateChats();
    updatesOpenFolder = requestedUpdateFolder();
    // Sur un téléphone lent, le manifeste et l'index mettent plusieurs secondes :
    // la zone des mises à jour ne doit pas rester vide pendant ce temps.
    if (updatesContainer && !updatesContainer.querySelector('.update-post')) {
      updatesContainer.innerHTML = '';
      ensureUpdatesSentinel();
    }
    try {
      const manifestRes = await fetch('/updates/manifest.json');
      if (!manifestRes.ok) throw new Error('Manifest introuvable');
      const folders = await manifestRes.json();
      if (token !== updatesLoadToken) return;
      const extra = await Promise.all([fetchUpdatesIndex(), fetchUpdatesMedia()]);
      if (token !== updatesLoadToken) return;
      const indexById = extra[0];
      updatesMedia = extra[1];
      refreshUpdateChatCounts(token);

      const posts = folders.map(function (folder) {
        const entry = indexById && indexById[folder];
        return {
          folder: folder,
          date: (entry && entry.date) || '',
          title: (entry && entry.title) || folder,
          availableLangs: entry && Array.isArray(entry.availableLangs) ? entry.availableLangs : null,
          images: [],
          body: '',
          bodyLoaded: false,
          bodyOk: false,
        };
      });

      // Index ancien ou incomplet : une fiche sans date doit être lue pour
      // garder le bon ordre (6 fiches aujourd'hui).
      const undated = posts.filter(function (p) { return !p.date; });
      if (undated.length) {
        await Promise.all(undated.map(loadUpdatePostBody));
        if (token !== updatesLoadToken) return;
      }

      updatesAllPosts = posts
        .filter(function (p) { return !p.bodyLoaded || p.bodyOk; })
        .sort(function (a, b) {
          // Une fiche sans date (coupure réseau au chargement) va en fin de liste
          // au lieu de fausser le tri.
          const dateA = a.date ? new Date(a.date).getTime() : 0;
          const dateB = b.date ? new Date(b.date).getTime() : 0;
          return dateB - dateA;
        });
      updatesDisplayed = 0;
      removeUpdatesSentinel();
      updatesContainer.innerHTML = '';
      if (updatesAllPosts.length === 0) {
        updatesContainer.innerHTML = '<div class="empty-state"><p>' + window.i18n.t('updates.empty') + '</p></div>';
      } else {
        bindLightbox();
        bindUpdatesShare();
        bindUpdateChat();
        ensureUpdatesSentinel();
        await renderUpdatesBatch();
        if (token !== updatesLoadToken) return;
      }
      updatesLoaded = true;
      focusUpdatePost(requestedUpdateFolder());
      if (updatePostHasFilter()) runUpdatesFilter();
    } catch (err) {
      console.error(err);
      if (token !== updatesLoadToken) return;
      updatesContainer.innerHTML = '<div class="error-state error-state-block"><p>' + window.i18n.t('updates.error') + '</p><p class="error-actions"><button type="button" class="btn btn-primary" data-updates-retry>' + window.i18n.t('updates.retry') + '</button></p></div>';
    }
  }

  async function renderUpdatesBatch() {
    if (!updatesContainer || updatesRendering) return;
    if (updatesDisplayed >= updatesAllPosts.length) return;
    const token = updatesLoadToken;
    updatesRendering = true;
    // Le bouton « Charger plus » reste visible pendant le chargement.
    const moreBtn = updatesSentinel ? updatesSentinel.querySelector('[data-updates-more]') : null;
    if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = window.i18n.t('updates.loadingMore'); }
    try {
      const slice = updatesAllPosts.slice(updatesDisplayed, updatesDisplayed + UPDATES_PER_BATCH);
      let results = await Promise.all(slice.map(loadUpdatePostBody));
      if (token !== updatesLoadToken) return;

      // Coupure réseau passagère (fréquent sur un téléphone) : un second essai
      // tout de suite, au lieu d'abandonner la fiche.
      if (results.indexOf('retry') !== -1) {
        await new Promise(function (resolve) { setTimeout(resolve, 700); });
        if (token !== updatesLoadToken) return;
        results = await Promise.all(slice.map(loadUpdatePostBody));
        if (token !== updatesLoadToken) return;
      }

      // Fiche introuvable (dossier supprimé, fichier absent) : on la retire de la
      // liste, comme avant où ces fiches n'étaient jamais affichées. Une fiche
      // encore en attente de réseau, elle, reste dans la liste.
      const missing = slice.filter(function (post, i) { return results[i] === 'missing'; });
      if (missing.length) {
        const missingSet = new Set(missing);
        updatesAllPosts = updatesAllPosts.filter(function (post) { return !missingSet.has(post); });
      }
      const next = slice.filter(function (post, i) { return results[i] === 'ok'; });
      if (!next.length) {
        if (updatesDisplayed >= updatesAllPosts.length && !updatesContainer.querySelector('.update-post')) {
          updatesContainer.innerHTML = '<div class="empty-state"><p>' + window.i18n.t('updates.empty') + '</p></div>';
        } else if (missing.length) {
          rearmUpdatesSentinel();
        }
        return;
      }

      const fragment = document.createDocumentFragment();
      next.forEach(function (post) {
        const tmp = document.createElement('div');
        tmp.innerHTML = renderUpdatePost(post);
        while (tmp.firstElementChild) fragment.appendChild(tmp.firstElementChild);
      });
      // Insertion avant le sentinel : il garde sa place sous les nouvelles fiches.
      updatesContainer.insertBefore(fragment, updatesSentinel);
      bindGifAutoplay(updatesContainer);
      updatesDisplayed += next.length;
      paintUpdateChatCounts();
      if (updatesDisplayed < updatesAllPosts.length) rearmUpdatesSentinel();
      else removeUpdatesSentinel();
      applyUpdatesFilter(false);
    } catch (err) {
      console.error('Erreur de rendu des mises à jour', err);
      // Sans ce réarmement, une erreur laisserait la liste arrêtée pour de bon.
      rearmUpdatesSentinel();
    } finally {
      updatesRendering = false;
    }
  }

  /* Le chargement se fait désormais par un bouton explicite « Charger plus » :
     plus de chargement automatique au défilement, la page reste sous contrôle. */
  function rearmUpdatesSentinel() {
    removeUpdatesSentinel();
    ensureUpdatesSentinel();
  }

  /* Un GIF converti doit tourner dès qu'il entre à l'écran. L'attribut autoplay
     suffit presque toujours ; cet observateur force la lecture quand le
     navigateur l'a différée, et ne télécharge rien avant que la fiche
     approche de la zone visible. */
  let updatesGifObserver = null;
  function bindGifAutoplay(root) {
    if (!root || !root.querySelectorAll) return;
    const videos = root.querySelectorAll('video[data-autoplay]');
    if (!videos.length) return;
    if (!('IntersectionObserver' in window)) {
      videos.forEach(function (v) { if (v.play) v.play().catch(function () {}); });
      return;
    }
    if (!updatesGifObserver) {
      updatesGifObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          const video = entry.target;
          if (video.play) video.play().catch(function () {});
          updatesGifObserver.unobserve(video);
        });
      }, { rootMargin: '200px 0px' });
    }
    videos.forEach(function (video) {
      if (video.paused) updatesGifObserver.observe(video);
    });
  }

  function ensureUpdatesSentinel() {
    if (!updatesContainer || updatesSentinel) return;
    if (updatesDisplayed >= updatesAllPosts.length) return;
    updatesSentinel = document.createElement('div');
    updatesSentinel.className = 'updates-sentinel updates-load-more-wrap';
    updatesSentinel.innerHTML = '<button type="button" class="btn btn-secondary updates-load-more" data-updates-more>' + escapeHtml(window.i18n.t('updates.loadMore')) + '</button>' +
      '<p class="updates-load-more-count">' + escapeHtml(window.i18n.t('updates.loadedCount', { shown: updatesDisplayed, total: updatesAllPosts.length })) + '</p>';
    updatesContainer.appendChild(updatesSentinel);
  }

  function removeUpdatesSentinel() {
    if (updatesSentinel) { updatesSentinel.remove(); updatesSentinel = null; }
  }

  /* ── Partage d'une mise à jour ──
     Un lien de partage pointe vers /mises-a-jour?update=<dossier>. La page
     affiche la liste habituelle puis défile jusqu'à la fiche visée. Un
     paramètre qui ne correspond à aucune fiche du manifeste est ignoré. */
  function requestedUpdateFolder() {
    try {
      return (new URLSearchParams(location.search).get('update') || '').trim();
    } catch (e) { return ''; }
  }

  function updateShareUrl(folder) {
    return location.origin + pagePath('mises-a-jour') + '?update=' + encodeURIComponent(folder);
  }

  let updatesFocusToken = 0;

  /* Positionne la fiche en haut de la fenêtre. Le saut doit être instantané :
     style.css met « scroll-behavior: smooth » sur html, donc un scrollTo
     ordinaire s'animerait et n'arriverait jamais (chaque frame relance
     l'animation). On réaligne ensuite pendant 8 s, le temps que les images
     des fiches précédentes se chargent et décalent la fiche vers le bas. Le
     suivi s'arrête dès que l'utilisateur fait défiler la page lui-même. */
  function alignUpdatePost(post, token) {
    const deadline = Date.now() + 8000;
    const step = function () {
      if (token !== updatesFocusToken || !post.isConnected) return;
      const top = Math.max(Math.round(post.getBoundingClientRect().top + window.scrollY - 80), 0);
      if (Math.abs(window.scrollY - top) > 1) scrollInstantly(top);
      if (Date.now() < deadline) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* Défilement sans animation : l'attribut inline « scroll-behavior: auto »
     neutralise le « scroll-behavior: smooth » global pendant l'appel. */
  function scrollInstantly(top) {
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, top);
    if (previous) root.style.scrollBehavior = previous;
    else root.style.removeProperty('scroll-behavior');
  }

  async function focusUpdatePost(folder) {
    if (!folder || !updatesContainer || updatesAllPosts.length === 0) return;
    const loadToken = updatesLoadToken;
    const page = pages['mises-a-jour'];
    // Page masquée : aucune position à mesurer, on attend qu'elle soit affichée.
    if (page && !page.classList.contains('active')) return;
    // La position de la fiche change quand un article introuvable est retiré de
    // la liste : on la recherche à chaque tour au lieu de garder son index.
    let guard = 0;
    while (guard < updatesAllPosts.length + 2) {
      const target = updatesAllPosts.findIndex(function (post) { return post.folder === folder; });
      if (target === -1) return;
      if (updatesDisplayed > target) break;
      const before = updatesDisplayed;
      await renderUpdatesBatch();
      if (loadToken !== updatesLoadToken) return;
      if (updatesDisplayed === before) break;
      guard++;
    }
    let post = null;
    const articles = updatesContainer.querySelectorAll('.update-post');
    for (let i = 0; i < articles.length; i++) {
      if (articles[i].dataset.folder === folder) { post = articles[i]; break; }
    }
    if (!post) return;
    setUpdateOpen(folder, false);
    const token = ++updatesFocusToken;
    post.classList.add('update-post--target');
    const stop = function () { updatesFocusToken++; };
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    alignUpdatePost(post, token);
    setTimeout(function () { post.classList.remove('update-post--target'); }, 4000);
    setTimeout(function () {
      post.classList.remove('update-post--target');
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    }, 8200);
  }

  function shareUpdate(folder, btn) {
    if (!folder) return;
    const url = updateShareUrl(folder);
    const done = function () {
      if (!btn) return;
      const label = btn.querySelector('.update-share-label') || btn;
      const original = window.i18n.t('updates.share');
      label.textContent = window.i18n.t('updates.shareCopied');
      btn.classList.add('is-copied');
      if (btn._shareTimer) clearTimeout(btn._shareTimer);
      btn._shareTimer = setTimeout(function () {
        label.textContent = original;
        btn.classList.remove('is-copied');
      }, 2200);
    };
    const fallback = function () { fallbackCopyText(url); done(); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, fallback);
    } else {
      fallback();
    }
  }

  let updatesShareBound = false;
  function bindUpdatesShare() {
    if (!updatesContainer || updatesShareBound) return;
    updatesShareBound = true;
    updatesContainer.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      const btn = e.target.closest('.update-share');
      if (btn) { shareUpdate(btn.dataset.folder, btn); return; }
      const toggle = e.target.closest('[data-update-toggle]');
      if (toggle) {
        const folder = toggle.getAttribute('data-update-toggle');
        setUpdateOpen(updatesOpenFolder === folder ? '' : folder, true);
        return;
      }
      const more = e.target.closest('[data-updates-more]');
      if (more) { renderUpdatesBatch(); return; }
      const retry = e.target.closest('[data-updates-retry]');
      if (retry) {
        updatesLoaded = false;
        updatesContainer.innerHTML = '<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span><p>' + escapeHtml(window.i18n.t('updates.loading')) + '</p></div>';
        loadUpdates();
      }
    });

    const searchInput = document.getElementById('updates-search');
    const clearBtn = document.getElementById('updates-search-clear');
    const info = document.getElementById('updates-filter-info');
    let searchTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        updatesQuery = searchInput.value.trim();
        if (info) info.hidden = true;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(runUpdatesFilter, 220);
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (!searchInput) return;
        searchInput.value = '';
        updatesQuery = '';
        searchInput.focus();
        runUpdatesFilter();
      });
    }
    const chips = document.querySelectorAll('[data-updates-filter]');
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        updatesFilter = chip.getAttribute('data-updates-filter') || 'all';
        chips.forEach(function (other) {
          const on = other === chip;
          other.classList.toggle('active', on);
          other.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        runUpdatesFilter();
      });
    });
  }

  /* ── Chat des mises à jour ──
     Chaque fiche a son propre fil de discussion, rangé dans la table
     global_chat sous un canal « update:<dossier> » : il reste ainsi isolé du
     chat global (onglets global, french, english). Le bandeau en bas de la
     fiche ouvre ce fil ; les messages ne sont demandés qu'à ce moment-là. */
  const UPDATE_CHAT_PREFIX = 'update:';
  const UPDATE_CHAT_POLL_MS = 10000;
  let updateChatState = {};
  let updateChatCounts = {};
  let updateChatBound = false;

  function updateChatChannel(folder) {
    return UPDATE_CHAT_PREFIX + folder;
  }

  function getUpdateChatState(folder) {
    if (!updateChatState[folder]) {
      updateChatState[folder] = {
        messages: [],
        loaded: false,
        loading: false,
        error: false,
        open: false,
        sending: false,
        pollTimer: null,
      };
    }
    return updateChatState[folder];
  }

  /* Oublie tous les fils et arrête leur rafraîchissement (liste rechargée ou
     langue changée : les fiches sont reconstruites). */
  function resetUpdateChats() {
    Object.keys(updateChatState).forEach(function (folder) {
      const state = updateChatState[folder];
      if (state.pollTimer) clearInterval(state.pollTimer);
    });
    updateChatState = {};
    updateChatCounts = {};
  }

  function updateChatCountLabel(count) {
    return count > 99 ? '99+' : String(count);
  }

  function updateChatBarHtml(folder) {
    const count = updateChatCounts[folder] || 0;
    return '<section class="update-chat" data-folder="' + escapeHtml(folder) + '">' +
      '<button type="button" class="update-chat-toggle" aria-expanded="false">' +
        '<span class="update-chat-toggle-label">' + escapeHtml(window.i18n.t('updates.chatTitle')) + '</span>' +
        '<span class="update-chat-count"' + (count > 0 ? '' : ' hidden') + '>' + updateChatCountLabel(count) + '</span>' +
        '<span class="update-chat-chevron" aria-hidden="true">▾</span>' +
      '</button>' +
      '<div class="update-chat-panel" hidden>' +
        '<div class="update-chat-messages" aria-live="polite"></div>' +
        '<div class="update-chat-composer"></div>' +
      '</div>' +
    '</section>';
  }

  function updateChatComposerHtml() {
    const user = window.Deblock && Deblock.getUser ? Deblock.getUser() : null;
    if (!user) {
      return '<div class="update-chat-login">' +
        '<span class="update-chat-login-text">' + escapeHtml(window.i18n.t('updates.chatLoginPrompt')) + '</span>' +
        '<button type="button" class="update-chat-login-btn">' + escapeHtml(window.i18n.t('reviews.loginBtn')) + '</button>' +
      '</div>';
    }
    const placeholder = escapeHtml(window.i18n.t('updates.chatPlaceholder'));
    return '<form class="update-chat-form">' +
      '<textarea class="update-chat-input" rows="1" maxlength="500" placeholder="' + placeholder + '" aria-label="' + placeholder + '"></textarea>' +
      '<button type="submit" class="update-chat-send">' + escapeHtml(window.i18n.t('updates.chatSend')) + '</button>' +
      '<p class="update-chat-feedback" role="status" hidden></p>' +
    '</form>';
  }

  /* Le formulaire dépend de la connexion : il est (re)construit à l'ouverture
     du fil et à chaque changement de compte. */
  function refreshUpdateChatComposer(section, force) {
    const composer = section.querySelector('.update-chat-composer');
    if (!composer) return;
    const user = window.Deblock && Deblock.getUser ? Deblock.getUser() : null;
    const authKey = user ? String(user.id) : '';
    if (!force && composer.dataset.auth === authKey && composer.firstElementChild) return;
    composer.dataset.auth = authKey;
    composer.innerHTML = updateChatComposerHtml();
  }

  function buildUpdateChatMessageHtml(msg) {
    const currentUser = window.Deblock && Deblock.getUser ? Deblock.getUser() : null;
    const isSelf = !!(currentUser && msg.user_id === currentUser.id);
    const senderName = msg.username || 'Anonyme';
    let avatarHtml = msg.avatar_url
      ? '<img class="chat-msg-avatar" src="' + escapeHtmlChat(msg.avatar_url) + '" alt="' + escapeHtmlChat(senderName) + '" loading="lazy">'
      : '<div class="chat-msg-avatar" style="background:var(--bg-card);display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:var(--text-muted);border-radius:50%;">' + escapeHtmlChat(senderName.charAt(0).toUpperCase()) + '</div>';
    avatarHtml = chatAvatarHtml(avatarHtml, msg, isSelf);

    const time = msg.created_at ? formatTime(msg.created_at) : '';
    const adminBadge = isAdminUser(msg.user_id) ? ' <span class="update-chat-admin">🛡️ Admin</span>' : '';
    const canDelete = !!(currentUser && (isSelf || isAdminUser(currentUser.id) || canModerate(currentUser.id)));
    const deleteTitle = escapeHtml(window.i18n.t('updates.chatDelete'));
    const deleteBtn = canDelete
      ? '<button type="button" class="update-chat-delete" data-update-msg-id="' + escapeHtmlChat(msg.id) + '" title="' + deleteTitle + '" aria-label="' + deleteTitle + '">🗑️</button>'
      : '';

    return '<div class="chat-msg update-chat-msg' + (isSelf ? ' self' : '') + '" data-update-msg-id="' + escapeHtmlChat(msg.id) + '">' +
      avatarHtml +
      '<div class="chat-msg-content">' +
        '<span class="chat-msg-user">' + escapeHtmlChat(senderName) + adminBadge + '</span>' +
        '<div class="chat-msg-bubble">' + escapeHtmlChat(msg.message) + '</div>' +
        '<span class="chat-msg-time">' + time + (msg.is_edited ? ' (modifié)' : '') + deleteBtn + '</span>' +
      '</div>' +
    '</div>';
  }

  function renderUpdateChat(section, folder, opts) {
    const state = getUpdateChatState(folder);
    const list = section.querySelector('.update-chat-messages');
    if (!list) return;
    const keepScroll = !!(opts && opts.keepScroll);
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
    if (!state.loaded) {
      list.innerHTML = state.error
        ? '<p class="update-chat-status update-chat-status-error">' + escapeHtml(window.i18n.t('updates.chatError')) + '</p>'
        : '<p class="update-chat-status">' + escapeHtml(window.i18n.t('updates.chatLoading')) + '</p>';
      return;
    }
    if (!state.messages.length) {
      list.innerHTML = '<p class="update-chat-status">' + escapeHtml(window.i18n.t('updates.chatEmpty')) + '</p>';
      return;
    }
    list.innerHTML = state.messages.map(buildUpdateChatMessageHtml).join('');
    if (!keepScroll || nearBottom) list.scrollTop = list.scrollHeight;
  }

  async function loadUpdateChat(section, folder, silent) {
    const state = getUpdateChatState(folder);
    if (state.loading) return;
    state.loading = true;
    if (!state.loaded) {
      state.error = false;
      renderUpdateChat(section, folder);
    }
    try {
      const url = SUPABASE_URL + '/rest/v1/global_chat?select=*&channel=eq.' +
        encodeURIComponent(updateChatChannel(folder)) + '&order=created_at.asc&limit=200';
      const res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 15000);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const rows = await res.json();
      const messages = Array.isArray(rows) ? rows : [];
      const signature = function (list) {
        return list.map(function (m) { return m.id + ':' + (m.is_edited ? '1' : '0') + ':' + m.message; }).join('|');
      };
      const changed = signature(messages) !== signature(state.messages);
      state.messages = messages;
      state.loaded = true;
      state.error = false;
      updateChatCounts[folder] = messages.length;
      paintUpdateChatCounts();
      if (changed || !silent) renderUpdateChat(section, folder, { keepScroll: !!silent });
    } catch (err) {
      console.error('Chat des mises à jour : chargement impossible', err);
      if (!state.loaded) {
        state.error = true;
        renderUpdateChat(section, folder);
      }
    } finally {
      state.loading = false;
    }
  }

  function stopUpdateChatPolling(state) {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function toggleUpdateChat(section) {
    const folder = section.dataset.folder;
    if (!folder) return;
    const state = getUpdateChatState(folder);
    const panel = section.querySelector('.update-chat-panel');
    const toggle = section.querySelector('.update-chat-toggle');
    if (!panel || !toggle) return;
    state.open = !state.open;
    section.classList.toggle('is-open', state.open);
    toggle.setAttribute('aria-expanded', state.open ? 'true' : 'false');
    if (!state.open) {
      panel.hidden = true;
      stopUpdateChatPolling(state);
      return;
    }
    panel.hidden = false;
    refreshUpdateChatComposer(section);
    renderUpdateChat(section, folder);
    loadUpdateChat(section, folder, false);
    if (!state.pollTimer) {
      state.pollTimer = setInterval(function () {
        // Page masquée ou fiche recouverte par une autre page : rien à faire.
        if (document.hidden || !section.isConnected || !section.offsetParent) return;
        loadUpdateChat(section, folder, true);
      }, UPDATE_CHAT_POLL_MS);
    }
  }

  function showUpdateChatFeedback(section, text, isError) {
    const el = section.querySelector('.update-chat-feedback');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    el.classList.toggle('is-error', !!isError);
    if (el._feedbackTimer) clearTimeout(el._feedbackTimer);
    el._feedbackTimer = setTimeout(function () { el.hidden = true; }, 4000);
  }

  async function sendUpdateChatMessage(section, folder, form) {
    const input = form.querySelector('.update-chat-input');
    const sendBtn = form.querySelector('.update-chat-send');
    if (!input) return;
    const currentUser = window.Deblock && Deblock.getUser ? Deblock.getUser() : null;
    if (!currentUser) { refreshUpdateChatComposer(section, true); return; }
    const state = getUpdateChatState(folder);
    if (state.sending) return;
    const text = input.value.trim();
    if (!text) return;
    state.sending = true;
    if (sendBtn) sendBtn.disabled = true;
    try {
      if (await isUserBanned(currentUser.id)) {
        showUpdateChatFeedback(section, '❌ Votre compte est banni', true);
        return;
      }
      const badWordCheck = hasBadWords(text);
      if (badWordCheck.found && (badWordCheck.category === 'raciste' || badWordCheck.category === 'homophobe')) {
        showUpdateChatFeedback(section, window.i18n.t('updates.chatBlocked'), true);
        return;
      }
      let finalText = text;
      let warning = '';
      if (badWordCheck.found) {
        finalText = censorMessage(text);
        warning = window.i18n.t('updates.chatCensored');
      }
      const payload = {
        user_id: currentUser.id,
        username: Deblock.getDisplayName().slice(0, 32),
        avatar_url: Deblock.getAvatarUrl(),
        message: finalText,
        channel: updateChatChannel(folder),
      };
      // Même précaution que le chat global : tant que la colonne « cosmetic »
      // n'existe pas en base, on renvoie le message sans elle.
      const cosmeticId = wornCosmeticId();
      const sendCosmetic = cosmeticId && !chatCosmeticColumnMissing;
      let res = await postChatMessage(payload, sendCosmetic ? cosmeticId : '');
      if (res.status === 400 && sendCosmetic) {
        let errorBody = '';
        try { errorBody = await res.clone().text(); } catch (e) { errorBody = ''; }
        if (/cosmetic/i.test(errorBody)) {
          chatCosmeticColumnMissing = true;
          res = await postChatMessage(payload, '');
        }
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const created = await res.json();
      if (created && created.length > 0) {
        const msg = created[0];
        const exists = state.messages.some(function (m) { return String(m.id) === String(msg.id); });
        if (!exists) state.messages.push(msg);
        state.loaded = true;
        state.error = false;
        updateChatCounts[folder] = state.messages.length;
        paintUpdateChatCounts();
        renderUpdateChat(section, folder);
        input.value = '';
        input.style.height = 'auto';
        if (warning) showUpdateChatFeedback(section, warning, false);
      }
    } catch (err) {
      console.error('Chat des mises à jour : envoi impossible', err);
      showUpdateChatFeedback(section, window.i18n.t('updates.chatSendError'), true);
    } finally {
      state.sending = false;
      if (sendBtn) sendBtn.disabled = false;
      if (input.isConnected) input.focus();
    }
  }

  async function deleteUpdateChatMessage(section, folder, msgId) {
    const state = getUpdateChatState(folder);
    const msg = state.messages.find(function (m) { return String(m.id) === String(msgId); });
    const currentUser = window.Deblock && Deblock.getUser ? Deblock.getUser() : null;
    if (!msg || !currentUser) return;
    const allowed = msg.user_id === currentUser.id || isAdminUser(currentUser.id) || canModerate(currentUser.id);
    if (!allowed) return;
    if (!confirm(window.i18n.t('updates.chatDelete') + ' ?')) return;
    try {
      const res = await fetchWithTimeout(SUPABASE_URL + '/rest/v1/global_chat?id=eq.' + encodeURIComponent(msgId), {
        method: 'DELETE',
        headers: getApiHeaders(),
      }, 15000);
      if (!res.ok && res.status !== 404) throw new Error('HTTP ' + res.status);
      state.messages = state.messages.filter(function (m) { return String(m.id) !== String(msgId); });
      updateChatCounts[folder] = state.messages.length;
      paintUpdateChatCounts();
      renderUpdateChat(section, folder, { keepScroll: true });
    } catch (err) {
      console.error('Chat des mises à jour : suppression impossible', err);
      showUpdateChatFeedback(section, window.i18n.t('updates.chatDeleteError'), true);
    }
  }

  /* Nombre de messages par fiche, en une seule requête, pour la pastille du
     bandeau. Purement décoratif : en cas d'échec, le bandeau reste affiché
     sans nombre. */
  async function refreshUpdateChatCounts(token) {
    try {
      const url = SUPABASE_URL + '/rest/v1/global_chat?select=channel&channel=like.' +
        UPDATE_CHAT_PREFIX + '*&limit=2000';
      const res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 15000);
      if (!res.ok) return;
      const rows = await res.json();
      if (token !== updatesLoadToken || !Array.isArray(rows)) return;
      const counts = {};
      rows.forEach(function (row) {
        const channel = row && typeof row.channel === 'string' ? row.channel : '';
        if (channel.indexOf(UPDATE_CHAT_PREFIX) !== 0) return;
        const folder = channel.slice(UPDATE_CHAT_PREFIX.length);
        counts[folder] = (counts[folder] || 0) + 1;
      });
      Object.keys(counts).forEach(function (folder) {
        const state = updateChatState[folder];
        // Un fil déjà ouvert a son compteur exact (limite de 200 messages).
        if (state && state.loaded) return;
        updateChatCounts[folder] = counts[folder];
      });
      paintUpdateChatCounts();
    } catch (err) { /* compteur facultatif */ }
  }

  function paintUpdateChatCounts() {
    if (!updatesContainer) return;
    updatesContainer.querySelectorAll('.update-chat').forEach(function (section) {
      const badge = section.querySelector('.update-chat-count');
      if (!badge) return;
      const count = updateChatCounts[section.dataset.folder] || 0;
      badge.textContent = updateChatCountLabel(count);
      badge.hidden = count <= 0;
    });
  }

  let updateChatAuthBound = false;
  function bindUpdateChat() {
    if (!updatesContainer || updateChatBound) return;
    updateChatBound = true;

    updatesContainer.addEventListener('click', function (e) {
      const target = e.target;
      if (!target || !target.closest) return;
      const toggle = target.closest('.update-chat-toggle');
      if (toggle) {
        const section = toggle.closest('.update-chat');
        if (section) toggleUpdateChat(section);
        return;
      }
      const loginBtn = target.closest('.update-chat-login-btn');
      if (loginBtn) {
        e.preventDefault();
        if (!Deblock.getUser()) openAuthPage();
        return;
      }
      const deleteBtn = target.closest('.update-chat-delete');
      if (deleteBtn) {
        const section = deleteBtn.closest('.update-chat');
        if (section) deleteUpdateChatMessage(section, section.dataset.folder, deleteBtn.getAttribute('data-update-msg-id'));
      }
    });

    updatesContainer.addEventListener('submit', function (e) {
      const form = e.target;
      if (!form || !form.classList || !form.classList.contains('update-chat-form')) return;
      e.preventDefault();
      const section = form.closest('.update-chat');
      if (section) sendUpdateChatMessage(section, section.dataset.folder, form);
    });

    updatesContainer.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const input = e.target;
      if (!input || !input.classList || !input.classList.contains('update-chat-input')) return;
      e.preventDefault();
      const form = input.closest('.update-chat-form');
      if (!form) return;
      if (form.requestSubmit) form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    });

    updatesContainer.addEventListener('input', function (e) {
      const input = e.target;
      if (!input || !input.classList || !input.classList.contains('update-chat-input')) return;
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 120) + 'px';
    });

    // Connexion / déconnexion : le formulaire et le droit de supprimer changent.
    if (window.Deblock && Deblock.onAuthStateChanged && !updateChatAuthBound) {
      updateChatAuthBound = true;
      Deblock.onAuthStateChanged(function () {
        if (!updatesContainer) return;
        updatesContainer.querySelectorAll('.update-chat').forEach(function (section) {
          const folder = section.dataset.folder;
          if (!folder) return;
          refreshUpdateChatComposer(section, section.classList.contains('is-open'));
          const state = updateChatState[folder];
          if (state && state.loaded) renderUpdateChat(section, folder, { keepScroll: true });
        });
      });
    }
  }

  const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov', 'm4v', 'ogv'];
  function isVideoFile(name) {
    const ext = String(name || '').split('.').pop().toLowerCase();
    return VIDEO_EXTENSIONS.indexOf(ext) !== -1;
  }

  /* Texte brut d'un billet (sans balisage Markdown) : sert à l'extrait replié
     et à la recherche plein texte. */
  function updatePostPlainText(post) {
    return String(post && post.body || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[#>*_`~]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function updatePostHasFilter() {
    return updatesFilter !== 'all' || updatesQuery.length > 0;
  }

  function updatePostMatches(post) {
    if (!post) return false;
    const media = (Array.isArray(post.images) ? post.images.length : 0) + (Array.isArray(post.videos) ? post.videos.length : 0);
    if (updatesFilter === 'media' && media === 0) return false;
    if (updatesQuery) {
      const hay = (post.title + ' ' + post.folder + ' ' + (post.date || '') + ' ' + updatePostPlainText(post)).toLowerCase();
      if (hay.indexOf(updatesQuery.toLowerCase()) === -1) return false;
    }
    return true;
  }

  /* Affiche ou masque les fiches selon la recherche et la puce active. */
  function applyUpdatesFilter() {
    if (!updatesContainer) return;
    const active = updatePostHasFilter();
    const posts = updatesContainer.querySelectorAll('.update-post');
    let shown = 0;
    posts.forEach(function (post) {
      const data = updatesAllPosts.filter(function (item) { return item.folder === post.dataset.folder; })[0];
      const ok = !active || updatePostMatches(data);
      post.hidden = !ok;
      if (ok) shown++;
    });
    const info = document.getElementById('updates-filter-info');
    if (!info) return;
    if (!active) { info.hidden = true; info.textContent = ''; return; }
    info.hidden = false;
    info.textContent = shown
      ? window.i18n.t('updates.filterInfo', { shown: shown, total: updatesAllPosts.length })
      : window.i18n.t('updates.filterEmpty');
  }

  /* Quand un filtre est actif, on charge les lots restants pour chercher dans
     tout le manifeste (le clic est explicite, donc ce coût est accepté). */
  async function loadAllUpdatesForFilter(token) {
    if (!updatesAllPosts.length || updatesFilterLoading) return;
    updatesFilterLoading = true;
    try {
      while (token === updatesFilterToken && updatesDisplayed < updatesAllPosts.length) {
        const before = updatesDisplayed;
        await renderUpdatesBatch();
        if (updatesDisplayed === before) break;
      }
    } finally {
      updatesFilterLoading = false;
    }
    if (token === updatesFilterToken) applyUpdatesFilter();
  }

  function runUpdatesFilter() {
    const token = ++updatesFilterToken;
    if (!updatePostHasFilter()) { applyUpdatesFilter(); return; }
    if (!updatesAllPosts.length) return;
    loadAllUpdatesForFilter(token);
  }

  /* Ouvre une fiche et replie les autres. Le bouton becomes « Replier » et
     l'URL garde ?update=<dossier> pour partager ou recharger la fiche ouverte. */
  function setUpdateOpen(folder, push) {
    folder = folder || '';
    updatesOpenFolder = folder;
    if (!updatesContainer) return;
    updatesContainer.querySelectorAll('.update-post').forEach(function (post) {
      const open = post.dataset.folder === folder;
      post.classList.toggle('is-open', open);
      const full = post.querySelector('.update-full');
      if (full) full.hidden = !open;
      const btn = post.querySelector('.update-read-more');
      if (btn) {
        btn.setAttribute('aria-expanded', String(open));
        const label = btn.querySelector('.update-read-more-label');
        if (label) label.textContent = window.i18n.t(open ? 'updates.showLess' : 'updates.readMore');
      }
    });
    if (push) {
      const base = pagePath('mises-a-jour');
      const url = base + (folder ? '?update=' + encodeURIComponent(folder) : '');
      history.pushState({ page: 'mises-a-jour', update: folder }, '', url);
    }
  }

  function renderUpdatePost(post) {
    if (!post) return '';
    let imagesHtml = '';
    const images = Array.isArray(post.images) ? post.images : [];
    const videos = Array.isArray(post.videos) ? post.videos : [];
    if (images.length || videos.length) {
      const imageCount = images.length;
      imagesHtml = '<div class="update-images">' + images.map(function (img) {
        const entry = updateMediaEntry(post.folder, img);
        // Un GIF converti a une version vidéo : il s'affiche comme une vidéo.
        if (isVideoFile(img) || (entry && typeof entry.light === 'string')) {
          return updateVideoHtml(post.folder, img, 'images');
        }
        return updateImageHtml(post.folder, img, imageCount);
      }).join('') + videos.map(function (video) {
        return updateVideoHtml(post.folder, video, 'videos');
      }).join('') + '</div>';
    }
    const open = updatesOpenFolder === post.folder;
    const plain = updatePostPlainText(post);
    const excerpt = plain.length > 190 ? plain.slice(0, 190).replace(/\s+\S*$/, '') + '…' : plain;
    const icon = window.mcIcon || function () { return ''; };
    const readLabel = window.i18n.t(open ? 'updates.showLess' : 'updates.readMore');
    const shareLabel = window.i18n.t('updates.share');
    return '<article class="update-post' + (open ? ' is-open' : '') + '" data-folder="' + escapeHtml(post.folder) + '">' +
      '<div class="update-summary">' +
      '<div class="update-header"><div class="update-meta"><time class="update-date" datetime="' + escapeHtml(post.date) + '">' + formatDate(post.date) + '</time>' +
      '<button type="button" class="update-share" data-folder="' + escapeHtml(post.folder) + '" aria-label="' + escapeHtml(shareLabel) + '" title="' + escapeHtml(shareLabel) + '">' + icon('share') + '<span class="update-share-label">' + escapeHtml(shareLabel) + '</span></button></div>' +
      '<h2 class="update-title">' + escapeHtml(post.title) + '</h2></div>' +
      (excerpt ? '<p class="update-excerpt">' + escapeHtml(excerpt) + '</p>' : '') +
      '</div>' +
      imagesHtml +
      '<div class="update-full"' + (open ? '' : ' hidden') + '><div class="update-body">' + renderMarkdown(post.body) + '</div>' + updateChatBarHtml(post.folder) + '</div>' +
      '<div class="update-summary-foot">' +
      '<button type="button" class="btn btn-primary update-read-more" data-update-toggle="' + escapeHtml(post.folder) + '" aria-expanded="' + (open ? 'true' : 'false') + '"><span class="update-read-more-label">' + escapeHtml(readLabel) + '</span>' + icon('chevron') + '</button>' +
      '</div></article>';
  }

  let lightboxBound = false;
  function bindLightbox() {
    if (!updatesContainer || lightboxBound) return;
    lightboxBound = true;
    updatesContainer.addEventListener('click', function (e) {
      const img = e.target.closest('.update-images img');
      if (!img) return;
      const lb = document.createElement('div');
      lb.className = 'lightbox';
      // Le zoom prend la plus grande variante WebP, pas le fichier d'origine.
      lb.innerHTML = '<img src="' + (img.dataset.full || img.src) + '" alt="' + (img.alt || '') + '">';
      lb.addEventListener('click', function () { lb.remove(); });
      document.body.appendChild(lb);
    });
  }

  /* ── Géolocalisation (ipinfo.io) ── */
  let userGeo = null;
  let userGeoFetched = false;
  let regionNamesEn = null;
  try { regionNamesEn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { regionNamesEn = null; }

  function normalizeGeoText(str) {
    return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function countryCodeToEnglishName(code) {
    if (!code || typeof code !== 'string') return null;
    const c = code.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return null;
    if (regionNamesEn) {
      try {
        const name = regionNamesEn.of(c);
        if (name && name !== c) return name;
      } catch (e) { /* ignore */ }
    }
    return null;
  }

  function loadUserLocation() {
    if (userGeoFetched) return;
    userGeoFetched = true;
    fetchWithTimeout('https://ipinfo.io/json', {}, 8000)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        const city = data && data.city ? data.city : '';
        const region = data && data.region ? data.region : '';
        const country = data && data.country ? countryCodeToEnglishName(data.country) : '';
        if (!city && !region && !country) return;
        userGeo = { city: city, region: region, country: country || '' };
        document.dispatchEvent(new CustomEvent('usergeo'));
      })
      .catch(function (err) {
        console.warn('Géolocalisation indisponible:', err);
      });
  }

  /* ── Datacenters ── */
  let datacentersLoaded = false;
  const dcContainer = document.getElementById('datacenters-container');

  function renderDatacenters() {
    if (!dcContainer) return;
    const pin = window.mcIcon ? window.mcIcon('pin') : '';
    let html = '';
    for (let i = 0; i < DATACENTERS.length; i++) {
      const dc = DATACENTERS[i];
      const safeHost = escapeHtml(dc.host);
      const location = escapeHtml(window.i18n.loc(dc.location));
      const provider = escapeHtml(dc.provider);
      html += '<article class="dc-card dc-card-compact">' +
        '<div class="dc-main"><span class="dc-name">' + safeHost + '</span>' +
        '<span class="dc-location">' + pin + location + '</span></div>' +
        '<span class="dc-provider">' + provider + '</span></article>';
    }
    dcContainer.innerHTML = html;
    datacentersLoaded = true;
  }

  /* ── Téléchargements ── */
  let downloadsLoaded = false;
  let downloadsData = null;
  const androidSelect = document.getElementById('android-version-select');
  const windowsSelect = document.getElementById('windows-version-select');
  const androidBtn = document.getElementById('android-download-btn');
  const windowsBtn = document.getElementById('windows-download-btn');

  function sortVersionsDesc(list) {
    return list.slice().sort(function (a, b) {
      return String(b.version).localeCompare(String(a.version), undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  function populateVersionSelect(selectEl, btnEl, versions) {
    if (!selectEl || !btnEl) return;
    const sorted = sortVersionsDesc(versions);
    let html = '';
    for (let i = 0; i < sorted.length; i++) {
      const v = sorted[i];
      const label = v.version + (v.build ? ' (build ' + v.build + ')' : '') + (v.latest ? ' ' + window.i18n.t('download.latest') : '');
      html += '<option value="' + escapeHtml(v.url) + '">' + escapeHtml(label) + '</option>';
    }
    selectEl.innerHTML = html;
    function updateBtn() { btnEl.href = selectEl.value; }
    updateBtn();
    selectEl.addEventListener('change', updateBtn);
  }

  function loadDownloads() {
    if (!androidSelect && !windowsSelect) return;
    fetch('/downloads.json')
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (data) { downloadsData = data; populateVersionSelect(androidSelect, androidBtn, data.android || []); populateVersionSelect(windowsSelect, windowsBtn, data.windows || []); downloadsLoaded = true; })
      .catch(function (err) { console.error('Erreur de chargement des téléchargements:', err); if (androidSelect) androidSelect.innerHTML = '<option>' + escapeHtml(window.i18n.t('download.error')) + '</option>'; if (windowsSelect) windowsSelect.innerHTML = '<option>' + escapeHtml(window.i18n.t('download.error')) + '</option>'; });
  }

  /* ── Serveurs ── */
  // Même origine : la fonction Edge Netlify `/api/*` signe et relaie au Worker.
  // Ne JAMAIS remettre ici l'URL *.workers.dev (elle serait scrapable en direct).
  const SERVERS_API_URL = '/api';
  const SERVERS_PER_PAGE = 50;        // cartes rendues par lot (aligné sur la taille de page de l'API)
  const SERVERS_API_PAGE_SIZE = 50;   // l'API exige ?p=<taille>,<page> : 50 serveurs par page, à partir de 1
  const SERVERS_MAX_PAGES = 500;      // garde-fou contre les boucles infinies
  let serversLoaded = false;
  let serversLoadingMore = false;
  let serversNoMore = false;
  let serversTotalCount = 0;         // total de serveurs de la base (/db/<lang>/stats), comme la page d'accueil
  let serversConfirmingEnd = false;
  let serversNextPage = 1;
  let serversLoadGeneration = 0;     // ignore les réponses du total obsolètes après un rechargement
  // Tri API courant. Le sélecteur affiche « Note (décroissant) » par défaut :
  // on initialise donc avec sort=rating_desc pour que le premier chargement
  // soit déjà trié par note (meilleures notes d'abord).
  let serversApiSort = null;   // tri API en cours : 'asc'/'desc' (alphabétique) ; null = ordre par défaut de l'API. Le tri par note est fait localement sur tous les serveurs notés.
  let serversApiCountry = null;      // filtre pays appliqué par l'API (&country=) : code ISO (ex. 'FR'), null = tous les pays
  let serversSearchResults = null;   // résultats de /db/<lang>/search?q= ; null = liste complète
  let serversSearchMode = 'normal';  // 'normal' ou 'ai' (dernière recherche lancée)
  let serversById = new Map();       // server_id → serveur, pour la délégation d'événements des cartes
  let serverCardsBound = false;      // délégation activée une seule fois sur le conteneur
  let serversSearchQuery = '';       // terme de la recherche serveur en cours
  let serversSearchRequestId = 0;    // ignore une réponse de recherche obsolète
  let serversSeenIds = new Set();
  let serversRatingsMap = null;
  let pendingShareServerId = null;
  let allServers = [];
  let filteredServers = [];
  let serversDisplayedCount = 0;
  let serversActiveList = null;
  let serversSentinel = null;
  let serversObserver = null;
  let serversScrollHandler = null;
  const serversContainer = document.getElementById('servers-container');
  const serverSearchInput = document.getElementById('server-search');
  const serversCountEl = document.getElementById('servers-count');
  const sortBySelect = document.getElementById('sort-by');
  const filterModeSelect = document.getElementById('filter-mode');
  const filterAdultSelect = document.getElementById('filter-adult');
  const filterCountrySelect = document.getElementById('filter-country');
  const descLangSelect = document.getElementById('desc-lang');

  let regionNames = null;
  try { regionNames = new Intl.DisplayNames(['fr'], { type: 'region' }); } catch (e) { regionNames = null; }

  // Convertit le code ISO à deux lettres (country_code) en nom de pays français.
  function countryCodeToName(code) {
    if (!code || typeof code !== 'string') return null;
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(normalized)) return null;
    if (regionNames) {
      try {
        const name = regionNames.of(normalized);
        if (name && name !== normalized) return name;
      } catch (e) { /* ignore */ }
    }
    return normalized;
  }

  // Code ISO à deux lettres fourni par l'API (country_code) : c'est la valeur du
  // filtre pays transmise à l'API (&country=FR). null si absent ou invalide.
  function getServerCountryCode(server) {
    if (!server || typeof server !== 'object') return null;
    const code = server.country_code;
    if (typeof code !== 'string') return null;
    const normalized = code.trim().toUpperCase();
    return /^[A-Z]{2}$/.test(normalized) ? normalized : null;
  }

  // Code ISO → drapeau (paires de lettres régionales Unicode).
  function countryCodeToFlag(code) {
    return String(code).toUpperCase().replace(/[A-Z]/g, function (c) {
      return String.fromCodePoint(127397 + c.charCodeAt(0));
    });
  }

  const _serverCountryCache = new WeakMap();
  const _serverLocationCache = new WeakMap();

  function computeServerCountry(server) {
    // Priorité au code pays fourni par l'API (position aléatoire dans le JSON,
    // mais accessible directement une fois l'objet parsé).
    if (server && server.country_code) {
      const fromCode = countryCodeToName(server.country_code);
      if (fromCode) return fromCode;
    }
    const text = (server.description || '') + ' ' + (server.server_name || '');
    const lowerText = text.toLowerCase();
    const countryPatterns = {
      'France': ['france', 'fr ', 'paris', 'lyon', 'marseille', 'toulouse', 'bordeaux', 'lille', 'nantes', 'strasbourg', '🇫🇷'],
      'Allemagne': ['allemagne', 'germany', 'deutschland', 'de ', 'berlin', 'frankfurt', 'munich', 'münchen', 'hamburg', 'falkenstein', 'nuremberg', '🇩🇪'],
      'États-Unis': ['usa', 'united states', 'amérique', 'etats-unis', 'new york', 'california', 'texas', 'chicago', 'los angeles', 'miami', 'seattle', 'dallas', '🇺🇸', 'us '],
      'Royaume-Uni': ['uk', 'united kingdom', 'angleterre', 'royaume-uni', 'londres', 'london', 'manchester', 'écosse', 'scotland', '🏴', '🇬🇧'],
      'Canada': ['canada', 'quebec', 'québec', 'toronto', 'montreal', 'montréal', 'vancouver', 'ottawa', '🇨🇦'],
      'Australie': ['australia', 'australie', 'sydney', 'melbourne', 'brisbane', 'perth', '🇦🇺'],
      'Singapour': ['singapore', 'singapour', '🇸🇬'],
      'Hong Kong': ['hong kong', '🇭🇰'],
      'Finlande': ['finlande', 'finland', 'helsinki', '🇫🇮'],
      'Pays-Bas': ['pays-bas', 'netherlands', 'naaldwijk', 'amsterdam', 'rotterdam', 'hollande', '🇳🇱'],
      'Japon': ['japan', 'tokyo', 'japon', 'osaka', 'yokohama', '🇯🇵'],
      'Corée du Sud': ['korea', 'south korea', 'seoul', 'corée du sud', 'corée', '🇰🇷'],
      'Brésil': ['brazil', 'brésil', 'bresil', 'sao paulo', 'são paulo', 'rio de janeiro', '🇧🇷'],
      'Pologne': ['poland', 'pologne', 'warsaw', 'varsovie', 'cracovie', 'krakow', '🇵🇱'],
      'Suède': ['sweden', 'suède', 'suede', 'stockholm', 'göteborg', 'gothenburg', '🇸🇪'],
      'Belgique': ['belgium', 'belgique', 'bruxelles', 'brussels', 'anvers', 'antwerp', '🇧🇪'],
      'Suisse': ['switzerland', 'suisse', 'zurich', 'genève', 'geneve', 'berne', 'bern', '🇨🇭'],
      'Espagne': ['spain', 'espagne', 'madrid', 'barcelone', 'barcelona', 'séville', 'sevilla', 'valence', '🇪🇸'],
      'Portugal': ['portugal', 'lisbonne', 'lisbon', 'porto', '🇵🇹'],
      'Italie': ['italy', 'italie', 'rome', 'milan', 'milano', 'naples', 'turin', 'torino', '🇮🇹'],
      'Autriche': ['austria', 'autriche', 'vienne', 'vienna', 'salzbourg', 'salzburg', '🇦🇹'],
      'Norvège': ['norway', 'norvège', 'norvege', 'oslo', 'bergen', '🇳🇴'],
      'Danemark': ['denmark', 'danemark', 'copenhague', 'copenhagen', 'aarhus', '🇩🇰'],
      'Irlande': ['ireland', 'irlande', 'dublin', 'cork', '🇮🇪'],
      'République tchèque': ['czech', 'tchèque', 'tcheque', 'prague', '🇨🇿'],
      'Roumanie': ['romania', 'roumanie', 'bucarest', 'bucharest', 'cluj', '🇷🇴'],
      'Hongrie': ['hungary', 'hongrie', 'budapest', '🇭🇺'],
      'Grèce': ['greece', 'grèce', 'grece', 'athènes', 'athens', 'thessalonique', '🇬🇷'],
      'Ukraine': ['ukraine', 'kiev', 'kyiv', 'kharkiv', '🇺🇦'],
      'Russie': ['russia', 'russie', 'moscou', 'moscow', 'saint-pétersbourg', 'saint petersburg', '🇷🇺'],
      'Turquie': ['turkey', 'turquie', 'istanbul', 'ankara', '🇹🇷'],
      'Bulgarie': ['bulgaria', 'bulgarie', 'sofia', '🇧🇬'],
      'Serbie': ['serbia', 'serbie', 'belgrade', '🇷🇸'],
      'Croatie': ['croatia', 'croatie', 'zagreb', 'split', '🇭🇷'],
      'Lituanie': ['lithuania', 'lituanie', 'vilnius', '🇱🇹'],
      'Lettonie': ['latvia', 'lettonie', 'riga', '🇱🇻'],
      'Estonie': ['estonia', 'estonie', 'tallinn', '🇪🇪'],
      'Slovaquie': ['slovakia', 'slovaquie', 'bratislava', '🇸🇰'],
      'Slovénie': ['slovenia', 'slovénie', 'slovenie', 'ljubljana', '🇸🇮'],
      'Islande': ['iceland', 'islande', 'reykjavik', '🇮🇸'],
      'Luxembourg': ['luxembourg', '🇱🇺'],
      'Maroc': ['morocco', 'maroc', 'casablanca', 'rabat', 'marrakech', '🇲🇦'],
      'Algérie': ['algeria', 'algérie', 'algerie', 'alger', 'algiers', '🇩🇿'],
      'Tunisie': ['tunisia', 'tunisie', 'tunis', '🇹🇳'],
      'Égypte': ['egypt', 'égypte', 'egypte', 'le caire', 'cairo', 'caire', 'alexandrie', '🇪🇬'],
      'Afrique du Sud': ['south africa', 'afrique du sud', 'johannesburg', 'le cap', 'cape town', 'pretoria', '🇿🇦'],
      'Nigéria': ['nigeria', 'nigéria', 'lagos', 'abuja', '🇳🇬'],
      'Sénégal': ['senegal', 'sénégal', 'dakar', '🇸🇳'],
      'Côte d\'Ivoire': ['ivory coast', 'côte d\'ivoire', 'cote d\'ivoire', 'abidjan', '🇨🇮'],
      'Inde': ['india', 'inde', 'mumbai', 'delhi', 'bangalore', 'bengaluru', 'chennai', '🇮🇳'],
      'Chine': ['china', 'chine', 'beijing', 'pékin', 'pekin', 'shanghai', 'shenzhen', 'guangzhou', '🇨🇳'],
      'Taïwan': ['taiwan', 'taïwan', 'taipei', '🇹🇼'],
      'Indonésie': ['indonesia', 'indonésie', 'indonesie', 'jakarta', 'bali', '🇮🇩'],
      'Malaisie': ['malaysia', 'malaisie', 'kuala lumpur', '🇲🇾'],
      'Thaïlande': ['thailand', 'thaïlande', 'thailande', 'bangkok', '🇹🇭'],
      'Vietnam': ['vietnam', 'hanoi', 'ho chi minh', 'saigon', '🇻🇳'],
      'Philippines': ['philippines', 'manille', 'manila', 'cebu', '🇵🇭'],
      'Émirats arabes unis': ['united arab emirates', 'émirats', 'emirats', 'dubai', 'dubaï', 'abu dhabi', '🇦🇪'],
      'Arabie saoudite': ['saudi arabia', 'arabie saoudite', 'riyad', 'riyadh', 'djeddah', 'jeddah', '🇸🇦'],
      'Israël': ['israel', 'israël', 'tel aviv', 'jérusalem', 'jerusalem', '🇮🇱'],
      'Mexique': ['mexico', 'mexique', 'mexico city', 'guadalajara', '🇲🇽'],
      'Argentine': ['argentina', 'argentine', 'buenos aires', 'cordoba', 'córdoba', '🇦🇷'],
      'Chili': ['chile', 'chili', 'santiago', 'valparaiso', '🇨🇱'],
      'Colombie': ['colombia', 'colombie', 'bogota', 'bogotá', 'medellin', 'medellín', '🇨🇴'],
      'Pérou': ['peru', 'pérou', 'lima', '🇵🇪'],
      'Nouvelle-Zélande': ['new zealand', 'nouvelle-zélande', 'nouvelle zelande', 'auckland', 'wellington', '🇳🇿']
    };
    for (const [country, patterns] of Object.entries(countryPatterns)) {
      for (const pattern of patterns) { if (lowerText.includes(pattern)) return country; }
    }
    return 'Autre';
  }

  function getServerCountry(server) {
    if (!server || typeof server !== 'object') return 'Autre';
    if (_serverCountryCache.has(server)) return _serverCountryCache.get(server);
    const result = computeServerCountry(server);
    _serverCountryCache.set(server, result);
    return result;
  }

  function computeServerLocation(server) {
    const text = (server.description || '') + ' ' + (server.server_name || '');
    const lowerText = text.toLowerCase();
    const locationPatterns = {
      'Paris, France': ['paris', 'france'],
      'Frankfurt, Allemagne': ['frankfurt', 'allemagne'],
      'New York, USA': ['new york', 'usa'],
      'Londres, Royaume-Uni': ['londres', 'uk'],
      'Sydney, Australie': ['sydney', 'australie'],
      'Singapour': ['singapore', 'singapour'],
      'Hong Kong': ['hong kong'],
      'Helsinki, Finlande': ['helsinki', 'finlande'],
      'Naaldwijk, Pays-Bas': ['naaldwijk', 'pays-bas']
    };
    for (const [location, patterns] of Object.entries(locationPatterns)) {
      let match = true;
      for (const pattern of patterns) { if (!lowerText.includes(pattern)) { match = false; break; } }
      if (match) return location;
    }
    return null;
  }

  function extractServerLocation(server) {
    if (!server || typeof server !== 'object') return null;
    if (_serverLocationCache.has(server)) return _serverLocationCache.get(server);
    const result = computeServerLocation(server);
    _serverLocationCache.set(server, result);
    return result;
  }

  // Codes pays déjà rencontrés depuis le début de la session (toutes pages
  // chargées, filtre pays compris). Sans cette mémoire, appliquer un filtre pays
  // réduirait le sélecteur aux 2-3 pays de la page 1 filtrée.
  const COUNTRY_CODES_CACHE_KEY = 'mc_country_codes';
  const knownCountryCodes = new Set();
  let countryFilterSignature = '';    // liste de pays rendue, pour ne pas reconstruire le <select> à l'identique
  (function loadKnownCountryCodes() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(COUNTRY_CODES_CACHE_KEY) || '[]');
      if (Array.isArray(saved)) saved.forEach(function (code) { if (/^[A-Z]{2}$/.test(code)) knownCountryCodes.add(code); });
    } catch (e) { /* ignore */ }
  })();

  // Indexe les serveurs par server_id : les cartes ne portent plus leur JSON
  // complet en attribut (copié à chaque carte, donc en mémoire), seulement
  // leur identifiant, résolu au clic via la délégation d'événements.
  function registerServers(list) {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const server = list[i];
      if (server && server.server_id != null) serversById.set(String(server.server_id), server);
    }
  }

  // Mémorise les pays des serveurs actuellement chargés (liste courante).
  function rememberCountryCodes() {
    let changed = false;
    allServers.forEach(function (server) {
      const code = getServerCountryCode(server);
      if (code && !knownCountryCodes.has(code)) { knownCountryCodes.add(code); changed = true; }
    });
    if (!changed) return;
    try { sessionStorage.setItem(COUNTRY_CODES_CACHE_KEY, JSON.stringify(Array.from(knownCountryCodes))); } catch (e) { /* ignore */ }
  }

  // Options du filtre pays : tous les codes ISO rencontrés dans la session
  // (valeur = code envoyé à l'API, libellé = drapeau + nom localisé).
  function updateCountryFilter() {
    if (!filterCountrySelect) return;
    const previous = filterCountrySelect.value || 'all';
    rememberCountryCodes();
    // La langue du site change les libellés de pays : on force la reconstruction.
    if (filterCountrySelect.dataset.i18nSig && filterCountrySelect.dataset.i18nSig !== window.i18n.lang) countryFilterSignature = '';
    const codes = new Set(knownCountryCodes);
    // Le pays sélectionné doit rester disponible même s'il n'est pas (encore)
    // dans la liste chargée : sinon la sélection retomberait sur « Tous les pays ».
    if (previous !== 'all') codes.add(previous);
    const sortedCodes = Array.from(codes).sort(function (a, b) {
      return (countryCodeToName(a) || a).localeCompare(countryCodeToName(b) || b);
    });
    // Le sélecteur est reconstruit à chaque page de serveurs chargée : on
    // n'y touche que si la liste de pays a réellement changé (et si la langue
    // n'a pas changé les libellés, cf. countryFilterSignature).
    const signature = sortedCodes.join(',');
    if (signature === countryFilterSignature && filterCountrySelect.dataset.i18nSig === window.i18n.lang) {
      filterCountrySelect.value = previous;
      return;
    }
    countryFilterSignature = signature;
    filterCountrySelect.dataset.i18nSig = window.i18n.lang;
    filterCountrySelect.innerHTML = '<option value="all">' + escapeHtml(window.i18n.t('servers.allCountries')) + '</option>';
    sortedCodes.forEach(function (code) {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = countryCodeToFlag(code) + ' ' + (countryCodeToName(code) || code);
      filterCountrySelect.appendChild(option);
    });
    filterCountrySelect.value = previous;
  }

  async function fetchAllServerRatings() {
    const ratings = new Map();
    try {
      const url = SUPABASE_URL + '/rest/v1/reviews?select=server_id,rating&limit=10000';
      const res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 12000);
      if (!res.ok) throw new Error('Erreur chargement des notes (' + res.status + ')');
      const rows = await res.json();
      const totals = new Map();
      rows.forEach(function (row) {
        if (!row.server_id || typeof row.rating !== 'number') return;
        const key = String(row.server_id);
        const current = totals.get(key) || { sum: 0, count: 0 };
        current.sum += row.rating;
        current.count += 1;
        totals.set(key, current);
      });
      totals.forEach(function (value, serverId) { ratings.set(String(serverId), { avg: value.sum / value.count, count: value.count }); });
    } catch (err) { console.error('Impossible de charger les notes des serveurs', err); }
    return ratings;
  }

  function applyServerRatings(servers, ratings) {
    servers.forEach(function (server) {
      const r = ratings.get(String(server.server_id));
      server._avgRating = r ? r.avg : null;
      server._reviewsCount = r ? r.count : 0;
    });
  }

  /* ── Serveurs notés (tous, pas seulement ceux de la page 1) ──
     Les avis sont stockés dans Supabase avec le code d'invitation du serveur.
     L'API paginée peut ne renvoyer qu'une partie des serveurs notés dans ses
     premières pages : pour le tri par note, on récupère donc la fiche de
     chaque serveur qui a au moins un avis (/db/<langue>/<code>), puis on les
     fusionne dans la liste pour les afficher tous. */
  const ratedServersCache = new Map(); // langue → Map(code serveur → fiche)

  function fetchRatedServerInfo(lang, id) {
    function request() { return fetchWithTimeout(getServerInfoUrl(lang, id), {}, 12000); }
    return request().then(function (res) {
      if (res.status !== 429) return res;
      const retryAfter = parseInt(res.headers.get('Retry-After'), 10);
      const delay = Math.min(5000, Math.max(500, (retryAfter || 2) * 1000));
      return new Promise(function (resolve) { setTimeout(resolve, delay); }).then(request);
    }).then(function (res) {
      if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')');
      return res.json();
    }).then(function (data) {
      const info = Array.isArray(data) ? data[0] : data;
      if (!info || typeof info !== 'object') return null;
      // Le code d'invitation (server_id) est la clé des avis : on le conserve.
      return Object.assign({}, info, { server_id: String(id) });
    });
  }

  function mergeRatedServers(servers, ratings) {
    if (!servers || !servers.length) return;
    const previousDisplayed = (serversActiveList || []).slice(0, serversDisplayedCount);
    let changed = false;
    servers.forEach(function (server) {
      if (!server || server.server_id == null) return;
      const id = String(server.server_id);
      if (!ratings.has(id)) return;
      if (serversSeenIds.has(id)) {
        const existing = serversById.get(id);
        if (existing) {
          existing._avgRating = ratings.get(id).avg;
          existing._reviewsCount = ratings.get(id).count;
        }
        return;
      }
      serversSeenIds.add(id);
      const copy = Object.assign({}, server, { server_id: id });
      applyServerRatings([copy], ratings);
      allServers.push(copy);
      serversById.set(id, copy);
      changed = true;
    });
    if (!serversLoaded || !allServers.length) return;
    updateCountryFilter();
    computeFilteredServers();
    if (serversCountEl) serversCountEl.textContent = serversCountLabelText(filteredServers.length);
    if (!changed) return;
    if (displayedPrefixMatches(previousDisplayed, filteredServers)) {
      serversActiveList = filteredServers;
      if (serversDisplayedCount < filteredServers.length || !serversNoMore) ensureServersSentinel();
    } else if (previousDisplayed.length) {
      renderServers(filteredServers, previousDisplayed.length);
    } else {
      renderServers(filteredServers);
    }
  }

  function loadRatedServersForCurrentList(loadGen, ratings) {
    if (!ratings || !ratings.size) return;
    const lang = getCurrentDescLang();
    let cache = ratedServersCache.get(lang);
    if (!cache) { cache = new Map(); ratedServersCache.set(lang, cache); }
    const missing = Array.from(ratings.keys()).map(String).filter(function (id) { return id && !cache.has(id); });
    if (!missing.length) { mergeRatedServers(Array.from(cache.values()), ratings); return; }
    const queue = missing.slice();
    const CONCURRENCY = 4;
    function worker() {
      if (!queue.length) return Promise.resolve();
      const id = queue.shift();
      // Petit espacement pour ne pas déclencher le limiteur de débit de l'API.
      return new Promise(function (resolve) { setTimeout(resolve, 35); })
        .then(function () { return fetchRatedServerInfo(lang, id); })
        .then(function (info) { if (info) cache.set(id, info); })
        .catch(function () { /* fiche indisponible : on garde les autres notes */ })
        .then(worker);
    }
    return Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker)).then(function () {
      if (loadGen !== undefined && loadGen !== serversLoadGeneration) return;
      mergeRatedServers(Array.from(cache.values()), ratings);
    });
  }

  // Calcule filteredServers à partir de allServers selon la recherche, les
  // filtres et le tri actuellement sélectionnés.
  function computeFilteredServers() {
    const sortType = sortBySelect ? sortBySelect.value : 'rating-desc';
    const modeFilter = filterModeSelect ? filterModeSelect.value : 'all';
    const adultFilter = filterAdultSelect ? filterAdultSelect.value : 'all';
    // Recherche active : les serveurs viennent de /db/<lang>/search ou
    // /db/<lang>/ai-search (le filtrage est fait côté API). Sinon on part de la
    // liste paginée déjà chargée.
    let filtered = (serversSearchResults !== null ? serversSearchResults : allServers).slice();
    // Recherche IA : l'API renvoie déjà les serveurs par pertinence ; on garde
    // cet ordre quels que soient les filtres et le tri sélectionné.
    const preserveSearchOrder = serversSearchResults !== null && serversSearchMode === 'ai';
    if (modeFilter !== 'all') {
      filtered = filtered.filter(function (server) { return getServerMode(server) === modeFilter; });
    }
    if (adultFilter !== 'all') {
      filtered = filtered.filter(function (server) { return adultFilter === 'adult' ? isServerAdult(server) : !isServerAdult(server); });
    }
    // Le filtre pays est appliqué par l'API (&country=) : ici on écarte seulement
    // les lignes dont le code pays explicite ne correspond pas (l'API peut
    // renvoyer une ligne hors filtre en fin de page).
    if (serversApiCountry) {
      filtered = filtered.filter(function (server) {
        const code = getServerCountryCode(server);
        return !code || code === serversApiCountry;
      });
    }
    if (sortType === 'rating-desc' || sortType === 'rating-asc') {
      if (preserveSearchOrder) {
        // Recherche IA : l'ordre de pertinence de l'API est conservé.
      } else {
        // Tri local sur les notes Supabase : tous les serveurs notés (y compris
        // ceux récupérés hors pagination) passent avant les serveurs sans note.
        const rated = filtered.filter(function (s) { return s._avgRating != null; });
        const unrated = filtered.filter(function (s) { return s._avgRating == null; });
        rated.sort(function (a, b) {
          const diff = sortType === 'rating-desc' ? b._avgRating - a._avgRating : a._avgRating - b._avgRating;
          if (diff !== 0) return diff;
          // Égalité de note : on départage par le nombre de notes (plus de notes en premier)
          return (b._reviewsCount || 0) - (a._reviewsCount || 0);
        });
        filtered = rated.concat(unrated);
      }
    } else if (sortType === 'name-asc' || sortType === 'name-desc') {
      // Tri alphabétique : appliqué par l'API en mode liste (sort=abc|desc),
      // et localement sur les résultats de recherche (l'endpoint /search n'a pas de tri).
      if (!preserveSearchOrder && (!serversApiSort || serversSearchResults !== null)) {
        filtered.sort(function (a, b) {
          const aName = (a.server_name || '').toLowerCase();
          const bName = (b.server_name || '').toLowerCase();
          const cmp = aName.localeCompare(bName);
          return sortType === 'name-asc' ? cmp : -cmp;
        });
      }
    } else if (sortType === 'updated-desc' || sortType === 'updated-asc') {
      // Tri par date de dernière mise à jour (updated_at), toujours local :
      // les serveurs sans date valide restent à la fin.
      if (!preserveSearchOrder) {
        const dated = filtered.filter(function (s) { return getServerUpdatedAtDate(s) !== null; });
        const undated = filtered.filter(function (s) { return getServerUpdatedAtDate(s) === null; });
        dated.sort(function (a, b) {
          const diff = getServerUpdatedAtDate(b).getTime() - getServerUpdatedAtDate(a).getTime();
          return sortType === 'updated-desc' ? diff : -diff;
        });
        filtered = dated.concat(undated);
      }
    }
    filteredServers = filtered;
  }

  function applyFiltersAndSort() {
    if (serversSearchResults === null && !allServers.length) { filteredServers = []; renderServers([]); return; }
    computeFilteredServers();
    renderServers(filteredServers);
  }

  function extractServers(data) {
    const found = new Map();
    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (node.server_id) { if (!found.has(node.server_id)) found.set(node.server_id, node); return; }
      Object.keys(node).forEach(function (key) { walk(node[key]); });
    }
    walk(data);
    return Array.from(found.values());
  }

  // Formate le compteur : « N serveurs » ; plus=true ajoute « + » quand
  // d'autres pages restent à charger (voir serversCountLabelText).
  function countLabel(n, plus) { return n + (plus ? '+' : '') + ' ' + (n === 1 ? window.i18n.t('servers.count1') : window.i18n.t('servers.countN')); }

  // Filtres locaux (mode / âge) actifs ? La recherche et le filtre pays, gérés
  // par l'API, sont suivis à part (serversSearchResults / serversApiCountry).
  function hasLocalServerFilters() {
    return (filterModeSelect && filterModeSelect.value !== 'all') ||
           (filterAdultSelect && filterAdultSelect.value !== 'all');
  }

  // Texte du compteur sous la barre de recherche. Sans recherche ni filtre local :
  // total exact de la base (API /stats, comme la page d'accueil), pays compris
  // quand le filtre pays est actif (?country=). Sinon : nombre de serveurs
  // concernés, avec « + » tant que des pages restent à charger.
  function serversCountLabelText(n) {
    if (serversSearchResults === null && !hasLocalServerFilters() && serversTotalCount > 0) {
      return countLabel(serversTotalCount, false);
    }
    return countLabel(n, serversSearchResults === null && !serversNoMore);
  }

  // Convertit une valeur « flag » en booléen, quelle que soit sa forme
  // (true, 1, "true", "yes", "on"…).
  function toFlagBoolean(value) {
    if (value === true || value === 1 || value === '1') return true;
    if (typeof value === 'string') {
      const v = value.trim().toLowerCase();
      return v === 'true' || v === 'yes' || v === '1' || v === 'on';
    }
    return false;
  }

  // Cherche une clé (insensible à la casse) dans l'objet serveur, en direct
  // ou à n'importe quelle profondeur. Retourne la valeur brute ou undefined.
  function findServerValue(server, keyName) {
    if (!server || typeof server !== 'object') return undefined;
    const target = String(keyName).toLowerCase();
    if (Object.prototype.hasOwnProperty.call(server, keyName)) return server[keyName];
    function search(node) {
      if (!node || typeof node !== 'object') return undefined;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const r = search(node[i]);
          if (r !== undefined) return r;
        }
        return undefined;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === target) return node[keys[i]];
      }
      for (let i = 0; i < keys.length; i++) {
        const r = search(node[keys[i]]);
        if (r !== undefined) return r;
      }
      return undefined;
    }
    return search(server);
  }

  const _serverAdultCache = new WeakMap();
  function isServerAdult(server) {
    if (!server || typeof server !== 'object') return false;
    if (_serverAdultCache.has(server)) return _serverAdultCache.get(server);
    const result = toFlagBoolean(findServerValue(server, 'adult'));
    _serverAdultCache.set(server, result);
    return result;
  }

  // Retourne true/false selon creative_mode, ou null si la clé est absente.
  const _serverCreativeCache = new WeakMap();
  function getCreativeMode(server) {
    if (!server || typeof server !== 'object') return null;
    if (_serverCreativeCache.has(server)) return _serverCreativeCache.get(server);
    const value = findServerValue(server, 'creative_mode');
    const result = value === undefined ? null : toFlagBoolean(value);
    _serverCreativeCache.set(server, result);
    return result;
  }

  const MODE_KEYS = { creative: 'servers.modeCreative', survival: 'servers.modeSurvival', pvp: 'servers.modePvp' };
  function getModeLabel(mode) { return window.i18n.t(MODE_KEYS[mode] || 'servers.modeSurvival'); }

  // Détermine le mode affiché du serveur : créatif > pvp > survie.
  const _serverModeCache = new WeakMap();
  function getServerMode(server) {
    if (!server || typeof server !== 'object') return 'survival';
    if (_serverModeCache.has(server)) return _serverModeCache.get(server);
    let result = 'survival';
    if (getCreativeMode(server) === true) result = 'creative';
    else if (toFlagBoolean(findServerValue(server, 'pvp'))) result = 'pvp';
    _serverModeCache.set(server, result);
    return result;
  }

  /* ── Serveurs officiels ──
     Codes d'invitation (server_id) des serveurs appartenant directement à
     MultiCraft : ils affichent un badge « Officiel » qui ouvre une pop-up
     d'information. Ajouter/retirer un code ici suffit (insensible à la casse). */
  const OFFICIAL_SERVER_IDS = ['MCSRVR02', 'MCSRVR03', 'MCSRVRXR', 'MCSRVR05', 'VF5VRVSB'];
  const OFFICIAL_BADGE_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>';
  const DISCORD_ICON = '<svg class="btn-discord-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>';

  // URL http/https uniquement (aucun javascript:, data:, etc.).
  function safeHttpUrl(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return parsed.href;
    } catch (e) { return null; }
  }

  // Valide une invitation Discord (discord.gg/<code>, discord.com/invite/<code>,
  // discordapp.com/invite/<code>) et la retourne en URL http/https sûre.
  function normalizeDiscordInvite(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    let candidate = trimmed;
    if (!/^https?:\/\//i.test(candidate)) {
      if (/^(?:(?:www|ptb|canary)\.)?(?:discord\.gg|discord(?:app)?\.com)\//i.test(candidate)) candidate = 'https://' + candidate;
      else return null;
    }
    const safe = safeHttpUrl(candidate);
    if (!safe) return null;
    try {
      const parsed = new URL(safe);
      const host = parsed.hostname.toLowerCase();
      if (host === 'discord.gg' || host === 'www.discord.gg') return /^\/[A-Za-z0-9-]+\/?$/.test(parsed.pathname) ? safe : null;
      if (host === 'discord.com' || host === 'www.discord.com' || host === 'discordapp.com' || host === 'www.discordapp.com') return /^\/invite\/[A-Za-z0-9-]+\/?$/i.test(parsed.pathname) ? safe : null;
      return null;
    } catch (e) { return null; }
  }

  // Lien Discord d'un serveur : discord_url de l'API en priorité, sinon
  // détection d'une invitation Discord dans le champ url (repli avant déploiement).
  function getServerDiscordUrl(server) {
    if (!server || typeof server !== 'object') return null;
    const direct = safeHttpUrl(findServerValue(server, 'discord_url'));
    if (direct) return direct;
    const rawUrl = findServerValue(server, 'url');
    if (typeof rawUrl !== 'string') return null;
    const directInvite = normalizeDiscordInvite(rawUrl);
    if (directInvite) return directInvite;
    const match = rawUrl.match(/(?:https?:\/\/)?(?:(?:www|ptb|canary)\.)?(?:discord\.gg\/[A-Za-z0-9-]+|discord(?:app)?\.com\/invite\/[A-Za-z0-9-]+)/i);
    return match ? normalizeDiscordInvite(match[0]) : null;
  }

  function isOfficialServer(server) {
    const id = server && server.server_id;
    if (typeof id !== 'string') return false;
    return OFFICIAL_SERVER_IDS.indexOf(id.trim().toUpperCase()) !== -1;
  }

  // Date de dernière mise à jour du serveur (champ API `updated_at`, ISO 8601).
  // Renvoie un objet Date valide, ou null si le champ est absent ou invalide.
  const _serverUpdatedAtCache = new WeakMap();
  function getServerUpdatedAtDate(server) {
    if (!server || typeof server !== 'object') return null;
    if (_serverUpdatedAtCache.has(server)) return _serverUpdatedAtCache.get(server);
    let result = null;
    const raw = server.updated_at;
    if (typeof raw === 'string' && raw.trim()) {
      const date = new Date(raw.trim());
      if (!isNaN(date.getTime())) result = date;
    }
    _serverUpdatedAtCache.set(server, result);
    return result;
  }

  // Formate une date dans la langue du site. Repli : langue de base, puis date
  // ISO brute (jamais « Invalid Date »).
  function formatServerDate(date) {
    const lang = (window.i18n && window.i18n.lang) || 'fr';
    const options = { year: 'numeric', month: 'long', day: 'numeric' };
    try {
      return new Intl.DateTimeFormat(lang, options).format(date);
    } catch (e) {
      try {
        return new Intl.DateTimeFormat(String(lang).split('-')[0], options).format(date);
      } catch (err) {
        return date.toISOString().slice(0, 10);
      }
    }
  }

  // Texte « Mis à jour le … » (traduit), ou chaîne vide si la date est absente/invalide.
  function serverUpdatedAtText(server) {
    const date = getServerUpdatedAtDate(server);
    if (!date) return '';
    return window.i18n.t('servers.updatedAt', { date: formatServerDate(date) });
  }

  function renderServerCard(server) {
    const online = !!server.online;
    const players = (online ? (server.connected_players || 0) : 0) + ' / ' + (server.max_players != null ? server.max_players : '?');
    const description = server.description ? escapeHtml(server.description) : window.i18n.t('servers.noDesc');
    const name = escapeHtml(server.server_name || window.i18n.t('servers.noName'));
    const adminName = server.admin_name ? escapeHtml(server.admin_name) : '';
    const country = getServerCountry(server);
    const location = extractServerLocation(server) || country;
    const discordUrl = getServerDiscordUrl(server);
    const discordBtn = discordUrl ? '<a href="' + escapeHtml(discordUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-discord">' + DISCORD_ICON + '<span>' + escapeHtml(window.i18n.t('servers.discord')) + '</span></a>' : '';
    const icon = window.mcIcon || function () { return ''; };
    const adminHtml = adminName ? '<div class="server-admin">' + icon('crown') + adminName + '</div>' : '';
    const adultHtml = isServerAdult(server) ? '<span class="server-adult" title="18+" aria-label="18+">18+</span>' : '';
    const mode = getServerMode(server);
    const modeLabel = getModeLabel(mode);
    const modeHtml = '<span class="server-mode" title="' + modeLabel + '"><img src="/files/logos/server_' + mode + '_icon.png" alt="' + modeLabel + '" width="16" height="16"></span>';
    const ratingHtml = server._avgRating != null ? '<span class="server-rating">★ ' + server._avgRating.toFixed(1) + ' <span class="server-rating-count">(' + server._reviewsCount + ')</span></span>' : '<span class="server-rating server-rating-none">' + window.i18n.t('servers.noRating') + '</span>';
    const serverIdAttr = escapeHtml(String(server.server_id != null ? server.server_id : ''));
    const officialBadge = isOfficialServer(server)
      ? '<button type="button" class="server-official btn-official" aria-haspopup="dialog">' + OFFICIAL_BADGE_ICON + escapeHtml(window.i18n.t('servers.officialBadge')) + '</button>'
      : '';
    const updatedRaw = serverUpdatedAtText(server);
    const updatedHtml = updatedRaw ? '<span class="server-updated">' + icon('clock') + '<span>' + escapeHtml(updatedRaw) + '</span></span>' : '';
    const descText = description.substring(0, 150) + (description.length > 150 ? '…' : '');
    return '<article class="server-card"><div class="server-card-head"><div class="server-name-wrapper"><h2 class="server-name">' + name + '</h2></div></div>' + adminHtml + '<div class="server-location-row"><span class="server-location">' + icon('pin') + '<span>' + escapeHtml(location) + '</span></span>' + updatedHtml + '</div><div class="server-meta-row">' + ratingHtml + adultHtml + modeHtml + officialBadge + '</div><p class="server-desc">' + descText + '</p><div class="server-actions"><button type="button" class="btn btn-primary btn-details" data-server-id="' + serverIdAttr + '">' + window.i18n.t('servers.detailsBtn') + '</button>' + discordBtn + '</div></article>';
  }

  // Délégation d'événements : un seul écouteur sur le conteneur, posé une fois,
  // quelle que soit la quantité de cartes ajoutées par la pagination infinie.
  // Auparavant un nouvel écouteur était attaché à *chaque* carte à chaque lot
  // (les anciennes cartes en recevaient un de plus), ce qui faisait croître la
  // mémoire sans limite jusqu'à plus de 1 Go. Les cartes ne transportent plus
  // leur JSON complet en attribut : seul leur identifiant est conservé et le
  // serveur est résolu dans l'index `serversById` au moment du clic.
  function bindServerCardActions() {
    if (!serversContainer || serverCardsBound) return;
    serverCardsBound = true;
    serversContainer.addEventListener('click', function (e) {
      const detailsBtn = e.target.closest('.btn-details');
      if (detailsBtn) {
        const server = serversById.get(detailsBtn.dataset.serverId);
        if (server) openServerDetailsModal(server);
        return;
      }
      const playersBtn = e.target.closest('.btn-players');
      if (playersBtn) {
        const server = serversById.get(playersBtn.dataset.serverId);
        if (server) openPlayersModal(server);
        return;
      }
      // Badge « Officiel » : ouvre la pop-up explicative (serveurs de MultiCraft).
      if (e.target.closest('.btn-official')) openOfficialServerModal();
    });
  }

  // Affiche la liste. keepCount permet de ré-afficher en conservant la profondeur
  // de scroll (même nombre de cartes) lors d'un tri recalculé après chargement.
  function renderServers(list, keepCount) {
    if (!serversContainer) return;
    if (!list) list = filteredServers;
    serversActiveList = list;
    removeServersSentinel();
    var batchEnd = keepCount ? Math.max(keepCount, SERVERS_PER_PAGE) : SERVERS_PER_PAGE;
    // Tri par note : on affiche d'un coup tous les serveurs qui ont une note.
    if (sortBySelect && (sortBySelect.value === 'rating-desc' || sortBySelect.value === 'rating-asc')) {
      var ratedTotal = 0;
      for (var ri = 0; ri < list.length; ri++) {
        if (list[ri] && list[ri]._avgRating != null) ratedTotal += 1;
      }
      if (ratedTotal > batchEnd) batchEnd = ratedTotal;
    }
    serversDisplayedCount = 0;
    if (!list || !list.length) {
      serversContainer.innerHTML = '<div class="empty-state"><p>' + window.i18n.t('servers.empty') + '</p></div>';
    } else {
      var firstBatch = list.slice(0, Math.min(batchEnd, list.length));
      serversDisplayedCount = firstBatch.length;
      registerServers(firstBatch);
      serversContainer.innerHTML = firstBatch.map(renderServerCard).join('');
      bindServerCardActions();
      // Une recherche renvoie toutes ses correspondances d'un coup : pas de pagination.
      if (serversSearchResults === null && (serversDisplayedCount < list.length || !serversNoMore)) {
        ensureServersSentinel();
      }
    }
    if (serversCountEl) serversCountEl.textContent = serversCountLabelText((list || []).length);
  }

  function appendNextBatch(list) {
    var nextBatch = list.slice(serversDisplayedCount, serversDisplayedCount + SERVERS_PER_PAGE);
    if (!nextBatch.length) return;
    registerServers(nextBatch);
    // Si l'état vide (« Aucun serveur… ») est affiché, on le vide d'abord.
    if (!serversContainer.querySelector('.server-card')) serversContainer.innerHTML = '';
    serversDisplayedCount += nextBatch.length;
    var fragment = document.createDocumentFragment();
    nextBatch.forEach(function (server) {
      var tmp = document.createElement('div');
      tmp.innerHTML = renderServerCard(server);
      if (tmp.firstElementChild) fragment.appendChild(tmp.firstElementChild);
    });
    serversContainer.appendChild(fragment);
    bindServerCardActions();
  }

  // Compare le préfixe déjà affiché avec la nouvelle liste filtrée.
  function displayedPrefixMatches(previousDisplayed, list) {
    if (!previousDisplayed || previousDisplayed.length !== Math.min(serversDisplayedCount, list.length)) return false;
    for (let i = 0; i < previousDisplayed.length; i++) {
      if (!previousDisplayed[i] || !list[i] || previousDisplayed[i].server_id !== list[i].server_id) return false;
    }
    return true;
  }

  // Fusionne une page fraîchement chargée dans la liste, puis l'affiche si
  // l'utilisateur attend en bas de la liste.
  function mergeServersPage(fresh) {
    if (!fresh || !fresh.length) return;
    const previousDisplayed = (serversActiveList || []).slice(0, serversDisplayedCount);
    const wasAtEnd = !!serversActiveList && serversDisplayedCount >= serversActiveList.length;
    allServers = allServers.concat(fresh);
    applyServerRatings(fresh, serversRatingsMap);
    updateCountryFilter();
    checkPendingShare();
    if (!serversLoaded || !allServers.length) return;
    computeFilteredServers();
    if (serversCountEl) serversCountEl.textContent = serversCountLabelText(filteredServers.length);
    if (displayedPrefixMatches(previousDisplayed, filteredServers)) {
      // Le début affiché ne change pas : on garde le DOM et on ajoute la suite
      // uniquement si l'utilisateur attend en bas de la liste.
      serversActiveList = filteredServers;
      if (wasAtEnd) appendNextBatch(filteredServers);
      if (serversSearchResults !== null) removeServersSentinel();
      else if (serversDisplayedCount < filteredServers.length || !serversNoMore) ensureServersSentinel();
      else removeServersSentinel();
    } else if (previousDisplayed.length) {
      // Le tri a réordonné la partie déjà affichée (nouvelles notes) :
      // ré-affichage complet en conservant la profondeur de scroll.
      renderServers(filteredServers, previousDisplayed.length);
    } else {
      serversActiveList = filteredServers;
    }
  }

  // Charge la ou les pages suivantes de l'API : appelé quand l'utilisateur
  // atteint la fin de ce qui est affiché, ou pour retrouver un serveur partagé
  // (?server=ID) pas encore chargé.
  async function fetchNextServersPage() {
    if (serversSearchResults !== null) return;
    if (!serversLoaded || serversLoadingMore || serversNoMore) return;
    serversLoadingMore = true;
    let fetchedAny = false;
    try {
      while (serversLoaded && !serversNoMore && serversNextPage <= SERVERS_MAX_PAGES) {
        const result = await fetchServersPage(serversNextPage);
        if (!serversLoaded) return;
        fetchedAny = true;
        serversNextPage++;
        // Page plus courte que demandé : dernière page réelle ou entrée résiduelle —
        // on le confirme avec la page suivante avant de déclarer la liste terminée.
        if (result.raw < SERVERS_API_PAGE_SIZE) {
          if (serversConfirmingEnd) serversNoMore = true;
          else serversConfirmingEnd = true;
        } else {
          serversConfirmingEnd = false;
        }
        mergeServersPage(result.fresh);
        // On enchaîne automatiquement tant que l'utilisateur attend un résultat
        // pas encore chargé : serveur partagé introuvable, ou recherche/filtre
        // sans correspondance dans les données déjà chargées.
        if (pendingShareServerId) continue;
        if (serversDisplayedCount === 0 && filteredServers.length === 0) continue;
        break;
      }
      // Garde-fou atteint sans signal de fin de l'API : on arrête proprement la
      // pagination. Sans cela, la relance automatique ci-dessous bouclait toutes
      // les 50 ms à l'infini (page toujours « en chargement », CPU à 100 %).
      if (!serversNoMore && serversNextPage > SERVERS_MAX_PAGES) serversNoMore = true;
    } catch (err) {
      console.error('Erreur de chargement des serveurs (page ' + serversNextPage + ')', err);
    } finally {
      serversLoadingMore = false;
      if (!serversLoaded) return;
      if (serversCountEl) serversCountEl.textContent = serversCountLabelText(filteredServers.length);
      // Une recherche a pu être lancée pendant ce chargement : ses résultats sont
      // affichés, on ne laisse pas le sentinel de pagination (spinner trompeur).
      if (serversSearchResults !== null) removeServersSentinel();
      else if (serversDisplayedCount < filteredServers.length || !serversNoMore) ensureServersSentinel();
      else removeServersSentinel();
      // Utilisateur toujours en bas de liste sans rien de plus à afficher :
      // on relance le chargement (le sentinel visible ne redéclenche pas
      // l'IntersectionObserver tant qu'il n'a pas quitté le champ).
      // On ne relance que si une page a réellement été chargée et qu'il reste du
      // contenu : une relance sans progrès créait une boucle infinie.
      if (fetchedAny && !serversNoMore && serversSentinel && serversSentinel.getBoundingClientRect().top < window.innerHeight && serversDisplayedCount >= filteredServers.length) {
        setTimeout(fetchNextServersPage, 50);
      }
    }
  }

  function loadMoreServers() {
    if (!serversContainer) return;
    // Recherche affichée : pas de pagination. On retire au passage un sentinel
    // éventuellement laissé par un chargement lancé avant la recherche.
    if (serversSearchResults !== null) { removeServersSentinel(); return; }
    const list = serversActiveList || filteredServers;
    if (serversDisplayedCount < list.length) {
      // Il reste des serveurs déjà chargés à afficher.
      removeServersSentinel();
      appendNextBatch(list);
      if (serversDisplayedCount < list.length || !serversNoMore) ensureServersSentinel();
      // Utilisateur collé en bas avec le sentinel resté dans le champ (pied de
      // page plus haut que la fenêtre) : enchaîne directement sur l'API,
      // sinon aucun nouvel événement de scroll ne viendra relancer le chargement.
      if (!serversNoMore && !serversLoadingMore && serversSentinel && serversSentinel.getBoundingClientRect().top < window.innerHeight && serversDisplayedCount >= list.length) {
        fetchNextServersPage();
      }
      return;
    }
    if (serversNoMore || serversLoadingMore) { if (serversNoMore) removeServersSentinel(); return; }
    // Fin de ce qui est affiché : on va chercher la page suivante de l'API.
    fetchNextServersPage();
  }

  function ensureServersSentinel() {
    if (!serversContainer || serversSentinel) return;
    // Recherche affichée : la liste paginée n'est plus à l'écran, aucun sentinel
    // (donc aucun spinner) ne doit être ajouté sous les résultats de recherche.
    if (serversSearchResults !== null) return;
    serversSentinel = document.createElement('div');
    serversSentinel.id = 'servers-sentinel';
    serversSentinel.className = 'servers-sentinel';
    serversSentinel.setAttribute('aria-hidden', 'true');
    serversSentinel.innerHTML = '<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span></div>';
    serversContainer.after(serversSentinel);

    if ('IntersectionObserver' in window) {
      if (!serversObserver) {
        serversObserver = new IntersectionObserver(function (entries) {
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) { loadMoreServers(); break; }
          }
        }, { rootMargin: '800px 0px' });
      }
      serversObserver.observe(serversSentinel);
    } else if (!serversScrollHandler) {
      serversScrollHandler = function () {
        if (!serversSentinel) return;
        const rect = serversSentinel.getBoundingClientRect();
        if (rect.top < window.innerHeight + 800) loadMoreServers();
      };
      window.addEventListener('scroll', serversScrollHandler, { passive: true });
    }
  }

  function removeServersSentinel() {
    if (serversObserver && serversSentinel) serversObserver.unobserve(serversSentinel);
    if (serversSentinel) { serversSentinel.remove(); serversSentinel = null; }
  }

  // Filet de sécurité : quand le pied de page est plus haut que la fenêtre, le
  // sentinel peut rester au-dessus du champ visible même à scroll maximal et
  // l'IntersectionObserver ne se redéclenche plus. Tout scroll le rattrape.
  window.addEventListener('scroll', function () {
    if (!serversSentinel) return;
    const rect = serversSentinel.getBoundingClientRect();
    if (rect.top < window.innerHeight) loadMoreServers();
  }, { passive: true });

  // Second filet : utilisateur immobile collé en bas de la page, aucun
  // événement de scroll ni d'intersection ne peut plus se déclencher alors que
  // le sentinel (donc du contenu à charger) reste dans le champ. Une vérification
  // périodique relance le chargement ; le sentinel est retiré en fin de liste,
  // ce qui rend la vérification inerte.
  setInterval(function () {
    if (!serversLoaded || serversLoadingMore || serversNoMore) return;
    if (!pages.serveurs || !pages.serveurs.classList.contains('active')) return;
    if (!serversSentinel) return;
    const rect = serversSentinel.getBoundingClientRect();
    if (rect.top < window.innerHeight) loadMoreServers();
  }, 700);

  // Langue courante de l'API : le choix de l'utilisateur (sélecteur « langue des
  // descriptions »), initialisé sur la langue du site définie par i18n.js.
  function getCurrentDescLang() {
    if (descLangSelect && descLangSelect.value) return descLangSelect.value;
    return getDefaultDescLangValue();
  }

  /* ── Tri côté API (?sort=) ──
     Le tri alphabétique est délégué à l'API (asc / desc). Le tri par note est
     fait localement sur les avis Supabase et sur toutes les fiches de serveurs
     notés, pour ne pas dépendre des notes propres à l'API ni de la pagination. */
  const API_SORT_PARAMS = {
    'name-asc': 'asc',
    'name-desc': 'desc',
  };
  // Vrai lorsque la liste affichée provient d'un appel API avec ?sort= (ordre déjà trié).
  let serversSortFromApi = false;

  // Paramètre ?sort= correspondant à une valeur du sélecteur de tri, ou null.
  function getApiSortParam(sortType) {
    return Object.prototype.hasOwnProperty.call(API_SORT_PARAMS, sortType) ? API_SORT_PARAMS[sortType] : null;
  }

  // Tri par défaut : « Note (décroissant) ». Le sélecteur HTML liste déjà cette
  // option en premier, mais on s'assure ici que l'état JS et l'UI sont alignés :
  // si l'option sélectionnée diffère (HTML modifié, réglage restauré…), l'état
  // JS suit le sélecteur ; sinon on force le sélecteur sur le tri par note.
  (function initDefaultSort() {
    if (!sortBySelect) return;
    const selectedSort = getApiSortParam(sortBySelect.value);
    if (selectedSort) serversApiSort = selectedSort;
    else sortBySelect.value = 'rating-desc';
  })();

  // Langues disponibles pour les descriptions des serveurs : la valeur du
  // sélecteur correspond au segment /db/<langue> de l'API.
  const DESC_LANG_OPTIONS = [
    { value: 'original', labelKey: 'servers.descLangOriginal' },
    { value: 'english', labelKey: 'servers.descLangEnglish' },
    { value: 'french', labelKey: 'servers.descLangFrench' },
    { value: 'turkish', labelKey: 'servers.descLangTurkish' },
    { value: 'ukrainian', labelKey: 'servers.descLangUkrainian' },
    { value: 'russian', labelKey: 'servers.descLangRussian' },
  ];

  // URL de base de l'API selon la langue choisie pour les descriptions des serveurs.
  function getServersApiUrl(lang) {
    const value = lang || getCurrentDescLang();
    const supported = DESC_LANG_OPTIONS.some(function (opt) { return opt.value === value; });
    return SERVERS_API_URL + '/db/' + (supported ? value : 'original');
  }

  // Recherche serveur côté API : /db/<lang>/search?q=<terme>. Le filtre pays
  // courant est passé en paramètre (&country=) comme pour la liste.
  function getServersSearchUrl(lang, query) {
    return getServersApiUrl(lang) + '/search?q=' + encodeURIComponent(query) + countryQueryParam();
  }

  // Recherche IA : /db/<lang>/ai-search?q=<texte>&limit=10 (même base que /search).
  const SERVERS_AI_SEARCH_LIMIT = 10;
  function getServersAiSearchUrl(lang, query) {
    return getServersApiUrl(lang) + '/ai-search?q=' + encodeURIComponent(query) +
      '&limit=' + SERVERS_AI_SEARCH_LIMIT + countryQueryParam();
  }

  // Infos d'un serveur dans une langue donnée :
  // /db/<langue>/<code d'invitation du serveur> → objet du serveur (description incluse).
  function getServerInfoUrl(lang, inviteCode) {
    return getServersApiUrl(lang) + '/' + encodeURIComponent(inviteCode);
  }

  // Paramètre &country= à ajouter aux URL de l'API, ou chaîne vide si aucun
  // filtre pays n'est actif (ex. '&country=FR').
  function countryQueryParam() {
    return serversApiCountry ? '&country=' + encodeURIComponent(serversApiCountry) : '';
  }

  // Statistiques de la base : /db/<lang>/stats → { count: <nombre de serveurs> }.
  // Avec un filtre pays, l'API renvoie le total de ce pays (?country=FR).
  function getServersStatsUrl(lang, country) {
    return getServersApiUrl(lang) + '/stats' + (country ? '?country=' + encodeURIComponent(country) : '');
  }

  // Extrait le dernier total_servers du relevé /stats le plus récent.
  function extractLatestStatsTotal(data) {
    const rows = Array.isArray(data && data.stats) ? data.stats : (Array.isArray(data) ? data : []);
    let latest = null;
    rows.forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      const total = parseInt(row.total_servers, 10);
      if (!total) return;
      if (!latest || String(row.date || '') >= String(latest.date || '')) {
        latest = { date: row.date || '', total: total };
      }
    });
    return latest ? latest.total : 0;
  }

  // Nombre total de serveurs de la base : le vrai total vient de /stats
  // (champ total_servers, comme la page Stats), et non du compteur abrégé de
  // /db/<langue>/stats qui peut se limiter à 100. Le filtre pays garde
  // l'endpoint dédié (?country=). Cache sessionStorage 30 min commun avec
  // l'accueil : une seule requête pour les deux.
  function fetchServersTotal(lang, country) {
    const value = lang || getCurrentDescLang();
    const CACHE_KEY = 'mc_servers_total_v2_' + value + (country ? '_' + country : '');
    const CACHE_TTL = 30 * 60 * 1000;
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (cached && cached.total > 0 && (Date.now() - cached.at) < CACHE_TTL) return Promise.resolve(cached.total);
    } catch (e) { /* ignore */ }
    function fromLegacy() {
      return apiFetch(getServersStatsUrl(value, country), {}, 12000)
        .then(function (res) { if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')'); return res.json(); })
        .then(function (data) { return parseInt(data && data.count, 10) || 0; });
    }
    const request = country ? fromLegacy() : apiFetch(SERVERS_API_URL + '/stats?days=7', {}, 12000)
      .then(function (res) { if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')'); return res.json(); })
      .then(function (data) {
        const total = extractLatestStatsTotal(data);
        if (!total) throw new Error('Total indisponible');
        return total;
      })
      .catch(fromLegacy);
    return request.then(function (total) {
      if (total) {
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), total: total })); } catch (e) { /* ignore */ }
      }
      return total;
    });
  }

  // Met à jour serversTotalCount (compteur de la page serveurs) via l'endpoint
  // stats, en tenant compte du filtre pays courant — même source que l'accueil.
  function refreshServersTotal(loadGen) {
    return fetchServersTotal(getCurrentDescLang(), serversApiCountry)
      .then(function (total) {
        if (loadGen !== undefined && loadGen !== serversLoadGeneration) return;
        if (total <= 0) return;
        serversTotalCount = total;
        if (serversLoaded && serversCountEl) serversCountEl.textContent = serversCountLabelText(filteredServers.length);
      })
      .catch(function () { /* ignore : le compteur restera en « N+ serveurs » */ });
  }

  // L'API est paginée : ?p=<taille>,<page> (50 serveurs par page, numérotation à partir de 1).
  function buildServersPageUrl(lang, page) {
    // Tri côté serveur : sort=asc|desc (alphabétique) ou
    // sort=rating_desc|rating_inv (meilleures / moins bonnes notes d'abord),
    // plus le filtre pays éventuel.
    let url = getServersApiUrl(lang) + '?p=' + SERVERS_API_PAGE_SIZE + ',' + page;
    if (serversApiSort) url += '&sort=' + serversApiSort;
    return url + countryQueryParam();
  }

  // Charge une page de l'API. Retourne les serveurs jamais vus jusqu'ici
  // (dédoublonnage par server_id : l'API peut répéter une entrée entre pages)
  // ainsi que le nombre de lignes brut, seul signal fiable de fin de liste
  // (le dédoublonnage peut réduire le compte même sur une page pleine).
  async function fetchServersPage(page, lang) {
    const res = await apiFetch(buildServersPageUrl(lang, page), {}, 12000);
    if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')');
    const servers = extractServers(await res.json());
    const fresh = [];
    for (let i = 0; i < servers.length; i++) {
      const s = servers[i];
      if (s && s.server_id && !serversSeenIds.has(s.server_id)) { serversSeenIds.add(s.server_id); fresh.push(s); }
    }
    return { fresh: fresh, raw: servers.length };
  }

  // Charge la page 1, puis laisse le scroll demander les pages suivantes.
  let serversLoadPromise = null;
  function loadServers(force) {
    // Anti-doublon : plusieurs déclencheurs peuvent appeler loadServers au
    // chargement (routage, changement de langue des descriptions…). On ne
    // relance pas si un chargement est déjà en cours, sauf demande explicite.
    if (serversLoadPromise && !force) return serversLoadPromise;
    serversLoadPromise = loadServersInner().finally(function () { serversLoadPromise = null; });
    return serversLoadPromise;
  }

  async function loadServersInner() {
    const loadGen = ++serversLoadGeneration;
    serversLoaded = false;
    serversLoadingMore = false;
    serversNoMore = false;
    serversConfirmingEnd = false;
    serversNextPage = 1;
    serversSeenIds = new Set();
    serversById.clear();
    allServers = [];
    serversTotalCount = 0;
    // Total pour le compteur : endpoint stats (comme la page d'accueil), filtré
    // par pays le cas échéant. Récupéré en parallèle des pages, le compteur
    // s'actualise dès réception (sans attendre la fin du chargement).
    refreshServersTotal(loadGen);
    try {
      const ratingsPromise = fetchAllServerRatings();
      let firstPage;
      try {
        firstPage = await fetchServersPage(1);
      } catch (err) {
        const currentDescLang = getCurrentDescLang();
        // Repli : langue de descriptions pas encore exposée par l'API (404),
        // on revient aux descriptions d'origine et le sélecteur suit.
        if (/404/.test(String((err && err.message) || err)) && currentDescLang !== 'original') {
          console.warn('Descriptions « ' + currentDescLang + ' » indisponibles, retour aux descriptions d\'origine :', (err && err.message) || err);
          if (descLangSelect) descLangSelect.value = 'original';
          refreshServersTotal(loadGen);
          firstPage = await fetchServersPage(1);
        } else if (serversApiSort && /500/.test(String((err && err.message) || err))) {
          // Repli : si l'API refuse le tri demandé (500), on relance sans sort
          // et le tri est refait localement dans computeFilteredServers().
          console.warn('Tri API "' + serversApiSort + '" refusé, retour au tri local :', (err && err.message) || err);
          serversApiSort = null;
          serversSortFromApi = false;
          firstPage = await fetchServersPage(1);
        } else {
          throw err;
        }
      }
      const ratings = await ratingsPromise;
      // L'ordre reçu vient du tri API si un tri est actif (alphabétique ou note).
      serversSortFromApi = !!serversApiSort;
      serversRatingsMap = ratings;
      allServers = firstPage.fresh;
      applyServerRatings(allServers, ratings);
      serversLoaded = true;
      // La page 1 est chargée : la pagination reprendra à la page 2.
      serversNextPage = 2;
      if (firstPage.raw < SERVERS_API_PAGE_SIZE) serversNoMore = true;
      updateCountryFilter();
      applyFiltersAndSort();
      handleServerShare();
      // Complète la liste avec toutes les fiches de serveurs qui ont des avis.
      loadRatedServersForCurrentList(loadGen, ratings);
    } catch (err) {
      serversSortFromApi = false;
      console.error(err);
      if (serversContainer) serversContainer.innerHTML = '<div class="error-state error-state-block"><p>' + window.i18n.t('servers.errorLoad') + '</p><p class="error-actions"><button type="button" class="btn btn-primary" data-servers-retry>' + window.i18n.t('servers.retry') + '</button><a class="btn btn-ghost" href="https://stats.uptimerobot.com/LxQkdgr4jJ" target="_blank" rel="noopener">' + window.i18n.t('servers.errorBtn') + '</a></p></div>';
      if (serversCountEl) serversCountEl.textContent = '';
    }
  }

  // Recharge la liste paginée depuis la page 1 quand l'ordre ou le filtre pays
  // doit venir de l'API : changement de tri/pays ou retour à la liste après
  // une recherche.
  function reloadServersFromApi() {
    serversLoaded = false;
    if (serversContainer) serversContainer.innerHTML = '<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span><p>' + window.i18n.t('servers.loading') + '</p></div>';
    if (serversCountEl) serversCountEl.textContent = '';
    loadServers();
  }

  const searchBtn = document.getElementById('search-btn');
  const aiSearchBtn = document.getElementById('ai-search-btn');

  function setAiSearchActive(active) {
    if (!aiSearchBtn) return;
    aiSearchBtn.classList.toggle('active', !!active);
    aiSearchBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  // Recherche serveur (normale ou IA) : le terme est envoyé à
  // /db/<lang>/search?q= ou /db/<lang>/ai-search?q=&limit=10, et seuls les
  // serveurs renvoyés par l'API sont affichés. Une recherche vide réaffiche la
  // liste paginée classique.
  function applyServerSearch(mode) {
    const searchMode = mode === 'ai' ? 'ai' : 'normal';
    const query = serverSearchInput ? serverSearchInput.value.trim() : '';
    const requestId = ++serversSearchRequestId;
    serversSearchQuery = query;
    serversSearchMode = query ? searchMode : 'normal';
    setAiSearchActive(serversSearchMode === 'ai');
    if (!query) {
      serversSearchResults = null;
      // Liste éventuellement dans l'ordre d'un tri API précédent, ou obsolète
      // après un changement de pays : on recharge la page 1 pour retrouver
      // l'ordre et le filtre pays courants de l'API.
      if (serversLoaded && (serversApiSort || serversSortFromApi || serversApiCountry)) { reloadServersFromApi(); return; }
      if (serversLoaded) applyFiltersAndSort();
      return;
    }
    // La liste paginée laisse la place aux résultats de recherche : son sentinel
    // de chargement (spinner sous la liste) doit disparaître avec elle.
    removeServersSentinel();
    const loadingKey = serversSearchMode === 'ai' ? 'servers.aiSearchLoading' : 'servers.loading';
    if (serversContainer) serversContainer.innerHTML = '<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span><p>' + window.i18n.t(loadingKey) + '</p></div>';
    if (serversCountEl) serversCountEl.textContent = '';
    const searchUrl = serversSearchMode === 'ai'
      ? getServersAiSearchUrl(null, query)
      : getServersSearchUrl(null, query);
    apiFetch(searchUrl, {}, serversSearchMode === 'ai' ? 25000 : 12000)
      .then(function (res) { if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')'); return res.json(); })
      .then(function (data) {
        if (requestId !== serversSearchRequestId) return;
        const results = extractServers(data);
        applyServerRatings(results, serversRatingsMap || new Map());
        serversSearchResults = results;
        computeFilteredServers();
        renderServers(filteredServers);
      })
      .catch(function (err) {
        if (requestId !== serversSearchRequestId) return;
        console.error('Erreur de recherche serveur', err);
        serversSearchResults = [];
        filteredServers = [];
        if (serversContainer) {
          if (serversSearchMode === 'ai') {
            serversContainer.innerHTML = '<div class="error-state error-state-block"><p>' + window.i18n.t('servers.aiSearchError') + '</p><p class="error-actions"><button type="button" class="btn btn-primary" data-servers-retry>' + window.i18n.t('servers.retry') + '</button></p></div>';
          } else {
            serversContainer.innerHTML = '<div class="error-state error-state-block"><p>' + window.i18n.t('servers.errorLoad') + '</p><p class="error-actions"><button type="button" class="btn btn-primary" data-servers-retry>' + window.i18n.t('servers.retry') + '</button><a class="btn btn-ghost" href="https://stats.uptimerobot.com/LxQkdgr4jJ" target="_blank" rel="noopener">' + window.i18n.t('servers.errorBtn') + '</a></p></div>';
          }
        }
        if (serversCountEl) serversCountEl.textContent = '';
      });
  }

  function applyServerAiSearch() {
    if (!serverSearchInput || !serverSearchInput.value.trim()) {
      if (serverSearchInput) serverSearchInput.focus();
      applyServerSearch('normal');
      return;
    }
    applyServerSearch('ai');
  }

  function triggerServerSearch() { applyServerSearch('normal'); }

  if (serverSearchInput) {
    serverSearchInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); triggerServerSearch(); } });
    serverSearchInput.addEventListener('search', triggerServerSearch);
    // Effacement du champ (croix native du <input type="search">) : retour à la liste.
    serverSearchInput.addEventListener('input', function () { if (!serverSearchInput.value && serversSearchResults !== null) applyServerSearch('normal'); });
  }
  if (searchBtn) searchBtn.addEventListener('click', triggerServerSearch);
  if (aiSearchBtn) aiSearchBtn.addEventListener('click', applyServerAiSearch);

  // État d'erreur unifié : « Réessayer » relance la recherche en cours, sinon
  // recharge la première page de la liste.
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-servers-retry]')) return;
    if (serverSearchInput && serverSearchInput.value.trim()) {
      triggerServerSearch();
    } else {
      serversLoaded = false;
      loadServers();
    }
  });
  const clearSearchBtn = document.getElementById('clear-search-btn');
  if (clearSearchBtn) clearSearchBtn.addEventListener('click', function () {
    if (!serverSearchInput) return;
    serverSearchInput.value = '';
    serverSearchInput.focus();
    applyServerSearch('normal');
  });
  if (sortBySelect) sortBySelect.addEventListener('change', function () {
    if (!serversLoaded) return;
    const v = sortBySelect.value;
    const previousApiSort = serversApiSort;
    // Tri côté API : alphabétique (sort=asc|desc) et par note
    // (sort=rating_desc|rating_inv). Si l'API refuse le tri (500),
    // loadServersInner retombe automatiquement sur le tri local.
    serversApiSort = getApiSortParam(v);
    if (serversApiSort && serversSearchResults === null) {
      // On affiche temporairement un loader, et on recharge la liste paginée.
      if (serversContainer) serversContainer.innerHTML = '<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span><p>' + window.i18n.t('servers.loading') + '</p></div>';
      if (serversCountEl) serversCountEl.textContent = '';
      loadServers().then(function () { applyFiltersAndSort(); });
      return;
    }
    if (!serversApiSort && previousApiSort && serversSearchResults === null) {
      // Retour au tri par défaut de l'API : la liste affichée est encore dans
      // l'ordre du tri précédent → rechargement depuis la page 1.
      reloadServersFromApi();
      return;
    }

    applyFiltersAndSort();
  });
  if (filterModeSelect) filterModeSelect.addEventListener('change', function () { if (!serversLoaded) return; applyFiltersAndSort(); });
  if (filterAdultSelect) filterAdultSelect.addEventListener('change', function () { if (!serversLoaded) return; applyFiltersAndSort(); });
  // Filtre pays : appliqué par l'API (&country=), donc la liste (et la
  // recherche) est rechargée depuis la page 1 ; le total du compteur suit avec
  // l'endpoint stats du pays (?country=).
  if (filterCountrySelect) filterCountrySelect.addEventListener('change', function () {
    if (!serversLoaded) return;
    const value = filterCountrySelect.value;
    const next = (value && value !== 'all') ? value : null;
    if (next === serversApiCountry) return;
    serversApiCountry = next;
    if (serversSearchQuery) { applyServerSearch(serversSearchMode === 'ai' ? 'ai' : 'normal'); return; }
    reloadServersFromApi();
  });
  if (descLangSelect) descLangSelect.addEventListener('change', function () {
    if (!document.getElementById('page-serveurs').classList.contains('active')) return;
    // Recherche en cours : on la relance dans la nouvelle langue.
    if (serversSearchQuery) { applyServerSearch(serversSearchMode === 'ai' ? 'ai' : 'normal'); return; }
    serversLoaded = false;
    if (serversContainer) serversContainer.innerHTML = '<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span><p>' + window.i18n.t('servers.loading') + '</p></div>';
    if (serversCountEl) serversCountEl.textContent = '';
    loadServers();
  });

  // Synchronise le sélecteur de langue des descriptions avec la langue du site (i18n).
  function syncDescLangSelect() {
    if (!descLangSelect) return;
    const value = getDefaultDescLangValue();
    if (descLangSelect.value !== value) {
      descLangSelect.value = value;
      descLangSelect.dispatchEvent(new Event('change'));
    }
  }
  syncDescLangSelect();

  /* ══════════════════════════════════════════════════════
     Système d'avis
     ══════════════════════════════════════════════════════ */
  function hasRecentlyReviewed(serverId) {
    const user = Deblock.getUser();
    if (user) return false;
    try { const data = JSON.parse(localStorage.getItem('mc_reviewed') || '{}'); const last = data[serverId]; return last && (Date.now() - last) < 3600000; } catch { return false; }
  }

  function markReviewed(serverId) {
    const user = Deblock.getUser();
    if (user) return;
    try { const data = JSON.parse(localStorage.getItem('mc_reviewed') || '{}'); data[serverId] = Date.now(); localStorage.setItem('mc_reviewed', JSON.stringify(data)); } catch { /* ignore */ }
  }

  async function fetchReviews(serverId) {
    const url = SUPABASE_URL + '/rest/v1/reviews?server_id=eq.' + encodeURIComponent(serverId) + '&order=created_at.desc&limit=50';
    const res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 15000);
    if (!res.ok) throw new Error('Erreur chargement avis (' + res.status + ')');
    return res.json();
  }

  async function submitReview(serverId, pseudo, rating, text) {
    const currentUser = Deblock.getUser();
    const payload = { server_id: serverId, pseudo: (pseudo || 'Anonyme').slice(0, 32).trim() || 'Anonyme', rating: rating, text: (text || '').slice(0, 280).trim() };
    if (currentUser) { payload.user_id = currentUser.id; payload.pseudo = Deblock.getDisplayName().slice(0, 32); }
    const res = await fetch(SUPABASE_URL + '/rest/v1/reviews', {
      method: 'POST',
      headers: Object.assign({}, getApiHeaders(), { 'Prefer': 'return=minimal' }),
      body: JSON.stringify(payload),
    });
    if (!res.ok) { const err = await res.json().catch(() => ({})); if (err.code === '23505') throw new Error('already_reviewed'); throw new Error(err.message || 'Erreur soumission'); }
  }

  function buildStarsHtml(rating, total) { total = total || 5; let html = ''; for (let i = 1; i <= total; i++) { html += '<span class="review-star' + (i <= rating ? ' filled' : '') + '">★</span>'; } return html; }

  function buildAvgHtml(reviews) {
    if (!reviews.length) return '<span class="reviews-no-badge">' + window.i18n.t('reviews.noReviewsBadge') + '</span>';
    const avg = (reviews.reduce(function (s, r) { return s + r.rating; }, 0) / reviews.length).toFixed(1);
    return '<span class="reviews-avg-badge">★ ' + avg + ' <span class="reviews-count">(' + reviews.length + ' avis)</span></span>';
  }

  function buildReviewCardsHtml(reviews) {
    if (!reviews.length) return '<p class="reviews-empty">' + window.i18n.t('reviews.noReviews') + '</p>';
    const currentUser = Deblock.getUser();
    const canModerateReviews = !!currentUser && canModerate(currentUser.id);
    return reviews.map(function (r) {
      // Aucun avis ne porte de statut « vérifié » : le pseudo et la date suffisent.
      var actions = '';
      if (canModerateReviews) {
        // Le bannissement n'est possible que si l'avis est rattaché à un compte
        // Deblock : les avis importés de Discord n'ont pas de user_id.
        var banBtn = r.user_id
          ? '<button type="button" class="review-mod-btn ban" data-review-action="ban" data-review-id="' + escapeHtml(r.id) + '" data-user-id="' + escapeHtml(r.user_id) + '" title="Bannir le compte de ' + escapeHtml(r.pseudo || 'cet avis') + '">🚫</button>'
          : '';
        actions = '<div class="review-moderation">'
          + '<button type="button" class="review-mod-btn delete" data-review-action="delete" data-review-id="' + escapeHtml(r.id) + '" title="' + (r.user_id ? 'Supprimer cet avis' : 'Supprimer cet avis (auteur non rattaché à un compte)') + '">🗑️</button>'
          + banBtn
          + '</div>';
      }
      return '<div class="review-card"><div class="review-header"><span class="review-stars">' + buildStarsHtml(r.rating) + '</span><span class="review-pseudo">' + escapeHtml(r.pseudo || 'Anonyme') + '</span><span class="review-date">' + escapeHtml(r.date || new Date(r.created_at).toLocaleDateString('fr-FR')) + '</span></div>' + (r.text ? '<p class="review-text">' + escapeHtml(r.text) + '</p>' : '') + actions + '</div>';
    }).join('');
  }

  /* Message éphémère dans la section des avis (la notification du chat n'est
     pas visible quand le chat est fermé). */
  function showReviewMsg(section, text, isError) {
    if (!section) return;
    var old = section.querySelector('.review-mod-msg');
    if (old) old.remove();
    var el = document.createElement('p');
    el.className = 'review-mod-msg';
    el.textContent = text;
    el.style.cssText = 'margin:0 0 .6rem;padding:.5rem .7rem;border-radius:6px;font-size:.85rem;'
      + 'background:' + (isError ? 'rgba(248,113,113,.14)' : 'rgba(74,222,128,.14)') + ';'
      + 'color:' + (isError ? '#f87171' : '#22c55e') + ';';
    var list = section.querySelector('.reviews-list');
    if (list) list.insertBefore(el, list.firstChild);
    setTimeout(function () { el.remove(); }, 4000);
  }

  /* Suppression d'un avis (modérateur ou admin) */
  async function deleteServerReview(reviewId, section) {
    const currentUser = Deblock.getUser();
    if (!currentUser || !canModerate(currentUser.id)) {
      showReviewMsg(section, '❌ Réservé aux modérateurs', true);
      return;
    }
    if (!confirm('Supprimer définitivement cet avis ?')) return;
    try {
      const res = await fetchWithTimeout(SUPABASE_URL + '/rest/v1/reviews?id=eq.' + encodeURIComponent(reviewId), {
        method: 'DELETE',
        headers: Object.assign({}, getApiHeaders(), { 'Prefer': 'return=minimal' }),
      }, 15000);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const serverId = section && section.dataset ? section.dataset.serverId : null;
      if (serverId) refreshReviewsList(await fetchReviews(serverId), section);
      showReviewMsg(section, '✅ Avis supprimé', false);
    } catch (err) {
      console.error('Erreur suppression avis:', err);
      showReviewMsg(section, '❌ Erreur lors de la suppression', true);
    }
  }

  /* Bannissement de l'auteur d'un avis : bascule ban/unban, comme dans le chat.
     Le bannissement porte sur le compte entier (Deblock.banUser), pas sur l'avis. */
  async function moderateReviewAuthor(userId, section) {
    const currentUser = Deblock.getUser();
    if (!currentUser || !isAdminUser(currentUser.id)) {
      showReviewMsg(section, '❌ Seul un admin peut bannir', true);
      return;
    }
    if (!userId) {
      showReviewMsg(section, "Cet avis n'est rattaché à aucun compte Deblock : supprimez-le plutôt", true);
      return;
    }
    if (await isUserBanned(userId)) {
      unbanChatUser(userId);
      showReviewMsg(section, '✅ Compte débanni', false);
      return;
    }
    const reason = prompt('Raison du bannissement ?', 'Comportement inapproprié');
    if (reason === null) return;
    if (confirm('Bannir ce compte ? Il ne pourra plus se connecter ni publier d’avis.')) {
      banChatUser(userId, reason);
      showReviewMsg(section, '✅ Compte banni', false);
    }
  }

  function bindStarPicker(picker) {
    if (!picker) return;
    const stars = picker.querySelectorAll('.star-pick');
    function refresh(selected, hovered) { stars.forEach(function (s) { const v = parseInt(s.dataset.val); s.classList.toggle('active', hovered ? v <= hovered : v <= selected); }); }
    stars.forEach(function (star) {
      star.addEventListener('mouseenter', function () { refresh(parseInt(picker.dataset.selected || 0), parseInt(star.dataset.val)); });
      star.addEventListener('mouseleave', function () { refresh(parseInt(picker.dataset.selected || 0), 0); });
      star.addEventListener('click', function () { picker.dataset.selected = star.dataset.val; refresh(parseInt(star.dataset.val), 0); });
    });
  }

  function renderReviewsSection(serverId) {
    const section = document.getElementById('modal-reviews-section');
    if (!section) return;
    section.dataset.serverId = serverId;
    const currentUser = Deblock.getUser();
    const alreadyReviewed = hasRecentlyReviewed(serverId);
    let formHtml;

    if (!currentUser) {
      formHtml = '<div class="review-deblock-prompt"><svg width="18" height="18" viewBox="0 0 24 24" fill="#22c55e"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg><span>Connectez-vous pour laisser un avis.</span><button type="button" class="btn-deblock-inline" id="review-deblock-login-btn">' + window.i18n.t('reviews.loginBtn') + '</button></div>';
    } else if (alreadyReviewed) { formHtml = '<p class="review-already-done">' + window.i18n.t('reviews.alreadyDone') + '</p>'; }
    else {
      formHtml = '<div class="review-form" id="review-form-wrap"><p class="review-form-title">Laisser un avis en tant que <strong style="color:var(--green-muted)">' + escapeHtml(Deblock.getDisplayName()) + '</strong></p><div class="review-form-fields"><div class="review-form-row"><div class="review-star-picker" data-selected="0"><span class="review-star-picker-label">' + window.i18n.t('reviews.ratingLabel') + '</span><span class="star-pick" data-val="1">★</span><span class="star-pick" data-val="2">★</span><span class="star-pick" data-val="3">★</span><span class="star-pick" data-val="4">★</span><span class="star-pick" data-val="5">★</span></div></div><textarea class="review-input review-text-input" placeholder="' + window.i18n.t('reviews.placeholder') + '" maxlength="280" rows="2"></textarea><div class="review-form-footer"><span class="review-char-count" id="review-char-count">0 / 280</span><button type="button" class="btn btn-primary review-submit-btn">Publier</button></div></div></div>';
    }

    section.innerHTML = '<div class="reviews-divider"></div><div class="reviews-header"><h3 class="reviews-title">' + window.i18n.t('reviews.title') + '</h3><div class="reviews-header-right"><span class="reviews-avg-wrap"><span class="reviews-no-badge">' + window.i18n.t('reviews.loading') + '</span></span><select class="reviews-sort-select" id="reviews-sort-select" aria-label="Trier les avis"><option value="recent">' + window.i18n.t('reviews.sortRecent') + '</option><option value="desc">' + window.i18n.t('reviews.sortDesc') + '</option><option value="asc">' + window.i18n.t('reviews.sortAsc') + '</option></select></div></div><div class="reviews-list" id="reviews-list-inner"><div class="reviews-spinner"><span class="mc-loader" aria-hidden="true"></span></div></div>' + formHtml;
    const reviewLoginBtn = section.querySelector('#review-deblock-login-btn');
    if (reviewLoginBtn) reviewLoginBtn.addEventListener('click', function () { if (!Deblock.getUser()) openAuthPage(); });
    // Actions de modération sur les avis : délégation d'événement, car la liste
    // est reconstruite à chaque rafraîchissement.
    section.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-review-action]');
      if (!btn) return;
      e.preventDefault();
      const action = btn.getAttribute('data-review-action');
      const reviewId = btn.getAttribute('data-review-id');
      if (action === 'delete') deleteServerReview(reviewId, section);
      else if (action === 'ban') moderateReviewAuthor(btn.getAttribute('data-user-id'), section);
    });
    bindStarPicker(section.querySelector('.review-star-picker'));
    const textarea = section.querySelector('.review-text-input');
    const charCount = section.querySelector('#review-char-count');
    if (textarea && charCount) { textarea.addEventListener('input', function () { charCount.textContent = textarea.value.length + ' / 280'; }); }
    const submitBtn = section.querySelector('.review-submit-btn');
    const picker = section.querySelector('.review-star-picker');
    if (submitBtn) {
      submitBtn.addEventListener('click', function () {
        const rating = picker ? parseInt(picker.dataset.selected || 0) : 0;
        if (!rating) { if (picker) { picker.classList.add('shake'); setTimeout(function () { picker.classList.remove('shake'); }, 450); } return; }
        const pseudo = currentUser ? Deblock.getDisplayName() : '';
        const text = textarea ? textarea.value.trim() : '';
        submitBtn.disabled = true;
        submitBtn.textContent = '…';
        submitReview(serverId, pseudo, rating, text)
          .then(function () { markReviewed(serverId); const form = document.getElementById('review-form-wrap'); if (form) form.innerHTML = '<p class="review-success-msg">' + window.i18n.t('reviews.success') + '</p>'; return fetchReviews(serverId); })
          .then(function (reviews) { refreshReviewsList(reviews, section); })
          .catch(function (err) { console.error(err); submitBtn.disabled = false; submitBtn.textContent = 'Publier'; const msg = err.message === 'already_reviewed' ? window.i18n.t('reviews.alreadyLeft') : window.i18n.t('reviews.error') + escapeHtml(err.message); submitBtn.insertAdjacentHTML('afterend', '<p class="review-error-msg">' + msg + '</p>'); });
      });
    }
    fetchReviews(serverId).then(function (reviews) { refreshReviewsList(reviews, section); const sortSelect = section.querySelector('#reviews-sort-select'); if (sortSelect) { sortSelect.addEventListener('change', function () { refreshReviewsList(reviews, section); }); } }).catch(function () { const list = document.getElementById('reviews-list-inner'); if (list) list.innerHTML = '<p class="reviews-empty">Impossible de charger les avis.</p>'; });
  }

  function sortReviews(reviews, mode) { const sorted = reviews.slice(); if (mode === 'desc') sorted.sort(function (a, b) { return b.rating - a.rating; }); else if (mode === 'asc') sorted.sort(function (a, b) { return a.rating - b.rating; }); return sorted; }

  function refreshReviewsList(reviews, section) { const sortSelect = section.querySelector('#reviews-sort-select'); const mode = sortSelect ? sortSelect.value : 'recent'; const sorted = sortReviews(reviews, mode); const list = document.getElementById('reviews-list-inner'); if (list) list.innerHTML = buildReviewCardsHtml(sorted); const avgWrap = section.querySelector('.reviews-avg-wrap'); if (avgWrap) avgWrap.innerHTML = buildAvgHtml(reviews); }

  /* ── Pop-up "Rejoindre" ── */
  const serverModal = document.getElementById('server-modal');
  const modalServerName = document.getElementById('modal-server-name');
  const modalCode = document.getElementById('modal-code');
  const modalCopyBtn = document.getElementById('modal-copy-btn');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalCloseBtn2 = document.getElementById('modal-close-btn-2');
  let modalCopyResetTimer = null;

  function syncModalOpenState() {
    const serverModalOpen = !!(serverModal && !serverModal.hidden);
    const playersModalOpen = !!(playersModal && !playersModal.hidden);
    const officialEl = document.getElementById('official-modal');
    const officialModalOpen = !!(officialEl && !officialEl.hidden);
    document.body.classList.toggle('modal-open', serverModalOpen || playersModalOpen || officialModalOpen);
  }

  // Valeur par défaut du sélecteur de langue des descriptions : la langue du site (i18n).
  // Les langues sans descriptions dédiées dans l'API retombent sur l'anglais.
  function getDefaultDescLangValue() {
    const siteLang = window.i18n && window.i18n.lang;
    if (siteLang === 'fr') return 'french';
    if (siteLang === 'tr') return 'turkish';
    if (siteLang === 'uk') return 'ukrainian';
    if (siteLang === 'ru') return 'russian';
    return 'english';
  }

  // Serveur partagé (?server=ID) pas encore chargé : on rouvre la modale dès
  // qu'il apparaît dans une page fraîchement chargée.
  function checkPendingShare() {
    if (!pendingShareServerId) return;
    const server = allServers.find(function (s) { return s.server_id === pendingShareServerId; });
    if (!server) return;
    pendingShareServerId = null;
    if (!document.getElementById('page-serveurs').classList.contains('active')) navigate('serveurs');
    setTimeout(function () { openServerDetailsModal(server); }, 300);
  }

  function openServerDetailsModal(server) {
    if (!serverModal) return;
    const name = server.server_name || window.i18n.t('servers.noName');
    const description = server.description || 'Aucune description disponible.';
    const code = server.server_id || '';
    const players = server.online ? (server.connected_players || 0) : 0;
    const maxPlayers = server.max_players != null ? server.max_players : '?';
    const discordUrl = getServerDiscordUrl(server);
    const adminName = server.admin_name || 'Non spécifié';
    const country = getServerCountry(server);
    const location = extractServerLocation(server) || country;
    if (modalServerName) modalServerName.textContent = name;
    if (modalCode) modalCode.textContent = code;
    const modalBody = document.querySelector('.modal-body');
    if (modalBody) {
      const descLangValue = getCurrentDescLang();
      const descOptions = DESC_LANG_OPTIONS.map(function (opt) {
        return { value: opt.value, label: window.i18n.t(opt.labelKey), selected: descLangValue === opt.value };
      }).map(function (opt) { return '<option value="' + opt.value + '"' + (opt.selected ? ' selected' : '') + '>' + escapeHtml(opt.label) + '</option>'; }).join('');
      const updatedDate = getServerUpdatedAtDate(server);
      const updatedItemHtml = updatedDate
        ? '<div class="modal-info-item modal-info-updated"><span class="modal-info-label">🕒 ' + escapeHtml(window.i18n.t('servers.updatedAtLabel')) + '</span><span class="modal-info-value">' + escapeHtml(formatServerDate(updatedDate)) + '</span></div>'
        : '';
      modalBody.innerHTML = '<div class="modal-details"><div class="modal-description"><h3>' + escapeHtml(window.i18n.t('modal.descriptionTitle')) + '</h3><p id="modal-description-text">' + escapeHtml(description) + '</p><div class="modal-desc-lang"><span class="modal-desc-lang-label">' + escapeHtml(window.i18n.t('servers.descLangLabel')) + '</span><select id="modal-desc-lang" class="modal-desc-lang-select" aria-label="' + escapeHtml(window.i18n.t('servers.descLangLabel')) + '">' + descOptions + '</select></div></div><div class="modal-info-grid"><!-- <div class="modal-info-item"><span class="modal-info-label">👥 Joueurs</span><span class="modal-info-value">' + players + ' / ' + maxPlayers + '</span></div> --><div class="modal-info-item"><span class="modal-info-label">👑 Administrateur</span><span class="modal-info-value">' + escapeHtml(adminName) + '</span></div><div class="modal-info-item"><span class="modal-info-label">📍 Localisation</span><span class="modal-info-value">' + escapeHtml(location) + '</span></div>' + updatedItemHtml + '</div>' + (discordUrl ? '<div class="modal-deblock-link"><a href="' + escapeHtml(discordUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-discord">' + DISCORD_ICON + '<span>' + escapeHtml(window.i18n.t('modal.joinDiscord')) + '</span></a></div>' : '') + '</div>';
      const descLangSelect = document.getElementById('modal-desc-lang');
      if (descLangSelect) {
        descLangSelect.addEventListener('change', function () {
          const textEl = document.getElementById('modal-description-text');
          const lang = descLangSelect.value;
          if (!textEl) return;
          textEl.textContent = '…';
          // Description dans la langue choisie : infos du serveur via son code
          // d'invitation (/db/<langue>/<code>), sans recharger toute la base.
          apiFetch(getServerInfoUrl(lang, code), {}, 12000)
            .then(function (res) { if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')'); return res.json(); })
            .then(function (data) {
              // L'endpoint renvoie l'objet du serveur (liste d'un seul élément
              // tolérée au cas où l'API changerait de forme).
              const info = Array.isArray(data) ? (data[0] || null) : data;
              textEl.textContent = (info && info.description) ? info.description : window.i18n.t('servers.noDesc');
            })
            .catch(function () { textEl.textContent = window.i18n.t('servers.noDesc'); });
        });
      }
    }
    serverModal.hidden = false;
    syncModalOpenState();
    renderReviewsSection(code);
    const shareBtn = document.getElementById('modal-share-btn');
    if (shareBtn) {
      shareBtn.onclick = function () {
        const shareUrl = window.location.origin + pagePath('serveurs') + '?server=' + encodeURIComponent(code);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(function () { shareBtn.textContent = '✅ Lien copié !'; setTimeout(function () { shareBtn.textContent = window.i18n.t('modal.share'); }, 2000); }).catch(function () { fallbackCopyText(shareUrl); shareBtn.textContent = '✅ Lien copié !'; setTimeout(function () { shareBtn.textContent = window.i18n.t('modal.share'); }, 2000); });
        } else { fallbackCopyText(shareUrl); shareBtn.textContent = '✅ Lien copié !'; setTimeout(function () { shareBtn.textContent = window.i18n.t('modal.share'); }, 2000); }
      };
    }
    const modalEyebrow = document.querySelector('.modal-eyebrow');
    if (modalEyebrow) modalEyebrow.textContent = window.i18n.t('modal.serverInfo');
  }

  function handleServerShare() {
    let serverId = null;
    const params = new URLSearchParams(window.location.search);
    serverId = params.get('server');
    if (!serverId) {
      const hash = window.location.hash || '';
      if (hash.includes('?server=')) {
        const hashParams = new URLSearchParams(hash.split('?')[1] || '');
        serverId = hashParams.get('server');
      }
    }
    if (!serverId) return;
    const server = allServers.find(function (s) { return s.server_id === serverId; });
    if (server) {
      if (!document.getElementById('page-serveurs').classList.contains('active')) navigate('serveurs');
      setTimeout(function () { openServerDetailsModal(server); }, 300);
    } else if (serversLoaded && !serversNoMore) {
      // Serveur pas encore chargé (liste paginée) : on continue de charger les
      // pages en arrière-plan jusqu'à le trouver.
      pendingShareServerId = serverId;
      fetchNextServersPage();
    }
  }

  function openServerModal(name, code) { if (!serverModal) return; if (modalServerName) modalServerName.textContent = name || window.i18n.t('modal.server'); if (modalCode) modalCode.textContent = code || '—'; if (modalCopyBtn) modalCopyBtn.textContent = window.i18n.t('modal.copy'); serverModal.hidden = false; syncModalOpenState(); }

  function closeServerModal() { if (!serverModal) return; serverModal.hidden = true; syncModalOpenState(); }

  function fallbackCopyText(text) { const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.focus(); ta.select(); try { document.execCommand('copy'); } catch (e) { /* ignore */ } document.body.removeChild(ta); }

  if (modalCopyBtn) {
    modalCopyBtn.addEventListener('click', function () {
      const code = modalCode ? modalCode.textContent : '';
      if (!code) return;
      function showCopied() { modalCopyBtn.textContent = 'Copié ✓'; clearTimeout(modalCopyResetTimer); modalCopyResetTimer = setTimeout(function () { modalCopyBtn.textContent = window.i18n.t('modal.copy'); }, 1600); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(showCopied).catch(function () { fallbackCopyText(code); showCopied(); });
      else { fallbackCopyText(code); showCopied(); }
    });
  }
  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeServerModal);
  if (modalCloseBtn2) modalCloseBtn2.addEventListener('click', closeServerModal);
  if (serverModal) serverModal.addEventListener('click', function (e) { if (e.target === serverModal) closeServerModal(); });

  /* ── Pop-up "Liste des joueurs" ── */
  const PLAYERS_API_URL = 'https://autumn-shadow-2f3a.creatif-france.workers.dev/';
  const playersModal = document.getElementById('players-modal');
  const playersModalTitle = document.getElementById('players-modal-title');
  const playersModalCount = document.getElementById('players-modal-count');
  const playersListContainer = document.getElementById('players-list-container');
  const playersSearchInput = document.getElementById('players-search-input');
  const playersModalCloseBtn = document.getElementById('players-modal-close-btn');
  const playersModalCloseBtn2 = document.getElementById('players-modal-close-btn-2');
  let currentPlayersList = [];
  let playersFetchAbortController = null;

  function genderIcon(gender) { switch (gender) { case 'staff': return '🛡️'; case 'admin': return '👑'; case 'female': return '♀️'; case 'male': return '♂️'; default: return '👤'; } }

  function renderPlayerTagHtml(tag, fallbackName) {
    if (!tag) return '<span class="player-name">' + escapeHtml(fallbackName || '') + '</span>';
    const ESC = '\u001b';
    let out = '', currentColor = null, inBadge = false, buffer = '', badgeBuffer = '', i = 0;
    function colorSpan(text) { if (!text) return ''; const style = currentColor ? ' style="color:' + escapeHtml(currentColor) + '"' : ''; return '<span' + style + '>' + escapeHtml(text) + '</span>'; }
    function flushBuffer() { if (buffer) { out += colorSpan(buffer); buffer = ''; } }
    while (i < tag.length) {
      const ch = tag[i];
      if (ch === ESC) {
        const next = tag[i + 1];
        if (next === '(') { const closeIdx = tag.indexOf(')', i + 2); if (closeIdx === -1) { i += 1; continue; } const code = tag.slice(i + 2, closeIdx); const atIdx = code.indexOf('@'); const key = atIdx === -1 ? code : code.slice(0, atIdx); const value = atIdx === -1 ? '' : code.slice(atIdx + 1); if (key === 'c') { flushBuffer(); currentColor = value || null; } else if (key === 'T') { flushBuffer(); inBadge = true; badgeBuffer = ''; } i = closeIdx + 1; continue; }
        if (next === 'E') { if (inBadge) { const style = currentColor ? ' style="border-color:' + escapeHtml(currentColor) + ';color:' + escapeHtml(currentColor) + '"' : ''; out += '<span class="player-badge"' + style + '>' + escapeHtml(badgeBuffer) + '</span>'; inBadge = false; badgeBuffer = ''; } i += 2; continue; }
        i += 1; continue;
      }
      if (inBadge) badgeBuffer += ch;
      else buffer += ch;
      i += 1;
    }
    flushBuffer(); if (inBadge && badgeBuffer) out += colorSpan(badgeBuffer);
    return '<span class="player-name">' + out + '</span>';
  }

  function renderPlayersList(players, query) {
    if (!playersListContainer) return;
    if (!players.length) { playersListContainer.innerHTML = '<div class="empty-state"><p>' + window.i18n.t('modal.noPlayers') + '</p></div>'; return; }
    const q = (query || '').trim().toLowerCase();
    const list = q ? players.filter(function (p) { return (p.name || '').toLowerCase().indexOf(q) !== -1; }) : players;
    if (!list.length) { playersListContainer.innerHTML = '<div class="empty-state"><p>' + window.i18n.t('modal.noPlayerMatch') + '</p></div>'; return; }
    playersListContainer.innerHTML = list.map(function (p) { const icon = genderIcon(p.gender); const nameHtml = renderPlayerTagHtml(p.tag, p.name); return '<div class="player-row"><span class="player-icon" aria-hidden="true">' + icon + '</span>' + nameHtml + '</div>'; }).join('');
  }

  function openPlayersModal(server) {
    if (!playersModal) return;
    const name = server.server_name || window.i18n.t('modal.server');
    const serverId = server.server_id || '';
    if (playersModalTitle) playersModalTitle.textContent = name;
    if (playersSearchInput) playersSearchInput.value = '';
    currentPlayersList = [];
    if (playersModalCount) playersModalCount.textContent = '';
    if (playersListContainer) playersListContainer.innerHTML = '<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span><p>' + window.i18n.t('modal.loadingPlayers') + '</p></div>';
    playersModal.hidden = false;
    syncModalOpenState();
    if (!serverId) { playersListContainer.innerHTML = '<div class="error-state"><p>' + window.i18n.t('modal.noInviteCode') + '</p></div>'; return; }
    if (playersFetchAbortController) playersFetchAbortController.abort();
    playersFetchAbortController = new AbortController();
    fetch(PLAYERS_API_URL + '?server_id=' + encodeURIComponent(serverId), { signal: playersFetchAbortController.signal })
      .then(function (res) { if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')'); return res.json(); })
      .then(function (data) { const players = Array.isArray(data.players) ? data.players : []; const max = data.max_players != null ? data.max_players : (server.max_players != null ? server.max_players : '?'); currentPlayersList = players; if (playersModalCount) playersModalCount.textContent = players.length + ' / ' + max + ' ' + (players.length === 1 ? window.i18n.t('modal.playerOnline1') : window.i18n.t('modal.playerOnlineN')); renderPlayersList(players, playersSearchInput ? playersSearchInput.value : ''); })
      .catch(function (err) { if (err && err.name === 'AbortError') return; console.error(err); if (playersListContainer) playersListContainer.innerHTML = '<div class="error-state"><p>' + window.i18n.t('modal.errorPlayers') + '</p><p style="margin-top:0.5rem;font-size:0.85rem;color:var(--text-dim)">' + window.i18n.t('modal.errorPlayersHint') + '</p></div>'; });
  }

  function closePlayersModal() { if (!playersModal) return; playersModal.hidden = true; syncModalOpenState(); if (playersFetchAbortController) playersFetchAbortController.abort(); }
  if (playersSearchInput) playersSearchInput.addEventListener('input', function () { renderPlayersList(currentPlayersList, playersSearchInput.value); });
  if (playersModalCloseBtn) playersModalCloseBtn.addEventListener('click', closePlayersModal);
  if (playersModalCloseBtn2) playersModalCloseBtn2.addEventListener('click', closePlayersModal);
  if (playersModal) playersModal.addEventListener('click', function (e) { if (e.target === playersModal) closePlayersModal(); });
  /* ── Pop-up « serveur officiel » ── */
  const officialModal = document.getElementById('official-modal');
  const officialModalCloseBtn = document.getElementById('official-modal-close-btn');
  const officialModalCloseBtn2 = document.getElementById('official-modal-close-btn-2');

  function openOfficialServerModal() { if (!officialModal) return; officialModal.hidden = false; syncModalOpenState(); }
  function closeOfficialServerModal() { if (!officialModal) return; officialModal.hidden = true; syncModalOpenState(); }
  if (officialModalCloseBtn) officialModalCloseBtn.addEventListener('click', closeOfficialServerModal);
  if (officialModalCloseBtn2) officialModalCloseBtn2.addEventListener('click', closeOfficialServerModal);
  if (officialModal) officialModal.addEventListener('click', function (e) { if (e.target === officialModal) closeOfficialServerModal(); });

  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; if (officialModal && !officialModal.hidden) { closeOfficialServerModal(); return; } if (playersModal && !playersModal.hidden) { closePlayersModal(); return; } if (serverModal && !serverModal.hidden) closeServerModal(); });

  /* ── Language change ── */
  document.addEventListener('langchange', function () { syncDescLangSelect(); if (serversLoaded) renderServers(serversActiveList || filteredServers, serversDisplayedCount); if (updatesLoaded && updatesContainer) { updatesLoaded = false; serversLoaded = false; loadUpdates(); loadServers(); } var dcPage = document.getElementById('page-le-jeu'); if (dcPage && dcPage.classList.contains('active')) renderDatacenters(); if (downloadsLoaded && downloadsData) { populateVersionSelect(androidSelect, androidBtn, downloadsData.android || []); populateVersionSelect(windowsSelect, windowsBtn, downloadsData.windows || []); } var modalCopyBtn = document.getElementById('modal-copy-btn'); if (modalCopyBtn && !modalCopyBtn._copied) modalCopyBtn.textContent = window.i18n.t('modal.copy'); document.title = getPageTitle(currentPageFromPath()); history.replaceState(null, '', pagePath(currentPageFromPath()) + (location.search || '')); });

  /* ── Son ──
     Le bruit de clic se coupe depuis le menu Paramètres (bouton « Sons de
     clic »). Le choix vit dans localStorage (mc_click_sounds = 'off') et suit
     le compte via js/user-prefs.js. */
  var CLICK_SOUND_KEY = 'mc_click_sounds';

  function clickSoundsEnabled() {
    try { return localStorage.getItem(CLICK_SOUND_KEY) !== 'off'; } catch (e) { return true; }
  }

  document.addEventListener('click', function (e) {
    if (!clickSoundsEnabled()) return;
    const target = e.target.closest('a, button, [role="button"]');
    if (!target) return;
    const audio = new Audio('/btn_press.ogg');
    audio.play().catch(function (err) { console.warn('Impossible de jouer le son :', err); });
  });

  (function initClickSoundSetting() {
    var btn = document.getElementById('settings-click-sound');
    if (!btn) return;
    var paint = function () {
      btn.setAttribute('aria-checked', clickSoundsEnabled() ? 'true' : 'false');
    };
    paint();
    btn.addEventListener('click', function () {
      try {
        localStorage.setItem(CLICK_SOUND_KEY, clickSoundsEnabled() ? 'off' : 'on');
      } catch (e) { /* stockage indisponible */ }
      paint();
      if (window.UserPrefs && typeof UserPrefs.push === 'function') UserPrefs.push();
    });
    // Le compte vient d'être lu (connexion, autre appareil) : on relit le choix.
    document.addEventListener('prefschange', paint);
  })();

  /* ── Fonctions du chat ── */

  let chatLoadSeq = 0;
  let privateConversations = [];
  let currentPrivatePartnerName = '';

  function chatT(key, fallback) {
    try {
      if (window.i18n && typeof window.i18n.t === 'function') {
        var value = window.i18n.t(key);
        if (value && value !== key) return value;
      }
    } catch (e) { /* i18n indisponible */ }
    return fallback || '';
  }

  function chatDayKey(value) {
    var d = value instanceof Date ? value : new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function compareChatMessages(a, b) {
    var byDate = String(a.created_at || '').localeCompare(String(b.created_at || ''));
    if (byDate !== 0) return byDate;
    return String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
  }

  function chatYesterdayKey() {
    var now = new Date();
    return chatDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  }

  function chatDayLabel(dayKey) {
    if (!dayKey) return '';
    if (dayKey === chatDayKey(new Date())) return chatT('chat.today', "Aujourd'hui");
    if (dayKey === chatYesterdayKey()) return chatT('chat.yesterday', 'Hier');
    var parts = dayKey.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var lang = (window.i18n && window.i18n.lang) || document.documentElement.lang || 'fr';
    try {
      return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    } catch (e) {
      return d.toLocaleDateString();
    }
  }

  function buildDaySeparatorHtml(dayKey) {
    return '<div class="chat-day-separator" role="separator" data-day="' + escapeHtmlChat(dayKey) + '"><span>' + escapeHtmlChat(chatDayLabel(dayKey)) + '</span></div>';
  }

  function chatLoadingHtml() {
    return '<p class="chat-loading">' + escapeHtmlChat(chatT('chat.loading', 'Chargement…')) + '</p>';
  }

  function privatePartnerName(partnerId) {
    if (currentPrivatePartnerName) return currentPrivatePartnerName;
    for (var i = 0; i < privateConversations.length; i++) {
      if (privateConversations[i].partnerId === partnerId) return privateConversations[i].partnerName;
    }
    return chatT('chat.privateUnknownUser', 'Utilisateur');
  }

  function paintChatHeader() {
    var title = document.getElementById('chat-title');
    var backBtn = document.getElementById('chat-private-back');
    var inPrivateConversation = currentChatTab === 'private' && !!currentPrivatePartner;
    if (backBtn) backBtn.hidden = !inPrivateConversation;
    if (!title) return;
    if (currentChatTab === 'private') {
      var label = inPrivateConversation
        ? privatePartnerName(currentPrivatePartner)
        : chatT('chat.privateTitle', 'Messages privés');
      title.innerHTML = '💬 <span class="chat-header-title-accent">' + escapeHtmlChat(label) + '</span>';
      return;
    }
    var titles = {
      'global': 'Global <span class="chat-header-title-accent">Chat</span>',
      'french': '🇫🇷 <span class="chat-header-title-accent">French</span>',
      'english': '🇬🇧 <span class="chat-header-title-accent">English</span>'
    };
    title.innerHTML = titles[currentChatTab] || titles.global;
  }

  function updateChatFooterVisibility() {
    var footer = document.querySelector('#chat-window .chat-footer');
    var inputArea = document.getElementById('chat-input-area');
    var loginArea = document.getElementById('chat-login-area');
    var loggedIn = !!(window.Deblock && Deblock.getUser());
    var isPrivate = currentChatTab === 'private';
    var inConversation = isPrivate && !!currentPrivatePartner;
    if (footer) footer.hidden = loggedIn && isPrivate && !inConversation;
    if (loggedIn) {
      if (inputArea) inputArea.hidden = false;
      if (loginArea) loginArea.hidden = true;
    } else {
      if (inputArea) inputArea.hidden = true;
      if (loginArea) loginArea.hidden = false;
    }
    if (chatInput) {
      var placeholder = inConversation
        ? chatT('chat.privatePlaceholder', 'Écrire un message privé...')
        : chatT('chat.placeholder', 'Écrire un message...');
      chatInput.placeholder = placeholder;
      chatInput.setAttribute('aria-label', placeholder);
    }
  }

  function paintChatChrome() {
    chatMessagesEl = document.getElementById('chat-messages');
    if (chatMessagesEl) {
      chatMessagesEl.classList.toggle('chat-messages--conversations', currentChatTab === 'private' && !currentPrivatePartner);
    }
    paintChatHeader();
    updateChatFooterVisibility();
  }

  function resetChatMessagesView() {
    chatLoadSeq++;
    chatMessages = [];
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    chatMessagesEl.innerHTML = chatLoadingHtml();
  }

  function switchChatTab(tab, partnerId, partnerName) {
    if (['global', 'french', 'english', 'private'].indexOf(tab) === -1) tab = 'global';
    currentChatTab = tab;
    if (tab === 'private') {
      if (partnerId) {
        currentPrivatePartner = partnerId;
        currentPrivatePartnerName = partnerName || '';
      } else {
        currentPrivatePartner = null;
        currentPrivatePartnerName = '';
      }
    } else {
      currentPrivatePartner = null;
      currentPrivatePartnerName = '';
    }

    document.querySelectorAll('.chat-tab').forEach(function (el) {
      el.classList.remove('active');
    });
    var tabEl = document.querySelector('.chat-tab[data-tab="' + tab + '"]');
    if (tabEl) tabEl.classList.add('active');

    paintChatChrome();

    // Changement d'onglet : on recharge toujours la vue, sans appui sur le
    // bouton refresh. La liste des conversations déjà connue s'affiche tout de
    // suite puis se met à jour toute seule.
    if (tab === 'private' && !currentPrivatePartner && privateConversations.length > 0 && window.Deblock && Deblock.getUser()) {
      chatMessages = [];
      chatLoadSeq++;
      chatMessagesEl = document.getElementById('chat-messages');
      renderPrivateConversations(privateConversations);
      loadChatMessagesForTab('private', null, { silent: true });
    } else {
      resetChatMessagesView();
      loadChatMessagesForTab(tab, currentPrivatePartner);
    }
  }

  function openPrivateConversation(partnerId, partnerName) {
    if (!partnerId) return;
    if (!Deblock.getUser()) {
      showTemporaryNotification('❌ ' + chatT('chat.privateLoginPrompt', 'Connectez-vous pour voir vos messages privés.'));
      return;
    }
    switchChatTab('private', partnerId, partnerName);
  }

  function startPrivateChat(userId, username) {
    const currentUser = Deblock.getUser();
    if (!currentUser) {
      showTemporaryNotification('❌ Connectez-vous pour envoyer des messages privés');
      return;
    }
    if (userId === currentUser.id) {
      showTemporaryNotification('❌ Vous ne pouvez pas vous envoyer un message à vous-même');
      return;
    }
    currentPrivatePartner = userId;
    currentPrivatePartnerName = username || '';
    var chatWindow = document.getElementById('chat-window');
    if (chatWindow && chatWindow.hidden) {
      openChat();
    }
    switchChatTab('private', userId, username);
    showTemporaryNotification('💬 Conversation privée avec ' + username, true);
  }

  function buildPrivateConversations(rows, myId) {
    function validName(name) {
      return name && name !== 'Inconnu' && name !== 'Anonyme' ? name : '';
    }
    var byPartner = {};
    var list = [];
    (rows || []).forEach(function (m) {
      var partnerId = m.sender_id === myId ? m.receiver_id : m.sender_id;
      if (!partnerId || partnerId === myId) return;
      var name = validName(m.sender_id === partnerId ? m.sender_username : m.receiver_username);
      var entry = byPartner[partnerId];
      if (!entry) {
        entry = {
          partnerId: partnerId,
          partnerName: name || '',
          lastMessage: m.message || '',
          lastAt: m.created_at || '',
          lastFromMe: m.sender_id === myId
        };
        byPartner[partnerId] = entry;
        list.push(entry);
      } else if (!entry.partnerName && name) {
        entry.partnerName = name;
      }
    });
    var fallbackName = chatT('chat.privateUnknownUser', 'Utilisateur');
    list.forEach(function (entry) {
      if (!entry.partnerName) entry.partnerName = fallbackName;
    });
    list.sort(function (a, b) {
      return String(b.lastAt).localeCompare(String(a.lastAt));
    });
    return list;
  }

  async function fetchPrivateConversations() {
    var currentUser = Deblock.getUser();
    if (!currentUser) return [];
    var myId = encodeURIComponent(currentUser.id);
    var url = SUPABASE_URL + '/rest/v1/private_messages?select=*&or=(sender_id.eq.' + myId + ',receiver_id.eq.' + myId + ')&order=created_at.desc&limit=500';
    var res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 15000);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var rows = await res.json();
    return buildPrivateConversations(Array.isArray(rows) ? rows : [], currentUser.id);
  }

  function formatChatListTime(isoString) {
    if (!isoString) return '';
    var day = chatDayKey(isoString);
    if (!day) return '';
    if (day === chatDayKey(new Date())) return formatTime(isoString);
    if (day === chatYesterdayKey()) return chatT('chat.yesterday', 'Hier');
    var parts = day.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var lang = (window.i18n && window.i18n.lang) || document.documentElement.lang || 'fr';
    try {
      var sameYear = d.getFullYear() === new Date().getFullYear();
      return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' }).format(d);
    } catch (e) {
      return d.toLocaleDateString();
    }
  }

  var lastConversationsSignature = '';

  function conversationsSignature(convs) {
    return convs.map(function (c) {
      return c.partnerId + ':' + c.lastAt + ':' + c.lastMessage + ':' + c.partnerName + ':' + (c.lastFromMe ? '1' : '0');
    }).join('|');
  }

  function renderPrivateConversations(convs) {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    var youPrefix = '<span class="chat-conv-you">' + escapeHtmlChat(chatT('chat.privateYou', 'Vous :')) + '</span> ';
    lastConversationsSignature = conversationsSignature(convs);
    chatMessagesEl.innerHTML = convs.map(function (c) {
      var name = c.partnerName || chatT('chat.privateUnknownUser', 'Utilisateur');
      var initial = name.trim().charAt(0).toUpperCase() || '?';
      return '<button type="button" class="chat-conv" data-partner-id="' + escapeHtmlChat(c.partnerId) + '" data-partner-name="' + escapeHtmlChat(name) + '">'
        + '<span class="chat-conv-avatar" aria-hidden="true">' + escapeHtmlChat(initial) + '</span>'
        + '<span class="chat-conv-body">'
        + '<span class="chat-conv-top"><span class="chat-conv-name">' + escapeHtmlChat(name) + '</span>'
        + '<span class="chat-conv-time">' + escapeHtmlChat(formatChatListTime(c.lastAt)) + '</span></span>'
        + '<span class="chat-conv-preview">' + (c.lastFromMe ? youPrefix : '') + escapeHtmlChat(c.lastMessage) + '</span>'
        + '</span>'
        + '</button>';
    }).join('');
    chatMessagesEl.querySelectorAll('.chat-conv').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openPrivateConversation(btn.getAttribute('data-partner-id'), btn.getAttribute('data-partner-name'));
      });
    });
  }

  function renderPrivateEmptyState() {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    lastConversationsSignature = '';
    chatMessagesEl.innerHTML = '<div class="chat-private-empty">'
      + '<div class="chat-private-empty-icon" aria-hidden="true">💬</div>'
      + '<p class="chat-private-empty-title">' + escapeHtmlChat(chatT('chat.privateEmpty', 'Aucune conversation privée')) + '</p>'
      + '<p class="chat-private-empty-hint">' + escapeHtmlChat(chatT('chat.privateEmptyHint', 'Ouvrez une conversation depuis un message public avec le bouton 💬.')) + '</p>'
      + '</div>';
  }

  function renderPrivateLoginState() {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    lastConversationsSignature = '';
    chatMessagesEl.innerHTML = '<div class="chat-private-empty">'
      + '<div class="chat-private-empty-icon" aria-hidden="true">🔒</div>'
      + '<p class="chat-private-empty-title">' + escapeHtmlChat(chatT('chat.privateLoginPrompt', 'Connectez-vous pour voir vos messages privés.')) + '</p>'
      + '</div>';
  }

  async function loadPrivateListView(seq, silent) {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    var currentUser = Deblock.getUser();
    if (!currentUser) {
      if (seq !== chatLoadSeq) return;
      privateConversations = [];
      renderPrivateLoginState();
      return;
    }
    try {
      var convs = await fetchPrivateConversations();
      if (seq !== chatLoadSeq) return;
      privateConversations = convs;
      if (!convs.length) {
        renderPrivateEmptyState();
        return;
      }
      if (silent && conversationsSignature(convs) === lastConversationsSignature) return;
      renderPrivateConversations(convs);
    } catch (err) {
      console.error('Erreur chargement conversations privées:', err);
      if (seq !== chatLoadSeq) return;
      if (!chatMessagesEl.querySelector('.chat-conv')) {
        chatMessagesEl.innerHTML = '<p class="chat-error">' + escapeHtmlChat(chatT('chat.privateError', 'Impossible de charger les conversations.')) + '</p>';
      }
    }
  }

  async function loadPrivateMessages(partnerId, seq, silent) {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    var currentUser = Deblock.getUser();
    if (!currentUser || !partnerId) {
      if (seq !== chatLoadSeq) return;
      renderPrivateLoginState();
      return;
    }
    try {
      var me = encodeURIComponent(currentUser.id);
      var them = encodeURIComponent(partnerId);
      var url = SUPABASE_URL + '/rest/v1/private_messages?select=*&or=(and(sender_id.eq.' + me + ',receiver_id.eq.' + them + '),and(sender_id.eq.' + them + ',receiver_id.eq.' + me + '))&order=created_at.desc&limit=100';
      var res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 15000);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var rows = await res.json();
      if (seq !== chatLoadSeq) return;
      var msgs = (Array.isArray(rows) ? rows : []).slice().sort(compareChatMessages);

      var partnerName = '';
      msgs.forEach(function (m) {
        var candidate = m.sender_id === partnerId ? m.sender_username : m.receiver_username;
        if (candidate && candidate !== 'Inconnu' && candidate !== 'Anonyme') partnerName = candidate;
      });
      if (partnerName && partnerName !== currentPrivatePartnerName) {
        currentPrivatePartnerName = partnerName;
        paintChatHeader();
      }

      chatMessages = msgs;

      if (msgs.length === 0) {
        if (!silent || !chatMessagesEl.querySelector('.chat-msg')) {
          chatMessagesEl.innerHTML = '<p class="chat-empty">' + escapeHtmlChat(chatT('chat.privateEmptyChat', 'Aucun message dans cette conversation. Dites bonjour !')) + '</p>';
        }
      } else {
        var hasVisible = !!chatMessagesEl.querySelector('.chat-msg');
        var wasAtBottom = chatMessagesEl.scrollHeight - chatMessagesEl.scrollTop - chatMessagesEl.clientHeight < 60;
        if (!hasVisible) {
          renderMessagesForTab(msgs, 'private');
          scrollToBottom();
        } else {
          appendNewMessagesForTab(msgs, 'private');
          if (wasAtBottom) scrollToBottom();
        }
      }

      if (chatOpen) {
        markChatAsSeen();
      }
    } catch (err) {
      console.error('Erreur chargement messages privés:', err);
      if (seq !== chatLoadSeq) return;
      if (!chatMessagesEl.querySelector('.chat-msg')) {
        chatMessagesEl.innerHTML = '<p class="chat-error">' + escapeHtmlChat(chatT('chat.loadError', 'Impossible de charger les messages.')) + '</p>';
      }
    }
  }

  async function loadChannelMessages(tab, seq, silent) {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    try {
      var url = SUPABASE_URL + '/rest/v1/global_chat?select=*&channel=eq.' + encodeURIComponent(tab) + '&order=created_at.desc&limit=50';
      var res = await fetchWithTimeout(url, { headers: getApiHeaders() }, 15000);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var rows = await res.json();
      if (seq !== chatLoadSeq) return;
      var msgs = (Array.isArray(rows) ? rows : []).slice().sort(compareChatMessages);
      chatMessages = msgs;

      if (msgs.length === 0) {
        if (!silent || !chatMessagesEl.querySelector('.chat-msg')) {
          chatMessagesEl.innerHTML = '<p class="chat-empty">Aucun message pour le moment.</p>';
        }
      } else {
        var hasVisible = !!chatMessagesEl.querySelector('.chat-msg');
        var wasAtBottom = chatMessagesEl.scrollHeight - chatMessagesEl.scrollTop - chatMessagesEl.clientHeight < 60;
        if (!hasVisible) {
          renderMessagesForTab(msgs, tab);
          scrollToBottom();
        } else {
          appendNewMessagesForTab(msgs, tab);
          if (wasAtBottom) scrollToBottom();
        }
      }

      if (chatOpen) {
        markChatAsSeen();
      }
    } catch (err) {
      console.error('Erreur chargement messages:', err);
      if (seq !== chatLoadSeq) return;
      if (!chatMessagesEl.querySelector('.chat-msg')) {
        chatMessagesEl.innerHTML = '<p class="chat-error">' + escapeHtmlChat(chatT('chat.loadError', 'Impossible de charger les messages.')) + '</p>';
      }
    }
  }

  function loadChatMessagesForTab(tab, partnerId, opts) {
    opts = opts || {};
    var seq = ++chatLoadSeq;
    var silent = !!opts.silent;
    if (tab === 'private' && !partnerId) return loadPrivateListView(seq, silent);
    if (tab === 'private' && partnerId) return loadPrivateMessages(partnerId, seq, silent);
    return loadChannelMessages(tab, seq, silent);
  }

  function renderMessagesForTab(msgs, tab) {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;

    var html = '';
    var lastDay = '';
    msgs.forEach(function (msg) {
      var day = msg.created_at ? chatDayKey(msg.created_at) : '';
      if (day && day !== lastDay) {
        html += buildDaySeparatorHtml(day);
        lastDay = day;
      }
      html += tab === 'private' ? buildPrivateMessageHtml(msg) : buildMessageHtml(msg);
    });
    chatMessagesEl.innerHTML = html;
    addMessageActions();
  }

  function appendNewMessagesForTab(msgs, tab) {
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return;
    if (msgs && msgs.length) {
      chatMessagesEl.querySelectorAll('.chat-empty, .chat-loading, .chat-error').forEach(function (el) { el.remove(); });
    }

    var existingIds = {};
    chatMessagesEl.querySelectorAll('[data-msg-id]').forEach(function (el) {
      existingIds[el.getAttribute('data-msg-id')] = el;
    });

    var separators = chatMessagesEl.querySelectorAll('.chat-day-separator');
    var lastDay = separators.length ? separators[separators.length - 1].getAttribute('data-day') : '';

    var sorted = (msgs || []).slice().sort(compareChatMessages);

    var fragment = document.createDocumentFragment();
    sorted.forEach(function (msg) {
      var id = String(msg.id);
      var day = msg.created_at ? chatDayKey(msg.created_at) : '';
      if (existingIds[id]) {
        var newHtml = tab === 'private' ? buildPrivateMessageHtml(msg) : buildMessageHtml(msg);
        var tmp = document.createElement('div');
        tmp.innerHTML = newHtml;
        var newEl = tmp.firstElementChild;
        if (newEl && existingIds[id].outerHTML !== newEl.outerHTML) {
          existingIds[id].replaceWith(newEl);
        }
        return;
      }
      if (day && day !== lastDay) {
        var sepHolder = document.createElement('div');
        sepHolder.innerHTML = buildDaySeparatorHtml(day);
        if (sepHolder.firstElementChild) fragment.appendChild(sepHolder.firstElementChild);
        lastDay = day;
      }
      var html = tab === 'private' ? buildPrivateMessageHtml(msg) : buildMessageHtml(msg);
      var tmp2 = document.createElement('div');
      tmp2.innerHTML = html;
      if (tmp2.firstElementChild) fragment.appendChild(tmp2.firstElementChild);
    });
    chatMessagesEl.appendChild(fragment);
    addMessageActions();
  }

  /* Colonne « cosmetic » de global_chat absente de la base : on arrête de
     l'envoyer (l'avatar garde alors le cosmétique local, cf. sql/advent_cosmetics.sql). */
  var chatCosmeticColumnMissing = false;

  function postChatMessage(payload, cosmeticId) {
    var body = cosmeticId
      ? Object.assign({}, payload, { cosmetic: cosmeticId })
      : payload;
    return fetch(SUPABASE_URL + '/rest/v1/global_chat', {
      method: 'POST',
      headers: Object.assign({}, getApiHeaders(), { 'Prefer': 'return=representation' }),
      body: JSON.stringify(body),
    });
  }

  function buildPrivateMessageHtml(msg) {
    const currentUser = Deblock.getUser();
    var isSelf = currentUser && msg.sender_id === currentUser.id;
    var senderName = msg.sender_username || (isSelf
      ? (window.Deblock ? Deblock.getDisplayName() : '')
      : (currentPrivatePartnerName || chatT('chat.privateUnknownUser', 'Utilisateur')));
    var avatar = isSelf ? Deblock.getAvatarUrl() : '';

    var avatarHtml = avatar
      ? '<img class="chat-msg-avatar" src="' + escapeHtmlChat(avatar) + '" alt="' + escapeHtmlChat(senderName) + '" loading="lazy">'
      : '<div class="chat-msg-avatar" style="background:var(--bg-card);display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:var(--text-muted);border-radius:50%;">' + escapeHtmlChat((senderName || '?').charAt(0).toUpperCase()) + '</div>';
    avatarHtml = chatAvatarHtml(avatarHtml, msg, !!isSelf);

    var time = msg.created_at ? formatTime(msg.created_at) : '';
    var userDisplay = senderName || 'Anonyme';

    return '<div class="chat-msg' + (isSelf ? ' self' : '') + '" data-msg-id="' + escapeHtmlChat(msg.id) + '">'
      + avatarHtml
      + '<div class="chat-msg-content">'
      + '<span class="chat-msg-user">' + escapeHtmlChat(userDisplay) + '</span>'
      + '<div class="chat-msg-bubble">' + escapeHtmlChat(msg.message) + '</div>'
      + '<span class="chat-msg-time">' + time + '</span>'
      + '</div>'
      + '</div>';
  }

  function scrollToBottom() {
    chatMessagesEl = document.getElementById('chat-messages');
    if (chatMessagesEl) {
      chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
    }
  }

  function escapeHtmlChat(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /* ── Cosmétique de l'avent sur les avatars du chat ──────────────────────
     Le cosmétique porté (js/advent.js) habille notre propre avatar, y compris
     sur nos anciens messages ; celui des autres membres arrive avec le
     message, dans la colonne « cosmetic » de global_chat
     (cf. sql/advent_cosmetics.sql). Un identifiant inconnu ne dessine rien. */
  function wornCosmeticId() {
    return window.Advent && typeof Advent.worn === 'function' ? (Advent.worn() || '') : '';
  }

  function chatCosmeticId(msg, isSelf) {
    if (isSelf) return wornCosmeticId();
    return msg && typeof msg.cosmetic === 'string' ? msg.cosmetic : '';
  }

  function chatAvatarHtml(avatarHtml, msg, isSelf) {
    var id = chatCosmeticId(msg, isSelf);
    var layer = id && window.Advent && typeof Advent.cosmeticLayer === 'function'
      ? Advent.cosmeticLayer(id, 'chat-msg-cosmetic')
      : null;
    if (!layer) return avatarHtml;
    var wrap = document.createElement('span');
    wrap.className = 'chat-msg-avatar-wrap';
    wrap.innerHTML = avatarHtml;
    wrap.appendChild(layer);
    return wrap.outerHTML;
  }

  /* Le cosmétique change sans rechargement : on rhabille les avatars déjà
     affichés plutôt que de reconstruire les messages (on garde le défilement). */
  function refreshChatCosmetics() {
    var id = wornCosmeticId();
    Array.prototype.forEach.call(document.querySelectorAll('#chat-messages .chat-msg.self'), function (row) {
      var avatar = row.querySelector('.chat-msg-avatar');
      if (!avatar) return;
      var old = row.querySelector('.chat-msg-cosmetic');
      if (old) old.remove();
      var layer = id && window.Advent && typeof Advent.cosmeticLayer === 'function'
        ? Advent.cosmeticLayer(id, 'chat-msg-cosmetic')
        : null;
      if (!layer) return;
      var wrap = row.querySelector('.chat-msg-avatar-wrap');
      if (!wrap) {
        wrap = document.createElement('span');
        wrap.className = 'chat-msg-avatar-wrap';
        avatar.parentNode.insertBefore(wrap, avatar);
        wrap.appendChild(avatar);
      }
      wrap.appendChild(layer);
    });
  }

  document.addEventListener('adventcosmeticchange', refreshChatCosmetics);

  function formatTime(isoString) {
    try {
      var d = new Date(isoString);
      var h = d.getHours().toString().padStart(2, '0');
      var m = d.getMinutes().toString().padStart(2, '0');
      return h + ':' + m;
    } catch (e) {
      return '';
    }
  }

  function buildMessageHtml(msg) {
    const currentUser = Deblock.getUser();
    var isSelf = currentUser && msg.user_id === currentUser.id;
    var avatar = msg.avatar_url
      ? '<img class="chat-msg-avatar" src="' + escapeHtmlChat(msg.avatar_url) + '" alt="' + escapeHtmlChat(msg.username) + '" loading="lazy">'
      : '<div class="chat-msg-avatar" style="background:var(--bg-card);display:flex;align-items:center;justify-content:center;font-size:0.7rem;color:var(--text-muted);border-radius:50%;">' + escapeHtmlChat(msg.username ? msg.username.charAt(0).toUpperCase() : '?') + '</div>';
    avatar = chatAvatarHtml(avatar, msg, !!isSelf);

    var time = msg.created_at ? formatTime(msg.created_at) : '';
    var userDisplay = msg.username || 'Anonyme';
    var isAdminUserFlag = isAdminUser(msg.user_id);
    var adminBadge = isAdminUserFlag ? ' <span style="color:#22c55e;font-size:0.6rem;">🛡️ Admin</span>' : '';
    var editedIndicator = msg.is_edited ? ' <span style="font-size:0.6rem;color:var(--text-dim);font-style:italic;">(modifié)</span>' : '';
    var currentUserId = currentUser ? currentUser.id : null;
    var censoredIndicator = (msg.is_censored && isAdminUser(currentUserId))
      ? ' <span style="font-size:0.6rem;color:#fbbf24;font-style:italic;">(censuré)</span>' : '';
    var channelBadge = msg.channel && msg.channel !== 'global'
      ? ' <span style="font-size:0.5rem;color:var(--text-dim);background:rgba(255,255,255,0.05);padding:1px 6px;border-radius:8px;">#' + escapeHtmlChat(msg.channel) + '</span>'
      : '';

    return '<div class="chat-msg' + (isSelf ? ' self' : '') + '" data-msg-id="' + escapeHtmlChat(msg.id) + '">'
      + avatar
      + '<div class="chat-msg-content">'
      + '<span class="chat-msg-user">' + escapeHtmlChat(userDisplay) + adminBadge + channelBadge + '</span>'
      + '<div class="chat-msg-bubble">' + escapeHtmlChat(msg.message) + '</div>'
      + '<span class="chat-msg-time">' + time + editedIndicator + censoredIndicator + '</span>'
      + '</div>'
      + '</div>';
  }

  function removeMessageFromUI(messageId) {
    var msgElement = document.querySelector('[data-msg-id="' + messageId + '"]');
    if (msgElement) {
      msgElement.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
      msgElement.style.opacity = '0';
      msgElement.style.transform = 'scale(0.9)';
      setTimeout(function () {
        if (msgElement.parentNode) msgElement.remove();
      }, 300);
    }
    chatMessages = chatMessages.filter(function (m) { return m.id !== messageId; });
  }

  async function deleteChatMessage(messageId, msgUserId) {
    const currentUser = Deblock.getUser();
    if (!currentUser) return;
    var isAdmin = isAdminUser(currentUser.id);
    var isOwner = currentUser.id === msgUserId;
    if (!isAdmin && !isOwner) {
      showTemporaryNotification('❌ Vous ne pouvez pas supprimer ce message');
      return;
    }
    try {
      var table = currentChatTab === 'private' ? 'private_messages' : 'global_chat';
      var url = SUPABASE_URL + '/rest/v1/' + table + '?id=eq.' + messageId;
      var res = await fetch(url, { method: 'DELETE', headers: getApiHeaders() });
      if (res.status === 404) {
        removeMessageFromUI(messageId);
        showTemporaryNotification('✅ Message supprimé', true);
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      removeMessageFromUI(messageId);
      showTemporaryNotification('✅ Message supprimé', true);
    } catch (err) {
      console.error('Erreur suppression:', err);
      removeMessageFromUI(messageId);
      showTemporaryNotification('✅ Message retiré', true);
    }
  }

  async function editChatMessage(messageId, newText, msgUserId) {
    const currentUser = Deblock.getUser();
    if (!currentUser) return;
    var isAdmin = isAdminUser(currentUser.id);
    var isOwner = currentUser.id === msgUserId;
    if (!isAdmin && !isOwner) {
      showTemporaryNotification('❌ Vous ne pouvez pas modifier ce message');
      return;
    }
    newText = newText.trim();
    if (!newText || newText.length > 500) {
      showTemporaryNotification('❌ Message invalide');
      return;
    }
    var badWordCheck = hasBadWords(newText);
    if (badWordCheck.found && (badWordCheck.category === 'raciste' || badWordCheck.category === 'homophobe')) {
      showTemporaryNotification('❌ Message bloqué - contenu raciste/homophobe interdit');
      return;
    }
    var finalText = badWordCheck.found ? censorMessage(newText) : newText;
    try {
      var table = currentChatTab === 'private' ? 'private_messages' : 'global_chat';
      var url = SUPABASE_URL + '/rest/v1/' + table + '?id=eq.' + messageId;
      var res = await fetch(url, {
        method: 'PATCH',
        headers: Object.assign({}, getApiHeaders(), { 'Prefer': 'return=representation' }),
        body: JSON.stringify({ message: finalText, is_edited: true }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var updated = await res.json();
      if (updated && updated.length > 0) {
        updateMessageUI(messageId, finalText);
        showTemporaryNotification('✅ Message modifié', true);
      }
    } catch (err) {
      console.error('Erreur modification:', err);
      showTemporaryNotification('❌ Erreur lors de la modification');
    }
  }

  function updateMessageUI(messageId, finalText) {
    var msgElement = document.querySelector('[data-msg-id="' + messageId + '"]');
    if (msgElement) {
      var bubble = msgElement.querySelector('.chat-msg-bubble');
      if (bubble) bubble.textContent = finalText;
      var timeElement = msgElement.querySelector('.chat-msg-time');
      if (timeElement && !timeElement.textContent.includes('modifié')) {
        timeElement.textContent = timeElement.textContent + ' modifié';
      }
    }
    var msgIndex = chatMessages.findIndex(function (m) { return String(m.id) === String(messageId); });
    if (msgIndex !== -1) {
      chatMessages[msgIndex].message = finalText;
      chatMessages[msgIndex].is_edited = true;
    }
  }

  function addMessageActions() {
    const currentUser = Deblock.getUser();
    if (!currentUser) return;
    document.querySelectorAll('.chat-msg').forEach(function (msgElement) {
      if (msgElement.querySelector('.chat-msg-actions')) return;

      var msgId = msgElement.dataset.msgId;
      // dataset renvoie toujours une chaîne alors que msg.id est un nombre :
      // sans normalisation, la comparaison stricte échoue, msg reste undefined
      // et AUCUN bouton d'action (voir, privé, supprimer, bannir) n'est ajouté.
      var msg = chatMessages.find(function (m) { return String(m.id) === String(msgId); });
      if (!msg) return;

      var isAdmin = isAdminUser(currentUser.id);
      var isOwner = currentUser.id === msg.user_id || currentUser.id === msg.sender_id;
      var mod = canModerate(currentUser.id);
      if (!isAdmin && !isOwner && !mod) return;

      var actionsDiv = document.createElement('div');
      actionsDiv.className = 'chat-msg-actions';
      actionsDiv.style.cssText = 'display: flex; gap: 4px; margin-top: 4px;';

      // Bouton Message Privé
      if (msg.user_id && msg.user_id !== currentUser.id && currentChatTab !== 'private') {
        var privateBtn = document.createElement('button');
        privateBtn.className = 'chat-action-btn private';
        privateBtn.textContent = '💬';
        privateBtn.title = 'Message privé';
        privateBtn.style.cssText = 'background: none; border: none; color: var(--text-dim); cursor: pointer; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; transition: background 0.15s, color 0.15s;';
        privateBtn.onmouseover = function () {
          this.style.background = 'rgba(34, 197, 94, 0.15)';
          this.style.color = '#22c55e';
        };
        privateBtn.onmouseout = function () {
          this.style.background = 'none';
          this.style.color = 'var(--text-dim)';
        };
        privateBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          startPrivateChat(msg.user_id, msg.username);
        });
        actionsDiv.appendChild(privateBtn);
      }

      if (isAdmin || mod) {
        var viewBtn = document.createElement('button');
        viewBtn.className = 'chat-action-btn';
        viewBtn.textContent = '👁️';
        viewBtn.title = "Voir l'original";
        viewBtn.style.cssText = 'background: none; border: none; color: var(--text-dim); cursor: pointer; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; transition: background 0.15s, color 0.15s;';
        viewBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (msg.original_message) {
            alert('Message original:\n' + msg.original_message + '\n\n(Message censuré affiché)');
          } else {
            alert('Message original:\n' + msg.message);
          }
        });
        actionsDiv.appendChild(viewBtn);
      }

      if (isOwner || isAdmin || mod) {
        var editBtn = document.createElement('button');
        editBtn.className = 'chat-action-btn';
        editBtn.textContent = '✏️';
        editBtn.title = 'Modifier';
        editBtn.style.cssText = 'background: none; border: none; color: var(--text-dim); cursor: pointer; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; transition: background 0.15s, color 0.15s;';
        editBtn.onmouseover = function () {
          this.style.background = 'rgba(255,255,255,0.05)';
          this.style.color = 'var(--text)';
        };
        editBtn.onmouseout = function () {
          this.style.background = 'none';
          this.style.color = 'var(--text-dim)';
        };
        editBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          var bubble = msgElement.querySelector('.chat-msg-bubble');
          if (!bubble) return;
          var currentText = bubble.textContent;
          var newText = prompt('Modifier le message:', currentText);
          if (newText !== null && newText !== currentText) {
            editChatMessage(msgId, newText, msg.user_id || msg.sender_id);
          }
        });
        actionsDiv.appendChild(editBtn);
      }

      if (isOwner || isAdmin || mod) {
        var deleteBtn = document.createElement('button');
        deleteBtn.className = 'chat-action-btn delete';
        deleteBtn.textContent = '🗑️';
        deleteBtn.title = 'Supprimer';
        deleteBtn.style.cssText = 'background: none; border: none; color: var(--text-dim); cursor: pointer; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; transition: background 0.15s, color 0.15s;';
        deleteBtn.onmouseover = function () {
          this.style.background = 'rgba(255,100,100,0.1)';
          this.style.color = '#f87171';
        };
        deleteBtn.onmouseout = function () {
          this.style.background = 'none';
          this.style.color = 'var(--text-dim)';
        };
        deleteBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (confirm('Supprimer ce message ?')) {
            deleteChatMessage(msgId, msg.user_id || msg.sender_id);
          }
        });
        actionsDiv.appendChild(deleteBtn);
      }

      if (isAdmin || mod) {
        var banBtn = document.createElement('button');
        banBtn.className = 'chat-action-btn ban';
        banBtn.textContent = '🚫';
        banBtn.title = "Bannir l'utilisateur";
        banBtn.style.cssText = 'background: none; border: none; color: var(--text-dim); cursor: pointer; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px; transition: background 0.15s, color 0.15s;';
        banBtn.onmouseover = function () {
          this.style.background = 'rgba(255,50,50,0.15)';
          this.style.color = '#ff4444';
        };
        banBtn.onmouseout = function () {
          this.style.background = 'none';
          this.style.color = 'var(--text-dim)';
        };
        banBtn.addEventListener('click', async function (e) {
          e.stopPropagation();
          var userToBan = msg.user_id || msg.sender_id;
          var userName = msg.username || 'Inconnu';
          var existingBan = await isUserBanned(userToBan);
          if (existingBan) {
            if (confirm('"' + userName + '" est banni. Débannir ce compte ?')) {
              unbanChatUser(userToBan);
            }
            return;
          }
          var reason = prompt('Raison du bannissement de "' + userName + '" ?', 'Comportement inapproprié');
          if (reason !== null && confirm('Bannir le compte de "' + userName + '" ?\nIl ne pourra plus se connecter, et sa session sera coupée.')) {
            banChatUser(userToBan, reason);
          }
        });
        actionsDiv.appendChild(banBtn);
      }

      if (actionsDiv.children.length > 0) {
        var contentDiv = msgElement.querySelector('.chat-msg-content');
        if (contentDiv) contentDiv.appendChild(actionsDiv);
      }
    });
  }

  async function sendChatMessage() {
    const currentUser = Deblock.getUser();
    if (!currentUser || !chatInput) return;

    var banned = await isUserBanned(currentUser.id);
    if (banned) {
      showTemporaryNotification('❌ Votre compte est banni');
      return;
    }

    var text = chatInput.value.trim();
    if (!text || text.length > 500) return;

    // Message privé
    if (currentChatTab === 'private' && currentPrivatePartner) {
      var partnerName = currentPrivatePartnerName || '';
      if (!partnerName) {
        var partnerMsg = chatMessages.find(function (m) {
          return m.sender_id === currentPrivatePartner || m.receiver_id === currentPrivatePartner;
        });
        if (partnerMsg) {
          partnerName = partnerMsg.sender_id === currentPrivatePartner ? partnerMsg.sender_username : partnerMsg.receiver_username;
        }
      }
      if (!partnerName || partnerName === 'Inconnu') {
        partnerName = privatePartnerName(currentPrivatePartner);
      }
      chatInput.value = '';
      chatInput.style.height = 'auto';
      chatSendBtn.disabled = true;
      try {
        var payload = {
          sender_id: currentUser.id,
          receiver_id: currentPrivatePartner,
          sender_username: Deblock.getDisplayName().slice(0, 32),
          receiver_username: partnerName,
          message: text.trim(),
          created_at: new Date().toISOString()
        };
        var res = await fetch(SUPABASE_URL + '/rest/v1/private_messages', {
          method: 'POST',
          headers: Object.assign({}, getApiHeaders(), { 'Prefer': 'return=representation' }),
          body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var created = await res.json();
        if (created && created.length > 0) {
          var msg = created[0];
          chatMessages.push(msg);
          appendNewMessagesForTab([msg], 'private');
          scrollToBottom();
        }
      } catch (err) {
        console.error('Erreur envoi message privé:', err);
        showTemporaryNotification('❌ Erreur lors de l\'envoi du message privé');
      } finally {
        chatSendBtn.disabled = false;
        chatInput.focus();
      }
      return;
    }

    // Message public
    var channel = currentChatTab;
    var badWordCheck = hasBadWords(text);
    if (badWordCheck.found && (badWordCheck.category === 'raciste' || badWordCheck.category === 'homophobe')) {
      chatInput.value = '';
      chatInput.placeholder = '❌ Message bloqué - contenu raciste/homophobe interdit';
      chatInput.style.borderColor = '#f87171';
      setTimeout(function () {
        chatInput.placeholder = window.i18n.t('chat.placeholder') || 'Écrire un message...';
        chatInput.style.borderColor = '';
      }, 3000);
      return;
    }

    var finalText = text;
    var warningMessage = '';
    if (badWordCheck.found) {
      finalText = censorMessage(text);
      warningMessage = '⚠️ Message censuré (langage inapproprié)';
    }

    chatInput.value = '';
    chatInput.style.height = 'auto';
    chatSendBtn.disabled = true;

    try {
      var displayName = Deblock.getDisplayName().slice(0, 32);
      var payload = {
        user_id: currentUser.id,
        username: displayName,
        avatar_url: Deblock.getAvatarUrl(),
        message: finalText,
        channel: channel,
      };

      /* Le cosmétique porté accompagne le message pour que les autres membres
         le voient sur l'avatar. Tant que la colonne n'existe pas en base, on
         réessaie sans elle pour ne jamais perdre le message. */
      var cosmeticId = wornCosmeticId();
      var sendCosmetic = cosmeticId && !chatCosmeticColumnMissing;
      var res = await postChatMessage(payload, sendCosmetic ? cosmeticId : '');

      if (res.status === 400 && sendCosmetic) {
        var errorBody = '';
        try { errorBody = await res.clone().text(); } catch (e) { errorBody = ''; }
        if (/cosmetic/i.test(errorBody)) {
          chatCosmeticColumnMissing = true;
          res = await postChatMessage(payload, '');
        }
      }

      if (!res.ok) {
        if (res.status === 400) { console.warn('Table global_chat manquante dans Supabase'); chatSendBtn.disabled = false; return; }
        throw new Error('HTTP ' + res.status);
      }
      var created = await res.json();

      if (created && created.length > 0) {
        var msg = created[0];
        var existingIds = new Set(chatMessages.map(function (m) { return m.id; }));
        if (!existingIds.has(msg.id)) {
          chatMessages.push(msg);
          // Ajoute uniquement le nouveau message : la liste existante reste
          // affichée pendant l'envoi (pas de remplacement par un seul message).
          appendNewMessagesForTab([msg], channel);
          scrollToBottom();
          if (badWordCheck.found && warningMessage) showTemporaryNotification(warningMessage);
        }
      }
    } catch (err) {
      console.error('Chat: erreur envoi', err);
    } finally {
      chatSendBtn.disabled = false;
      chatInput.focus();
    }
  }

  /* ── Mise à jour de l'état du chat ── */
  function updateChatAuthState() {
    updateChatFooterVisibility();
  }

  function markChatAsSeen() {
    lastSeenChatTimestamp = new Date().toISOString();
    localStorage.setItem('mc_chat_last_seen', lastSeenChatTimestamp);
    var chatBadge = document.getElementById('chat-badge');
    if (chatBadge) chatBadge.setAttribute('hidden', '');
  }

  function openChat() {
    chatOpen = true;
    var chatWindow = document.getElementById('chat-window');
    if (!chatWindow) return;
    chatWindow.removeAttribute('hidden');
    document.body.classList.add('chat-open');
    var chatBackdrop = document.getElementById('chat-backdrop');
    if (chatBackdrop) chatBackdrop.hidden = false;
    var chatBadge = document.getElementById('chat-badge');
    if (chatBadge) chatBadge.setAttribute('hidden', '');
    paintChatChrome();
    chatMessagesEl = document.getElementById('chat-messages');

    if (chatMessagesEl) {
      var isPrivateList = currentChatTab === 'private' && !currentPrivatePartner;
      var loggedIn = !!(window.Deblock && Deblock.getUser());
      if (isPrivateList && loggedIn && privateConversations.length > 0) {
        renderPrivateConversations(privateConversations);
        loadChatMessagesForTab('private', null, { silent: true });
      } else if (chatMessages.length === 0) {
        chatMessagesEl.innerHTML = chatLoadingHtml();
        loadChatMessagesForTab(currentChatTab, currentPrivatePartner);
      } else {
        scrollToBottom();
        loadChatMessagesForTab(currentChatTab, currentPrivatePartner, { silent: true });
      }
    }

    if (!chatPollingInterval) {
      chatPollingInterval = setInterval(function () {
        if (isPolling || !chatOpen) return;
        isPolling = true;
        loadChatMessagesForTab(currentChatTab, currentPrivatePartner, { silent: true })
          .catch(function () {})
          .finally(function () { isPolling = false; });
      }, 3000);
    }
    if (chatInput) chatInput.focus();
  }

  function reloadChatView(withSpinner) {
    if (!chatOpen) return Promise.resolve();
    chatMessagesEl = document.getElementById('chat-messages');
    if (!chatMessagesEl) return Promise.resolve();
    var refreshBtn = document.getElementById('chat-refresh-btn');
    if (refreshBtn && withSpinner) refreshBtn.classList.add('spinning');
    resetChatMessagesView();
    paintChatChrome();
    return loadChatMessagesForTab(currentChatTab, currentPrivatePartner)
      .catch(function () {})
      .finally(function () {
        if (refreshBtn) refreshBtn.classList.remove('spinning');
      });
  }

  function closeChat() {
    chatOpen = false;
    var chatWindow = document.getElementById('chat-window');
    if (!chatWindow) return;
    chatWindow.setAttribute('hidden', '');
    document.body.classList.remove('chat-open');
    var chatBackdrop = document.getElementById('chat-backdrop');
    if (chatBackdrop) chatBackdrop.hidden = true;
    if (chatPollingInterval) {
      clearInterval(chatPollingInterval);
      chatPollingInterval = null;
    }
    if (currentChatTab === 'private') {
      switchChatTab('global');
    }
  }

  /* ── Initialisation du chat ── */
  (function initChat() {
    var chatBubble = document.getElementById('chat-bubble');
    var chatWindow = document.getElementById('chat-window');
    var chatCloseBtn = document.getElementById('chat-close-btn');
    var chatRefreshBtn = document.getElementById('chat-refresh-btn');
    var chatMessagesElement = document.getElementById('chat-messages');
    var chatInputArea = document.getElementById('chat-input-area');
    var chatLoginArea = document.getElementById('chat-login-area');
    var chatInputElement = document.getElementById('chat-input');
    var chatSendBtnElement = document.getElementById('chat-send-btn');
    var chatWidgetLoginBtn = document.getElementById('chat-widget-login-btn');
    var chatBadgeElement = document.getElementById('chat-badge');

    chatMessagesEl = chatMessagesElement;
    chatInput = chatInputElement;
    chatSendBtn = chatSendBtnElement;
    var chatBadge = chatBadgeElement;

    if (!chatBubble || !chatWindow) return;

    // ── Event Listeners ──
    chatBubble.addEventListener('click', function () {
      chatOpen ? closeChat() : openChat();
    });

    if (chatCloseBtn) {
      chatCloseBtn.addEventListener('click', closeChat);
    }

    var chatBackdropEl = document.getElementById('chat-backdrop');
    if (chatBackdropEl) chatBackdropEl.addEventListener('click', closeChat);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && chatOpen) closeChat();
    });

    if (chatRefreshBtn) {
      chatRefreshBtn.addEventListener('click', function () {
        reloadChatView(true);
      });
    }

    var chatPrivateBackBtn = document.getElementById('chat-private-back');
    if (chatPrivateBackBtn) {
      chatPrivateBackBtn.addEventListener('click', function () {
        switchChatTab('private');
      });
    }

    if (chatSendBtn) {
      chatSendBtn.addEventListener('click', sendChatMessage);
    }

    if (chatInput) {
      chatInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendChatMessage();
        }
      });
      chatInput.addEventListener('input', function () {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 80) + 'px';
      });
    }

    // Note: login button handled via event delegation in initDeblockAuth

    // ── Auto-reload messages when auth state changes ──
    var _origUpdateDeblockUI = updateDeblockUI;
    updateDeblockUI = function () {
      _origUpdateDeblockUI();
      updateChatAuthState();
    };

    // Rechargement après connexion/déconnexion authentifiée (via Deblock.onAuthStateChanged)
    Deblock.onAuthStateChanged(function () {
      setTimeout(function () {
        if (!Deblock.getUser()) {
          privateConversations = [];
          lastConversationsSignature = '';
          if (currentChatTab === 'private') {
            currentPrivatePartner = null;
            currentPrivatePartnerName = '';
            paintChatChrome();
          }
        }
        updateChatAuthState();
        if (chatOpen) reloadChatView(true);
      }, 300);
    });

    // La langue change : on retraduit les libellés du chat (titres, séparateurs
    // de date, liste des conversations) sans recharger la page.
    document.addEventListener('langchange', function () {
      if (!chatOpen) return;
      paintChatHeader();
      updateChatFooterVisibility();
      document.querySelectorAll('#chat-messages .chat-day-separator[data-day]').forEach(function (el) {
        var label = el.querySelector('span');
        if (label) label.textContent = chatDayLabel(el.getAttribute('data-day'));
      });
      if (currentChatTab === 'private' && !currentPrivatePartner && privateConversations.length && window.Deblock && Deblock.getUser()) {
        lastConversationsSignature = '';
        renderPrivateConversations(privateConversations);
      }
    });

    if (!chatWindow.hidden) {
      openChat();
    }

    window.addEventListener('beforeunload', function () {
      if (chatPollingInterval) {
        clearInterval(chatPollingInterval);
        chatPollingInterval = null;
      }
    });

    // Exposer les fonctions globalement
    window.refreshChat = function () {
      return reloadChatView(true);
    };
    window.switchChatTab = switchChatTab;
    window.startPrivateChat = startPrivateChat;
    window.openPrivateConversation = openPrivateConversation;

  })();

  /* ── Modal : Test de latence depuis un serveur distant ── */
  (function () {
    const openBtn = document.getElementById('open-lag-test-btn');
    const modal = document.getElementById('lag-test-modal');
    const closeBtn = document.getElementById('lag-test-modal-close');
    const runBtn = document.getElementById('lag-test-run-btn');
    const resultsSection = document.getElementById('lag-test-results');
    const loadingEl = document.getElementById('lag-test-loading');
    const loadingServerValue = document.getElementById('lag-test-loading-server-value');
    const doneEl = document.getElementById('lag-test-done');
    const fastestEl = document.getElementById('lag-test-fastest');
    const tableBody = document.getElementById('lag-test-table-body');

    const popupTrigger = document.getElementById('lag-test-popup-trigger');
    const popupDropdown = document.getElementById('lag-test-popup-dropdown');
    const popupSearch = document.getElementById('lag-test-popup-search');
    const popupList = document.getElementById('lag-test-popup-list');
    const popupText = document.getElementById('lag-test-popup-text');

    if (!openBtn || !modal) return;

    var selectedServer = null;
    var testing = false;

    /* Association ville → région pour la recommandation (fallback ville → région → pays). */
    var CITY_REGION = {
      // France
      'paris': 'Île-de-France',
      'marseille': "Provence-Alpes-Côte d'Azur",
      // Allemagne
      'frankfurt': 'Hesse',
      'hamburg': 'Hamburg',
      // Royaume-Uni
      'london': 'England',
      'slough': 'England',
      // Espagne
      'madrid': 'Community of Madrid',
      'bilbao': 'Basque Country',
      // Italie
      'milan': 'Lombardy',
      // Pologne
      'poznan': 'Greater Poland',
      'warsaw': 'Masovian',
      // États-Unis
      'chicago': 'Illinois',
      'dallas': 'Texas',
      'los angeles': 'California',
      'san jose': 'California',
      'santa clara': 'California',
      'new york': 'New York',
      'buffalo': 'New York',
      'miami': 'Florida',
      'boca raton': 'Florida',
      'ashburn': 'Virginia',
      'atlanta': 'Georgia',
      // Canada
      'montreal': 'Quebec',
      'toronto': 'Ontario',
      // Australie
      'sydney': 'New South Wales',
      // Inde
      'mumbai': 'Maharashtra',
      // Brésil
      'sao paulo': 'São Paulo',
      'rio de janeiro': 'Rio de Janeiro',
      'belo horizonte': 'Minas Gerais',
      'fortaleza': 'Ceará',
      'cuiaba': 'Mato Grosso',
      'goiania': 'Goiás',
      'brasilia': 'Federal District',
      // Afrique du Sud
      'johannesburg': 'Gauteng',
      'cape town': 'Western Cape',
      'durban': 'KwaZulu-Natal',
      'mtunzini': 'KwaZulu-Natal',
      // Portugal
      'lisbon': 'Lisbon',
      'porto': 'Norte',
      // Finlande
      'helsinki': 'Uusimaa',
      // Corée du Sud
      'seoul': 'Seoul',
      'incheon': 'Incheon',
      // Japon
      'tokyo': 'Tokyo',
      // Singapour
      'singapore': 'Singapore',
      // Hong Kong
      'hong kong': 'Hong Kong',
      // Turquie
      'istanbul': 'Istanbul',
      // Kazakhstan
      'almaty': 'Almaty',
      // Ukraine
      'kyiv': 'Kyiv City',
      // Israël
      'tel aviv': 'Tel Aviv',
      // Émirats
      'dubai': 'Dubai',
      // Arabie Saoudite
      'jeddah': 'Makkah Region',
      'riyadh': 'Riyadh Region',
      // Nigéria
      'lagos': 'Lagos',
      // Ghana
      'accra': 'Greater Accra',
      // Angola
      'luanda': 'Luanda',
      'sangano': 'Luanda',
      // Kenya
      'nairobi': 'Nairobi County',
      'mombasa': 'Mombasa County',
      // Tanzanie
      'dar es salaam': 'Dar es Salaam',
      // Ouganda
      'kampala': 'Central Region',
      // Mozambique
      'maputo': 'Maputo',
      // Mexique
      'santiago de queretaro': 'Querétaro',
      // Pérou
      'lima': 'Lima',
      // Ouzbékistan
      'tashkent': 'Tashkent',
      // Azerbaïdjan
      'baku': 'Baku',
      // Arménie
      'yerevan': 'Yerevan',
      // Moldavie
      'chisinau': 'Chișinău',
      // Pays-Bas
      'amsterdam': 'North Holland',
      // Suisse
      'geneva': 'Geneva',
      // Luxembourg
      'luxembourg': 'Luxembourg',
      // Autriche
      'vienna': 'Vienna',
      // Belgique
      'brussels': 'Brussels-Capital',
      // Grèce
      'athens': 'Attica',
      'thessaloniki': 'Central Macedonia',
      // Serbie
      'belgrade': 'Belgrade',
      // Croatie
      'zagreb': 'Zagreb',
      // Slovaquie
      'bratislava': 'Bratislava Region',
      // Roumanie
      'bucharest': 'Bucharest',
      // Hongrie
      'budapest': 'Budapest',
      // Irlande
      'cork': 'Munster',
      // Lituanie
      'kaunas': 'Kaunas County',
      // Slovénie
      'ljubljana': 'Ljubljana',
      // Tchéquie
      'prague': 'Prague',
      // Lettonie
      'riga': 'Riga',
      // Bulgarie
      'sofia': 'Sofia City',
      // Estonie
      'tartu': 'Tartu County',
      // Russie
      'moscow': 'Moscow',
    };

    function normalizeRegion(str) {
      return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/['’`]/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    }

    function regionOfCity(city) {
      return normalizeRegion(CITY_REGION[normalizeGeoText(city)] || '');
    }

    /* Ouvrir la modal et charger la liste de serveurs */
    openBtn.addEventListener('click', function () {
      modal.hidden = false;
      document.body.classList.add('modal-open');
      loadLagServerList();
    });

    /* Fermer la modal */
    closeBtn.addEventListener('click', closeLagModal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeLagModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) closeLagModal();
    });

    function closeLagModal() {
      modal.hidden = true;
      document.body.classList.remove('modal-open');
      resultsSection.hidden = true;
      loadingEl.hidden = true;
      doneEl.hidden = true;
      tableBody.innerHTML = '';
      fastestEl.textContent = '';
      popupDropdown.hidden = true;
      popupTrigger.removeAttribute('aria-expanded');
      runBtn.disabled = testing || !selectedServer;
    }

    /* Toggle popup dropdown */
    popupTrigger.addEventListener('click', function (e) {
      e.stopPropagation();
      var opening = popupDropdown.hidden;
      popupDropdown.hidden = !opening;
      if (opening) {
        popupTrigger.setAttribute('aria-expanded', 'true');
        popupSearch.value = '';
        filterPopupList('');
        popupSearch.focus();
      } else {
        popupTrigger.removeAttribute('aria-expanded');
      }
    });

    /* Close popup on outside click */
    document.addEventListener('click', function (e) {
      if (!popupDropdown.hidden && !e.target.closest('.lag-test-popup-wrapper')) {
        popupDropdown.hidden = true;
        popupTrigger.removeAttribute('aria-expanded');
      }
    });

    /* Search filtering */
    popupSearch.addEventListener('input', function () {
      filterPopupList(popupSearch.value);
    });

    function filterPopupList(query) {
      var items = popupList.querySelectorAll('.lag-test-popup-item');
      var lower = query.toLowerCase();
      items.forEach(function (item) {
        var text = item.textContent.toLowerCase();
        var match = text.includes(lower);
        item.hidden = !match;
      });
      /* Masque la section recommandée pendant la recherche */
      var rec = document.getElementById('lag-test-recommended');
      if (rec) rec.hidden = query.trim().length > 0 ? true : !recommendedAvailable;
    }

    /* Flag emoji helper — comprehensive country mapping */
    function getFlagForLocation(loc) {
      var lower = loc.toLowerCase();
      var countries = {
        'allemagne': '🇩🇪', 'germany': '🇩🇪', 'nuremberg': '🇩🇪', 'falkenstein': '🇩🇪',
        'france': '🇫🇷', 'paris': '🇫🇷', 'strasbourg': '🇫🇷', 'gravelines': '🇫🇷',
        'singapour': '🇸🇬', 'singapore': '🇸🇬',
        'hong kong': '🇭🇰',
        'chine': '🇨🇳', 'china': '🇨🇳', 'shanghai': '🇨🇳', 'beijing': '🇨🇳',
        'pays-bas': '🇳🇱', 'netherlands': '🇳🇱', 'naaldwijk': '🇳🇱', 'amsterdam': '🇳🇱',
        'finlande': '🇫🇮', 'finland': '🇫🇮', 'helsinki': '🇫🇮',
        'australie': '🇦🇺', 'australia': '🇦🇺', 'sydney': '🇦🇺',
        'russie': '🇷🇺', 'russia': '🇷🇺', 'moscou': '🇷🇺', 'moscow': '🇷🇺',
        'saint-petersburg': '🇷🇺', 'saint-peterstburg': '🇷🇺',
        'états-unis': '🇺🇸', 'etats-unis': '🇺🇸', 'united states': '🇺🇸', 'usa': '🇺🇸',
        'manassas': '🇺🇸', 'new york': '🇺🇸', 'virginie': '🇺🇸', 'virginia': '🇺🇸',
        'royaume-uni': '🇬🇧', 'united kingdom': '🇬🇧', 'angleterre': '🇬🇧',
        'england': '🇬🇧', 'londres': '🇬🇧', 'london': '🇬🇧',
        'japon': '🇯🇵', 'japan': '🇯🇵', 'tokyo': '🇯🇵',
        'canada': '🇨🇦', 'montreal': '🇨🇦', 'toronto': '🇨🇦',
        'brésil': '🇧🇷', 'bresil': '🇧🇷', 'brazil': '🇧🇷',
        'inde': '🇮🇳', 'india': '🇮🇳', 'mumbai': '🇮🇳',
        'italie': '🇮🇹', 'italy': '🇮🇹', 'milan': '🇮🇹',
        'espagne': '🇪🇸', 'spain': '🇪🇸', 'madrid': '🇪🇸',
        'suède': '🇸🇪', 'sweden': '🇸🇪', 'stockholm': '🇸🇪',
        'norvège': '🇳🇴', 'norvege': '🇳🇴', 'norway': '🇳🇴', 'oslo': '🇳🇴',
        'danemark': '🇩🇰', 'denmark': '🇩🇰', 'copenhague': '🇩🇰',
        'pologne': '🇵🇱', 'poland': '🇵🇱', 'varsovie': '🇵🇱',
        'tchéquie': '🇨🇿', 'tchequie': '🇨🇿', 'czech': '🇨🇿', 'prague': '🇨🇿',
        'autriche': '🇦🇹', 'austria': '🇦🇹', 'vienne': '🇦🇹',
        'suisse': '🇨🇭', 'switzerland': '🇨🇭', 'zurich': '🇨🇭',
        'belgique': '🇧🇪', 'belgium': '🇧🇪', 'bruxelles': '🇧🇪',
        'portugal': '🇵🇹', 'lisbonne': '🇵🇹',
        'ukraine': '🇺🇦', 'kyiv': '🇺🇦',
        'roumanie': '🇷🇴', 'romania': '🇷🇴', 'bucharest': '🇷🇴',
        'turquie': '🇹🇷', 'turkey': '🇹🇷', 'istanbul': '🇹🇷',
        'grèce': '🇬🇷', 'grece': '🇬🇷', 'greece': '🇬🇷', 'athenes': '🇬🇷',
        'irlande': '🇮🇪', 'ireland': '🇮🇪', 'dublin': '🇮🇪',
        'nouvelle-zélande': '🇳🇿', 'nouvelle zelande': '🇳🇿', 'new zealand': '🇳🇿',
        'afrique du sud': '🇿🇦', 'south africa': '🇿🇦',
        'mexique': '🇲🇽', 'mexico': '🇲🇽',
        'israël': '🇮🇱', 'israel': '🇮🇱',
        'thailande': '🇹🇭', 'thailand': '🇹🇭', 'bangkok': '🇹🇭',
        'viêt nam': '🇻🇳', 'vietnam': '🇻🇳',
        'malaisie': '🇲🇾', 'malaysia': '🇲🇾',
        'indonésie': '🇮🇩', 'indonesia': '🇮🇩', 'jakarta': '🇮🇩',
        'corée': '🇰🇷', 'korea': '🇰🇷', 'séoul': '🇰🇷', 'seoul': '🇰🇷',
        'argentine': '🇦🇷', 'argentina': '🇦🇷',
        'égypte': '🇪🇬', 'egypte': '🇪🇬', 'egypt': '🇪🇬',
        'nigeria': '🇳🇬',
        'kenya': '🇰🇪',
        'émirats': '🇦🇪', 'emirats': '🇦🇪', 'dubaï': '🇦🇪', 'dubai': '🇦🇪',
        'arabie saoudite': '🇸🇦', 'saudi arabia': '🇸🇦',
        'bulgarie': '🇧🇬', 'bulgaria': '🇧🇬',
        'serbie': '🇷🇸', 'serbia': '🇷🇸',
        'croatie': '🇭🇷', 'croatia': '🇭🇷',
        'hongrie': '🇭🇺', 'hungary': '🇭🇺', 'budapest': '🇭🇺',
        'slovaquie': '🇸🇰', 'slovakia': '🇸🇰',
        'slovénie': '🇸🇮', 'slovenia': '🇸🇮',
        'lituanie': '🇱🇹', 'lithuania': '🇱🇹',
        'lettonie': '🇱🇻', 'latvia': '🇱🇻',
        'estonie': '🇪🇪', 'estonia': '🇪🇪',
        'islande': '🇮🇸', 'iceland': '🇮🇸',
        'chypre': '🇨🇾', 'cyprus': '🇨🇾',
        'luxembourg': '🇱🇺',
        'monaco': '🇲🇨',
        'malte': '🇲🇹', 'malta': '🇲🇹',
        'géorgie': '🇬🇪', 'georgie': '🇬🇪',
        'arménie': '🇦🇲', 'armenia': '🇦🇲',
        'azerbaïdjan': '🇦🇿', 'azerbaidjan': '🇦🇿',
        'kazakhstan': '🇰🇿',
        'kirghizstan': '🇰🇬',
        'usbékistan': '🇺🇿', 'ouzbekistan': '🇺🇿',
        'iran': '🇮🇷',
        'irak': '🇮🇶',
        'pakistan': '🇵🇰',
        'bangladesh': '🇧🇩',
        'taiwan': '🇹🇼', 'taïwan': '🇹🇼',
        'philippines': '🇵🇭',
        'nepal': '🇳🇵',
        'sri lanka': '🇱🇰',
        'nouvelle-calédonie': '🇳🇨', 'nouvelle caledonie': '🇳🇨',
        'polynésie': '🇵🇫', 'polynesie': '🇵🇫',
        'maroc': '🇲🇦',
        'algérie': '🇩🇿', 'algerie': '🇩🇿',
        'tunisie': '🇹🇳',
        'sénégal': '🇸🇳', 'senegal': '🇸🇳',
        'côte d\'ivoire': '🇨🇮', 'cote d\'ivoire': '🇨🇮',
        'ghana': '🇬🇭',
        'cameroun': '🇨🇲',
        'rdc': '🇨🇩',
        'angola': '🇦🇴',
        'mozambique': '🇲🇿',
        'madagascar': '🇲🇬',
        'maurice': '🇲🇺',
        'chili': '🇨🇱', 'chile': '🇨🇱',
        'colombie': '🇨🇴', 'colombia': '🇨🇴',
        'pérou': '🇵🇪', 'perou': '🇵🇪',
        'venezuela': '🇻🇪',
      };
      for (var key in countries) {
        if (lower.includes(key)) return countries[key];
      }
      return '🌍';
    }

    /* Charger la liste de serveurs distants */
    var lagServersLoaded = false;
    var lagServers = [];
    var recommendedAvailable = false;

    function parseLagServer(line) {
      var m = line.match(/^(\d+):\s*(.+)$/);
      if (!m) return null;
      var id = m[1];
      var desc = m[2];
      var dash = desc.lastIndexOf(' — ');
      var loc = dash === -1 ? desc : desc.slice(0, dash);
      var provider = dash === -1 ? '' : desc.slice(dash + 3).trim();
      var comma = loc.indexOf(', ');
      var city = comma === -1 ? loc.trim() : loc.slice(0, comma).trim();
      var country = comma === -1 ? '' : loc.slice(comma + 2).trim();
      return { id: id, desc: desc, city: city, country: country, provider: provider, full: line.trim() };
    }

    function buildLagServerButton(server) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'lag-test-popup-item';
      item.dataset.value = server.id;
      item.dataset.search = server.full;
      item.innerHTML = '<span class="lag-test-popup-flag">' + getFlagForLocation(server.desc) + '</span><span class="lag-test-popup-desc">' + escapeHtml(server.full) + '</span>';
      item.addEventListener('click', function () {
        selectServer(server);
      });
      return item;
    }

    function computeRecommendation() {
      if (!userGeo || !lagServers.length) return { matches: [], mode: null };
      var city = normalizeGeoText(userGeo.city);
      var region = normalizeRegion(userGeo.region);
      var country = normalizeGeoText(userGeo.country);
      var matches = [];
      var mode = null;

      if (city) {
        matches = lagServers.filter(function (s) { return normalizeGeoText(s.city) === city; });
        if (matches.length) mode = 'city';
      }
      if (!matches.length && region) {
        matches = lagServers.filter(function (s) { return regionOfCity(s.city) === region; });
        if (matches.length) mode = 'region';
      }
      if (!matches.length && country) {
        matches = lagServers.filter(function (s) { return normalizeGeoText(s.country) === country; });
        if (matches.length) mode = 'country';
      }
      return { matches: matches, mode: mode };
    }

    function renderRecommendedServers() {
      var section = document.getElementById('lag-test-recommended');
      var sub = document.getElementById('lag-test-recommended-sub');
      var list = document.getElementById('lag-test-recommended-list');
      if (!section || !list) return;

      var rec = computeRecommendation();
      recommendedAvailable = rec.matches.length > 0;

      if (!recommendedAvailable) {
        section.hidden = true;
        list.innerHTML = '';
        return;
      }

      if (sub) {
        var locationLabel = rec.mode === 'city' ? (userGeo.city || '') :
                            rec.mode === 'region' ? (userGeo.region || '') : (userGeo.country || '');
        sub.textContent = '📍 ' + locationLabel + ' · ' + window.i18n.t('lagTest.recommendedNear');
        sub.hidden = false;
      }
      list.innerHTML = '';
      rec.matches.forEach(function (s) { list.appendChild(buildLagServerButton(s)); });
      section.hidden = false;

      /* Sélectionne par défaut le serveur recommandé (premier match). */
      if (!selectedServer && rec.matches.length) {
        selectServer(rec.matches[0]);
      }
    }

    function loadLagServerList() {
      if (lagServersLoaded) return;
      fetchWithTimeout('https://pingify.creatif-france.workers.dev/?action=list', {}, 15000)
        .then(function (r) { return r.text(); })
        .then(function (text) {
          var lines = text.trim().split('\n').filter(Boolean);
          lagServers = [];
          popupList.innerHTML = '';
          lines.forEach(function (line) {
            var server = parseLagServer(line);
            if (!server) return;
            lagServers.push(server);
            popupList.appendChild(buildLagServerButton(server));
          });
          lagServersLoaded = true;
          renderRecommendedServers();
          runBtn.disabled = testing || !selectedServer;
        })
        .catch(function () {
          popupList.innerHTML = '<div class="lag-test-popup-error">' + window.i18n.t('lagTest.selectError') + '</div>';
        });
    }

    /* Re-render des recommandations quand la géolocalisation arrive (après la liste) ou que la langue change */
    document.addEventListener('usergeo', renderRecommendedServers);
    document.addEventListener('langchange', function () {
      renderRecommendedServers();
      if (selectedServer) {
        popupText.textContent = getFlagForLocation(selectedServer.desc) + ' ' + selectedServer.full;
      }
      if (testing) {
        runBtn.textContent = window.i18n.t('lagTest.running');
      }
    });

    function selectServer(server) {
      if (!server) return;
      selectedServer = server;
      popupText.textContent = getFlagForLocation(server.desc) + ' ' + server.full;
      popupDropdown.hidden = true;
      popupTrigger.removeAttribute('aria-expanded');
      runBtn.disabled = testing || !selectedServer;
    }

    /* Effectuer le test */
    runBtn.addEventListener('click', function () {
      if (!selectedServer || testing) return;

      testing = true;
      runBtn.disabled = true;
      runBtn.textContent = window.i18n.t('lagTest.running');

      resultsSection.hidden = false;
      doneEl.hidden = true;
      tableBody.innerHTML = '';
      fastestEl.textContent = '';

      loadingServerValue.textContent = getFlagForLocation(selectedServer.desc) + ' ' + selectedServer.full;
      loadingEl.hidden = false;

      var rows = {};
      DATACENTERS.forEach(function (dc) {
        rows[dc.host] = { dc: dc, ms: null };
      });

      var promises = DATACENTERS.map(function (dc) {
        return fetchWithTimeout(
          'https://pingify.creatif-france.workers.dev/?server=' +
          encodeURIComponent(selectedServer.id) + '&url=' + encodeURIComponent(dc.testHost || dc.host),
          {},
          15000
        )
          .then(function (r) { return r.json(); })
          .then(function (data) {
            var ms = (data && typeof data.avg_ms === 'number') ? Math.round(data.avg_ms) : null;
            rows[dc.host].ms = ms;
          })
          .catch(function () {
            rows[dc.host].ms = null;
          });
      });

      Promise.all(promises)
        .then(function () { renderLagResults(rows); })
        .finally(function () {
          testing = false;
          runBtn.disabled = !selectedServer;
          runBtn.textContent = window.i18n.t('lagTest.runBtnAgain');
        });
    });

    function lagLatencyClass(ms) {
      if (ms === null) return 'lag-lat-error';
      if (ms <= 30) return 'lag-lat-good';
      if (ms <= 60) return 'lag-lat-mid';
      return 'lag-lat-high';
    }

    function renderLagResults(rows) {
      loadingEl.hidden = true;

      var measured = [];
      var html = '';
      DATACENTERS.forEach(function (dc) {
        var ms = rows[dc.host].ms;
        if (typeof ms === 'number') measured.push({ host: dc.host, ms: ms });
        html += '<tr>' +
          '<td class="lag-test-table-host">' + escapeHtml(dc.host) + '</td>' +
          '<td class="lag-test-table-latency ' + lagLatencyClass(ms) + '">' + (ms !== null ? ms + ' ms' : '—') + '</td>' +
          '</tr>';
      });
      tableBody.innerHTML = html;

      var fastestHost = '—';
      if (measured.length) {
        measured.sort(function (a, b) { return a.ms - b.ms; });
        fastestHost = measured[0].host;
      }
      fastestEl.innerHTML =
        '<span class="lag-test-fastest-label">' + escapeHtml(window.i18n.t('lagTest.fastest')) + '</span>' +
        ' <span class="lag-test-fastest-host">' + escapeHtml(fastestHost) + '</span>';

      doneEl.hidden = false;
    }
  })();

  /* ── Barre supérieure : se resserre en largeur au scroll ── */
  (function () {
    var header = document.querySelector('.site-header');
    if (!header) return;
    var ticking = false;
    var lastY = window.scrollY;
    var COMPACT_START = 80;

    function onScroll() {
      var y = Math.max(0, window.scrollY);
      header.classList.toggle('scrolled', y > 10);
      if (y <= 10 || y < lastY) {
        // Dès qu'on remonte, même d'un petit cran, la barre retrouve sa largeur initiale.
        header.classList.remove('compact');
      } else if (y > lastY + 2 && y > COMPACT_START) {
        header.classList.add('compact');
      }
      lastY = y;
      ticking = false;
    }

    window.addEventListener('scroll', function () {
      if (!ticking) {
        requestAnimationFrame(onScroll);
        ticking = true;
      }
    }, { passive: true });
  })();

  /* ── Statistiques (page Stats) ── */
  // Endpoint dédié à l'historique, indépendant de la langue des descriptions :
  //   /stats?days=N          → les N derniers jours (1 à 3650, 30 par défaut)
  //   /stats?date=YYYY-MM-DD → un seul jour (prioritaire sur days)
  // Réponse : { count, stats: [ { date, servers_discovered, servers_updated,
  //   total_servers, online, suspended, pvp, survival, creative, hardcore, adult,
  //   premium, international, global_server, total_connected_players,
  //   total_max_players, distinct_countries, countries, games } ] }.
  // Les relevés sont effectués chaque jour à 4h UTC côté API. `countries` n'est
  // volontairement pas affiché.
  const STATS_API_BASE = SERVERS_API_URL + '/stats'; // chiffres indépendants de la langue
  const STATS_DEFAULT_DAYS = 30;
  const STATS_MAX_DAYS = 3650;
  const STATS_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const STATS_MODE_KEYS = ['pvp', 'survival', 'creative', 'hardcore', 'adult'];
  const STATS_NON_MODE_KEYS = ['date', '__date', 'servers_discovered', 'servers_updated',
    'total_servers', 'online', 'suspended', 'premium', 'total_connected_players',
    'total_max_players', 'distinct_countries', 'countries', 'games'];
  const STATS_MODE_COLORS = ['#a855f7', '#14b8a6', '#ec4899', '#eab308', '#f97316', '#64748b'];
  const STATS_MODE_LABELS = {
    pvp: 'servers.modePvp',
    survival: 'servers.modeSurvival',
    creative: 'servers.modeCreative',
    hardcore: 'stats.hardcore',
    adult: 'servers.filterAdult',
    international: 'stats.international',
    global_server: 'stats.globalServer',
  };

  const statsDaysInput = document.getElementById('stats-days');
  const statsDateInput = document.getElementById('stats-date');
  const statsClearDayBtn = document.getElementById('stats-clear-day');
  const statsRangeEl = document.getElementById('stats-range');
  const statsStatusEl = document.getElementById('stats-status');
  const statsKpisEl = document.getElementById('stats-kpis');
  const statsTableEl = document.getElementById('stats-table');
  const statsCountEl = document.getElementById('stats-count');
  const statsChartEls = {
    servers: document.getElementById('stats-chart-servers'),
    players: document.getElementById('stats-chart-players'),
  };
  const statsLegendEls = {
    servers: document.getElementById('stats-legend-servers'),
    players: document.getElementById('stats-legend-players'),
  };
  const statsSection = document.getElementById('page-stats');
  const statsKpiToggle = document.getElementById('stats-kpi-toggle');
  const statsTableToggle = document.getElementById('stats-table-toggle');

  let statsLoaded = false;
  let statsLoading = false;
  let statsRequestId = 0;
  let statsReloadPending = false;
  let statsRows = [];
  let statsModes = [];
  let statsHasPremium = false;
  let statsDays = STATS_DEFAULT_DAYS;
  let statsDate = '';
  const statsSeriesVisible = {}; // clé de métrique → false quand masquée par la légende
  const statsLegendExpanded = { servers: false, players: false }; // « Séries (6) » déplié ?

  function statsT(key) {
    return window.i18n ? window.i18n.t(key) : key;
  }

  function statsLocale() {
    return (window.i18n && window.i18n.lang) || 'fr';
  }

  function statsNumberFormatter(compact) {
    try {
      return new Intl.NumberFormat(statsLocale(), compact
        ? { notation: 'compact', maximumFractionDigits: 1 }
        : { maximumFractionDigits: 0 });
    } catch (e) {
      return null;
    }
  }

  // Nombre lisible, ou « — » quand la valeur manque.
  function statsNumber(value, compact) {
    if (value === null || value === undefined || value === '') return '—';
    const n = Number(value);
    if (!isFinite(n)) return '—';
    const formatter = statsNumberFormatter(compact);
    return formatter ? formatter.format(n) : String(n);
  }

  // « 2026-10-30 » ou « 2026-10-30T04:00:00Z » → « 2026-10-30 ».
  function statsDateValue(raw) {
    if (!raw) return '';
    return String(raw).slice(0, 10);
  }

  function statsDateObject(iso) {
    return new Date(iso + 'T00:00:00Z');
  }

  function statsLongDate(iso) {
    if (!iso) return '—';
    try {
      return statsDateObject(iso).toLocaleDateString(statsLocale(), {
        day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
      });
    } catch (e) {
      return iso;
    }
  }

  function statsShortDate(iso) {
    if (!iso) return '';
    try {
      return statsDateObject(iso).toLocaleDateString(statsLocale(), {
        day: '2-digit', month: 'short', timeZone: 'UTC',
      });
    } catch (e) {
      return iso.slice(5);
    }
  }

  // Libellé lisible pour un mode / jeu non prévu par le site (« bedwars » → « Bedwars »).
  function statsHumanize(key) {
    return String(key).replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function clampStatsDays(value) {
    const days = parseInt(value, 10);
    if (!isFinite(days)) return STATS_DEFAULT_DAYS;
    return Math.min(STATS_MAX_DAYS, Math.max(1, days));
  }

  // Même base que la liste des serveurs, /stats en plus. ?date= est prioritaire.
  function buildStatsUrl(days, date) {
    return STATS_API_BASE + '?' + (date ? 'date=' + encodeURIComponent(date) : 'days=' + days) +
      '&_=' + Date.now(); // évite qu'un cache navigateur/CDN serve un relevé de la veille
  }

  function extractStatsRows(data) {
    const list = data && Array.isArray(data.stats) ? data.stats : (Array.isArray(data) ? data : []);
    return list.filter(function (row) { return row && typeof row === 'object'; })
      .map(function (row) {
        const copy = {};
        Object.keys(row).forEach(function (key) { copy[key] = row[key]; });
        copy.__date = statsDateValue(row.date);
        return copy;
      })
      .sort(function (a, b) { return a.__date < b.__date ? -1 : a.__date > b.__date ? 1 : 0; });
  }

  function detectStatsModes(rows) {
    const keys = [];
    STATS_MODE_KEYS.forEach(function (key) {
      if (rows.some(function (row) { return typeof row[key] === 'number'; })) keys.push(key);
    });
    // Modes supplémentaires renvoyés un jour par l'API : tout champ numérique
    // qui n'est ni une grandeur connue ni countries/games.
    rows.forEach(function (row) {
      Object.keys(row).forEach(function (key) {
        if (keys.indexOf(key) !== -1 || STATS_NON_MODE_KEYS.indexOf(key) !== -1) return;
        if (typeof row[key] !== 'number') return;
        keys.push(key);
      });
    });
    return keys;
  }

  function statsModeLabel(key) {
    return STATS_MODE_LABELS[key] ? statsT(STATS_MODE_LABELS[key]) : statsHumanize(key);
  }

  // Séries d'un graphique. Les modes sont tracés mais masqués par défaut : le
  // graphique reste lisible, la légende permet de les activer.
  function statsSeriesDefs(kind) {
    let defs;
    if (kind === 'players') {
      defs = [
        { key: 'total_connected_players', color: '#38bdf8', label: function () { return statsT('stats.connectedPlayers'); }, shown: true },
        { key: 'total_max_players', color: '#a855f7', label: function () { return statsT('stats.maxPlayers'); }, shown: true },
      ];
    } else {
      defs = [
        { key: 'total_servers', color: '#22c55e', label: function () { return statsT('stats.totalServers'); }, shown: true },
        { key: 'suspended', color: '#ef4444', label: function () { return statsT('stats.suspended'); }, shown: true },
      ];
      if (statsHasPremium) {
        defs.push({ key: 'premium', color: '#f59e0b', label: function () { return statsT('stats.premium'); }, shown: true });
      }
      statsModes.forEach(function (key, index) {
        defs.push({
          key: key,
          color: STATS_MODE_COLORS[index % STATS_MODE_COLORS.length],
          label: function () { return statsModeLabel(key); },
          shown: false,
        });
      });
    }
    return defs.filter(function (def) {
      return statsRows.some(function (row) { return typeof row[def.key] === 'number'; });
    });
  }

  function statsSeriesIsVisible(def) {
    if (Object.prototype.hasOwnProperty.call(statsSeriesVisible, def.key)) return statsSeriesVisible[def.key];
    return def.shown !== false;
  }

  function statsNiceMax(value) {
    if (!(value > 0)) return 1;
    const exponent = Math.pow(10, Math.floor(Math.log10(value)));
    const fraction = value / exponent;
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
    return nice * exponent;
  }

  function clearStatsContent() {
    if (statsKpisEl) statsKpisEl.innerHTML = '';
    if (statsRangeEl) statsRangeEl.textContent = '';
    if (statsCountEl) statsCountEl.textContent = '';
    Object.keys(statsChartEls).forEach(function (kind) {
      if (statsChartEls[kind]) statsChartEls[kind].innerHTML = '';
      if (statsLegendEls[kind]) statsLegendEls[kind].innerHTML = '';
    });
    if (statsTableEl) statsTableEl.innerHTML = '';
  }

  function showStatsStatus(html, className) {
    if (!statsStatusEl) return;
    statsStatusEl.hidden = false;
    statsStatusEl.className = 'stats-status' + (className ? ' ' + className : '');
    statsStatusEl.innerHTML = html;
  }

  function renderStatsLoading() {
    clearStatsContent();
    if (statsSection) { statsSection.classList.add('is-loading'); statsSection.classList.remove('is-error'); }
    showStatsStatus('<div class="loading-state"><span class="mc-loader" aria-hidden="true"></span><p>' + escapeHtml(statsT('stats.loading')) + '</p></div>');
  }

  function renderStatsError() {
    clearStatsContent();
    if (statsSection) { statsSection.classList.add('is-error'); statsSection.classList.remove('is-loading'); }
    showStatsStatus('<div class="error-state error-state-block"><p>' + escapeHtml(statsT('stats.error')) + '</p><p class="error-actions"><button type="button" class="btn btn-primary" data-stats-retry>' + escapeHtml(statsT('stats.retry')) + '</button></p></div>');
  }

  function renderStatsKpis() {
    if (!statsKpisEl) return;
    if (!statsRows.length) { statsKpisEl.innerHTML = ''; return; }
    const last = statsRows[statsRows.length - 1];
    const snapshotDate = statsLongDate(last.__date) + ' (UTC)';
    // Trois indicateurs principaux d'abord ; les deux autres sont repliés sur
    // mobile derrière « Afficher plus d'indicateurs ».
    const cards = [
      { label: statsT('stats.totalServers'), value: last.total_servers, sub: snapshotDate, secondary: false },
      { label: statsT('stats.connectedPlayers'), value: last.total_connected_players, sub: snapshotDate, secondary: false },
      { label: statsT('stats.maxPlayers'), value: last.total_max_players, sub: snapshotDate, secondary: false },
      { label: statsT('stats.suspended'), value: last.suspended, sub: snapshotDate, secondary: true },
    ];
    if (statsHasPremium) cards.push({ label: statsT('stats.premium'), value: last.premium, sub: snapshotDate, secondary: true });
    statsKpisEl.innerHTML = cards.map(function (card) {
      return '<div class="stats-kpi ' + (card.secondary ? 'stats-kpi-secondary' : 'stats-kpi-primary') + '">' +
        '<span class="stats-kpi-label">' + escapeHtml(card.label) + '</span>' +
        '<span class="stats-kpi-value">' + escapeHtml(statsNumber(card.value)) + '</span>' +
        '<span class="stats-kpi-sub">' + escapeHtml(card.sub) + '</span>' +
        '</div>';
    }).join('');
    const hasSecondary = cards.some(function (card) { return card.secondary; });
    if (statsKpiToggle) statsKpiToggle.hidden = !hasSecondary;
  }

  function renderStatsRange() {
    if (!statsRangeEl) return;
    if (!statsRows.length) { statsRangeEl.textContent = ''; return; }
    const first = statsLongDate(statsRows[0].__date);
    const last = statsLongDate(statsRows[statsRows.length - 1].__date);
    statsRangeEl.textContent = (first === last ? first : first + ' → ' + last) + ' (UTC)' +
      ' · ' + statsRows.length + ' ' + statsT('stats.snapshots');
  }

  function renderStatsLegend(kind, defs) {
    const el = statsLegendEls[kind];
    if (!el) return;
    const expanded = !!statsLegendExpanded[kind];
    // Deux séries principales suffisent par défaut ; les modes (6) sont
    // accessibles par le bouton « Séries (N) ». Une série activée reste visible
    // même quand la liste est repliée.
    const shown = defs.filter(function (def) {
      return def.shown !== false || expanded || statsSeriesIsVisible(def);
    });
    const hiddenCount = defs.length - shown.length;
    let html = shown.map(function (def) {
      return '<button type="button" class="stats-legend-btn" data-stats-series="' + escapeHtml(def.key) + '" aria-pressed="' + (statsSeriesIsVisible(def) ? 'true' : 'false') + '">' +
        '<span class="stats-legend-dot" style="background:' + def.color + '"></span>' +
        escapeHtml(def.label()) + '</button>';
    }).join('');
    if (defs.length > 2) {
      html += '<button type="button" class="stats-legend-more" data-stats-more="' + kind + '" aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
        escapeHtml(expanded ? statsT('stats.fewerSeries') : statsT('stats.moreSeries', { count: hiddenCount })) + '</button>';
    }
    el.innerHTML = html;
  }

  function renderStatsChart(kind) {
    const container = statsChartEls[kind];
    const defs = statsSeriesDefs(kind);
    renderStatsLegend(kind, defs);
    if (!container) return;
    if (!statsRows.length) {
      container.innerHTML = '<p class="empty-state">' + escapeHtml(statsT('stats.empty')) + '</p>';
      return;
    }
    const visible = defs.filter(statsSeriesIsVisible);
    if (!visible.length) {
      container.innerHTML = '<p class="empty-state">' + escapeHtml(statsT('stats.empty')) + '</p>';
      return;
    }

    // Sur mobile, un viewBox plus étroit garde un graphique haut et lisible
    // (au lieu d'un tracé écrasé à 119 px de haut).
    const compact = window.innerWidth <= 640;
    const W = compact ? 420 : 780;
    const H = compact ? 300 : 280;
    const pad = compact ? { top: 18, right: 14, bottom: 42, left: 52 } : { top: 16, right: 20, bottom: 32, left: 58 };
    const innerW = W - pad.left - pad.right;
    const innerH = H - pad.top - pad.bottom;
    const n = statsRows.length;
    let max = 0;
    visible.forEach(function (def) {
      statsRows.forEach(function (row) {
        const value = Number(row[def.key]);
        if (isFinite(value) && value > max) max = value;
      });
    });
    max = statsNiceMax(max || 1);
    const xAt = function (index) { return pad.left + (n === 1 ? innerW / 2 : (index / (n - 1)) * innerW); };
    const yAt = function (value) { return pad.top + innerH - (Math.max(0, Math.min(value, max)) / max) * innerH; };

    const parts = [];
    parts.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' +
      escapeHtml(statsT(kind === 'players' ? 'stats.chartPlayers' : 'stats.chartServers')) + '">');
    for (let tick = 0; tick <= 4; tick++) {
      const value = (max / 4) * tick;
      const y = yAt(value);
      parts.push('<line class="stats-grid-line" x1="' + pad.left + '" y1="' + y.toFixed(1) + '" x2="' + (W - pad.right) + '" y2="' + y.toFixed(1) + '"/>');
      parts.push('<text x="' + (pad.left - 8) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + escapeHtml(statsNumber(value, true)) + '</text>');
    }
    const labelStep = Math.max(1, Math.ceil((n - 1) / 6));
    for (let index = 0; index < n; index += labelStep) {
      parts.push('<text x="' + xAt(index).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' +
        escapeHtml(statsShortDate(statsRows[index].__date)) + '</text>');
    }
    if (n > 1 && (n - 1) % labelStep !== 0) {
      parts.push('<text x="' + xAt(n - 1).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="end">' +
        escapeHtml(statsShortDate(statsRows[n - 1].__date)) + '</text>');
    }
    visible.forEach(function (def) {
      let path = '';
      let open = false;
      statsRows.forEach(function (row, index) {
        const value = Number(row[def.key]);
        if (!isFinite(value)) { open = false; return; }
        path += (open ? 'L' : 'M') + xAt(index).toFixed(1) + ' ' + yAt(value).toFixed(1) + ' ';
        open = true;
      });
      if (path) {
        parts.push('<path d="' + path.trim() + '" fill="none" stroke="' + def.color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
      }
      if (n === 1) {
        const value = Number(statsRows[0][def.key]);
        if (isFinite(value)) parts.push('<circle cx="' + xAt(0).toFixed(1) + '" cy="' + yAt(value).toFixed(1) + '" r="4" fill="' + def.color + '"/>');
      } else if (n <= 120) {
        statsRows.forEach(function (row, index) {
          const value = Number(row[def.key]);
          if (!isFinite(value)) return;
          parts.push('<circle cx="' + xAt(index).toFixed(1) + '" cy="' + yAt(value).toFixed(1) + '" r="2.4" fill="' + def.color + '"/>');
        });
      }
    });
    parts.push('<rect class="stats-hover-rect" x="' + pad.left + '" y="' + pad.top + '" width="' + innerW + '" height="' + innerH + '" fill="transparent"/>');
    parts.push('</svg>');
    container.innerHTML = parts.join('') + '<div class="stats-tooltip" hidden></div>';

    const svgEl = container.querySelector('svg');
    const tooltip = container.querySelector('.stats-tooltip');
    if (!svgEl || !tooltip) return;

    function hideTooltip() { tooltip.hidden = true; }

    function showTooltip(event) {
      const rect = svgEl.getBoundingClientRect();
      if (!rect.width) return;
      const scale = rect.width / W;
      const cursorX = (event.clientX - rect.left) / scale;
      let index = n === 1 ? 0 : Math.round(((cursorX - pad.left) / innerW) * (n - 1));
      index = Math.max(0, Math.min(n - 1, index));
      const row = statsRows[index];
      tooltip.innerHTML = '<div class="stats-tooltip-date">' + escapeHtml(statsLongDate(row.__date)) + '</div>' +
        visible.map(function (def) {
          return '<div class="stats-tooltip-row"><span class="stats-legend-dot" style="background:' + def.color + '"></span><span>' +
            escapeHtml(def.label()) + '</span><b>' + escapeHtml(statsNumber(row[def.key])) + '</b></div>';
        }).join('');
      tooltip.hidden = false;
      const left = Math.min(Math.max(xAt(index) * scale, 80), Math.max(80, rect.width - 80));
      tooltip.style.left = left + 'px';
      tooltip.style.top = '4px';
    }

    svgEl.addEventListener('mousemove', showTooltip);
    svgEl.addEventListener('mouseleave', hideTooltip);
    svgEl.addEventListener('touchstart', function (event) { if (event.touches && event.touches[0]) showTooltip(event.touches[0]); }, { passive: true });
    svgEl.addEventListener('touchmove', function (event) { if (event.touches && event.touches[0]) showTooltip(event.touches[0]); }, { passive: true });
    svgEl.addEventListener('touchend', hideTooltip);
  }

  // « Minetest Game » n'est pas un jeu servi par MultiCraft : il n'apparaît pas
  // dans le détail des relevés.
  function statsIsMinetestGame(key) {
    return String(key).toLowerCase().replace(/[^a-z0-9]/g, '') === 'minetestgame';
  }

  function renderStatsObject(obj) {
    if (!obj || typeof obj !== 'object') return '—';
    const entries = Object.keys(obj).filter(function (key) {
      return key !== 'countries' && !statsIsMinetestGame(key);
    });
    if (!entries.length) return '—';
    return '<div class="stats-mini-list">' + entries.map(function (key) {
      return '<span class="stats-mini-chip">' + escapeHtml(statsHumanize(key)) + ' <b>' + escapeHtml(statsNumber(obj[key])) + '</b></span>';
    }).join('') + '</div>';
  }

  function renderStatsTable() {
    if (!statsTableEl) return;
    if (!statsRows.length) {
      statsTableEl.innerHTML = '<p class="empty-state">' + escapeHtml(statsT('stats.empty')) + '</p>';
      if (statsCountEl) statsCountEl.textContent = '';
      if (statsTableToggle) statsTableToggle.hidden = true;
      return;
    }
    const columns = [
      { key: '__date', label: statsT('stats.date') + ' (UTC)' },
      { key: 'total_servers', label: statsT('stats.totalServers') },
      { key: 'suspended', label: statsT('stats.suspended') },
    ];
    if (statsHasPremium) columns.push({ key: 'premium', label: statsT('stats.premium') });
    columns.push({ key: 'total_connected_players', label: statsT('stats.connectedPlayers') });
    columns.push({ key: 'total_max_players', label: statsT('stats.maxPlayers') });

    const head = columns.map(function (column) {
      return '<th scope="col">' + escapeHtml(column.label) + '</th>';
    }).join('') +
      '<th scope="col">' + escapeHtml(statsT('stats.modes')) + '</th>' +
      '<th scope="col">' + escapeHtml(statsT('stats.games')) + '</th>';

    const body = statsRows.slice().reverse().map(function (row) {
      const cells = columns.map(function (column) {
        if (column.key === '__date') return '<td data-label="' + escapeHtml(column.label) + '">' + escapeHtml(statsLongDate(row.__date)) + '</td>';
        return '<td data-label="' + escapeHtml(column.label) + '">' + escapeHtml(statsNumber(row[column.key])) + '</td>';
      }).join('');
      const modes = statsModes.map(function (key) {
        return '<span class="stats-mini-chip">' + escapeHtml(statsModeLabel(key)) + ' <b>' + escapeHtml(statsNumber(row[key])) + '</b></span>';
      }).join('');
      return '<tr>' + cells +
        '<td class="stats-table-modes" data-label="' + escapeHtml(statsT('stats.modes')) + '">' + (modes ? '<div class="stats-mini-list">' + modes + '</div>' : '—') + '</td>' +
        '<td class="stats-table-games" data-label="' + escapeHtml(statsT('stats.games')) + '">' + renderStatsObject(row.games) + '</td>' +
        '</tr>';
    }).join('');

    statsTableEl.innerHTML = '<table class="stats-table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
    statsTableEl.classList.remove('show-all');
    if (statsTableToggle) {
      statsTableToggle.hidden = statsRows.length <= 10;
      statsTableToggle.setAttribute('aria-expanded', 'false');
      statsTableToggle.textContent = statsT('stats.showAllRows');
    }
    if (statsCountEl) statsCountEl.textContent = statsRows.length + ' ' + statsT('stats.snapshots');
  }

  function renderStats() {
    if (statsStatusEl) { statsStatusEl.hidden = true; statsStatusEl.innerHTML = ''; }
    if (statsSection) statsSection.classList.remove('is-loading', 'is-error');
    renderStatsKpis();
    renderStatsRange();
    renderStatsChart('servers');
    renderStatsChart('players');
    renderStatsTable();
  }

  function loadStats(force) {
    // Un changement de filtre pendant un chargement ne doit pas être perdu :
    // on relance une requête dès que celle en cours est terminée.
    if (statsLoading) {
      if (force) statsReloadPending = true;
      return;
    }
    if (statsLoaded && !force) return;
    statsLoading = true;
    const requestId = ++statsRequestId;
    renderStatsLoading();
    apiFetch(buildStatsUrl(statsDays, statsDate), { cache: 'no-store' }, 20000)
      .then(function (res) {
        if (!res.ok) throw new Error('Réponse API invalide (' + res.status + ')');
        return res.json();
      })
      .then(function (data) {
        if (requestId !== statsRequestId) return;
        statsRows = extractStatsRows(data);
        statsModes = detectStatsModes(statsRows);
        statsHasPremium = statsRows.some(function (row) { return typeof row.premium === 'number'; });
        statsLoaded = true;
        statsLoading = false;
        renderStats();
        if (statsReloadPending) { statsReloadPending = false; loadStats(true); }
      })
      .catch(function (err) {
        if (requestId !== statsRequestId) return;
        statsLoading = false;
        console.error('Erreur de chargement des statistiques', err);
        renderStatsError();
        if (statsReloadPending) { statsReloadPending = false; loadStats(true); }
      });
  }

  (function initStatsControls() {
    if (statsDaysInput) {
      let statsDaysTimer = null;
      function applyStatsDays() {
        clearTimeout(statsDaysTimer);
        statsDaysTimer = null;
        const next = clampStatsDays(statsDaysInput.value);
        statsDaysInput.value = String(next);
        if (next === statsDays && !statsDate) return;
        statsDays = next;
        statsDate = '';
        if (statsDateInput) statsDateInput.value = '';
        if (statsClearDayBtn) statsClearDayBtn.hidden = true;
        loadStats(true);
      }
      statsDaysInput.value = String(statsDays);
      // « change » n'est émis qu'à la perte de focus : on applique aussi la
      // saisie au clavier (après une courte pause) pour que le tableau suive.
      statsDaysInput.addEventListener('change', applyStatsDays);
      statsDaysInput.addEventListener('input', function () {
        clearTimeout(statsDaysTimer);
        statsDaysTimer = setTimeout(applyStatsDays, 600);
      });
      statsDaysInput.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        applyStatsDays();
      });
    }
    if (statsDateInput) {
      statsDateInput.addEventListener('change', function () {
        const value = (statsDateInput.value || '').trim();
        statsDate = STATS_DATE_RE.test(value) ? value : '';
        if (statsClearDayBtn) statsClearDayBtn.hidden = !statsDate;
        loadStats(true);
      });
    }
    if (statsClearDayBtn) {
      statsClearDayBtn.addEventListener('click', function () {
        statsDate = '';
        if (statsDateInput) statsDateInput.value = '';
        statsClearDayBtn.hidden = true;
        loadStats(true);
      });
    }
    Object.keys(statsLegendEls).forEach(function (kind) {
      const el = statsLegendEls[kind];
      if (!el) return;
      el.addEventListener('click', function (event) {
        if (!event.target || !event.target.closest) return;
        const more = event.target.closest('[data-stats-more]');
        if (more) {
          statsLegendExpanded[kind] = !statsLegendExpanded[kind];
          renderStatsChart(kind);
          return;
        }
        const button = event.target.closest('[data-stats-series]');
        if (!button) return;
        const key = button.getAttribute('data-stats-series');
        const def = statsSeriesDefs(kind).filter(function (item) { return item.key === key; })[0];
        if (!def) return;
        statsSeriesVisible[key] = !statsSeriesIsVisible(def);
        renderStatsChart(kind);
      });
    });
    if (statsKpiToggle) {
      statsKpiToggle.addEventListener('click', function () {
        if (!statsKpisEl) return;
        const open = statsKpisEl.classList.toggle('show-all');
        statsKpiToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        statsKpiToggle.textContent = statsT(open ? 'stats.showLess' : 'stats.showMore');
      });
    }
    if (statsTableToggle) {
      statsTableToggle.addEventListener('click', function () {
        if (!statsTableEl) return;
        const open = statsTableEl.classList.toggle('show-all');
        statsTableToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        statsTableToggle.textContent = statsT(open ? 'stats.showFewerRows' : 'stats.showAllRows');
      });
    }
    if (statsStatusEl) {
      statsStatusEl.addEventListener('click', function (event) {
        if (event.target && event.target.closest && event.target.closest('[data-stats-retry]')) loadStats(true);
      });
    }
    document.addEventListener('langchange', function () {
      if (statsLoaded) renderStats();
    });
    // Réaligner le viewBox des graphiques au passage mobile ↔ desktop.
    let statsResizeTimer = null;
    let statsWasCompact = window.innerWidth <= 640;
    window.addEventListener('resize', function () {
      const compact = window.innerWidth <= 640;
      if (compact === statsWasCompact) return;
      statsWasCompact = compact;
      clearTimeout(statsResizeTimer);
      statsResizeTimer = setTimeout(function () {
        if (statsLoaded) { renderStatsChart('servers'); renderStatsChart('players'); }
      }, 180);
    }, { passive: true });
  })();

  /* ── Hero Stats ── */
  (function () {
    var serversEl = document.getElementById('stat-servers');
    if (!serversEl) return;

    function animateValue(el, end) {
      if (!el || end === null || end === undefined) return;
      var start = 0;
      var duration = 800;
      var startTime = null;
      function step(ts) {
        if (!startTime) startTime = ts;
        var progress = Math.min((ts - startTime) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.floor(start + (end - start) * eased);
        if (progress < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    // Le nombre total de serveurs vient de l'API : /api/stats (total_servers),
    // avec le même cache que la page Serveurs.
    fetchServersTotal(getCurrentDescLang())
      .then(function (total) {
        if (!total) throw new Error('Total indisponible');
        animateValue(serversEl, total);
      })
      .catch(function (err) {
        console.error('Erreur de chargement du nombre de serveurs', err);
        // Pas de tiret orphelin ni de bloc vide : on masque le bloc stats.
        var statsBox = document.getElementById('hero-stats');
        if (statsBox) statsBox.hidden = true;
      });
  })();

  /* ── Bouton « revenir en haut » (pages serveurs + mises à jour) ── */
  const scrollTopBtn = document.getElementById('scroll-top-btn');
  const SCROLL_TOP_PAGES = ['serveurs', 'mises-a-jour'];
  const SCROLL_TOP_THRESHOLD = 400;

  function updateScrollTopBtn() {
    if (!scrollTopBtn) return;
    const pageId = currentPageFromPath();
    scrollTopBtn.hidden = SCROLL_TOP_PAGES.indexOf(pageId) === -1 || window.scrollY <= SCROLL_TOP_THRESHOLD;
    if (!scrollTopBtn.hidden) scrollTopBtn.setAttribute('aria-label', window.i18n.t('ui.scrollTop'));
  }

  if (scrollTopBtn) {
    scrollTopBtn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    window.addEventListener('scroll', updateScrollTopBtn, { passive: true });
    document.addEventListener('langchange', updateScrollTopBtn);
    updateScrollTopBtn();
  }

  /* ── Init ── */
  applyPortholePreference();
  initDeblockAuth();

  function startApp() {
    // Migrate legacy hash URLs (#serveurs → /serveurs) without reloading the page.
    (function migrateLegacyHash() {
      const rawHash = location.hash || '';
      if (!rawHash) return;
      const hash = rawHash.replace(/^#/, '');
      const slug = (hash.split('?')[0] || '').trim();
      const legacyPage = legacyPageRedirects[slug] || slug;
      if (!pages[legacyPage]) return;
      if (currentPageFromPath() !== 'accueil') return;
      const query = hash.indexOf('?') !== -1 ? hash.slice(hash.indexOf('?')) : '';
      history.replaceState(null, '', pagePath(legacyPage) + query);
    })();

    handleRoute();

    // Recherche lancée depuis le formulaire de l'accueil : /serveurs?q=terme
    const initialQuery = (new URLSearchParams(window.location.search).get('q') || '').trim();
    if (initialQuery && currentPageFromPath() === 'serveurs' && serverSearchInput) {
      serverSearchInput.value = initialQuery;
      triggerServerSearch();
    }

    const urlParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams((window.location.hash || '').split('?')[1] || '');
    if (urlParams.get('server') || hashParams.get('server')) {
      if (!document.getElementById('page-serveurs').classList.contains('active')) {
        if (!serversLoaded) loadServers();
        else handleServerShare();
      }
    }
  }

  // On attend le chargement des traductions de la langue courante avant le
  // premier rendu : sans cela, le titre d'onglet et les contenus générés en JS
  // (messages d'erreur, compteurs…) affichent les clés i18n en clair
  // (ex. « servers.errorLoad ») au lieu du texte.
  if (window.i18n && window.i18n.ready) {
    window.i18n.ready.then(startApp, startApp);
  } else {
    startApp();
  }

  setInterval(function () { fetchUserRoles(); }, 300000);

})();
