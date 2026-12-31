/**
 * Lunar Phases & Eclipses — Aurora Real-World Engine v4.0 Visual Effects Adapter
 * Pure Vanilla ES Module (Zero-Build, ZERO extra WebGL contexts).
 *
 * Uses the shared singleton WebGLRenderer owned by diorama-core.js?v=13 for:
 *  - Smooth tapered 3D lunar orbit glow ribbon (trajectory-ribbons-3d.js?v=13)
 *  - Multi-layer HDR solar corona billboard during total solar eclipse (luminous-corona-kit.js?v=13)
 *  - Pure-math equirectangular -> orthographic near-side Moon canvas baker (replaces legacy ASU JPG)
 *  - NASA Blue Marble + Black Marble Earth texture bundle builder for renderLunarOrbit3D
 */

import * as THREE from '../share/vendor/three.module.min.js';
import {
  DEG2RAD,
  getSharedWebGLRenderer,
  setSharedRendererSize,
  onWebGLContextChange
} from '../share/realworld/diorama-core.js?v=13';
import {
  createOrbitRibbon3D,
  updateOrbitRibbon3D
} from '../share/realworld/trajectory-ribbons-3d.js?v=13';
import {
  createCoronaBillboard,
  updateCoronaTheme
} from '../share/realworld/luminous-corona-kit.js?v=13';

/**
 * Pure math: maps a normalized orthographic near-side lunar disc coordinate (nx, ny) in [-1, 1]
 * (nx = +East / Mare Crisium, ny = +North) onto equirectangular UV coordinates (u, v) in [0, 1].
 * Returns null outside the unit disc.
 */
export function orthoDiskToEquirectUv(nx, ny) {
  const r2 = nx * nx + ny * ny;
  if (r2 > 1.0) return null;
  const nz = Math.sqrt(Math.max(0, 1.0 - r2));
  const lon = Math.atan2(nx, nz); // [-pi/2, +pi/2]
  const lat = Math.asin(Math.max(-1, Math.min(1, ny))); // [-pi/2, +pi/2]
  const u = 0.5 + lon / (Math.PI * 2);
  const v = 0.5 - lat / Math.PI;
  return { u, v, lon, lat, nz };
}

let cachedOrthoMoonCanvas = null;
let cachedOrthoMoonSrcRef = null;

/**
 * Reprojects NASA LRO equirectangular moon_lro.webp onto an orthographic near-side canvas
 * matching both astro-bodies-3d.js's MOON_FRAG orthographic sampler and 2D drawMoonDiscPhase.
 */
export function bakeOrthoNearSideMoonCanvas(equirectImg, size = 512) {
  if (typeof document === 'undefined' || !equirectImg || !(equirectImg.naturalWidth > 0)) return null;
  if (cachedOrthoMoonCanvas && cachedOrthoMoonSrcRef === equirectImg) return cachedOrthoMoonCanvas;

  const sw = equirectImg.naturalWidth;
  const sh = equirectImg.naturalHeight;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) return null;
  sctx.drawImage(equirectImg, 0, 0, sw, sh);
  const srcData = sctx.getImageData(0, 0, sw, sh).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = size;
  outCanvas.height = size;
  const octx = outCanvas.getContext('2d');
  if (!octx) return null;
  const outImg = octx.createImageData(size, size);
  const dst = outImg.data;
  const half = (size - 1) * 0.5;

  for (let py = 0; py < size; py += 1) {
    const ny = (half - py) / half;
    for (let px = 0; px < size; px += 1) {
      const nx = (px - half) / half;
      const o = (py * size + px) * 4;
      const r2 = nx * nx + ny * ny;
      // Slightly clamp edge pixels so bilinear mip sampling never reads transparent black
      let effX = nx;
      let effY = ny;
      let alpha = 255;
      if (r2 > 1.0) {
        const inv = 1.0 / Math.sqrt(r2);
        effX = nx * inv;
        effY = ny * inv;
        alpha = r2 < 1.06 ? 255 : 0;
      }
      const uv = orthoDiskToEquirectUv(effX, effY);
      if (!uv || alpha === 0) {
        dst[o] = 148; dst[o + 1] = 152; dst[o + 2] = 160; dst[o + 3] = 0;
        continue;
      }
      const sx = Math.max(0, Math.min(sw - 1, Math.round(uv.u * (sw - 1))));
      const sy = Math.max(0, Math.min(sh - 1, Math.round(uv.v * (sh - 1))));
      const si = (sy * sw + sx) * 4;
      dst[o] = srcData[si];
      dst[o + 1] = srcData[si + 1];
      dst[o + 2] = srcData[si + 2];
      dst[o + 3] = 255;
    }
  }
  octx.putImageData(outImg, 0, 0);

  // Duck-type HTMLImageElement fields checked by bindRealMoonPhoto in astro-bodies-3d.js
  outCanvas.complete = true;
  outCanvas.naturalWidth = size;
  outCanvas.naturalHeight = size;
  cachedOrthoMoonCanvas = outCanvas;
  cachedOrthoMoonSrcRef = equirectImg;
  return outCanvas;
}

let cachedAtlasEarth = null;
let cachedDayRef = null;
let cachedNightRef = null;

/**
 * Builds { albedoCanvas, landMaskCanvas, nightLightsCanvas } from real NASA
 * earth_day.webp + earth_night.webp so renderLunarOrbit3D uses v4.0 Atlas maps.
 */
export function buildAtlasEarthTextures(dayImg, nightImg, fallbackBaked = null) {
  if (typeof document === 'undefined' || !dayImg || !(dayImg.naturalWidth > 0)) return fallbackBaked;
  const nightReady = Boolean(nightImg && nightImg.naturalWidth > 0);
  if (cachedAtlasEarth && cachedDayRef === dayImg && cachedNightRef === (nightReady ? nightImg : null)) {
    return cachedAtlasEarth;
  }

  const w = 1024;
  const h = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const actx = albedoCanvas.getContext('2d');
  if (!actx) return fallbackBaked;
  actx.drawImage(dayImg, 0, 0, w, h);

  let landMaskCanvas = fallbackBaked?.landMaskCanvas || null;
  if (!landMaskCanvas) {
    landMaskCanvas = document.createElement('canvas');
    landMaskCanvas.width = w;
    landMaskCanvas.height = h;
    const mctx = landMaskCanvas.getContext('2d');
    if (mctx) {
      const data = actx.getImageData(0, 0, w, h).data;
      const maskImg = mctx.createImageData(w, h);
      const md = maskImg.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Simple ocean vs land heuristic: deep blue dominance => ocean (0), otherwise land (255)
        const isOcean = b > r + 24 && b > g + 8 && r < 110;
        const v = isOcean ? 0 : 255;
        md[i] = v; md[i + 1] = v; md[i + 2] = v; md[i + 3] = 255;
      }
      mctx.putImageData(maskImg, 0, 0);
    }
  }

  const nightLightsCanvas = document.createElement('canvas');
  nightLightsCanvas.width = w;
  nightLightsCanvas.height = h;
  const nctx = nightLightsCanvas.getContext('2d');
  if (nctx) {
    nctx.fillStyle = '#000000';
    nctx.fillRect(0, 0, w, h);
    if (nightReady) {
      nctx.drawImage(nightImg, 0, 0, w, h);
    }
  }

  cachedAtlasEarth = { albedoCanvas, landMaskCanvas, nightLightsCanvas, fromAtlas: true };
  cachedDayRef = dayImg;
  cachedNightRef = nightReady ? nightImg : null;
  return cachedAtlasEarth;
}

// =========================================================================
// SHARED SINGLETON 3D ORBIT RIBBON & ECLIPSE CORONA SCENES (0 extra WebGL ctx)
// =========================================================================
let ribbonState = null;
let coronaState = null;
let ctxHookBound = false;

function ensureCtxHook() {
  if (ctxHookBound) return;
  ctxHookBound = true;
  onWebGLContextChange((ev) => {
    if (ev === 'lost') {
      ribbonState = null;
      coronaState = null;
    }
  });
}

function initRibbonScene() {
  if (ribbonState) return ribbonState;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1.5, 20, 4000);
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const ribbon = createOrbitRibbon3D(THREE, {
    maxPoints: 160,
    width: 3.4,
    color: 0x38bdf8,
    tailColor: 0x0ea5e9,
    opacity: 0.72,
    closed: true,
    taperHead: false,
    renderOrder: 2
  });
  rootGroup.add(ribbon);

  ribbonState = { scene, camera, rootGroup, ribbon, camPos: new THREE.Vector3(), invQ: new THREE.Quaternion() };
  return ribbonState;
}

/**
 * Renders a smooth, camera-aware 3D luminous orbit ribbon matching projection3d.js.
 */
export function renderLunarOrbitRibbon3D(ctx, rect, pts, params = {}) {
  if (!pts || pts.length < 3 || typeof document === 'undefined') return { rendered: false };
  ensureCtxHook();
  const renderer = getSharedWebGLRenderer();
  if (!renderer) return { rendered: false };

  const s = initRibbonScene();
  const w = Math.max(64, Math.round(rect.w));
  const h = Math.max(64, Math.round(rect.h));
  const dpr = Math.max(1, Math.min(1.5, params.dpr || 1));
  setSharedRendererSize(w, h, dpr);

  const prevToneMapping = renderer.toneMapping;
  try {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);

    const yawDeg = params.yawDeg ?? -26;
    const pitchDeg = params.pitchDeg ?? 28;
    const focal = params.focal ?? 1000;
    const zoom = params.zoom ?? 1.0;
    const cx = params.cx ?? (rect.x + w * 0.5);
    const cy = params.cy ?? (rect.y + h * 0.5);

    const fovDeg = 2 * Math.atan((h * 0.5) / (focal * zoom)) * (180 / Math.PI);
    s.camera.fov = fovDeg;
    s.camera.aspect = w / h;
    s.camera.near = 20;
    s.camera.far = Math.max(3000, focal * 4);
    s.camera.position.set(0, 0, focal);
    s.camera.lookAt(0, 0, 0);
    s.camera.setViewOffset(w, h, (w * 0.5) - (cx - rect.x), (h * 0.5) - (cy - rect.y), w, h);
    s.camera.updateProjectionMatrix();

    const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawDeg * DEG2RAD);
    const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchDeg * DEG2RAD);
    s.rootGroup.quaternion.copy(qX).multiply(qY);
    s.rootGroup.updateMatrixWorld(true);

    // Camera position in rootGroup local space so billboarded ribbon always faces viewer
    s.invQ.copy(s.rootGroup.quaternion).invert();
    s.camPos.set(0, 0, focal).applyQuaternion(s.invQ);

    updateOrbitRibbon3D(s.ribbon, pts, {
      cameraPos: s.camPos,
      width: params.width ?? 3.2,
      color: params.color ?? 0x38bdf8,
      tailColor: params.tailColor ?? 0x818cf8,
      opacity: params.opacity ?? 0.68,
      closed: true
    });

    renderer.render(s.scene, s.camera);
    ctx.drawImage(renderer.domElement, rect.x, rect.y, w, h);
    return { rendered: true };
  } finally {
    renderer.toneMapping = prevToneMapping;
  }
}

function initCoronaScene() {
  if (coronaState) return coronaState;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-2.0, 2.0, 2.0, -2.0, 0.1, 10);
  camera.position.set(0, 0, 4);
  camera.lookAt(0, 0, 0);
  const corona = createCoronaBillboard(THREE, {
    color: 0xfffbeb,
    outerColor: 0x7dd3fc,
    scale: 1.95,
    opacity: 0.90,
    warm: true
  });
  scene.add(corona);
  coronaState = { scene, camera, corona };
  return coronaState;
}

/**
 * Multi-layer HDR solar corona billboard layered behind the eclipsed Sun during solar-total.
 */
export function renderTotalEclipseCorona3D(ctx, cx, cy, radius, opts = {}) {
  if (typeof document === 'undefined' || !(radius >= 10)) return { rendered: false };
  ensureCtxHook();
  const renderer = getSharedWebGLRenderer();
  if (!renderer) return { rendered: false };

  const s = initCoronaScene();
  const boxSize = Math.max(48, Math.round(radius * 3.1));
  const dpr = Math.max(1, Math.min(1.5, opts.dpr || 1));
  setSharedRendererSize(boxSize, boxSize, dpr);

  const prevToneMapping = renderer.toneMapping;
  try {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    updateCoronaTheme(s.corona, {
      isDark: opts.isDark !== false,
      scale: 2.05,
      opacity: 0.78,
      color: 0xfff7ed,
      outerColor: 0xfbbf24
    });
    renderer.render(s.scene, s.camera);
    ctx.drawImage(renderer.domElement, cx - boxSize * 0.5, cy - boxSize * 0.5, boxSize, boxSize);
    return { rendered: true };
  } finally {
    renderer.toneMapping = prevToneMapping;
  }
}
