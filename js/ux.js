/* ── MultiCraft Info — couche d'ergonomie (beta) ───────────────────────────
   Ce fichier accompagne ux.css. Il ne remplace aucune logique métier :
     · menu latéral unique (navigation mobile, langue, apparence, compte) ;
     · déplacement des anciens contrôles de l'en-tête dans ce menu ;
     · panneau de filtres Serveurs sur mobile et puces de filtres actifs ;
     · dernières mises à jour sur l'accueil ;
     · helpers d'icônes SVG pour les contenus générés en JavaScript.
   ───────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  /* ── Icônes SVG ───────────────────────────────────────────────────────── */
  // Le sprite est dans index.html (#i-…) ; legal.html a le même sprite.
  window.mcIcon = function (name, extraClass) {
    return '<svg class="icon' + (extraClass ? ' ' + extraClass : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function tr(key, vars) {
    if (window.i18n && typeof window.i18n.t === 'function') return window.i18n.t(key, vars);
    return key;
  }

  /* ── Menu latéral ─────────────────────────────────────────────────────── */
  function initAppMenu() {
    const menu = document.getElementById('app-menu');
    const toggle = document.getElementById('app-menu-toggle');
    const closeBtn = document.getElementById('app-menu-close');
    const scrim = document.getElementById('app-menu-scrim');
    const langMount = document.getElementById('app-menu-lang-mount');
    const settingsMount = document.getElementById('app-menu-settings-mount');
    const accountMount = document.getElementById('app-menu-account-mount');
    if (!menu || !toggle) return;

    // Les contrôles existants gardent leurs IDs et leurs écouteurs : on les
    // déplace simplement dans le menu, puis on masque l'ancien groupe.
    const settingsMenu = document.querySelector('#settings-switcher .settings-menu');
    if (settingsMenu && settingsMount) settingsMount.appendChild(settingsMenu);
    const langSwitcher = document.getElementById('lang-switcher');
    if (langSwitcher && langMount) {
      langSwitcher.classList.add('lang-switcher-inline');
      langMount.appendChild(langSwitcher);
    }
    // Le bouton Se connecter / l'avatar restent dans la barre supérieure.
    // La section Compte du menu n'a plus de contrôle à déplacer : on la masque
    // pour ne pas laisser un texte sans bouton.
    const accountSection = document.querySelector('.app-menu-account-section');
    if (accountSection && accountMount && !accountMount.childElementCount) accountSection.hidden = true;

    const langCurrent = document.getElementById('app-menu-lang-current');

    function updateLangCurrent() {
      if (!langCurrent) return;
      const lang = (window.i18n && window.i18n.lang) || 'fr';
      const list = (window.i18n && window.i18n.languages) || [];
      const entry = list.filter(function (item) { return String(item.code).toLowerCase() === String(lang).toLowerCase(); })[0];
      langCurrent.textContent = entry ? entry.name : String(lang).toUpperCase();
    }

    function updateToggleLabel() {
      const open = menu.classList.contains('open');
      toggle.setAttribute('aria-label', tr(open ? 'menu.close' : 'ui.openMenu'));
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    let lastFocus = null;

    function openMenu() {
      if (menu.classList.contains('open')) return;
      lastFocus = document.activeElement;
      menu.inert = false;
      menu.classList.add('open');
      menu.setAttribute('aria-hidden', 'false');
      if (scrim) scrim.hidden = false;
      document.body.classList.add('app-menu-open');
      updateToggleLabel();
      window.requestAnimationFrame(function () {
        const target = closeBtn || menu.querySelector('a, button');
        if (target) target.focus();
      });
    }

    function closeMenu(restoreFocus) {
      if (!menu.classList.contains('open')) return;
      menu.classList.remove('open');
      menu.setAttribute('aria-hidden', 'true');
      menu.inert = true;
      if (scrim) scrim.hidden = true;
      document.body.classList.remove('app-menu-open');
      updateToggleLabel();
      if (restoreFocus && lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    menu.inert = true;
    toggle.addEventListener('click', function () {
      if (menu.classList.contains('open')) closeMenu(true);
      else openMenu();
    });
    if (closeBtn) closeBtn.addEventListener('click', function () { closeMenu(true); });
    if (scrim) scrim.addEventListener('click', function () { closeMenu(true); });

    document.addEventListener('keydown', function (event) {
      if (!menu.classList.contains('open')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.prototype.slice.call(menu.querySelectorAll('a[href], button:not([disabled]), summary, input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter(function (el) { return el.offsetParent !== null && !el.hidden; });
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });

    document.addEventListener('langchange', function () { updateLangCurrent(); updateToggleLabel(); });
    updateLangCurrent();
    updateToggleLabel();

    window.AppMenu = {
      open: openMenu,
      close: function () { closeMenu(false); },
      toggle: function () { if (menu.classList.contains('open')) closeMenu(true); else openMenu(); },
      isOpen: function () { return menu.classList.contains('open'); }
    };
  }

  /* ── Filtres de la page Serveurs ──────────────────────────────────────── */
  function initServerFilters() {
    const toolbar = document.getElementById('servers-toolbar');
    const toggle = document.getElementById('server-filters-toggle');
    const panel = document.getElementById('filters-panel');
    const backdrop = document.getElementById('filters-backdrop');
    const closeBtn = document.getElementById('server-filters-close');
    const applyBtn = document.getElementById('server-filters-apply');
    const resetBtn = document.getElementById('server-filters-reset');
    const countEl = document.getElementById('active-filters-count');
    const chipsEl = document.getElementById('active-filters');
    if (!toolbar || !panel) return;

    const filterIds = ['filter-mode', 'filter-adult', 'filter-country', 'desc-lang'];
    const selects = filterIds.map(function (id) { return document.getElementById(id); }).filter(Boolean);
    const defaults = { 'filter-mode': 'all', 'filter-adult': 'all', 'filter-country': 'all', 'desc-lang': 'original' };

    function selectLabel(select, value) {
      for (let i = 0; i < select.options.length; i++) {
        if (select.options[i].value === value) return select.options[i].textContent.trim();
      }
      return value;
    }

    function isActiveFilter(select) {
      return select.value !== defaults[select.id];
    }

    // La langue des descriptions reste dans le menu des filtres mais ne doit
    // pas apparaître comme un filtre actif sous la barre de recherche.
    function refreshActiveFilters() {
      const active = selects.filter(function (select) { return select.id !== 'desc-lang' && isActiveFilter(select); });
      if (countEl) {
        countEl.textContent = active.length ? String(active.length) : '';
        countEl.hidden = active.length === 0;
      }
      if (chipsEl) {
        chipsEl.innerHTML = active.map(function (select) {
          const label = selectLabel(select, select.value);
          return '<button type="button" class="active-filter-chip" data-filter-clear="' + escapeHtml(select.id) + '" aria-label="' + escapeHtml(tr('servers.removeFilter', { filter: label })) + '">' +
            '<span>' + escapeHtml(label) + '</span><svg class="icon" aria-hidden="true"><use href="#i-x"></use></svg></button>';
        }).join('') + (active.length ? '<button type="button" class="active-filters-reset" data-filters-reset>' + escapeHtml(tr('servers.resetFilters')) + '</button>' : '');
        chipsEl.hidden = active.length === 0;
      }
    }

    function openPanel() {
      toolbar.classList.add('filters-open');
      if (backdrop) backdrop.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      document.body.classList.add('filters-sheet-open');
      const first = panel.querySelector('select');
      if (first) window.setTimeout(function () { first.focus(); }, 80);
    }

    function closePanel(restoreFocus) {
      if (!toolbar.classList.contains('filters-open')) return;
      toolbar.classList.remove('filters-open');
      if (backdrop) backdrop.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      document.body.classList.remove('filters-sheet-open');
      if (restoreFocus) toggle.focus();
    }

    function resetAll() {
      selects.forEach(function (select) {
        if (select.value !== defaults[select.id]) {
          select.value = defaults[select.id];
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      refreshActiveFilters();
    }

    if (toggle) toggle.addEventListener('click', openPanel);
    if (closeBtn) closeBtn.addEventListener('click', function () { closePanel(true); });
    if (backdrop) backdrop.addEventListener('click', function () { closePanel(true); });
    if (applyBtn) applyBtn.addEventListener('click', function () { closePanel(true); });
    if (resetBtn) resetBtn.addEventListener('click', resetAll);

    selects.forEach(function (select) {
      select.addEventListener('change', refreshActiveFilters);
    });

    if (chipsEl) {
      chipsEl.addEventListener('click', function (event) {
        if (!event.target.closest) return;
        if (event.target.closest('[data-filters-reset]')) { resetAll(); return; }
        const chip = event.target.closest('[data-filter-clear]');
        if (!chip) return;
        const select = document.getElementById(chip.getAttribute('data-filter-clear'));
        if (!select) return;
        select.value = defaults[select.id];
        select.dispatchEvent(new Event('change', { bubbles: true }));
        refreshActiveFilters();
      });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && toolbar.classList.contains('filters-open')) closePanel(true);
    });
    document.addEventListener('langchange', refreshActiveFilters);
    refreshActiveFilters();
  }

  /* ── Dernières mises à jour sur l'accueil ─────────────────────────────── */
  function initHomeLatest() {
    const wrap = document.getElementById('home-latest');
    const list = document.getElementById('home-latest-list');
    if (!wrap || !list) return;
    let entries = null;

    function formatDate(value) {
      if (!value) return '';
      const lang = (window.i18n && window.i18n.lang) || 'fr';
      try {
        return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value + 'T00:00:00Z'));
      } catch (e) {
        try { return new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value + 'T00:00:00Z')); }
        catch (err) { return value; }
      }
    }

    function render() {
      if (!entries) return;
      list.innerHTML = entries.map(function (entry) {
        return '<li><a href="/mises-a-jour?update=' + encodeURIComponent(entry.slug) + '" data-update-link>' +
          '<time datetime="' + escapeHtml(entry.date || '') + '">' + escapeHtml(formatDate(entry.date)) + '</time>' +
          '<span>' + escapeHtml(entry.title || entry.slug) + '</span></a></li>';
      }).join('');
      wrap.hidden = entries.length === 0;
    }

    fetch('/updates/index.json')
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (data) {
        if (!Array.isArray(data)) return;
        entries = data.filter(function (entry) { return entry && entry.slug && entry.date; })
          .slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })
          .slice(0, 3);
        render();
      })
      .catch(function () { /* le bloc reste masqué */ });

    document.addEventListener('langchange', render);
  }

  // Liens vers une fiche précise : navigation interne (garde le lecteur rapide
  // et le bouton retour), même si le lien est rendu depuis l'accueil.
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest ? event.target.closest('a[data-update-link]') : null;
    if (!link) return;
    event.preventDefault();
    history.pushState({ page: 'mises-a-jour' }, '', link.getAttribute('href'));
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  /* ── Démarrage ────────────────────────────────────────────────────────── */
  function init() {
    initAppMenu();
    initServerFilters();
    initHomeLatest();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
