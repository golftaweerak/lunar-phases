/**
 * Zero-Build KaTeX LaTeX & Canvas Math Typography Helper for Lunar Phases Lab
 * Pure ES Module — safe to import in Node.js unit tests (DOM optional).
 * Graceful plain-text fallback when offline or before KaTeX loads.
 */

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function parseMathSegments(text) {
  const src = String(text == null ? '' : text);
  const segments = [];
  let buf = '';
  let i = 0;

  const flush = () => {
    if (buf.length > 0) {
      segments.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\' && i + 1 < src.length && src[i + 1] === '$') {
      buf += '$';
      i += 2;
      continue;
    }
    if (ch === '$') {
      let j = i + 1;
      let closeIdx = -1;
      while (j < src.length) {
        if (src[j] === '\\' && j + 1 < src.length) {
          j += 2;
          continue;
        }
        if (src[j] === '$') {
          closeIdx = j;
          break;
        }
        j += 1;
      }
      if (closeIdx > i + 1) {
        flush();
        segments.push({ type: 'math', value: src.slice(i + 1, closeIdx) });
        i = closeIdx + 1;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }

  flush();
  return segments;
}

export function isKaTeXReady() {
  return typeof window !== 'undefined'
    && Boolean(window.katex && typeof window.katex.renderToString === 'function');
}

export function plainFallbackFromTex(tex) {
  return String(tex == null ? '' : tex)
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
    .replace(/\\(?:mathrm|text|mathbf|mathit)\{([^}]*)\}/g, '$1')
    .replace(/\\ge/g, '≥')
    .replace(/\\le/g, '≤')
    .replace(/\\approx/g, '≈')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\pm/g, '±')
    .replace(/\\cos/g, 'cos')
    .replace(/\\sin/g, 'sin')
    .replace(/\\tan/g, 'tan')
    .replace(/\\psi/g, 'ψ')
    .replace(/\\phi/g, 'φ')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\beta/g, 'β')
    .replace(/\\theta/g, 'θ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\pi/g, 'π')
    .replace(/\\odot/g, '☉')
    .replace(/\\oplus/g, '⊕')
    .replace(/\\circ/g, '°')
    .replace(/\\infty/g, '∞')
    .replace(/\\to/g, '→')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\left|\\right/g, '')
    .replace(/\\%/g, '%')
    .replace(/\\(?:qquad|quad)/g, ' ')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function texToHtml(tex, displayMode = false, fallbackText = undefined) {
  const texStr = String(tex == null ? '' : tex);
  if (isKaTeXReady()) {
    try {
      return window.katex.renderToString(texStr, {
        displayMode: Boolean(displayMode),
        throwOnError: false,
        strict: 'ignore',
        output: 'htmlAndMathml'
      });
    } catch {
      // fall through to plain text fallback
    }
  }
  return escapeHtml(fallbackText !== undefined ? fallbackText : plainFallbackFromTex(texStr));
}

export function renderMixedHtml(text) {
  const segments = parseMathSegments(text);
  return segments
    .map((seg) => (seg.type === 'math' ? texToHtml(seg.value, false, plainFallbackFromTex(seg.value)) : escapeHtml(seg.value)))
    .join('');
}

export function renderStaticMath(root = (typeof document !== 'undefined' ? document : null)) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  const ready = isKaTeXReady();
  let count = 0;

  root.querySelectorAll('[data-latex]').forEach((el) => {
    const tex = el.getAttribute('data-latex') || '';
    if (!tex) return;
    const displayMode = el.getAttribute('data-latex-display') === 'true';
    if (el.dataset && el.dataset.fallbackText === undefined) {
      el.dataset.fallbackText = el.textContent;
    }
    const fallback = el.dataset?.fallbackText ?? el.textContent;
    if (ready) {
      el.innerHTML = texToHtml(tex, displayMode, fallback);
      el.classList.add('has-latex');
      count += 1;
    } else {
      el.textContent = fallback;
    }
  });

  return count;
}

/* ==========================================================================
   CANVAS MATH TYPOGRAPHY TOKENIZER & RENDERER (Zero-DOM safe)
   Renders astronomy variables (psi, phi, Omega, beta, theta, k, i, P_sid, P_syn,
   d_M, R_u, R_p, L_u, HA, Az, Alt) in italic serif with subscripts.
   ========================================================================== */
const CANVAS_MATH_RE = /\b(Psid|Psyn|dM|Ru|Rp|Lu|HA|Az|Alt)\b|([ψφΩβθδkiRd])(?=\s*=|\s*≈|\s*<|\s*>|$)/g;

const SUB_MAP = {
  Psid: ['P', 'sid'],
  Psyn: ['P', 'syn'],
  dM: ['d', 'M'],
  Ru: ['R', 'u'],
  Rp: ['R', 'p'],
  Lu: ['L', 'u']
};

export function tokenizeCanvasMath(input) {
  const src = String(input == null ? '' : input);
  const tokens = [];
  let lastIdx = 0;

  for (const m of src.matchAll(CANVAS_MATH_RE)) {
    const idx = m.index ?? 0;
    if (idx > lastIdx) {
      tokens.push({ kind: 'text', value: src.slice(lastIdx, idx) });
    }
    const sym = m[1] || m[2];
    if (Object.prototype.hasOwnProperty.call(SUB_MAP, sym)) {
      const [base, sub] = SUB_MAP[sym];
      tokens.push({ kind: 'var', value: base }, { kind: 'sub', value: sub });
    } else if (sym === 'HA' || sym === 'Az' || sym === 'Alt') {
      tokens.push({ kind: 'var', value: sym });
    } else {
      tokens.push({ kind: 'var', value: sym });
    }
    lastIdx = idx + sym.length;
  }

  if (lastIdx < src.length) {
    tokens.push({ kind: 'text', value: src.slice(lastIdx) });
  }
  return tokens;
}

export function getMathTokenFont(kind, basePx = 11, baseWeight = '600', baseFamily = 'Sarabun, sans-serif') {
  if (kind === 'var') {
    return `italic 700 ${basePx}px Georgia, "Times New Roman", serif`;
  }
  if (kind === 'sub') {
    const subPx = Math.max(7.5, Math.round(basePx * 0.72 * 10) / 10);
    return `600 ${subPx}px Georgia, "Times New Roman", serif`;
  }
  return `${baseWeight} ${basePx}px ${baseFamily}`;
}

export function measureMathTokens(ctx, tokens, basePx = 11, baseWeight = '600', baseFamily = 'Sarabun, sans-serif') {
  let width = 0;
  for (const tok of tokens) {
    ctx.font = getMathTokenFont(tok.kind, basePx, baseWeight, baseFamily);
    width += ctx.measureText(tok.value).width;
  }
  return width;
}

export function drawMathTokens(ctx, tokens, cx, cy, color, basePx = 11, baseWeight = '600', baseFamily = 'Sarabun, sans-serif', align = 'center', haloOpts = null) {
  ctx.save();
  const totalW = measureMathTokens(ctx, tokens, basePx, baseWeight, baseFamily);
  const startX = align === 'left' ? cx : (align === 'right' ? cx - totalW : cx - totalW / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Pass 1: optional clean halo outline behind text (zero capsule box!)
  if (haloOpts && haloOpts.color && typeof ctx.strokeText === 'function') {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = haloOpts.width ?? 3.2;
    ctx.strokeStyle = haloOpts.color;
    let x = startX;
    for (const tok of tokens) {
      ctx.font = getMathTokenFont(tok.kind, basePx, baseWeight, baseFamily);
      const dy = tok.kind === 'sub' ? basePx * 0.27 : 0;
      ctx.strokeText(tok.value, x, cy + dy);
      x += ctx.measureText(tok.value).width;
    }
  }

  // Pass 2: crisp foreground glyph fill
  ctx.fillStyle = color;
  let x = startX;
  for (const tok of tokens) {
    ctx.font = getMathTokenFont(tok.kind, basePx, baseWeight, baseFamily);
    const dy = tok.kind === 'sub' ? basePx * 0.27 : 0;
    ctx.fillText(tok.value, x, cy + dy);
    x += ctx.measureText(tok.value).width;
  }
  ctx.restore();
}
