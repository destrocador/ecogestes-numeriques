/**
 * Logique de l'Espace Enseignant (prof.html) :
 * - Glisser-déposer d'un fichier .ods (100 % local, fonctionne même en file://)
 * - Audit qualité des 3 onglets et test réel de chargement des URLs d'images (Nuage/Web)
 * - Aperçu mobile élève immédiat via sessionStorage
 * - Génération de liens multi-classes et QR codes scannables (Projection / PNG / SVG)
 */
(function (global) {
  'use strict';

  const EcoApp = (global.EcoApp = global.EcoApp || {});
  const LS_BASE_URL_KEY = 'ecogestes_github_pages_base_url';

  let currentModel = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inferClassIdFromFilename(fileName) {
    const clean = String(fileName || '').replace(/\.ods$/i, '');
    const match = clean.match(/(\d\s*[eè]me\s*[a-z0-9]+)/i);
    if (match) {
      return match[1]
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, '')
        .toLowerCase();
    }
    return EcoApp.dataModel.slugify(clean) || 'ma-classe';
  }

  function prettifyClassLabel(classId) {
    return String(classId || '')
      .replace(/(\d)eme/i, '$1ème')
      .trim();
  }

  function getDefaultBaseUrl() {
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      return window.location.href.replace(/\/[^/]*$/, '/');
    }
    return localStorage.getItem(LS_BASE_URL_KEY) || 'https://ton-pseudo.github.io/ecogestes-numeriques/';
  }

  function buildStudentUrl() {
    let base = document.getElementById('base-url-input').value.trim();
    if (!base) base = 'https://ton-pseudo.github.io/ecogestes-numeriques/';
    if (!base.endsWith('/')) base += '/';

    const classId = document.getElementById('class-id-input').value.trim() || '4eme2';
    return base + '?classe=' + encodeURIComponent(classId);
  }

  function updateQrSection() {
    const baseInput = document.getElementById('base-url-input').value.trim();
    if (baseInput && window.location.protocol === 'file:') {
      localStorage.setItem(LS_BASE_URL_KEY, baseInput);
    }

    const classId = document.getElementById('class-id-input').value.trim() || '4eme2';
    const title = document.getElementById('qr-title-input').value.trim() || ('Éco-Gestes Numériques — ' + prettifyClassLabel(classId));
    const url = buildStudentUrl();

    document.getElementById('generated-url').textContent = url;
    document.getElementById('qr-caption').textContent = title;
    document.getElementById('help-filename').textContent = 'classes/' + classId + '.ods';
    document.getElementById('help-json-snippet').textContent = JSON.stringify(
      { id: classId, label: prettifyClassLabel(classId) + ' — Éco-Gestes Numériques', file: classId + '.ods' },
      null,
      2
    );

    const svgBox = document.getElementById('qr-svg-box');
    try {
      const svg = EcoApp.qrcode.renderSvg(url, { margin: 4 });
      svgBox.innerHTML = svg;
    } catch (err) {
      svgBox.innerHTML = '<div class="badge-err">' + escapeHtml(err.message) + '</div>';
    }
  }

  async function renderAudit(model) {
    currentModel = model;
    const zone = document.getElementById('audit-zone');
    zone.style.display = 'flex';

    const completeCount = model.themes.filter(function (t) {
      return t.statistiques && t.impact && t.gestes.length > 0;
    }).length;
    const partialCount = model.themes.length - completeCount;

    document.getElementById('audit-summary').innerHTML =
      '<div class="highlight-icon">' + EcoApp.media.getIconSvg('leaf') + '</div>' +
      '<div>' +
        '<div class="highlight-label">Fichier analysé : ' + escapeHtml(model.sourceName) + '</div>' +
        '<div class="highlight-value">' +
          model.themes.length + ' thèmes (' + completeCount + ' complets, ' + partialCount + ' partiels) • ' +
          model.sources.length + ' sources' +
        '</div>' +
      '</div>';

    const tbody = document.getElementById('audit-tbody');
    tbody.innerHTML = '';

    model.themes.forEach(function (t, index) {
      const tr = document.createElement('tr');
      const ciOk = Boolean(t.statistiques && t.impact);
      const ciPartial = Boolean(t.statistiques || t.impact);
      const ciBadge = ciOk
        ? '<span class="badge-ok">Complet</span>'
        : ciPartial
          ? '<span class="badge-warn">Partiel</span>'
          : '<span class="badge-err">Vide</span>';

      const gestesBadge = t.gestes.length >= 2
        ? '<span class="badge-ok">' + t.gestes.length + '/3</span>'
        : t.gestes.length === 1
          ? '<span class="badge-warn">1/3</span>'
          : '<span class="badge-err">0/3</span>';

      tr.innerHTML =
        '<td><strong>' + escapeHtml(t.titre) + '</strong></td>' +
        '<td id="img-status-' + index + '">' +
          (t.image ? '<span class="badge-warn">Test…</span>' : '<span class="badge-warn">Vide (secours)</span>') +
        '</td>' +
        '<td>' + ciBadge + '</td>' +
        '<td>' + gestesBadge + '</td>' +
        '<td>' + escapeHtml(t.auteurs.join(', ') || '—') + '</td>';

      tbody.appendChild(tr);
    });

    // Informations complémentaires (onglets détectés + accueil)
    const ignoredText = model.ignoredSheets.length > 0
      ? ' • Ignoré : ' + model.ignoredSheets.join(', ')
      : '';
    document.getElementById('audit-extra').textContent =
      'Onglets lus : ' + model.sheetsDetected.join(', ') + ignoredText;

    // Test réel de chaque URL d'image en parallèle
    await checkAllImages(model);
  }

  async function checkAllImages(model) {
    const probes = model.themes.map(async function (t, index) {
      const cell = document.getElementById('img-status-' + index);
      if (!cell) return;
      if (!t.image) {
        cell.innerHTML = '<span class="badge-warn">Vide (secours)</span>';
        return;
      }
      cell.innerHTML = '<span class="badge-warn">Test…</span>';
      const result = await EcoApp.media.probeImageUrl(t.image);
      if (result.status === 'ok') {
        cell.innerHTML = '<span class="badge-ok" title="' + escapeHtml(result.url) + '">OK</span>';
      } else {
        cell.innerHTML = '<span class="badge-err" title="' + escapeHtml(t.image) + '">Lien cassé (secours)</span>';
      }
    });
    await Promise.all(probes);
  }

  async function handleOdsFile(file) {
    if (!file) return;
    const titleEl = document.getElementById('dropzone-title');
    const hintEl = document.getElementById('dropzone-hint');
    titleEl.textContent = 'Lecture de ' + file.name + '…';
    hintEl.textContent = 'Analyse du tableur OpenDocument (.ods)';

    try {
      const buffer = await file.arrayBuffer();
      const sheets = await EcoApp.odsParser.parseOdsArrayBuffer(buffer);
      const model = EcoApp.dataModel.buildDataModel(sheets, file.name);

      titleEl.textContent = '✓ Fichier chargé : ' + file.name;
      hintEl.textContent = 'Dépose un autre fichier .ods pour remplacer cet aperçu.';

      // Pré-remplit l'identifiant de classe suggéré pour le QR code
      const suggestedId = inferClassIdFromFilename(file.name);
      document.getElementById('class-id-input').value = suggestedId;
      document.getElementById('qr-title-input').value = 'Éco-Gestes Numériques — ' + prettifyClassLabel(suggestedId);
      updateQrSection();

      await renderAudit(model);
    } catch (err) {
      titleEl.textContent = 'Erreur de lecture du fichier .ods';
      hintEl.textContent = err.message || 'Vérifie qu’il s’agit bien d’un fichier .ods valide.';
    }
  }

  function flashButtonText(btn, temporaryText) {
    const old = btn.textContent;
    btn.textContent = temporaryText;
    setTimeout(function () { btn.textContent = old; }, 1600);
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function loadKnownClasses() {
    try {
      const resp = await fetch('classes/classes.json');
      if (!resp.ok) return;
      const list = await resp.json();
      if (!Array.isArray(list) || list.length === 0) return;

      const group = document.getElementById('known-classes-group');
      const select = document.getElementById('known-classes-select');
      group.style.display = 'flex';

      select.innerHTML = list.map(function (cls) {
        return '<option value="' + escapeHtml(cls.id) + '">' + escapeHtml(cls.label || cls.id) + ' (' + escapeHtml(cls.file || cls.id + '.ods') + ')</option>';
      }).join('');

      select.addEventListener('change', function () {
        const chosen = list.find(function (c) { return c.id === select.value; });
        if (!chosen) return;
        document.getElementById('class-id-input').value = chosen.id;
        document.getElementById('qr-title-input').value = chosen.label || ('Éco-Gestes Numériques — ' + prettifyClassLabel(chosen.id));
        updateQrSection();
      });
    } catch (_) {
      // Silencieux en file://
    }
  }

  function init() {
    document.getElementById('base-url-input').value = getDefaultBaseUrl();
    updateQrSection();
    loadKnownClasses();

    // Drag & drop + input fichier
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('ods-input');

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        handleOdsFile(fileInput.files[0]);
      }
    });

    dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', function () {
      dropzone.classList.remove('dragover');
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleOdsFile(e.dataTransfer.files[0]);
      }
    });

    // Aperçu élève local
    document.getElementById('btn-preview-student').addEventListener('click', function () {
      if (!currentModel) return;
      sessionStorage.setItem('ecogestes_local_preview', JSON.stringify(currentModel));
      window.open('index.html?preview=local', '_blank');
    });

    document.getElementById('btn-recheck-images').addEventListener('click', function () {
      if (currentModel) checkAllImages(currentModel);
    });

    // Mise à jour temps réel du QR code
    ['base-url-input', 'class-id-input', 'qr-title-input'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', updateQrSection);
    });

    // Copier le lien
    document.getElementById('btn-copy-link').addEventListener('click', function () {
      const btn = this;
      const url = buildStudentUrl();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          flashButtonText(btn, 'Lien copié ✓');
        });
      } else {
        window.prompt('Copie ce lien :', url);
      }
    });

    // Projection plein écran
    const modal = document.getElementById('qr-modal');
    document.getElementById('btn-project-qr').addEventListener('click', function () {
      const url = buildStudentUrl();
      const title = document.getElementById('qr-title-input').value.trim();
      document.getElementById('modal-qr-title').textContent = title;
      document.getElementById('modal-qr-url').textContent = url;
      document.getElementById('modal-qr-svg').innerHTML = EcoApp.qrcode.renderSvg(url, { margin: 4 });
      modal.classList.remove('hidden');
    });

    function closeModal() {
      modal.classList.add('hidden');
    }
    document.getElementById('btn-close-modal').addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeModal();
    });

    // Téléchargement PNG
    document.getElementById('btn-download-png').addEventListener('click', function () {
      const url = buildStudentUrl();
      const classId = document.getElementById('class-id-input').value.trim() || 'classe';
      const title = document.getElementById('qr-title-input').value.trim();
      const canvas = document.getElementById('qr-export-canvas');
      EcoApp.qrcode.renderToCanvas(canvas, url, {
        size: 720,
        title: title,
        subtitle: 'Scannez pour consulter la synthèse'
      });
      canvas.toBlob(function (blob) {
        if (blob) downloadBlob(blob, 'QR-' + classId + '.png');
      }, 'image/png');
    });

    // Téléchargement SVG
    document.getElementById('btn-download-svg').addEventListener('click', function () {
      const url = buildStudentUrl();
      const classId = document.getElementById('class-id-input').value.trim() || 'classe';
      const svg = EcoApp.qrcode.renderSvg(url, { margin: 4 });
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'QR-' + classId + '.svg');
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
