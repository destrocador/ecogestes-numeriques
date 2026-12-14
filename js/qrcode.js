/**
 * Générateur de QR Code 100 % autonome (ISO/IEC 18004, Mode Byte UTF-8, ECC Level M, Versions 1 à 10).
 * Produit une matrice binaire exacte, un SVG vectoriel et un export PNG haute définition.
 */
(function (global) {
  'use strict';

  const EcoApp = (global.EcoApp = global.EcoApp || {});

  // Tables GF(256) pour Reed-Solomon (polynôme primitif 0x11d)
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGalois() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecCount - 1; j++) {
        rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      }
      rem[ecCount - 1] = gfMul(gen[ecCount], factor);
    }
    return rem;
  }

  // Paramètres ECC Level M — Versions 1 à 10 (ISO/IEC 18004)
  // [version, totalDataBytes, ecPerBlock, [[count, dataBytes], ...], alignCenters]
  const VERSION_SPECS_M = [
    null,
    { v: 1, data: 16, ec: 10, blocks: [[1, 16]], align: [] },
    { v: 2, data: 28, ec: 16, blocks: [[1, 28]], align: [6, 18] },
    { v: 3, data: 44, ec: 26, blocks: [[1, 44]], align: [6, 22] },
    { v: 4, data: 64, ec: 18, blocks: [[2, 32]], align: [6, 26] },
    { v: 5, data: 86, ec: 24, blocks: [[2, 43]], align: [6, 30] },
    { v: 6, data: 108, ec: 16, blocks: [[4, 27]], align: [6, 34] },
    { v: 7, data: 124, ec: 18, blocks: [[4, 31]], align: [6, 22, 38] },
    { v: 8, data: 154, ec: 22, blocks: [[2, 38], [2, 39]], align: [6, 24, 42] },
    { v: 9, data: 182, ec: 22, blocks: [[3, 36], [2, 37]], align: [6, 26, 46] },
    { v: 10, data: 216, ec: 26, blocks: [[4, 43], [1, 44]], align: [6, 28, 50] }
  ];

  function selectVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const spec = VERSION_SPECS_M[v];
      const countBits = v <= 9 ? 8 : 16;
      const neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= spec.data * 8) {
        return spec;
      }
    }
    throw new Error('URL trop longue pour un QR code standard (max 213 octets).');
  }

  function encodeDataBytes(utf8Bytes, spec) {
    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    }

    // Mode Byte (0100) + longueur
    pushBits(0b0100, 4);
    pushBits(utf8Bytes.length, spec.v <= 9 ? 8 : 16);
    for (let i = 0; i < utf8Bytes.length; i++) {
      pushBits(utf8Bytes[i], 8);
    }

    const totalBits = spec.data * 8;
    // Terminateur (jusqu'à 4 zéros)
    const termLen = Math.min(4, totalBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    // Alignement octet
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      codewords.push(b);
    }

    // Octets de bourrage alternés 0xEC, 0x11
    let padToggle = true;
    while (codewords.length < spec.data) {
      codewords.push(padToggle ? 0xec : 0x11);
      padToggle = !padToggle;
    }

    // Découpage en blocs et calcul Reed-Solomon
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let g = 0; g < spec.blocks.length; g++) {
      const count = spec.blocks[g][0];
      const size = spec.blocks[g][1];
      for (let b = 0; b < count; b++) {
        const block = codewords.slice(offset, offset + size);
        offset += size;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeRemainder(block, spec.ec));
      }
    }

    // Entrelacement des blocs de données puis des blocs ECC
    const interleaved = [];
    const maxDataLen = Math.max.apply(null, dataBlocks.map(function (b) { return b.length; }));
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < spec.ec; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        interleaved.push(ecBlocks[b][i]);
      }
    }
    return interleaved;
  }

  function createMatrix(size) {
    const modules = [];
    const isFunction = [];
    for (let r = 0; r < size; r++) {
      modules.push(new Uint8Array(size));
      isFunction.push(new Uint8Array(size));
    }
    return { size: size, modules: modules, isFunction: isFunction };
  }

  function setFunctionModule(mat, r, c, dark) {
    if (r < 0 || c < 0 || r >= mat.size || c >= mat.size) return;
    mat.modules[r][c] = dark ? 1 : 0;
    mat.isFunction[r][c] = 1;
  }

  function drawFinderPattern(mat, top, left) {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const r = top + dy;
        const c = left + dx;
        if (r < 0 || c < 0 || r >= mat.size || c >= mat.size) continue;
        const inOuter = dy >= 0 && dy <= 6 && dx >= 0 && dx <= 6;
        const dist = Math.max(Math.abs(dy - 3), Math.abs(dx - 3));
        const dark = inOuter && (dist === 0 || dist === 1 || dist === 3);
        setFunctionModule(mat, r, c, dark);
      }
    }
  }

  function drawAlignmentPattern(mat, cr, cc) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const dist = Math.max(Math.abs(dy), Math.abs(dx));
        setFunctionModule(mat, cr + dy, cc + dx, dist !== 1);
      }
    }
  }

  function drawVersionBits(mat, version) {
    if (version < 7) return;
    let rem = version;
    for (let i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = mat.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunctionModule(mat, a, b, dark);
      setFunctionModule(mat, b, a, dark);
    }
  }

  function drawFormatBits(mat, mask) {
    // ECC Level M = 00 (0)
    const data = (0 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    const bits = ((data << 10) | rem) ^ 0x5412;

    // Autour du finder haut-gauche
    for (let i = 0; i <= 5; i++) setFunctionModule(mat, 8, i, ((bits >>> (14 - i)) & 1) !== 0);
    setFunctionModule(mat, 8, 7, ((bits >>> 8) & 1) !== 0);
    setFunctionModule(mat, 8, 8, ((bits >>> 7) & 1) !== 0);
    setFunctionModule(mat, 7, 8, ((bits >>> 6) & 1) !== 0);
    for (let i = 9; i < 15; i++) setFunctionModule(mat, 14 - i, 8, ((bits >>> (14 - i)) & 1) !== 0);

    // Bas-gauche & haut-droit
    for (let i = 0; i < 7; i++) {
      setFunctionModule(mat, mat.size - 1 - i, 8, ((bits >>> (14 - i)) & 1) !== 0);
    }
    for (let i = 7; i < 15; i++) {
      setFunctionModule(mat, 8, mat.size - 15 + i, ((bits >>> (14 - i)) & 1) !== 0);
    }
    // Module sombre fixe
    setFunctionModule(mat, mat.size - 8, 8, true);
  }

  function setupFunctionPatterns(mat, spec) {
    const n = mat.size;
    // Timing patterns
    for (let i = 0; i < n; i++) {
      setFunctionModule(mat, 6, i, i % 2 === 0);
      setFunctionModule(mat, i, 6, i % 2 === 0);
    }
    // Finder patterns
    drawFinderPattern(mat, 0, 0);
    drawFinderPattern(mat, 0, n - 7);
    drawFinderPattern(mat, n - 7, 0);

    // Alignment patterns
    const pos = spec.align;
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) {
          continue;
        }
        drawAlignmentPattern(mat, pos[i], pos[j]);
      }
    }

    // Réservation des zones format + version
    drawFormatBits(mat, 0);
    drawVersionBits(mat, spec.v);
  }

  function placeCodewords(mat, codewords) {
    const n = mat.size;
    let bitIndex = 0;
    const totalBits = codewords.length * 8;
    let upward = true;

    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // Saute la colonne de synchronisation verticale
      for (let vert = 0; vert < n; vert++) {
        const r = upward ? n - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (!mat.isFunction[r][c]) {
            let dark = false;
            if (bitIndex < totalBits) {
              dark = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) !== 0;
              bitIndex++;
            }
            mat.modules[r][c] = dark ? 1 : 0;
          }
        }
      }
      upward = !upward;
    }
  }

  function maskCondition(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function applyMask(mat, mask) {
    const n = mat.size;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!mat.isFunction[r][c] && maskCondition(mask, r, c)) {
          mat.modules[r][c] ^= 1;
        }
      }
    }
  }

  function evaluatePenalty(mat) {
    const n = mat.size;
    let score = 0;

    // Règle 1 : suites horizontales et verticales >= 5
    for (let r = 0; r < n; r++) {
      let runColor = mat.modules[r][0];
      let runLen = 1;
      for (let c = 1; c < n; c++) {
        if (mat.modules[r][c] === runColor) {
          runLen++;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else {
          runColor = mat.modules[r][c];
          runLen = 1;
        }
      }
    }
    for (let c = 0; c < n; c++) {
      let runColor = mat.modules[0][c];
      let runLen = 1;
      for (let r = 1; r < n; r++) {
        if (mat.modules[r][c] === runColor) {
          runLen++;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else {
          runColor = mat.modules[r][c];
          runLen = 1;
        }
      }
    }

    // Règle 2 : blocs 2x2 de même couleur
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const v = mat.modules[r][c];
        if (v === mat.modules[r][c + 1] && v === mat.modules[r + 1][c] && v === mat.modules[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    // Règle 4 : équilibre modules sombres / clairs
    let darkCount = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat.modules[r][c]) darkCount++;
      }
    }
    const k = Math.floor(Math.abs(darkCount * 20 - n * n * 10) / (n * n));
    score += k * 10;

    return score;
  }

  function generateMatrix(text) {
    const utf8Bytes = new TextEncoder().encode(String(text || ''));
    const spec = selectVersion(utf8Bytes.length);
    const codewords = encodeDataBytes(utf8Bytes, spec);
    const size = spec.v * 4 + 17;

    const mat = createMatrix(size);
    setupFunctionPatterns(mat, spec);
    placeCodewords(mat, codewords);

    let bestMask = 0;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      applyMask(mat, mask);
      drawFormatBits(mat, mask);
      const score = evaluatePenalty(mat);
      if (score < bestScore) {
        bestScore = score;
        bestMask = mask;
      }
      applyMask(mat, mask); // Annule le masque
    }

    applyMask(mat, bestMask);
    drawFormatBits(mat, bestMask);
    return mat;
  }

  function renderSvg(text, options) {
    const opts = options || {};
    const margin = opts.margin != null ? opts.margin : 4;
    const darkColor = opts.dark || '#0f291e';
    const lightColor = opts.light || '#ffffff';
    const mat = generateMatrix(text);
    const dim = mat.size + margin * 2;

    const parts = [];
    for (let r = 0; r < mat.size; r++) {
      for (let c = 0; c < mat.size; c++) {
        if (mat.modules[r][c]) {
          parts.push('M' + (c + margin) + ',' + (r + margin) + 'h1v1h-1z');
        }
      }
    }

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" shape-rendering="crispEdges" role="img" aria-label="QR code">' +
      '<rect width="' + dim + '" height="' + dim + '" fill="' + lightColor + '"/>' +
      '<path d="' + parts.join('') + '" fill="' + darkColor + '"/>' +
      '</svg>'
    );
  }

  function renderToCanvas(canvas, text, options) {
    const opts = options || {};
    const size = opts.size || 640;
    const title = opts.title || '';
    const subtitle = opts.subtitle || '';
    const margin = 4;
    const mat = generateMatrix(text);
    const dim = mat.size + margin * 2;
    const footerH = title ? 92 : 0;

    canvas.width = size;
    canvas.height = size + footerH;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const scale = size / dim;
    ctx.fillStyle = opts.dark || '#0f291e';
    for (let r = 0; r < mat.size; r++) {
      for (let c = 0; c < mat.size; c++) {
        if (mat.modules[r][c]) {
          ctx.fillRect(
            Math.floor((c + margin) * scale),
            Math.floor((r + margin) * scale),
            Math.ceil(scale),
            Math.ceil(scale)
          );
        }
      }
    }

    if (title) {
      ctx.fillStyle = opts.titleColor || '#065f46';
      ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, size / 2, size + 36, size - 48);

      if (subtitle) {
        ctx.fillStyle = '#4b6358';
        ctx.font = '18px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText(subtitle, size / 2, size + 68, size - 48);
      }
    }
  }

  EcoApp.qrcode = {
    generateMatrix: generateMatrix,
    renderSvg: renderSvg,
    renderToCanvas: renderToCanvas
  };
})(window);
