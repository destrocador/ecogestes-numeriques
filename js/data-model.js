/**
 * Transformation des onglets bruts du tableur .ods en modèle structuré pour l'application.
 * Tolérant aux accents, majuscules, cellules vides et multiples auteurs sur une même ligne.
 */
(function (global) {
  'use strict';

  const EcoApp = (global.EcoApp = global.EcoApp || {});

  function normalizeKey(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  function slugify(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function parseAuthors(raw) {
    if (!raw) return [];
    return String(raw)
      .split(/[\n,;\/&]+|\s+et\s+/i)
      .map(function (item) {
        return item.replace(/^[-•*\s]+|[-•*\s]+$/g, '').trim();
      })
      .filter(Boolean);
  }

  function findHeaderRowIndex(rows) {
    for (let i = 0; i < Math.min(rows.length, 5); i++) {
      if (rows[i] && rows[i].some(function (cell) { return String(cell || '').trim() !== ''; })) {
        return i;
      }
    }
    return 0;
  }

  function sheetToRecords(sheet) {
    if (!sheet || !sheet.rows || sheet.rows.length < 2) return [];
    const headerIdx = findHeaderRowIndex(sheet.rows);
    const headers = sheet.rows[headerIdx].map(function (h) { return normalizeKey(h); });
    const records = [];

    for (let r = headerIdx + 1; r < sheet.rows.length; r++) {
      const row = sheet.rows[r];
      if (!row || !row.some(function (c) { return String(c || '').trim() !== ''; })) {
        continue;
      }
      const rec = {};
      for (let c = 0; c < headers.length; c++) {
        if (!headers[c]) continue;
        rec[headers[c]] = String(row[c] || '').trim();
      }
      records.push(rec);
    }
    return records;
  }

  function pickField(rec, candidates) {
    for (let i = 0; i < candidates.length; i++) {
      const key = candidates[i];
      if (rec[key]) return rec[key];
    }
    // Recherche partielle tolérante
    const keys = Object.keys(rec);
    for (let i = 0; i < candidates.length; i++) {
      const needle = candidates[i];
      const match = keys.find(function (k) { return k.indexOf(needle) !== -1 && rec[k]; });
      if (match) return rec[match];
    }
    return '';
  }

  function extractGestes(rec) {
    const keys = Object.keys(rec)
      .filter(function (k) { return /^(eco)?geste/.test(k) || /^conseil/.test(k) || /^action/.test(k); })
      .sort(function (a, b) {
        const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
        const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
        return na - nb;
      });

    return keys
      .map(function (k) { return rec[k]; })
      .filter(function (v) { return v && v.trim() !== ''; });
  }

  function extractHighlightStat(statText) {
    if (!statText) return '';
    // Cherche un chiffre marquant (ex. "82% du trafic Internet", "47% des émissions", "949 recherches")
    const pctMatch = statText.match(/(\d+(?:[.,]\d+)?\s*%\s+[^.,;\n]{4,48})/);
    if (pctMatch) {
      return pctMatch[1].trim().replace(/[:;]+$/, '');
    }
    const bigNumMatch = statText.match(/(\d[\d\s.,]*\s*(?:millions?|milliards?|tonnes?|kWh|Wh|kg|km|recherches)[^.,;\n]{0,32})/i);
    if (bigNumMatch) {
      return bigNumMatch[1].trim().replace(/[:;]+$/, '');
    }
    return '';
  }

  function isMetadataSheet(name) {
    const k = normalizeKey(name);
    return k === 'appmetadata' || k === 'metadata' || k.indexOf('metadata') !== -1;
  }

  function buildDataModel(sheets, sourceName) {
    const usableSheets = sheets.filter(function (s) { return !isMetadataSheet(s.name); });

    const accueilSheet =
      usableSheets.find(function (s) {
        const k = normalizeKey(s.name);
        return k.indexOf('accueil') !== -1 || k === 'home';
      }) || usableSheets[0];

    const gestesSheet =
      usableSheets.find(function (s) {
        const k = normalizeKey(s.name);
        return k.indexOf('geste') !== -1 || k.indexOf('theme') !== -1 || k.indexOf('numerique') !== -1;
      }) || usableSheets[1];

    const sourcesSheet =
      usableSheets.find(function (s) {
        const k = normalizeKey(s.name);
        return k.indexOf('source') !== -1 || k.indexOf('ressource') !== -1 || k.indexOf('doc') !== -1;
      }) || usableSheets[2];

    const accueilRec = sheetToRecords(accueilSheet)[0] || {};
    const accueil = {
      titre: pickField(accueilRec, ['titre', 'title']) || 'Les Éco-Gestes du Numérique',
      image: pickField(accueilRec, ['image1', 'image', 'illustration']),
      texte1: pickField(accueilRec, ['texte1', 'soustitre', 'accroche']),
      texte2: pickField(accueilRec, ['texte2', 'classe', 'infos']),
      texte3: pickField(accueilRec, ['texte3', 'description', 'presentation'])
    };

    const themes = sheetToRecords(gestesSheet)
      .map(function (rec, idx) {
        const titre = pickField(rec, ['titre', 'theme', 'nom']);
        const image = pickField(rec, ['image', 'illustration', 'photo', 'visuel']);
        const statistiques = pickField(rec, ['statistiques', 'statistique', 'chiffres', 'chiffrescles']);
        const impact = pickField(rec, ['impactecologique', 'impact', 'pollution', 'explication']);
        const gestes = extractGestes(rec);
        const auteurs = parseAuthors(pickField(rec, ['auteurs', 'auteur', 'groupe', 'eleves']));

        if (!titre && !statistiques && !impact && gestes.length === 0) {
          return null;
        }

        return {
          id: idx,
          slug: slugify(titre || 'theme-' + (idx + 1)),
          titre: titre || 'Thème ' + (idx + 1),
          image: image,
          statistiques: statistiques,
          highlightStat: extractHighlightStat(statistiques),
          impact: impact,
          gestes: gestes,
          auteurs: auteurs
        };
      })
      .filter(Boolean);

    const sources = sheetToRecords(sourcesSheet)
      .map(function (rec) {
        const titre = pickField(rec, ['titre', 'nom', 'source']);
        const illustration = pickField(rec, ['illustration', 'image', 'logo']);
        const texte = pickField(rec, ['texte', 'description']);
        const lien = pickField(rec, ['lien', 'url', 'site']);
        if (!titre && !lien) return null;
        return {
          titre: titre || 'Ressource',
          illustration: illustration,
          texte: texte,
          lien: lien
        };
      })
      .filter(Boolean);

    return {
      sourceName: sourceName || '',
      sheetsDetected: usableSheets.map(function (s) { return s.name; }),
      ignoredSheets: sheets
        .filter(function (s) { return isMetadataSheet(s.name); })
        .map(function (s) { return s.name; }),
      accueil: accueil,
      themes: themes,
      sources: sources
    };
  }

  EcoApp.dataModel = {
    buildDataModel: buildDataModel,
    parseAuthors: parseAuthors,
    slugify: slugify
  };
})(window);
