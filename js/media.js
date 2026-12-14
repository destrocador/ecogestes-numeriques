/**
 * Résolution des URLs d'images (Nuage apps.education.fr, Google Drive, web classique)
 * et génération d'illustrations / icônes SVG thématiques de secours.
 */
(function (global) {
  'use strict';

  const EcoApp = (global.EcoApp = global.EcoApp || {});

  function resolveImageCandidates(rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      return [];
    }

    // 1. Lien de partage Nextcloud / Nuage (apps.education.fr)
    // Ex. https://nuage03.apps.education.fr/index.php/s/F5PLyzrQs4rKw7E
    const nuageMatch = url.match(/^(https?:\/\/[^/]+)\/(?:index\.php\/)?s\/([A-Za-z0-9]+)(?:\/(preview|download))?/i);
    if (nuageMatch) {
      const origin = nuageMatch[1];
      const token = nuageMatch[2];
      const suffix = (nuageMatch[3] || '').toLowerCase();
      const previewUrl = origin + '/index.php/s/' + token + '/preview';
      const downloadUrl = origin + '/index.php/s/' + token + '/download';
      if (suffix === 'download') {
        return [downloadUrl, previewUrl];
      }
      return [previewUrl, downloadUrl];
    }

    // 2. Lien de partage Google Drive (/file/d/ID/view ou ?id=ID)
    const driveFileMatch = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
    const driveOpenMatch = url.match(/drive\.google\.com\/(?:open|uc)\?[^#]*id=([^&#]+)/i);
    const driveId = (driveFileMatch && driveFileMatch[1]) || (driveOpenMatch && driveOpenMatch[1]);
    if (driveId) {
      return [
        'https://drive.google.com/thumbnail?id=' + encodeURIComponent(driveId) + '&sz=w1000',
        'https://lh3.googleusercontent.com/d/' + encodeURIComponent(driveId)
      ];
    }

    // 3. URL directe standard
    return [url];
  }

  function detectThemeIconKey(title) {
    const t = String(title || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    if (/video|stream|film|youtube|tiktok|clip|visio/.test(t)) return 'video';
    if (/mail|courriel|message|boite/.test(t)) return 'mail';
    if (/web|recherch|navigat|internet|google/.test(t)) return 'search';
    if (/jeu|gaming|console/.test(t)) return 'gamepad';
    if (/teletravail|bureau|ordinateur|travail/.test(t)) return 'laptop';
    if (/publicat|reseau|social|partag|post/.test(t)) return 'share';
    if (/appareil|telephone|smartphone|equipement|fabricat/.test(t)) return 'device';
    return 'leaf';
  }

  function getIconSvg(key, className) {
    const cls = className || 'icon-svg';
    const svgs = {
      device: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
      mail: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
      search: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
      share: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg>',
      video: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><polygon points="10 9 15 12 10 15 10 9" fill="currentColor"/></svg>',
      laptop: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="2" y1="20" x2="22" y2="20"/></svg>',
      gamepad: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="4"/><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><circle cx="15.5" cy="11" r="1" fill="currentColor"/><circle cx="17.5" cy="13" r="1" fill="currentColor"/></svg>',
      leaf: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
      home: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>',
      chart: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
      book: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
      globe: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
      external: '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>'
    };
    return svgs[key] || svgs.leaf;
  }

  /**
   * Charge une image en essayant chaque URL candidate puis bascule sur le fallback.
   */
  function attachSmartImage(imgEl, rawUrl, onSuccess, onAllFailed) {
    const candidates = resolveImageCandidates(rawUrl);
    if (candidates.length === 0) {
      if (typeof onAllFailed === 'function') onAllFailed();
      return;
    }

    let idx = 0;
    imgEl.referrerPolicy = 'no-referrer';
    imgEl.loading = 'lazy';

    imgEl.onload = function () {
      if (imgEl.naturalWidth > 0) {
        if (typeof onSuccess === 'function') onSuccess(candidates[idx]);
      } else {
        tryNext();
      }
    };

    imgEl.onerror = function () {
      tryNext();
    };

    function tryNext() {
      idx++;
      if (idx < candidates.length) {
        imgEl.src = candidates[idx];
      } else {
        imgEl.onload = null;
        imgEl.onerror = null;
        if (typeof onAllFailed === 'function') onAllFailed();
      }
    }

    imgEl.src = candidates[0];
  }

  /**
   * Teste en arrière-plan si une URL d'image se charge correctement (utilisé dans prof.html).
   */
  function probeImageUrl(rawUrl) {
    return new Promise(function (resolve) {
      const candidates = resolveImageCandidates(rawUrl);
      if (candidates.length === 0) {
        resolve({ status: 'empty', url: '' });
        return;
      }
      const img = new Image();
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          resolve({ status: 'error', url: candidates[0] });
        }
      }, 7000);

      attachSmartImage(
        img,
        rawUrl,
        function (okUrl) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ status: 'ok', url: okUrl });
          }
        },
        function () {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ status: 'error', url: candidates[0] });
          }
        }
      );
    });
  }

  EcoApp.media = {
    resolveImageCandidates: resolveImageCandidates,
    detectThemeIconKey: detectThemeIconKey,
    getIconSvg: getIconSvg,
    attachSmartImage: attachSmartImage,
    probeImageUrl: probeImageUrl
  };

  // Gestion centralisée des 3 thèmes visuels (Émeraude & Sauge, Océan Sobre, Forêt & Terracotta)
  const LS_PALETTE_KEY = 'ecogestes_palette_choice';
  const PALETTES = {
    emerald: {
      key: 'emerald',
      label: 'Émeraude & Sauge',
      swatch: '#059669',
      themeColor: '#065f46',
      qrDark: '#0f291e'
    },
    ocean: {
      key: 'ocean',
      label: 'Océan Sobre',
      swatch: '#0d9488',
      themeColor: '#0f4c5c',
      qrDark: '#0f222d'
    },
    earth: {
      key: 'earth',
      label: 'Forêt & Terracotta',
      swatch: '#b45309',
      themeColor: '#365314',
      qrDark: '#292018'
    }
  };

  let currentPaletteKey = 'emerald';

  function normalizePaletteKey(key) {
    const clean = String(key || '').trim().toLowerCase();
    return PALETTES[clean] ? clean : 'emerald';
  }

  function applyPalette(key, persistLocal) {
    const validKey = normalizePaletteKey(key);
    currentPaletteKey = validKey;
    document.documentElement.setAttribute('data-palette', validKey);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', PALETTES[validKey].themeColor);
    }

    if (persistLocal) {
      try {
        localStorage.setItem(LS_PALETTE_KEY, validKey);
      } catch (_) {
        // Silencieux si localStorage indisponible
      }
    }

    // Synchronise tous les boutons de thème présents dans la page
    document.querySelectorAll('[data-palette-option]').forEach(function (el) {
      const isMatch = el.getAttribute('data-palette-option') === validKey;
      el.classList.toggle('active', isMatch);
      el.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });

    return validKey;
  }

  function getSavedPalette() {
    try {
      const saved = localStorage.getItem(LS_PALETTE_KEY);
      return saved && PALETTES[saved] ? saved : '';
    } catch (_) {
      return '';
    }
  }

  EcoApp.theme = {
    PALETTES: PALETTES,
    normalizeKey: normalizePaletteKey,
    apply: applyPalette,
    getCurrent: function () { return currentPaletteKey; },
    getConfig: function () { return PALETTES[currentPaletteKey]; },
    getSaved: getSavedPalette
  };
})(window);
