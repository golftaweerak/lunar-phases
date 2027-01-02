/**
 * Lunar Phases & Eclipses — Pure Canvas 2D Analysis Charts
 * Chart 1: Illuminated Fraction k (%) vs Lunar Age (days)
 * Chart 2: Ecliptic Latitude beta (deg) vs Lunar Age & Eclipse Seasons
 */

import { SYNODIC_MONTH_DAYS, LUNAR_DAY_HOURS, clamp } from './lunar-engine.js?v=61';
import { tokenizeCanvasMath, drawMathTokens } from './math-render.js?v=61';

export const ILLUM_CHART_Y_MAX = 114; // >= 12% top headroom above 100%

export function getChartSeriesPalette(isDark) {
  return {
    isDark,
    grid: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.10)',
    axis: isDark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(15, 23, 42, 0.34)',
    text: isDark ? '#e2e8f0' : '#0f172a',
    muted: isDark ? '#94a3b8' : '#475569',
    accent: isDark ? '#38bdf8' : '#0369a1',
    amber: isDark ? '#fbbf24' : '#b45309',
    rose: isDark ? '#fb7185' : '#be123c',
    violet: isDark ? '#c084fc' : '#6d28d9',
    emerald: isDark ? '#34d399' : '#047857',
    cyan: isDark ? '#22d3ee' : '#0e7490'
  };
}

function drawColorLegend(ctx, items, cx, y) {
  if (!items || !items.length) return;
  ctx.save();
  ctx.font = '600 9.5px Sarabun, sans-serif';
  ctx.textBaseline = 'middle';
  const gap = 12;
  const widths = items.map((it) => 12 + ctx.measureText(it.label).width);
  const totalW = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  let x = cx - totalW * 0.5;
  items.forEach((it, idx) => {
    if (it.kind === 'dot') {
      ctx.beginPath();
      ctx.arc(x + 4, y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = it.color;
      ctx.fill();
    } else {
      ctx.save();
      if (it.dash) ctx.setLineDash(it.dash);
      ctx.strokeStyle = it.color;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 9, y);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = it.color;
    ctx.textAlign = 'left';
    ctx.fillText(it.label, x + 12, y);
    x += widths[idx] + gap;
  });
  ctx.restore();
}

function prepCanvas(canvas) {
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(260, Math.round(rect.width || canvas.clientWidth || 480));
  const h = Math.max(210, Math.round(rect.height || canvas.clientHeight || 260));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function getPalette() {
  const isDark = document.documentElement.classList.contains('dark')
    || document.documentElement.getAttribute('data-color-mode') === 'dark';
  return getChartSeriesPalette(isDark);
}

export function renderIlluminationChart(canvas, state, solved, curve) {
  const setup = prepCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  const pal = getPalette();

  const padL = 46;
  const padR = 18;
  const padT = 42;
  const padB = 38;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  const xOf = (age) => padL + (age / SYNODIC_MONTH_DAYS) * pw;
  const yOf = (pct) => padT + ph - (clamp(pct, 0, ILLUM_CHART_Y_MAX) / ILLUM_CHART_Y_MAX) * ph;

  // Grid & Y labels
  ctx.font = '600 10.5px Sarabun, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const pct of [0, 25, 50, 75, 100]) {
    const y = yOf(pct);
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillStyle = pal.muted;
    ctx.fillText(`${pct}%`, padL - 7, y);
  }

  // X ticks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const marks = [
    { d: 0, label: '0' },
    { d: 7.38, label: 'ขึ้น 8' },
    { d: 14.77, label: 'เพ็ญ' },
    { d: 22.15, label: 'แรม 8' },
    { d: SYNODIC_MONTH_DAYS, label: '29.53' }
  ];
  for (const m of marks) {
    const x = xOf(m.d);
    ctx.strokeStyle = pal.grid;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, h - padB);
    ctx.stroke();
    ctx.fillStyle = pal.muted;
    ctx.fillText(m.label, x, h - padB + 6);
  }

  // Curve area fill
  ctx.beginPath();
  curve.forEach((pt, idx) => {
    const x = xOf(pt.ageDays);
    const y = yOf(pt.illuminationPct);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(xOf(SYNODIC_MONTH_DAYS), yOf(0));
  ctx.lineTo(xOf(0), yOf(0));
  ctx.closePath();
  const area = ctx.createLinearGradient(0, padT, 0, h - padB);
  area.addColorStop(0, pal.isDark ? 'rgba(56, 189, 248, 0.30)' : 'rgba(2, 132, 199, 0.20)');
  area.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
  ctx.fillStyle = area;
  ctx.fill();

  // Curve stroke
  ctx.beginPath();
  curve.forEach((pt, idx) => {
    const x = xOf(pt.ageDays);
    const y = yOf(pt.illuminationPct);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Highlight eclipse points along the curve
  for (const pt of curve) {
    if (!pt.isEclipse) continue;
    const x = xOf(pt.ageDays);
    const y = yOf(pt.illuminationPct);
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = pt.eclipseKind.startsWith('solar') ? pal.amber : pal.rose;
    ctx.fill();
  }

  // Current cursor vertical line & dot
  const curX = xOf(solved.phase.ageDays);
  const curY = yOf(solved.phase.illumination * 100);
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = pal.amber;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(curX, padT);
  ctx.lineTo(curX, h - padB);
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(curX, curY, 6, 0, Math.PI * 2);
  ctx.fillStyle = pal.amber;
  ctx.fill();
  ctx.strokeStyle = pal.isDark ? '#0f172a' : '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Axes
  ctx.strokeStyle = pal.axis;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(padL, padT);
  ctx.lineTo(padL, h - padB);
  ctx.lineTo(w - padR, h - padB);
  ctx.stroke();

  // Axis & live math labels
  ctx.textBaseline = 'middle';
  drawMathTokens(
    ctx,
    tokenizeCanvasMath(`k = ${(solved.phase.illumination * 100).toFixed(1)}%  |  อายุจันทร์ ${solved.phase.ageDays.toFixed(2)} วัน`),
    padL + pw / 2,
    11,
    pal.text,
    10.5,
    '600'
  );
  drawColorLegend(ctx, [
    { label: 'สัดส่วนสว่าง k (%)', color: pal.accent },
    { label: 'สุริยุปราคา / ปัจจุบัน', color: pal.amber, kind: 'dot' },
    { label: 'จันทรุปราคา', color: pal.rose, kind: 'dot' }
  ], padL + pw / 2, 27);
  ctx.fillStyle = pal.muted;
  ctx.textAlign = 'center';
  ctx.font = '600 10px Sarabun, sans-serif';
  ctx.fillText('อายุจันทร์ในรอบเดือน (วัน)', padL + pw / 2, h - 10);
}

export function renderNodeLatitudeChart(canvas, state, solved, curve) {
  const setup = prepCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  const pal = getPalette();

  const padL = 46;
  const padR = 18;
  const padT = 42;
  const padB = 38;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const maxBeta = 6.8;

  const xOf = (age) => padL + (age / SYNODIC_MONTH_DAYS) * pw;
  const yOf = (beta) => padT + ph / 2 - (clamp(beta, -maxBeta, maxBeta) / maxBeta) * (ph / 2);

  // Eclipse bands
  // Solar eclipse window approx ±1.48 deg
  ctx.fillStyle = pal.isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.14)';
  ctx.fillRect(padL, yOf(1.48), pw, yOf(-1.48) - yOf(1.48));
  // Lunar eclipse window approx ±0.99 deg
  ctx.fillStyle = pal.isDark ? 'rgba(251, 113, 133, 0.18)' : 'rgba(225, 29, 72, 0.14)';
  ctx.fillRect(padL, yOf(0.99), pw, yOf(-0.99) - yOf(0.99));

  // Grid & Y labels
  ctx.font = '600 10px Sarabun, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const b of [-5, -3, 0, 3, 5]) {
    const y = yOf(b);
    ctx.strokeStyle = b === 0 ? pal.axis : pal.grid;
    ctx.lineWidth = b === 0 ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillStyle = pal.muted;
    ctx.fillText(`${b > 0 ? '+' : ''}${b}°`, padL - 7, y);
  }

  // X ticks (New & Full vertical markers)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const m of [
    { d: 0, label: 'จันทร์ดับ (0)' },
    { d: 14.77, label: 'จันทร์เพ็ญ (14.8)' },
    { d: SYNODIC_MONTH_DAYS, label: '29.53 วัน' }
  ]) {
    const x = xOf(m.d);
    ctx.strokeStyle = pal.grid;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, h - padB);
    ctx.stroke();
    ctx.fillStyle = pal.muted;
    ctx.fillText(m.label, x, h - padB + 6);
  }

  // Latitude sine curve
  ctx.beginPath();
  curve.forEach((pt, idx) => {
    const x = xOf(pt.ageDays);
    const y = yOf(pt.eclipticLatDeg);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = pal.violet;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Current dot
  const curX = xOf(solved.phase.ageDays);
  const curY = yOf(solved.eclipse.eclipticLatDeg);
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = pal.emerald;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(curX, padT);
  ctx.lineTo(curX, h - padB);
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(curX, curY, 6, 0, Math.PI * 2);
  ctx.fillStyle = solved.eclipse.isEclipse ? pal.amber : pal.violet;
  ctx.fill();
  ctx.strokeStyle = pal.isDark ? '#0f172a' : '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Axes
  ctx.strokeStyle = pal.axis;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(padL, padT);
  ctx.lineTo(padL, h - padB);
  ctx.lineTo(w - padR, h - padB);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  drawMathTokens(
    ctx,
    tokenizeCanvasMath(`β = ${solved.eclipse.eclipticLatDeg >= 0 ? '+' : ''}${solved.eclipse.eclipticLatDeg.toFixed(2)}°  |  Ω = ${solved.nodeAngleDeg.toFixed(0)}°`),
    padL + pw / 2,
    11,
    pal.text,
    10.5,
    '600'
  );
  drawColorLegend(ctx, [
    { label: 'ละติจูดสุริยวิถี β', color: pal.violet },
    { label: 'สุริยุปราคา ±1.48°', color: pal.amber, dash: [4, 2] },
    { label: 'จันทรุปราคา ±0.99°', color: pal.rose, dash: [4, 2] }
  ], padL + pw / 2, 27);
  const measureLine = (str, fs) => {
    ctx.font = `600 ${fs}px Sarabun, sans-serif`;
    return ctx.measureText(str).width;
  };
  const footer = getNodeChartFooterLayout(pw, measureLine);
  ctx.fillStyle = pal.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${footer.fontSize}px Sarabun, sans-serif`;
  if (footer.lines.length === 1) {
    ctx.fillText(footer.lines[0], padL + pw / 2, h - 11);
  } else {
    ctx.fillText(footer.lines[0], padL + pw / 2, h - 16);
    ctx.fillText(footer.lines[1], padL + pw / 2, h - 5);
  }
}

/**
 * Pure footer fit helper for Chart 2 so legend text never overflows narrow viewports.
 */
export function getNodeChartFooterLayout(maxWidth, measureFn) {
  const candidates = [
    { lines: ['แถบเหลือง: สุริยุปราคา (±1.48°) | แถบแดง: จันทรุปราคา (±0.99°)'], fontSize: 10 },
    { lines: ['เหลือง: สุริยุปราคา (±1.5°) | แดง: จันทรุปราคา (±1.0°)'], fontSize: 9.5 },
    { lines: ['เหลือง ±1.5° (สุริยุปราคา) | แดง ±1.0° (จันทรุปราคา)'], fontSize: 8.8 }
  ];
  for (const c of candidates) {
    if (c.lines.every((ln) => measureFn(ln, c.fontSize) <= maxWidth)) {
      return c;
    }
  }
  return {
    lines: ['แถบเหลือง: สุริยุปราคา (±1.48°)', 'แถบแดง: จันทรุปราคา (±0.99°)'],
    fontSize: 8.8
  };
}

/**
 * Chart 3: Daily Ocean Tide Height (m) across 1 Lunar Day (24h 50m)
 * Shows 2 high tides & 2 low tides vs Spring/Neap reference envelopes.
 */
export function renderTideChart(canvas, state, solved, dailyCurve) {
  const setup = prepCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  const pal = getPalette();

  const padL = 46;
  const padR = 18;
  const padT = 42;
  const footerFull = 'เวลาท้องถิ่นใน 1 วันจันทรคติ (24 ชม. 50 นาที — เส้นประเหลือง: น้ำเกิด, เส้นประเทา: น้ำตาย)';
  ctx.font = '600 10px Sarabun, sans-serif';
  const wrapFooter = ctx.measureText(footerFull).width > w - 16;
  const padB = wrapFooter ? 48 : 38;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const maxH = 1.9;

  const xOf = (hr) => padL + (clamp(hr, 0, LUNAR_DAY_HOURS) / LUNAR_DAY_HOURS) * pw;
  const yOf = (m) => padT + ph / 2 - (clamp(m, -maxH, maxH) / maxH) * (ph / 2);

  // Horizontal grid lines
  ctx.font = '600 10px Sarabun, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const m of [-1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5]) {
    const y = yOf(m);
    ctx.strokeStyle = m === 0 ? pal.axis : pal.grid;
    ctx.lineWidth = m === 0 ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillStyle = pal.muted;
    ctx.fillText(`${m > 0 ? '+' : ''}${m.toFixed(1)}m`, padL - 6, y);
  }

  // X ticks (hours)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const hr of [0, 6, 12, 18, 24]) {
    const x = xOf(hr);
    ctx.strokeStyle = pal.grid;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, h - padB);
    ctx.stroke();
    ctx.fillStyle = pal.muted;
    ctx.fillText(`${String(hr).padStart(2, '0')}:00`, x, h - padB + 6);
  }

  // Spring & Neap reference envelopes
  if (dailyCurve && dailyCurve.length > 0) {
    const sp = dailyCurve[0].springEnvMeters;
    const np = dailyCurve[0].neapEnvMeters;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = pal.isDark ? 'rgba(251, 191, 36, 0.52)' : 'rgba(217, 119, 6, 0.48)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, yOf(sp)); ctx.lineTo(w - padR, yOf(sp));
    ctx.moveTo(padL, yOf(-sp)); ctx.lineTo(w - padR, yOf(-sp));
    ctx.stroke();

    ctx.strokeStyle = pal.isDark ? 'rgba(148, 163, 184, 0.48)' : 'rgba(71, 85, 105, 0.42)';
    ctx.beginPath();
    ctx.moveTo(padL, yOf(np)); ctx.lineTo(w - padR, yOf(np));
    ctx.moveTo(padL, yOf(-np)); ctx.lineTo(w - padR, yOf(-np));
    ctx.stroke();
    ctx.restore();

    // Area fill relative to mean sea level (0m)
    ctx.beginPath();
    dailyCurve.forEach((pt, idx) => {
      const x = xOf(pt.hour);
      const y = yOf(pt.heightMeters);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(xOf(dailyCurve[dailyCurve.length - 1].hour), yOf(0));
    ctx.lineTo(xOf(0), yOf(0));
    ctx.closePath();
    ctx.fillStyle = pal.isDark ? 'rgba(34, 211, 238, 0.22)' : 'rgba(6, 182, 212, 0.16)';
    ctx.fill();

    // Tide curve stroke
    ctx.beginPath();
    dailyCurve.forEach((pt, idx) => {
      const x = xOf(pt.hour);
      const y = yOf(pt.heightMeters);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = pal.cyan;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Current observer local time marker
  const curX = xOf(solved.localTimeHours);
  const curY = yOf(solved.tides.observerHeightMeters);
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = pal.emerald;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(curX, padT);
  ctx.lineTo(curX, h - padB);
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(curX, curY, 6, 0, Math.PI * 2);
  ctx.fillStyle = pal.emerald;
  ctx.fill();
  ctx.strokeStyle = pal.isDark ? '#0f172a' : '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Axes
  ctx.strokeStyle = pal.axis;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(padL, padT);
  ctx.lineTo(padL, h - padB);
  ctx.lineTo(w - padR, h - padB);
  ctx.stroke();

  const hSign = solved.tides.observerHeightMeters >= 0 ? '+' : '';
  ctx.fillStyle = pal.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 10.5px Sarabun, sans-serif';
  ctx.fillText(
    `${solved.tides.tideTypeTh}  •  ${solved.tides.statusTh} (${hSign}${solved.tides.observerHeightMeters.toFixed(2)} m)`,
    padL + pw / 2,
    11
  );
  drawColorLegend(ctx, [
    { label: 'ระดับน้ำ', color: pal.cyan },
    { label: 'น้ำเกิด', color: pal.amber, dash: [4, 3] },
    { label: 'น้ำตาย', color: pal.muted, dash: [4, 3] },
    { label: 'ปัจจุบัน', color: pal.emerald, kind: 'dot' }
  ], padL + pw / 2, 27);
  ctx.fillStyle = pal.muted;
  ctx.textBaseline = 'bottom';
  if (!wrapFooter) {
    ctx.font = `600 ${w < 360 ? '9.5px' : '10.5px'} Sarabun, sans-serif`;
    ctx.fillText(footerFull, padL + pw / 2, h - 6);
  } else {
    ctx.font = `600 ${w < 360 ? '9.5px' : '10px'} Sarabun, sans-serif`;
    ctx.fillText('เวลาท้องถิ่น 1 วันจันทรคติ (24 ชม. 50 นาที)', padL + pw / 2, h - 16);
    ctx.fillText('เส้นประเหลือง: น้ำเกิด • เส้นประเทา: น้ำตาย', padL + pw / 2, h - 4);
  }
}
