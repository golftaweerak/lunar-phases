/**
 * Lunar Phases & Eclipses — HTML5 Canvas 2D / 3D Renderer (v2)
 * Zero external libraries — uses projection3d.js & exact pure-math helpers.
 *
 * Key v2 Guarantees:
 * - True 50:50 perspective half-lit hemispheres on BOTH Earth and Moon (+X sunlight)
 * - Exact spherical half-ellipse lunar Terminator polygon (North-Up in orbit, Zenith-Up in sky)
 * - Natural full-disc lunar Maria + Earthshine on thin crescents
 * - Zero-gap elongation arc sweeping exactly to Moon's ecliptic radial line
 * - Exact Tidal Locking flag pointing dead-center at Earth
 * - Physically bounded Moon umbra cone (Perigee reaches Earth / Apogee stops short)
 * - Split solid (beta > 0) / dashed (beta < 0) nodal orbit ring
 * - Dedicated final label pass with viewport edge clamping
 */

import {
  MEAN_DISTANCE_KM,
  clamp,
  d2r,
  wrap360,
  wrap180,
  computeDiurnalArcPoints,
  computeTerminatorPoints,
  computeShadowMaskPoints,
  computeIllumination,
  computeOrbitMoonPos3D,
  computeOrbitPoint3D,
  getVisualEccentricity,
  computeTidalFlagVector,
  computeMoonShadowConeAtPhase,
  computeEarthUmbraVisualLength,
  computeTidalEllipsoidAxes,
  computeTrueScaleGeometry,
  REAL_ORBIT_E
} from './lunar-engine.js?v=62';
import {
  createProjector,
  drawLine3D,
  drawPolyline3D,
  drawDepthCuedCurve3D,
  computeHorizonDomeLimb,
  computeObserverElongationArc3D,
  drawDisc3D,
  drawConeFrustum3D,
  drawCleanLabel,
  measureCleanLabel,
  labelCollisionGuard,
  sampleCircle3D
} from './projection3d.js?v=62';
import { tokenizeCanvasMath, drawMathTokens } from './math-render.js?v=62';
import { getGeoData, bakePhysicalEarthTextures, bakePhysicalEarthTexturesAsync } from '../share/realworld/cartography-engine.js?v=13';
import { renderLunarOrbit3D, renderLunarCloseUp3D, setAstroHiResCallback } from '../share/realworld/astro-bodies-3d.js?v=13';
import { getPlanetImage, getPlanetNightImage } from '../share/realworld/solar-system-atlas.js?v=13';
import { drawDeepSpaceBackdrop2D, drawTexturedPlanet2D, drawSun2D } from '../share/realworld/astro-canvas-2d.js?v=13';
import {
  renderLunarOrbitRibbon3D,
  renderTotalEclipseCorona3D,
  bakeOrthoNearSideMoonCanvas,
  buildAtlasEarthTextures
} from './lunar-v4-fx.js?v=62';

let cachedEarthTex = null;
let cachedAtlasEarthTex = null;
let earthHiResScheduled = false;
function getEarthTexturesFor3D() {
  const dayImg = getPlanetImage('earth_day', () => {
    cachedAtlasEarthTex = null;
    onMoonTexLoadedCb?.();
  });
  const nightImg = getPlanetNightImage(() => {
    cachedAtlasEarthTex = null;
    onMoonTexLoadedCb?.();
  });
  if (dayImg && dayImg.naturalWidth > 0) {
    cachedAtlasEarthTex = buildAtlasEarthTextures(dayImg, nightImg, cachedEarthTex);
    if (cachedAtlasEarthTex) return cachedAtlasEarthTex;
  }
  if (cachedEarthTex) return cachedEarthTex;
  if (!getGeoData().ready) return null;
  try {
    // Stage 1: fast synchronous low-res bake (< 25ms) for immediate interactive First Paint
    cachedEarthTex = bakePhysicalEarthTextures(256, 128);
    // Stage 2: non-blocking idle-chunked 1024x512 upgrade
    if (!earthHiResScheduled) {
      earthHiResScheduled = true;
      setTimeout(() => {
        bakePhysicalEarthTexturesAsync(1024, 512, { sliceBudgetMs: 10 })
          .then((hiRes) => {
            if (hiRes) {
              cachedEarthTex = hiRes;
              onMoonTexLoadedCb?.();
            }
          })
          .catch(() => {});
      }, 40);
    }
    return cachedEarthTex;
  } catch {
    return null;
  }
}

// Deterministic starfield (zero flicker)
const STARS = (() => {
  const arr = [];
  let s = 42197;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 120; i += 1) {
    arr.push({
      x: rnd(),
      y: rnd(),
      r: 0.6 + rnd() * 1.35,
      a: 0.18 + rnd() * 0.65
    });
  }
  return arr;
})();

// Cached NASA LRO Near-Side orthographic canvas baked from share/assets/planets/moon_lro.webp
let moonTexImg = null;
let onMoonTexLoadedCb = null;

export function setMoonTextureLoadCallback(cb) {
  onMoonTexLoadedCb = typeof cb === 'function' ? cb : null;
  setAstroHiResCallback(onMoonTexLoadedCb);
}

function ensureMoonTexture() {
  if (moonTexImg && moonTexImg.complete && moonTexImg.naturalWidth > 0) return moonTexImg;
  const equirect = getPlanetImage('moon_lro', () => {
    moonTexImg = null;
    onMoonTexLoadedCb?.();
  });
  if (equirect && equirect.naturalWidth > 0) {
    moonTexImg = bakeOrthoNearSideMoonCanvas(equirect, 512);
    return moonTexImg;
  }
  return null;
}

// Natural irregular Maria polygons distributed across the full near-side disc
const MARIA_POLYGONS = [
  // Oceanus Procellarum (west)
  [[-0.78, -0.35], [-0.52, -0.58], [-0.28, -0.45], [-0.34, -0.10], [-0.24, 0.22], [-0.46, 0.36], [-0.72, 0.14], [-0.84, -0.08]],
  // Mare Imbrium (NW)
  [[-0.44, -0.56], [-0.14, -0.66], [0.06, -0.48], [0.02, -0.22], [-0.26, -0.18], [-0.42, -0.34]],
  // Mare Serenitatis (N-central-east)
  [[0.08, -0.44], [0.26, -0.54], [0.42, -0.38], [0.34, -0.16], [0.12, -0.14], [0.02, -0.28]],
  // Mare Tranquillitatis (E-central)
  [[0.16, -0.10], [0.42, -0.14], [0.58, 0.04], [0.44, 0.20], [0.20, 0.16], [0.08, 0.02]],
  // Mare Crisium (far E)
  [[0.62, -0.28], [0.78, -0.24], [0.80, -0.06], [0.64, -0.04], [0.56, -0.16]],
  // Mare Fecunditatis (SE)
  [[0.46, 0.16], [0.68, 0.12], [0.74, 0.36], [0.54, 0.44], [0.38, 0.32]],
  // Mare Nubium / Cognitum (SW)
  [[-0.38, 0.16], [-0.10, 0.12], [0.04, 0.32], [-0.12, 0.52], [-0.36, 0.44], [-0.46, 0.30]]
];

const CRATERS = [
  { x: -0.10, y: 0.62, r: 0.05, ray: true }, // Tycho
  { x: -0.36, y: -0.02, r: 0.042, ray: false }, // Copernicus
  { x: -0.60, y: -0.04, r: 0.032, ray: false }, // Kepler
  { x: 0.26, y: 0.42, r: 0.038, ray: false },
  { x: 0.02, y: -0.04, r: 0.03, ray: false },
  { x: 0.48, y: -0.46, r: 0.034, ray: false }
];

// Real 3D spherical (latDeg, lonDeg) landmass clusters — never flip across camera views!
const EARTH_CONTINENT_SPOTS_3D = [
  // Asia / Thailand / SE Asia
  { lat: 14, lon: 101, r: 0.20 }, { lat: 26, lon: 108, r: 0.24 }, { lat: 38, lon: 92, r: 0.26 },
  { lat: 48, lon: 68, r: 0.25 }, { lat: 22, lon: 78, r: 0.21 }, { lat: 55, lon: 112, r: 0.22 },
  // Europe & Africa
  { lat: 48, lon: 14, r: 0.19 }, { lat: 28, lon: 16, r: 0.26 }, { lat: 6, lon: 22, r: 0.25 },
  { lat: -18, lon: 24, r: 0.21 },
  // North & South America
  { lat: 42, lon: -96, r: 0.27 }, { lat: 56, lon: -112, r: 0.22 }, { lat: 18, lon: -98, r: 0.15 },
  { lat: -12, lon: -58, r: 0.24 }, { lat: -34, lon: -66, r: 0.17 },
  // Australia
  { lat: -25, lon: 134, r: 0.21 }
];

// Real 3D spherical city light coordinates (drawn STRICTLY on night side pt.x < 0 & front hemisphere)
const EARTH_CITIES_3D = [
  { lat: 13.7, lon: 100.5, r: 1.5 }, // Bangkok
  { lat: 35.6, lon: 139.7, r: 1.6 }, // Tokyo
  { lat: 31.2, lon: 121.5, r: 1.5 }, // Shanghai
  { lat: 28.6, lon: 77.2, r: 1.5 },  // Delhi
  { lat: 51.5, lon: -0.1, r: 1.5 },  // London
  { lat: 48.8, lon: 2.3, r: 1.3 },   // Paris
  { lat: 30.0, lon: 31.2, r: 1.4 },  // Cairo
  { lat: 40.7, lon: -74.0, r: 1.7 }, // New York
  { lat: 34.0, lon: -118.2, r: 1.5 }, // Los Angeles
  { lat: -23.5, lon: -46.6, r: 1.4 }, // Sao Paulo
  { lat: -33.8, lon: 151.2, r: 1.3 }  // Sydney
];

let backdropCache = { canvas: null, width: 0, height: 0, dpr: 0, isDark: null };
let lastInsetHitBoxes = { mode: 'pill', expanded: false, isCompactViewport: false, toggleBtn: null, collapseBtn: null, card: null };

export function getLastInsetHitBoxes() {
  return lastInsetHitBoxes;
}

function paintBackdropContent(ctx, width, height) {
  // Always render Deep-Space Observatory backdrop in BOTH Dark & Light modes
  drawDeepSpaceBackdrop2D(ctx, width, height, { printWhite: false, starCount: 115, nebula: true });
}

function drawBackdrop(ctx, width, height, isDark, dpr = 1) {
  if (typeof document === 'undefined') {
    paintBackdropContent(ctx, width, height, isDark);
    return;
  }
  const cacheDpr = Math.max(1, Math.min(2, dpr || 1));
  if (
    !backdropCache.canvas
    || backdropCache.width !== width
    || backdropCache.height !== height
    || backdropCache.dpr !== cacheDpr
    || backdropCache.isDark !== isDark
  ) {
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(width * cacheDpr));
    off.height = Math.max(1, Math.round(height * cacheDpr));
    const octx = off.getContext('2d');
    if (octx) {
      octx.setTransform(cacheDpr, 0, 0, cacheDpr, 0, 0);
      paintBackdropContent(octx, width, height, isDark);
      backdropCache = { canvas: off, width, height, dpr: cacheDpr, isDark };
    } else {
      paintBackdropContent(ctx, width, height, isDark);
      return;
    }
  }
  ctx.drawImage(backdropCache.canvas, 0, 0, width, height);
}

/**
 * Exact 50:50 perspective half-lit sphere illuminated by parallel rays from +X.
 * Computes the camera-space direction of sunlight (lx, ly, lz) so the lit hemisphere
 * always faces the Sun accurately across ALL 3D orbits and top-down North views.
 */
function drawHalfLitSphere3D(ctx, proj, center, radiusPx, {
  darkFill = '#0a1222',
  litColorA = '#f8fafc',
  litColorB = '#cbd5e1',
  rimColor = 'rgba(226, 232, 240, 0.5)',
  rimWidth = 1.2,
  isEarth = false,
  eclipseKind = 'none',
  minScreenRadius = 8
} = {}) {
  const p = proj.project(center.x, center.y, center.z);
  const r = Math.max(minScreenRadius, radiusPx * p.k * (proj.scale ?? 1));

  // Transform parallel sun direction (+1, 0, 0) into camera space
  const tOrigin = proj.transform(0, 0, 0);
  const tSun = proj.transform(1, 0, 0);
  const lx = tSun.x - tOrigin.x;
  const ly = -(tSun.y - tOrigin.y); // Canvas +Y is down
  const lz = tSun.z - tOrigin.z; // +z toward camera
  const lLen = Math.hypot(lx, ly, lz) || 1;
  const ux = lx / lLen;
  const uy = ly / lLen;
  const uz = lz / lLen;

  const rotAngle = Math.atan2(uy, ux);
  const termRx = Math.abs(uz) * r;

  ctx.save();
  ctx.translate(p.sx, p.sy);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();

  // 1. Night hemisphere base across full circle
  ctx.fillStyle = darkFill;
  ctx.fillRect(-r - 1, -r - 1, r * 2 + 2, r * 2 + 2);

  // Rotate so +X points directly toward incoming sunlight
  ctx.save();
  ctx.rotate(rotAngle);

  // 2. Construct EXACT 50:50 spherical terminator polygon
  if (eclipseKind === 'lunar-total') {
    const blood = ctx.createLinearGradient(r, 0, -r, 0);
    blood.addColorStop(0, '#c2410c');
    blood.addColorStop(0.55, '#9a3412');
    blood.addColorStop(1, '#431407');
    ctx.fillStyle = blood;
    ctx.fillRect(-r - 1, -r - 1, r * 2 + 2, r * 2 + 2);
  } else {
    ctx.beginPath();
    // Outer bright limb (+X semicircle) from top (0, -r) -> (+r, 0) -> bottom (0, +r)
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    if (uz >= 0) {
      // Sun partly on camera-facing side -> lit wraps slightly past center
      ctx.ellipse(0, 0, Math.max(0.4, termRx), r, 0, Math.PI / 2, -Math.PI / 2, false);
    } else {
      // Sun partly behind plane -> lit curves slightly into +X side
      ctx.ellipse(0, 0, Math.max(0.4, termRx), r, 0, Math.PI / 2, -Math.PI / 2, true);
    }
    ctx.closePath();

    const litGrad = ctx.createLinearGradient(r, 0, -r * 0.4, 0);
    litGrad.addColorStop(0, litColorA);
    litGrad.addColorStop(1, litColorB);
    ctx.fillStyle = litGrad;
    ctx.fill();

    // Crisp terminator line on Earth so day/night boundary is unmistakable
    if (isEarth) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(0.4, termRx), r, 0, -Math.PI / 2, Math.PI / 2, uz < 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Partial lunar eclipse red umbra shadow slice
  if (eclipseKind === 'lunar-partial') {
    ctx.beginPath();
    ctx.arc(-r * 0.45, 0, r * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(124, 45, 18, 0.72)';
    ctx.fill();
  }

  ctx.restore(); // end rotate
  ctx.restore(); // end clip

  // Outer sphere rim
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = rimWidth;
  ctx.stroke();

  ctx.restore();
  return { sx: p.sx, sy: p.sy, r, depth: p.depth };
}

/**
 * Draws realistic 2D lunar disc with exact spherical half-ellipse Terminator
 * computed by pure-math `computeTerminatorPoints(elongationDeg, radius, 64)`.
 */
export function drawMoonDiscPhase(ctx, cx, cy, radius, elongationDeg, {
  rotationRad = 0,
  surfaceYawRad = 0,
  eclipse = null,
  showTexture = true,
  isDark = true,
  dpr = 1,
  prefer2D = false
} = {}) {
  const psi = wrap360(elongationDeg);

  // WebGL2 3D high-resolution Moon (using NASA LRO atlas) / Blood Moon / Solar Corona close-up
  if (showTexture && !prefer2D && !_activePrefer2D && radius >= 10) {
    if (eclipse && eclipse.isSolar && eclipse.kind === 'solar-total') {
      renderTotalEclipseCorona3D(ctx, cx, cy, radius, { isDark: true, dpr });
    }
    const texImg3D = ensureMoonTexture();
    const cu = renderLunarCloseUp3D(ctx, cx, cy, radius, psi, {
      rotationRad, surfaceYawRad, eclipse, isDark, dpr, moonPhotoImg: texImg3D
    });
    if (cu.rendered) {
      if (!(eclipse && eclipse.isSolar && eclipse.kind !== 'none')) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = isDark ? 'rgba(186, 230, 253, 0.36)' : 'rgba(15, 23, 42, 0.32)';
        ctx.lineWidth = Math.max(0.9, radius * 0.024);
        ctx.stroke();
        ctx.restore();
      }
      return;
    }
  }

  ctx.save();
  ctx.translate(cx, cy);

  // Solar eclipse PiP rendering
  if (eclipse && eclipse.isSolar && eclipse.kind !== 'none') {
    const sunR = radius * 0.85;
    if (eclipse.kind === 'solar-total') {
      drawSun2D(ctx, 0, 0, sunR * 1.04, { printWhite: false });
      const corona = ctx.createRadialGradient(0, 0, sunR * 0.9, 0, 0, radius * 1.46);
      corona.addColorStop(0, 'rgba(255, 244, 214, 0.95)');
      corona.addColorStop(0.28, 'rgba(251, 191, 36, 0.42)');
      corona.addColorStop(0.62, 'rgba(125, 211, 252, 0.16)');
      corona.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.46, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, sunR + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fffbeb';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, sunR * 1.03, 0, Math.PI * 2);
      ctx.fillStyle = '#070b14';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.52)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (eclipse.kind === 'solar-annular') {
      const glow = ctx.createRadialGradient(0, 0, sunR * 0.78, 0, 0, radius * 1.28);
      glow.addColorStop(0, 'rgba(251, 191, 36, 0.75)');
      glow.addColorStop(0.55, 'rgba(245, 158, 11, 0.24)');
      glow.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.28, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, sunR, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, sunR * 0.85, 0, Math.PI * 2);
      ctx.fillStyle = '#070b14';
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, sunR, 0, Math.PI * 2);
      const sg = ctx.createRadialGradient(-sunR * 0.2, -sunR * 0.2, sunR * 0.1, 0, 0, sunR);
      sg.addColorStop(0, '#fef9c3');
      sg.addColorStop(0.7, '#facc15');
      sg.addColorStop(1, '#f59e0b');
      ctx.fillStyle = sg;
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, sunR + 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(sunR * 0.6, -sunR * 0.38, sunR * 0.94, 0, Math.PI * 2);
      ctx.fillStyle = '#070b14';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // Rotate whole disc (0 = standard North-Up)
  ctx.rotate(-rotationRad);

  // Clip strictly to circular disc
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();

  const texImg = showTexture ? ensureMoonTexture() : null;

  if (texImg) {
    // 1. Real NASA LRO Near-Side orthographic albedo photo
    ctx.drawImage(texImg, -radius, -radius, radius * 2, radius * 2);

    // 2. Subtle spherical limb darkening for 3D depth
    const limbGrad = ctx.createRadialGradient(0, 0, radius * 0.68, 0, 0, radius);
    limbGrad.addColorStop(0, 'rgba(8, 15, 30, 0)');
    limbGrad.addColorStop(1, 'rgba(6, 12, 24, 0.28)');
    ctx.fillStyle = limbGrad;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

    // 3. Lunar Eclipse tint (multiply copper-red over real NASA maria!)
    if (eclipse && eclipse.isLunar) {
      if (eclipse.kind === 'lunar-total') {
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        const redGrad = ctx.createRadialGradient(-radius * 0.16, radius * 0.12, radius * 0.1, 0, 0, radius * 1.15);
        redGrad.addColorStop(0, '#ea580c');
        redGrad.addColorStop(0.62, '#9a3412');
        redGrad.addColorStop(1, '#5c1d0c');
        ctx.fillStyle = redGrad;
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
        ctx.restore();
        ctx.fillStyle = 'rgba(154, 52, 18, 0.28)';
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      } else if (eclipse.kind === 'lunar-partial') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(-radius * 0.54, radius * 0.14, radius * 0.90, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(-radius * 0.54, radius * 0.14, radius * 0.90, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(67, 20, 7, 0.42)';
        ctx.fill();
      } else if (eclipse.kind === 'lunar-penumbral') {
        ctx.fillStyle = 'rgba(51, 65, 85, 0.28)';
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      }
    }

    // 4. Translucent Shadow Mask Polygon over dark hemisphere (revealing faint Earthshine craters)
    const shadow = computeShadowMaskPoints(psi, radius, 64);
    const k = computeIllumination(psi);
    if (shadow.mode === 'full-dark') {
      ctx.fillStyle = 'rgba(12, 20, 38, 0.86)';
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    } else if (shadow.mode === 'shadow' && shadow.points.length >= 3) {
      const shadowAlpha = k < 0.25 ? 0.83 : 0.91;
      ctx.beginPath();
      shadow.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.fillStyle = `rgba(7, 12, 24, ${shadowAlpha})`;
      ctx.fill();

      // Soft 2-3px photographic terminator feather along the inner ellipse arc
      const termStartIdx = Math.floor(shadow.points.length / 2);
      ctx.save();
      ctx.beginPath();
      for (let i = termStartIdx; i < shadow.points.length; i += 1) {
        const pt = shadow.points[i];
        if (i === termStartIdx) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(7, 12, 24, 0.34)';
      ctx.lineWidth = Math.max(2.4, radius * 0.08);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(7, 12, 24, 0.45)';
      ctx.lineWidth = Math.max(1.4, radius * 0.04);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Fallback procedural Moon disc (Node tests / before photo finishes loading)
    const earthshineAmt = psi < 70 || psi > 290 ? 0.18 : 0.06;
    ctx.fillStyle = isDark ? '#0e1626' : '#1f2c42';
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    if (earthshineAmt > 0.06) {
      ctx.fillStyle = `rgba(125, 211, 252, ${earthshineAmt})`;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    }

    const term = computeTerminatorPoints(psi, radius, 64);
    if (term.mode === 'full') {
      const fg = ctx.createRadialGradient(-radius * 0.14, -radius * 0.16, radius * 0.08, 0, 0, radius * 1.1);
      fg.addColorStop(0, '#f8fafc');
      fg.addColorStop(0.7, '#dce6f2');
      fg.addColorStop(1, '#b6c5d8');
      ctx.fillStyle = fg;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    } else if (term.mode === 'phase' && term.points.length >= 3) {
      ctx.beginPath();
      term.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();

      const gradDir = term.litSide === 'right' ? 1 : -1;
      const lg = ctx.createLinearGradient(gradDir * radius, 0, -gradDir * radius * 0.65, 0);
      lg.addColorStop(0, '#f8fafc');
      lg.addColorStop(0.6, '#e2e8f0');
      lg.addColorStop(1, '#c5d2e2');
      ctx.fillStyle = lg;
      ctx.fill();
    }

    if (showTexture) {
      for (const poly of MARIA_POLYGONS) {
        ctx.beginPath();
        poly.forEach((pt, i) => {
          const px = pt[0] * radius;
          const py = pt[1] * radius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(51, 65, 85, 0.24)';
        ctx.fill();
      }
      for (const c of CRATERS) {
        ctx.beginPath();
        ctx.arc(c.x * radius, c.y * radius, c.r * radius, 0, Math.PI * 2);
        if (c.ray) {
          ctx.fillStyle = 'rgba(248, 250, 252, 0.32)';
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.28)';
        ctx.lineWidth = Math.max(0.6, radius * 0.022);
        ctx.stroke();
      }
    }

    if (eclipse && eclipse.isLunar) {
      if (eclipse.kind === 'lunar-total') {
        const redGrad = ctx.createRadialGradient(-radius * 0.16, radius * 0.12, radius * 0.1, 0, 0, radius * 1.18);
        redGrad.addColorStop(0, 'rgba(194, 65, 12, 0.72)');
        redGrad.addColorStop(0.6, 'rgba(154, 52, 18, 0.80)');
        redGrad.addColorStop(1, 'rgba(67, 20, 7, 0.88)');
        ctx.fillStyle = redGrad;
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      } else if (eclipse.kind === 'lunar-partial') {
        ctx.beginPath();
        ctx.arc(-radius * 0.56, radius * 0.14, radius * 0.90, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(124, 45, 18, 0.76)';
        ctx.fill();
      } else if (eclipse.kind === 'lunar-penumbral') {
        ctx.fillStyle = 'rgba(51, 65, 85, 0.30)';
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      }
    }
  }

  ctx.restore(); // end clip

  // Outer crisp rim
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = isDark ? 'rgba(186, 230, 253, 0.42)' : 'rgba(15, 23, 42, 0.38)';
  ctx.lineWidth = Math.max(1, radius * 0.032);
  ctx.stroke();

  ctx.restore();
}

function pitchDegSafe(v) {
  return Number.isFinite(v) ? v : 28;
}

function queueCleanLabel3D(queue, proj, pos, text, opts = {}) {
  const p = proj.project(pos.x, pos.y, pos.z);
  queue.push({
    sx: p.sx + (opts.offsetX || 0),
    sy: p.sy + (opts.offsetY || 0),
    text,
    opts
  });
}

function queueRadialCleanLabel(queue, proj, pos, origin, text, opts = {}) {
  const pPos = proj.project(pos.x, pos.y, pos.z);
  const pOri = proj.project(origin.x, origin.y, origin.z);
  let dx = pPos.sx - pOri.sx;
  let dy = pPos.sy - pOri.sy;
  const len = Math.hypot(dx, dy);
  if (len > 1e-3) {
    dx /= len;
    dy /= len;
  } else {
    dx = 0;
    dy = -1;
  }
  const radialOffsetPx = opts.radialOffsetPx ?? 13;
  queue.push({
    sx: pPos.sx + dx * radialOffsetPx + (opts.offsetX || 0),
    sy: pPos.sy + dy * radialOffsetPx + (opts.offsetY || 0),
    text,
    opts: {
      ...opts,
      leaderFrom: opts.useLeader ? { sx: pPos.sx, sy: pPos.sy } : null
    }
  });
}

function drawAnchorDot(ctx, proj, pos, color, radius = 2.8, strokeColor = null) {
  const p = proj.project(pos.x, pos.y, pos.z);
  ctx.save();
  ctx.beginPath();
  ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function computeViewportEdgeHit(p0, pDir, width, height) {
  const dx = pDir.sx - p0.sx;
  const dy = pDir.sy - p0.sy;
  if (Math.hypot(dx, dy) < 2) {
    return { x: width, y: Math.max(0, Math.min(height, p0.sy)) };
  }
  let tMin = Infinity;
  if (dx > 1e-4) tMin = Math.min(tMin, (width - p0.sx) / dx);
  else if (dx < -1e-4) tMin = Math.min(tMin, -p0.sx / dx);
  if (dy > 1e-4) tMin = Math.min(tMin, (height - p0.sy) / dy);
  else if (dy < -1e-4) tMin = Math.min(tMin, -p0.sy / dy);
  if (!Number.isFinite(tMin) || tMin <= 0) {
    return { x: width, y: Math.max(0, Math.min(height, p0.sy)) };
  }
  return {
    x: Math.max(0, Math.min(width, p0.sx + dx * tMin)),
    y: Math.max(0, Math.min(height, p0.sy + dy * tMin))
  };
}

function drawSunRaysAndShadows(ctx, proj, width, height, moonPos, earthR, moonR, orbitR, state, solved, pitchDeg, labelQueue, isDark) {
  // Dynamic Sun glow anchored to projected (+1, 0, 0) direction hitting viewport edge
  const p0 = proj.project(0, 0, 0);
  const pSunDir = proj.project(orbitR * 1.6, 0, 0);
  const edge = computeViewportEdgeHit(p0, pSunDir, width, height);
  const glowGrad = ctx.createRadialGradient(edge.x, edge.y, 10, edge.x, edge.y, Math.max(width, height) * 0.42);
  glowGrad.addColorStop(0, isDark ? 'rgba(251, 191, 36, 0.42)' : 'rgba(245, 158, 11, 0.30)');
  glowGrad.addColorStop(0.45, isDark ? 'rgba(245, 158, 11, 0.09)' : 'rgba(251, 191, 36, 0.09)');
  glowGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.save();
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // Parallel incoming solar rays from +X toward -X
  const rayYs = [-earthR * 1.7, 0, earthR * 1.7];
  const rayZs = [-orbitR * 0.54, 0, orbitR * 0.54];
  const rayColor = isDark ? 'rgba(253, 224, 71, 0.46)' : 'rgba(217, 119, 6, 0.50)';
  for (const rz of rayZs) {
    for (const ry of (rz === 0 ? rayYs : [0])) {
      const a = { x: orbitR * 1.44, y: ry, z: rz };
      const b = { x: orbitR * 1.03, y: ry, z: rz };
      drawLine3D(ctx, proj, a, b, rayColor, 1.5);
      const p1 = proj.project(a.x, a.y, a.z);
      const p2 = proj.project(b.x, b.y, b.z);
      const ang = Math.atan2(p2.sy - p1.sy, p2.sx - p1.sx);
      ctx.save();
      ctx.fillStyle = rayColor;
      ctx.beginPath();
      ctx.moveTo(p2.sx, p2.sy);
      ctx.lineTo(p2.sx - Math.cos(ang - 0.4) * 7, p2.sy - Math.sin(ang - 0.4) * 7);
      ctx.lineTo(p2.sx - Math.cos(ang + 0.4) * 7, p2.sy - Math.sin(ang + 0.4) * 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Earth Penumbra & Tapered Umbra shadow cones (real ~3.4x orbit length, NO end-cap stroke!)
  const earthShadow = computeEarthUmbraVisualLength(orbitR, earthR);
  drawConeFrustum3D(
    ctx, proj,
    { x: 0, y: 0, z: 0 }, earthR * 1.02,
    { x: -earthShadow.penumbraLen, y: 0, z: 0 }, earthShadow.penumbraEndR,
    {
      start: isDark ? 'rgba(15, 23, 42, 0.28)' : 'rgba(71, 85, 105, 0.16)',
      end: isDark ? 'rgba(15, 23, 42, 0.0)' : 'rgba(71, 85, 105, 0.0)'
    },
    isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(71, 85, 105, 0.22)',
    0.9
  );
  drawConeFrustum3D(
    ctx, proj,
    { x: 0, y: 0, z: 0 }, earthR * 0.98,
    { x: -earthShadow.umbraLen, y: 0, z: 0 }, 0,
    {
      start: isDark ? 'rgba(2, 6, 18, 0.68)' : 'rgba(30, 41, 59, 0.34)',
      end: isDark ? 'rgba(2, 6, 18, 0.06)' : 'rgba(30, 41, 59, 0.04)'
    },
    isDark ? 'rgba(248, 113, 113, 0.36)' : 'rgba(220, 38, 38, 0.28)',
    1.05
  );

  // Earth Shadow Cross-Section Rings at Lunar Orbit Distance (x = -orbitR)
  // Show ONLY in oblique 3D views (12° <= |pitchDeg| <= 68° and |lx| >= 0.45)
  const tOrigCam = proj.transform(0, 0, 0);
  const tAxisX = proj.transform(1, 0, 0);
  const axisXLen = Math.hypot(tAxisX.x - tOrigCam.x, tAxisX.y - tOrigCam.y, tAxisX.z - tOrigCam.z) || 1;
  const absLx = Math.abs((tAxisX.x - tOrigCam.x) / axisXLen);
  const absPitch = Math.abs(pitchDeg);
  if (absPitch >= 12 && absPitch <= 68 && absLx >= 0.45 && (state.layers.nodePlane || Math.abs(wrap180(solved.elongationDeg - 180)) < 40)) {
    const ringCenter = { x: -orbitR, y: 0, z: 0 };
    const ringNormal = { x: 1, y: 0, z: 0 };
    const penPts = sampleCircle3D(ringCenter, earthShadow.penumbraRadiusAtOrbit, ringNormal, 48);
    drawPolyline3D(ctx, proj, penPts, isDark ? 'rgba(148, 163, 184, 0.38)' : 'rgba(71, 85, 105, 0.36)', 1.1, { closed: true, dash: [3, 4] });
    const umbPts = sampleCircle3D(ringCenter, earthShadow.umbraRadiusAtOrbit, ringNormal, 48);
    drawPolyline3D(ctx, proj, umbPts, isDark ? 'rgba(248, 113, 113, 0.78)' : 'rgba(220, 38, 38, 0.70)', 1.6, { closed: true, dash: [4, 3] });
  }

  // Continuous Moon Penumbra & Umbra shadow cones across ALL 0°..360° (no jump at psi = 90°/270°!)
  const { umbraLen, penumbraLen, reachesEarthSurface } = computeMoonShadowConeAtPhase(
    solved.distanceKm,
    solved.elongationDeg,
    orbitR,
    earthR
  );

  drawConeFrustum3D(
    ctx, proj,
    moonPos, moonR * 1.02,
    { x: moonPos.x - penumbraLen, y: moonPos.y, z: moonPos.z }, moonR * 2.0,
    {
      start: isDark ? 'rgba(15, 23, 42, 0.22)' : 'rgba(71, 85, 105, 0.12)',
      end: 'rgba(15, 23, 42, 0.0)'
    },
    isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(71, 85, 105, 0.18)',
    0.8
  );
  drawConeFrustum3D(
    ctx, proj,
    moonPos, moonR * 0.96,
    { x: moonPos.x - umbraLen, y: moonPos.y, z: moonPos.z }, 0,
    {
      start: isDark ? 'rgba(2, 6, 18, 0.74)' : 'rgba(15, 23, 42, 0.36)',
      end: isDark ? 'rgba(2, 6, 18, 0.10)' : 'rgba(15, 23, 42, 0.04)'
    },
    isDark ? 'rgba(251, 191, 36, 0.44)' : 'rgba(217, 119, 6, 0.38)',
    1.0
  );

  // Faint antumbra continuation when Apogee tip ends short of Earth near New Moon
  if (!reachesEarthSurface && moonPos.x > earthR && Math.abs(moonPos.z) < orbitR * 0.35) {
    const tipPt = { x: moonPos.x - umbraLen, y: moonPos.y, z: moonPos.z };
    const earthPt = { x: earthR, y: moonPos.y, z: moonPos.z };
    if (tipPt.x > earthPt.x) {
      drawLine3D(ctx, proj, tipPt, earthPt, isDark ? 'rgba(251, 191, 36, 0.45)' : 'rgba(217, 119, 6, 0.45)', 1.2, [3, 3]);
    }
  }

  const isSideView = Math.abs(pitchDeg) < 14;
  // Frameless Sun label beside outer bottom/right solar arrow (never crosses orbit line)
  queueCleanLabel3D(labelQueue, proj, { x: orbitR * 1.24, y: isSideView ? earthR * 1.85 : -earthR * 2.15, z: orbitR * 0.54 }, 'แสงอาทิตย์', {
    isDark,
    tier: 'secondary',
    fontSize: 10,
    priority: 2
  });
}

function computeEllipsoidViewSilhouette(proj, a, b, c, peakAngleDeg, segs = 72) {
  const t0 = proj.transform(0, 0, 0);
  const tx = proj.transform(1, 0, 0);
  const ty = proj.transform(0, 1, 0);
  const tz = proj.transform(0, 0, 1);
  // Orthogonal camera basis in world space (rows of rotation matrix R)
  const cxW = { x: tx.x - t0.x, y: ty.x - t0.x, z: tz.x - t0.x };
  const cyW = { x: tx.y - t0.y, y: ty.y - t0.y, z: tz.y - t0.y };

  const pRad = d2r(peakAngleDeg);
  const e1 = { x: Math.cos(pRad), y: 0, z: -Math.sin(pRad) };
  const e2 = { x: -Math.sin(pRad), y: 0, z: -Math.cos(pRad) };
  const e3 = { x: 0, y: 1, z: 0 };

  const dot = (u, v) => u.x * v.x + u.y * v.y + u.z * v.z;
  const pts = [];
  for (let i = 0; i < segs; i += 1) {
    const alpha = (i / segs) * Math.PI * 2;
    const ca = Math.cos(alpha);
    const sa = Math.sin(alpha);
    const n = {
      x: ca * cxW.x + sa * cyW.x,
      y: ca * cxW.y + sa * cyW.y,
      z: ca * cxW.z + sa * cyW.z
    };
    const n1 = dot(n, e1);
    const n2 = dot(n, e2);
    const n3 = dot(n, e3);
    const q = Math.hypot(a * n1, b * n2, c * n3) || 1;
    const c1 = (a * a * n1) / q;
    const c2 = (b * b * n2) / q;
    const c3 = (c * c * n3) / q;
    pts.push({
      x: c1 * e1.x + c2 * e2.x + c3 * e3.x,
      y: c1 * e1.y + c2 * e2.y + c3 * e3.y,
      z: c1 * e1.z + c2 * e2.z + c3 * e3.z
    });
  }
  return { pts, e1, e2, e3 };
}

function drawSplitEllipsoidRib(ctx, proj, ribPts, earthDepth, wantFront, color, width, dash = null) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  let drawing = false;
  ctx.beginPath();
  for (let i = 0; i < ribPts.length; i += 1) {
    const pt = ribPts[i];
    const tPt = proj.transform(pt.x, pt.y, pt.z);
    const isFront = tPt.z >= earthDepth;
    if (isFront === wantFront) {
      const p = proj.project(pt.x, pt.y, pt.z);
      if (!drawing) {
        ctx.moveTo(p.sx, p.sy);
        drawing = true;
      } else {
        ctx.lineTo(p.sx, p.sy);
      }
    } else {
      drawing = false;
    }
  }
  ctx.stroke();
  ctx.restore();
}

function sampleEllipsoidRibs(axes) {
  const { a, b, c, peakAngleDeg } = axes;
  const pRad = d2r(peakAngleDeg);
  const e1 = { x: Math.cos(pRad), y: 0, z: -Math.sin(pRad) };
  const e2 = { x: -Math.sin(pRad), y: 0, z: -Math.cos(pRad) };
  const e3 = { x: 0, y: 1, z: 0 };

  const eqPts = [];
  const merPts = [];
  const segs = 72;
  for (let i = 0; i <= segs; i += 1) {
    const t = (i / segs) * Math.PI * 2;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    eqPts.push({
      x: a * ct * e1.x + b * st * e2.x,
      y: 0,
      z: a * ct * e1.z + b * st * e2.z
    });
    merPts.push({
      x: a * ct * e1.x + c * st * e3.x,
      y: a * ct * e1.y + c * st * e3.y,
      z: a * ct * e1.z + c * st * e3.z
    });
  }
  return { eqPts, merPts, e1, e2, e3 };
}

function drawTidalEllipsoidBack(ctx, proj, earthR, solved, isDark) {
  const axes = computeTidalEllipsoidAxes(solved.elongationDeg, solved.distanceKm, earthR);
  const { a, b, c, peakAngleDeg } = axes;
  const tideType = solved.tides?.tideType || 'moderate';
  const isKing = tideType === 'king';
  const isSpring = tideType === 'spring';
  const isNeap = tideType === 'neap';

  const { pts } = computeEllipsoidViewSilhouette(proj, a, b, c, peakAngleDeg, 72);
  const { pts: auraPts } = computeEllipsoidViewSilhouette(proj, a * 1.07, b * 1.07, c * 1.07, peakAngleDeg, 60);
  const { eqPts, merPts } = sampleEllipsoidRibs(axes);

  const pCenter = proj.project(0, 0, 0);
  const earthDepth = proj.transform(0, 0, 0).z;
  let maxScreenR = 0;
  for (const pt of pts) {
    const sp = proj.project(pt.x, pt.y, pt.z);
    const dScr = Math.hypot(sp.sx - pCenter.sx, sp.sy - pCenter.sy);
    if (dScr > maxScreenR) maxScreenR = dScr;
  }
  const earthScreenR = Math.max(4, earthR * pCenter.k * (proj.scale ?? 1));
  const gradOuterR = Math.max(earthScreenR + 6, maxScreenR * 1.06);

  const tracePoly = (arr) => {
    ctx.beginPath();
    arr.forEach((pt, i) => {
      const p = proj.project(pt.x, pt.y, pt.z);
      if (i === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    });
    ctx.closePath();
  };

  ctx.save();
  // Layer 1: Soft outer ocean aura fading to transparent
  tracePoly(auraPts);
  const auraGrad = ctx.createRadialGradient(pCenter.sx, pCenter.sy, earthScreenR * 0.85, pCenter.sx, pCenter.sy, gradOuterR * 1.12);
  if (isKing) {
    auraGrad.addColorStop(0, isDark ? 'rgba(56, 189, 248, 0.36)' : 'rgba(6, 182, 212, 0.25)');
    auraGrad.addColorStop(0.6, isDark ? 'rgba(34, 211, 238, 0.16)' : 'rgba(14, 165, 233, 0.10)');
    auraGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
  } else if (isSpring) {
    auraGrad.addColorStop(0, isDark ? 'rgba(34, 211, 238, 0.28)' : 'rgba(6, 182, 212, 0.18)');
    auraGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
  } else if (isNeap) {
    auraGrad.addColorStop(0, isDark ? 'rgba(100, 149, 237, 0.18)' : 'rgba(59, 130, 246, 0.12)');
    auraGrad.addColorStop(1, 'rgba(100, 149, 237, 0)');
  } else {
    auraGrad.addColorStop(0, isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(14, 165, 233, 0.14)');
    auraGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  }
  ctx.fillStyle = auraGrad;
  ctx.fill();

  // Layer 2: Multi-stop 3D ellipsoid shell base fill (behind Earth)
  tracePoly(pts);
  const oceanGrad = ctx.createRadialGradient(pCenter.sx, pCenter.sy, earthScreenR * 0.90, pCenter.sx, pCenter.sy, gradOuterR);
  if (isDark) {
    if (isKing) {
      oceanGrad.addColorStop(0, 'rgba(2, 132, 199, 0.44)');
      oceanGrad.addColorStop(0.55, 'rgba(34, 211, 238, 0.34)');
      oceanGrad.addColorStop(1, 'rgba(165, 243, 252, 0.48)');
    } else if (isSpring) {
      oceanGrad.addColorStop(0, 'rgba(3, 105, 161, 0.36)');
      oceanGrad.addColorStop(0.58, 'rgba(34, 211, 238, 0.26)');
      oceanGrad.addColorStop(1, 'rgba(125, 211, 252, 0.38)');
    } else if (isNeap) {
      oceanGrad.addColorStop(0, 'rgba(30, 64, 175, 0.24)');
      oceanGrad.addColorStop(0.6, 'rgba(56, 189, 248, 0.16)');
      oceanGrad.addColorStop(1, 'rgba(147, 197, 253, 0.24)');
    } else {
      oceanGrad.addColorStop(0, 'rgba(3, 105, 161, 0.30)');
      oceanGrad.addColorStop(0.6, 'rgba(34, 211, 238, 0.22)');
      oceanGrad.addColorStop(1, 'rgba(125, 211, 252, 0.30)');
    }
  } else {
    oceanGrad.addColorStop(0, isNeap ? 'rgba(37, 99, 235, 0.16)' : 'rgba(2, 132, 199, 0.24)');
    oceanGrad.addColorStop(0.6, isNeap ? 'rgba(96, 165, 250, 0.12)' : 'rgba(6, 182, 212, 0.18)');
    oceanGrad.addColorStop(1, isNeap ? 'rgba(59, 130, 246, 0.22)' : 'rgba(8, 145, 178, 0.28)');
  }
  ctx.fillStyle = oceanGrad;
  ctx.fill();

  // Back-facing equatorial & polar meridian ribs behind Earth
  drawSplitEllipsoidRib(ctx, proj, eqPts, earthDepth, false, isDark ? 'rgba(125, 211, 252, 0.22)' : 'rgba(2, 132, 199, 0.20)', 1.0, [3, 3]);
  drawSplitEllipsoidRib(ctx, proj, merPts, earthDepth, false, isDark ? 'rgba(165, 243, 252, 0.18)' : 'rgba(8, 145, 178, 0.18)', 0.9, [3, 4]);
  ctx.restore();
}

function drawTidalEllipsoidFront(ctx, proj, earthR, solved, isDark, isTrueScale = false) {
  const axes = computeTidalEllipsoidAxes(solved.elongationDeg, solved.distanceKm, earthR);
  const { a, b, c, peakAngleDeg } = axes;
  const tideType = solved.tides?.tideType || 'moderate';
  const isKing = tideType === 'king';
  const isNeap = tideType === 'neap';

  const { pts } = computeEllipsoidViewSilhouette(proj, a, b, c, peakAngleDeg, 72);
  const { eqPts, merPts, e1 } = sampleEllipsoidRibs(axes);

  const pCenter = proj.project(0, 0, 0);
  const earthDepth = proj.transform(0, 0, 0).z;
  let maxScreenR = 0;
  for (const pt of pts) {
    const sp = proj.project(pt.x, pt.y, pt.z);
    const dScr = Math.hypot(sp.sx - pCenter.sx, sp.sy - pCenter.sy);
    if (dScr > maxScreenR) maxScreenR = dScr;
  }
  const earthScreenR = Math.max(4, earthR * pCenter.k * (proj.scale ?? 1));
  const gradOuterR = Math.max(earthScreenR + 4, maxScreenR);

  ctx.save();
  // Translucent Fresnel glass-ocean sheen clipped to 3D silhouette (keeps continents crystal clear)
  ctx.save();
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const p = proj.project(pt.x, pt.y, pt.z);
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  });
  ctx.closePath();
  ctx.clip();
  const sheen = ctx.createRadialGradient(pCenter.sx, pCenter.sy, gradOuterR * 0.15, pCenter.sx, pCenter.sy, gradOuterR);
  sheen.addColorStop(0, 'rgba(125, 211, 252, 0.0)');
  sheen.addColorStop(0.62, 'rgba(125, 211, 252, 0.03)');
  sheen.addColorStop(1, isDark ? 'rgba(125, 211, 252, 0.22)' : 'rgba(2, 132, 199, 0.18)');
  ctx.fillStyle = sheen;
  ctx.fillRect(pCenter.sx - gradOuterR - 4, pCenter.sy - gradOuterR - 4, gradOuterR * 2 + 8, gradOuterR * 2 + 8);
  ctx.restore();

  // Front-facing equatorial & polar meridian curves showing 3D wrap over poles
  drawSplitEllipsoidRib(ctx, proj, eqPts, earthDepth, true, isDark ? 'rgba(165, 243, 252, 0.54)' : 'rgba(2, 132, 199, 0.48)', 1.25);
  drawSplitEllipsoidRib(ctx, proj, merPts, earthDepth, true, isDark ? 'rgba(186, 230, 253, 0.36)' : 'rgba(8, 145, 178, 0.34)', 1.0, [4, 3]);

  // Crisp outer 3D silhouette rim
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const p = proj.project(pt.x, pt.y, pt.z);
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  });
  ctx.closePath();
  ctx.strokeStyle = isKing
    ? (isDark ? 'rgba(165, 243, 252, 0.94)' : 'rgba(2, 132, 199, 0.92)')
    : isNeap
      ? (isDark ? 'rgba(147, 197, 253, 0.72)' : 'rgba(37, 99, 235, 0.66)')
      : (isDark ? 'rgba(103, 232, 249, 0.88)' : 'rgba(8, 145, 178, 0.84)');
  ctx.lineWidth = isKing ? 2.0 : 1.6;
  ctx.stroke();

  // High-tide specular pull chevrons along ±a * e1
  if (!isTrueScale) {
    const crestColor = isDark
      ? (isNeap ? 'rgba(191, 219, 254, 0.82)' : 'rgba(224, 242, 254, 0.94)')
      : (isNeap ? 'rgba(37, 99, 235, 0.82)' : 'rgba(2, 132, 199, 0.94)');
    for (const sign of [1, -1]) {
      const pStart = proj.project(sign * e1.x * (a + 3), 0, sign * e1.z * (a + 3));
      const pTip = proj.project(sign * e1.x * (a + (isKing ? 13 : 10)), 0, sign * e1.z * (a + (isKing ? 13 : 10)));
      const dx = pTip.sx - pStart.sx;
      const dy = pTip.sy - pStart.sy;
      const len = Math.hypot(dx, dy);
      if (len > 1.5) {
        const ux = dx / len;
        const uy = dy / len;
        const px = -uy;
        const py = ux;
        ctx.beginPath();
        ctx.moveTo(pStart.sx, pStart.sy);
        ctx.lineTo(pTip.sx, pTip.sy);
        ctx.strokeStyle = crestColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(pTip.sx + ux * 1.5, pTip.sy + uy * 1.5);
        ctx.lineTo(pTip.sx - ux * 4.5 + px * 3.2, pTip.sy - uy * 4.5 + py * 3.2);
        ctx.lineTo(pTip.sx - ux * 4.5 - px * 3.2, pTip.sy - uy * 4.5 - py * 3.2);
        ctx.closePath();
        ctx.fillStyle = crestColor;
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawEarthAndObserver(ctx, proj, earthR, solved, showHorizonDisc, pitchDeg, isNorthView, labelQueue, isDark, isTrueScale = false, isNarrowCanvas = false, zoom = 1) {
  // Subtle North Ecliptic Pole axis (hide in top-down North view for clean clarity)
  if (pitchDeg <= 72 && !isNorthView) {
    drawLine3D(ctx, proj, { x: 0, y: -earthR * 1.6, z: 0 }, { x: 0, y: earthR * 1.9, z: 0 }, isDark ? 'rgba(125, 211, 252, 0.48)' : 'rgba(2, 132, 199, 0.48)', 1.4, [4, 3]);
    if (!isNarrowCanvas || zoom >= 1.25) {
      queueCleanLabel3D(labelQueue, proj, { x: 0, y: earthR * 2.25, z: 0 }, 'ขั้วเหนือสุริยวิถี', {
        isDark,
        tier: 'secondary',
        fontSize: 9.5,
        priority: 2
      });
    }
  }

  // Only show the 4 equatorial clock labels when pitchDeg >= 32 (and zoomed in on narrow phones)
  if (pitchDeg >= 32 && (!isNarrowCanvas || zoom >= 1.35)) {
    const clockR = earthR * 1.54;
    for (const ck of [
      { h: 12, label: '12:00' },
      { h: 18, label: '18:00' },
      { h: 0, label: '00:00' },
      { h: 6, label: '06:00' }
    ]) {
      const theta = d2r((ck.h - 12) * 15);
      queueCleanLabel3D(labelQueue, proj, { x: Math.cos(theta) * clockR, y: 0, z: -Math.sin(theta) * clockR }, ck.label, {
        isDark,
        tier: 'secondary',
        fontSize: 9,
        priority: 2
      });
    }
  }

  // Observer geometry (compact platform hugging Earth's surface, properly depth-occluded!)
  const obsAngle = d2r((solved.localTimeHours - 12) * 15);
  const obsNormal = { x: Math.cos(obsAngle), y: 0, z: -Math.sin(obsAngle) };
  const uEast = { x: -Math.sin(obsAngle), y: 0, z: -Math.cos(obsAngle) };
  const uWest = { x: Math.sin(obsAngle), y: 0, z: Math.cos(obsAngle) };
  const obsPos = { x: obsNormal.x * earthR, y: 0, z: obsNormal.z * earthR };
  const earthDepth = proj.transform(0, 0, 0).z;
  const obsDepth = proj.transform(obsPos.x, obsPos.y, obsPos.z).z;
  const obsOnBack = obsDepth < earthDepth - 1;

  const drawObserver = (dimmed) => {
    const pObs = proj.project(obsPos.x, obsPos.y, obsPos.z);
    ctx.save();
    if (dimmed) ctx.globalAlpha = 0.45;
    if (showHorizonDisc) {
      drawDisc3D(
        ctx, proj,
        obsPos,
        earthR * 0.38,
        obsNormal,
        isDark ? 'rgba(16, 185, 129, 0.28)' : 'rgba(5, 150, 105, 0.22)',
        isDark ? 'rgba(52, 211, 153, 0.90)' : 'rgba(5, 150, 105, 0.85)',
        1.5,
        36
      );
      const eastTip = { x: obsPos.x + uEast.x * earthR * 0.56, y: 0, z: obsPos.z + uEast.z * earthR * 0.56 };
      const westTip = { x: obsPos.x + uWest.x * earthR * 0.56, y: 0, z: obsPos.z + uWest.z * earthR * 0.56 };
      drawLine3D(ctx, proj, westTip, eastTip, isDark ? '#34d399' : '#059669', 1.8);
      if (!dimmed) {
        queueCleanLabel3D(labelQueue, proj, { x: obsPos.x + uEast.x * earthR * 0.72, y: 0, z: obsPos.z + uEast.z * earthR * 0.72 }, 'E', {
          isDark,
          tier: 'primary',
          fontSize: 9.5,
          priority: 1
        });
        queueCleanLabel3D(labelQueue, proj, { x: obsPos.x + uWest.x * earthR * 0.72, y: 0, z: obsPos.z + uWest.z * earthR * 0.72 }, 'W', {
          isDark,
          tier: 'primary',
          fontSize: 9.5,
          priority: 1
        });
        const zenTip = { x: obsNormal.x * (earthR + earthR * 0.95), y: 0, z: obsNormal.z * (earthR + earthR * 0.95) };
        drawLine3D(ctx, proj, obsPos, zenTip, isDark ? '#34d399' : '#059669', 1.6);
        queueCleanLabel3D(labelQueue, proj, { x: obsNormal.x * (earthR + earthR * 1.15), y: 0, z: obsNormal.z * (earthR + earthR * 1.15) }, 'Z', {
          isDark,
          tier: 'primary',
          fontSize: 9.5,
          priority: 1
        });
      }
    }

    ctx.beginPath();
    ctx.arc(pObs.sx, pObs.sy, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = '#34d399';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  if (obsOnBack) drawObserver(true);

  // Exact 50:50 textured Day/Night Earth sphere via Engine v4.0 astro-canvas-2d
  const pe = proj.project(0, 0, 0);
  const erPx = Math.max(isTrueScale ? 2.5 : 8, earthR * pe.k * (proj.scale ?? 1));
  const tOrigE = proj.transform(0, 0, 0);
  const tSunE = proj.transform(1, 0, 0);
  const sunAngE = Math.atan2(-(tSunE.y - tOrigE.y), tSunE.x - tOrigE.x);
  const spinRadE = d2r((solved.localTimeHours - 12) * 15);
  drawTexturedPlanet2D(ctx, {
    bodyId: 'earth',
    x: pe.sx,
    y: pe.sy,
    r: erPx,
    sunAngleRad: sunAngE,
    spinRad: spinRadE,
    showNightLights: !isTrueScale,
    printWhite: false,
    onReady: onMoonTexLoadedCb
  });
  const earthScreen = { sx: pe.sx, sy: pe.sy, r: erPx, depth: pe.depth };

  if (!obsOnBack) drawObserver(false);

  return earthScreen;
}

function drawMoonInOrbit(ctx, proj, moonPos, moonR, solved, showTidalFlag, isDark, isTrueScale = false) {
  const borderCol = solved.eclipse.isEclipse
    ? (solved.eclipse.isLunar ? '#fb923c' : '#fde047')
    : (isDark ? 'rgba(226, 232, 240, 0.62)' : 'rgba(15, 23, 42, 0.5)');

  // Exact textured sunlit (+X) / night (-X) Moon sphere via Engine v4.0 astro-canvas-2d
  const pm = proj.project(moonPos.x, moonPos.y, moonPos.z);
  const mrPx = Math.max(isTrueScale ? 1.5 : 8, moonR * pm.k * (proj.scale ?? 1));
  const tOrigM = proj.transform(0, 0, 0);
  const tSunM = proj.transform(1, 0, 0);
  const sunAngM = Math.atan2(-(tSunM.y - tOrigM.y), tSunM.x - tOrigM.x);
  drawTexturedPlanet2D(ctx, {
    bodyId: 'moon',
    x: pm.sx,
    y: pm.sy,
    r: mrPx,
    sunAngleRad: sunAngM,
    spinRad: d2r(solved.elongationDeg),
    printWhite: false,
    onReady: onMoonTexLoadedCb
  });
  if (solved.eclipse.isLunar) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(pm.sx, pm.sy, mrPx, 0, Math.PI * 2);
    ctx.fillStyle = solved.eclipse.kind === 'lunar-total' ? 'rgba(154, 52, 18, 0.56)' : 'rgba(124, 45, 18, 0.34)';
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(pm.sx, pm.sy, mrPx, 0, Math.PI * 2);
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = solved.eclipse.isEclipse ? 2.2 : (isTrueScale ? 0.8 : 1.2);
  ctx.stroke();
  ctx.restore();
  const moonScreen = { sx: pm.sx, sy: pm.sy, r: mrPx, depth: pm.depth };

  // Tidal Locking Flag: exact vector dead-center toward Earth when locked!
  if (showTidalFlag && !isTrueScale) {
    const fDir = computeTidalFlagVector(moonPos, { x: 0, y: 0, z: 0 }, solved.sidereal.tidalLocked);
    const base = { x: moonPos.x + fDir.x * moonR, y: moonPos.y + fDir.y * moonR, z: moonPos.z + fDir.z * moonR };
    const tip = { x: moonPos.x + fDir.x * (moonR + 22), y: moonPos.y + fDir.y * (moonR + 22), z: moonPos.z + fDir.z * (moonR + 22) };
    const pBase = proj.project(base.x, base.y, base.z);
    const pTip = proj.project(tip.x, tip.y, tip.z);

    ctx.save();
    ctx.strokeStyle = solved.sidereal.tidalLocked ? '#fbbf24' : '#f43f5e';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(pBase.sx, pBase.sy);
    ctx.lineTo(pTip.sx, pTip.sy);
    ctx.stroke();

    // Base pin dot on Moon's near-side rim
    ctx.beginPath();
    ctx.arc(pBase.sx, pBase.sy, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = solved.sidereal.tidalLocked ? '#fbbf24' : '#f43f5e';
    ctx.fill();

    // Flag pennant perpendicular to mast in screen space
    const dx = pTip.sx - pBase.sx;
    const dy = pTip.sy - pBase.sy;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    ctx.beginPath();
    ctx.moveTo(pTip.sx, pTip.sy);
    ctx.lineTo(pTip.sx + px * 11 - (dx / len) * 2, pTip.sy + py * 11 - (dy / len) * 2);
    ctx.lineTo(pTip.sx - (dx / len) * 7, pTip.sy - (dy / len) * 7);
    ctx.closePath();
    ctx.fillStyle = solved.sidereal.tidalLocked ? '#fbbf24' : '#f43f5e';
    ctx.fill();
    ctx.restore();
  }
  return moonScreen;
}

function drawExpandToggleGlyph(ctx, x, y, size, expanded, isDark) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 7);
  ctx.fillStyle = isDark ? 'rgba(14, 165, 233, 0.22)' : 'rgba(2, 132, 199, 0.14)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(125, 211, 252, 0.55)' : 'rgba(2, 132, 199, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const p = size * 0.27;
  const x0 = x + p;
  const y0 = y + p;
  const x1 = x + size - p;
  const y1 = y + size - p;
  ctx.strokeStyle = isDark ? '#bae6fd' : '#0369a1';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (!expanded) {
    // Expand outward arrows (NE & SW)
    ctx.moveTo(x1 - 4.5, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + 4.5);
    ctx.moveTo(x0 + 4.5, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - 4.5);
    ctx.moveTo(x1, y0); ctx.lineTo(x1 - 4.8, y0 + 4.8);
    ctx.moveTo(x0, y1); ctx.lineTo(x0 + 4.8, y1 - 4.8);
  } else {
    // Collapse inward arrows
    ctx.moveTo(x1 - 4, y0 + 4); ctx.lineTo(x1, y0);
    ctx.moveTo(x1 - 4, y0 + 0.5); ctx.lineTo(x1 - 4, y0 + 4); ctx.lineTo(x1 - 0.5, y0 + 4);
    ctx.moveTo(x0 + 4, y1 - 4); ctx.lineTo(x0, y1);
    ctx.moveTo(x0 + 0.5, y1 - 4); ctx.lineTo(x0 + 4, y1 - 4); ctx.lineTo(x0 + 4, y1 - 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCollapseGlyph(ctx, x, y, size, isDark) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 6);
  ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.08)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(15, 23, 42, 0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const pad = size * 0.28;
  ctx.strokeStyle = isDark ? '#cbd5e1' : '#334155';
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + pad, y + size / 2);
  ctx.lineTo(x + size - pad, y + size / 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Pure geometry layout helper for the corner Moon preview (Compact Moon Pill vs Desktop Card).
 */
export function computeInsetLayout(width, height, layoutOpts = {}, insetState = {}) {
  const leftOff = layoutOpts.leftOffset || 0;
  const topSafe = layoutOpts.topSafe || 58;
  const bottomSafe = layoutOpts.bottomSafe || 84;
  const isCompactViewport = width < 768 || height < 540;
  const useMiniPill = isCompactViewport || Boolean(insetState.insetCollapsed);
  const corner = isCompactViewport ? 'br' : (insetState.insetCorner || 'br');
  const isLeft = corner === 'bl' || corner === 'tl';
  const isTop = corner === 'tl' || corner === 'tr';

  if (useMiniPill) {
    const w = clamp(Math.min(158, width - 20), 144, 164);
    const h = 46;
    const moonR = 16;
    const rawX = isLeft ? leftOff + 10 : width - w - 10;
    const rawY = isTop ? topSafe + 6 : height - bottomSafe - h - 6;
    const x = clamp(rawX, leftOff + 8, Math.max(leftOff + 8, width - w - 8));
    const y = clamp(rawY, topSafe + 4, Math.max(topSafe + 4, height - bottomSafe - h - 4));
    return {
      mode: 'pill',
      isCompactViewport,
      corner,
      x,
      y,
      w,
      h,
      moonR,
      visible: y >= topSafe
    };
  }

  const w = 192;
  const h = 216;
  const baseDiscR = 40;
  const rawX = isLeft ? leftOff + 14 : width - w - 14;
  const rawY = isTop ? topSafe + 8 : height - bottomSafe - h - 10;
  const x = clamp(rawX, leftOff + 10, Math.max(leftOff + 10, width - w - 10));
  const y = clamp(rawY, topSafe + 6, Math.max(topSafe + 6, height - bottomSafe - h - 6));
  return {
    mode: 'card',
    isCompactViewport,
    corner,
    x,
    y,
    w,
    h,
    baseDiscR,
    visible: y >= topSafe
  };
}

/**
 * Pure geometry layout helper for the expanded Moon split-sheet / projector panel.
 * Automatically switches to a non-overlapping 2-column horizontal layout on short heights (< 340px).
 */
export function computeExpandedPanelLayout(rect, isHorizonMode = false) {
  const { x, y, w, h } = rect;
  const useTwoCol = h < 340 || (w > h * 1.15 && h < 420);

  if (useTwoCol) {
    const headerH = 34;
    const btn = { x: x + w - 64, y: y + 5, w: 52, h: 24 };
    const bodyTop = y + headerH + 4;
    const bodyBottom = y + h - 8;
    const bodyH = Math.max(68, bodyBottom - bodyTop);
    const leftColW = Math.min(Math.max(118, w * 0.44), bodyH + 44);
    const labelVPad = 14;
    const labelHPad = 15;
    const maxRByH = (bodyH - labelVPad * 2) / (2 * 1.12);
    const maxRByW = (leftColW - 10 - labelHPad * 2) / (2 * 1.12);
    const baseDiscR = clamp(Math.min(maxRByH, maxRByW), 22, 88);
    const ringR = baseDiscR * 1.12;
    const moonCx = x + 10 + (leftColW - 10) / 2;
    const moonCy = bodyTop + bodyH / 2;
    const moonBox = {
      left: moonCx - ringR - 12,
      right: moonCx + ringR + 12,
      top: moonCy - ringR - 12,
      bottom: moonCy + ringR + 12
    };
    const infoX = Math.max(x + leftColW + 8, moonBox.right + 8);
    const infoW = Math.max(100, x + w - 12 - infoX);
    const lineStep = Math.min(24, Math.max(16, (bodyH - 12) / 5));
    const blockH = lineStep * 4.4;
    const infoStartY = bodyTop + Math.max(8, (bodyH - blockH) / 2);
    const lineYs = [0, 1, 2, 3, 4].map((i) => infoStartY + i * lineStep);
    const infoBox = {
      left: infoX,
      right: infoX + infoW,
      top: lineYs[0] - 8,
      bottom: lineYs[4] + 8
    };
    return {
      layout: 'two-column',
      isHorizonMode,
      headerH,
      btn,
      baseDiscR,
      ringR,
      moonCx,
      moonCy,
      moonBox,
      infoX,
      infoW,
      lineYs,
      infoBox,
      bodyTop,
      bodyBottom
    };
  }

  const headerH = 40;
  const btn = { x: x + w - 68, y: y + 7, w: 56, h: 26 };
  const bottomPad = 14;
  const line4Y = y + h - bottomPad - 6;
  const line3Y = line4Y - 19;
  const line2Y = line3Y - 20;
  const line1Y = line2Y - 22;
  const line0Y = line1Y - 25;
  const lineYs = [line0Y, line1Y, line2Y, line3Y, line4Y];
  const infoTop = line0Y - 10;
  const infoAreaH = y + h - infoTop;
  const infoBox = {
    left: x + 14,
    right: x + w - 14,
    top: infoTop,
    bottom: y + h - bottomPad
  };
  const availTop = y + headerH + 6;
  const availH = Math.max(80, infoTop - availTop);
  const maxRByH = (availH - 36) / (2 * 1.12);
  const maxRByW = (w - 86) / (2 * 1.12);
  const baseDiscR = clamp(Math.min(maxRByH, maxRByW), 36, 156);
  const ringR = baseDiscR * 1.12 + 4;
  const moonCx = x + w / 2;
  const moonCy = availTop + availH * 0.50;
  const moonBox = {
    left: moonCx - ringR - 14,
    right: moonCx + ringR + 14,
    top: moonCy - ringR - 10,
    bottom: moonCy + ringR + 10
  };
  return {
    layout: 'vertical',
    isHorizonMode,
    headerH,
    btn,
    baseDiscR,
    ringR,
    moonCx,
    moonCy,
    moonBox,
    infoX: x + 14,
    infoW: w - 28,
    lineYs,
    infoBox,
    infoAreaH
  };
}

export function drawMoonExpandedPanel(ctx, rect, solved, isDark, isHorizonMode = false) {
  const { x, y, w, h } = rect;
  const lay = computeExpandedPanelLayout(rect, isHorizonMode);
  const isTwoCol = lay.layout === 'two-column';

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, isTwoCol ? 16 : 20);
  ctx.fillStyle = isDark ? 'rgba(6, 13, 28, 0.99)' : 'rgba(255, 255, 255, 0.99)';
  ctx.fill();
  ctx.strokeStyle = solved.eclipse.isEclipse
    ? (solved.eclipse.isLunar ? 'rgba(251, 146, 60, 0.72)' : 'rgba(250, 204, 21, 0.78)')
    : (isDark ? 'rgba(125, 211, 252, 0.34)' : 'rgba(2, 132, 199, 0.28)');
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Header & Collapse Button
  const titleText = solved.eclipse.isEclipse
    ? solved.eclipse.nameTh
    : (isTwoCol ? 'ภาพจากโลก' : 'ภาพขยายจากผู้สังเกตบนโลก');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${isTwoCol ? 12 : (w < 340 ? 13 : 16)}px Kanit, Sarabun, sans-serif`;
  ctx.fillStyle = isDark ? '#e0f2fe' : '#0f172a';
  ctx.fillText(titleText, x + 14, y + lay.headerH / 2 + 1, Math.max(80, w - 76));

  const { x: btnX, y: btnY, w: btnW, h: btnH } = lay.btn;
  ctx.beginPath();
  ctx.roundRect(btnX, btnY, btnW, btnH, 999);
  ctx.fillStyle = isDark ? 'rgba(14, 165, 233, 0.22)' : 'rgba(2, 132, 199, 0.12)';
  ctx.fill();
  ctx.strokeStyle = isDark ? 'rgba(125, 211, 252, 0.5)' : 'rgba(2, 132, 199, 0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = `600 ${isTwoCol ? 10.5 : 11.5}px Sarabun, sans-serif`;
  ctx.fillStyle = isDark ? '#bae6fd' : '#0369a1';
  ctx.fillText('ย่อ', btnX + btnW / 2, btnY + btnH / 2 + 0.5);

  const hitPad = 10;
  const hitW = Math.max(36, btnW + hitPad * 2);
  const hitH = Math.max(36, btnH + hitPad * 2);
  lastInsetHitBoxes = {
    mode: 'expanded',
    expanded: true,
    isCompactViewport: isTwoCol,
    toggleBtn: {
      x: btnX + (btnW - hitW) / 2,
      y: btnY + (btnH - hitH) / 2,
      w: hitW,
      h: hitH
    },
    collapseBtn: null,
    card: null
  };

  // Giant NASA Moon disc with mean-apparent-size dashed reference ring
  const sizeRatio = clamp(MEAN_DISTANCE_KM / solved.distanceKm, 0.90, 1.12);
  const discR = lay.baseDiscR * sizeRatio;
  const cx = lay.moonCx;
  const discCy = lay.moonCy;
  const ringR = lay.ringR;

  const psi = wrap360(solved.elongationDeg);
  const rotRad = isHorizonMode
    ? (psi > 180 ? solved.sky.brightLimbAngleRad - Math.PI : solved.sky.brightLimbAngleRad)
    : 0;

  const moonSetBelow = isHorizonMode && !solved.sky.moon.aboveHorizon;
  ctx.save();
  if (moonSetBelow) ctx.globalAlpha = 0.20;
  drawMoonDiscPhase(ctx, cx, discCy, discR, psi, {
    rotationRad: rotRad,
    eclipse: solved.eclipse,
    showTexture: true,
    isDark,
    dpr: 2
  });
  ctx.restore();

  if (moonSetBelow) {
    const bw = isTwoCol ? Math.min(lay.ringR * 2.15, 160) : Math.min(w - 28, 224);
    const bh = isTwoCol ? 38 : 48;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, discCy - bh / 2, bw, bh, 10);
    ctx.fillStyle = isDark ? 'rgba(8, 15, 32, 0.88)' : 'rgba(15, 23, 42, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fecdd3';
    ctx.font = `700 ${isTwoCol ? 9.5 : 12.5}px Kanit, Sarabun, sans-serif`;
    ctx.fillText(
      isTwoCol ? `ลับขอบฟ้า (${solved.sky.moon.altDeg.toFixed(0)}°)` : `ดวงจันทร์ลับขอบฟ้า (Alt ${solved.sky.moon.altDeg.toFixed(0)}°)`,
      cx,
      discCy - (isTwoCol ? 7 : 9)
    );
    ctx.fillStyle = '#7dd3fc';
    ctx.font = `600 ${isTwoCol ? 9.2 : 11}px Sarabun, sans-serif`;
    ctx.fillText(`ขึ้นเวลา ${solved.sky.riseText}`, cx, discCy + (isTwoCol ? 8 : 11));
    ctx.restore();
  }

  // Mean apparent size dashed ring (Supermoon expands past / Micromoon shrinks inside!)
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = isDark ? 'rgba(251, 191, 36, 0.52)' : 'rgba(217, 119, 6, 0.48)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx, discCy, lay.baseDiscR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Compass markers
  const compCol = isDark ? '#94a3b8' : '#475569';
  ctx.save();
  ctx.font = `700 ${isTwoCol ? 9.5 : (w < 340 ? 11 : 12.5)}px Sarabun, sans-serif`;
  ctx.fillStyle = compCol;
  ctx.textBaseline = 'middle';
  const compGap = isTwoCol ? 6 : 8;
  const compMinX = x + 8;
  const compMaxX = x + w - 8;
  if (!isHorizonMode) {
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, discCy - ringR - compGap);
    ctx.fillText('S', cx, discCy + ringR + compGap);
    const useShortEW = isTwoCol || w < 380 || (cx - ringR - compGap - 46 < compMinX) || (cx + ringR + compGap + 46 > compMaxX);
    ctx.textAlign = 'left';
    const wX = clamp(cx + ringR + compGap, compMinX, compMaxX - (useShortEW ? 14 : 46));
    ctx.fillText(useShortEW ? 'W' : 'W (ต.ต.)', wX, discCy);
    ctx.textAlign = 'right';
    const eX = clamp(cx - ringR - compGap, compMinX + (useShortEW ? 14 : 46), compMaxX);
    ctx.fillText(useShortEW ? 'E' : 'E (ต.อ.)', eX, discCy);
  } else {
    ctx.textAlign = 'center';
    ctx.fillText(isTwoCol ? 'Z' : 'Z (เหนือศีรษะ)', cx, discCy - ringR - compGap);
  }
  ctx.restore();

  // Bold Golden Sun direction arrow
  const isSolarEclipse = Boolean(solved.eclipse && solved.eclipse.isSolar);
  if (!moonSetBelow && !isSolarEclipse && psi > 5 && psi < 355 && Math.abs(psi - 180) > 5) {
    ctx.save();
    ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
    ctx.font = `700 ${isTwoCol ? 10 : (w < 340 ? 11 : 12.5)}px Sarabun, sans-serif`;
    ctx.textBaseline = 'middle';
    if (!isHorizonMode) {
      if (isTwoCol) {
        const sunY = Math.max(lay.bodyTop + 10, discCy - ringR * 0.55);
        const moonColLeft = Math.max(x + 10, cx - ringR - 22);
        const moonColRight = Math.min(lay.infoX - 10, cx + ringR + 22);
        const sunDotCol = isDark ? '#fbbf24' : '#d97706';
        if (psi < 180) {
          ctx.textAlign = 'right';
          ctx.fillText('←', moonColRight - 10, sunY);
          ctx.beginPath();
          ctx.arc(moonColRight - 4, sunY, 3.8, 0, Math.PI * 2);
          ctx.fillStyle = sunDotCol;
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(moonColLeft + 4, sunY, 3.8, 0, Math.PI * 2);
          ctx.fillStyle = sunDotCol;
          ctx.fill();
          ctx.textAlign = 'left';
          ctx.fillText('→', moonColLeft + 10, sunY);
        }
      } else {
        const sunY = Math.max(y + 54, discCy - ringR * 0.72);
        if (psi < 180) {
          ctx.textAlign = 'right';
          ctx.fillText('← แสงอาทิตย์', clamp(cx + ringR + 82, x + 90, x + w - 16), sunY);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText('แสงอาทิตย์ →', clamp(cx - ringR - 82, x + 16, x + w - 90), sunY);
        }
      }
    } else {
      const ang = solved.sky.brightLimbAngleRad;
      const ux = Math.cos(ang);
      const uy = -Math.sin(ang);
      const maxXBound = isTwoCol ? lay.infoX - 14 : x + w - 22;
      const maxYBound = isTwoCol ? lay.bodyBottom - 10 : y + h - lay.infoAreaH - 16;
      const sx = clamp(cx + ux * (ringR + 14), x + 16, Math.max(x + 16, maxXBound));
      const sy = clamp(discCy + uy * (ringR + 14), y + lay.headerH + 10, Math.max(y + lay.headerH + 10, maxYBound));
      ctx.beginPath();
      ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#fef08a' : '#fef3c7';
      ctx.fill();
    }
    ctx.restore();
  }

  const kPct = (solved.phase.illumination * 100).toFixed(1);
  const angArcmin = (solved.eclipse.moonAngDeg * 2 * 60).toFixed(1);

  if (isTwoCol) {
    // 2-Column Horizontal Split-Sheet right telemetry block (left-aligned, strictly clipped!)
    ctx.save();
    ctx.beginPath();
    ctx.rect(lay.infoX, lay.bodyTop, lay.infoW, Math.max(20, lay.bodyBottom - lay.bodyTop));
    ctx.clip();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 13.5px Kanit, Sarabun, sans-serif';
    ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
    ctx.fillText(solved.phase.nameTh, lay.infoX, lay.lineYs[0]);

    drawMathTokens(
      ctx,
      tokenizeCanvasMath(`k = ${kPct}%  •  ψ = ${solved.elongationDeg.toFixed(1)}°`),
      lay.infoX,
      lay.lineYs[1],
      isDark ? '#7dd3fc' : '#0369a1',
      11.5,
      '600',
      'Sarabun, sans-serif',
      'left'
    );

    ctx.font = '600 11px Sarabun, sans-serif';
    ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
    ctx.fillText(
      `${Math.round(solved.distanceKm).toLocaleString('en-US')} km • ${angArcmin}′`,
      lay.infoX,
      lay.lineYs[2]
    );

    ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
    ctx.font = '500 10.5px Sarabun, sans-serif';
    ctx.fillText(
      lay.infoW >= 188
        ? `ขึ้น ${solved.sky.riseText} • สูงสุด ${solved.sky.transitText} • ตก ${solved.sky.setText}`
        : `ขึ้น ${solved.sky.riseText} • ตก ${solved.sky.setText}`,
      lay.infoX,
      lay.lineYs[3]
    );

    ctx.fillStyle = isDark ? '#fbbf24' : '#b45309';
    ctx.font = '500 9.5px Sarabun, sans-serif';
    ctx.fillText(
      isHorizonMode ? 'เอียงตามท้องฟ้าจริง • วงประ = เฉลี่ย' : 'เหนืออยู่บน • วงประ = ขนาดเฉลี่ย',
      lay.infoX,
      lay.lineYs[4]
    );
    ctx.restore();
  } else {
    // High-contrast vertical classroom telemetry block below Moon
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${w < 340 ? 15 : 19}px Kanit, Sarabun, sans-serif`;
    ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
    ctx.fillText(solved.phase.nameTh, cx, lay.lineYs[0]);

    drawMathTokens(
      ctx,
      tokenizeCanvasMath(`k = ${kPct}%  •  ψ = ${solved.elongationDeg.toFixed(1)}°`),
      cx,
      lay.lineYs[1],
      isDark ? '#7dd3fc' : '#0369a1',
      w < 340 ? 12 : 14,
      '600',
      'Sarabun, sans-serif',
      'center'
    );

    ctx.font = `600 ${w < 340 ? 11.5 : 13}px Sarabun, sans-serif`;
    ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
    ctx.fillText(
      `ระยะ ${Math.round(solved.distanceKm).toLocaleString('en-US')} km  •  ขนาดปรากฏ ${angArcmin}′`,
      cx,
      lay.lineYs[2]
    );

    ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
    ctx.font = `500 ${w < 340 ? 11 : 12.2}px Sarabun, sans-serif`;
    ctx.fillText(
      `ขึ้น ${solved.sky.riseText}  •  สูงสุด ${solved.sky.transitText}  •  ตก ${solved.sky.setText}`,
      cx,
      lay.lineYs[3]
    );

    ctx.fillStyle = isDark ? '#fbbf24' : '#b45309';
    ctx.font = '500 10.5px Sarabun, sans-serif';
    ctx.fillText(
      isHorizonMode ? 'เอียงตามท้องฟ้าจริง (Zenith-up) • วงประ = ขนาดเฉลี่ย' : 'เหนืออยู่บน (แผนที่มาตรฐาน) • วงประ = ขนาดเฉลี่ย',
      cx,
      lay.lineYs[4]
    );
  }
  ctx.restore();
}

function drawMoonInsetPiP(ctx, width, height, solved, layoutOpts, isDark, isHorizonMode = false, insetState = {}) {
  const inset = computeInsetLayout(width, height, layoutOpts, insetState);
  if (!inset.visible) {
    lastInsetHitBoxes = { mode: inset.mode, expanded: false, isCompactViewport: inset.isCompactViewport, toggleBtn: null, collapseBtn: null, card: null };
    return;
  }

  const { x, y, w: boxW, h: boxH } = inset;
  const psi = wrap360(solved.elongationDeg);
  const rotRad = isHorizonMode
    ? (psi > 180 ? solved.sky.brightLimbAngleRad - Math.PI : solved.sky.brightLimbAngleRad)
    : 0;
  const moonSetBelow = isHorizonMode && !solved.sky.moon.aboveHorizon;

  if (inset.mode === 'pill') {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 23);
    ctx.fillStyle = isDark ? '#080f20' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = solved.eclipse.isEclipse
      ? (solved.eclipse.isLunar ? 'rgba(251, 146, 60, 0.78)' : 'rgba(250, 204, 21, 0.82)')
      : (isDark ? 'rgba(125, 211, 252, 0.34)' : 'rgba(2, 132, 199, 0.28)');
    ctx.lineWidth = solved.eclipse.isEclipse ? 1.5 : 1;
    ctx.stroke();

    ctx.save();
    if (moonSetBelow) ctx.globalAlpha = 0.30;
    drawMoonDiscPhase(ctx, x + 23, y + boxH / 2, inset.moonR, psi, {
      rotationRad: rotRad,
      surfaceYawRad: solved.sidereal?.tidalLocked === false ? (-psi * Math.PI / 180) : 0,
      eclipse: solved.eclipse,
      showTexture: true,
      isDark,
      dpr: layoutOpts.dpr || 1
    });
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 11.5px Kanit, Sarabun, sans-serif';
    ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
    ctx.fillText(solved.phase.shortTh, x + 45, y + 16);

    const kPct = (solved.phase.illumination * 100).toFixed(0);
    ctx.font = '600 10px Sarabun, sans-serif';
    ctx.fillStyle = solved.eclipse.isEclipse
      ? (solved.eclipse.isLunar ? '#fb923c' : '#fbbf24')
      : (isDark ? '#7dd3fc' : '#0369a1');
    ctx.fillText(
      solved.eclipse.isEclipse
        ? solved.eclipse.shortTh || `สว่าง ${kPct}%`
        : (moonSetBelow ? 'ลับขอบฟ้า' : `สว่าง ${kPct}%`),
      x + 45,
      y + 31
    );

    drawExpandToggleGlyph(ctx, x + boxW - 28, y + (boxH - 22) / 2, 22, false, isDark);
    ctx.restore();

    lastInsetHitBoxes = {
      mode: 'pill',
      expanded: false,
      isCompactViewport: inset.isCompactViewport,
      toggleBtn: { x: x + boxW - 34, y, w: 34, h: boxH },
      collapseBtn: null,
      card: { x, y, w: boxW, h: boxH }
    };
    return;
  }

  // Desktop collapsible & corner-draggable compact card (192x216)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 16);
  ctx.fillStyle = isDark ? '#080f20' : '#ffffff';
  ctx.fill();
  ctx.strokeStyle = solved.eclipse.isEclipse
    ? (solved.eclipse.isLunar ? 'rgba(251, 146, 60, 0.7)' : 'rgba(250, 204, 21, 0.76)')
    : (isDark ? 'rgba(125, 211, 252, 0.30)' : 'rgba(2, 132, 199, 0.25)');
  ctx.lineWidth = solved.eclipse.isEclipse ? 1.5 : 1;
  ctx.stroke();

  ctx.font = '700 10.6px Kanit, Sarabun, sans-serif';
  ctx.fillStyle = isDark ? '#e0f2fe' : '#0f172a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    solved.eclipse.isEclipse ? solved.eclipse.nameTh : 'ภาพดวงจันทร์ที่มองเห็น',
    x + 12,
    y + 16,
    Math.max(80, boxW - 68)
  );

  drawCollapseGlyph(ctx, x + boxW - 50, y + 6, 20, isDark);
  drawExpandToggleGlyph(ctx, x + boxW - 26, y + 6, 20, false, isDark);
  lastInsetHitBoxes = {
    mode: 'card',
    expanded: false,
    isCompactViewport: false,
    toggleBtn: { x: x + boxW - 28, y, w: 28, h: 32 },
    collapseBtn: { x: x + boxW - 54, y, w: 26, h: 32 },
    card: { x, y, w: boxW, h: boxH }
  };

  const dcx = x + boxW / 2;

  // Supermoon vs Micromoon dynamic scaling (~14% apparent size change)
  const baseDiscR = inset.baseDiscR;
  const sizeRatio = clamp(MEAN_DISTANCE_KM / solved.distanceKm, 0.90, 1.12);
  const discR = baseDiscR * sizeRatio;
  const discCy = y + 90;
  const ringR = baseDiscR * 1.12;

  ctx.save();
  if (moonSetBelow) ctx.globalAlpha = 0.20;
  drawMoonDiscPhase(ctx, dcx, discCy, discR, psi, {
    rotationRad: rotRad,
    surfaceYawRad: solved.sidereal?.tidalLocked === false ? (-psi * Math.PI / 180) : 0,
    eclipse: solved.eclipse,
    showTexture: true,
    isDark
  });
  ctx.restore();

  if (moonSetBelow) {
    const bw = boxW - 14;
    const bh = 36;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(dcx - bw / 2, discCy - bh / 2, bw, bh, 9);
    ctx.fillStyle = isDark ? 'rgba(8, 15, 32, 0.90)' : 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.62)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fecdd3';
    ctx.font = '700 9.4px Kanit, Sarabun, sans-serif';
    ctx.fillText(`ดวงจันทร์ลับขอบฟ้า (Alt ${solved.sky.moon.altDeg.toFixed(0)}°)`, dcx, discCy - 7);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '600 9px Sarabun, sans-serif';
    ctx.fillText(`ขึ้นเวลา ${solved.sky.riseText}`, dcx, discCy + 8);
    ctx.restore();
  }

  // Celestial compass markers around the Moon disc
  const compCol = isDark ? 'rgba(148, 163, 184, 0.92)' : 'rgba(71, 85, 105, 0.92)';
  ctx.save();
  ctx.font = '700 9px Sarabun, sans-serif';
  ctx.fillStyle = compCol;
  ctx.textBaseline = 'middle';
  if (!isHorizonMode) {
    ctx.textAlign = 'center';
    ctx.fillText('N', dcx, discCy - ringR - 9);
    ctx.fillText('S', dcx, discCy + ringR + 9);
    ctx.textAlign = 'left';
    ctx.fillText('W (ต.ต.)', dcx + ringR + 5, discCy);
    ctx.textAlign = 'right';
    ctx.fillText('E (ต.อ.)', dcx - ringR - 5, discCy);
  } else {
    ctx.textAlign = 'center';
    ctx.fillText('Z', dcx, discCy - ringR - 9);
  }
  ctx.restore();

  // Golden Sun direction indicator outside bright limb
  const isSolarEclipse = Boolean(solved.eclipse && solved.eclipse.isSolar);
  if (!moonSetBelow && !isSolarEclipse && psi > 5 && psi < 355 && Math.abs(psi - 180) > 5) {
    ctx.save();
    ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
    ctx.strokeStyle = isDark ? '#fbbf24' : '#d97706';
    ctx.font = '700 10px Sarabun, sans-serif';
    ctx.textBaseline = 'middle';
    if (!isHorizonMode) {
      const sunY = discCy - ringR * 0.68;
      if (psi < 180) {
        // Waxing: sunlight from Right (W)
        ctx.textAlign = 'right';
        ctx.fillText('← ⊙', x + boxW - 12, sunY);
      } else {
        // Waning: sunlight from Left (E)
        ctx.textAlign = 'left';
        ctx.fillText('⊙ →', x + 12, sunY);
      }
    } else {
      const ang = solved.sky.brightLimbAngleRad;
      const ux = Math.cos(ang);
      const uy = -Math.sin(ang);
      const sx = clamp(dcx + ux * (ringR + 14), x + 14, x + boxW - 14);
      const sy = clamp(discCy + uy * (ringR + 14), y + 32, y + boxH - 54);
      ctx.textAlign = 'center';
      ctx.fillText('⊙', sx, sy);
      const ax0 = sx - ux * 6;
      const ay0 = sy - uy * 6;
      const ax1 = sx - ux * 13;
      const ay1 = sy - uy * 13;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ax0, ay0);
      ctx.lineTo(ax1, ay1);
      ctx.stroke();
      const px = -uy;
      const py = ux;
      ctx.beginPath();
      ctx.moveTo(ax1, ay1);
      ctx.lineTo(ax1 + ux * 3.5 + px * 2.4, ay1 + uy * 3.5 + py * 2.4);
      ctx.lineTo(ax1 + ux * 3.5 - px * 2.4, ay1 + uy * 3.5 - py * 2.4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Caption line 1: Thai phase name
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 11.2px Sarabun, sans-serif';
  ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
  ctx.fillText(solved.phase.shortTh, dcx, y + boxH - 43);

  // Caption line 2: Illumination & distance km
  const kPct = (solved.phase.illumination * 100).toFixed(0);
  drawMathTokens(
    ctx,
    tokenizeCanvasMath(`k = ${kPct}%  |  ${Math.round(solved.distanceKm).toLocaleString('en-US')} km`),
    dcx,
    y + boxH - 27,
    isDark ? '#7dd3fc' : '#0369a1',
    9.5,
    '600'
  );

  // Caption line 3: Orientation standard note
  ctx.textAlign = 'center';
  ctx.font = '500 9px Sarabun, sans-serif';
  ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
  ctx.fillText(
    isHorizonMode ? 'เอียงตามท้องฟ้าจริง' : 'เหนืออยู่บน (แผนที่มาตรฐาน)',
    dcx,
    y + boxH - 12
  );
  ctx.restore();
}

function drawTrueScaleRuler(ctx, stageRect, proj, orbitR, isDark, layoutOpts = {}) {
  const p0 = proj.project(0, 0, 0);
  const pOrb = proj.project(orbitR, 0, 0);
  const maxRulerW = Math.max(100, stageRect.w - 32);
  const rawPx = Math.hypot(pOrb.sx - p0.sx, pOrb.sy - p0.sy);
  const rulerPx = clamp(rawPx, 100, maxRulerW);
  const rx = stageRect.x + (stageRect.w - rulerPx) / 2;
  const ry = stageRect.y + stageRect.h - (layoutOpts.tipVisible ? 66 : 26);

  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(125, 211, 252, 0.80)' : 'rgba(2, 132, 199, 0.80)';
  ctx.fillStyle = isDark ? '#e0f2fe' : '#0c4a6e';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(rx + rulerPx, ry);
  ctx.stroke();

  ctx.font = '600 9px Sarabun, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let d = 0; d <= 30; d += 5) {
    const tx = rx + (d / 30.168) * rulerPx;
    const tickH = d % 10 === 0 ? 7 : 4.5;
    ctx.beginPath();
    ctx.moveTo(tx, ry - tickH);
    ctx.lineTo(tx, ry + 2);
    ctx.stroke();
    if (d % 10 === 0) ctx.fillText(`${d}`, tx, ry + 4);
  }

  ctx.textBaseline = 'bottom';
  ctx.font = '600 10px Sarabun, sans-serif';
  const fullLabel = 'สเกลจริง 1:1 — ระยะเฉลี่ย ≈ 30.2 เท่าของเส้นผ่านศูนย์กลางโลก (384,400 km)';
  const shortLabel = 'สเกลจริง 1:1 (≈ 30.2 D⊕ • 384,400 km)';
  const labelText = ctx.measureText(fullLabel).width <= stageRect.w - 24 ? fullLabel : shortLabel;
  ctx.fillText(labelText, stageRect.x + stageRect.w / 2, ry - 9);
  ctx.restore();
}

function renderOrbitScene(ctx, width, height, state, solved, camera, layoutOpts, isDark, stageRect, expandedRect) {
  const isTrueScale = Boolean(state.trueScale);
  const visE = isTrueScale
    ? (state.orbitShape === 'circle' ? 0 : REAL_ORBIT_E)
    : getVisualEccentricity(state.orbitShape || 'circle');

  const cx = stageRect.x + stageRect.w * (state.insetExpanded || width < 640 ? 0.50 : 0.47);
  const isDesktopFull = !isTrueScale && width >= 640 && !state.insetExpanded;
  const cy = stageRect.y + stageRect.h * (isTrueScale ? 0.46 : (isDesktopFull ? 0.47 : 0.50));

  // Enlarge Desktop/Tablet orbit ~24% for crisp balanced framing without clipping!
  const baseR = isDesktopFull
    ? Math.min(stageRect.w * (visE > 0.1 ? 0.39 : 0.42), stageRect.h * (visE > 0.1 ? 0.40 : 0.44))
    : Math.min(stageRect.w, stageRect.h) * (isTrueScale ? 0.36 : (visE > 0.1 ? 0.33 : 0.36));
  const zoom = camera.zoom || 1;
  const orbitR = baseR * 1.02;
  const tsGeom = isTrueScale ? computeTrueScaleGeometry(orbitR) : null;
  const earthR = isTrueScale ? tsGeom.earthR : Math.max(isDesktopFull ? 24 : 19, baseR * (isDesktopFull ? 0.245 : 0.23));
  const moonR = isTrueScale ? tsGeom.moonR : Math.max(isDesktopFull ? 12 : 10, baseR * (isDesktopFull ? 0.128 : 0.12));

  const proj = createProjector({
    yawDeg: camera.yawDeg,
    pitchDeg: camera.pitchDeg,
    focal: 1000,
    scale: zoom,
    cx,
    cy
  });

  // In True Scale or North-Pole view use real 5.145 deg tilt; otherwise exaggerate clearly
  const isNorthView = camera.preset === 'north' || camera.pitchDeg > 78;
  const visualTiltRad = d2r(
    solved.inclinationDeg === 0
      ? 0
      : (isTrueScale || isNorthView ? solved.inclinationDeg : Math.min(20, solved.inclinationDeg * 3.1))
  );

  const orbOpts = { perigeeAngleDeg: solved.perigeeAngleDeg || 0, visualEccentricity: visE };
  const { moonPos, uNode, vNode, orbitNormal, eclipticAzRad } = computeOrbitMoonPos3D(
    solved.elongationDeg,
    solved.nodeAngleDeg,
    visualTiltRad,
    orbitR,
    orbOpts
  );

  const labelQueue = [];
  const rulerClearance = isTrueScale ? (layoutOpts.tipVisible ? 78 : 44) : 6;
  const labelBounds = {
    minX: stageRect.x + 10,
    maxX: state.insetExpanded ? stageRect.x + stageRect.w - 12 : stageRect.x + stageRect.w - 10,
    minY: stageRect.y + 4,
    maxY: stageRect.y + stageRect.h - rulerClearance,
    width,
    height
  };

  // 1. Translucent Ecliptic Plane Disc (halve alpha at low pitch for crisp side clarity)
  const isNarrowCanvas = width < 600;
  const isLowPitch = camera.pitchDeg < 26;
  const isSideView = camera.preset === 'side' || Math.abs(camera.pitchDeg) < 14;
  drawDisc3D(
    ctx, proj,
    { x: 0, y: 0, z: 0 },
    orbitR * 1.24,
    { x: 0, y: 1, z: 0 },
    isLowPitch
      ? (isDark ? 'rgba(14, 165, 233, 0.04)' : 'rgba(2, 132, 199, 0.045)')
      : (isDark ? 'rgba(14, 165, 233, 0.08)' : 'rgba(2, 132, 199, 0.09)'),
    isDark ? 'rgba(56, 189, 248, 0.44)' : 'rgba(2, 132, 199, 0.46)',
    isLowPitch ? 1.6 : 1.2,
    80
  );
  if (!isNarrowCanvas) {
    queueCleanLabel3D(
      labelQueue,
      proj,
      isSideView ? { x: -orbitR * 0.72, y: -earthR * 1.55, z: 0 } : { x: 0, y: 0, z: orbitR * 1.28 },
      'ระนาบสุริยวิถี',
      {
        isDark,
        tier: 'secondary',
        fontSize: 9.5,
        priority: 2
      }
    );
  }

  // 2. True Keplerian Elliptical Orbit (Earth at focus) & Split Solid (beta > 0) / Dashed (beta < 0)
  const sampleHalfOrbit = (startRelDeg, endRelDeg, segs = 40) => {
    const pts = [];
    for (let i = 0; i <= segs; i += 1) {
      const relDeg = startRelDeg + (i / segs) * (endRelDeg - startRelDeg);
      const p = computeOrbitPoint3D(solved.nodeAngleDeg + relDeg, solved.nodeAngleDeg, visualTiltRad, orbitR, orbOpts);
      pts.push({ x: p.x, y: p.y, z: p.z });
    }
    return pts;
  };

  if (state.layers.nodePlane) {
    const upperPts = sampleHalfOrbit(0, 180, 44);
    const lowerPts = sampleHalfOrbit(180, 360, 44);
    // Subtle translucent fill inside elliptical orbit
    ctx.save();
    ctx.beginPath();
    [...upperPts, ...lowerPts.slice(1)].forEach((pt, idx) => {
      const pr = proj.project(pt.x, pt.y, pt.z);
      if (idx === 0) ctx.moveTo(pr.sx, pr.sy);
      else ctx.lineTo(pr.sx, pr.sy);
    });
    ctx.closePath();
    ctx.fillStyle = isLowPitch
      ? (isDark ? 'rgba(167, 139, 250, 0.04)' : 'rgba(124, 58, 237, 0.032)')
      : (isDark ? 'rgba(167, 139, 250, 0.085)' : 'rgba(124, 58, 237, 0.065)');
    ctx.fill();
    ctx.restore();

    drawPolyline3D(ctx, proj, upperPts, isDark ? '#c4b5fd' : '#6d28d9', 2.4);
    drawPolyline3D(ctx, proj, lowerPts, isDark ? 'rgba(196, 181, 253, 0.62)' : 'rgba(109, 40, 217, 0.52)', 1.8, { dash: [6, 5] });

    // Line of Nodes + small anchor dots & frameless radial outward labels
    const nodeA = { x: uNode.x * orbitR * 1.18, y: 0, z: uNode.z * orbitR * 1.18 };
    const nodeB = { x: -uNode.x * orbitR * 1.18, y: 0, z: -uNode.z * orbitR * 1.18 };
    drawLine3D(ctx, proj, nodeA, nodeB, isDark ? 'rgba(232, 121, 249, 0.68)' : 'rgba(162, 28, 175, 0.58)', 1.4, [6, 4]);

    const ascPt = computeOrbitPoint3D(solved.nodeAngleDeg, solved.nodeAngleDeg, visualTiltRad, orbitR, orbOpts);
    const descPt = computeOrbitPoint3D(solved.nodeAngleDeg + 180, solved.nodeAngleDeg, visualTiltRad, orbitR, orbOpts);
    const nodeDotFill = isDark ? '#a78bfa' : '#7c3aed';
    const nodeDotStroke = isDark ? '#060b19d9' : '#f8fafcd9';
    drawAnchorDot(ctx, proj, ascPt, nodeDotFill, 2.8, nodeDotStroke);
    drawAnchorDot(ctx, proj, descPt, nodeDotFill, 2.8, nodeDotStroke);

    queueRadialCleanLabel(labelQueue, proj, ascPt, { x: 0, y: 0, z: 0 }, 'โหนดขึ้น', {
      isDark,
      tier: 'secondary',
      fontSize: 9.8,
      radialOffsetPx: 13,
      priority: 2
    });
    queueRadialCleanLabel(labelQueue, proj, descPt, { x: 0, y: 0, z: 0 }, 'โหนดลง', {
      isDark,
      tier: 'secondary',
      fontSize: 9.8,
      radialOffsetPx: 13,
      priority: 2
    });

    // Perigee & Apogee apsides markers (gated on nodePlane so portrait mobile starts clean!)
    if (visE > 0.01) {
      const pPt = computeOrbitPoint3D(solved.perigeeAngleDeg, solved.nodeAngleDeg, visualTiltRad, orbitR, orbOpts);
      const aPt = computeOrbitPoint3D(solved.perigeeAngleDeg + 180, solved.nodeAngleDeg, visualTiltRad, orbitR, orbOpts);
      drawLine3D(ctx, proj, pPt, aPt, isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(217, 119, 6, 0.26)', 1.1, [3, 5]);
      const apDotStroke = isDark ? '#060b19d9' : '#f8fafcd9';
      drawAnchorDot(ctx, proj, pPt, isDark ? '#e2e8f0' : '#475569', 2.8, apDotStroke);
      drawAnchorDot(ctx, proj, aPt, isDark ? '#94a3b8' : '#64748b', 2.8, apDotStroke);
      if (!isSideView) {
        queueRadialCleanLabel(labelQueue, proj, pPt, { x: 0, y: 0, z: 0 }, 'ใกล้สุด', {
          isDark,
          tier: 'secondary',
          fontSize: 9.8,
          radialOffsetPx: 13,
          priority: 2
        });
        queueRadialCleanLabel(labelQueue, proj, aPt, { x: 0, y: 0, z: 0 }, 'ไกลสุด', {
          isDark,
          tier: 'secondary',
          fontSize: 9.8,
          radialOffsetPx: 13,
          priority: 2
        });
      }
    }
  } else {
    const ringPts = sampleHalfOrbit(0, 360, 72);
    drawPolyline3D(ctx, proj, ringPts, isDark ? 'rgba(148, 163, 184, 0.50)' : 'rgba(51, 65, 85, 0.42)', 1.45, { closed: true });
  }

  // 3. Sidereal vs Synodic reference overlay
  if (state.showSiderealCompare) {
    drawLine3D(ctx, proj, { x: -orbitR * 1.24, y: 0, z: 0 }, { x: orbitR * 1.32, y: 0, z: 0 }, isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(71, 85, 105, 0.4)', 1.2, [3, 4]);
    queueCleanLabel3D(labelQueue, proj, { x: orbitR * 1.26, y: -earthR * 2.1, z: 0 }, 'ดาวฤกษ์อ้างอิง', {
      isDark,
      tier: 'secondary',
      fontSize: 9.8,
      priority: 2
    });

    const lagArcPts = [];
    for (let i = 0; i <= 18; i += 1) {
      const a = d2r((i / 18) * solved.sidereal.lagAngleDeg);
      lagArcPts.push({ x: Math.cos(a) * orbitR * 0.72, y: 0, z: -Math.sin(a) * orbitR * 0.72 });
    }
    drawPolyline3D(ctx, proj, lagArcPts, '#fbbf24', 2.4, { dash: [5, 3] });
    const midLag = d2r(solved.sidereal.lagAngleDeg / 2);
    queueCleanLabel3D(
      labelQueue, proj,
      { x: Math.cos(midLag) * orbitR * 0.86, y: 0, z: -Math.sin(midLag) * orbitR * 0.86 },
      `Psyn − Psid = ${solved.sidereal.lagDays.toFixed(2)} วัน (${solved.sidereal.lagAngleDeg.toFixed(1)}°)`,
      {
        isDark,
        tier: 'secondary',
        fontSize: 9.8,
        priority: 2
      }
    );
  }

  // 4. Incoming Sun rays & Tapered Shadow cones (drawn BEFORE spheres & labels!)
  //    In WebGL2 3D mode, shadow cones are depth-sorted inside WebGL2 — draw 2D sun direction arrows only
  //    AFTER confirming WebGL2 actually rendered so fallback mode never duplicates the 'แสงอาทิตย์' label.
  const canTry3D = !layoutOpts.prefer2D && !_activePrefer2D && typeof document !== 'undefined' && typeof WebGLRenderingContext !== 'undefined';

  // 5. Zero-Gap Elongation Angle Arc (sweeps 0 -> eclipticAzRad cleanly onto Moon's radial line)
  if (state.layers.elongation) {
    const arcR = orbitR * 0.56;
    const steps = Math.max(12, Math.ceil((eclipticAzRad * 180) / Math.PI / 5));
    const arcPts = [];
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * eclipticAzRad;
      arcPts.push({ x: Math.cos(a) * arcR, y: 0, z: -Math.sin(a) * arcR });
    }

    drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, { x: orbitR * 0.92, y: 0, z: 0 }, isDark ? 'rgba(251, 191, 36, 0.62)' : 'rgba(217, 119, 6, 0.6)', 1.5, [4, 3]);
    const moonEcliptic = { x: moonPos.x, y: 0, z: moonPos.z };
    drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, moonEcliptic, isDark ? 'rgba(56, 189, 248, 0.80)' : 'rgba(2, 132, 199, 0.72)', 1.8);
    if (arcPts.length >= 2 && solved.elongationDeg > 0.5 && solved.elongationDeg < 359.5) {
      drawPolyline3D(ctx, proj, arcPts, isDark ? '#38bdf8' : '#0284c7', 2.6);
    }

    const midPsi = eclipticAzRad / 2;
    queueRadialCleanLabel(
      labelQueue, proj,
      { x: Math.cos(midPsi) * arcR, y: 0, z: -Math.sin(midPsi) * arcR },
      { x: 0, y: 0, z: 0 },
      `${solved.elongationDeg.toFixed(0)}°`,
      {
        isDark,
        tier: 'secondary',
        fontSize: 10.5,
        weight: '600',
        radialOffsetPx: 12,
        priority: 1
      }
    );
  }

  // Vertical drop line from Moon to ecliptic plane when inclination > 0
  if (solved.inclinationDeg > 0 && state.layers.nodePlane) {
    drawLine3D(ctx, proj, moonPos, { x: moonPos.x, y: 0, z: moonPos.z }, isDark ? 'rgba(196, 181, 253, 0.72)' : 'rgba(109, 40, 217, 0.6)', 1.35, [3, 3]);
  }

  // 6. Depth-sorted Earth (+ true 3D Triaxial Tidal Ellipsoid Shell) & Moon spheres
  const pEarthDepth = proj.transform(0, 0, 0).z;
  const pMoonDepth = proj.transform(moonPos.x, moonPos.y, moonPos.z).z;
  let earthScreen = null;
  let moonScreen = null;
  let webglUsed = false;

  if (canTry3D) {
    if (!isTrueScale) {
      const ribbonPts = sampleHalfOrbit(0, 360, 96);
      renderLunarOrbitRibbon3D(ctx, { x: 0, y: 0, w: width, h: height }, ribbonPts, {
        yawDeg: camera.yawDeg,
        pitchDeg: camera.pitchDeg,
        focal: 1000,
        zoom,
        cx,
        cy,
        dpr: layoutOpts.dpr || 1,
        width: 3.6,
        color: state.layers.nodePlane ? 0xc4b5fd : 0x38bdf8,
        tailColor: state.layers.nodePlane ? 0x6366f1 : 0x0ea5e9,
        opacity: 0.42
      });
    }
    const earthConeRes = computeEarthUmbraVisualLength(orbitR, earthR);
    const moonConeRes = computeMoonShadowConeAtPhase(solved.distanceKm, solved.elongationDeg, orbitR, earthR);
    const tidalAxes3D = (state.layers.tidalBulge && !isTrueScale)
      ? computeTidalEllipsoidAxes(solved.elongationDeg, solved.distanceKm, earthR)
      : null;
    const tideStr = solved.tides?.tideType === 'king' ? 1.0 : (solved.tides?.tideType === 'spring' ? 0.78 : 0.28);

    // Draw WebGL2 3D Earth (Blue-Marble + solar eclipse shadow), Tidal Bulge, Shadow Cones & Cratered Moon
    const res3D = renderLunarOrbit3D(ctx, { x: 0, y: 0, w: width, h: height }, {
      yawDeg: camera.yawDeg,
      pitchDeg: camera.pitchDeg,
      focal: 1000,
      zoom,
      cx,
      cy,
      dpr: layoutOpts.dpr || 1,
      isDark,
      earthR,
      moonR,
      moonPos,
      localTimeHours: solved.localTimeHours,
      elongationDeg: solved.elongationDeg,
      tidalLocked: solved.sidereal.tidalLocked,
      eclipse: solved.eclipse,
      earthTextures: getEarthTexturesFor3D(),
      moonPhotoImg: ensureMoonTexture(),
      showTidalBulge: Boolean(state.layers.tidalBulge && !isTrueScale),
      tidalAxes: tidalAxes3D,
      tideStrength: tideStr,
      showShadowCones: Boolean(state.layers.sunShadow && !isTrueScale),
      earthUmbraRAtOrbit: earthConeRes.umbraRadiusAtOrbit,
      earthPenumbraRAtOrbit: earthConeRes.penumbraRadiusAtOrbit,
      earthCone: {
        umbraLen: earthConeRes.umbraLen,
        umbraEndR: 0,
        penLen: earthConeRes.penumbraLen,
        penEndR: earthConeRes.penumbraEndR
      },
      moonCone: {
        umbraLen: moonConeRes.umbraLen,
        umbraEndR: 0,
        penLen: moonConeRes.penumbraLen,
        penEndR: moonR * 2.0
      }
    });
    if (res3D.rendered) {
      webglUsed = true;
      const pe = proj.project(0, 0, 0);
      const pm = proj.project(moonPos.x, moonPos.y, moonPos.z);
      earthScreen = { sx: pe.sx, sy: pe.sy, r: Math.max(isTrueScale ? 2.5 : 8, earthR * pe.k * zoom) };
      moonScreen = { sx: pm.sx, sy: pm.sy, r: Math.max(isTrueScale ? 1.5 : 8, moonR * pm.k * zoom) };

      // Overlay crisp 2D axis, equatorial clock labels, shadow cross-section rings, observer horizon disc & tidal locking flag pin!
      if (state.layers.sunShadow && !isTrueScale) {
        const ringCenter = { x: -orbitR, y: 0, z: 0 };
        const ringNormal = { x: 1, y: 0, z: 0 };
        const penPts = sampleCircle3D(ringCenter, earthConeRes.penumbraRadiusAtOrbit, ringNormal, 48);
        drawPolyline3D(ctx, proj, penPts, isDark ? 'rgba(148, 163, 184, 0.36)' : 'rgba(71, 85, 105, 0.34)', 1.0, { closed: true, dash: [3, 4] });
        const umbPts = sampleCircle3D(ringCenter, earthConeRes.umbraRadiusAtOrbit, ringNormal, 48);
        drawPolyline3D(ctx, proj, umbPts, isDark ? 'rgba(248, 113, 113, 0.72)' : 'rgba(220, 38, 38, 0.65)', 1.4, { closed: true, dash: [4, 3] });
        if (!moonConeRes.reachesEarthSurface && moonPos.x > earthR && Math.abs(moonPos.z) < orbitR * 0.35) {
          const tipPt = { x: moonPos.x - moonConeRes.umbraLen, y: moonPos.y, z: moonPos.z };
          const earthPt = { x: earthR, y: moonPos.y, z: moonPos.z };
          if (tipPt.x > earthPt.x) {
            drawLine3D(ctx, proj, tipPt, earthPt, isDark ? 'rgba(251, 191, 36, 0.52)' : 'rgba(217, 119, 6, 0.48)', 1.25, [3, 3]);
          }
        }
      }
      if (pitchDegSafe(camera.pitchDeg) <= 72 && !isNorthView) {
        drawLine3D(ctx, proj, { x: 0, y: -earthR * 1.55, z: 0 }, { x: 0, y: earthR * 1.85, z: 0 }, isDark ? 'rgba(125, 211, 252, 0.52)' : 'rgba(2, 132, 199, 0.52)', 1.35, [4, 3]);
        if (!isNarrowCanvas || zoom >= 1.25) {
          queueCleanLabel3D(labelQueue, proj, { x: 0, y: earthR * 2.15, z: 0 }, 'ขั้วเหนือสุริยวิถี', { isDark, tier: 'secondary', fontSize: 9.5, priority: 2 });
        }
      }
      if (pitchDegSafe(camera.pitchDeg) >= 32 && (!isNarrowCanvas || zoom >= 1.35) && !isTrueScale) {
        const clockR = earthR * 1.54;
        for (const ck of [
          { h: 12, label: '12:00' },
          { h: 18, label: '18:00' },
          { h: 0, label: '00:00' },
          { h: 6, label: '06:00' }
        ]) {
          const theta = d2r((ck.h - 12) * 15);
          queueCleanLabel3D(labelQueue, proj, { x: Math.cos(theta) * clockR, y: 0, z: -Math.sin(theta) * clockR }, ck.label, {
            isDark,
            tier: 'secondary',
            fontSize: 9,
            priority: 2
          });
        }
      }
      if (state.layers.horizonDisc && !isTrueScale) {
        const obsAngle = d2r((solved.localTimeHours - 12) * 15);
        const obsNormal = { x: Math.cos(obsAngle), y: 0, z: -Math.sin(obsAngle) };
        const uEast = { x: -Math.sin(obsAngle), y: 0, z: -Math.cos(obsAngle) };
        const uWest = { x: Math.sin(obsAngle), y: 0, z: Math.cos(obsAngle) };
        const obsPos = { x: obsNormal.x * earthR, y: 0, z: obsNormal.z * earthR };
        const obsDepth = proj.transform(obsPos.x, obsPos.y, obsPos.z).z;
        if (obsDepth >= pEarthDepth - 2) {
          drawDisc3D(ctx, proj, obsPos, earthR * 0.36, obsNormal, isDark ? 'rgba(16, 185, 129, 0.24)' : 'rgba(5, 150, 105, 0.20)', isDark ? 'rgba(52, 211, 153, 0.90)' : 'rgba(5, 150, 105, 0.85)', 1.4, 32);
          const eastTip = { x: obsPos.x + uEast.x * earthR * 0.56, y: 0, z: obsPos.z + uEast.z * earthR * 0.56 };
          const westTip = { x: obsPos.x + uWest.x * earthR * 0.56, y: 0, z: obsPos.z + uWest.z * earthR * 0.56 };
          drawLine3D(ctx, proj, westTip, eastTip, isDark ? '#34d399' : '#059669', 1.6);
          queueCleanLabel3D(labelQueue, proj, { x: obsPos.x + uEast.x * earthR * 0.72, y: 0, z: obsPos.z + uEast.z * earthR * 0.72 }, 'E', { isDark, tier: 'primary', fontSize: 9, priority: 1 });
          queueCleanLabel3D(labelQueue, proj, { x: obsPos.x + uWest.x * earthR * 0.72, y: 0, z: obsPos.z + uWest.z * earthR * 0.72 }, 'W', { isDark, tier: 'primary', fontSize: 9, priority: 1 });
          const pObs = proj.project(obsPos.x, obsPos.y, obsPos.z);
          ctx.save();
          ctx.beginPath(); ctx.arc(pObs.sx, pObs.sy, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = '#34d399'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.1; ctx.stroke();
          ctx.restore();
          const zenTip = { x: obsNormal.x * (earthR + earthR * 0.88), y: 0, z: obsNormal.z * (earthR + earthR * 0.88) };
          drawLine3D(ctx, proj, obsPos, zenTip, isDark ? '#34d399' : '#059669', 1.5);
          queueCleanLabel3D(labelQueue, proj, { x: obsNormal.x * (earthR + earthR * 1.10), y: 0, z: obsNormal.z * (earthR + earthR * 1.10) }, 'Z', { isDark, tier: 'primary', fontSize: 9.5, priority: 1 });
        }
      }
      if (state.layers.tidalFlag && !isTrueScale) {
        const fDir = computeTidalFlagVector(moonPos, { x: 0, y: 0, z: 0 }, solved.sidereal.tidalLocked);
        const base = { x: moonPos.x + fDir.x * moonR, y: moonPos.y + fDir.y * moonR, z: moonPos.z + fDir.z * moonR };
        const tip = { x: moonPos.x + fDir.x * (moonR + 20), y: moonPos.y + fDir.y * (moonR + 20), z: moonPos.z + fDir.z * (moonR + 20) };
        const pB = proj.project(base.x, base.y, base.z);
        const pT = proj.project(tip.x, tip.y, tip.z);
        ctx.save();
        ctx.strokeStyle = solved.sidereal.tidalLocked ? '#fbbf24' : '#f43f5e';
        ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.moveTo(pB.sx, pB.sy); ctx.lineTo(pT.sx, pT.sy); ctx.stroke();
        ctx.beginPath(); ctx.arc(pB.sx, pB.sy, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = ctx.strokeStyle; ctx.fill();
        const dx = pT.sx - pB.sx; const dy = pT.sy - pB.sy; const len = Math.hypot(dx, dy) || 1;
        const px = -dy / len; const py = dx / len;
        ctx.beginPath(); ctx.moveTo(pT.sx, pT.sy);
        ctx.lineTo(pT.sx + px * 10 - (dx / len) * 2, pT.sy + py * 10 - (dy / len) * 2);
        ctx.lineTo(pT.sx - (dx / len) * 6, pT.sy - (dy / len) * 6);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      if (state.layers.tidalBulge && !isTrueScale) {
        queueCleanLabel3D(labelQueue, proj, { x: 0, y: -earthR * 1.55, z: 0 }, solved.tides?.tideTypeTh || 'กระเปาะน้ำขึ้น–ลง', { isDark, tier: 'secondary', fontSize: 9.5, priority: 2 });
      }
    }
  }

  // Draw exactly one sun-ray set & one 'แสงอาทิตย์' label depending on actual WebGL2 vs 2D fallback path
  if (state.layers.sunShadow) {
    if (webglUsed) {
      const rayCol = isDark ? 'rgba(251, 191, 36, 0.44)' : 'rgba(217, 119, 6, 0.42)';
      const rayStart = orbitR * 1.38;
      const rayEnd = orbitR * 1.06;
      for (const zOff of [-orbitR * 0.34, 0, orbitR * 0.34]) {
        const a = { x: rayStart, y: 0, z: zOff };
        const b = { x: rayEnd, y: 0, z: zOff };
        drawLine3D(ctx, proj, a, b, rayCol, 1.35);
        const pEnd = proj.project(b.x, b.y, b.z);
        const pStart = proj.project(a.x, a.y, a.z);
        const dx = pEnd.sx - pStart.sx;
        const dy = pEnd.sy - pStart.sy;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len; const uy = dy / len;
        ctx.save();
        ctx.fillStyle = isDark ? 'rgba(253, 224, 71, 0.78)' : 'rgba(217, 119, 6, 0.76)';
        ctx.beginPath();
        ctx.moveTo(pEnd.sx, pEnd.sy);
        ctx.lineTo(pEnd.sx - ux * 7 - uy * 4, pEnd.sy - uy * 7 + ux * 4);
        ctx.lineTo(pEnd.sx - ux * 7 + uy * 4, pEnd.sy - uy * 7 - ux * 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      queueCleanLabel3D(labelQueue, proj, { x: rayStart + 14, y: isSideView ? earthR * 1.85 : 0, z: -orbitR * 0.24 }, 'แสงอาทิตย์', {
        isDark, tier: 'secondary', fontSize: 10, priority: 1
      });
    } else {
      drawSunRaysAndShadows(ctx, proj, width, height, moonPos, earthR, moonR, orbitR, state, solved, camera.pitchDeg, labelQueue, isDark);
    }
  }

  if (!webglUsed) {
    const drawEarthWithTides = () => {
      if (state.layers.tidalBulge && !isTrueScale) drawTidalEllipsoidBack(ctx, proj, earthR, solved, isDark);
      const eScr = drawEarthAndObserver(ctx, proj, earthR, solved, state.layers.horizonDisc && !isTrueScale, camera.pitchDeg, isNorthView, labelQueue, isDark, isTrueScale, isNarrowCanvas, zoom);
      if (state.layers.tidalBulge && !isTrueScale) drawTidalEllipsoidFront(ctx, proj, earthR, solved, isDark, isTrueScale);
      return eScr;
    };
    if (pMoonDepth < pEarthDepth) {
      moonScreen = drawMoonInOrbit(ctx, proj, moonPos, moonR, solved, state.layers.tidalFlag, isDark, isTrueScale);
      earthScreen = drawEarthWithTides();
    } else {
      earthScreen = drawEarthWithTides();
      moonScreen = drawMoonInOrbit(ctx, proj, moonPos, moonR, solved, state.layers.tidalFlag, isDark, isTrueScale);
    }
  }

  // Target Locator Radar Rings & Scale Ruler for True 1:1 Scale mode
  if (isTrueScale && earthScreen && moonScreen) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = isDark ? 'rgba(52, 211, 153, 0.85)' : 'rgba(5, 150, 105, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(earthScreen.sx, earthScreen.sy, Math.max(15, earthScreen.r + 8), 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.90)' : 'rgba(2, 132, 199, 0.90)';
    ctx.beginPath();
    ctx.arc(moonScreen.sx, moonScreen.sy, Math.max(13, moonScreen.r + 8), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    labelQueue.push({
      sx: earthScreen.sx,
      sy: earthScreen.sy + Math.max(24, earthScreen.r + 18),
      text: 'โลก',
      opts: {
        isDark,
        tier: 'primary',
        fontSize: 10,
        priority: 1
      }
    });
    labelQueue.push({
      sx: moonScreen.sx,
      sy: moonScreen.sy - Math.max(22, moonScreen.r + 16),
      text: 'ดวงจันทร์',
      opts: {
        isDark,
        tier: 'primary',
        fontSize: 10,
        priority: 1
      }
    });
    drawTrueScaleRuler(ctx, stageRect, proj, orbitR, isDark, layoutOpts);
  }

  // 7. Dedicated Final Label Pass with Clean Halo Text & Collision Guard
  const avoidCircles = [];
  if (earthScreen) avoidCircles.push({ x: earthScreen.sx, y: earthScreen.sy, r: earthScreen.r + 6 });
  if (moonScreen) avoidCircles.push({ x: moonScreen.sx, y: moonScreen.sy, r: moonScreen.r + 6 });
  const measuredLabels = labelQueue.map((lbl) => ({
    ...lbl,
    ...measureCleanLabel(ctx, lbl.text, lbl.opts)
  }));
  const placedLabels = labelCollisionGuard(measuredLabels, labelBounds, {
    minGap: isSideView ? 6 : 4,
    avoidCircles,
    dropSecondaryOnOverlap: isSideView || width <= 640
  });
  if (typeof window !== 'undefined') {
    window.__ggTelemetry = { pillRects: 0, droppedLabels: Math.max(0, measuredLabels.length - placedLabels.length) };
  }
  for (const lbl of placedLabels) {
    drawCleanLabel(ctx, lbl.text, lbl.sx, lbl.sy, labelBounds, { ...lbl.opts, isDark });
  }

  // 8. Moon Phase Inset or Classroom 50:50 Expanded Panel
  const uiDark = layoutOpts.uiIsDark !== undefined ? Boolean(layoutOpts.uiIsDark) : isDark;
  const insetState = { insetCollapsed: state.insetCollapsed, insetCorner: state.insetCorner };
  if (state.insetExpanded && expandedRect) {
    drawMoonExpandedPanel(ctx, expandedRect, solved, uiDark, false);
  } else {
    drawMoonInsetPiP(ctx, width, height, solved, layoutOpts, uiDark, false, insetState);
  }
}

/**
 * Mode: Observer Horizon Dome (`horizon`) — Half-Dome & Full 360° Celestial Sphere
 * Exact 3D observer elongation angle ψ (∠Sun–O–Moon) via SLERP protractor sector.
 */
function renderHorizonDome(ctx, width, height, state, solved, camera, layoutOpts, isDark, stageRect, expandedRect) {
  const sky = state.skyLayers || {
    fullSphere: false,
    elongationArc: true,
    diurnalPaths: true,
    altAzArcs: false,
    skyGrid: true,
    celestialPole: true
  };
  const isFull = Boolean(sky.fullSphere);
  const cx = stageRect.x + stageRect.w / 2;
  const cy = stageRect.y + stageRect.h * (isFull ? 0.50 : 0.56);
  const domeR = (isFull
    ? Math.min(stageRect.w * 0.36, stageRect.h * 0.41)
    : Math.min(stageRect.w * 0.40, stageRect.h * 0.58)
  ) * (camera.zoom || 1);
  const pitchClamped = Math.max(isFull ? -75 : 8, Math.min(82, camera.pitchDeg));
  const focal = 1100;

  const proj = createProjector({
    yawDeg: camera.yawDeg,
    pitchDeg: pitchClamped,
    focal,
    scale: 1,
    cx,
    cy
  });
  const centerDepth = proj.transform(0, 0, 0).z;

  const labelBounds = {
    minX: stageRect.x + 10,
    maxX: state.insetExpanded ? stageRect.x + stageRect.w - 12 : stageRect.x + stageRect.w - 10,
    minY: stageRect.y + 4,
    maxY: stageRect.y + stageRect.h - 6,
    width,
    height
  };
  const labelQueue = [];

  const altAzTo3D = (altDeg, azDeg, r = domeR) => {
    const a = d2r(altDeg);
    const z = d2r(azDeg);
    return {
      x: r * Math.cos(a) * Math.sin(z),
      y: r * Math.sin(a),
      z: -r * Math.cos(a) * Math.cos(z)
    };
  };

  // Sky tint responds softly to Sun altitude
  const sunAlt = solved.sky.sun.altDeg;
  const dayFactor = Math.max(0, Math.min(1, (sunAlt + 12) / 28));
  const domeRimTop = proj.project(0, domeR * 0.4, 0);
  const skyGrad = ctx.createRadialGradient(domeRimTop.sx, domeRimTop.sy, 10, cx, cy, domeR * 1.15);
  if (dayFactor > 0.5) {
    skyGrad.addColorStop(0, `rgba(56, 189, 248, ${0.16 + dayFactor * 0.20})`);
    skyGrad.addColorStop(1, `rgba(14, 116, 144, ${0.06 + dayFactor * 0.12})`);
  } else if (dayFactor > 0.05) {
    skyGrad.addColorStop(0, `rgba(251, 146, 60, ${dayFactor * 0.30})`);
    skyGrad.addColorStop(1, 'rgba(30, 58, 138, 0.16)');
  } else {
    skyGrad.addColorStop(0, isDark ? 'rgba(30, 64, 175, 0.18)' : 'rgba(14, 165, 233, 0.12)');
    skyGrad.addColorStop(1, isDark ? 'rgba(2, 6, 23, 0.10)' : 'rgba(14, 116, 144, 0.08)');
  }

  // A. Outer Dome / Full 360° Sphere Silhouette
  const limb = isFull ? null : computeHorizonDomeLimb(proj, domeR, camera.yawDeg, pitchClamped, 72);
  if (isFull) {
    const rSphereScr = domeR / Math.sqrt(Math.max(1e-4, 1 - (domeR * domeR) / (focal * focal)));
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rSphereScr, 0, Math.PI * 2);
    ctx.fillStyle = skyGrad;
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(51, 65, 85, 0.30)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.save();
    ctx.beginPath();
    if (limb.hasUpperArch) {
      limb.upperArchPts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.screen.sx, pt.screen.sy);
        else ctx.lineTo(pt.screen.sx, pt.screen.sy);
      });
      for (let i = 1; i < limb.frontHorizonPts.length; i += 1) {
        ctx.lineTo(limb.frontHorizonPts[i].screen.sx, limb.frontHorizonPts[i].screen.sy);
      }
      ctx.closePath();
    } else {
      limb.frontHorizonPts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.screen.sx, pt.screen.sy);
        else ctx.lineTo(pt.screen.sx, pt.screen.sy);
      });
      ctx.closePath();
    }
    ctx.fillStyle = skyGrad;
    ctx.fill();
    ctx.restore();
  }

  const drawSunBody = (dimmed = false) => {
    const sPos = altAzTo3D(solved.sky.sun.altDeg, solved.sky.sun.azDeg);
    const pS = proj.project(sPos.x, sPos.y, sPos.z);
    ctx.save();
    if (dimmed) ctx.globalAlpha = 0.45;
    const sg = ctx.createRadialGradient(pS.sx, pS.sy, 2, pS.sx, pS.sy, 28);
    sg.addColorStop(0, '#fef9c3');
    sg.addColorStop(0.45, 'rgba(251, 191, 36, 0.85)');
    sg.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(pS.sx, pS.sy, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    labelQueue.push({
      sx: pS.sx,
      sy: pS.sy - 24,
      text: `ดวงอาทิตย์ Alt ${solved.sky.sun.altDeg.toFixed(0)}°`,
      opts: {
        isDark,
        tier: 'secondary',
        fontSize: 9.5,
        priority: 2
      }
    });
  };

  const drawMoonBody = (dimmed = false) => {
    const mPos = altAzTo3D(solved.sky.moon.altDeg, solved.sky.moon.azDeg);
    const pM = proj.project(mPos.x, mPos.y, mPos.z);
    if (!dimmed) {
      drawLine3D(ctx, proj, mPos, { x: mPos.x, y: 0, z: mPos.z }, isDark ? 'rgba(125, 211, 252, 0.34)' : 'rgba(2, 132, 199, 0.32)', 1.2, [3, 3]);
    }
    const psi = wrap360(solved.elongationDeg);
    const skyRotRad = psi > 180 ? solved.sky.brightLimbAngleRad - Math.PI : solved.sky.brightLimbAngleRad;
    ctx.save();
    if (dimmed) ctx.globalAlpha = 0.48;
    drawMoonDiscPhase(ctx, pM.sx, pM.sy, 17, psi, {
      rotationRad: skyRotRad,
      eclipse: solved.eclipse,
      showTexture: true,
      isDark
    });
    ctx.restore();
    labelQueue.push({
      sx: pM.sx,
      sy: pM.sy + (dimmed ? 24 : -26),
      text: dimmed
        ? `ใต้ขอบฟ้า (Alt ${solved.sky.moon.altDeg.toFixed(0)}°)`
        : `${solved.phase.shortTh} • Alt ${solved.sky.moon.altDeg.toFixed(0)}°`,
      opts: {
        isDark,
        tier: 'primary',
        fontSize: dimmed ? 9.5 : 10,
        priority: 1
      }
    });
  };

  const drawDiurnalHalf = (decDeg, wantAbove, frontOpts, backOpts) => {
    const pts = computeDiurnalArcPoints(solved.latitudeDeg, decDeg, 4);
    let seg = [];
    for (const pt of pts) {
      const ok = wantAbove ? pt.altDeg >= 0 : pt.altDeg <= 0;
      if (ok) seg.push(altAzTo3D(pt.altDeg, pt.azDeg));
      else if (seg.length >= 2) { drawDepthCuedCurve3D(ctx, proj, seg, centerDepth, frontOpts, backOpts); seg = []; }
      else seg = [];
    }
    if (seg.length >= 2) drawDepthCuedCurve3D(ctx, proj, seg, centerDepth, frontOpts, backOpts);
  };

  // Lower hemisphere elements in Full 360° Sphere mode (drawn BEFORE emerald horizon disc!)
  if (isFull) {
    if (sky.skyGrid) {
      for (const altDeg of [-30, -60]) {
        const ring = [];
        for (let az = 0; az <= 360; az += 5) ring.push(altAzTo3D(altDeg, az, domeR));
        drawDepthCuedCurve3D(
          ctx, proj, ring, centerDepth,
          { color: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(51, 65, 85, 0.12)', width: 0.9, dash: [3, 4] },
          { color: isDark ? 'rgba(148, 163, 184, 0.07)' : 'rgba(51, 65, 85, 0.06)', width: 0.75, dash: [3, 5] }
        );
      }
      const pvLow = [];
      const merLow = [];
      for (let i = 0; i <= 48; i += 1) {
        const t = Math.PI + (i / 48) * Math.PI;
        pvLow.push({ x: domeR * Math.cos(t), y: domeR * Math.sin(t), z: 0 });
        merLow.push({ x: 0, y: domeR * Math.sin(t), z: -domeR * Math.cos(t) });
      }
      drawDepthCuedCurve3D(
        ctx, proj, pvLow, centerDepth,
        { color: isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(51, 65, 85, 0.16)', width: 1.0, dash: [3, 4] },
        { color: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(51, 65, 85, 0.07)', width: 0.8, dash: [3, 5] }
      );
      drawDepthCuedCurve3D(
        ctx, proj, merLow, centerDepth,
        { color: isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.30)', width: 1.25, dash: [4, 4] },
        { color: isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.14)', width: 1.0, dash: [4, 5] }
      );
      drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, { x: 0, y: -domeR, z: 0 }, isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(51, 65, 85, 0.22)', 1, [3, 4]);
      queueCleanLabel3D(labelQueue, proj, { x: 0, y: -domeR * 1.09, z: 0 }, 'Na (ใต้เท้า)', {
        isDark,
        tier: 'secondary',
        fontSize: 9.5,
        priority: 2
      });
    }
    if (sky.diurnalPaths) {
      drawDiurnalHalf(
        0, false,
        { color: isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(217, 119, 6, 0.24)', width: 1.15, dash: [3, 5] },
        { color: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.12)', width: 1.0, dash: [3, 5] }
      );
      drawDiurnalHalf(
        solved.eclipse.eclipticLatDeg, false,
        { color: isDark ? 'rgba(125, 211, 252, 0.32)' : 'rgba(2, 132, 199, 0.28)', width: 1.25, dash: [3, 5] },
        { color: isDark ? 'rgba(125, 211, 252, 0.15)' : 'rgba(2, 132, 199, 0.14)', width: 1.0, dash: [3, 5] }
      );
    }
    if (!solved.sky.sun.aboveHorizon) drawSunBody(true);
    if (!solved.sky.moon.aboveHorizon) drawMoonBody(true);
  }

  // B. Translucent Emerald Horizon Disc + Crosshairs + 30° Azimuth Degree Ticks
  const horizRimPts = sampleCircle3D({ x: 0, y: 0, z: 0 }, domeR, { x: 0, y: 1, z: 0 }, 80);
  if (state.layers.horizonDisc || isFull) {
    const pOriginDisc = proj.project(0, 0, 0);
    const discGrad = ctx.createRadialGradient(pOriginDisc.sx, pOriginDisc.sy, domeR * 0.04, pOriginDisc.sx, pOriginDisc.sy, domeR);
    if (isDark) {
      discGrad.addColorStop(0, 'rgba(16, 185, 129, 0.24)');
      discGrad.addColorStop(0.65, 'rgba(14, 116, 144, 0.18)');
      discGrad.addColorStop(1, 'rgba(15, 23, 42, 0.12)');
    } else {
      discGrad.addColorStop(0, 'rgba(16, 185, 129, 0.24)');
      discGrad.addColorStop(0.65, 'rgba(2, 132, 199, 0.14)');
      discGrad.addColorStop(1, 'rgba(16, 185, 129, 0.08)');
    }
    drawDisc3D(ctx, proj, { x: 0, y: 0, z: 0 }, domeR, { x: 0, y: 1, z: 0 }, discGrad, null, 0, 80);
  }
  drawLine3D(ctx, proj, { x: 0, y: 0, z: -domeR }, { x: 0, y: 0, z: domeR }, isDark ? 'rgba(52, 211, 153, 0.42)' : 'rgba(4, 120, 87, 0.42)', 1, [4, 4]);
  drawLine3D(ctx, proj, { x: -domeR, y: 0, z: 0 }, { x: domeR, y: 0, z: 0 }, isDark ? 'rgba(52, 211, 153, 0.42)' : 'rgba(4, 120, 87, 0.42)', 1, [4, 4]);

  drawDepthCuedCurve3D(
    ctx, proj, horizRimPts, centerDepth,
    { color: isDark ? '#10b981' : '#059669', width: 2.2 },
    { color: isDark ? 'rgba(16, 185, 129, 0.42)' : 'rgba(4, 120, 87, 0.42)', width: 1.6, dash: [5, 4] }
  );

  for (let az = 0; az < 360; az += 30) {
    const isCardinal = az % 90 === 0;
    const innerR = domeR * (isCardinal ? 0.935 : 0.955);
    drawLine3D(
      ctx, proj,
      altAzTo3D(0, az, innerR),
      altAzTo3D(0, az, domeR),
      isDark ? 'rgba(52, 211, 153, 0.65)' : 'rgba(4, 120, 87, 0.65)',
      isCardinal ? 1.8 : 1.0
    );
  }

  // C. Upper Sky Grid (sky.skyGrid)
  if (sky.skyGrid) {
    for (const altDeg of [30, 60]) {
      const ring = [];
      for (let az = 0; az <= 360; az += 5) ring.push(altAzTo3D(altDeg, az, domeR));
      drawDepthCuedCurve3D(
        ctx, proj, ring, centerDepth,
        { color: isDark ? 'rgba(148, 163, 184, 0.26)' : 'rgba(51, 65, 85, 0.22)', width: 1.05 },
        { color: isDark ? 'rgba(148, 163, 184, 0.10)' : 'rgba(51, 65, 85, 0.09)', width: 0.85, dash: [3, 4] }
      );
    }

    const primeVertPts = [];
    const merPts = [];
    for (let i = 0; i <= 48; i += 1) {
      const t = (i / 48) * Math.PI;
      primeVertPts.push({ x: domeR * Math.cos(t), y: domeR * Math.sin(t), z: 0 });
      merPts.push({ x: 0, y: domeR * Math.sin(t), z: -domeR * Math.cos(t) });
    }
    drawDepthCuedCurve3D(
      ctx, proj, primeVertPts, centerDepth,
      { color: isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(51, 65, 85, 0.28)', width: 1.15 },
      { color: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(51, 65, 85, 0.12)', width: 0.9, dash: [3, 4] }
    );
    drawDepthCuedCurve3D(
      ctx, proj, merPts, centerDepth,
      { color: isDark ? '#38bdf8' : '#0284c7', width: 1.85 },
      { color: isDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.32)', width: 1.2, dash: [4, 4] }
    );
    drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, { x: 0, y: domeR, z: 0 }, isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(51, 65, 85, 0.28)', 1, [3, 4]);
    queueCleanLabel3D(labelQueue, proj, { x: 0, y: domeR * 1.07, z: 0 }, 'Z (เหนือศีรษะ)', {
      isDark,
      tier: 'primary',
      fontSize: 10,
      priority: 1
    });
  }

  // Half-dome exact upper hemisphere silhouette rim
  if (!isFull && limb && limb.hasUpperArch) {
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(51, 65, 85, 0.32)';
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    limb.upperArchPts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.screen.sx, pt.screen.sy);
      else ctx.lineTo(pt.screen.sx, pt.screen.sy);
    });
    ctx.stroke();
    ctx.restore();
  }

  // D. Celestial Pole Axis (sky.celestialPole)
  if (sky.celestialPole) {
    const isNorthLat = solved.latitudeDeg >= 0;
    const poleAlt = isNorthLat ? solved.latitudeDeg : -solved.latitudeDeg;
    const poleAz = isNorthLat ? 0 : 180;
    const polePos = altAzTo3D(poleAlt, poleAz, domeR);
    const poleStart = isFull ? { x: -polePos.x, y: -polePos.y, z: -polePos.z } : { x: 0, y: 0, z: 0 };
    drawLine3D(ctx, proj, poleStart, polePos, isDark ? 'rgba(56, 189, 248, 0.72)' : 'rgba(2, 132, 199, 0.72)', 1.4, [4, 3]);
    const pPole = proj.project(polePos.x, polePos.y, polePos.z);
    ctx.save();
    ctx.beginPath();
    ctx.arc(pPole.sx, pPole.sy, 4, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? '#38bdf8' : '#0284c7';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
    labelQueue.push({
      sx: pPole.sx,
      sy: pPole.sy - 14,
      text: `${isNorthLat ? 'NCP' : 'SCP'} (${Math.abs(solved.latitudeDeg).toFixed(0)}°)`,
      opts: {
        isDark,
        tier: 'secondary',
        fontSize: 9.5,
        priority: 2
      }
    });
  }

  // Cardinal Direction Labels
  for (const d of [
    { label: 'N', pos: { x: 0, y: 0, z: -domeR * 1.10 } },
    { label: 'E', pos: { x: domeR * 1.10, y: 0, z: 0 } },
    { label: 'S', pos: { x: 0, y: 0, z: domeR * 1.10 } },
    { label: 'W', pos: { x: -domeR * 1.10, y: 0, z: 0 } }
  ]) {
    queueCleanLabel3D(labelQueue, proj, d.pos, d.label, {
      isDark,
      tier: 'primary',
      fontSize: 11,
      weight: '700',
      priority: 1
    });
  }

  // E. Above-Horizon Diurnal Paths & Rise/Set Horizon Pins (sky.diurnalPaths)
  if (sky.diurnalPaths) {
    drawDiurnalHalf(
      0, true,
      { color: isDark ? 'rgba(251, 191, 36, 0.62)' : 'rgba(217, 119, 6, 0.58)', width: 1.6, dash: [4, 4] },
      { color: isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(217, 119, 6, 0.25)', width: 1.2, dash: [4, 4] }
    );
    drawDiurnalHalf(
      solved.eclipse.eclipticLatDeg, true,
      { color: isDark ? '#7dd3fc' : '#0284c7', width: 2.1 },
      { color: isDark ? 'rgba(125, 211, 252, 0.36)' : 'rgba(2, 132, 199, 0.34)', width: 1.4, dash: [4, 3] }
    );

    const moonDec = clamp(solved.eclipse.eclipticLatDeg, -10, 10);
    const cosAzRise = clamp(Math.sin(d2r(moonDec)) / Math.max(0.05, Math.cos(d2r(solved.latitudeDeg))), -1, 1);
    const azRise = (Math.acos(cosAzRise) * 180) / Math.PI;
    const azSet = 360 - azRise;
    for (const pin of [
      { pos: altAzTo3D(0, azRise, domeR), text: `จุดขึ้น ${solved.sky.riseText}` },
      { pos: altAzTo3D(0, azSet, domeR), text: `จุดตก ${solved.sky.setText}` }
    ]) {
      const pp = proj.project(pin.pos.x, pin.pos.y, pin.pos.z);
      ctx.save();
      ctx.beginPath();
      ctx.arc(pp.sx, pp.sy, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#38bdf8' : '#0284c7';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
      labelQueue.push({
        sx: pp.sx,
        sy: pp.sy + 14,
        text: pin.text,
        opts: {
          isDark,
          tier: 'secondary',
          fontSize: 9.2,
          priority: 2
        }
      });
    }
  }

  // F. True 3D Observer Elongation Angle ψ (∠Sun–O–Moon) via SLERP Protractor Fan (NO chord!)
  if (sky.elongationArc) {
    const uSun = altAzTo3D(solved.sky.sun.altDeg, solved.sky.sun.azDeg, 1);
    const uMoon = altAzTo3D(solved.sky.moon.altDeg, solved.sky.moon.azDeg, 1);
    const elong = computeObserverElongationArc3D(uSun, uMoon, domeR, { sectorScale: 0.36, steps: 36 });
    const bothAbove = solved.sky.sun.aboveHorizon && solved.sky.moon.aboveHorizon;

    if (isFull || bothAbove) {
      drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, elong.sunEnd, isDark ? '#fbbf24' : '#d97706', 1.85);
      drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, elong.moonEnd, isDark ? '#38bdf8' : '#0284c7', 1.85);

      const pO = proj.project(0, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pO.sx, pO.sy);
      elong.sectorArcPts.forEach((pt) => {
        const p = proj.project(pt.x, pt.y, pt.z);
        ctx.lineTo(p.sx, p.sy);
      });
      ctx.closePath();
      ctx.fillStyle = isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.12)';
      ctx.fill();
      ctx.restore();

      drawPolyline3D(ctx, proj, elong.sectorArcPts, isDark ? '#fbbf24' : '#d97706', 2.2);
      if (elong.isRightAngle && elong.rightAngleCornerPts.length === 3) {
        drawPolyline3D(ctx, proj, elong.rightAngleCornerPts, isDark ? '#fde047' : '#b45309', 1.8);
      }
      drawPolyline3D(ctx, proj, elong.greatCirclePts, isDark ? 'rgba(251, 191, 36, 0.52)' : 'rgba(217, 119, 6, 0.48)', 1.35, { dash: [4, 4] });

      queueCleanLabel3D(
        labelQueue,
        proj,
        elong.midSectorPt,
        `ψ = ${solved.elongationDeg.toFixed(0)}°`,
        {
          isDark,
          tier: 'primary',
          fontSize: 10,
          priority: 1
        }
      );
    } else {
      if (solved.sky.sun.aboveHorizon) {
        drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, elong.sunEnd, isDark ? '#fbbf24' : '#d97706', 1.85);
      }
      if (solved.sky.moon.aboveHorizon) {
        drawLine3D(ctx, proj, { x: 0, y: 0, z: 0 }, elong.moonEnd, isDark ? '#38bdf8' : '#0284c7', 1.85);
      }
      const visArc = elong.sectorArcPts.filter((pt) => pt.y >= 0);
      const visGreat = elong.greatCirclePts.filter((pt) => pt.y >= 0);
      if (visArc.length >= 2) drawPolyline3D(ctx, proj, visArc, isDark ? 'rgba(251, 191, 36, 0.65)' : 'rgba(217, 119, 6, 0.60)', 1.7, { dash: [3, 3] });
      if (visGreat.length >= 2) drawPolyline3D(ctx, proj, visGreat, isDark ? 'rgba(251, 191, 36, 0.34)' : 'rgba(217, 119, 6, 0.32)', 1.2, { dash: [4, 4] });
    }
  }

  // G. Optional Alt/Az Measurement Arcs (sky.altAzArcs — default OFF!)
  if (sky.altAzArcs && (solved.sky.moon.aboveHorizon || isFull)) {
    const mAz = wrap360(solved.sky.moon.azDeg);
    const mAlt = solved.sky.moon.altDeg;

    const azPts = [];
    const azSteps = Math.max(10, Math.ceil(mAz / 6));
    for (let i = 0; i <= azSteps; i += 1) {
      azPts.push(altAzTo3D(0, (i / azSteps) * mAz, domeR));
    }
    if (azPts.length >= 2) {
      drawPolyline3D(ctx, proj, azPts, isDark ? '#fbbf24' : '#d97706', 2.2);
      queueCleanLabel3D(labelQueue, proj, altAzTo3D(0, mAz / 2, domeR * 1.02), `Az ${mAz.toFixed(0)}°`, {
        isDark,
        tier: 'secondary',
        fontSize: 9.5,
        priority: 2
      });
    }

    const altPts = [];
    const altSteps = Math.max(8, Math.ceil(Math.abs(mAlt) / 4));
    for (let i = 0; i <= altSteps; i += 1) {
      altPts.push(altAzTo3D((i / altSteps) * mAlt, mAz, domeR));
    }
    if (altPts.length >= 2) {
      drawPolyline3D(ctx, proj, altPts, isDark ? '#38bdf8' : '#0284c7', 2.2);
      queueCleanLabel3D(labelQueue, proj, altAzTo3D(mAlt / 2, mAz, domeR * 1.02), `Alt ${mAlt.toFixed(0)}°`, {
        isDark,
        tier: 'secondary',
        fontSize: 9.5,
        priority: 2
      });
    }
  }

  // Observer dot O(0,0,0)
  const pCenter = proj.project(0, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(pCenter.sx, pCenter.sy, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // H. Above-Horizon Sun & Moon Bodies
  if (solved.sky.sun.aboveHorizon) drawSunBody(false);
  if (solved.sky.moon.aboveHorizon) drawMoonBody(false);

  // Dedicated clean halo label pass with collision guard
  const measuredDomeLabels = labelQueue.map((lbl) => ({
    ...lbl,
    ...measureCleanLabel(ctx, lbl.text, lbl.opts)
  }));
  const placedDomeLabels = labelCollisionGuard(measuredDomeLabels, labelBounds, {
    minGap: 4,
    avoidCircles: [],
    dropSecondaryOnOverlap: width <= 640
  });
  for (const lbl of placedDomeLabels) {
    drawCleanLabel(ctx, lbl.text, lbl.sx, lbl.sy, labelBounds, { ...lbl.opts, isDark });
  }

  // Bottom-left compact status card strictly clamped inside stageRect (hidden on narrow mobile to clear Moon Pill)
  if (!(width < 460 && !state.insetExpanded)) {
    const isNarrowSky = width < 460;
    const cardX = stageRect.x + 14;
    const cardW = Math.min(stageRect.w - 24, stageRect.w < 460 ? 200 : 236);
    const cardH = isNarrowSky ? 68 : 82;
    const cardY = Math.max(stageRect.y + 6, stageRect.y + stageRect.h - (isNarrowSky ? 100 : 90));
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, Math.max(160, cardW), cardH, 14);
    ctx.fillStyle = isDark ? 'rgba(8, 15, 32, 0.86)' : 'rgba(255, 255, 255, 0.90)';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(125, 211, 252, 0.25)' : 'rgba(2, 132, 199, 0.22)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${isNarrowSky ? 10.5 : 11}px Kanit, Sarabun, sans-serif`;
    ctx.fillStyle = isDark ? '#7dd3fc' : '#0369a1';
    ctx.fillText(`ท้องฟ้าละติจูด ${solved.latitudeDeg.toFixed(0)}°${solved.latitudeDeg >= 0 ? 'N' : 'S'}`, cardX + 12, cardY + (isNarrowSky ? 16 : 20));

    ctx.font = `600 ${isNarrowSky ? 9.5 : 10.2}px Sarabun, sans-serif`;
    ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
    ctx.fillText(`ขึ้น ${solved.sky.riseText}  •  สูงสุด ${solved.sky.transitText}  •  ตก ${solved.sky.setText}`, cardX + 12, cardY + (isNarrowSky ? 35 : 42));

    ctx.fillStyle = solved.sky.moon.aboveHorizon ? (isDark ? '#34d399' : '#059669') : (isDark ? '#fb7185' : '#e11d48');
    ctx.fillText(
      solved.sky.moon.aboveHorizon ? 'ดวงจันทร์อยู่เหนือขอบฟ้า' : 'ดวงจันทร์ลับขอบฟ้า',
      cardX + 12,
      cardY + (isNarrowSky ? 53 : 63)
    );
    ctx.restore();
  }

  // PiP Inset or Classroom 50:50 Expanded Panel in Zenith-Up mode
  const uiDark = layoutOpts.uiIsDark !== undefined ? Boolean(layoutOpts.uiIsDark) : isDark;
  const insetState = { insetCollapsed: state.insetCollapsed, insetCorner: state.insetCorner };
  if (state.insetExpanded && expandedRect) {
    drawMoonExpandedPanel(ctx, expandedRect, solved, uiDark, true);
  } else {
    drawMoonInsetPiP(ctx, width, height, solved, layoutOpts, uiDark, true, insetState);
  }
}

/**
 * Main canvas entry point.
 */
export function renderLunarStage(ctx, width, height, state, solved, camera, layoutOpts = {}) {
  const prevPrefer2D = _activePrefer2D;
  _activePrefer2D = Boolean(layoutOpts.prefer2D);
  try {
    return renderLunarStageInner(ctx, width, height, state, solved, camera, layoutOpts);
  } finally {
    _activePrefer2D = prevPrefer2D;
  }
}

let _activePrefer2D = false;

function renderLunarStageInner(ctx, width, height, state, solved, camera, layoutOpts = {}) {
  const uiIsDark = layoutOpts.isDark !== false;
  const stageIsDark = true; // Deep-Space Observatory backdrop in BOTH Dark & Light UI modes
  const stageLayoutOpts = { ...layoutOpts, uiIsDark };
  const dpr = layoutOpts.dpr || 1;
  drawBackdrop(ctx, width, height, stageIsDark, dpr);

  const leftOff = layoutOpts.leftOffset || 0;
  const topSafe = layoutOpts.topSafe || 88;
  const bottomSafe = layoutOpts.bottomSafe || 90;
  const usableW = Math.max(240, width - leftOff);
  const usableH = Math.max(220, height - topSafe - bottomSafe);

  let stageRect = { x: leftOff, y: topSafe, w: usableW, h: usableH };
  let expandedRect = null;

  if (state.insetExpanded) {
    const isLandscapeSplit = (usableW >= 720 && usableW >= usableH * 0.85) || (usableW >= 540 && usableW > usableH * 1.25);
    if (isLandscapeSplit) {
      stageRect = { x: leftOff, y: topSafe, w: usableW * 0.54, h: usableH };
      expandedRect = { x: leftOff + usableW * 0.54 + 6, y: topSafe + 4, w: usableW * 0.46 - 18, h: usableH - 12 };
    } else {
      stageRect = { x: leftOff, y: topSafe, w: usableW, h: usableH * 0.46 };
      expandedRect = { x: leftOff + 10, y: topSafe + usableH * 0.46 + 4, w: usableW - 20, h: usableH * 0.54 - 10 };
    }
  }

  if (camera.preset === 'horizon') {
    renderHorizonDome(ctx, width, height, state, solved, camera, stageLayoutOpts, stageIsDark, stageRect, expandedRect);
  } else {
    renderOrbitScene(ctx, width, height, state, solved, camera, stageLayoutOpts, stageIsDark, stageRect, expandedRect);
  }
}
