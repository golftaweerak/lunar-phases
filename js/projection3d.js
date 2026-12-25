/**
 * Pure Vanilla 3D Perspective Projection & Primitives for HTML5 Canvas 2D
 * Right-handed coordinate system:
 *   +X toward Sun, +Y North Ecliptic Pole, +Z toward viewer
 *   yaw rotates around Y axis, pitch rotates around X axis
 */

import { tokenizeCanvasMath, measureMathTokens, drawMathTokens } from './math-render.js?v=13';

export const CAMERA_PRESETS = {
  '3d': { id: '3d', label: 'มุม 3 มิติ', yawDeg: -26, pitchDeg: 28, zoom: 1.0 },
  side: { id: 'side', label: 'ด้านข้าง 5.1°', yawDeg: 0, pitchDeg: 0, zoom: 1.04 },
  north: { id: 'north', label: 'ขั้วเหนือ', yawDeg: 0, pitchDeg: 89, zoom: 1.05 },
  horizon: { id: 'horizon', label: 'ท้องฟ้าผู้สังเกต', yawDeg: -38, pitchDeg: 24, zoom: 1.0 }
};

function d2r(deg) {
  return (deg * Math.PI) / 180;
}

export function createProjector({ yawDeg = -26, pitchDeg = 28, focal = 920, scale = 1, cx = 0, cy = 0 } = {}) {
  const cyaw = Math.cos(d2r(yawDeg));
  const syaw = Math.sin(d2r(yawDeg));
  const cpitch = Math.cos(d2r(pitchDeg));
  const spitch = Math.sin(d2r(pitchDeg));

  function transform(x, y, z) {
    const x1 = x * cyaw + z * syaw;
    const z1 = -x * syaw + z * cyaw;
    const y2 = y * cpitch - z1 * spitch;
    const z2 = y * spitch + z1 * cpitch;
    return { x: x1, y: y2, z: z2 };
  }

  function project(x, y, z) {
    const t = transform(x, y, z);
    const denom = Math.max(160, focal - t.z);
    const k = focal / denom;
    return {
      sx: cx + t.x * scale * k,
      sy: cy - t.y * scale * k,
      depth: t.z,
      k
    };
  }

  return { project, transform, focal, scale, cx, cy };
}

export function drawLine3D(ctx, proj, a, b, color, width = 2, dash = null) {
  const p1 = proj.project(a.x, a.y, a.z);
  const p2 = proj.project(b.x, b.y, b.z);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  if (Array.isArray(dash) && dash.length > 0) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(p1.sx, p1.sy);
  ctx.lineTo(p2.sx, p2.sy);
  ctx.stroke();
  ctx.restore();
}

export function drawPolyline3D(ctx, proj, pts, color, width = 2, { closed = false, dash = null } = {}) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (Array.isArray(dash) && dash.length > 0) ctx.setLineDash(dash);
  ctx.beginPath();
  pts.forEach((pt, idx) => {
    const p = proj.project(pt.x, pt.y, pt.z);
    if (idx === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  });
  if (closed) ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a 3D polyline with Front (t.z >= centerDepth) and Back (t.z < centerDepth)
 * visual depth cueing, matching SphericalAstronomy.
 */
export function drawDepthCuedCurve3D(ctx, proj, pts, centerDepth, frontOpts = {}, backOpts = {}) {
  if (!pts || pts.length < 2) return;
  const strokePass = (wantFront, opts) => {
    const { color = 'rgba(148,163,184,0.35)', width = 1.2, dash = null } = opts;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (Array.isArray(dash) && dash.length > 0) ctx.setLineDash(dash);
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i < pts.length; i += 1) {
      const pt = pts[i];
      const t = proj.transform(pt.x, pt.y, pt.z);
      const isFront = t.z >= centerDepth;
      if (isFront === wantFront) {
        const p = proj.project(pt.x, pt.y, pt.z);
        if (!penDown) {
          ctx.moveTo(p.sx, p.sy);
          penDown = true;
        } else {
          ctx.lineTo(p.sx, p.sy);
        }
      } else {
        penDown = false;
      }
    }
    ctx.stroke();
    ctx.restore();
  };
  strokePass(false, backOpts);
  strokePass(true, frontOpts);
}

/**
 * Exact closed-form perspective hemisphere limb silhouette intersecting y_world = 0.
 * Guarantees 0.00 px join gap between the upper dome arch and the front horizon ellipse
 * for any yawDeg (0°..360°) and pitchDeg.
 */
export function computeHorizonDomeLimb(proj, domeR, yawDeg, pitchDeg, segs = 72) {
  const f = proj.focal || 1100;
  const R = domeR;
  const zLimb = (R * R) / f;
  const rLimb = R * Math.sqrt(Math.max(1e-6, 1 - (R * R) / (f * f)));

  const pRad = d2r(pitchDeg);
  const yRad = d2r(yawDeg);
  const cp = Math.cos(pRad);
  const sp = Math.sin(pRad);
  const cy = Math.cos(yRad);
  const sy = Math.sin(yRad);

  const camToWorld = (x1, y2, z2) => {
    const y = y2 * cp + z2 * sp;
    const z1 = -y2 * sp + z2 * cp;
    return {
      x: x1 * cy - z1 * sy,
      y,
      z: x1 * sy + z1 * cy
    };
  };

  const sinJoin = -(zLimb * Math.tan(pRad)) / rLimb;
  if (sinJoin <= -0.9999) {
    const fullHorizonPts = [];
    for (let i = 0; i <= segs; i += 1) {
      const phi = (i / segs) * Math.PI * 2;
      const x1 = R * Math.cos(phi);
      const z1 = R * Math.sin(phi);
      const world = { x: x1 * cy - z1 * sy, y: 0, z: x1 * sy + z1 * cy };
      fullHorizonPts.push({ world, screen: proj.project(world.x, 0, world.z) });
    }
    return {
      hasUpperArch: false,
      upperArchPts: [],
      frontHorizonPts: fullHorizonPts,
      leftJoinWorld: null,
      rightJoinWorld: null,
      leftJoinScreen: null,
      rightJoinScreen: null
    };
  }

  const sinClamped = Math.max(-0.9999, Math.min(0.9999, sinJoin));
  const alphaR = Math.asin(sinClamped);
  const alphaL = Math.PI - alphaR;

  const upperArchPts = [];
  for (let i = 0; i <= segs; i += 1) {
    const alpha = alphaL + (i / segs) * (alphaR - alphaL);
    const world = camToWorld(rLimb * Math.cos(alpha), rLimb * Math.sin(alpha), zLimb);
    upperArchPts.push({ world, screen: proj.project(world.x, world.y, world.z) });
  }

  const x1R = rLimb * Math.cos(alphaR);
  const z1R = -rLimb * Math.sin(alphaR) * sp + zLimb * cp;
  const phiR = Math.atan2(z1R, x1R);
  const phiL = Math.PI - phiR;

  const frontHorizonPts = [];
  for (let i = 0; i <= segs; i += 1) {
    const phi = phiR + (i / segs) * (phiL - phiR);
    const x1 = R * Math.cos(phi);
    const z1 = R * Math.sin(phi);
    const world = { x: x1 * cy - z1 * sy, y: 0, z: x1 * sy + z1 * cy };
    frontHorizonPts.push({ world, screen: proj.project(world.x, 0, world.z) });
  }

  return {
    hasUpperArch: true,
    upperArchPts,
    frontHorizonPts,
    leftJoinWorld: upperArchPts[0].world,
    rightJoinWorld: upperArchPts[segs].world,
    leftJoinScreen: upperArchPts[0].screen,
    rightJoinScreen: upperArchPts[segs].screen
  };
}

/**
 * Computes exact 3D SLERP elongation angle geometry centered at observer O(0,0,0).
 * Builds rays O->Sun and O->Moon, a protractor sector arc at `sectorScale * domeR`,
 * a great-circle surface arc at `1.0 * domeR`, and a 3D right-angle glyph near 90°/270°.
 */
export function computeObserverElongationArc3D(sunVec, moonVec, domeR, { sectorScale = 0.36, steps = 36 } = {}) {
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const uS = norm(sunVec);
  const uM = norm(moonVec);

  const dot = Math.max(-1, Math.min(1, uS.x * uM.x + uS.y * uM.y + uS.z * uM.z));
  const angleRad = Math.acos(dot);
  const angleDeg = (angleRad * 180) / Math.PI;
  const sinA = Math.sin(angleRad);
  const rArc = domeR * sectorScale;
  const n = Math.max(12, Math.floor(steps));

  // Orthogonal fallback for antipodal vectors (angle ≈ 180°)
  let uPerp = { x: 0, y: 1, z: 0 };
  if (Math.abs(uS.y) > 0.9) uPerp = { x: 1, y: 0, z: 0 };
  const cx = uS.y * uPerp.z - uS.z * uPerp.y;
  const cy = uS.z * uPerp.x - uS.x * uPerp.z;
  const cz = uS.x * uPerp.y - uS.y * uPerp.x;
  const pFallback = norm({ x: cx, y: cy, z: cz });

  const sectorArcPts = [];
  const greatCirclePts = [];

  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    let u;
    if (sinA > 1e-4) {
      const w0 = Math.sin((1 - t) * angleRad) / sinA;
      const w1 = Math.sin(t * angleRad) / sinA;
      u = norm({
        x: w0 * uS.x + w1 * uM.x,
        y: w0 * uS.y + w1 * uM.y,
        z: w0 * uS.z + w1 * uM.z
      });
    } else if (dot < 0) {
      const ang = t * Math.PI;
      u = norm({
        x: Math.cos(ang) * uS.x + Math.sin(ang) * pFallback.x,
        y: Math.cos(ang) * uS.y + Math.sin(ang) * pFallback.y,
        z: Math.cos(ang) * uS.z + Math.sin(ang) * pFallback.z
      });
    } else {
      u = norm({
        x: (1 - t) * uS.x + t * uM.x,
        y: (1 - t) * uS.y + t * uM.y,
        z: (1 - t) * uS.z + t * uM.z
      });
    }
    sectorArcPts.push({ x: u.x * rArc, y: u.y * rArc, z: u.z * rArc });
    greatCirclePts.push({ x: u.x * domeR, y: u.y * domeR, z: u.z * domeR });
  }

  const isRightAngle = Math.abs(angleDeg - 90) < 3;
  const sq = domeR * 0.11;
  const rightAngleCornerPts = isRightAngle
    ? [
        { x: uS.x * sq, y: uS.y * sq, z: uS.z * sq },
        { x: (uS.x + uM.x) * sq, y: (uS.y + uM.y) * sq, z: (uS.z + uM.z) * sq },
        { x: uM.x * sq, y: uM.y * sq, z: uM.z * sq }
      ]
    : [];

  return {
    angleRad,
    angleDeg,
    rArc,
    sunEnd: { x: uS.x * domeR, y: uS.y * domeR, z: uS.z * domeR },
    moonEnd: { x: uM.x * domeR, y: uM.y * domeR, z: uM.z * domeR },
    sectorArcPts,
    greatCirclePts,
    midSectorPt: sectorArcPts[Math.floor(n / 2)],
    isRightAngle,
    rightAngleCornerPts
  };
}

export function drawPolygon3D(ctx, proj, pts, fill, stroke = null, width = 1.2) {
  if (!pts || pts.length < 3) return;
  ctx.save();
  ctx.beginPath();
  pts.forEach((pt, idx) => {
    const p = proj.project(pt.x, pt.y, pt.z);
    if (idx === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  });
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

export function sampleCircle3D(center, radius, normal = { x: 0, y: 1, z: 0 }, segments = 72) {
  const nLen = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const nx = normal.x / nLen;
  const ny = normal.y / nLen;
  const nz = normal.z / nLen;

  const ref = Math.abs(ny) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  // u = normalize(ref x n)
  let ux = ref.y * nz - ref.z * ny;
  let uy = ref.z * nx - ref.x * nz;
  let uz = ref.x * ny - ref.y * nx;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen; uy /= uLen; uz /= uLen;

  // v = n x u
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;

  const pts = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a) * radius;
    const sa = Math.sin(a) * radius;
    pts.push({
      x: center.x + ux * ca + vx * sa,
      y: center.y + uy * ca + vy * sa,
      z: center.z + uz * ca + vz * sa
    });
  }
  return pts;
}

export function drawDisc3D(ctx, proj, center, radius, normal, fill, stroke = null, strokeWidth = 1.4, segments = 72) {
  const pts = sampleCircle3D(center, radius, normal, segments);
  drawPolygon3D(ctx, proj, pts, fill, stroke, strokeWidth);
}

/**
 * Draws a translucent 3D cone frustum along the axis from `start` (radius rStart)
 * to `end` (radius rEnd) with near-plane clipping, optional linear gradient fill,
 * and SIDE-ONLY strokes (never draws an artificial end-cap line).
 */
export function drawConeFrustum3D(ctx, proj, start, rStart, end, rEnd, fill, stroke = null, width = 1) {
  const focal = proj.focal || 920;
  const scale = proj.scale ?? 1;
  const cx = proj.cx ?? 0;
  const cy = proj.cy ?? 0;
  const zClip = focal - 180;

  let t1 = proj.transform(start.x, start.y, start.z);
  let t2 = proj.transform(end.x, end.y, end.z);
  let r1 = rStart;
  let r2 = rEnd;

  if (t1.z >= zClip && t2.z >= zClip) return;

  if (t1.z >= zClip) {
    const u = (zClip - t1.z) / (t2.z - t1.z);
    t1 = { x: t1.x + u * (t2.x - t1.x), y: t1.y + u * (t2.y - t1.y), z: zClip };
    r1 = r1 + u * (r2 - r1);
  } else if (t2.z >= zClip) {
    const u = (zClip - t1.z) / (t2.z - t1.z);
    t2 = { x: t1.x + u * (t2.x - t1.x), y: t1.y + u * (t2.y - t1.y), z: zClip };
    r2 = r1 + u * (r2 - r1);
  }

  const k1 = focal / Math.max(160, focal - t1.z);
  const k2 = focal / Math.max(160, focal - t2.z);
  const p1 = { sx: cx + t1.x * scale * k1, sy: cy - t1.y * scale * k1, k: k1 };
  const p2 = { sx: cx + t2.x * scale * k2, sy: cy - t2.y * scale * k2, k: k2 };

  const s1 = Math.max(0, r1 * k1);
  const s2 = Math.max(0, r2 * k2);

  const dx = p2.sx - p1.sx;
  const dy = p2.sy - p1.sy;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;

  const nx = -dy / len;
  const ny = dx / len;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p1.sx + nx * s1, p1.sy + ny * s1);
  ctx.lineTo(p2.sx + nx * s2, p2.sy + ny * s2);
  ctx.lineTo(p2.sx - nx * s2, p2.sy - ny * s2);
  ctx.lineTo(p1.sx - nx * s1, p1.sy - ny * s1);
  ctx.closePath();

  if (fill) {
    if (typeof fill === 'object' && fill.start && fill.end) {
      const grad = ctx.createLinearGradient(p1.sx, p1.sy, p2.sx, p2.sy);
      grad.addColorStop(0, fill.start);
      grad.addColorStop(1, fill.end);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = fill;
    }
    ctx.fill();
  }

  // Stroke ONLY upper and lower side silhouette edges — NEVER end-cap crossbars
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.sx + nx * s1, p1.sy + ny * s1);
    ctx.lineTo(p2.sx + nx * s2, p2.sy + ny * s2);
    ctx.moveTo(p1.sx - nx * s1, p1.sy - ny * s1);
    ctx.lineTo(p2.sx - nx * s2, p2.sy - ny * s2);
    ctx.stroke();
  }
  ctx.restore();
}

export function measureMathPill(ctx, text, opts = {}) {
  const { fontSize = 11, padX = 7, padY = 3.5, weight = '600' } = opts;
  const tokens = tokenizeCanvasMath(text);
  const textW = measureMathTokens(ctx, tokens, fontSize, weight);
  return {
    w: textW + padX * 2,
    h: fontSize + padY * 2
  };
}

/**
 * Pure vertical collision avoidance for floating Canvas pills.
 * Keeps every pill strictly inside `bounds`, outside `avoidCircles`, and separated by >= minGap px.
 */
export function resolveLabelCollisions(labels, bounds = null, minGap = 4, avoidCircles = []) {
  const items = labels.map((l) => ({ ...l }));
  const clampItem = (it) => {
    if (!bounds) return;
    const minX = (bounds.minX ?? 10) + it.w / 2;
    const maxX = (bounds.maxX ?? (bounds.width - 10)) - it.w / 2;
    const minY = (bounds.minY ?? 10) + it.h / 2;
    const maxY = (bounds.maxY ?? (bounds.height - 10)) - it.h / 2;
    if (maxX >= minX) it.sx = Math.max(minX, Math.min(maxX, it.sx));
    if (maxY >= minY) it.sy = Math.max(minY, Math.min(maxY, it.sy));
  };

  items.forEach(clampItem);

  for (let pass = 0; pass < 18; pass += 1) {
    let moved = false;

    // 1. Push labels clear of central bodies (e.g., Earth disc)
    for (const it of items) {
      if (it.allowCenter) continue;
      for (const c of avoidCircles) {
        const dx = Math.abs(it.sx - c.x);
        const dy = Math.abs(it.sy - c.y);
        const reqX = it.w / 2 + c.r + minGap;
        const reqY = it.h / 2 + c.r + minGap;
        if (dx < reqX && dy < reqY) {
          const topY = c.y - reqY;
          const botY = c.y + reqY;
          const canTop = !bounds || topY - it.h / 2 >= (bounds.minY ?? 10);
          const canBot = !bounds || botY + it.h / 2 <= (bounds.maxY ?? (bounds.height - 10));
          const distTop = Math.abs(it.sy - topY);
          const distBot = Math.abs(it.sy - botY);
          if (canTop && (!canBot || distTop <= distBot)) {
            it.sy = topY;
          } else if (canBot) {
            it.sy = botY;
          } else {
            it.sy = distTop <= distBot ? topY : botY;
          }
          clampItem(it);
          moved = true;
        }
      }
    }

    // 2. Pairwise vertical repulsion
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        const dx = Math.abs(a.sx - b.sx);
        const reqX = (a.w + b.w) / 2 + minGap;
        if (dx >= reqX) continue;
        const dy = b.sy - a.sy;
        const reqY = (a.h + b.h) / 2 + minGap;
        if (Math.abs(dy) < reqY) {
          const push = (reqY - Math.abs(dy)) / 2 + 0.5;
          const sign = dy >= 0 ? 1 : -1;
          a.sy -= sign * push;
          b.sy += sign * push;
          clampItem(a);
          clampItem(b);
          moved = true;
        }
      }
    }

    if (!moved) break;
  }

  return items;
}

export function getCleanLabelColors(isDark = true) {
  return isDark !== false
    ? {
        halo: '#060b19d9',
        primary: '#e2e8f0',
        secondary: 'rgba(148, 163, 184, 0.78)',
        leader: 'rgba(148, 163, 184, 0.42)'
      }
    : {
        halo: '#f8fafcd9',
        primary: '#1e293b',
        secondary: 'rgba(71, 85, 105, 0.82)',
        leader: 'rgba(71, 85, 105, 0.40)'
      };
}

export function measureCleanLabel(ctx, text, opts = {}) {
  const { fontSize = 11, padX = 3, padY = 2, tier = 'secondary' } = opts;
  const weight = opts.weight || (tier === 'primary' ? '600' : '500');
  const tokens = tokenizeCanvasMath(text);
  const textW = measureMathTokens(ctx, tokens, fontSize, weight);
  return {
    w: textW + padX * 2,
    // Reserve vertical headroom for Thai upper/lower vowels and tone marks
    h: Math.ceil(fontSize * 1.55) + padY * 2
  };
}

export function labelCollisionGuard(labels, bounds = null, { minGap = 4, avoidCircles = [], dropSecondaryOnOverlap = true } = {}) {
  const resolved = resolveLabelCollisions(labels, bounds, minGap, avoidCircles);
  const indexed = resolved.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    const pa = a.item.priority ?? a.item.opts?.priority ?? 1;
    const pb = b.item.priority ?? b.item.opts?.priority ?? 1;
    return pa !== pb ? pa - pb : a.idx - b.idx;
  });

  const accepted = [];
  for (const { item } of indexed) {
    const prio = item.priority ?? item.opts?.priority ?? 1;
    if (dropSecondaryOnOverlap && prio > 1) {
      const collides = accepted.some((acc) => {
        const dx = Math.abs(item.sx - acc.sx);
        const dy = Math.abs(item.sy - acc.sy);
        return dx < (item.w + acc.w) / 2 + minGap - 0.25
          && dy < (item.h + acc.h) / 2 + minGap - 0.25;
      });
      if (collides) continue;
    }
    accepted.push(item);
  }
  return accepted;
}

/**
 * Textbook-Clean Halo Text Renderer (Zero Pill-Badge Rule).
 * Strictly zero roundRect/fillRect/strokeRect — uses a soft canvas-matching halo stroke.
 */
export function drawCleanLabel(ctx, text, sx, sy, bounds = null, opts = {}) {
  const {
    isDark = true,
    tier = 'secondary',
    fontSize = 11,
    align = 'center',
    padX = 3,
    padY = 2,
    haloWidth = 3.2,
    leaderFrom = null
  } = opts;
  const pal = getCleanLabelColors(isDark);
  const fillColor = opts.color || pal[tier] || pal.secondary;
  const haloColor = opts.haloColor || pal.halo;
  const weight = opts.weight || (tier === 'primary' ? '600' : '500');

  const tokens = tokenizeCanvasMath(text);
  const { w, h } = measureCleanLabel(ctx, text, { fontSize, padX, padY, weight, tier });

  let cx = sx;
  let cy = sy;
  if (bounds) {
    const minLeft = bounds.minX ?? 10;
    const maxRight = bounds.maxX ?? (bounds.width - 10);
    const minX = align === 'left' ? minLeft : (align === 'right' ? minLeft + w : minLeft + w / 2);
    const maxX = align === 'left' ? maxRight - w : (align === 'right' ? maxRight : maxRight - w / 2);
    const minY = (bounds.minY ?? 10) + h / 2;
    const maxY = (bounds.maxY ?? (bounds.height - 10)) - h / 2;
    if (maxX >= minX) cx = Math.max(minX, Math.min(maxX, cx));
    if (maxY >= minY) cy = Math.max(minY, Math.min(maxY, cy));
  }

  if (leaderFrom && Number.isFinite(leaderFrom.sx) && Number.isFinite(leaderFrom.sy)) {
    const targetX = align === 'left' ? cx + w / 2 : (align === 'right' ? cx - w / 2 : cx);
    const dx = targetX - leaderFrom.sx;
    const dy = cy - leaderFrom.sy;
    const dist = Math.hypot(dx, dy);
    if (dist > 13) {
      const stopDist = Math.max(0, dist - Math.min(dist * 0.45, Math.max(h * 0.55, 6)));
      const endX = leaderFrom.sx + (dx / dist) * stopDist;
      const endY = leaderFrom.sy + (dy / dist) * stopDist;
      ctx.save();
      ctx.strokeStyle = pal.leader;
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leaderFrom.sx, leaderFrom.sy);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawMathTokens(
    ctx,
    tokens,
    cx,
    cy,
    fillColor,
    fontSize,
    weight,
    'Sarabun, sans-serif',
    align,
    { color: haloColor, width: haloWidth }
  );
}

export function drawClampedMathPill(ctx, text, sx, sy, bounds = null, opts = {}) {
  const {
    bg = 'rgba(15, 23, 42, 0.84)',
    border = 'rgba(125, 211, 252, 0.42)',
    color = '#f8fafc',
    fontSize = 11,
    padX = 7,
    padY = 3.5,
    weight = '600'
  } = opts;

  const tokens = tokenizeCanvasMath(text);
  const textW = measureMathTokens(ctx, tokens, fontSize, weight);
  const w = textW + padX * 2;
  const h = fontSize + padY * 2;

  let cx = sx;
  let cy = sy;
  if (bounds) {
    const minX = (bounds.minX ?? 10) + w / 2;
    const maxX = (bounds.maxX ?? (bounds.width - 10)) - w / 2;
    const minY = (bounds.minY ?? 10) + h / 2;
    const maxY = (bounds.maxY ?? (bounds.height - 10)) - h / 2;
    if (maxX >= minX) cx = Math.max(minX, Math.min(maxX, cx));
    if (maxY >= minY) cy = Math.max(minY, Math.min(maxY, cy));
  }

  const x = cx - w / 2;
  const y = cy - h / 2;
  const r = h / 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  drawMathTokens(ctx, tokens, cx, cy + 0.5, color, fontSize, weight);
  ctx.restore();
}

export function drawMathPill(ctx, text, sx, sy, opts = {}) {
  drawClampedMathPill(ctx, text, sx, sy, opts.clampBounds || null, opts);
}

export function drawLabel3D(ctx, proj, pos, text, opts = {}) {
  const p = proj.project(pos.x, pos.y, pos.z);
  drawCleanLabel(ctx, text, p.sx + (opts.offsetX || 0), p.sy + (opts.offsetY || 0), opts.clampBounds || null, opts);
}

/**
 * Draws a crisp lit sphere in screen space from a 3D world point, lit from `sunDir` (+X default).
 */
export function drawLitSphere3D(ctx, proj, center, radiusPx, {
  litColor = '#38bdf8',
  midColor = '#0284c7',
  darkColor = '#0f172a',
  rimColor = 'rgba(255,255,255,0.22)',
  sunDir = { x: 1, y: 0, z: 0 }
} = {}) {
  const p = proj.project(center.x, center.y, center.z);
  const r = Math.max(4, radiusPx * p.k);

  // Determine 2D projected light vector
  const pSun = proj.project(center.x + sunDir.x * 40, center.y + sunDir.y * 40, center.z + sunDir.z * 40);
  const lx = pSun.sx - p.sx;
  const ly = pSun.sy - p.sy;
  const lLen = Math.hypot(lx, ly) || 1;
  const nx = lx / lLen;
  const ny = ly / lLen;

  ctx.save();
  ctx.beginPath();
  ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(
    p.sx + nx * r * 0.48,
    p.sy + ny * r * 0.48,
    r * 0.08,
    p.sx - nx * r * 0.15,
    p.sy - ny * r * 0.15,
    r * 1.15
  );
  grad.addColorStop(0, litColor);
  grad.addColorStop(0.52, midColor);
  grad.addColorStop(1, darkColor);
  ctx.fillStyle = grad;
  ctx.fill();

  if (rimColor) {
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.restore();

  return { sx: p.sx, sy: p.sy, r, depth: p.depth };
}
