/**
 * Application Élève (lecture seule, mobile-first) — Éco-Gestes Numériques.
 * Parcours :
 *   1. Écran Accueil : présentation de la classe + choix d'un thème (aucune liste globale d'éco-gestes).
 *   2. Une fois un thème choisi : 4 écrans dédiés au thème dans la barre du bas :
 *      Accueil | Chiffres & Impact | Éco-Gestes (uniquement ceux du thème) | Sources.
 */
(function (global) {
  'use strict';

  const EcoApp = (global.EcoApp = global.EcoApp || {});
  const media = EcoApp.media;

  const state = {
    model: null,
    classId: '',
    screen: 'home',       // 'home' | 'impact' | 'gestes' | 'sources'
    activeThemeId: null,  // null | theme.id
    isLocalPreview: false,
    classesList: []
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sanitizeExternalUrl(url) {
    const clean = String(url || '').trim();
    if (/^https?:\/\//i.test(clean)) return clean;
    if (/^www\./i.test(clean)) return 'https://' + clean;
    return '';
  }

  function getQueryParams() {
    return new URLSearchParams(window.location.search);
  }

  function updateUrlThemeParam(slug) {
    if (window.location.protocol === 'file:') return;
    try {
      const url = new URL(window.location.href);
      if (slug) {
        url.searchParams.set('theme', slug);
      } else {
        url.searchParams.delete('theme');
      }
      window.history.replaceState(null, '', url.toString());
    } catch (_) {
      // Silencieux si replaceState n'est pas autorisé
    }
  }

  function getActiveTheme() {
    if (!state.model || state.activeThemeId === null) return null;
    return state.model.themes.find(function (t) { return t.id === state.activeThemeId; }) || null;
  }

  function selectTheme(id, targetScreen) {
    state.activeThemeId = id;
    state.screen = targetScreen || 'impact';
    const theme = getActiveTheme();
    updateUrlThemeParam(theme ? theme.slug : '');
    render();
  }

  function setScreen(screen) {
    if (screen === 'home') {
      state.screen = 'home';
      state.activeThemeId = null;
      updateUrlThemeParam('');
    } else {
      state.screen = screen;
    }
    render();
  }

  function renderThemeBanner() {
    const banner = document.getElementById('theme-banner');
    const theme = getActiveTheme();

    if (!theme) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }

    banner.classList.remove('hidden');
    const authorsHtml = theme.auteurs.length > 0
      ? '<div class="authors-row">' +
          theme.auteurs.map(function (a) {
            return '<span class="author-badge">' + escapeHtml(a) + '</span>';
          }).join('') +
        '</div>'
      : '';

    banner.innerHTML =
      '<div class="theme-banner-info">' +
        '<h1 class="theme-banner-title">' + escapeHtml(theme.titre) + '</h1>' +
        authorsHtml +
      '</div>' +
      '<button type="button" class="btn-back-themes" id="btn-back-themes">← Thèmes</button>';

    document.getElementById('btn-back-themes').addEventListener('click', function () {
      setScreen('home');
    });
  }

  function renderHome(container) {
    const acc = state.model.accueil;
    const themes = state.model.themes;

    const panel = document.createElement('div');
    panel.className = 'view-panel';

    // 1. Bannière Accueil
    const hero = document.createElement('section');
    hero.className = 'hero-card';
    const classPill = state.classId
      ? 'Technologie • ' + state.classId.replace(/eme/i, 'ème')
      : 'Éco-Gestes Numériques';

    hero.innerHTML =
      '<div class="hero-content">' +
        '<span class="hero-pill">🌱 ' + escapeHtml(classPill) + '</span>' +
        '<h1 class="hero-title">' + escapeHtml(acc.titre).replace(/\n/g, '<br>') + '</h1>' +
        (acc.texte1 ? '<p class="hero-subtitle">' + escapeHtml(acc.texte1) + '</p>' : '') +
        '<div class="hero-media" id="hero-media-slot"></div>' +
      '</div>';

    panel.appendChild(hero);

    // Visuel Accueil (image Nuage/web ou trio d'icônes sobres en secours)
    const mediaSlot = hero.querySelector('#hero-media-slot');
    function showHeroIcons() {
      mediaSlot.innerHTML =
        '<div class="hero-icons-fallback">' +
          '<div class="hero-icon-item"><div class="hero-icon-box">' + media.getIconSvg('device') + '</div><span>Appareils</span></div>' +
          '<div class="hero-icon-item"><div class="hero-icon-box">' + media.getIconSvg('video') + '</div><span>Vidéos</span></div>' +
          '<div class="hero-icon-item"><div class="hero-icon-box">' + media.getIconSvg('leaf') + '</div><span>Éco-gestes</span></div>' +
        '</div>';
    }

    if (acc.image) {
      const img = document.createElement('img');
      img.alt = acc.titre;
      mediaSlot.appendChild(img);
      media.attachSmartImage(img, acc.image, null, showHeroIcons);
    } else {
      showHeroIcons();
    }

    // 2. Présentation projet (Texte 3)
    if (acc.texte3) {
      const intro = document.createElement('section');
      intro.className = 'card';
      intro.innerHTML = '<p class="card-meta">' + escapeHtml(acc.texte3) + '</p>';
      panel.appendChild(intro);
    }

    // 3. Sélection d'un thème
    const secHeader = document.createElement('div');
    secHeader.className = 'section-header';
    secHeader.innerHTML =
      '<span class="section-kicker">Choisis un thème à explorer</span>' +
      '<span class="section-count">' + themes.length + ' thème' + (themes.length > 1 ? 's' : '') + '</span>';
    panel.appendChild(secHeader);

    if (themes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      empty.innerHTML = '<h3>Aucun thème détecté</h3><p>Vérifiez l’onglet « Les Eco-Gestes du Numérique » du tableur.</p>';
      panel.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'theme-list';

      themes.forEach(function (t) {
        const isPartial = !t.statistiques || !t.impact || t.gestes.length === 0;
        const iconKey = media.detectThemeIconKey(t.titre);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-choice-card';
        btn.innerHTML =
          '<div class="theme-thumb"></div>' +
          '<div class="theme-choice-body">' +
            '<div class="theme-choice-top">' +
              '<span class="theme-choice-title">' + escapeHtml(t.titre) + '</span>' +
              (isPartial ? '<span class="pill-partial">Partiel</span>' : '') +
            '</div>' +
            (t.auteurs.length > 0
              ? '<div class="theme-choice-authors">Par ' + escapeHtml(t.auteurs.join(', ')) + '</div>'
              : '') +
          '</div>' +
          '<span class="chevron" aria-hidden="true">›</span>';

        const thumb = btn.querySelector('.theme-thumb');
        function setThumbIcon() {
          thumb.innerHTML = media.getIconSvg(iconKey);
        }
        if (t.image) {
          const img = document.createElement('img');
          img.alt = '';
          thumb.appendChild(img);
          media.attachSmartImage(img, t.image, null, setThumbIcon);
        } else {
          setThumbIcon();
        }

        btn.addEventListener('click', function () {
          selectTheme(t.id, 'impact');
        });
        list.appendChild(btn);
      });

      panel.appendChild(list);
    }

    // 4. Crédit classe (Texte 2)
    if (acc.texte2) {
      const foot = document.createElement('p');
      foot.className = 'footer-credit';
      foot.textContent = acc.texte2;
      panel.appendChild(foot);
    }

    container.appendChild(panel);
  }

  function renderImpact(container, theme) {
    const panel = document.createElement('div');
    panel.className = 'view-panel';
    const iconKey = media.detectThemeIconKey(theme.titre);

    // 1. Visuel du thème (image Nuage ou carte vectorielle de secours)
    const mediaCard = document.createElement('div');
    mediaCard.className = 'media-card';
    function renderMediaFallback() {
      mediaCard.innerHTML =
        '<div class="media-fallback">' +
          '<div class="media-fallback-icon">' + media.getIconSvg(iconKey) + '</div>' +
          '<div>' +
            '<div class="media-fallback-title">' + escapeHtml(theme.titre) + '</div>' +
            '<div class="media-fallback-sub">Chiffres clés et impact environnemental</div>' +
          '</div>' +
        '</div>';
    }
    if (theme.image) {
      const img = document.createElement('img');
      img.alt = theme.titre;
      mediaCard.appendChild(img);
      media.attachSmartImage(img, theme.image, null, renderMediaFallback);
    } else {
      renderMediaFallback();
    }
    panel.appendChild(mediaCard);

    // 2. Repère clé (si détecté)
    if (theme.highlightStat) {
      const hl = document.createElement('div');
      hl.className = 'highlight-box';
      hl.innerHTML =
        '<div class="highlight-icon">' + media.getIconSvg('chart') + '</div>' +
        '<div>' +
          '<div class="highlight-label">Repère clé</div>' +
          '<div class="highlight-value">' + escapeHtml(theme.highlightStat) + '</div>' +
        '</div>';
      panel.appendChild(hl);
    }

    // 3. Bloc Statistiques
    if (theme.statistiques) {
      const statsCard = document.createElement('section');
      statsCard.className = 'card';
      statsCard.innerHTML =
        '<div class="card-kicker">' + media.getIconSvg('chart') + '<span>Chiffres clés</span></div>' +
        '<p class="card-text">' + escapeHtml(theme.statistiques) + '</p>';
      panel.appendChild(statsCard);
    } else {
      const emptyStats = document.createElement('section');
      emptyStats.className = 'empty-card';
      emptyStats.innerHTML = '<h3>Chiffres clés non renseignés</h3><p>Cette section est encore vide dans le tableur de la classe.</p>';
      panel.appendChild(emptyStats);
    }

    // 4. Bloc Impact écologique
    if (theme.impact) {
      const impactCard = document.createElement('section');
      impactCard.className = 'card card-accent';
      impactCard.innerHTML =
        '<div class="card-kicker">' + media.getIconSvg('globe') + '<span>Impact écologique</span></div>' +
        '<p class="card-text">' + escapeHtml(theme.impact) + '</p>';
      panel.appendChild(impactCard);
    } else {
      const emptyImpact = document.createElement('section');
      emptyImpact.className = 'empty-card';
      emptyImpact.innerHTML = '<h3>Impact écologique non renseigné</h3><p>Cette section est encore vide dans le tableur de la classe.</p>';
      panel.appendChild(emptyImpact);
    }

    // 5. Bouton vers les Éco-Gestes de CE thème
    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'btn-primary';
    cta.innerHTML = '<span>Voir les Éco-Gestes de ce thème</span><span aria-hidden="true">→</span>';
    cta.addEventListener('click', function () {
      setScreen('gestes');
    });
    panel.appendChild(cta);

    container.appendChild(panel);
  }

  function renderGestes(container, theme) {
    const panel = document.createElement('div');
    panel.className = 'view-panel';

    // En-tête récapitulatif du thème actif uniquement
    const intro = document.createElement('div');
    intro.className = 'highlight-box';
    intro.innerHTML =
      '<div class="highlight-icon">' + media.getIconSvg('leaf') + '</div>' +
      '<div>' +
        '<div class="highlight-label">Éco-Gestes du thème</div>' +
        '<div class="highlight-value">' +
          (theme.gestes.length > 0
            ? theme.gestes.length + ' geste' + (theme.gestes.length > 1 ? 's' : '') + ' concret' + (theme.gestes.length > 1 ? 's' : '') + ' à adopter'
            : 'Aucun geste renseigné') +
        '</div>' +
      '</div>';
    panel.appendChild(intro);

    if (theme.gestes.length > 0) {
      theme.gestes.forEach(function (gesteText, idx) {
        const card = document.createElement('article');
        card.className = 'geste-card';
        card.innerHTML =
          '<div class="geste-num">' + (idx + 1) + '</div>' +
          '<p class="card-text">' + escapeHtml(gesteText) + '</p>';
        panel.appendChild(card);
      });
    } else {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      empty.innerHTML =
        '<h3>Aucun éco-geste renseigné</h3>' +
        '<p>Les colonnes Eco-Gestes 1 à 3 sont encore vides pour ce groupe.</p>';
      panel.appendChild(empty);
    }

    // Boutons rapides
    const row = document.createElement('div');
    row.className = 'action-row';
    row.innerHTML =
      '<button type="button" class="btn-secondary" id="btn-go-impact">← Chiffres &amp; Impact</button>' +
      '<button type="button" class="btn-solid-sm" id="btn-change-theme">Changer de thème</button>';
    row.querySelector('#btn-go-impact').addEventListener('click', function () { setScreen('impact'); });
    row.querySelector('#btn-change-theme').addEventListener('click', function () { setScreen('home'); });
    panel.appendChild(row);

    container.appendChild(panel);
  }

  function renderSources(container) {
    const panel = document.createElement('div');
    panel.className = 'view-panel';

    const header = document.createElement('div');
    header.className = 'section-header';
    header.innerHTML =
      '<span class="section-kicker">Sources documentaires</span>' +
      '<span class="section-count">' + state.model.sources.length + ' ressource' + (state.model.sources.length > 1 ? 's' : '') + '</span>';
    panel.appendChild(header);

    if (state.model.sources.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      empty.innerHTML = '<h3>Aucune source renseignée</h3><p>L’onglet « Sources documentaires » est vide.</p>';
      panel.appendChild(empty);
    } else {
      state.model.sources.forEach(function (src) {
        const card = document.createElement('article');
        card.className = 'source-card';
        const safeUrl = sanitizeExternalUrl(src.lien);
        const initials = (src.titre || 'SR').slice(0, 2).toUpperCase();

        card.innerHTML =
          '<div class="source-top">' +
            '<div class="source-logo"></div>' +
            '<div>' +
              '<h3 class="source-title">' + escapeHtml(src.titre) + '</h3>' +
              (src.texte ? '<p class="card-meta">' + escapeHtml(src.texte) + '</p>' : '') +
            '</div>' +
          '</div>' +
          (safeUrl
            ? '<a class="source-link-btn" href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer">' +
                '<span>Consulter la ressource</span>' + media.getIconSvg('external') +
              '</a>'
            : '');

        const logoSlot = card.querySelector('.source-logo');
        function setInitials() {
          logoSlot.textContent = initials;
        }
        if (src.illustration) {
          const img = document.createElement('img');
          img.alt = '';
          logoSlot.appendChild(img);
          media.attachSmartImage(img, src.illustration, null, setInitials);
        } else {
          setInitials();
        }

        panel.appendChild(card);
      });
    }

    container.appendChild(panel);
  }

  function renderBottomNav() {
    const nav = document.getElementById('bottom-nav');
    const hasTheme = state.activeThemeId !== null;

    if (!hasTheme) {
      nav.className = 'bottom-nav cols-2';
      const items = [
        { id: 'home', label: 'Accueil & Thèmes', icon: 'home' },
        { id: 'sources', label: 'Sources', icon: 'book' }
      ];
      nav.innerHTML = items.map(function (it) {
        const active = state.screen === it.id ? ' active' : '';
        return '<button type="button" class="nav-btn' + active + '" data-screen="' + it.id + '">' +
          media.getIconSvg(it.icon) + '<span>' + it.label + '</span></button>';
      }).join('');
    } else {
      nav.className = 'bottom-nav cols-4';
      const items = [
        { id: 'home', label: 'Accueil', icon: 'home' },
        { id: 'impact', label: 'Chiffres', icon: 'chart' },
        { id: 'gestes', label: 'Éco-Gestes', icon: 'leaf' },
        { id: 'sources', label: 'Sources', icon: 'book' }
      ];
      nav.innerHTML = items.map(function (it) {
        const active = state.screen === it.id ? ' active' : '';
        return '<button type="button" class="nav-btn' + active + '" data-screen="' + it.id + '">' +
          media.getIconSvg(it.icon) + '<span>' + it.label + '</span></button>';
      }).join('');
    }

    nav.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setScreen(btn.getAttribute('data-screen'));
      });
    });
  }

  function render() {
    const main = document.getElementById('app-main');
    main.innerHTML = '';

    renderThemeBanner();
    const theme = getActiveTheme();

    if (state.screen === 'home') {
      renderHome(main);
    } else if (state.screen === 'impact' && theme) {
      renderImpact(main, theme);
    } else if (state.screen === 'gestes' && theme) {
      renderGestes(main, theme);
    } else {
      renderSources(main);
    }

    renderBottomNav();
    main.scrollTop = 0;
  }

  function renderClassPicker(classes) {
    const main = document.getElementById('app-main');
    document.getElementById('theme-banner').classList.add('hidden');
    document.getElementById('bottom-nav').innerHTML = '';

    main.innerHTML =
      '<div class="view-panel">' +
        '<section class="hero-card"><div class="hero-content">' +
          '<span class="hero-pill">🌱 Technologie • Collège</span>' +
          '<h1 class="hero-title">Éco-Gestes Numériques</h1>' +
          '<p class="hero-subtitle">Sélectionne ta classe pour consulter la synthèse.</p>' +
        '</div></section>' +
        '<div class="theme-list" id="class-picker-list"></div>' +
      '</div>';

    const list = main.querySelector('#class-picker-list');
    classes.forEach(function (cls) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-choice-card';
      btn.innerHTML =
        '<div class="theme-thumb">' + media.getIconSvg('leaf') + '</div>' +
        '<div class="theme-choice-body">' +
          '<div class="theme-choice-title">' + escapeHtml(cls.label || cls.id) + '</div>' +
          '<div class="theme-choice-authors">Ouvrir la synthèse de la classe</div>' +
        '</div>' +
        '<span class="chevron">›</span>';
      btn.addEventListener('click', function () {
        const url = new URL(window.location.href);
        url.searchParams.set('classe', cls.id);
        window.location.href = url.toString();
      });
      list.appendChild(btn);
    });
  }

  function renderError(title, message, showProfShortcut) {
    const main = document.getElementById('app-main');
    document.getElementById('theme-banner').classList.add('hidden');
    main.innerHTML =
      '<div class="empty-card">' +
        '<h3>' + escapeHtml(title) + '</h3>' +
        '<p>' + escapeHtml(message) + '</p>' +
        (showProfShortcut
          ? '<a href="prof.html" class="btn-solid-sm" style="text-decoration:none; margin-top:8px;">Ouvrir l’Espace Enseignant (prof.html)</a>'
          : '') +
      '</div>';
  }

  // Balayage tactile (swipe gauche / droite) entre les écrans d'un thème
  function initTouchSwipe() {
    const main = document.getElementById('app-main');
    let startX = 0;
    let startY = 0;

    main.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });

    main.addEventListener('touchend', function (e) {
      if (state.activeThemeId === null || !e.changedTouches || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

      const order = ['impact', 'gestes', 'sources'];
      const curIdx = order.indexOf(state.screen);
      if (curIdx === -1) return;

      if (dx < 0 && curIdx < order.length - 1) {
        setScreen(order[curIdx + 1]);
      } else if (dx > 0 && curIdx > 0) {
        setScreen(order[curIdx - 1]);
      }
    }, { passive: true });
  }

  async function loadOdsFromUrl(url, label) {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error('HTTP ' + resp.status);
    }
    const buffer = await resp.arrayBuffer();
    const sheets = await EcoApp.odsParser.parseOdsArrayBuffer(buffer);
    return EcoApp.dataModel.buildDataModel(sheets, label);
  }

  async function bootstrap() {
    initTouchSwipe();
    const params = getQueryParams();

    // 1. Mode aperçu local depuis prof.html
    if (params.get('preview') === 'local') {
      const saved = sessionStorage.getItem('ecogestes_local_preview');
      if (saved) {
        state.model = JSON.parse(saved);
        state.isLocalPreview = true;
        state.classId = state.model.sourceName || 'Aperçu';
        const strip = document.getElementById('preview-strip');
        strip.style.display = 'flex';
        document.getElementById('preview-strip-label').textContent = 'Aperçu local : ' + state.classId;
        applyInitialTheme(params.get('theme'));
        render();
        return;
      }
    }

    // 2. Lecture de classes/classes.json (si disponible)
    let classes = [];
    try {
      const resp = await fetch('classes/classes.json');
      if (resp.ok) {
        classes = await resp.json();
        state.classesList = classes;
      }
    } catch (_) {
      // Silencieux en file:// ou si classes.json est absent
    }

    let classParam = (params.get('classe') || '').trim();

    if (!classParam) {
      if (classes.length === 1) {
        classParam = classes[0].id;
      } else if (classes.length > 1) {
        renderClassPicker(classes);
        return;
      } else {
        classParam = '4eme2';
      }
    }

    state.classId = classParam;
    const entry = classes.find(function (c) { return c.id === classParam; });
    const fileName = entry && entry.file ? entry.file : classParam + '.ods';
    const odsUrl = 'classes/' + encodeURIComponent(fileName);

    try {
      state.model = await loadOdsFromUrl(odsUrl, fileName);
      document.title = (state.model.accueil.titre || 'Éco-Gestes Numériques').split('\n')[0];
      applyInitialTheme(params.get('theme'));
      render();
    } catch (odsErr) {
      // Secours démo 4eme2 si le fichier .ods n'est pas encore copié dans classes/
      if (classParam === '4eme2') {
        try {
          const demoResp = await fetch('classes/demo-4eme2.json');
          if (demoResp.ok) {
            state.model = await demoResp.json();
            applyInitialTheme(params.get('theme'));
            render();
            return;
          }
        } catch (_) {
          // Passe au message d'erreur explicite
        }
      }

      const isFileProto = window.location.protocol === 'file:';
      const hint = isFileProto
        ? 'En ouverture directe depuis un dossier local, utilise l’Espace Enseignant (prof.html) pour glisser-déposer ton fichier .ods et lancer l’aperçu mobile. Une fois publié sur GitHub Pages, ce lien chargera automatiquement classes/' + fileName + '.'
        : 'Impossible de charger le tableur « classes/' + fileName + ' ». Vérifie que le fichier est bien présent dans le dossier classes/ de ton dépôt GitHub.';
      renderError('Tableur de classe introuvable', hint, isFileProto);
    }
  }

  function applyInitialTheme(themeParam) {
    if (!themeParam || !state.model) return;
    const clean = EcoApp.dataModel.slugify(themeParam);
    const match = state.model.themes.find(function (t, idx) {
      return t.slug === clean || String(idx + 1) === themeParam;
    });
    if (match) {
      state.activeThemeId = match.id;
      state.screen = 'impact';
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
