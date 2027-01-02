import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  SYNODIC_MONTH_DAYS,
  SIDEREAL_MONTH_DAYS,
  ORBIT_INCLINATION_DEG,
  PERIGEE_KM,
  MEAN_DISTANCE_KM,
  APOGEE_KM,
  wrap360,
  wrap180,
  wrap24,
  formatHoursHM,
  ageToElongation,
  elongationToAge,
  computeIllumination,
  getThaiLunarPhase,
  evaluateEclipse,
  computeHorizontalCoords,
  computeObserverSky,
  computeSiderealSynodic,
  solveLunarState,
  computeMonthlyCurve,
  computeDiurnalArcPoints,
  computeTerminatorPoints,
  computeShadowMaskPoints,
  computeOrbitMoonPos3D,
  computeTidalFlagVector,
  computeMoonUmbraVisualLength,
  computeMoonShadowConeAtPhase,
  computeEarthUmbraVisualLength,
  computeKeplerDistanceKm,
  computeKeplerAngularSpeedFactor,
  getVisualEccentricity,
  computeTidalState,
  computeDailyTideCurve,
  computeTidalBulgeRadius,
  computeTidalEllipsoidAxes,
  computeTrueScaleGeometry,
  getDefaultLayerVisibility,
  LUNAR_DAY_HOURS
} from '../js/lunar-engine.js';
import { CAMERA_PRESETS, resolveLabelCollisions, createProjector, computeHorizonDomeLimb, computeObserverElongationArc3D, drawCleanLabel, labelCollisionGuard, getCleanLabelColors } from '../js/projection3d.js';
import { renderLunarStage, computeInsetLayout, computeExpandedPanelLayout } from '../js/canvas-renderer.js';
import { plainFallbackFromTex, tokenizeCanvasMath } from '../js/math-render.js';
import { getNodeChartFooterLayout } from '../js/charts.js';
import { LUNAR_MISSIONS, LUNAR_PROBLEMS } from '../js/missions.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');

// ---------------------------------------------------------------------------
// 1. Angle & Time Utilities
// ---------------------------------------------------------------------------
test('wrap360 wraps negative and >360 angles cleanly', () => {
  assert.equal(wrap360(0), 0);
  assert.equal(wrap360(360), 0);
  assert.equal(wrap360(-90), 270);
  assert.equal(wrap360(450), 90);
});

test('wrap180 maps angles to [-180, 180]', () => {
  assert.equal(wrap180(0), 0);
  assert.equal(wrap180(270), -90);
  assert.equal(wrap180(-270), 90);
  assert.equal(wrap180(180), 180);
});

test('wrap24 and formatHoursHM handle wraparound', () => {
  assert.equal(wrap24(24), 0);
  assert.equal(wrap24(-6), 18);
  assert.equal(formatHoursHM(0), '00:00');
  assert.equal(formatHoursHM(18.5), '18:30');
  assert.equal(formatHoursHM(24.25), '00:15');
});

test('ageToElongation and elongationToAge are inverses', () => {
  assert.ok(Math.abs(ageToElongation(SYNODIC_MONTH_DAYS / 2) - 180) < 1e-6);
  assert.ok(Math.abs(elongationToAge(90) - SYNODIC_MONTH_DAYS / 4) < 1e-6);
  assert.ok(Math.abs(elongationToAge(ageToElongation(12.34)) - 12.34) < 1e-6);
});

// ---------------------------------------------------------------------------
// 2. Illumination Fraction k = (1 - cos psi) / 2
// ---------------------------------------------------------------------------
test('computeIllumination returns exact 0%, 50%, 100%', () => {
  assert.ok(Math.abs(computeIllumination(0) - 0) < 1e-9);
  assert.ok(Math.abs(computeIllumination(90) - 0.5) < 1e-9);
  assert.ok(Math.abs(computeIllumination(180) - 1) < 1e-9);
  assert.ok(Math.abs(computeIllumination(270) - 0.5) < 1e-9);
  assert.ok(Math.abs(computeIllumination(360) - 0) < 1e-9);
});

test('computeIllumination returns 25% at 60 deg and 75% at 120 deg', () => {
  assert.ok(Math.abs(computeIllumination(60) - 0.25) < 1e-9);
  assert.ok(Math.abs(computeIllumination(120) - 0.75) < 1e-9);
  assert.ok(Math.abs(computeIllumination(240) - 0.75) < 1e-9);
  assert.ok(Math.abs(computeIllumination(300) - 0.25) < 1e-9);
});

// ---------------------------------------------------------------------------
// 3. Thai Lunar Calendar Phases
// ---------------------------------------------------------------------------
test('Thai phase: New Moon (psi = 0, 358)', () => {
  assert.equal(getThaiLunarPhase(0).id, 'new');
  assert.equal(getThaiLunarPhase(0).nameTh, 'จันทร์ดับ (แรม 15 ค่ำ)');
  assert.equal(getThaiLunarPhase(358).id, 'new');
});

test('Thai phase: Waxing Crescent & First Quarter (ขึ้น 8 ค่ำ)', () => {
  const wc = getThaiLunarPhase(45);
  assert.equal(wc.id, 'waxing-crescent');
  assert.equal(wc.waxing, true);
  assert.equal(wc.waxingType, 'ขึ้น');

  const fq = getThaiLunarPhase(96);
  assert.equal(fq.id, 'first-quarter');
  assert.equal(fq.shortTh, 'ขึ้น 8 ค่ำ');
});

test('Thai phase: Waxing Gibbous & Full Moon (ขึ้น 15 ค่ำ)', () => {
  const wg = getThaiLunarPhase(144);
  assert.equal(wg.id, 'waxing-gibbous');
  assert.equal(wg.kham, 12);

  const fm = getThaiLunarPhase(180);
  assert.equal(fm.id, 'full');
  assert.equal(fm.nameTh, 'จันทร์เพ็ญ (ขึ้น 15 ค่ำ)');
});

test('Thai phase: Waning Gibbous, Last Quarter (แรม 8 ค่ำ), Waning Crescent', () => {
  const wg = getThaiLunarPhase(228);
  assert.equal(wg.id, 'waning-gibbous');
  assert.equal(wg.waxingType, 'แรม');

  const lq = getThaiLunarPhase(276);
  assert.equal(lq.id, 'last-quarter');
  assert.equal(lq.shortTh, 'แรม 8 ค่ำ');

  const wc = getThaiLunarPhase(324);
  assert.equal(wc.id, 'waning-crescent');
  assert.equal(wc.waxing, false);
});

// ---------------------------------------------------------------------------
// 4. Rise / Transit / Set Times & Observer Sky
// ---------------------------------------------------------------------------
test('Rise / Transit / Set: New Moon rises 06:00, transits 12:00, sets 18:00', () => {
  const sky = computeObserverSky({ elongationDeg: 0, localTimeHours: 12, latitudeDeg: 15 });
  assert.ok(Math.abs(sky.riseHours - 6) < 0.05);
  assert.ok(Math.abs(sky.transitHours - 12) < 0.05);
  assert.ok(Math.abs(sky.setHours - 18) < 0.05);
});

test('Rise / Transit / Set: First Quarter rises 12:00, transits 18:00, sets 00:00', () => {
  const sky = computeObserverSky({ elongationDeg: 90, localTimeHours: 18, latitudeDeg: 15 });
  assert.ok(Math.abs(sky.riseHours - 12) < 0.05);
  assert.ok(Math.abs(sky.transitHours - 18) < 0.05);
  assert.ok(Math.abs(wrap24(sky.setHours)) < 0.05);
});

test('Rise / Transit / Set: Full Moon rises ~18:00, transits ~00:00, sets ~06:00', () => {
  const sky = computeObserverSky({ elongationDeg: 180, localTimeHours: 0, latitudeDeg: 15 });
  assert.ok(Math.abs(sky.riseHours - 18) < 0.05);
  assert.ok(Math.abs(wrap24(sky.transitHours)) < 0.05);
  assert.ok(Math.abs(sky.setHours - 6) < 0.05);
});

test('Rise / Transit / Set: Last Quarter rises ~00:00, transits ~06:00, sets ~12:00', () => {
  const sky = computeObserverSky({ elongationDeg: 270, localTimeHours: 6, latitudeDeg: 15 });
  assert.ok(Math.abs(wrap24(sky.riseHours)) < 0.05);
  assert.ok(Math.abs(sky.transitHours - 6) < 0.05);
  assert.ok(Math.abs(sky.setHours - 12) < 0.05);
});

test('computeHorizontalCoords places noon equinox Sun South at lat 15N with Alt 75', () => {
  const sunNoon = computeHorizontalCoords(15, 0, 0);
  assert.ok(Math.abs(sunNoon.altDeg - 75) < 1e-6);
  assert.ok(Math.abs(sunNoon.azDeg - 180) < 1e-6);
  assert.equal(sunNoon.aboveHorizon, true);
});

test('Bright-limb angle flips orientation between Northern (+15N) and Southern (-35S) hemispheres', () => {
  const north = computeObserverSky({ elongationDeg: 45, localTimeHours: 19, latitudeDeg: 15 });
  const south = computeObserverSky({ elongationDeg: 45, localTimeHours: 19, latitudeDeg: -35 });
  const diff = Math.abs(wrap180(north.brightLimbAngleDeg - south.brightLimbAngleDeg));
  assert.ok(diff > 35, `Expected clear bright-limb tilt difference between +15N and -35S, got ${diff.toFixed(1)} deg`);
});

test('Diurnal arc points span -180..+180 and include horizon crossings', () => {
  const pts = computeDiurnalArcPoints(15, 0, 10);
  assert.equal(pts.length, 37);
  assert.ok(pts.some((p) => p.aboveHorizon));
  assert.ok(pts.some((p) => !p.aboveHorizon));
});

// ---------------------------------------------------------------------------
// 5. 3D Eclipse Geometry (Inclination, Nodes, Perigee vs Apogee)
// ---------------------------------------------------------------------------
test('No eclipse when inclination 5.145 deg and Moon is far from node', () => {
  const solarMiss = evaluateEclipse({ elongationDeg: 0, nodeAngleDeg: 90, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: MEAN_DISTANCE_KM });
  const lunarMiss = evaluateEclipse({ elongationDeg: 180, nodeAngleDeg: 90, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(solarMiss.kind, 'none');
  assert.equal(lunarMiss.kind, 'none');
  assert.ok(Math.abs(Math.abs(solarMiss.eclipticLatDeg) - ORBIT_INCLINATION_DEG) < 0.05);
});

test('Ideal 0 deg inclination produces eclipses at every New & Full Moon', () => {
  const solar = evaluateEclipse({ elongationDeg: 0, nodeAngleDeg: 90, inclinationDeg: 0, distanceKm: PERIGEE_KM });
  const lunar = evaluateEclipse({ elongationDeg: 180, nodeAngleDeg: 90, inclinationDeg: 0, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(solar.isSolar, true);
  assert.equal(lunar.isLunar, true);
  assert.equal(solar.kind, 'solar-total');
  assert.equal(lunar.kind, 'lunar-total');
});

test('Solar eclipse at node: Perigee -> total, Apogee -> annular', () => {
  const total = evaluateEclipse({ elongationDeg: 0, nodeAngleDeg: 0, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: PERIGEE_KM });
  const annular = evaluateEclipse({ elongationDeg: 0, nodeAngleDeg: 0, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: APOGEE_KM });
  assert.equal(total.kind, 'solar-total');
  assert.ok(total.angularRatio > 1, 'Moon angular size must exceed Sun at perigee');
  assert.equal(annular.kind, 'solar-annular');
  assert.ok(annular.angularRatio < 1, 'Moon angular size must be smaller than Sun at apogee');
});

test('Solar eclipse slightly off node triggers partial eclipse', () => {
  const partial = evaluateEclipse({ elongationDeg: 0, nodeAngleDeg: 15, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(partial.kind, 'solar-partial');
  assert.equal(partial.isSolar, true);
});

test('Lunar eclipse classifications: total, partial, penumbral', () => {
  const total = evaluateEclipse({ elongationDeg: 180, nodeAngleDeg: 0, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: MEAN_DISTANCE_KM });
  const partial = evaluateEclipse({ elongationDeg: 180, nodeAngleDeg: 9, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: MEAN_DISTANCE_KM });
  const penumbral = evaluateEclipse({ elongationDeg: 180, nodeAngleDeg: 14, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(total.kind, 'lunar-total');
  assert.equal(partial.kind, 'lunar-partial');
  assert.equal(penumbral.kind, 'lunar-penumbral');
});

test('Descending node (nodeAngle = 180) also produces eclipses', () => {
  const solar = evaluateEclipse({ elongationDeg: 0, nodeAngleDeg: 180, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: PERIGEE_KM });
  const lunar = evaluateEclipse({ elongationDeg: 180, nodeAngleDeg: 180, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(solar.kind, 'solar-total');
  assert.equal(lunar.kind, 'lunar-total');
});

// ---------------------------------------------------------------------------
// 6. Sidereal vs Synodic & Tidal Locking
// ---------------------------------------------------------------------------
test('Sidereal month completes 360 deg in 27.32166 d while Synodic lags ~2.21 d', () => {
  const atSid = computeSiderealSynodic(SIDEREAL_MONTH_DAYS, true);
  assert.ok(atSid.siderealOrbitDeg < 1 || atSid.siderealOrbitDeg > 359);
  assert.ok(atSid.synodicElongationDeg > 325 && atSid.synodicElongationDeg < 340);
  assert.ok(Math.abs(atSid.lagDays - (SYNODIC_MONTH_DAYS - SIDEREAL_MONTH_DAYS)) < 1e-6);

  const atSyn = computeSiderealSynodic(SYNODIC_MONTH_DAYS, true);
  assert.ok(atSyn.synodicElongationDeg < 1 || atSyn.synodicElongationDeg > 359);
});

test('Tidal Locking keeps flag facing Earth (0 deg relative) across full orbit', () => {
  for (const d of [0, 5, 10, 14.77, 22, 27.32, 29.53]) {
    const locked = computeSiderealSynodic(d, true);
    assert.ok(Math.abs(locked.flagRelativeToEarthDeg) < 1e-6);
  }
  const unlockedQtr = computeSiderealSynodic(SIDEREAL_MONTH_DAYS / 4, false);
  assert.ok(Math.abs(unlockedQtr.flagRelativeToEarthDeg) > 60);
});

// ---------------------------------------------------------------------------
// 7. Full Solver & Monthly Curve
// ---------------------------------------------------------------------------
test('solveLunarState combines phase, eclipse, sky, and sidereal snapshots', () => {
  const res = solveLunarState({ elongationDeg: 180, localTimeHours: 0, latitudeDeg: 15, useTilt: true, nodeAngleDeg: 0, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(res.phase.id, 'full');
  assert.equal(res.eclipse.kind, 'lunar-total');
  assert.equal(res.sky.moon.aboveHorizon, true);
  assert.equal(res.sky.sun.aboveHorizon, false);
});

test('computeMonthlyCurve returns bounded values and detects eclipses near node', () => {
  const curve = computeMonthlyCurve({ nodeAngleDeg: 0, inclinationDeg: ORBIT_INCLINATION_DEG, distanceKm: PERIGEE_KM, samples: 120 });
  assert.equal(curve.length, 121);
  assert.ok(curve.every((p) => p.illuminationPct >= 0 && p.illuminationPct <= 100));
  assert.ok(curve.some((p) => p.eclipseKind === 'solar-total'));
  assert.ok(curve.some((p) => p.eclipseKind === 'lunar-total'));
});

// ---------------------------------------------------------------------------
// 8. Missions & Problems Evaluators + Plain Option Hygiene
// ---------------------------------------------------------------------------
test('All 4 missions pass with their intended target configurations', () => {
  const s1 = solveLunarState({ elongationDeg: 90, localTimeHours: 18, useTilt: true, nodeAngleDeg: 60, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(LUNAR_MISSIONS[0].evaluate(s1, s1).passed, true);

  const s2 = solveLunarState({ elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, distanceKm: PERIGEE_KM });
  assert.equal(LUNAR_MISSIONS[1].evaluate(s2, s2).passed, true);

  const s3 = solveLunarState({ elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, distanceKm: APOGEE_KM });
  assert.equal(LUNAR_MISSIONS[2].evaluate(s3, s3).passed, true);

  const s4 = solveLunarState({ elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 0, distanceKm: MEAN_DISTANCE_KM });
  assert.equal(LUNAR_MISSIONS[3].evaluate(s4, s4).passed, true);
});

test('No raw $ or \\text in any mission/problem plainTitle or <option>', () => {
  for (const m of LUNAR_MISSIONS) {
    assert.equal(m.plainTitle.includes('$'), false, `Raw $ in ${m.id}`);
    assert.equal(m.plainTitle.includes('\\text'), false, `Raw \\text in ${m.id}`);
  }
  for (const p of LUNAR_PROBLEMS) {
    assert.equal(p.plainTitle.includes('$'), false, `Raw $ in ${p.id}`);
    assert.equal(p.plainTitle.includes('\\text'), false, `Raw \\text in ${p.id}`);
    assert.ok(p.choices.length === 4);
  }
  const html = readText('index.html');
  const options = [...html.matchAll(/<option[^>]*>([\s\S]*?)<\/option>/gi)];
  for (const m of options) {
    assert.equal(m[1].includes('$'), false, `Raw $ in <option>: ${m[1]}`);
    assert.equal(m[1].includes('\\text'), false, `Raw \\text in <option>: ${m[1]}`);
  }
});

// ---------------------------------------------------------------------------
// 9. Math Typography & Cold-Offline Fallback
// ---------------------------------------------------------------------------
test('plainFallbackFromTex converts Greek symbols and strips spacing macros', () => {
  const out = plainFallbackFromTex('k\\;=\\frac{1-\\cos\\psi}{2}\\quad\\text{และ}\\,\\beta\\approx 0^\\circ');
  assert.equal(out.includes('\\;'), false);
  assert.equal(out.includes('\\,'), false);
  assert.equal(out.includes('\\quad'), false);
  assert.equal(out.includes('\\text'), false);
  assert.ok(out.includes('ψ'));
  assert.ok(out.includes('β'));
});

test('tokenizeCanvasMath splits astronomy variables and subscripts', () => {
  const toks = tokenizeCanvasMath('Psyn − Psid = 2.21 วัน | ψ = 90° | dM = 384400');
  assert.ok(toks.some((t) => t.kind === 'var' && t.value === 'P'));
  assert.ok(toks.some((t) => t.kind === 'sub' && t.value === 'syn'));
  assert.ok(toks.some((t) => t.kind === 'sub' && t.value === 'sid'));
  assert.ok(toks.some((t) => t.kind === 'var' && t.value === 'ψ'));
  assert.ok(toks.some((t) => t.kind === 'sub' && t.value === 'M'));
});

// ---------------------------------------------------------------------------
// 10. Static PWA, Aurora v2, Night-Vision, Topbar & Zero-Emoji Gates
// ---------------------------------------------------------------------------
test('index.html enforces astronomy category, hidden nightVisionBtn, and required DOM IDs', () => {
  const html = readText('index.html');
  assert.ok(html.includes('data-sim-category="astronomy"'));
  assert.ok(html.includes('id="nightVisionBtn"'));
  assert.ok(html.includes('data-disable-night-vision="true"'));
  assert.ok(html.includes('hidden data-disable-night-vision="true"'));

  const requiredIds = [
    'ggSidebarToggleBtn',
    'controlPanel',
    'ggLabSwitcherSlot',
    'lpCanvas',
    'lpHudSummary',
    'lpCamBar',
    'lpQuickLayerChips',
    'lpLayersPopover',
    'lpDetailsPopover',
    'lpPlayBtn',
    'lpSpeedBtn',
    'lpAgeSlider',
    'lpResetBtn',
    'lpFirstTimeTip',
    'slElongation',
    'slLocalTime',
    'slLatitude',
    'chkOrbitTilt',
    'slNodeAngle',
    'slMoonDist',
    'chkTidalLock',
    'chkShowSiderealCompare',
    'lpMissionSelect',
    'lpIllumChart',
    'lpNodeChart',
    'lpMissionGrid',
    'lpProblemGrid'
  ];
  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `Missing required DOM ID: ${id}`);
  }
});

test('sw.js sets CACHE_NAME lunar-phases-v65, wires Engine v4.0 atlas/ribbons/corona, defers planet WebPs, ignores search, and has zero cdn.jsdelivr.net', () => {
  const sw = readText('sw.js');
  const html = readText('index.html');
  assert.ok(sw.includes("CACHE_NAME = 'lunar-phases-v65'"));
  assert.ok(sw.includes('share/tooltip.js'));
  assert.equal(sw.includes('moon-texture.jpg'), false, 'legacy ASU-credit moon-texture.jpg must be removed from sw.js');
  assert.ok(sw.includes('share/realworld/solar-system-atlas.js'));
  assert.ok(sw.includes('share/realworld/trajectory-ribbons-3d.js'));
  assert.ok(sw.includes('share/realworld/luminous-corona-kit.js'));
  assert.ok(sw.includes('share/realworld/astro-canvas-2d.js'));
  assert.ok(sw.includes('share/realworld/diorama-core.js'));
  assert.ok(sw.includes('share/realworld/astro-bodies-3d.js'));
  assert.ok(sw.includes('share/geo/world-110m.topo.json'));
  assert.ok(sw.includes('DEFERRED_IMAGE_URLS') && sw.includes('moon_lro.webp') && sw.includes('earth_day.webp') && sw.includes('earth_night.webp'));
  assert.ok(sw.includes('Response.error()'), 'sw.js must include Response.error() fallback');
  assert.equal(sw.includes('asia-thailand-50m.topo.json'), false, 'lunar-phases must not precache unused asia-thailand-50m.topo.json');
  assert.ok(sw.includes('{ ignoreSearch: true }'));
  assert.equal(sw.includes('cdn.jsdelivr.net'), false, 'sw.js must contain zero cdn.jsdelivr.net references');
  assert.equal(html.includes('cdn.jsdelivr.net'), false, 'index.html must contain zero cdn.jsdelivr.net references');
  assert.equal(html.includes('moon-texture.jpg'), false, 'legacy ASU-credit moon-texture.jpg preload must be removed from index.html');
});

test('v60: all relative ES module imports use ?v=61 and sw.js enforces no-cache fetches for code assets', () => {
  const sw = readText('sw.js');
  assert.ok(sw.includes("cache: 'no-cache'"), 'sw.js must fetch code assets with cache: no-cache');
  const html = readText('index.html');
  assert.ok(html.includes('./styles/main.css?v=65'));
  assert.ok(html.includes('./js/app.js?v=65'));

  const moduleFiles = ['js/app.js', 'js/canvas-renderer.js', 'js/projection3d.js', 'js/charts.js', 'js/missions.js'];
  for (const rel of moduleFiles) {
    const src = readText(rel);
    const matches = [...src.matchAll(/from\s+['"](\.\.?\/[^'"]+\.js(?:\?[^'"]*)?)['"]/g)];
    assert.ok(matches.length > 0, `Expected relative imports in ${rel}`);
    for (const m of matches) {
      if (m[1].includes('/share/')) {
        assert.ok(m[1].endsWith('?v=13'), `Shared module import "${m[1]}" in ${rel} must use ?v=13`);
      } else {
        assert.ok(m[1].endsWith('?v=65'), `Unversioned or stale import "${m[1]}" in ${rel}`);
      }
    }
  }
  const appSrc = readText('js/app.js');
  assert.ok(appSrc.includes('loadWorldGeoData') && appSrc.includes('disposeAstroBodies3D'));
  const renSrc = readText('js/canvas-renderer.js');
  assert.ok(renSrc.includes('renderLunarOrbit3D') && renSrc.includes('renderLunarCloseUp3D'));
});

test('v12: getDefaultLayerVisibility suppresses nodePlane on narrow portrait mobile (<= 640px)', () => {
  assert.equal(getDefaultLayerVisibility(360, 800).nodePlane, false);
  assert.equal(getDefaultLayerVisibility(390, 844).nodePlane, false);
  assert.equal(getDefaultLayerVisibility(440, 956).nodePlane, false);
  assert.equal(getDefaultLayerVisibility(640, 900).nodePlane, false);
  assert.equal(getDefaultLayerVisibility(1280, 800).nodePlane, true);
  assert.equal(getDefaultLayerVisibility(844, 390).nodePlane, true);
});

test('v12: drawCleanLabel emits halo strokeText + fillText with ZERO roundRect/fillRect/strokeRect', () => {
  for (const [isDark, expectedHalo] of [[true, '#060b19d9'], [false, '#f8fafcd9']]) {
    const calls = { roundRect: 0, fillRect: 0, strokeRect: 0, strokeText: [], fillText: [] };
    const ctx = {
      font: '',
      lineJoin: '',
      miterLimit: 10,
      lineWidth: 1,
      strokeStyle: '',
      fillStyle: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save() {},
      restore() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      measureText: (s) => ({ width: String(s).length * 6.5 }),
      roundRect() { calls.roundRect += 1; },
      fillRect() { calls.fillRect += 1; },
      strokeRect() { calls.strokeRect += 1; },
      strokeText(text, x, y) {
        calls.strokeText.push({ text, x, y, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, lineJoin: this.lineJoin, miterLimit: this.miterLimit });
      },
      fillText(text, x, y) {
        calls.fillText.push({ text, x, y, fillStyle: this.fillStyle });
      }
    };
    drawCleanLabel(ctx, 'แสงอาทิตย์', 180, 220, { minX: 10, maxX: 350, minY: 50, maxY: 700, width: 360, height: 800 }, { isDark, tier: 'secondary', fontSize: 10 });
    assert.equal(calls.roundRect, 0);
    assert.equal(calls.fillRect, 0);
    assert.equal(calls.strokeRect, 0);
    assert.ok(calls.strokeText.length >= 1, 'Expected halo strokeText pass');
    assert.ok(calls.fillText.length >= 1, 'Expected foreground fillText pass');
    assert.equal(calls.strokeText[0].strokeStyle, expectedHalo);
    assert.equal(calls.strokeText[0].lineJoin, 'round');
    assert.equal(calls.strokeText[0].miterLimit, 2);
    assert.ok(calls.strokeText[0].lineWidth >= 3 && calls.strokeText[0].lineWidth <= 3.5);
    assert.equal(calls.fillText[0].fillStyle, getCleanLabelColors(isDark).secondary);
  }
});

test('v12: labelCollisionGuard keeps primary labels and drops overlapping secondary labels on tight bounds', () => {
  const tight = { minX: 0, maxX: 100, minY: 0, maxY: 28, width: 100, height: 28 };
  const input = [
    { sx: 50, sy: 14, w: 60, h: 18, priority: 2, text: 'secondary-drop' },
    { sx: 50, sy: 14, w: 60, h: 18, priority: 1, text: 'primary-keep' }
  ];
  const kept = labelCollisionGuard(input, tight, { minGap: 4, avoidCircles: [], dropSecondaryOnOverlap: true });
  assert.equal(kept.length, 1);
  assert.equal(kept[0].text, 'primary-keep');
});

test('v12: renderLunarStage at 360x800 uses Zero Pill-Badges, clean IPST labels, and respects nodePlane toggle', () => {
  const makeMockCtx = () => {
    const noop = () => {};
    const grad = { addColorStop: noop };
    const log = { roundRects: [], fillTexts: [], strokeTexts: 0 };
    return {
      log,
      font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
      miterLimit: 10, textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1, globalCompositeOperation: 'source-over',
      save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, setTransform: noop,
      beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, rect: noop,
      clip: noop, fill: noop, stroke: noop, setLineDash: noop, drawImage: noop,
      fillRect: noop, strokeRect: noop,
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      measureText: (s) => ({ width: String(s).length * 5.8 }),
      roundRect(x, y, w, h, r) { log.roundRects.push({ x, y, w, h, r }); },
      strokeText() { log.strokeTexts += 1; },
      fillText(text, x, y) { log.fillTexts.push(String(text)); }
    };
  };

  const baseState = {
    elongationDeg: 45,
    localTimeHours: 19.5,
    latitudeDeg: 15,
    useTilt: true,
    inclinationDeg: ORBIT_INCLINATION_DEG,
    nodeAngleDeg: 45,
    perigeeAngleDeg: 0,
    orbitShape: 'exaggerated',
    distanceKm: MEAN_DISTANCE_KM,
    tidalLocked: true,
    showSiderealCompare: false,
    insetExpanded: false,
    insetCollapsed: false,
    insetCorner: 'br',
    trueScale: false,
    layers: { sunShadow: true, horizonDisc: true, elongation: true, nodePlane: false, tidalFlag: true, tidalBulge: false },
    skyLayers: { fullSphere: false, elongationArc: true, diurnalPaths: true, altAzArcs: false, skyGrid: true, celestialPole: true }
  };

  const forbiddenOrbitPrefixes = ['☉', '☋', 'Ω', '☾', '★', 'A (', 'P (', '(k ='];
  for (const nodePlane of [false, true]) {
    for (const preset of ['3d', 'side', 'north']) {
      const st = { ...baseState, layers: { ...baseState.layers, nodePlane } };
      const solved = solveLunarState(st);
      const cam = { ...CAMERA_PRESETS[preset], yawDeg: preset === '3d' ? -26 : CAMERA_PRESETS[preset].yawDeg };
      const ctx = makeMockCtx();
      renderLunarStage(ctx, 360, 800, st, solved, cam, { leftOffset: 0, topSafe: 54, bottomSafe: 122, isDark: true, dpr: 1 });

      // Only Compact Moon Pill (1) + expand button glyph (1) may call roundRect in orbit views!
      assert.equal(ctx.log.roundRects.length, 2, `Unexpected roundRect count (${ctx.log.roundRects.length}) for preset=${preset}, nodePlane=${nodePlane}`);
      assert.ok(ctx.log.strokeTexts > 0, `Expected halo strokeText calls for preset=${preset}, nodePlane=${nodePlane}`);

      for (const txt of ctx.log.fillTexts) {
        for (const bad of forbiddenOrbitPrefixes) {
          assert.equal(txt.includes(bad), false, `Forbidden label token "${bad}" in "${txt}" (preset=${preset}, nodePlane=${nodePlane})`);
        }
      }

      const joined = ctx.log.fillTexts.join(' | ');
      assert.ok(joined.includes('แสงอาทิตย์'), `Expected clean แสงอาทิตย์ label in preset=${preset}`);
      if (!nodePlane) {
        for (const hiddenLbl of ['โหนดขึ้น', 'โหนดลง', 'ใกล้สุด', 'ไกลสุด']) {
          assert.equal(joined.includes(hiddenLbl), false, `Expected "${hiddenLbl}" hidden when nodePlane=false`);
        }
      } else if (preset === '3d') {
        assert.ok(joined.includes('โหนดขึ้น') || joined.includes('โหนดลง') || joined.includes('ใกล้สุด') || joined.includes('ไกลสุด'),
          'Expected node/apsides labels when nodePlane=true');
      }
    }
  }

  // Horizon dome at 360x800 must also emit zero diagram pill roundRects (only Moon Pill + expand glyph = 2)
  {
    const solved = solveLunarState(baseState);
    const ctx = makeMockCtx();
    renderLunarStage(ctx, 360, 800, baseState, solved, { ...CAMERA_PRESETS.horizon }, { leftOffset: 0, topSafe: 54, bottomSafe: 122, isDark: true, dpr: 1 });
    assert.equal(ctx.log.roundRects.length, 2, `Unexpected horizon roundRect count: ${ctx.log.roundRects.length}`);
    for (const txt of ctx.log.fillTexts) {
      for (const bad of ['☉', '☋', 'Ω', '☾', '★']) {
        assert.equal(txt.includes(bad), false, `Forbidden symbol "${bad}" in horizon label "${txt}"`);
      }
    }
  }

  const renSrc = readText('js/canvas-renderer.js');
  assert.equal(renSrc.includes('drawClampedMathPill'), false, 'canvas-renderer.js must not call drawClampedMathPill');
  const html = readText('index.html');
  assert.ok(html.includes('แนวโหนด 5.1° และจุดใกล้–ไกลโลก'));
  assert.ok(html.includes('./styles/main.css?v=65'));
  assert.ok(html.includes('./js/app.js?v=65'));
});

test('v11: 440x956 portrait expanded panel keeps all 5 telemetry lines >= 14px inside bottom border & removes ย่อ (M)', () => {
  const rect = { x: 10, y: 391, w: 420, h: 381 };
  const lay = computeExpandedPanelLayout(rect, false);
  assert.equal(lay.layout, 'vertical');
  assert.ok(lay.infoBox.bottom <= rect.y + rect.h - 14, `infoBox clips bottom: ${lay.infoBox.bottom}`);
  assert.ok(lay.lineYs[4] + 6 <= rect.y + rect.h - 14, `Line 5 clips bottom margin: ${lay.lineYs[4] + 6}`);
  assert.ok(lay.moonBox.bottom <= lay.infoBox.top, `Moon overlaps text: ${lay.moonBox.bottom} vs ${lay.infoBox.top}`);
  assert.ok(lay.moonBox.top >= rect.y + lay.headerH, `Moon overlaps header: ${lay.moonBox.top}`);

  const renSrc = readText('js/canvas-renderer.js');
  assert.equal(renSrc.includes('ย่อ (M)'), false, 'Button must say ย่อ without (M)');

  const css = readText('styles/main.css');
  assert.ok(css.includes('@media (max-width: 540px)'));
  assert.ok(css.includes('#lpHudSummary'));
  assert.ok(css.includes('calc(var(--lp-dock-bottom) + 106px)'));

  const html = readText('index.html');
  assert.ok(html.includes('aurora-shell.css?v=13'));
  assert.ok(html.includes('aria-label="ตั้งค่า"'));
  assert.ok(html.includes('gg-sr-only">ตั้งค่า<'));

  const appSrc = readText('js/app.js');
  assert.ok(appSrc.includes('dismissFirstTimeTip'));
});

test('v10: expanded panel uses non-overlapping 2-column layout on short height (210px) and vertical on Desktop', () => {
  const shortRect = { x: 10, y: 280, w: 355, h: 210 };
  const twoCol = computeExpandedPanelLayout(shortRect, false);
  assert.equal(twoCol.layout, 'two-column');
  assert.ok(twoCol.moonBox.right + 6 <= twoCol.infoBox.left, `Moon overlaps text: ${twoCol.moonBox.right} vs ${twoCol.infoBox.left}`);
  assert.ok(twoCol.moonBox.top >= shortRect.y + twoCol.headerH, `Moon clips header: ${twoCol.moonBox.top} < ${shortRect.y + twoCol.headerH}`);
  assert.ok(twoCol.moonBox.bottom <= shortRect.y + shortRect.h, `Moon clips bottom: ${twoCol.moonBox.bottom} > ${shortRect.y + shortRect.h}`);
  assert.ok(twoCol.infoBox.top >= shortRect.y + twoCol.headerH, `Info clips header: ${twoCol.infoBox.top} < ${shortRect.y + twoCol.headerH}`);
  assert.ok(twoCol.infoBox.bottom <= shortRect.y + shortRect.h, `Info clips bottom: ${twoCol.infoBox.bottom} > ${shortRect.y + shortRect.h}`);
  assert.ok(twoCol.infoBox.right <= shortRect.x + shortRect.w, `Info clips right: ${twoCol.infoBox.right} > ${shortRect.x + shortRect.w}`);

  const desktopRect = { x: 500, y: 60, w: 460, h: 620 };
  const vert = computeExpandedPanelLayout(desktopRect, false);
  assert.equal(vert.layout, 'vertical');
  assert.ok(vert.moonBox.bottom <= vert.infoBox.top, `Vertical Moon overlaps text: ${vert.moonBox.bottom} vs ${vert.infoBox.top}`);
  assert.ok(vert.infoBox.bottom <= desktopRect.y + desktopRect.h);
});

test('v10: narrow phone (375px) and short landscape default to Compact Moon Pill tucked bottom-right', () => {
  const mobile = computeInsetLayout(375, 667, { topSafe: 54, bottomSafe: 122, leftOffset: 0 }, { insetCollapsed: false });
  assert.equal(mobile.mode, 'pill');
  assert.ok(mobile.w <= 164 && mobile.h === 46 && mobile.moonR === 16);
  assert.ok(mobile.x > 375 * 0.5 && mobile.y > 667 * 0.5);
  assert.equal(mobile.visible, true);

  const landscape = computeInsetLayout(844, 390, { topSafe: 46, bottomSafe: 52, leftOffset: 0 }, { insetCollapsed: false });
  assert.equal(landscape.mode, 'pill');
  assert.equal(landscape.visible, true);

  const deskCard = computeInsetLayout(1280, 800, { topSafe: 58, bottomSafe: 58, leftOffset: 316 }, { insetCollapsed: false, insetCorner: 'br' });
  assert.equal(deskCard.mode, 'card');
  assert.equal(deskCard.w, 192);
  assert.equal(deskCard.h, 216);

  const deskCollapsed = computeInsetLayout(1280, 800, { topSafe: 58, bottomSafe: 58, leftOffset: 316 }, { insetCollapsed: true, insetCorner: 'br' });
  assert.equal(deskCollapsed.mode, 'pill');
});

test('v10: Planisphere-clean 1-row top bar, slim 42px dock, landscape @media & Zero-Idle-GPU hold', () => {
  const html = readText('index.html');
  assert.ok(html.includes('./styles/main.css?v=65'));
  assert.ok(html.includes('./js/app.js?v=65'));
  const unifiedMatch = html.match(/<div class="lp-unified-toolbar"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
  assert.ok(unifiedMatch && unifiedMatch[0].includes('id="lpHudPill"'), '#lpHudPill must sit inside .lp-unified-toolbar');
  assert.ok(html.includes('id="lpResetBtn" aria-label="รีเซ็ต"'));
  assert.ok(html.includes('<span id="lpTimeModeLabel">รายเดือน</span>'));

  const css = readText('styles/main.css');
  assert.ok(css.includes('@media (max-height: 520px) and (orientation: landscape)'));
  assert.ok(css.includes('.lp-quick-chips-dock'));
  assert.ok(css.includes('body.lp-split-active .lp-dock-wrap'));
  assert.ok(css.includes('left: 27%'));
  assert.ok(css.includes('max-width: 50vw'));
  const progLabelRule = css.match(/\.lp-progress-label\s*\{([^}]*)\}/);
  assert.ok(progLabelRule && progLabelRule[1].includes('white-space: nowrap') && progLabelRule[1].includes('flex-shrink: 0'));
  const headerRule = css.match(/header\.app-header\.gg-topbar\s*\{([^}]*)\}/);
  assert.ok(headerRule && headerRule[1].includes('backdrop-filter: none'));

  const appSrc = readText('js/app.js');
  assert.ok(appSrc.includes('insetCollapsed: false'));
  assert.ok(appSrc.includes("insetCorner: 'br'"));
  assert.ok(appSrc.includes("classList.toggle('lp-split-active'"));
  assert.ok(appSrc.includes('cancelAnimationFrame'));
});

test('v9: Zero "เวที" wording across all lunar-phases UI source files', () => {
  const files = [
    'index.html',
    'js/app.js',
    'js/canvas-renderer.js',
    'js/missions.js',
    'js/charts.js',
    'js/lunar-engine.js',
    'styles/main.css'
  ];
  for (const rel of files) {
    assert.equal(readText(rel).includes('เวที'), false, `Found forbidden word "เวที" in ${rel}`);
  }
});

test('v9: #ggColorModeBtn explicitly toggles single icon between dark and light modes', () => {
  const css = readText('styles/main.css');
  assert.ok(css.includes('#ggColorModeBtn .gg-theme-icon-sun'));
  assert.ok(css.includes('#ggColorModeBtn .gg-theme-icon-moon'));
  assert.ok(css.includes('html[data-color-mode="light"] #ggColorModeBtn .gg-theme-icon-sun'));
  assert.ok(css.includes('html[data-color-mode="light"] #ggColorModeBtn .gg-theme-icon-moon'));
});

test('v9: computeObserverElongationArc3D builds exact SLERP radii at 45°, 90°, 135°, 180°', () => {
  const domeR = 200;
  const rArc = domeR * 0.36;
  const makeVec = (deg) => ({
    x: Math.cos((deg * Math.PI) / 180),
    y: 0.25,
    z: -Math.sin((deg * Math.PI) / 180)
  });

  for (const [deg, expectRight] of [[45, false], [90, true], [135, false], [180, false]]) {
    const s = { x: 1, y: 0, z: 0 };
    const m = deg === 180 ? { x: -1, y: 0, z: 0 } : { x: Math.cos((deg * Math.PI) / 180), y: 0, z: -Math.sin((deg * Math.PI) / 180) };
    const res = computeObserverElongationArc3D(s, m, domeR, { sectorScale: 0.36, steps: 36 });
    assert.ok(Math.abs(res.angleDeg - deg) < 1e-4, `Expected ${deg}°, got ${res.angleDeg}`);
    assert.equal(res.isRightAngle, expectRight);
    assert.equal(res.rightAngleCornerPts.length, expectRight ? 3 : 0);
    for (const pt of res.sectorArcPts) {
      assert.ok(Math.abs(Math.hypot(pt.x, pt.y, pt.z) - rArc) < 1e-6);
    }
    for (const pt of res.greatCirclePts) {
      assert.ok(Math.abs(Math.hypot(pt.x, pt.y, pt.z) - domeR) < 1e-6);
    }
  }
  const oblique = computeObserverElongationArc3D({ x: 1, y: 0.25, z: 0 }, makeVec(90), domeR);
  assert.ok(oblique.sectorArcPts.every((p) => Math.abs(Math.hypot(p.x, p.y, p.z) - rArc) < 1e-6));
});

test('v9: skyLayers 6-switch toolbar, Full Sphere mode, below-horizon dimming, and 2-line chart formulas', () => {
  const appSrc = readText('js/app.js');
  for (const key of ['fullSphere', 'elongationArc', 'diurnalPaths', 'altAzArcs', 'skyGrid', 'celestialPole']) {
    assert.ok(appSrc.includes(key), `Missing skyLayer key ${key} in app.js`);
  }
  assert.ok(appSrc.includes('เริ่มทำปฏิบัติการ'));
  assert.ok(appSrc.includes('ดูภาพจำลองของโจทย์นี้'));
  assert.ok(appSrc.includes('syncContextToolbar'));

  const html = readText('index.html');
  assert.ok(html.includes('id="lpSkyQuickChips"'));
  assert.ok(html.includes('id="lpSkyLayersList"'));
  for (const id of ['chkSkyFullSphere', 'chkSkyElongationArc', 'chkSkyDiurnalPaths', 'chkSkyAltAzArcs', 'chkSkyGrid', 'chkSkyCelestialPole']) {
    assert.ok(html.includes(`id="${id}"`), `Missing sky switch #${id}`);
  }
  assert.ok(html.includes('class="lp-chart-formula"'));
  assert.ok(html.includes('กราฟดิถี • อุปราคา • น้ำขึ้น-ลง'));
  assert.ok(html.includes('./styles/main.css?v=65'));
  assert.ok(html.includes('./js/app.js?v=65'));

  const renSrc = readText('js/canvas-renderer.js');
  assert.ok(renSrc.includes('computeObserverElongationArc3D'));
  assert.ok(renSrc.includes('Na (ใต้เท้า)'));
  assert.ok(renSrc.includes('ดวงจันทร์ลับขอบฟ้า'));
  assert.ok(renSrc.includes('ขึ้นเวลา ${solved.sky.riseText}'));
});

test('v8: computeHorizonDomeLimb joins upper dome arch to horizon ellipse with 0.00 px gap across yaw/pitch', () => {
  const domeR = 220;
  for (const yawDeg of [0, -38, 45, 135, 180, 270]) {
    for (const pitchDeg of [8, 24, 45, 65]) {
      const proj = createProjector({ yawDeg, pitchDeg, focal: 1100, scale: 1, cx: 500, cy: 400 });
      const limb = computeHorizonDomeLimb(proj, domeR, yawDeg, pitchDeg, 72);
      assert.equal(limb.hasUpperArch, true, `Expected upper arch at yaw=${yawDeg}, pitch=${pitchDeg}`);
      assert.ok(Math.abs(limb.leftJoinWorld.y) < 1e-6);
      assert.ok(Math.abs(limb.rightJoinWorld.y) < 1e-6);
      assert.ok(Math.abs(Math.hypot(limb.leftJoinWorld.x, limb.leftJoinWorld.z) - domeR) < 1e-6);
      assert.ok(Math.abs(Math.hypot(limb.rightJoinWorld.x, limb.rightJoinWorld.z) - domeR) < 1e-6);

      const archLeft = limb.upperArchPts[0].screen;
      const archRight = limb.upperArchPts[limb.upperArchPts.length - 1].screen;
      const horRight = limb.frontHorizonPts[0].screen;
      const horLeft = limb.frontHorizonPts[limb.frontHorizonPts.length - 1].screen;
      const gapL = Math.hypot(archLeft.sx - horLeft.sx, archLeft.sy - horLeft.sy);
      const gapR = Math.hypot(archRight.sx - horRight.sx, archRight.sy - horRight.sy);
      assert.ok(gapL < 1e-6 && gapR < 1e-6, `Join gap at yaw=${yawDeg}, pitch=${pitchDeg}: L=${gapL}, R=${gapR}`);
    }
  }
});

test('v8: CAMERA_PRESETS.horizon uses yawDeg -38 and pitchDeg 24 with SphericalAstronomy-grade dome & UI polish', () => {
  assert.equal(CAMERA_PRESETS.horizon.yawDeg, -38);
  assert.equal(CAMERA_PRESETS.horizon.pitchDeg, 24);

  const renSrc = readText('js/canvas-renderer.js');
  assert.ok(renSrc.includes('computeHorizonDomeLimb'));
  assert.ok(renSrc.includes('drawDepthCuedCurve3D'));
  assert.ok(renSrc.includes('for (const altDeg of [30, 60])'));
  assert.ok(renSrc.includes("'NCP' : 'SCP'"));
  assert.ok(renSrc.includes('จุดขึ้น'));
  assert.ok(renSrc.includes('จุดตก'));
  assert.ok(renSrc.includes('Az ${mAz.toFixed(0)}°'));
  assert.ok(renSrc.includes('Alt ${mAlt.toFixed(0)}°'));
  assert.ok(renSrc.includes('ดวงจันทร์ลับขอบฟ้า'));

  const css = readText('styles/main.css');
  assert.ok(css.includes('width: fit-content;'));
  const toastMatch = css.match(/\.app-toast\s*\{([^}]*)\}/);
  assert.ok(toastMatch && toastMatch[1].includes('top:') && !toastMatch[1].includes('bottom: 84px'));

  const html = readText('index.html');
  assert.ok(html.includes('./styles/main.css?v=65'));
  assert.ok(html.includes('./js/app.js?v=65'));
});

test('v7: computeTidalEllipsoidAxes yields Prolate Spheroid at Spring/King and Triaxial at Neap', () => {
  const earthR = 32;
  const king = computeTidalEllipsoidAxes(180, PERIGEE_KM, earthR);
  const spring = computeTidalEllipsoidAxes(180, MEAN_DISTANCE_KM, earthR);
  const neap = computeTidalEllipsoidAxes(90, MEAN_DISTANCE_KM, earthR);

  // Spring & King are exact Prolate Spheroids (b === c < a)
  assert.equal(spring.isProlate, true);
  assert.ok(Math.abs(spring.b - spring.c) < 1e-4 * earthR);
  assert.equal(king.isProlate, true);
  assert.ok(king.a > spring.a && spring.a > neap.a);

  // Neap is Triaxial (a > b > c)
  assert.equal(neap.isProlate, false);
  assert.ok(neap.a > neap.b && neap.b > neap.c);

  // Always wraps cleanly outside Earth surface
  for (const e of [king, spring, neap]) {
    assert.ok(e.c >= earthR * 1.035 - 1e-6);
  }
});

test('v7: computeTrueScaleGeometry returns exact astronomical 1:1 proportions (30.17 Earth diameters)', () => {
  const g = computeTrueScaleGeometry(300);
  assert.ok(Math.abs(g.moonR / g.earthR - 1737.4 / 6371) < 1e-6);
  assert.ok(Math.abs(g.moonR / g.earthR - 0.2727) < 0.001);
  assert.ok(Math.abs(g.orbitR / (2 * g.earthR) - 30.168) < 0.01);
  assert.equal(g.eccentricity, 0.0549);
  assert.equal(g.inclinationDeg, 5.145);
});

test('v7: Zero-Idle-GPU on-demand rAF loop and backdrop-filter removal from floating chips', () => {
  const appSrc = readText('js/app.js');
  assert.ok(appSrc.includes('playing: false'));
  assert.ok(appSrc.includes('cancelAnimationFrame'));
  assert.ok(appSrc.includes('visibilitychange'));
  assert.ok(appSrc.includes('ts - lastDrawTs < 6'));
  assert.ok(appSrc.includes('nowTs - lastDomHudTs >= 80'));
  assert.equal(/\}\s*requestAnimationFrame\(tick\);/.test(appSrc), false, 'Must NOT run unconditional rAF(tick) at init');

  const css = readText('styles/main.css');
  for (const sel of ['.lp-unified-toolbar', '.lp-checklist-card', '.lp-first-tip', '.lp-chip', '.lp-cam-btn']) {
    const m = css.match(new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`));
    assert.ok(m, `Missing rule ${sel}`);
    assert.equal(m[1].includes('backdrop-filter'), false, `${sel} must NOT use backdrop-filter`);
  }
});

test('v7: Classroom split-screen (insetExpanded), trueScale UI, and Chart 2 footer fit', () => {
  const appSrc = readText('js/app.js');
  assert.ok(appSrc.includes('insetExpanded: false'));
  assert.ok(appSrc.includes("e.key === 'm' || e.key === 'M'"));
  assert.ok(appSrc.includes('getLastInsetHitBoxes'));

  const renSrc = readText('js/canvas-renderer.js');
  assert.ok(renSrc.includes('export function getLastInsetHitBoxes'));
  assert.ok(renSrc.includes('export function drawMoonExpandedPanel'));
  assert.ok(renSrc.includes('backdropCache'));

  const html = readText('index.html');
  assert.ok(html.includes('id="lpTrueScaleChip"'));
  assert.ok(html.includes('id="chkLayerTrueScale"'));
  assert.ok(html.includes('./styles/main.css?v=65'));
  assert.ok(html.includes('./js/app.js?v=65'));

  const approxMeasure = (str, fs) => str.length * fs * 0.52;
  const wide = getNodeChartFooterLayout(480, approxMeasure);
  const narrow = getNodeChartFooterLayout(220, approxMeasure);
  assert.equal(wide.lines.length, 1);
  assert.ok(wide.lines.every((ln) => approxMeasure(ln, wide.fontSize) <= 480));
  assert.ok(narrow.lines.every((ln) => approxMeasure(ln, narrow.fontSize) <= 220));
});

test('v6: Moon shadow cone length is phase-invariant across psi = 69° -> 111° with zero jump', () => {
  const at69 = computeMoonShadowConeAtPhase(MEAN_DISTANCE_KM, 69, 160, 32);
  const at111 = computeMoonShadowConeAtPhase(MEAN_DISTANCE_KM, 111, 160, 32);
  assert.equal(at69.umbraLen, at111.umbraLen);
  assert.equal(at69.penumbraLen, at111.penumbraLen);
  assert.equal(at69.reachesEarthSurface, at111.reachesEarthSurface);

  const renSrc = readText('js/canvas-renderer.js');
  assert.equal(renSrc.includes('moonNearSunSide'), false, 'Legacy moonNearSunSide jump must be removed');
  assert.equal(renSrc.includes('umbraLen * 0.56'), false, 'Legacy 0.56 truncation must be removed');
});

test('v6: computeShadowMaskPoints is exact complement of computeTerminatorPoints area', () => {
  const R = 50;
  const polyArea = (pts) => {
    let sum = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) / 2;
  };
  assert.equal(computeShadowMaskPoints(0, R, 64).mode, 'full-dark');
  assert.equal(computeShadowMaskPoints(180, R, 64).mode, 'none');

  for (const psi of [45, 90, 135, 206, 270, 315]) {
    const mask = computeShadowMaskPoints(psi, R, 64);
    assert.equal(mask.mode, 'shadow');
    assert.equal(mask.darkSide, psi < 180 ? 'left' : 'right');
    const expectedDarkArea = (1 - computeIllumination(psi)) * Math.PI * R * R;
    const actualDarkArea = polyArea(mask.points);
    assert.ok(
      Math.abs(actualDarkArea - expectedDarkArea) / expectedDarkArea < 0.015,
      `Shadow mask area mismatch at psi=${psi}: ${actualDarkArea} vs ${expectedDarkArea}`
    );
  }
});

test('v6: prob-annular simState evaluates to solar-annular at Apogee', () => {
  const prob = LUNAR_PROBLEMS.find((p) => p.id === 'prob-annular');
  assert.ok(prob && prob.simState);
  const solved = solveLunarState(prob.simState);
  assert.equal(solved.eclipse.kind, 'solar-annular');
  assert.ok(solved.distanceKm >= 406000, `Expected Apogee distance >= 406000, got ${solved.distanceKm}`);
});

test('v60: Engine v4.0 removes legacy ASU moon-texture.jpg and uses orthoDiskToEquirectUv + >=12% chart headroom', async () => {
  const legacyPath = path.join(ROOT_DIR, 'assets', 'moon-texture.jpg');
  assert.equal(fs.existsSync(legacyPath), false, 'Legacy ASU-credit assets/moon-texture.jpg must be deleted');
  const fx = await import('../js/lunar-v4-fx.js');
  const center = fx.orthoDiskToEquirectUv(0, 0);
  assert.ok(center && Math.abs(center.u - 0.5) < 1e-9 && Math.abs(center.v - 0.5) < 1e-9);
  const east = fx.orthoDiskToEquirectUv(1, 0);
  assert.ok(east && Math.abs(east.u - 0.75) < 1e-6);
  assert.equal(fx.orthoDiskToEquirectUv(1.1, 0), null, 'Points outside unit disc must return null');

  const charts = await import('../js/charts.js');
  assert.ok(charts.ILLUM_CHART_Y_MAX >= 112, `Expected >= 12% top headroom on illumination chart, got ${charts.ILLUM_CHART_Y_MAX}`);
  const lightPal = charts.getChartSeriesPalette(false);
  const darkPal = charts.getChartSeriesPalette(true);
  assert.notEqual(lightPal.accent, darkPal.accent, 'Chart accent must adapt for Dark/Light WCAG AA');
  assert.equal(lightPal.accent, '#0369a1');
  assert.equal(lightPal.amber, '#b45309');
  assert.equal(lightPal.rose, '#be123c');

  const crSrc = readText('js/canvas-renderer.js');
  assert.equal(crSrc.includes('#f0f7ff'), false, 'Light Mode canvas backdrop must not use #f0f7ff grid');
  assert.ok(crSrc.includes('drawDeepSpaceBackdrop2D'), 'canvas-renderer.js must use drawDeepSpaceBackdrop2D');
  assert.ok(crSrc.includes('drawTexturedPlanet2D'), 'canvas-renderer.js 2D fallback must use drawTexturedPlanet2D');
});

test('v6: UI, CSS [hidden], math-render save/restore, and manual orbitShape guards hold', () => {
  const mathCoreCandidates = [
    path.join(ROOT_DIR, 'share', 'math-core.js'),
    path.join(ROOT_DIR, '..', '..', 'share', 'math-core.js')
  ];
  const mathSrc = fs.readFileSync(mathCoreCandidates.find((p) => fs.existsSync(p)), 'utf8');
  const fnMatch = mathSrc.match(/export function drawMathTokens[\s\S]*?\n\}/);
  assert.ok(fnMatch && fnMatch[0].includes('ctx.save()') && fnMatch[0].includes('ctx.restore()'), 'drawMathTokens must wrap ctx.save()/ctx.restore()');

  const css = readText('styles/main.css');
  assert.ok(css.includes('.lp-eclipse-badge[hidden]'));
  assert.ok(css.includes('display: none !important'));

  const html = readText('index.html');
  assert.ok(html.includes('id="lpTimeModeBtn"'));
  assert.ok(html.includes('id="lpChecklistToggleBtn"'));
  assert.ok(html.includes('กราฟดิถี • อุปราคา • น้ำขึ้น-ลง'));
  assert.ok(html.includes('./styles/main.css?v=65'));
  assert.ok(html.includes('./js/app.js?v=65'));

  assert.equal(getVisualEccentricity(null), 0);
  assert.equal(getVisualEccentricity('custom'), 0);
});

test('v5: computeTidalBulgeRadius stays >= 1.03 * earthR continuously 360° with King > Spring > Neap', () => {
  const earthR = 32;
  const sampleMax = (psi, dist) => {
    let minR = Infinity;
    let maxR = 0;
    for (let i = 0; i < 72; i += 1) {
      const th = (i / 72) * Math.PI * 2;
      const r = computeTidalBulgeRadius(th, psi, dist, earthR);
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
    return { minR, maxR };
  };
  const king = sampleMax(180, PERIGEE_KM);
  const spring = sampleMax(180, MEAN_DISTANCE_KM);
  const neap = sampleMax(90, MEAN_DISTANCE_KM);

  for (const s of [king, spring, neap]) {
    assert.ok(s.minR >= earthR * 1.03, `Ocean must stay outside Earth surface: minR=${s.minR}`);
  }
  assert.ok(spring.maxR > neap.maxR, `Spring maxR (${spring.maxR}) must exceed Neap (${neap.maxR})`);
  assert.ok(king.maxR > spring.maxR, `King maxR (${king.maxR}) must exceed Spring (${spring.maxR})`);
});

test('v5: static guards enforce sidebar leftOffset, shadow ring pitch range, and North-view pole suppression', () => {
  const appSrc = readText('js/app.js');
  assert.ok(appSrc.includes('width >= 1024'));
  assert.ok(appSrc.includes('getBoundingClientRect()') && appSrc.includes('sRect.right'));

  const renSrc = readText('js/canvas-renderer.js');
  assert.ok(renSrc.includes('absPitch >= 12 && absPitch <= 68 && absLx >= 0.45'));
  assert.ok(renSrc.includes('if (pitchDeg <= 72 && !isNorthView)'));
});

test('v3: CAMERA_PRESETS.side exists with edge-on pitchDeg === 0 and index.html wires data-cam-preset="side"', () => {
  assert.ok(CAMERA_PRESETS.side);
  assert.equal(CAMERA_PRESETS.side.label, 'ด้านข้าง 5.1°');
  assert.equal(CAMERA_PRESETS.side.pitchDeg, 0);
  const html = readText('index.html');
  assert.ok(html.includes('data-cam-preset="side"'));
  assert.ok(html.includes('ด้านข้าง 5.1°'));
});

test('v4: Keplerian ellipse gives exact Perigee/Apogee distances, focus offset, and Kepler 2nd law speed', () => {
  assert.ok(Math.abs(computeKeplerDistanceKm(0, 0, 'exaggerated') - PERIGEE_KM) < 1e-3);
  assert.ok(Math.abs(computeKeplerDistanceKm(180, 0, 'exaggerated') - APOGEE_KM) < 1e-3);
  assert.ok(Math.abs(computeKeplerDistanceKm(45, 0, 'circle') - MEAN_DISTANCE_KM) < 1e-3);

  const pPeri = computeOrbitMoonPos3D(0, 0, 0, 160, { perigeeAngleDeg: 0, visualEccentricity: 0.22 });
  const pApo = computeOrbitMoonPos3D(180, 0, 0, 160, { perigeeAngleDeg: 0, visualEccentricity: 0.22 });
  const rPeri = Math.hypot(pPeri.moonPos.x, pPeri.moonPos.y, pPeri.moonPos.z);
  const rApo = Math.hypot(pApo.moonPos.x, pApo.moonPos.y, pApo.moonPos.z);
  assert.ok(rPeri < rApo, `Expected Earth at focus: rPeri=${rPeri} < rApo=${rApo}`);

  const vPeri = computeKeplerAngularSpeedFactor(PERIGEE_KM);
  const vApo = computeKeplerAngularSpeedFactor(APOGEE_KM);
  assert.ok(vPeri > vApo, `Expected faster angular speed at Perigee: ${vPeri} > ${vApo}`);
});

test('v4: Tides satisfy Spring > Neap and Perigee Spring (King Tide) > Apogee Spring', () => {
  const springNew = computeTidalState({ elongationDeg: 0, localTimeHours: 12, distanceKm: MEAN_DISTANCE_KM });
  const springFull = computeTidalState({ elongationDeg: 180, localTimeHours: 0, distanceKm: MEAN_DISTANCE_KM });
  const neap1 = computeTidalState({ elongationDeg: 90, localTimeHours: 18, distanceKm: MEAN_DISTANCE_KM });
  const neap2 = computeTidalState({ elongationDeg: 270, localTimeHours: 6, distanceKm: MEAN_DISTANCE_KM });

  assert.equal(springNew.tideType, 'spring');
  assert.equal(springFull.tideType, 'spring');
  assert.equal(neap1.tideType, 'neap');
  assert.equal(neap2.tideType, 'neap');
  assert.ok(springNew.amplitudeMeters > neap1.amplitudeMeters * 1.8);
  assert.ok(springFull.amplitudeMeters > neap2.amplitudeMeters * 1.8);

  const king = computeTidalState({ elongationDeg: 180, localTimeHours: 0, distanceKm: PERIGEE_KM });
  const apoSpring = computeTidalState({ elongationDeg: 180, localTimeHours: 0, distanceKm: APOGEE_KM });
  assert.equal(king.tideType, 'king');
  assert.ok(king.amplitudeMeters > apoSpring.amplitudeMeters);
});

test('v4: computeDailyTideCurve produces 2 high tides & 2 low tides per lunar day (24h 50m)', () => {
  const curve = computeDailyTideCurve({ elongationDeg: 0, distanceKm: MEAN_DISTANCE_KM, samples: 120 });
  assert.ok(Math.abs(curve[curve.length - 1].hour - LUNAR_DAY_HOURS) < 1e-6);

  const peaks = [];
  const troughs = [];
  for (let i = 1; i < curve.length - 1; i += 1) {
    const prev = curve[i - 1].heightMeters;
    const cur = curve[i].heightMeters;
    const next = curve[i + 1].heightMeters;
    if (cur > prev && cur >= next) peaks.push(curve[i].hour);
    if (cur < prev && cur <= next) troughs.push(curve[i].hour);
  }
  assert.equal(peaks.length, 2, `Expected 2 high tides, got ${peaks.length} at ${peaks}`);
  assert.equal(troughs.length, 2, `Expected 2 low tides, got ${troughs.length} at ${troughs}`);
  const sep = peaks[1] - peaks[0];
  assert.ok(sep >= 11.5 && sep <= 13.3, `Expected ~12.4 hr separation between high tides, got ${sep.toFixed(2)} hr`);
});

test('v4: Mission 5 (King Tide) passes when aligned at Perigee with tidalBulge enabled, and UI elements exist', () => {
  assert.equal(LUNAR_MISSIONS.length, 5);
  const stateKing = {
    elongationDeg: 180,
    localTimeHours: 0,
    useTilt: true,
    nodeAngleDeg: 55,
    perigeeAngleDeg: 180,
    orbitShape: 'exaggerated',
    layers: { tidalBulge: true }
  };
  const solvedKing = solveLunarState(stateKing);
  assert.equal(LUNAR_MISSIONS[4].evaluate(stateKing, solvedKing).passed, true);

  const html = readText('index.html');
  assert.ok(html.includes('id="lpTideChart"'));
  assert.ok(html.includes('data-layer-chip="tidalBulge"'));
  assert.ok(html.includes('id="chkExaggerateOrbit"'));
  assert.ok(html.includes('id="slPerigeeAngle"'));
});

test('v3: computeEarthUmbraVisualLength extends >= 3x orbitR with valid cross-section radii', () => {
  const orbitR = 160;
  const earthR = 32;
  const res = computeEarthUmbraVisualLength(orbitR, earthR);
  assert.ok(res.umbraLen >= 3 * orbitR, `Expected umbraLen >= 480, got ${res.umbraLen}`);
  assert.ok(res.umbraRadiusAtOrbit > 0 && res.umbraRadiusAtOrbit < earthR);
  assert.ok(res.penumbraRadiusAtOrbit > earthR);
});

test('v3: resolveLabelCollisions separates overlapping pills >= 4px and clears Earth disc', () => {
  const bounds = { minX: 10, maxX: 800, minY: 60, maxY: 600, width: 810, height: 660 };
  const avoidCircles = [{ x: 400, y: 300, r: 40 }];
  const overlapping = [
    { sx: 400, sy: 300, w: 60, h: 20 },
    { sx: 400, sy: 300, w: 60, h: 20 },
    { sx: 400, sy: 302, w: 60, h: 20 },
    { sx: 400, sy: 298, w: 60, h: 20 }
  ];
  const resolved = resolveLabelCollisions(overlapping, bounds, 4, avoidCircles);
  assert.equal(resolved.length, 4);
  for (let i = 0; i < resolved.length; i += 1) {
    const a = resolved[i];
    assert.ok(a.sy - a.h / 2 >= bounds.minY - 0.1);
    assert.ok(a.sy + a.h / 2 <= bounds.maxY + 0.1);
    // Must clear central Earth circle bounding height
    const clearOfEarth = Math.abs(a.sy - 300) >= a.h / 2 + 40 + 4 - 0.5;
    assert.ok(clearOfEarth, `Label ${i} still overlaps Earth circle at sy=${a.sy}`);
    for (let j = i + 1; j < resolved.length; j += 1) {
      const b = resolved[j];
      const gapY = Math.abs(b.sy - a.sy) - (a.h + b.h) / 2;
      assert.ok(gapY >= 3.5, `Labels ${i} & ${j} overlap: gapY=${gapY.toFixed(2)}`);
    }
  }
});

test('v3: drawConeFrustum3D strokes side edges only without end-cap closePath stroke', () => {
  const src = readText('js/projection3d.js');
  const fnMatch = src.match(/export function drawConeFrustum3D[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'Missing drawConeFrustum3D');
  const strokeBlock = fnMatch[0].match(/if \(stroke\)\s*\{([\s\S]*?)\}/);
  assert.ok(strokeBlock, 'Missing stroke block in drawConeFrustum3D');
  assert.equal(strokeBlock[1].includes('closePath'), false, 'Cone stroke must NOT closePath (no end-cap line)');
});

test('v40: side camera preset yawDeg=90, drawConeFrustum3D scales by zoom, and earthCone.umbraLen is untruncated', () => {
  assert.equal(CAMERA_PRESETS.side.yawDeg, 90);
  const appSrc = readText('js/app.js');
  assert.ok(appSrc.includes("camera.yawDeg = p.id === 'side' ? (90 - state.nodeAngleDeg) : p.yawDeg;"));
  assert.ok(appSrc.includes("if (camera.preset === 'side') {\n      camera.yawDeg = 90 - state.nodeAngleDeg;"));

  const projSrc = readText('js/projection3d.js');
  assert.ok(projSrc.includes('const s1 = Math.max(0, r1 * k1 * scale);'));
  assert.ok(projSrc.includes('const s2 = Math.max(0, r2 * k2 * scale);'));
  assert.ok(projSrc.includes('const r = Math.max(4, radiusPx * p.k * (proj.scale ?? 1));'));

  const renSrc = readText('js/canvas-renderer.js');
  assert.equal(renSrc.includes('orbitR * 2.2'), false, 'earthCone.umbraLen must not be truncated at orbitR * 2.2');
  assert.ok(renSrc.includes('umbraLen: earthConeRes.umbraLen'));
  assert.ok(renSrc.includes('umbraLen: moonConeRes.umbraLen'));
  assert.ok(renSrc.includes('const moonConeRes = computeMoonShadowConeAtPhase(solved.distanceKm, solved.elongationDeg, orbitR, earthR);'));
});

test('v2: computeTerminatorPoints yields exact North-Up half-ellipse (Waxing right / Waning left) and matches k * pi * R^2 area', () => {
  const R = 50;
  const polyArea = (pts) => {
    let sum = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) / 2;
  };

  // Waxing: lit RIGHT (+X), poles exactly at (0, -R) and (0, +R)
  for (const psi of [45, 90, 135]) {
    const t = computeTerminatorPoints(psi, R, 64);
    assert.equal(t.mode, 'phase');
    assert.equal(t.litSide, 'right');
    assert.ok(Math.abs(t.points[0].x) < 1e-6 && Math.abs(t.points[0].y + R) < 1e-6, 'North pole must start at (0, -R)');
    const expectedArea = computeIllumination(psi) * Math.PI * R * R;
    const actualArea = polyArea(t.points);
    assert.ok(Math.abs(actualArea - expectedArea) / expectedArea < 0.015, `Area mismatch at psi=${psi}: ${actualArea} vs ${expectedArea}`);
  }

  // Waning 206 deg (แรม 2 ค่ำ): lit LEFT (-X), tiny dark bite on RIGHT edge (terminatorEqX > 0.85*R)
  const w206 = computeTerminatorPoints(206, R, 64);
  assert.equal(w206.litSide, 'left');
  assert.ok(w206.terminatorEqX > 0.85 * R, `Expected terminatorEqX > 0.85*R at psi=206, got ${w206.terminatorEqX}`);

  for (const psi of [206, 270, 315]) {
    const t = computeTerminatorPoints(psi, R, 64);
    assert.equal(t.litSide, 'left');
    const expectedArea = computeIllumination(psi) * Math.PI * R * R;
    const actualArea = polyArea(t.points);
    assert.ok(Math.abs(actualArea - expectedArea) / expectedArea < 0.015, `Area mismatch at psi=${psi}: ${actualArea} vs ${expectedArea}`);
  }

  assert.equal(computeTerminatorPoints(0, R).mode, 'dark');
  assert.equal(computeTerminatorPoints(180, R).mode, 'full');
});

test('v2: computeOrbitMoonPos3D keeps CCW order and zero-gap eclipticAzRad alignment', () => {
  const orbitR = 160;
  const tilt = (15 * Math.PI) / 180;
  const p0 = computeOrbitMoonPos3D(0, 0, tilt, orbitR).moonPos;
  const p90 = computeOrbitMoonPos3D(90, 0, tilt, orbitR).moonPos;
  const p180 = computeOrbitMoonPos3D(180, 0, tilt, orbitR).moonPos;
  const p270 = computeOrbitMoonPos3D(270, 0, tilt, orbitR).moonPos;
  assert.ok(p0.x > 0 && Math.abs(p0.z) < 1e-6);
  assert.ok(p90.z < 0 && Math.abs(p90.x) < 1e-6);
  assert.ok(p180.x < 0 && Math.abs(p180.z) < 1e-6);
  assert.ok(p270.z > 0 && Math.abs(p270.x) < 1e-6);

  for (const psi of [0, 37, 90, 142, 180, 206, 270, 333]) {
    const r = computeOrbitMoonPos3D(psi, 45, tilt, orbitR);
    const radialLen = Math.hypot(r.moonPos.x, r.moonPos.z);
    const arcEndX = Math.cos(r.eclipticAzRad) * radialLen;
    const arcEndZ = -Math.sin(r.eclipticAzRad) * radialLen;
    const gap = Math.hypot(arcEndX - r.moonPos.x, arcEndZ - r.moonPos.z);
    assert.ok(gap < 1e-6, `Elongation arc gap ${gap} at psi=${psi}`);
  }
});

test('v2: computeTidalFlagVector points dead-center at Earth when locked and stays fixed when unlocked', () => {
  const earth = { x: 0, y: 0, z: 0 };
  for (const psi of [0, 45, 90, 135, 180, 206, 270, 315]) {
    const { moonPos } = computeOrbitMoonPos3D(psi, 30, 0.25, 150);
    const f = computeTidalFlagVector(moonPos, earth, true);
    const toE = { x: earth.x - moonPos.x, y: earth.y - moonPos.y, z: earth.z - moonPos.z };
    const len = Math.hypot(toE.x, toE.y, toE.z);
    const dot = (f.x * toE.x + f.y * toE.y + f.z * toE.z) / len;
    assert.ok(Math.abs(dot - 1) < 1e-9, `Flag deviated from Earth center at psi=${psi}: dot=${dot}`);
  }
  const unlocked = computeTidalFlagVector({ x: 0, y: 0, z: -150 }, earth, false);
  assert.deepEqual(unlocked, { x: -1, y: 0, z: 0 });
});

test('v2: computeMoonUmbraVisualLength reaches Earth at Perigee and stops short at Apogee', () => {
  const orbitR = 160;
  const earthR = 32;
  const peri = computeMoonUmbraVisualLength(PERIGEE_KM, orbitR, earthR);
  const apo = computeMoonUmbraVisualLength(APOGEE_KM, orbitR, earthR);
  assert.equal(peri.reachesEarthSurface, true);
  assert.ok(peri.umbraLen > orbitR - earthR);
  assert.equal(apo.reachesEarthSurface, false);
  assert.ok(apo.umbraLen < orbitR - earthR);
  assert.ok(peri.penumbraLen <= orbitR * 1.15);
  assert.ok(apo.penumbraLen <= orbitR * 1.15);
});

test('v2: index.html merges camera switch and quick filter chips into unified toolbar', () => {
  const html = readText('index.html');
  assert.ok(html.includes('class="lp-unified-toolbar"'));
  const toolbarMatch = html.match(/<div class="lp-unified-toolbar"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
  assert.ok(toolbarMatch, 'Expected unified toolbar container');
  assert.ok(toolbarMatch[0].includes('id="lpCamBar"'));
  assert.ok(toolbarMatch[0].includes('id="lpQuickLayerChips"'));
});

test('styles/main.css keeps backdrop-filter: none on header.app-header.gg-topbar', () => {
  const css = readText('styles/main.css');
  const match = css.match(/header\.app-header\.gg-topbar\s*\{([^}]*)\}/);
  assert.ok(match, 'Missing header.app-header.gg-topbar rule');
  assert.ok(match[1].includes('backdrop-filter: none'), 'Topbar must explicitly keep backdrop-filter: none');
  assert.ok(css.includes('user-select: none'));
  assert.ok(css.includes('.lp-zoom-btn'));
});

test('Zero pictographic Emoji characters across all lab source files', () => {
  const emojiRe = /\p{Extended_Pictographic}/gu;
  const exts = new Set(['.html', '.css', '.js', '.mjs', '.svg', '.webmanifest']);
  const hits = [];

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'share' || entry.name === '.git' || entry.name === '.github') continue;
        walk(full);
      } else if (exts.has(path.extname(entry.name).toLowerCase())) {
        const text = fs.readFileSync(full, 'utf8');
        const matches = text.match(emojiRe);
        if (matches) {
          hits.push({ file: path.relative(ROOT_DIR, full), matches });
        }
      }
    }
  };
  walk(ROOT_DIR);
  assert.deepEqual(hits, [], `Found pictographic emojis: ${JSON.stringify(hits)}`);
});

test('Golden UX (v34): Progressive Disclosure, Mission Solve Lock, Glossary Terms & Charts Sheet', async () => {
  const { GLOSSARY_TERMS, canUnlockMissionSolve } = await import('../js/missions.js');
  const html = readText('index.html');
  assert.match(html, /id="chkShowAllParams"/);
  assert.match(html, /class="[^"]*\blp-advanced-details\b/);
  assert.match(html, /id="lpTermPopover"/);
  assert.match(html, /id="lpChartsSheetBtn"(?![^>]*\bhidden\b)/);
  assert.match(html, /id="ggFullscreenBtn"/);
  assert.equal(/ว30162|สสวท|สอวน|IPST|POSN/.test(html), false, 'index.html must not contain banned curriculum acronyms');

  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: false }), false);
  assert.equal(canUnlockMissionSolve({ attempts: 1, hintViewed: false }), true);
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: true }), true);
  for (const m of LUNAR_MISSIONS) {
    assert.ok(m.solveExplanationTh && m.solveExplanationTh.length > 10, `Mission ${m.id} must have solveExplanationTh`);
    assert.ok(m.solvePatch, `Mission ${m.id} must have solvePatch`);
    const solved = solveLunarState(m.solvePatch);
    const ev = m.evaluate({ ...m.solvePatch, layers: { tidalBulge: Boolean(m.solvePatch.enableTidalBulge) } }, solved);
    assert.equal(ev.passed, true, `Mission ${m.id} solvePatch must pass evaluate(): ${JSON.stringify(ev.checks)}`);
  }
  for (const key of ['SynodicMonth', 'SiderealMonth', 'Elongation', 'LineOfNodes', 'UmbraPenumbra', 'Saros']) {
    assert.ok(GLOSSARY_TERMS[key] && GLOSSARY_TERMS[key].bodyTh, `Missing glossary term ${key}`);
  }
});
