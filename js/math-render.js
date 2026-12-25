/**
 * Zero-Build KaTeX LaTeX & Canvas Math Typography Adapter for Lunar Phases Lab
 * Re-exports shared core from ../share/math-core.js?v=10 and adds
 * astronomy-specific Canvas math variable tokenization.
 */

export {
  escapeHtml,
  parseMathSegments,
  isKaTeXReady,
  plainFallbackFromTex,
  texToHtml,
  renderMixedHtml,
  renderStaticMath,
  getMathTokenFont,
  measureMathTokens,
  drawMathTokens
} from '../share/math-core.js?v=10';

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
