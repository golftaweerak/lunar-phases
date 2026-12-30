/**
 * Lunar Phases & Eclipses Lab — Main Application Controller
 * Zero-Build ES Module coordinating state, canvas loop, UI controls,
 * quick-filter chips, touch pinch-zoom, KaTeX, missions, and PWA SW.
 */

import {
  SYNODIC_MONTH_DAYS,
  ORBIT_INCLINATION_DEG,
  PERIGEE_KM,
  MEAN_DISTANCE_KM,
  APOGEE_KM,
  wrap360,
  wrap24,
  formatHoursHM,
  ageToElongation,
  solveLunarState,
  computeMonthlyCurve,
  computeDailyTideCurve,
  getDefaultLayerVisibility
} from './lunar-engine.js?v=58';
import { CAMERA_PRESETS } from './projection3d.js?v=58';
import { renderLunarStage, setMoonTextureLoadCallback, getLastInsetHitBoxes } from './canvas-renderer.js?v=58';
import { renderIlluminationChart, renderNodeLatitudeChart, renderTideChart } from './charts.js?v=58';
import { LUNAR_MISSIONS, LUNAR_PROBLEMS } from './missions.js?v=58';
import { renderStaticMath, renderMixedHtml, texToHtml } from './math-render.js?v=58';
import { loadWorldGeoData } from '../share/realworld/cartography-engine.js?v=13';
import { disposeAstroBodies3D } from '../share/realworld/astro-bodies-3d.js?v=13';
import { onWebGLContextChange, registerDprSettleCallback } from '../share/realworld/diorama-core.js?v=13';
import {
  registerLabMissions,
  recordMissionComplete,
  clearMissionAssisted,
  isMissionAssisted,
  bindSimInteractListeners
} from '../share/sim-gamification.js?v=13';

import { resetCanvasOverlayRects, measureStageHudAvoidRects } from '../share/canvas-labels.js?v=13';
import {
  parseSimBridgeParams,
  buildQuizEmbedUrl,
  stripEmbedParam,
  copyTextToClipboard,
  initBridgeMessenger
} from '../share/sim-bridge.js?v=13';

const TIP_STORAGE_KEY = 'lp_tip_dismissed_v1';
const LP_BRIDGE_SCHEMA = {
  validModes: ['stage', 'sky', 'charts'],
  fields: [
    { key: 'elong', stateKey: 'elongationDeg', type: 'number', min: 0, max: 360 },
    { key: 'elongationDeg', stateKey: 'elongationDeg', type: 'number', min: 0, max: 360 },
    { key: 'hour', stateKey: 'localTimeHours', type: 'number', min: 0, max: 24 },
    { key: 'lat', stateKey: 'latitudeDeg', type: 'number', min: -90, max: 90 },
    { key: 'useTilt', stateKey: 'useTilt', type: 'bool' },
    { key: 'inclinationDeg', stateKey: 'inclinationDeg', type: 'number', min: 0, max: 15 },
    { key: 'nodeAngleDeg', stateKey: 'nodeAngleDeg', type: 'number', min: 0, max: 360 },
    { key: 'trueScale', stateKey: 'trueScale', type: 'bool' },
    { key: 'tidalLocked', stateKey: 'tidalLocked', type: 'bool' }
  ]
};
const SPEEDS = [0.5, 1, 2, 4];

const PRESETS = {
  new: { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 55, orbitShape: 'exaggerated' },
  'first-quarter': { elongationDeg: 90, localTimeHours: 18, useTilt: true, nodeAngleDeg: 55, orbitShape: 'exaggerated' },
  full: { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 55, orbitShape: 'exaggerated' },
  'last-quarter': { elongationDeg: 270, localTimeHours: 6, useTilt: true, nodeAngleDeg: 55, orbitShape: 'exaggerated' },
  'solar-total': { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, perigeeAngleDeg: 0, orbitShape: 'exaggerated', enableNodePlane: true },
  'solar-annular': { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, perigeeAngleDeg: 180, orbitShape: 'exaggerated', enableNodePlane: true },
  'lunar-total': { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 0, orbitShape: 'exaggerated', enableNodePlane: true },
  'spring-tide': { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 55, perigeeAngleDeg: 90, orbitShape: 'exaggerated', enableTidalBulge: true },
  'neap-tide': { elongationDeg: 90, localTimeHours: 18, useTilt: true, nodeAngleDeg: 55, orbitShape: 'exaggerated', enableTidalBulge: true }
};

const LAYER_META = [
  { key: 'sunShadow', checkboxId: 'chkLayerSunShadow' },
  { key: 'horizonDisc', checkboxId: 'chkLayerHorizonDisc' },
  { key: 'elongation', checkboxId: 'chkLayerElongation' },
  { key: 'nodePlane', checkboxId: 'chkLayerNodePlane' },
  { key: 'tidalFlag', checkboxId: 'chkLayerTidalFlag' },
  { key: 'tidalBulge', checkboxId: 'chkLayerTidalBulge' }
];

const SKY_LAYER_META = [
  { key: 'fullSphere', checkboxId: 'chkSkyFullSphere' },
  { key: 'elongationArc', checkboxId: 'chkSkyElongationArc' },
  { key: 'diurnalPaths', checkboxId: 'chkSkyDiurnalPaths' },
  { key: 'altAzArcs', checkboxId: 'chkSkyAltAzArcs' },
  { key: 'skyGrid', checkboxId: 'chkSkyGrid' },
  { key: 'celestialPole', checkboxId: 'chkSkyCelestialPole' }
];

const DEFAULT_STATE = {
  activeTab: 'stage',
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
  playing: false,
  speedIdx: 1,
  timeMode: 'orbit',
  insetExpanded: false,
  insetCollapsed: false,
  insetCorner: 'br',
  trueScale: false,
  activeMissionId: '',
  layers: {
    sunShadow: true,
    horizonDisc: true,
    elongation: true,
    nodePlane: true,
    tidalFlag: true,
    tidalBulge: false
  },
  skyLayers: {
    fullSphere: false,
    elongationArc: true,
    diurnalPaths: true,
    altAzArcs: false,
    skyGrid: true,
    celestialPole: true
  }
};

function syncSliderFill(el) {
  if (!el) return;
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const val = Number(el.value || 0);
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
  el.style.setProperty('--pct', `${pct.toFixed(2)}%`);
  el.style.setProperty('--control-value', String(val));
}

function showToast(msg) {
  const el = document.getElementById('appToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-visible');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('is-visible'), 2200);
}

export function initLunarPhasesApp({ initAuroraSidebar, toggleColorMode }) {
  const state = structuredClone(DEFAULT_STATE);
  Object.assign(state.layers, getDefaultLayerVisibility(window.innerWidth, window.innerHeight));
  const camera = {
    preset: '3d',
    yawDeg: CAMERA_PRESETS['3d'].yawDeg,
    pitchDeg: CAMERA_PRESETS['3d'].pitchDeg,
    zoom: CAMERA_PRESETS['3d'].zoom
  };

  let sidebarApi = null;
  if (typeof initAuroraSidebar === 'function') {
    sidebarApi = initAuroraSidebar({
      sidebarId: 'controlPanel',
      toggleBtnId: 'ggSidebarToggleBtn',
      closeBtnId: 'ggSidebarCloseBtn',
      defaultOpenDesktop: true,
      currentLab: 'lunar-phases'
    });
  }

  // Auto-collapse advanced section on narrow mobile viewports
  const advDetails = document.getElementById('lpAdvancedDetails');
  if (advDetails && window.innerWidth < 768) {
    advDetails.open = false;
  }

  // First-time onboarding tip
  const tipEl = document.getElementById('lpFirstTimeTip');
  const tipCloseBtn = document.getElementById('lpTipCloseBtn');
  try {
    if (tipEl && !localStorage.getItem(TIP_STORAGE_KEY)) {
      tipEl.hidden = false;
    }
  } catch {
    if (tipEl) tipEl.hidden = false;
  }
  const dismissFirstTimeTip = () => {
    if (!tipEl || tipEl.hidden) return;
    tipEl.hidden = true;
    try {
      localStorage.setItem(TIP_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    invalidateLayoutCache();
  };
  tipCloseBtn?.addEventListener('click', () => {
    dismissFirstTimeTip();
    drawCurrent();
  });

  // Theme button
  document.getElementById('ggColorModeBtn')?.addEventListener('click', () => {
    if (typeof toggleColorMode === 'function') toggleColorMode();
    invalidateLayoutCache();
    drawCurrent();
  });

  // Guide modal
  const guideDialog = document.getElementById('guideDialog');
  document.getElementById('openGuideBtn')?.addEventListener('click', () => {
    renderStaticMath(guideDialog);
    guideDialog?.showModal?.();
  });

  // Cache DOM refs
  const canvas = document.getElementById('lpCanvas');
  const ctx = canvas?.getContext('2d');
  const slElongation = document.getElementById('slElongation');
  const slLocalTime = document.getElementById('slLocalTime');
  const slLatitude = document.getElementById('slLatitude');
  const slNodeAngle = document.getElementById('slNodeAngle');
  const slPerigeeAngle = document.getElementById('slPerigeeAngle');
  const chkExaggerateOrbit = document.getElementById('chkExaggerateOrbit');
  const slMoonDist = document.getElementById('slMoonDist');
  const slAge = document.getElementById('lpAgeSlider');
  const chkOrbitTilt = document.getElementById('chkOrbitTilt');
  const chkTidalLock = document.getElementById('chkTidalLock');
  const chkShowSidereal = document.getElementById('chkShowSiderealCompare');
  const missionSelect = document.getElementById('lpMissionSelect');

  const checkSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const circleSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle></svg>';

  // Populate mission selector using plainTitle ONLY (zero raw LaTeX in <option>)
  if (missionSelect) {
    for (const m of LUNAR_MISSIONS) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.plainTitle;
      missionSelect.appendChild(opt);
    }
    missionSelect.addEventListener('change', () => {
      activateMission(missionSelect.value);
    });
  }

  const POPOVER_TRIGGER_MAP = {
    lpDetailsPopover: 'lpDetailsBtn',
    lpLayersPopover: 'lpLayersBtn'
  };

  function closeAllPopovers(exceptId = '', { restoreFocus = false } = {}) {
    let focusTargetId = '';
    Object.entries(POPOVER_TRIGGER_MAP).forEach(([pid, bid]) => {
      if (pid === exceptId) return;
      const pop = document.getElementById(pid);
      if (pop && !pop.hidden) {
        pop.hidden = true;
        if (restoreFocus && !focusTargetId) focusTargetId = bid;
      }
      document.getElementById(bid)?.setAttribute('aria-expanded', 'false');
    });
    if (focusTargetId) {
      document.getElementById(focusTargetId)?.focus();
    }
  }

  function wirePopoverToggle(btnId, popId) {
    const btn = document.getElementById(btnId);
    const pop = document.getElementById(popId);
    btn?.addEventListener('click', () => {
      if (!pop) return;
      const willOpen = pop.hidden;
      closeAllPopovers(willOpen ? popId : '');
      pop.hidden = !willOpen;
      btn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen && popId === 'lpDetailsPopover') {
        renderDetailsContent(solveLunarState(state));
      }
    });
  }
  wirePopoverToggle('lpDetailsBtn', 'lpDetailsPopover');
  wirePopoverToggle('lpLayersBtn', 'lpLayersPopover');

  // Outside-click dismissal for Details & Layers popovers
  document.addEventListener('pointerdown', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    Object.entries(POPOVER_TRIGGER_MAP).forEach(([pid, bid]) => {
      const pop = document.getElementById(pid);
      if (!pop || pop.hidden) return;
      if (pop.contains(target) || target.closest(`#${bid}`)) return;
      pop.hidden = true;
      document.getElementById(bid)?.setAttribute('aria-expanded', 'false');
    });
  });

  document.querySelectorAll('[data-close-popover]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-close-popover');
      const pop = targetId ? document.getElementById(targetId) : null;
      if (pop) pop.hidden = true;
      const triggerId = targetId ? POPOVER_TRIGGER_MAP[targetId] : '';
      if (triggerId) {
        const triggerBtn = document.getElementById(triggerId);
        triggerBtn?.setAttribute('aria-expanded', 'false');
        triggerBtn?.focus();
      }
    });
  });

  // Bidirectional sync for quick-layer chips & popover switches (clean, zero duplicates!)
  function syncLayerUI() {
    for (const meta of LAYER_META) {
      const active = Boolean(state.layers[meta.key]);
      const chk = document.getElementById(meta.checkboxId);
      if (chk) chk.checked = active;
      const chip = document.querySelector(`[data-layer-chip="${meta.key}"]`);
      if (chip) {
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', String(active));
      }
    }
  }

  function syncSkyLayerUI() {
    for (const meta of SKY_LAYER_META) {
      const active = Boolean(state.skyLayers[meta.key]);
      const chk = document.getElementById(meta.checkboxId);
      if (chk) chk.checked = active;
      const chip = document.querySelector(`[data-sky-chip="${meta.key}"]`);
      if (chip) {
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', String(active));
      }
    }
  }

  function syncTiltWhatIfUI() {
    const tilted = Boolean(state.useTilt);
    const locked = Boolean(state.tidalLocked);
    const isNatural = tilted && locked;
    const realBtn = document.getElementById('lpTiltRealBtn');
    const flatBtn = document.getElementById('lpTiltFlatBtn');
    const noSpinBtn = document.getElementById('lpNoSpinBtn');
    const note = document.getElementById('lpTiltInsightNote');
    if (realBtn) {
      realBtn.classList.toggle('is-active', isNatural);
      realBtn.setAttribute('aria-pressed', String(isNatural));
    }
    if (flatBtn) {
      flatBtn.classList.toggle('is-active', !tilted);
      flatBtn.setAttribute('aria-pressed', String(!tilted));
    }
    if (noSpinBtn) {
      noSpinBtn.classList.toggle('is-active', !locked);
      noSpinBtn.setAttribute('aria-pressed', String(!locked));
    }
    if (note) {
      if (!locked) {
        note.textContent = 'หากไม่หมุนรอบตัวเอง คนบนโลกจะเห็นครบทั้งด้านใกล้และด้านไกล — ดวงจันทร์จริงต้องหมุน 1 รอบเท่าคาบโคจร!';
        note.hidden = false;
      } else if (!tilted) {
        note.textContent = 'เงาตรงแนวทุกเดือน — เกิดสุริยุปราคา & จันทรุปราคาทุกรอบเดือน!';
        note.hidden = false;
      } else {
        note.hidden = true;
      }
    }
    if (chkOrbitTilt) chkOrbitTilt.checked = tilted;
    if (chkTidalLock) chkTidalLock.checked = locked;
  }

  document.getElementById('lpTiltRealBtn')?.addEventListener('click', () => {
    state.useTilt = true;
    state.tidalLocked = true;
    syncTiltWhatIfUI();
    drawCurrent();
  });
  document.getElementById('lpTiltFlatBtn')?.addEventListener('click', () => {
    state.useTilt = false;
    state.tidalLocked = true;
    syncTiltWhatIfUI();
    drawCurrent();
  });
  document.getElementById('lpNoSpinBtn')?.addEventListener('click', () => {
    state.useTilt = true;
    state.tidalLocked = false;
    state.layers.tidalFlag = true;
    syncLayerUI();
    syncTiltWhatIfUI();
    drawCurrent();
  });

  function syncContextToolbar() {
    const isHorizon = camera.preset === 'horizon';
    const orbitChips = document.getElementById('lpQuickLayerChips');
    const skyChips = document.getElementById('lpSkyQuickChips');
    const orbitList = document.getElementById('lpOrbitLayersList');
    const skyList = document.getElementById('lpSkyLayersList');
    const whatIfBar = document.getElementById('lpWhatIfBar');
    if (orbitChips) orbitChips.hidden = isHorizon;
    if (skyChips) skyChips.hidden = !isHorizon;
    if (orbitList) orbitList.hidden = isHorizon;
    if (skyList) skyList.hidden = !isHorizon;
    if (whatIfBar) whatIfBar.hidden = isHorizon;
    syncTiltWhatIfUI();
    invalidateLayoutCache();
  }

  const getMaxZoom = () => (state.trueScale ? 6.0 : 2.1);

  function syncTrueScaleUI() {
    const active = Boolean(state.trueScale);
    const chip = document.getElementById('lpTrueScaleChip');
    if (chip) {
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
    const chk = document.getElementById('chkLayerTrueScale');
    if (chk) chk.checked = active;
  }

  function setTrueScale(next) {
    state.trueScale = Boolean(next);
    if (!state.trueScale && camera.zoom > 2.1) {
      camera.zoom = 2.1;
    }
    syncTrueScaleUI();
    invalidateLayoutCache();
    drawCurrent();
    showToast(state.trueScale ? 'เปิดสเกลจริง 1:1 (ระยะห่าง ≈ 30.2 เท่าของโลก)' : 'กลับสู่สเกลการเรียนรู้');
  }

  document.getElementById('lpTrueScaleChip')?.addEventListener('click', () => setTrueScale(!state.trueScale));
  document.getElementById('chkLayerTrueScale')?.addEventListener('change', (e) => setTrueScale(e.target.checked));

  function setInsetExpanded(next) {
    state.insetExpanded = Boolean(next);
    if (state.insetExpanded) {
      dismissFirstTimeTip();
      if (window.innerWidth >= 1100) {
        sidebarApi?.setOpen?.(false);
      }
    }
    document.body.classList.toggle('lp-split-active', state.insetExpanded);
    invalidateLayoutCache();
    drawCurrent();
  }

  for (const meta of LAYER_META) {
    const chip = document.querySelector(`[data-layer-chip="${meta.key}"]`);
    chip?.addEventListener('click', () => {
      state.layers[meta.key] = !state.layers[meta.key];
      syncLayerUI();
      drawCurrent();
    });
    const chk = document.getElementById(meta.checkboxId);
    chk?.addEventListener('change', () => {
      state.layers[meta.key] = chk.checked;
      syncLayerUI();
      drawCurrent();
    });
  }

  for (const meta of SKY_LAYER_META) {
    const chip = document.querySelector(`[data-sky-chip="${meta.key}"]`);
    chip?.addEventListener('click', () => {
      state.skyLayers[meta.key] = !state.skyLayers[meta.key];
      syncSkyLayerUI();
      drawCurrent();
    });
    const chk = document.getElementById(meta.checkboxId);
    chk?.addEventListener('change', () => {
      state.skyLayers[meta.key] = chk.checked;
      syncSkyLayerUI();
      drawCurrent();
    });
  }

  // Camera presets (side automatically aligns perpendicular to Line of Nodes at edge-on pitch 0 deg!)
  function setCameraPreset(presetKey) {
    const p = CAMERA_PRESETS[presetKey];
    if (!p) return;
    camera.preset = p.id;
    camera.yawDeg = p.id === 'side' ? (90 - state.nodeAngleDeg) : p.yawDeg;
    camera.pitchDeg = p.id === 'side' ? 0 : p.pitchDeg;
    camera.zoom = p.zoom;
    if (p.id === 'horizon') {
      state.timeMode = 'day';
      syncTimeModeUI();
    }
    syncContextToolbar();
    document.querySelectorAll('[data-cam-preset]').forEach((btn) => {
      const isActive = btn.getAttribute('data-cam-preset') === p.id;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
    drawCurrent();
  }

  document.querySelectorAll('[data-cam-preset]').forEach((btn) => {
    btn.addEventListener('click', () => setCameraPreset(btn.getAttribute('data-cam-preset')));
  });

  // Tab switching
  function switchTab(tabKey) {
    state.activeTab = tabKey;
    const isImmersive = tabKey === 'stage';
    document.body.classList.toggle('lp-immersive-tab', isImmersive);
    closeAllPopovers();

    const tabs = [
      { key: 'stage', btnId: 'tabBtnStage', panelId: 'panelStage' },
      { key: 'charts', btnId: 'tabBtnCharts', panelId: 'panelCharts' },
      { key: 'missions', btnId: 'tabBtnMissions', panelId: 'panelMissions' }
    ];
    for (const t of tabs) {
      const active = t.key === tabKey;
      document.getElementById(t.btnId)?.setAttribute('aria-selected', String(active));
      const panel = document.getElementById(t.panelId);
      if (panel) panel.hidden = !active;
    }

    if (tabKey === 'stage') {
      invalidateLayoutCache();
      requestAnimationFrame(() => drawCurrent());
      if (state.playing) startAnimationLoop();
    } else if (tabKey === 'charts') {
      stopAnimationLoop();
      requestAnimationFrame(() => drawCharts());
    } else if (tabKey === 'missions') {
      stopAnimationLoop();
      renderStaticMath(document.getElementById('panelMissions'));
    }
  }

  document.getElementById('tabBtnStage')?.addEventListener('click', () => switchTab('stage'));
  document.getElementById('tabBtnCharts')?.addEventListener('click', () => switchTab('charts'));
  document.getElementById('tabBtnMissions')?.addEventListener('click', () => switchTab('missions'));

  // Sync sidebar controls from state
  function syncControlsFromState(solved) {
    if (slElongation) {
      slElongation.value = String(state.elongationDeg);
      slElongation.setAttribute('aria-valuetext', `${state.elongationDeg.toFixed(0)} องศา`);
      syncSliderFill(slElongation);
    }
    const elVal = document.getElementById('slElongationVal');
    if (elVal) elVal.textContent = `${state.elongationDeg.toFixed(1)}°`;

    if (slLocalTime) {
      slLocalTime.value = String(state.localTimeHours);
      slLocalTime.setAttribute('aria-valuetext', `${formatHoursHM(state.localTimeHours)} น.`);
      syncSliderFill(slLocalTime);
    }
    const ltVal = document.getElementById('slLocalTimeVal');
    if (ltVal) ltVal.textContent = formatHoursHM(state.localTimeHours);

    if (slLatitude) {
      slLatitude.value = String(state.latitudeDeg);
      const ns = state.latitudeDeg >= 0 ? 'N' : 'S';
      slLatitude.setAttribute('aria-valuetext', `${Math.abs(state.latitudeDeg)} องศา${ns}`);
      syncSliderFill(slLatitude);
    }
    const latVal = document.getElementById('slLatitudeVal');
    if (latVal) latVal.textContent = `${Math.abs(state.latitudeDeg).toFixed(0)}°${state.latitudeDeg >= 0 ? 'N' : 'S'}`;

    if (slNodeAngle) {
      slNodeAngle.value = String(state.nodeAngleDeg);
      syncSliderFill(slNodeAngle);
    }
    const nVal = document.getElementById('slNodeAngleVal');
    if (nVal) nVal.textContent = `${state.nodeAngleDeg.toFixed(0)}°`;

    if (slPerigeeAngle) {
      slPerigeeAngle.value = String(state.perigeeAngleDeg);
      syncSliderFill(slPerigeeAngle);
    }
    const pVal = document.getElementById('slPerigeeAngleVal');
    if (pVal) pVal.textContent = `${state.perigeeAngleDeg.toFixed(0)}°`;

    if (chkExaggerateOrbit) {
      chkExaggerateOrbit.checked = state.orbitShape === 'exaggerated';
    }

    if (slMoonDist) {
      slMoonDist.value = String(Math.round(solved.distanceKm));
      syncSliderFill(slMoonDist);
    }
    const dVal = document.getElementById('slMoonDistVal');
    if (dVal) dVal.textContent = `${Math.round(solved.distanceKm).toLocaleString('en-US')} km`;

    if (slAge) {
      slAge.value = solved.phase.ageDays.toFixed(2);
      slAge.setAttribute('aria-valuetext', `${solved.phase.ageDays.toFixed(2)} วัน`);
      syncSliderFill(slAge);
    }
    const ageVal = document.getElementById('lpAgeVal');
    if (ageVal) ageVal.textContent = `${solved.phase.ageDays.toFixed(1)} วัน`;

    if (chkOrbitTilt) chkOrbitTilt.checked = state.useTilt;
    if (chkTidalLock) chkTidalLock.checked = state.tidalLocked;
    if (chkShowSidereal) chkShowSidereal.checked = state.showSiderealCompare;
    if (missionSelect) missionSelect.value = state.activeMissionId;
  }

  function renderDetailsContent(solved) {
    const body = document.getElementById('lpDetailsBody');
    if (!body) return;
    const kPct = (solved.phase.illumination * 100).toFixed(1);
    const f1 = texToHtml(`k \\approx \\frac{1 - \\cos(${solved.elongationDeg.toFixed(0)}^\\circ)}{2} = ${(solved.phase.illumination).toFixed(3)}`, true);
    const f2 = texToHtml(`\\beta = \\arcsin(\\sin ${solved.inclinationDeg.toFixed(2)}^\\circ \\cdot \\sin(\\lambda_M - \\Omega)) = ${solved.eclipse.eclipticLatDeg.toFixed(2)}^\\circ`, true);
    body.innerHTML = `
      <div class="lp-kpi-grid">
        <div class="lp-kpi"><div class="lp-kpi-label">ดิถีจันทรคติไทย</div><div class="lp-kpi-val">${solved.phase.shortTh}</div></div>
        <div class="lp-kpi"><div class="lp-kpi-label">สัดส่วนพื้นที่สว่าง</div><div class="lp-kpi-val">${kPct}%</div></div>
        <div class="lp-kpi"><div class="lp-kpi-label">อายุจันทร์</div><div class="lp-kpi-val">${solved.phase.ageDays.toFixed(2)} วัน</div></div>
        <div class="lp-kpi"><div class="lp-kpi-label">ขึ้น / เมอริเดียน / ตก</div><div class="lp-kpi-val" style="font-size:0.78rem;">${solved.sky.riseText} / ${solved.sky.transitText} / ${solved.sky.setText}</div></div>
        <div class="lp-kpi"><div class="lp-kpi-label">ขนาดปรากฏจันทร์ / อาทิตย์</div><div class="lp-kpi-val" style="font-size:0.84rem;">${(solved.eclipse.moonAngDeg * 2).toFixed(3)}° / ${(solved.eclipse.sunAngDeg * 2).toFixed(3)}°</div></div>
        <div class="lp-kpi"><div class="lp-kpi-label">สถานะอุปราคา</div><div class="lp-kpi-val" style="font-size:0.8rem;">${solved.eclipse.nameTh}</div></div>
        <div class="lp-kpi"><div class="lp-kpi-label">สถานะน้ำขึ้น–น้ำลง</div><div class="lp-kpi-val" style="font-size:0.78rem;">${solved.tides.tideTypeTh}</div></div>
        <div class="lp-kpi"><div class="lp-kpi-label">ระดับน้ำ ณ ผู้สังเกต</div><div class="lp-kpi-val" style="font-size:0.8rem;">${solved.tides.statusTh} (${solved.tides.observerHeightMeters >= 0 ? '+' : ''}${solved.tides.observerHeightMeters.toFixed(2)} m)</div></div>
      </div>
      <div class="lp-formula-box">${f1}</div>
      <div class="lp-formula-box">${f2}</div>
      <p style="font-size:0.76rem;color:var(--lp-muted);margin:0;">มุมเอียงเสี้ยวสว่าง (Bright-limb): <strong>${solved.sky.brightLimbAngleDeg.toFixed(1)}°</strong> • มุมชั่วโมงดวงจันทร์: <strong>${solved.sky.moonHourAngleDeg.toFixed(1)}°</strong> • คาบดาราคติ 27.32 วัน vs ดิถี 29.53 วัน</p>
    `;
  }

  let lastChecklistSig = '';
  function updateChecklist(solved) {
    const card = document.getElementById('lpChecklistCard');
    if (!card) return;
    const mission = LUNAR_MISSIONS.find((m) => m.id === state.activeMissionId);
    if (!mission) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const res = mission.evaluate(state, solved);
    if (res.passed) {
      recordMissionComplete('lunar-phases', mission.id, {
        solvedBySelf: !isMissionAssisted('lunar-phases', mission.id)
      });
    }
    const titleEl = document.getElementById('lpChecklistTitle');
    const statusEl = document.getElementById('lpChecklistStatus');
    const listEl = document.getElementById('lpChecklistList');
    if (titleEl) titleEl.textContent = mission.plainTitle;
    if (statusEl) {
      statusEl.textContent = res.passed ? 'ผ่านครบทุกเงื่อนไข' : `ขั้นตอนย่อย ${res.checks.filter((c) => c.met).length}/${res.checks.length}`;
      statusEl.classList.toggle('is-passed', res.passed);
    }
    if (listEl) {
      const sig = `${mission.id}|${res.checks.map((c) => `${c.met ? 1 : 0}:${c.detail}`).join('|')}`;
      if (sig !== lastChecklistSig) {
        lastChecklistSig = sig;
        listEl.innerHTML = res.checks.map((c) => `
          <div class="lp-check-item${c.met ? ' is-met' : ''}">
            ${c.met ? checkSvg : circleSvg}
            <span>${c.label}</span>
            <span class="lp-check-detail">${c.detail}</span>
          </div>
        `).join('');
      }
    }
  }

  function applyPresetState(patch) {
    if (!patch) return;
    const { enableTidalBulge, enableNodePlane, ...rest } = patch;
    Object.assign(state, rest);
    if (enableTidalBulge) {
      state.layers.tidalBulge = true;
    }
    if (enableNodePlane) {
      state.layers.nodePlane = true;
    }
    if (enableTidalBulge || enableNodePlane) {
      syncLayerUI();
    }
  }

  function activateMission(missionId) {
    state.activeMissionId = missionId || '';
    if (state.activeMissionId) {
      clearMissionAssisted('lunar-phases', state.activeMissionId);
    }
    const mission = LUNAR_MISSIONS.find((m) => m.id === state.activeMissionId);
    if (mission && mission.presetState) {
      applyPresetState(mission.presetState);
      showToast(`เริ่มภารกิจระดับ ${mission.level}`);
      if (window.innerWidth < 1024) {
        sidebarApi?.setOpen?.(false);
      }
    }
    drawCurrent();
  }

  document.getElementById('lpChecklistToggleBtn')?.addEventListener('click', () => {
    const listEl = document.getElementById('lpChecklistList');
    const toggleBtn = document.getElementById('lpChecklistToggleBtn');
    if (!listEl || !toggleBtn) return;
    const willCollapse = !listEl.hidden;
    listEl.hidden = willCollapse;
    toggleBtn.textContent = willCollapse ? 'กาง' : 'ย่อ';
    toggleBtn.setAttribute('aria-expanded', String(!willCollapse));
    invalidateLayoutCache();
    drawCurrent();
  });

  document.getElementById('lpChecklistCloseBtn')?.addEventListener('click', () => {
    state.activeMissionId = '';
    if (missionSelect) missionSelect.value = '';
    invalidateLayoutCache();
    drawCurrent();
  });

  // Slider & input bindings
  slElongation?.addEventListener('input', () => {
    state.elongationDeg = wrap360(Number(slElongation.value));
    drawCurrent();
  });
  slAge?.addEventListener('input', () => {
    state.elongationDeg = ageToElongation(Number(slAge.value));
    drawCurrent();
  });
  slLocalTime?.addEventListener('input', () => {
    state.localTimeHours = wrap24(Number(slLocalTime.value));
    drawCurrent();
  });
  slLatitude?.addEventListener('input', () => {
    state.latitudeDeg = Number(slLatitude.value);
    drawCurrent();
  });
  slNodeAngle?.addEventListener('input', () => {
    state.nodeAngleDeg = wrap360(Number(slNodeAngle.value));
    if (camera.preset === 'side') {
      camera.yawDeg = 90 - state.nodeAngleDeg;
    }
    if (!state.layers.nodePlane) {
      state.layers.nodePlane = true;
      syncLayerUI();
    }
    drawCurrent();
  });
  slPerigeeAngle?.addEventListener('input', () => {
    state.perigeeAngleDeg = wrap360(Number(slPerigeeAngle.value));
    if (state.orbitShape === 'circle') state.orbitShape = 'exaggerated';
    if (!state.layers.nodePlane) {
      state.layers.nodePlane = true;
      syncLayerUI();
    }
    drawCurrent();
  });
  chkExaggerateOrbit?.addEventListener('change', () => {
    state.orbitShape = chkExaggerateOrbit.checked ? 'exaggerated' : 'real';
    drawCurrent();
  });
  slMoonDist?.addEventListener('input', () => {
    state.distanceKm = Number(slMoonDist.value);
    state.orbitShape = null; // manual override via slider
    drawCurrent();
  });
  chkOrbitTilt?.addEventListener('change', () => {
    state.useTilt = chkOrbitTilt.checked;
    syncTiltWhatIfUI();
    drawCurrent();
  });
  chkTidalLock?.addEventListener('change', () => {
    state.tidalLocked = chkTidalLock.checked;
    syncTiltWhatIfUI();
    drawCurrent();
  });
  chkShowSidereal?.addEventListener('change', () => {
    state.showSiderealCompare = chkShowSidereal.checked;
    drawCurrent();
  });

  document.querySelectorAll('[data-orbit-snap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const snap = btn.getAttribute('data-orbit-snap');
      if (snap === 'perigee') {
        state.orbitShape = chkExaggerateOrbit?.checked ? 'exaggerated' : 'real';
        state.perigeeAngleDeg = wrap360(state.elongationDeg);
      } else if (snap === 'apogee') {
        state.orbitShape = chkExaggerateOrbit?.checked ? 'exaggerated' : 'real';
        state.perigeeAngleDeg = wrap360(state.elongationDeg - 180);
      } else if (snap === 'circle') {
        state.orbitShape = 'circle';
      }
      if ((snap === 'perigee' || snap === 'apogee') && !state.layers.nodePlane) {
        state.layers.nodePlane = true;
        syncLayerUI();
      }
      drawCurrent();
    });
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-preset');
      const p = PRESETS[key];
      if (!p) return;
      applyPresetState(p);
      if (camera.preset !== 'horizon' && state.timeMode !== 'orbit') {
        state.timeMode = 'orbit';
        syncTimeModeUI();
      }
      document.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('is-active', b === btn));
      if (window.innerWidth < 1024) {
        sidebarApi?.setOpen?.(false);
      }
      drawCurrent();
      showToast(`เลือก: ${btn.textContent}`);
    });
  });

  // Transport controls
  const playBtn = document.getElementById('lpPlayBtn');
  const playIcon = document.getElementById('lpPlayIcon');
  const pauseIcon = document.getElementById('lpPauseIcon');
  const playLabel = document.getElementById('lpPlayLabel');
  const speedBtn = document.getElementById('lpSpeedBtn');
  const timeModeBtn = document.getElementById('lpTimeModeBtn');
  const timeModeLabel = document.getElementById('lpTimeModeLabel');

  function syncTimeModeUI() {
    const isDay = state.timeMode === 'day';
    if (timeModeBtn) {
      timeModeBtn.classList.toggle('is-active', isDay);
      timeModeBtn.setAttribute('aria-pressed', String(isDay));
    }
    if (timeModeLabel) {
      timeModeLabel.textContent = isDay ? '24ชม.' : 'รายเดือน';
    }
  }

  timeModeBtn?.addEventListener('click', () => {
    state.timeMode = state.timeMode === 'day' ? 'orbit' : 'day';
    syncTimeModeUI();
    drawCurrent();
    showToast(state.timeMode === 'day' ? 'โหมดเวลา: หมุนโลก 24 ชม.' : 'โหมดเวลา: โคจรรายเดือน');
  });

  function setPlaying(playing) {
    state.playing = playing;
    playBtn?.setAttribute('aria-pressed', String(playing));
    playBtn?.classList.toggle('is-playing', playing);
    playBtn?.setAttribute('data-tooltip', playing ? 'หยุดแอนิเมชัน' : 'เล่นแอนิเมชัน');
    playIcon?.toggleAttribute('hidden', playing);
    pauseIcon?.toggleAttribute('hidden', !playing);
    if (playLabel) playLabel.textContent = playing ? 'หยุด' : 'เล่น';
    if (playing && state.activeTab === 'stage' && !document.hidden) {
      startAnimationLoop();
    } else {
      stopAnimationLoop();
    }
  }
  playBtn?.addEventListener('click', () => setPlaying(!state.playing));

  speedBtn?.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = `${SPEEDS[state.speedIdx]}×`;
  });

  document.getElementById('lpResetBtn')?.addEventListener('click', () => {
    clearMissionAssisted('lunar-phases');
    setPlaying(false);
    Object.assign(state, {
      elongationDeg: DEFAULT_STATE.elongationDeg,
      localTimeHours: DEFAULT_STATE.localTimeHours,
      latitudeDeg: DEFAULT_STATE.latitudeDeg,
      useTilt: true,
      nodeAngleDeg: DEFAULT_STATE.nodeAngleDeg,
      perigeeAngleDeg: DEFAULT_STATE.perigeeAngleDeg,
      orbitShape: DEFAULT_STATE.orbitShape,
      distanceKm: MEAN_DISTANCE_KM,
      tidalLocked: true,
      showSiderealCompare: false,
      timeMode: 'orbit',
      insetExpanded: false,
      insetCollapsed: false,
      insetCorner: 'br',
      trueScale: false,
      layers: { ...DEFAULT_STATE.layers, ...getDefaultLayerVisibility(window.innerWidth, window.innerHeight) },
      skyLayers: { ...DEFAULT_STATE.skyLayers }
    });
    document.body.classList.remove('lp-split-active');
    syncLayerUI();
    syncSkyLayerUI();
    syncTimeModeUI();
    syncTrueScaleUI();
    invalidateLayoutCache();
    setCameraPreset('3d');
    showToast('รีเซ็ตค่าเริ่มต้นแล้ว');
  });

  document.getElementById('lpZoomInBtn')?.addEventListener('click', () => {
    camera.zoom = Math.min(getMaxZoom(), camera.zoom + (state.trueScale ? 0.35 : 0.14));
    drawCurrent();
  });
  document.getElementById('lpZoomOutBtn')?.addEventListener('click', () => {
    camera.zoom = Math.max(0.58, camera.zoom - (state.trueScale ? 0.35 : 0.14));
    drawCurrent();
  });

  // Render Mission & Problem Cards
  function renderMissionsAndProblems() {
    const missionGrid = document.getElementById('lpMissionGrid');
    if (missionGrid) {
      missionGrid.innerHTML = LUNAR_MISSIONS.map((m) => `
        <article class="gg-glass-card lp-mission-card">
          <span class="lp-tag">ภารกิจระดับ ${m.level}</span>
          <h3>${m.plainTitle}</h3>
          <p>${m.desc}</p>
          <div style="margin-top:auto;padding-top:0.3rem;">
            <button type="button" class="lp-btn-primary" data-start-mission="${m.id}">เริ่มทำปฏิบัติการ</button>
          </div>
        </article>
      `).join('');
      missionGrid.querySelectorAll('[data-start-mission]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activateMission(btn.getAttribute('data-start-mission'));
          switchTab('stage');
        });
      });
    }

    const probGrid = document.getElementById('lpProblemGrid');
    if (probGrid) {
      probGrid.innerHTML = LUNAR_PROBLEMS.map((p, idx) => `
        <article class="gg-glass-card lp-mission-card" data-problem-card="${p.id}">
          <span class="lp-tag">${p.tag} • ข้อ ${idx + 1}</span>
          <h3>${p.plainTitle}</h3>
          <p>${renderMixedHtml(p.prompt)}</p>
          <div class="lp-choices">
            ${p.choices.map((ch, cIdx) => `<button type="button" class="lp-choice-btn" data-prob="${p.id}" data-choice="${cIdx}">${renderMixedHtml(ch)}</button>`).join('')}
          </div>
          <div class="lp-explanation" id="exp-${p.id}" hidden></div>
          <div style="margin-top:auto;padding-top:0.2rem;">
            <button type="button" class="lp-mini-btn" data-sim-prob="${p.id}">ดูภาพจำลองของโจทย์นี้</button>
          </div>
        </article>
      `).join('');

      probGrid.querySelectorAll('[data-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const probId = btn.getAttribute('data-prob');
          const cIdx = Number(btn.getAttribute('data-choice'));
          const prob = LUNAR_PROBLEMS.find((item) => item.id === probId);
          if (!prob) return;
          const card = probGrid.querySelector(`[data-problem-card="${probId}"]`);
          card?.querySelectorAll('[data-choice]').forEach((b) => {
            b.classList.remove('is-correct', 'is-wrong');
            const idx = Number(b.getAttribute('data-choice'));
            if (idx === prob.correctIdx) b.classList.add('is-correct');
            else if (idx === cIdx && cIdx !== prob.correctIdx) b.classList.add('is-wrong');
          });
          const exp = document.getElementById(`exp-${probId}`);
          if (exp) {
            exp.hidden = false;
            exp.innerHTML = `<strong>${cIdx === prob.correctIdx ? 'ถูกต้อง' : 'ลองดูคำอธิบาย'}</strong>: ${renderMixedHtml(prob.explanation)}`;
          }
        });
      });

      probGrid.querySelectorAll('[data-sim-prob]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const prob = LUNAR_PROBLEMS.find((item) => item.id === btn.getAttribute('data-sim-prob'));
          if (!prob?.simState) return;
          applyPresetState(prob.simState);
          state.activeMissionId = '';
          switchTab('stage');
          showToast('โหลดสถานการณ์จากโจทย์แล้ว');
        });
      });
    }
  }

  // Cached layout metrics (Zero getBoundingClientRect() during animation frames!)
  let cachedMetrics = null;
  let lastDomHudTs = 0;

  function invalidateLayoutCache() {
    cachedMetrics = null;
  }

  function getCachedLayoutMetrics() {
    if (cachedMetrics) return cachedMetrics;
    const rect = canvas ? canvas.getBoundingClientRect() : null;
    const width = Math.max(240, Math.round((rect && rect.width) || window.innerWidth));
    const height = Math.max(240, Math.round((rect && rect.height) || window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const isDesktop = width >= 1100 && window.innerHeight >= 600;
    const sidebarEl = document.getElementById('controlPanel');
    const sidebarOpen = width >= 1024 && Boolean(sidebarEl && sidebarEl.classList.contains('is-open'));
    let leftOffset = 0;
    if (sidebarOpen) {
      const sRect = sidebarEl.getBoundingClientRect();
      leftOffset = sRect.width > 0 ? Math.max(0, Math.round(sRect.right) + 12) : 316;
    }
    const isDark = document.documentElement.classList.contains('dark')
      || document.documentElement.getAttribute('data-color-mode') === 'dark';
    const isLandscapeShort = window.innerHeight <= 540 && window.innerWidth >= 560;
    const isEmbed = document.documentElement.classList.contains('gg-embed-mode');
    const overlays = document.querySelector('.lp-stage-overlays');
    const topSafe = overlays
      ? Math.max(isLandscapeShort ? 44 : 50, Math.round(overlays.getBoundingClientRect().height) + (isLandscapeShort ? 8 : 12))
      : 54;
    const bottomSafe = (isDesktop || isLandscapeShort || isEmbed) ? (isLandscapeShort ? 52 : 58) : 122;
    const tipElNow = document.getElementById('lpFirstTimeTip');
    const tipVisible = Boolean(tipElNow && !tipElNow.hidden);
    cachedMetrics = {
      width,
      height,
      dpr,
      canvasOrigin: {
        left: rect ? rect.left : 0,
        top: rect ? rect.top : 0
      },
      layoutOpts: { leftOffset, topSafe, bottomSafe, isDark, dpr, tipVisible }
    };
    return cachedMetrics;
  }

  function updateDomHud(solved) {
    syncControlsFromState(solved);

    const hudSummary = document.getElementById('lpHudSummary');
    if (hudSummary) {
      const timeSnippet = (state.timeMode === 'day' || camera.preset === 'horizon')
        ? ` • ${formatHoursHM(state.localTimeHours)}`
        : '';
      hudSummary.textContent = `${solved.phase.shortTh} • ${(solved.phase.illumination * 100).toFixed(0)}% • ψ ${solved.elongationDeg.toFixed(0)}°${timeSnippet}`;
    }
    const badge = document.getElementById('lpEclipseBadge');
    if (badge) {
      badge.hidden = !solved.eclipse.isEclipse;
      badge.textContent = solved.eclipse.nameTh;
      badge.classList.toggle('is-lunar', solved.eclipse.isLunar);
    }

    updateChecklist(solved);

    const detPop = document.getElementById('lpDetailsPopover');
    if (detPop && !detPop.hidden) {
      renderDetailsContent(solved);
    }
  }

  function drawCurrent({ fromAnimation = false, nowTs = performance.now(), canvasOnly = false } = {}) {
    const solved = solveLunarState(state);

    if (!canvasOnly && (!fromAnimation || nowTs - lastDomHudTs >= 80)) {
      lastDomHudTs = nowTs;
      updateDomHud(solved);
    }

    if (state.activeTab === 'charts') {
      drawCharts(solved);
      return;
    }

    if (!canvas || !ctx) return;
    const m = getCachedLayoutMetrics();
    const targetW = Math.round(m.width * m.dpr);
    const targetH = Math.round(m.height * m.dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
    resetCanvasOverlayRects();
    const urlViewLp = (new URLSearchParams(window.location.search || '').get('view') || '').toLowerCase();
    const prefer2D = document.documentElement.classList.contains('gg-embed-mode') && urlViewLp !== '3d';
    const avoidRects = measureStageHudAvoidRects(canvas);
    renderLunarStage(ctx, m.width, m.height, state, solved, camera, { ...m.layoutOpts, prefer2D, avoidRects });
  }

  let dragRafId = 0;
  function cancelDragDraw() {
    if (dragRafId) {
      cancelAnimationFrame(dragRafId);
      dragRafId = 0;
    }
  }
  function scheduleCameraDraw() {
    if (dragRafId || state.activeTab !== 'stage') return;
    dragRafId = requestAnimationFrame(() => {
      dragRafId = 0;
      if (state.activeTab !== 'stage') return;
      drawCurrent({ canvasOnly: true });
    });
  }

  function drawCharts(solved = solveLunarState(state)) {
    const curve = computeMonthlyCurve({
      nodeAngleDeg: state.nodeAngleDeg,
      inclinationDeg: solved.inclinationDeg,
      distanceKm: solved.distanceKm,
      samples: 144
    });
    const dailyCurve = computeDailyTideCurve({
      elongationDeg: solved.elongationDeg,
      localTimeHours: state.localTimeHours,
      distanceKm: solved.distanceKm,
      samples: 96
    });
    renderIlluminationChart(document.getElementById('lpIllumChart'), state, solved, curve);
    renderNodeLatitudeChart(document.getElementById('lpNodeChart'), state, solved, curve);
    renderTideChart(document.getElementById('lpTideChart'), state, solved, dailyCurve);
  }

  // Pointer drag orbit & two-finger pinch-zoom on Canvas
  if (canvas) {
    const activePointers = new Map();
    let lastPinchDist = null;
    let dragging = false;
    let draggingInset = false;
    let pointerDownPos = null;
    let movedDist = 0;
    let lastX = 0;
    let lastY = 0;
    let canvasOrigin = { x: 0, y: 0 };

    const hitInRect = (px, py, r) => Boolean(r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h);

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture?.(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      canvasOrigin = { x: rect.left, y: rect.top };
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        const hb = getLastInsetHitBoxes();
        dragging = true;
        draggingInset = Boolean(
          hb.card && !hb.expanded && !hb.isCompactViewport
          && hitInRect(lx, ly, hb.card)
          && !hitInRect(lx, ly, hb.toggleBtn)
          && !hitInRect(lx, ly, hb.collapseBtn)
        );
        pointerDownPos = { x: lx, y: ly };
        movedDist = 0;
        lastX = e.clientX;
        lastY = e.clientY;
        canvas.classList.add('is-dragging');
      } else if (activePointers.size === 2) {
        draggingInset = false;
        const pts = [...activePointers.values()];
        lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!activePointers.has(e.pointerId)) {
        // Hover cursor feedback over Inset expand/collapse button or card (uses cached origin)
        const m = getCachedLayoutMetrics();
        const lx = e.clientX - m.canvasOrigin.left;
        const ly = e.clientY - m.canvasOrigin.top;
        const hb = getLastInsetHitBoxes();
        const overBtn = hitInRect(lx, ly, hb.toggleBtn)
          || hitInRect(lx, ly, hb.collapseBtn)
          || (!hb.expanded && hitInRect(lx, ly, hb.card));
        canvas.style.cursor = overBtn ? 'pointer' : '';
        return;
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (lastPinchDist && lastPinchDist > 8) {
          camera.zoom = Math.max(0.58, Math.min(getMaxZoom(), camera.zoom * (dist / lastPinchDist)));
          scheduleCameraDraw();
        }
        lastPinchDist = dist;
        return;
      }

      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDist += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      if (movedDist >= 6) dismissFirstTimeTip();

      if (draggingInset) {
        if (movedDist >= 10) {
          const m = getCachedLayoutMetrics();
          const leftOff = m.layoutOpts.leftOffset || 0;
          const lx = e.clientX - canvasOrigin.x;
          const ly = e.clientY - canvasOrigin.y;
          const isLeft = lx < leftOff + (m.width - leftOff) / 2;
          const isTop = ly < m.height / 2;
          const nextCorner = `${isTop ? 't' : 'b'}${isLeft ? 'l' : 'r'}`;
          if (state.insetCorner !== nextCorner) {
            state.insetCorner = nextCorner;
            scheduleCameraDraw();
          }
        }
        return;
      }

      camera.yawDeg = (camera.yawDeg + dx * 0.45) % 360;
      camera.pitchDeg = Math.max(-25, Math.min(89, camera.pitchDeg + dy * 0.35));
      scheduleCameraDraw();
    });

    const endPtr = (e) => {
      const wasSingleTap = dragging && activePointers.size === 1 && movedDist < 6 && pointerDownPos;
      if (wasSingleTap) {
        const lx = e.clientX - canvasOrigin.x;
        const ly = e.clientY - canvasOrigin.y;
        const hb = getLastInsetHitBoxes();
        if (hitInRect(lx, ly, hb.collapseBtn)) {
          state.insetCollapsed = true;
          drawCurrent();
        } else if (hitInRect(lx, ly, hb.toggleBtn)) {
          setInsetExpanded(!state.insetExpanded);
        } else if (!hb.expanded && hitInRect(lx, ly, hb.card)) {
          if (hb.mode === 'pill' && !hb.isCompactViewport && state.insetCollapsed) {
            state.insetCollapsed = false;
            drawCurrent();
          } else {
            setInsetExpanded(true);
          }
        }
      }
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = null;
      if (activePointers.size === 0) {
        dragging = false;
        draggingInset = false;
        pointerDownPos = null;
        canvas.classList.remove('is-dragging');
      }
    };
    canvas.addEventListener('pointerup', endPtr);
    canvas.addEventListener('pointercancel', endPtr);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const step = state.trueScale ? 0.22 : 0.08;
      const delta = e.deltaY > 0 ? -step : step;
      camera.zoom = Math.max(0.58, Math.min(getMaxZoom(), camera.zoom + delta));
      drawCurrent();
    }, { passive: false });
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName?.toLowerCase();
    const isInteractive = tag === 'input' || tag === 'select' || tag === 'textarea' || tag === 'button' || tag === 'a' || tag === 'summary' || e.target?.getAttribute?.('role') === 'button';
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (e.code === 'Space') {
      if (isInteractive) return;
      e.preventDefault();
      setPlaying(!state.playing);
    } else if (e.key === '1') {
      setCameraPreset('3d');
    } else if (e.key === '2') {
      setCameraPreset('side');
    } else if (e.key === '3') {
      setCameraPreset('north');
    } else if (e.key === '4') {
      setCameraPreset('horizon');
    } else if (e.key === 'm' || e.key === 'M') {
      setInsetExpanded(!state.insetExpanded);
    } else if (e.key === 'Escape') {
      if (state.insetExpanded) setInsetExpanded(false);
      closeAllPopovers('', { restoreFocus: true });
    }
  });

  // Resize & sidebar transition redraws (invalidate cached layout metrics)
  const handleLayoutChange = () => {
    invalidateLayoutCache();
    drawCurrent();
  };
  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(handleLayoutChange)
    : null;
  if (ro && canvas?.parentElement) ro.observe(canvas.parentElement);
  window.addEventListener('resize', handleLayoutChange);
  document.getElementById('controlPanel')?.addEventListener('transitionend', (e) => {
    if (e.target !== e.currentTarget || (e.propertyName !== 'transform' && e.propertyName !== 'padding-left')) return;
    handleLayoutChange();
  });
  let sidebarLayoutTimer = 0;
  document.getElementById('ggSidebarToggleBtn')?.addEventListener('click', () => {
    clearTimeout(sidebarLayoutTimer);
    sidebarLayoutTimer = setTimeout(handleLayoutChange, 300);
  });

  // Zero-Idle-GPU On-Demand Animation Loop (runs ONLY when state.playing && stage && visible)
  let animRafId = 0;
  let lastTs = 0;
  let lastDrawTs = 0;

  function stopAnimationLoop() {
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    cancelDragDraw();
  }

  function startAnimationLoop() {
    if (animRafId || !state.playing || state.activeTab !== 'stage' || document.hidden) return;
    lastTs = performance.now();
    lastDrawTs = 0;
    animRafId = requestAnimationFrame(tick);
  }

  function tick(ts) {
    animRafId = 0;
    if (!state.playing || state.activeTab !== 'stage' || document.hidden) return;
    if (lastDrawTs > 0 && ts - lastDrawTs < 6) {
      animRafId = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.08, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    lastDrawTs = ts;

    if (state.timeMode === 'day') {
      const dHours = dt * 2.4 * SPEEDS[state.speedIdx];
      state.localTimeHours = wrap24(state.localTimeHours + dHours);
      state.elongationDeg = wrap360(state.elongationDeg + (dHours / 24) * (360 / SYNODIC_MONTH_DAYS));
    } else {
      const solvedNow = solveLunarState(state);
      const rateDegPerSec = 14 * SPEEDS[state.speedIdx] * solvedNow.keplerSpeedFactor;
      state.elongationDeg = wrap360(state.elongationDeg + dt * rateDegPerSec);
    }
    drawCurrent({ fromAnimation: true, nowTs: ts });
    animRafId = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopAnimationLoop();
    } else if (state.playing && state.activeTab === 'stage') {
      startAnimationLoop();
    }
  });

  // KaTeX delayed load refresh
  window.addEventListener('load', () => {
    renderStaticMath(document);
    renderMissionsAndProblems();
    const detPop = document.getElementById('lpDetailsPopover');
    if (detPop && !detPop.hidden) renderDetailsContent(solveLunarState(state));
  });

  // Register Offline Service Worker
  if ('serviceWorker' in navigator && /^https?:$/i.test(window.location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ignore SW registration failure in local/restricted previews
    });
  }

  // Initial render (NO unconditional rAF loop — 0% idle GPU!)
  setMoonTextureLoadCallback(() => drawCurrent());
  loadWorldGeoData().then(() => drawCurrent()).catch(() => {});
  onWebGLContextChange((ev) => {
  if (ev === 'restored') drawCurrent({ canvasOnly: true });
});
registerDprSettleCallback(() => drawCurrent({ canvasOnly: true }));
window.addEventListener('pagehide', () => disposeAstroBodies3D());
  syncLayerUI();
  syncSkyLayerUI();
  syncTimeModeUI();
  syncTrueScaleUI();
  syncContextToolbar();
  renderStaticMath(document);
  renderMissionsAndProblems();
  const lpBridgeParsed = parseSimBridgeParams(window.location.search || '', LP_BRIDGE_SCHEMA);
  const lpParams = new URLSearchParams(window.location.search || '');
  if (lpBridgeParsed.isEmbed) document.documentElement.classList.add('gg-embed-mode');
  const lpTab = (lpParams.get('tab') || lpBridgeParsed.patch.activeMode || '').toLowerCase();
  if (['stage', 'sky', 'charts'].includes(lpTab)) state.activeTab = lpTab;
  for (const [k, v] of Object.entries(lpBridgeParsed.patch)) {
    if (k !== 'viewMode' && k !== 'g' && k !== 'activeMode' && k in state) state[k] = v;
  }

  function bindCopyQuizLinkButton(btnId, buildUrlFn) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const url = buildUrlFn();
      const ok = await copyTextToClipboard(url);
      const span = btn.querySelector('span');
      const prev = span ? span.textContent : '';
      if (span) span.textContent = ok ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกไม่สำเร็จ';
      btn.setAttribute('data-copied', ok ? '1' : '0');
      window.setTimeout(() => {
        if (span) span.textContent = prev || 'คัดลอกลิงก์ฝังข้อสอบ';
        btn.removeAttribute('data-copied');
      }, 1800);
    });
  }
  function updateEmbedOpenFullHref(btnId) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const isEmbed = document.documentElement.classList.contains('gg-embed-mode');
    btn.hidden = !isEmbed;
    if (isEmbed) btn.href = stripEmbedParam(window.location.href);
  }

  bindCopyQuizLinkButton('lpCopyQuizLinkBtn', () => buildQuizEmbedUrl(window.location.href, { tab: state.activeTab, elong: Math.round(state.elongationDeg), hour: state.localTimeHours, lat: state.latitudeDeg }));
  updateEmbedOpenFullHref('lpEmbedOpenFullBtn');
  const lpBridge = initBridgeMessenger({
    labSlug: 'lunar-phases',
    onTheme({ colorMode }) {
      if (colorMode === 'light' || colorMode === 'dark') {
        document.documentElement.setAttribute('data-color-mode', colorMode);
        document.documentElement.classList.toggle('dark', colorMode === 'dark');
        drawCurrent();
      }
    }
  });
  registerLabMissions('lunar-phases', LUNAR_MISSIONS.length);
  bindSimInteractListeners('lunar-phases');
  drawCurrent();
  lpBridge.notifyReady(state.activeTab);
  document.fonts?.ready?.then(() => drawCurrent()).catch(() => {});
  window.addEventListener('gg-fonts-ready', () => drawCurrent(), { once: true });

  return { state, camera, sidebarApi };
}
