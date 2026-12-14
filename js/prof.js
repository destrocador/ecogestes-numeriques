/**
 * Logique du Mode Prof intégré dans index.html :
 * - Glisser-déposer d'un fichier .ods (téléchargé depuis Nuage, 1 ligne par groupe)
 * - Audit qualité + test en direct des URLs d'images Nuage/Web
 * - Aperçu mobile Élève instantané sur la même page (sans 2e fichier HTML)
 * - Publication directe sur GitHub en 1 clic (API GitHub + jeton stocké uniquement en local)
 * - Génération de liens multi-classes et QR codes scannables (Projection / PNG / SVG)
 */
(function (global) {
  'use strict';

  const EcoApp = (global.EcoApp = global.EcoApp || {});
  const LS_BASE_URL_KEY = 'ecogestes_github_pages_base_url';
  const LS_GH_CFG_KEY = 'ecogestes_github_publish_cfg';

  let currentModel = null;
  let currentFileBuffer = null;
  let knownClasses = [];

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

  function sanitizeClassId(raw) {
    const clean = String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '')
      .toLowerCase();
    return clean || '4eme2';
  }

  function prettifyClassLabel(classId) {
    return String(classId || '')
      .replace(/(\d)eme/i, '$1ème')
      .trim();
  }

  function parseGitHubPagesUrl(urlStr) {
    const match = String(urlStr || '').match(/^https?:\/\/([a-z0-9-]+)\.github\.io(?:\/([^/?#]+))?/i);
    if (!match) return null;
    const owner = match[1];
    const repo = match[2] || (owner + '.github.io');
    return { owner: owner, repo: repo };
  }

  function getDefaultBaseUrl() {
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      return window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '/');
    }
    return localStorage.getItem(LS_BASE_URL_KEY) || 'https://ton-pseudo.github.io/ecogestes-numeriques/';
  }

  function loadGitHubConfig() {
    try {
      const fromSession = sessionStorage.getItem(LS_GH_CFG_KEY);
      if (fromSession) {
        const parsed = JSON.parse(fromSession);
        parsed.remember = false;
        return parsed;
      }
      const fromLocal = localStorage.getItem(LS_GH_CFG_KEY);
      if (fromLocal) {
        const parsed = JSON.parse(fromLocal);
        parsed.remember = true;
        return parsed;
      }
      return {};
    } catch (_) {
      return {};
    }
  }

  function saveGitHubConfig(cfg, rememberOnDevice) {
    const payload = JSON.stringify({
      owner: cfg.owner,
      repo: cfg.repo,
      branch: cfg.branch || 'main',
      token: cfg.token
    });
    if (rememberOnDevice) {
      sessionStorage.removeItem(LS_GH_CFG_KEY);
      localStorage.setItem(LS_GH_CFG_KEY, payload);
    } else {
      localStorage.removeItem(LS_GH_CFG_KEY);
      sessionStorage.setItem(LS_GH_CFG_KEY, payload);
    }
  }

  function clearGitHubConfig() {
    sessionStorage.removeItem(LS_GH_CFG_KEY);
    localStorage.removeItem(LS_GH_CFG_KEY);
  }

  function syncGitHubInputsFromConfig() {
    const cfg = loadGitHubConfig();
    const detected = parseGitHubPagesUrl(document.getElementById('base-url-input').value.trim());

    const ownerEl = document.getElementById('gh-owner-input');
    const repoEl = document.getElementById('gh-repo-input');
    const branchEl = document.getElementById('gh-branch-input');
    const tokenEl = document.getElementById('gh-token-input');
    const rememberEl = document.getElementById('gh-remember-checkbox');

    ownerEl.value = cfg.owner || (detected ? detected.owner : '');
    repoEl.value = cfg.repo || (detected ? detected.repo : '');
    branchEl.value = cfg.branch || 'main';
    tokenEl.value = cfg.token || '';
    if (rememberEl) rememberEl.checked = Boolean(cfg.remember);

    updatePublishUiState();
  }

  function isGitHubConfigured() {
    const cfg = loadGitHubConfig();
    return Boolean(cfg.owner && cfg.repo && cfg.token);
  }

  function updatePublishUiState() {
    const badge = document.getElementById('gh-token-badge');
    const btn = document.getElementById('btn-publish-github');
    const label = document.getElementById('btn-publish-label');
    const configured = isGitHubConfigured();
    const classId = sanitizeClassId(document.getElementById('class-id-input').value);

    if (configured) {
      badge.className = 'badge-ok';
      badge.textContent = 'Connecté';
    } else {
      badge.className = 'badge-warn';
      badge.textContent = 'Non connecté';
    }

    if (!currentFileBuffer) {
      btn.disabled = true;
      label.textContent = 'Charge d’abord un fichier .ods à gauche';
    } else if (!configured) {
      btn.disabled = false;
      label.textContent = 'Configurer GitHub pour publier classes/' + classId + '.ods';
    } else {
      btn.disabled = false;
      label.textContent = 'Publier classes/' + classId + '.ods sur GitHub';
    }
  }

  function showPublishStatus(message, type) {
    const box = document.getElementById('publish-status');
    box.style.display = 'block';
    box.className = 'publish-status ' + (type === 'error' ? 'error' : 'info');
    box.textContent = message;
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  }

  function utf8ToBase64(text) {
    const bytes = new TextEncoder().encode(text);
    return arrayBufferToBase64(bytes.buffer);
  }

  async function githubApiRequest(path, token, options) {
    const opts = options || {};
    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (opts.body) {
      headers['Content-Type'] = 'application/json';
    }
    return fetch('https://api.github.com' + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
  }

  async function publishCurrentOdsToGitHub() {
    if (!currentFileBuffer) return;

    const cfg = loadGitHubConfig();
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      document.getElementById('gh-config-details').open = true;
      showPublishStatus('Renseigne d’abord ton pseudo GitHub, le nom du dépôt et ton jeton personnel ci-dessous.', 'error');
      return;
    }

    const classId = sanitizeClassId(document.getElementById('class-id-input').value);
    const classFile = classId + '.ods';
    const classLabel = document.getElementById('qr-title-input').value.trim() ||
      (prettifyClassLabel(classId) + ' — Éco-Gestes Numériques');
    const branch = cfg.branch || 'main';
    const btn = document.getElementById('btn-publish-github');

    btn.disabled = true;

    try {
      // 1. Vérifier si classes/<id>.ods existe déjà pour récupérer son SHA
      showPublishStatus('1/2 — Envoi de classes/' + classFile + ' vers GitHub…', 'info');
      const odsPath = '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) +
        '/contents/classes/' + encodeURIComponent(classFile);

      let existingOdsSha = null;
      const checkOdsResp = await githubApiRequest(odsPath + '?ref=' + encodeURIComponent(branch), cfg.token);
      if (checkOdsResp.ok) {
        const info = await checkOdsResp.json();
        existingOdsSha = info.sha || null;
      } else if (checkOdsResp.status !== 404) {
        const errData = await checkOdsResp.json().catch(function () { return {}; });
        throw new Error('GitHub (' + checkOdsResp.status + ') : ' + (errData.message || 'accès refusé'));
      }

      // 2. Upload (PUT) du fichier .ods en Base64
      const odsPutBody = {
        message: 'Publication tableur classe ' + classId,
        content: arrayBufferToBase64(currentFileBuffer),
        branch: branch
      };
      if (existingOdsSha) odsPutBody.sha = existingOdsSha;

      const putOdsResp = await githubApiRequest(odsPath, cfg.token, { method: 'PUT', body: odsPutBody });
      if (!putOdsResp.ok) {
        const errData = await putOdsResp.json().catch(function () { return {}; });
        throw new Error('Échec de l’envoi du .ods (' + putOdsResp.status + ') : ' + (errData.message || 'vérifie les droits Contents: Read & write du jeton'));
      }

      // 3. Mise à jour automatique de classes/classes.json
      showPublishStatus('2/2 — Mise à jour de classes/classes.json…', 'info');
      const indexPath = '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) +
        '/contents/classes/classes.json';

      let list = [];
      let indexSha = null;
      const getIndexResp = await githubApiRequest(indexPath + '?ref=' + encodeURIComponent(branch), cfg.token);
      if (getIndexResp.ok) {
        const idxInfo = await getIndexResp.json();
        indexSha = idxInfo.sha || null;
        if (idxInfo.content) {
          const decoded = atob(idxInfo.content.replace(/\n/g, ''));
          const bytes = Uint8Array.from(decoded, function (c) { return c.charCodeAt(0); });
          list = JSON.parse(new TextDecoder('utf-8').decode(bytes));
        }
      }

      if (!Array.isArray(list)) list = [];
      const existingIdx = list.findIndex(function (c) { return c.id === classId; });
      const activePalette = EcoApp.theme ? EcoApp.theme.getCurrent() : 'emerald';
      const newEntry = { id: classId, label: classLabel, file: classFile, palette: activePalette };
      if (existingIdx >= 0) {
        list[existingIdx] = newEntry;
      } else {
        list.push(newEntry);
      }

      const indexPutBody = {
        message: 'Mise à jour de la liste des classes (' + classId + ')',
        content: utf8ToBase64(JSON.stringify(list, null, 2) + '\n'),
        branch: branch
      };
      if (indexSha) indexPutBody.sha = indexSha;

      const putIndexResp = await githubApiRequest(indexPath, cfg.token, { method: 'PUT', body: indexPutBody });
      if (!putIndexResp.ok) {
        const errData = await putIndexResp.json().catch(function () { return {}; });
        throw new Error('Le .ods est publié, mais classes.json n’a pas pu être mis à jour (' + putIndexResp.status + ') : ' + (errData.message || ''));
      }

      knownClasses = list;
      populateKnownClassesSelect(list, classId);

      // Met à jour l'URL de base GitHub Pages si elle contenait encore l'exemple
      const baseEl = document.getElementById('base-url-input');
      if (baseEl.value.indexOf('ton-pseudo') !== -1) {
        const autoUrl = cfg.repo.toLowerCase() === (cfg.owner + '.github.io').toLowerCase()
          ? 'https://' + cfg.owner + '.github.io/'
          : 'https://' + cfg.owner + '.github.io/' + cfg.repo + '/';
        baseEl.value = autoUrl;
      }
      updateQrSection();

      showPublishStatus(
        '✓ Classe « ' + classId + ' » publiée sur GitHub ! Elle sera accessible aux élèves d’ici ~1 minute via le lien et le QR code ci-dessous.',
        'info'
      );
    } catch (err) {
      showPublishStatus(err.message || 'Erreur lors de la publication sur GitHub.', 'error');
    } finally {
      updatePublishUiState();
    }
  }

  function buildStudentUrl() {
    let base = document.getElementById('base-url-input').value.trim();
    if (!base) base = 'https://ton-pseudo.github.io/ecogestes-numeriques/';
    base = base.split('?')[0].replace(/index\.html$/i, '');
    if (!base.endsWith('/')) base += '/';

    const classId = sanitizeClassId(document.getElementById('class-id-input').value);
    const activePalette = EcoApp.theme ? EcoApp.theme.getCurrent() : 'emerald';
    const palSuffix = activePalette && activePalette !== 'emerald'
      ? '&palette=' + encodeURIComponent(activePalette)
      : '';
    return base + '?classe=' + encodeURIComponent(classId) + palSuffix;
  }

  function updateQrSection() {
    const baseInput = document.getElementById('base-url-input').value.trim();
    if (baseInput && window.location.protocol === 'file:') {
      localStorage.setItem(LS_BASE_URL_KEY, baseInput);
    }

    const classId = sanitizeClassId(document.getElementById('class-id-input').value);
    const activePalette = EcoApp.theme ? EcoApp.theme.getCurrent() : 'emerald';
    const palCfg = EcoApp.theme ? EcoApp.theme.getConfig() : { qrDark: '#0f291e', themeColor: '#065f46' };
    const title = document.getElementById('qr-title-input').value.trim() ||
      ('Éco-Gestes Numériques — ' + prettifyClassLabel(classId));
    const url = buildStudentUrl();

    document.getElementById('generated-url').textContent = url;
    document.getElementById('qr-caption').textContent = title;
    document.getElementById('help-filename').textContent = 'classes/' + classId + '.ods';
    document.getElementById('help-json-snippet').textContent = JSON.stringify(
      { id: classId, label: prettifyClassLabel(classId) + ' — Éco-Gestes Numériques', file: classId + '.ods', palette: activePalette },
      null,
      2
    );

    const svgBox = document.getElementById('qr-svg-box');
    try {
      svgBox.innerHTML = EcoApp.qrcode.renderSvg(url, { margin: 4, dark: palCfg.qrDark });
    } catch (err) {
      svgBox.innerHTML = '<div class="badge-err">' + escapeHtml(err.message) + '</div>';
    }

    updatePublishUiState();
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
          model.themes.length + ' groupes/thèmes (' + completeCount + ' complets, ' + partialCount + ' partiels) • ' +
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

    const ignoredText = model.ignoredSheets.length > 0
      ? ' • Ignoré : ' + model.ignoredSheets.join(', ')
      : '';
    document.getElementById('audit-extra').textContent =
      'Onglets lus : ' + model.sheetsDetected.join(', ') + ignoredText;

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

      currentFileBuffer = buffer;
      titleEl.textContent = '✓ Fichier chargé : ' + file.name;
      hintEl.textContent = 'Dépose un autre fichier .ods pour changer de classe.';

      const suggestedId = inferClassIdFromFilename(file.name);
      document.getElementById('class-id-input').value = suggestedId;
      document.getElementById('qr-title-input').value = 'Éco-Gestes Numériques — ' + prettifyClassLabel(suggestedId);
      document.getElementById('publish-status').style.display = 'none';
      updateQrSection();

      await renderAudit(model);
    } catch (err) {
      currentFileBuffer = null;
      updatePublishUiState();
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

  function populateKnownClassesSelect(list, selectedId) {
    const group = document.getElementById('known-classes-group');
    const select = document.getElementById('known-classes-select');
    if (!Array.isArray(list) || list.length === 0) {
      group.style.display = 'none';
      return;
    }
    group.style.display = 'flex';
    select.innerHTML = list.map(function (cls) {
      const sel = cls.id === selectedId ? ' selected' : '';
      return '<option value="' + escapeHtml(cls.id) + '"' + sel + '>' +
        escapeHtml(cls.label || cls.id) + ' (' + escapeHtml(cls.file || cls.id + '.ods') + ')</option>';
    }).join('');
  }

  async function loadKnownClasses() {
    try {
      const resp = await fetch('classes/classes.json');
      if (!resp.ok) return;
      const list = await resp.json();
      if (!Array.isArray(list) || list.length === 0) return;
      knownClasses = list;
      populateKnownClassesSelect(list, document.getElementById('class-id-input').value.trim());
    } catch (_) {
      // Silencieux en file://
    }
  }

  function init() {
    document.getElementById('base-url-input').value = getDefaultBaseUrl();
    syncGitHubInputsFromConfig();
    updateQrSection();
    loadKnownClasses();

    // Sélecteur des classes déjà publiées
    document.getElementById('known-classes-select').addEventListener('change', function () {
      const val = this.value;
      const chosen = knownClasses.find(function (c) { return c.id === val; });
      if (!chosen) return;
      document.getElementById('class-id-input').value = chosen.id;
      document.getElementById('qr-title-input').value = chosen.label || ('Éco-Gestes Numériques — ' + prettifyClassLabel(chosen.id));
      if (chosen.palette && EcoApp.theme) {
        EcoApp.theme.apply(chosen.palette, false);
      }
      updateQrSection();
    });

    // Sélecteur des 3 thèmes de couleurs (Mode Prof)
    document.querySelectorAll('#prof-palette-picker [data-palette-option]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const key = btn.getAttribute('data-palette-option');
        if (EcoApp.theme) {
          EcoApp.theme.apply(key, true);
        }
        updateQrSection();
      });
    });

    // Drag & drop + input fichier .ods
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

    // Aperçu élève instantané sur la même page
    document.getElementById('btn-preview-student').addEventListener('click', function () {
      if (!currentModel) return;
      if (EcoApp.studentApp && typeof EcoApp.studentApp.previewLocalModel === 'function') {
        EcoApp.studentApp.previewLocalModel(currentModel);
      }
    });

    document.getElementById('btn-recheck-images').addEventListener('click', function () {
      if (currentModel) checkAllImages(currentModel);
    });

    // Enregistrement / effacement config GitHub
    document.getElementById('btn-save-gh').addEventListener('click', function () {
      const owner = document.getElementById('gh-owner-input').value.trim();
      const repo = document.getElementById('gh-repo-input').value.trim();
      const branch = document.getElementById('gh-branch-input').value.trim() || 'main';
      const token = document.getElementById('gh-token-input').value.trim();
      const remember = Boolean(document.getElementById('gh-remember-checkbox') && document.getElementById('gh-remember-checkbox').checked);
      if (!owner || !repo || !token) {
        showPublishStatus('Merci de remplir Pseudo GitHub, Nom du dépôt et Jeton personnel.', 'error');
        return;
      }
      saveGitHubConfig({ owner: owner, repo: repo, branch: branch, token: token }, remember);
      updatePublishUiState();
      document.getElementById('gh-config-details').open = false;
      showPublishStatus(
        remember
          ? '✓ Connexion GitHub mémorisée sur cet ordinateur personnel.'
          : '✓ Connexion GitHub active pour cette session uniquement (effacée à la fermeture du navigateur).',
        'info'
      );
    });

    document.getElementById('btn-clear-gh').addEventListener('click', function () {
      clearGitHubConfig();
      document.getElementById('gh-token-input').value = '';
      if (document.getElementById('gh-remember-checkbox')) {
        document.getElementById('gh-remember-checkbox').checked = false;
      }
      updatePublishUiState();
      showPublishStatus('Jeton GitHub effacé de ce navigateur.', 'info');
    });

    // Publication 1 clic sur GitHub
    document.getElementById('btn-publish-github').addEventListener('click', publishCurrentOdsToGitHub);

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
      const palCfg = EcoApp.theme ? EcoApp.theme.getConfig() : { qrDark: '#0f291e' };
      document.getElementById('modal-qr-title').textContent = title;
      document.getElementById('modal-qr-url').textContent = url;
      document.getElementById('modal-qr-svg').innerHTML = EcoApp.qrcode.renderSvg(url, { margin: 4, dark: palCfg.qrDark });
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
      const classId = sanitizeClassId(document.getElementById('class-id-input').value);
      const title = document.getElementById('qr-title-input').value.trim();
      const palCfg = EcoApp.theme ? EcoApp.theme.getConfig() : { qrDark: '#0f291e', themeColor: '#065f46' };
      const canvas = document.getElementById('qr-export-canvas');
      EcoApp.qrcode.renderToCanvas(canvas, url, {
        size: 720,
        title: title,
        subtitle: 'Scannez pour consulter la synthèse',
        dark: palCfg.qrDark,
        titleColor: palCfg.themeColor
      });
      canvas.toBlob(function (blob) {
        if (blob) downloadBlob(blob, 'QR-' + classId + '.png');
      }, 'image/png');
    });

    // Téléchargement SVG
    document.getElementById('btn-download-svg').addEventListener('click', function () {
      const url = buildStudentUrl();
      const classId = sanitizeClassId(document.getElementById('class-id-input').value);
      const palCfg = EcoApp.theme ? EcoApp.theme.getConfig() : { qrDark: '#0f291e' };
      const svg = EcoApp.qrcode.renderSvg(url, { margin: 4, dark: palCfg.qrDark });
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'QR-' + classId + '.svg');
    });
  }

  EcoApp.profApp = {
    onShow: function () {
      syncGitHubInputsFromConfig();
      updateQrSection();
    }
  };

  document.addEventListener('DOMContentLoaded', init);
})(window);
