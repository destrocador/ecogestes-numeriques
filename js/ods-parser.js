/**
 * Lecteur de fichiers tableur OpenDocument (.ods) 100 % natif navigateur (zéro dépendance).
 * Décompresse le ZIP (Stored + Deflate natif via DecompressionStream) puis lit content.xml.
 */
(function (global) {
  'use strict';

  const EcoApp = (global.EcoApp = global.EcoApp || {});

  const TABLE_NS = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
  const TEXT_NS = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
  const XLINK_NS = 'http://www.w3.org/1999/xlink';

  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error(
        'Votre navigateur est trop ancien pour décompresser un fichier .ods (DecompressionStream requis).'
      );
    }
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([compressedBytes]).stream().pipeThrough(ds);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }

  async function extractZipEntry(arrayBuffer, targetPath) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    // 1. Recherche de l'End of Central Directory (signature 0x06054b50)
    const minOffset = Math.max(0, bytes.length - 65557);
    let eocdOffset = -1;
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Fichier .ods invalide (signature ZIP introuvable).');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const decoder = new TextDecoder('utf-8');

    // 2. Parcours du Central Directory (signature 0x02014b50)
    let pos = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) {
        break;
      }
      const method = view.getUint16(pos + 10, true);
      const compressedSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localHeaderOffset = view.getUint32(pos + 42, true);

      const entryName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      if (entryName === targetPath) {
        if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
          throw new Error('En-tête local ZIP corrompu pour ' + targetPath);
        }
        const localNameLen = view.getUint16(localHeaderOffset + 26, true);
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const payload = bytes.subarray(dataStart, dataStart + compressedSize);

        if (method === 0) {
          return payload;
        }
        if (method === 8) {
          return await inflateRaw(payload);
        }
        throw new Error('Méthode de compression ZIP non prise en charge : ' + method);
      }

      pos += 46 + nameLen + extraLen + commentLen;
    }

    throw new Error('Le fichier ' + targetPath + ' est introuvable dans cette archive .ods.');
  }

  function extractInlineText(node, links) {
    if (!node) return '';
    if (node.nodeType === 3) {
      return node.nodeValue || '';
    }
    if (node.nodeType !== 1) return '';

    const local = node.localName;
    if (local === 's') {
      const count = parseInt(node.getAttributeNS(TEXT_NS, 'c') || node.getAttribute('text:c') || '1', 10);
      return ' '.repeat(isNaN(count) ? 1 : Math.max(1, count));
    }
    if (local === 'tab') {
      return '\t';
    }
    if (local === 'line-break') {
      return '\n';
    }
    if (local === 'a') {
      const href = node.getAttributeNS(XLINK_NS, 'href') || node.getAttribute('xlink:href');
      if (href) links.push(href.trim());
    }

    let out = '';
    for (let child = node.firstChild; child; child = child.nextSibling) {
      out += extractInlineText(child, links);
    }
    return out;
  }

  function collectParagraphs(node, outParagraphs, links) {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) continue;
      if (child.localName === 'p') {
        outParagraphs.push(extractInlineText(child, links));
      } else if (child.localName === 'list' || child.localName === 'list-item') {
        collectParagraphs(child, outParagraphs, links);
      }
    }
  }

  function extractCellValue(cellEl) {
    const paragraphs = [];
    const links = [];

    collectParagraphs(cellEl, paragraphs, links);

    let text = paragraphs.join('\n').trim();
    if (!text && links.length > 0) {
      return links[0];
    }
    // Si la cellule contient un lien hypertexte cliquable unique dont le texte affiché n'est pas l'URL
    // mais que le lien est clairement une URL web (utile si un élève a renommé un lien dans Calc)
    if (links.length === 1 && /^https?:\/\//i.test(links[0]) && !/https?:\/\//i.test(text) && text.length < 40) {
      // On garde le texte si c'est un vrai titre, sauf si le texte ressemble à "lien" / "image" / "cliquer"
      if (/^(lien|url|image|voir|cliquer|cliquez)$/i.test(text)) {
        return links[0];
      }
    }
    return text;
  }

  function collectTableRows(parentEl, outRows) {
    for (let child = parentEl.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) continue;
      const local = child.localName;
      if (local === 'table-row') {
        outRows.push(child);
      } else if (local === 'table-header-rows' || local === 'table-rows' || local === 'table-row-group') {
        collectTableRows(child, outRows);
      }
    }
  }

  function getAttrInt(el, ns, localName, fallbackName, defaultVal) {
    const raw = el.getAttributeNS(ns, localName) || el.getAttribute(fallbackName);
    if (!raw) return defaultVal;
    const parsed = parseInt(raw, 10);
    return isNaN(parsed) ? defaultVal : parsed;
  }

  function parseContentXml(xmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
      throw new Error('Erreur lors de la lecture du XML interne du tableur .ods.');
    }

    let tables = Array.from(doc.getElementsByTagNameNS(TABLE_NS, 'table'));
    if (tables.length === 0) {
      tables = Array.from(doc.getElementsByTagName('table:table'));
    }

    const sheets = [];

    for (const tableEl of tables) {
      const name =
        tableEl.getAttributeNS(TABLE_NS, 'name') ||
        tableEl.getAttribute('table:name') ||
        'Feuille ' + (sheets.length + 1);

      const rowEls = [];
      collectTableRows(tableEl, rowEls);

      const rows = [];
      let pendingEmptyRows = 0;

      for (const rowEl of rowEls) {
        const rowRepeat = getAttrInt(rowEl, TABLE_NS, 'number-rows-repeated', 'table:number-rows-repeated', 1);
        const rowValues = [];
        let pendingEmptyCols = 0;

        for (let cell = rowEl.firstChild; cell; cell = cell.nextSibling) {
          if (cell.nodeType !== 1) continue;
          if (cell.localName !== 'table-cell' && cell.localName !== 'covered-table-cell') continue;

          const colRepeat = getAttrInt(cell, TABLE_NS, 'number-columns-repeated', 'table:number-columns-repeated', 1);
          const value = cell.localName === 'table-cell' ? extractCellValue(cell) : '';

          if (value === '') {
            pendingEmptyCols += colRepeat;
          } else {
            // Matérialise les colonnes vides intermédiaires (bornées par sécurité)
            const fillEmpty = Math.min(pendingEmptyCols, 100);
            for (let k = 0; k < fillEmpty; k++) rowValues.push('');
            pendingEmptyCols = 0;

            const repeat = Math.min(colRepeat, 50);
            for (let k = 0; k < repeat; k++) rowValues.push(value);
          }
        }

        if (rowValues.length === 0) {
          pendingEmptyRows += rowRepeat;
        } else {
          // Ajoute les lignes vides intermédiaires uniquement si une ligne non vide suit
          const fillRows = Math.min(pendingEmptyRows, 20);
          for (let r = 0; r < fillRows; r++) rows.push([]);
          pendingEmptyRows = 0;

          const safeRepeat = Math.min(rowRepeat, 50);
          for (let r = 0; r < safeRepeat; r++) {
            rows.push(rowValues.slice());
          }
        }
      }

      sheets.push({ name: name.trim(), rows: rows });
    }

    return sheets;
  }

  async function parseOdsArrayBuffer(arrayBuffer) {
    const contentBytes = await extractZipEntry(arrayBuffer, 'content.xml');
    const xmlString = new TextDecoder('utf-8').decode(contentBytes);
    return parseContentXml(xmlString);
  }

  EcoApp.odsParser = {
    parseOdsArrayBuffer: parseOdsArrayBuffer,
    parseContentXml: parseContentXml
  };
})(window);
