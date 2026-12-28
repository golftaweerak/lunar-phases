/**
 * Lunar Phases & Eclipses — Pure Deterministic Astronomy Math Engine
 * Zero DOM / Canvas imports — safe to import in Node.js unit tests.
 * Standards: IPST / POSN Thailand astronomy curriculum.
 */

export const SYNODIC_MONTH_DAYS = 29.530588853;
export const SIDEREAL_MONTH_DAYS = 27.321661547;
export const SIDEREAL_YEAR_DAYS = 365.256363;
export const ORBIT_INCLINATION_DEG = 5.145;

export const PERIGEE_KM = 356500;
export const MEAN_DISTANCE_KM = 384400;
export const APOGEE_KM = 406700;

export const ELLIPSE_A_KM = (PERIGEE_KM + APOGEE_KM) / 2;
export const ELLIPSE_E_PHYS = (APOGEE_KM - PERIGEE_KM) / (APOGEE_KM + PERIGEE_KM);
export const REAL_ORBIT_E = 0.0549;
export const EXAGGERATED_VIS_E = 0.22;
export const LUNAR_DAY_HOURS = 24 + 50 / 60;
export const TIDAL_SUN_RATIO = 0.46;

export const EARTH_RADIUS_KM = 6371;
export const MOON_RADIUS_KM = 1737.4;
export const SUN_RADIUS_KM = 696340;
export const AU_KM = 149597870.7;

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function d2r(deg) {
  return deg * DEG2RAD;
}

export function r2d(rad) {
  return rad * RAD2DEG;
}

export function wrap360(deg) {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

export function wrap180(deg) {
  let a = wrap360(deg);
  if (a > 180) a -= 360;
  return a;
}

export function wrap24(hours) {
  const m = hours % 24;
  return m < 0 ? m + 24 : m;
}

export function formatHoursHM(hours) {
  const totalMin = Math.round(wrap24(hours) * 60) % 1440;
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function ageToElongation(ageDays) {
  return wrap360((ageDays / SYNODIC_MONTH_DAYS) * 360);
}

export function elongationToAge(elongationDeg) {
  return (wrap360(elongationDeg) / 360) * SYNODIC_MONTH_DAYS;
}

/**
 * Illuminated fraction of the lunar disc: k = (1 - cos(psi)) / 2
 */
export function computeIllumination(elongationDeg) {
  const psi = wrap360(elongationDeg);
  return (1 - Math.cos(d2r(psi))) / 2;
}

/**
 * Maps elongation psi in [0, 360) to traditional Thai lunar calendar phase.
 */
export function getThaiLunarPhase(elongationDeg) {
  const psi = wrap360(elongationDeg);
  const k = computeIllumination(psi);
  const ageDays = elongationToAge(psi);

  if (psi < 6 || psi >= 354) {
    return {
      id: 'new',
      nameTh: 'จันทร์ดับ (แรม 15 ค่ำ)',
      shortTh: 'จันทร์ดับ',
      nameEn: 'New Moon',
      waxing: false,
      kham: 15,
      waxingType: 'แรม',
      elongationDeg: psi,
      illumination: k,
      ageDays
    };
  }

  if (psi < 174) {
    const kham = clamp(Math.round((psi / 180) * 15), 1, 14);
    if (kham === 8) {
      return {
        id: 'first-quarter',
        nameTh: 'ขึ้น 8 ค่ำ (ครึ่งดวงข้างขึ้น)',
        shortTh: 'ขึ้น 8 ค่ำ',
        nameEn: 'First Quarter',
        waxing: true,
        kham,
        waxingType: 'ขึ้น',
        elongationDeg: psi,
        illumination: k,
        ageDays
      };
    }
    if (kham < 8) {
      return {
        id: 'waxing-crescent',
        nameTh: `ขึ้น ${kham} ค่ำ (เสี้ยวข้างขึ้น)`,
        shortTh: `ขึ้น ${kham} ค่ำ`,
        nameEn: 'Waxing Crescent',
        waxing: true,
        kham,
        waxingType: 'ขึ้น',
        elongationDeg: psi,
        illumination: k,
        ageDays
      };
    }
    return {
      id: 'waxing-gibbous',
      nameTh: `ขึ้น ${kham} ค่ำ (ค่อนดวงข้างขึ้น)`,
      shortTh: `ขึ้น ${kham} ค่ำ`,
      nameEn: 'Waxing Gibbous',
      waxing: true,
      kham,
      waxingType: 'ขึ้น',
      elongationDeg: psi,
      illumination: k,
      ageDays
    };
  }

  if (psi <= 186) {
    return {
      id: 'full',
      nameTh: 'จันทร์เพ็ญ (ขึ้น 15 ค่ำ)',
      shortTh: 'จันทร์เพ็ญ',
      nameEn: 'Full Moon',
      waxing: true,
      kham: 15,
      waxingType: 'ขึ้น',
      elongationDeg: psi,
      illumination: k,
      ageDays
    };
  }

  const kham = clamp(Math.round(((psi - 180) / 180) * 15), 1, 14);
  if (kham === 8) {
    return {
      id: 'last-quarter',
      nameTh: 'แรม 8 ค่ำ (ครึ่งดวงข้างแรม)',
      shortTh: 'แรม 8 ค่ำ',
      nameEn: 'Last Quarter',
      waxing: false,
      kham,
      waxingType: 'แรม',
      elongationDeg: psi,
      illumination: k,
      ageDays
    };
  }
  if (kham < 8) {
    return {
      id: 'waning-gibbous',
      nameTh: `แรม ${kham} ค่ำ (ค่อนดวงข้างแรม)`,
      shortTh: `แรม ${kham} ค่ำ`,
      nameEn: 'Waning Gibbous',
      waxing: false,
      kham,
      waxingType: 'แรม',
      elongationDeg: psi,
      illumination: k,
      ageDays
    };
  }
  return {
    id: 'waning-crescent',
    nameTh: `แรม ${kham} ค่ำ (เสี้ยวข้างแรม)`,
    shortTh: `แรม ${kham} ค่ำ`,
    nameEn: 'Waning Crescent',
    waxing: false,
    kham,
    waxingType: 'แรม',
    elongationDeg: psi,
    illumination: k,
    ageDays
  };
}

/**
 * 3D Eclipse Geometry Evaluator
 * Computes ecliptic latitude beta, angular diameters, shadow cones, and eclipse classification.
 */
export function evaluateEclipse({
  elongationDeg = 0,
  nodeAngleDeg = 0,
  inclinationDeg = ORBIT_INCLINATION_DEG,
  distanceKm = MEAN_DISTANCE_KM
} = {}) {
  const psi = wrap360(elongationDeg);
  const d = clamp(distanceKm, 320000, 440000);
  const inc = clamp(inclinationDeg, 0, 15);
  const nodeDiff = wrap180(psi - nodeAngleDeg);

  // Shortest angular separation from either ascending (0) or descending (180) node
  const nodeSepDeg = Math.min(Math.abs(nodeDiff), Math.abs(Math.abs(nodeDiff) - 180));

  const betaRad = Math.asin(clamp(Math.sin(d2r(inc)) * Math.sin(d2r(psi - nodeAngleDeg)), -1, 1));
  const eclipticLatDeg = r2d(betaRad);

  const sunAngDeg = r2d(Math.asin(SUN_RADIUS_KM / AU_KM));
  const moonAngDeg = r2d(Math.asin(MOON_RADIUS_KM / d));
  const angularRatio = moonAngDeg / sunAngDeg;

  const moonUmbraLenKm = (MOON_RADIUS_KM * (AU_KM - d)) / (SUN_RADIUS_KM - MOON_RADIUS_KM);
  const moonPenumbraKm = MOON_RADIUS_KM + d * ((SUN_RADIUS_KM + MOON_RADIUS_KM) / (AU_KM - d));

  const earthUmbraLenKm = (EARTH_RADIUS_KM * AU_KM) / (SUN_RADIUS_KM - EARTH_RADIUS_KM);
  const earthUmbraKm = Math.max(0, EARTH_RADIUS_KM * (1 - d / earthUmbraLenKm));
  const earthPenumbraKm = EARTH_RADIUS_KM + d * ((SUN_RADIUS_KM + EARTH_RADIUS_KM) / AU_KM);

  let kind = 'none';
  let nameTh = 'ไม่เกิดอุปราคา';
  let isSolar = false;
  let isLunar = false;
  let umbralMagnitude = 0;
  let yOffsetKm = d;

  const cosNew = Math.cos(d2r(wrap180(psi)));
  const cosFull = Math.cos(d2r(wrap180(psi - 180)));

  if (cosNew > 0.5) {
    const gammaSolar = Math.acos(clamp(Math.cos(betaRad) * Math.cos(d2r(wrap180(psi))), -1, 1));
    const yAxisKm = d * Math.sin(gammaSolar);
    yOffsetKm = yAxisKm;

    if (yAxisKm <= EARTH_RADIUS_KM) {
      const dSub = d - Math.sqrt(Math.max(0, EARTH_RADIUS_KM * EARTH_RADIUS_KM - yAxisKm * yAxisKm));
      isSolar = true;
      umbralMagnitude = angularRatio;
      if (dSub <= moonUmbraLenKm) {
        kind = 'solar-total';
        nameTh = 'สุริยุปราคาเต็มดวง';
      } else {
        kind = 'solar-annular';
        nameTh = 'สุริยุปราคาวงแหวน';
      }
    } else if (yAxisKm <= EARTH_RADIUS_KM + moonPenumbraKm) {
      isSolar = true;
      kind = 'solar-partial';
      nameTh = 'สุริยุปราคาบางส่วน';
      umbralMagnitude = (EARTH_RADIUS_KM + moonPenumbraKm - yAxisKm) / (2 * moonPenumbraKm);
    }
  } else if (cosFull > 0.5) {
    const gammaLunar = Math.acos(clamp(Math.cos(betaRad) * Math.cos(d2r(wrap180(psi - 180))), -1, 1));
    const yShadowKm = d * Math.sin(gammaLunar);
    yOffsetKm = yShadowKm;
    umbralMagnitude = (earthUmbraKm + MOON_RADIUS_KM - yShadowKm) / (2 * MOON_RADIUS_KM);

    if (yShadowKm + MOON_RADIUS_KM <= earthUmbraKm) {
      isLunar = true;
      kind = 'lunar-total';
      nameTh = 'จันทรุปราคาเต็มดวง';
    } else if (yShadowKm - MOON_RADIUS_KM <= earthUmbraKm) {
      isLunar = true;
      kind = 'lunar-partial';
      nameTh = 'จันทรุปราคาบางส่วน';
    } else if (yShadowKm - MOON_RADIUS_KM <= earthPenumbraKm) {
      isLunar = true;
      kind = 'lunar-penumbral';
      nameTh = 'จันทรุปราคาเงามัว';
    }
  }

  return {
    kind,
    isEclipse: kind !== 'none',
    isSolar,
    isLunar,
    nameTh,
    eclipticLatDeg,
    nodeSepDeg,
    sunAngDeg,
    moonAngDeg,
    angularRatio,
    umbralMagnitude,
    earthUmbraKm,
    earthPenumbraKm,
    moonUmbraLenKm,
    moonPenumbraKm,
    yOffsetKm
  };
}

/**
 * Converts equatorial (decDeg, hourAngleDeg) at observer latitude latDeg
 * into horizontal (altDeg, azDeg) where Azimuth: 0=N, 90=E, 180=S, 270=W.
 */
export function computeHorizontalCoords(latDeg, decDeg, hourAngleDeg) {
  const phi = d2r(clamp(latDeg, -89.9, 89.9));
  const dec = d2r(decDeg);
  const ha = d2r(hourAngleDeg);

  const sinLat = Math.sin(phi);
  const cosLat = Math.cos(phi);
  const sinDec = Math.sin(dec);
  const cosDec = Math.cos(dec);
  const sinH = Math.sin(ha);
  const cosH = Math.cos(ha);

  const east = -cosDec * sinH;
  const north = sinDec * cosLat - cosDec * sinLat * cosH;
  const up = sinDec * sinLat + cosDec * cosLat * cosH;

  const altDeg = r2d(Math.asin(clamp(up, -1, 1)));
  const azDeg = wrap360(r2d(Math.atan2(east, north)));

  return {
    altDeg,
    azDeg,
    aboveHorizon: altDeg >= 0,
    vec: { e: east, n: north, u: up }
  };
}

function dot3(a, b) {
  return a.e * b.e + a.n * b.n + a.u * b.u;
}

function cross3(a, b) {
  return {
    e: a.n * b.u - a.u * b.n,
    n: a.u * b.e - a.e * b.u,
    u: a.e * b.n - a.n * b.e
  };
}

function norm3(v) {
  const len = Math.hypot(v.e, v.n, v.u);
  if (len < 1e-9) return { e: 0, n: 0, u: 0, len: 0 };
  return { e: v.e / len, n: v.n / len, u: v.u / len, len };
}

/**
 * Computes observer sky coordinates for Sun & Moon, rise/transit/set times,
 * and exact 3D spherical Bright-Limb angle on the sky tangent plane.
 */
export function computeObserverSky({
  elongationDeg = 0,
  localTimeHours = 20,
  latitudeDeg = 15,
  eclipticLatDeg = 0
} = {}) {
  const psi = wrap360(elongationDeg);
  const lat = clamp(latitudeDeg, -60, 60);
  const lt = wrap24(localTimeHours);

  // Equatorial simplification: Sun on celestial equator (equinox reference)
  const sunHourAngleDeg = wrap180((lt - 12) * 15);
  const sunDecDeg = 0;
  const sun = computeHorizontalCoords(lat, sunDecDeg, sunHourAngleDeg);

  // Moon trails Sun eastward by elongation psi
  const moonHourAngleDeg = wrap180(sunHourAngleDeg - psi);
  const moonDecDeg = clamp(eclipticLatDeg, -10, 10);
  const moon = computeHorizontalCoords(lat, moonDecDeg, moonHourAngleDeg);

  // Rise / Transit / Set local solar times
  const transitHours = wrap24(12 + psi / 15);
  const cosH0 = clamp(-Math.tan(d2r(lat)) * Math.tan(d2r(moonDecDeg)), -1, 1);
  const h0Deg = r2d(Math.acos(cosH0));
  const riseHours = wrap24(transitHours - h0Deg / 15);
  const setHours = wrap24(transitHours + h0Deg / 15);

  // Exact Bright-Limb angle in Moon's local sky tangent frame (right, up)
  // Looking outward from observer toward Moon: right = normalize(uM x zenith)
  const uM = moon.vec;
  const uS = sun.vec;
  const zenith = { e: 0, n: 0, u: 1 };
  let right = norm3(cross3(uM, zenith));
  if (right.len < 1e-4) {
    // Near zenith fallback: use East as right
    right = { e: 1, n: 0, u: 0 };
  }
  const up = norm3(cross3(right, uM));

  // Project Sun direction relative to Moon onto local sky tangent plane
  const dSun = { e: uS.e - uM.e, n: uS.n - uM.n, u: uS.u - uM.u };
  const sRight = dot3(dSun, right);
  const sUp = dot3(dSun, up);

  let brightLimbAngleRad = 0;
  if (Math.hypot(sRight, sUp) > 1e-5) {
    brightLimbAngleRad = Math.atan2(sUp, sRight);
  } else {
    brightLimbAngleRad = psi <= 180 ? 0 : Math.PI;
  }

  return {
    latitudeDeg: lat,
    localTimeHours: lt,
    sunHourAngleDeg,
    moonHourAngleDeg,
    sun: {
      altDeg: sun.altDeg,
      azDeg: sun.azDeg,
      aboveHorizon: sun.aboveHorizon
    },
    moon: {
      altDeg: moon.altDeg,
      azDeg: moon.azDeg,
      aboveHorizon: moon.aboveHorizon
    },
    riseHours,
    transitHours,
    setHours,
    riseText: formatHoursHM(riseHours),
    transitText: formatHoursHM(transitHours),
    setText: formatHoursHM(setHours),
    brightLimbAngleRad,
    brightLimbAngleDeg: wrap360(r2d(brightLimbAngleRad))
  };
}

/**
 * Sidereal (27.32166 d) vs Synodic (29.53059 d) motion & Tidal Locking flag angle.
 */
export function computeSiderealSynodic(elapsedDays = 0, tidalLocked = true) {
  const days = Number.isFinite(elapsedDays) ? elapsedDays : 0;
  const siderealOrbitDeg = (days / SIDEREAL_MONTH_DAYS) * 360;
  const earthOrbitDeg = (days / SIDEREAL_YEAR_DAYS) * 360;
  const synodicElongationDeg = wrap360(siderealOrbitDeg - earthOrbitDeg);
  const siderealDegMod = wrap360(siderealOrbitDeg);
  const earthOrbitMod = wrap360(earthOrbitDeg);

  // Flag points toward Earth (+180 from outward radial vector) if tidally locked;
  // stays fixed in inertial space (pointing along -X toward 180 deg) if non-rotating.
  const flagWorldAngleDeg = tidalLocked ? wrap360(siderealOrbitDeg + 180) : 180;
  const flagRelativeToEarthDeg = wrap180(flagWorldAngleDeg - (siderealOrbitDeg + 180));

  const lagDays = SYNODIC_MONTH_DAYS - SIDEREAL_MONTH_DAYS;
  const lagAngleDeg = (lagDays / SIDEREAL_MONTH_DAYS) * 360;

  return {
    elapsedDays: days,
    siderealMonthDays: SIDEREAL_MONTH_DAYS,
    synodicMonthDays: SYNODIC_MONTH_DAYS,
    siderealOrbitDeg: siderealDegMod,
    earthOrbitDeg: earthOrbitMod,
    synodicElongationDeg,
    flagWorldAngleDeg,
    flagRelativeToEarthDeg,
    tidalLocked: Boolean(tidalLocked),
    lagDays,
    lagAngleDeg
  };
}

/**
 * Computes complete lunar state snapshot from app state.
 */
export function solveLunarState(state = {}) {
  const elongationDeg = wrap360(state.elongationDeg ?? 45);
  const localTimeHours = wrap24(state.localTimeHours ?? 19.5);
  const latitudeDeg = clamp(state.latitudeDeg ?? 15, -60, 60);
  const inclinationDeg = state.useTilt === false ? 0 : (state.inclinationDeg ?? ORBIT_INCLINATION_DEG);
  const nodeAngleDeg = wrap360(state.nodeAngleDeg ?? 0);
  const perigeeAngleDeg = wrap360(state.perigeeAngleDeg ?? 0);
  const orbitShape = state.orbitShape;
  const distanceKm = orbitShape
    ? computeKeplerDistanceKm(elongationDeg, perigeeAngleDeg, orbitShape)
    : clamp(state.distanceKm ?? MEAN_DISTANCE_KM, 320000, 440000);
  const tidalLocked = state.tidalLocked !== false;

  const phase = getThaiLunarPhase(elongationDeg);
  const eclipse = evaluateEclipse({
    elongationDeg,
    nodeAngleDeg,
    inclinationDeg,
    distanceKm
  });
  const sky = computeObserverSky({
    elongationDeg,
    localTimeHours,
    latitudeDeg,
    eclipticLatDeg: eclipse.eclipticLatDeg
  });

  // For sidereal comparison, elapsedDays derives directly from current synodic age
  const elapsedDays = Number.isFinite(state.elapsedDays) ? state.elapsedDays : phase.ageDays;
  const sidereal = computeSiderealSynodic(elapsedDays, tidalLocked);
  const keplerSpeedFactor = computeKeplerAngularSpeedFactor(distanceKm);
  const tides = computeTidalState({ elongationDeg, localTimeHours, distanceKm });

  return {
    elongationDeg,
    localTimeHours,
    latitudeDeg,
    inclinationDeg,
    nodeAngleDeg,
    perigeeAngleDeg,
    orbitShape: orbitShape || 'custom',
    distanceKm,
    keplerSpeedFactor,
    tides,
    phase,
    eclipse,
    sky,
    sidereal
  };
}

/**
 * Generates sample points across one full synodic month [0 .. 29.53059 d] for charts.
 */
export function computeMonthlyCurve({
  nodeAngleDeg = 0,
  inclinationDeg = ORBIT_INCLINATION_DEG,
  distanceKm = MEAN_DISTANCE_KM,
  samples = 120
} = {}) {
  const count = Math.max(24, Math.floor(samples));
  const points = [];
  for (let i = 0; i <= count; i += 1) {
    const ageDays = (i / count) * SYNODIC_MONTH_DAYS;
    const elongationDeg = ageToElongation(ageDays);
    const illuminationPct = computeIllumination(elongationDeg) * 100;
    const eclipse = evaluateEclipse({
      elongationDeg,
      nodeAngleDeg,
      inclinationDeg,
      distanceKm
    });
    points.push({
      ageDays,
      elongationDeg,
      illuminationPct,
      eclipticLatDeg: eclipse.eclipticLatDeg,
      eclipseKind: eclipse.kind,
      isEclipse: eclipse.isEclipse
    });
  }
  return points;
}

/**
 * Computes sample points for the Sun or Moon diurnal path across the sky dome.
 */
export function computeDiurnalArcPoints(latDeg, decDeg, stepDeg = 5) {
  const pts = [];
  for (let ha = -180; ha <= 180; ha += stepDeg) {
    const h = computeHorizontalCoords(latDeg, decDeg, ha);
    pts.push({
      haDeg: ha,
      altDeg: h.altDeg,
      azDeg: h.azDeg,
      aboveHorizon: h.aboveHorizon
    });
  }
  return pts;
}

/**
 * Exact spherical half-ellipse lunar terminator polygon in canonical North-Up frame.
 * Coordinates: +x right, +y down, North pole (0, -R), South pole (0, +R).
 * Waxing (0 < psi < 180): lit RIGHT (+x).
 * Waning (180 < psi < 360): lit LEFT (-x).
 */
export function computeTerminatorPoints(elongationDeg, radius = 1, steps = 48) {
  const psi = wrap360(elongationDeg);
  const n = Math.max(16, Math.floor(steps));
  const cosPsi = Math.cos(d2r(psi));

  if (psi < 0.05 || psi > 359.95) {
    return { mode: 'dark', litSide: 'none', terminatorEqX: 0, points: [] };
  }

  if (Math.abs(psi - 180) < 0.05) {
    const pts = [];
    for (let i = 0; i < n * 2; i += 1) {
      const a = (i / (n * 2)) * Math.PI * 2;
      pts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
    }
    return { mode: 'full', litSide: 'both', terminatorEqX: 0, points: pts };
  }

  const isWaxing = psi < 180;
  const sideSign = isWaxing ? 1 : -1;
  const terminatorEqX = sideSign * radius * cosPsi;
  const points = [];

  // Outer bright semicircle from North (+pi/2) -> Equator (0) -> South (-pi/2)
  for (let i = 0; i <= n; i += 1) {
    const theta = Math.PI / 2 - (i / n) * Math.PI;
    points.push({
      x: sideSign * radius * Math.cos(theta),
      y: -radius * Math.sin(theta)
    });
  }

  // Elliptical terminator returning from South (-pi/2) -> Equator (0) -> North (+pi/2)
  for (let i = 1; i < n; i += 1) {
    const theta = -Math.PI / 2 + (i / n) * Math.PI;
    points.push({
      x: sideSign * radius * cosPsi * Math.cos(theta),
      y: -radius * Math.sin(theta)
    });
  }

  return {
    mode: 'phase',
    litSide: isWaxing ? 'right' : 'left',
    terminatorEqX,
    points
  };
}

/**
 * Exact spherical half-ellipse lunar shadow mask polygon in canonical North-Up frame.
 * Complementary to `computeTerminatorPoints`: Area(shadowMask) ≈ (1 - k) * pi * R^2.
 * Waxing (0 < psi < 180): lit RIGHT (+x), dark LEFT (-x).
 * Waning (180 < psi < 360): lit LEFT (-x), dark RIGHT (+x).
 */
export function computeShadowMaskPoints(elongationDeg, radius = 1, steps = 64) {
  const psi = wrap360(elongationDeg);
  const n = Math.max(16, Math.floor(steps));
  const cosPsi = Math.cos(d2r(psi));

  if (psi < 0.05 || psi > 359.95) {
    return { mode: 'full-dark', darkSide: 'both', terminatorEqX: 0, points: [] };
  }

  if (Math.abs(psi - 180) < 0.05) {
    return { mode: 'none', darkSide: 'none', terminatorEqX: 0, points: [] };
  }

  const isWaxing = psi < 180;
  const darkSign = isWaxing ? -1 : 1;
  const litSign = -darkSign;
  const terminatorEqX = litSign * radius * cosPsi;
  const points = [];

  // Outer dark semicircle from North (+pi/2) -> dark limb (0) -> South (-pi/2)
  for (let i = 0; i <= n; i += 1) {
    const theta = Math.PI / 2 - (i / n) * Math.PI;
    points.push({
      x: darkSign * radius * Math.cos(theta),
      y: -radius * Math.sin(theta)
    });
  }

  // Elliptical terminator returning from South (-pi/2) -> Equator (0) -> North (+pi/2)
  for (let i = 1; i < n; i += 1) {
    const theta = -Math.PI / 2 + (i / n) * Math.PI;
    points.push({
      x: litSign * radius * cosPsi * Math.cos(theta),
      y: -radius * Math.sin(theta)
    });
  }

  return {
    mode: 'shadow',
    darkSide: isWaxing ? 'left' : 'right',
    terminatorEqX,
    points
  };
}

/**
 * Returns visual eccentricity used for drawing the Moon's orbit.
 */
export function getVisualEccentricity(orbitShape = 'exaggerated') {
  if (!orbitShape || orbitShape === 'circle' || orbitShape === 'custom') return 0;
  if (orbitShape === 'real') return REAL_ORBIT_E;
  return EXAGGERATED_VIS_E;
}

/**
 * Exact Keplerian radial distance with Earth at focus.
 * Yields exact PERIGEE_KM (356,500) at nu=0 and APOGEE_KM (406,700) at nu=180 deg.
 */
export function computeKeplerDistanceKm(elongationDeg, perigeeAngleDeg = 0, orbitShape = 'exaggerated') {
  if (orbitShape === 'circle') return MEAN_DISTANCE_KM;
  const nu = d2r(wrap360(elongationDeg - perigeeAngleDeg));
  return (ELLIPSE_A_KM * (1 - ELLIPSE_E_PHYS * ELLIPSE_E_PHYS)) / (1 + ELLIPSE_E_PHYS * Math.cos(nu));
}

/**
 * Kepler's 2nd Law relative angular velocity factor (faster near Perigee, slower near Apogee).
 */
export function computeKeplerAngularSpeedFactor(distanceKm = MEAN_DISTANCE_KM) {
  const d = clamp(distanceKm, 320000, 440000);
  return Math.pow(MEAN_DISTANCE_KM / d, 2);
}

/**
 * Computes any 3D point on the tilted Keplerian elliptical orbit (Earth at focus 0,0,0).
 */
export function computeOrbitPoint3D(psiDeg, nodeAngleDeg, visualTiltRad, orbitR, {
  perigeeAngleDeg = 0,
  visualEccentricity = 0
} = {}) {
  const nodeRad = d2r(wrap360(nodeAngleDeg));
  const psi = wrap360(psiDeg);
  const relNode = d2r(psi) - nodeRad;

  const uNode = { x: Math.cos(nodeRad), y: 0, z: -Math.sin(nodeRad) };
  const vNode = { x: -Math.sin(nodeRad), y: 0, z: -Math.cos(nodeRad) };
  const cT = Math.cos(visualTiltRad);
  const sT = Math.sin(visualTiltRad);

  const e = clamp(visualEccentricity, 0, 0.45);
  const nu = d2r(wrap360(psi - perigeeAngleDeg));
  const rScale = e > 0 ? (1 - e * e) / (1 + e * Math.cos(nu)) : 1;
  const rEff = orbitR * rScale;

  const cR = Math.cos(relNode);
  const sR = Math.sin(relNode);
  return {
    x: rEff * (cR * uNode.x + sR * cT * vNode.x),
    y: rEff * (sR * sT),
    z: rEff * (cR * uNode.z + sR * cT * vNode.z),
    rScale,
    rEff
  };
}

/**
 * Exact 3D orbital Moon position & orthonormal basis with CCW ecliptic azimuth.
 * Fixes vNode orientation so uNode -> vNode is exact +90 deg CCW in XZ plane.
 * Supports optional Keplerian eccentricity (default 0 for backward compatibility).
 */
export function computeOrbitMoonPos3D(elongationDeg, nodeAngleDeg, visualTiltRad, orbitR, opts = {}) {
  const nodeRad = d2r(wrap360(nodeAngleDeg));
  const uNode = { x: Math.cos(nodeRad), y: 0, z: -Math.sin(nodeRad) };
  const vNode = { x: -Math.sin(nodeRad), y: 0, z: -Math.cos(nodeRad) };
  const cT = Math.cos(visualTiltRad);
  const sT = Math.sin(visualTiltRad);

  const orbitNormal = {
    x: -sT * vNode.x,
    y: cT,
    z: -sT * vNode.z
  };

  const pt = computeOrbitPoint3D(elongationDeg, nodeAngleDeg, visualTiltRad, orbitR, opts);
  const moonPos = { x: pt.x, y: pt.y, z: pt.z };

  let eclipticAzRad = Math.atan2(-moonPos.z, moonPos.x);
  if (eclipticAzRad < 0) eclipticAzRad += Math.PI * 2;

  return { moonPos, uNode, vNode, orbitNormal, eclipticAzRad, rScale: pt.rScale, rEff: pt.rEff };
}

/**
 * Computes P2 harmonic tidal forces, Spring/King/Neap classification,
 * and observer's local tide height/status.
 */
export function computeTidalState({
  elongationDeg = 0,
  localTimeHours = 12,
  distanceKm = MEAN_DISTANCE_KM
} = {}) {
  const d = clamp(distanceKm, 320000, 440000);
  const fMoon = Math.pow(MEAN_DISTANCE_KM / d, 3);
  const fSun = TIDAL_SUN_RATIO;
  const psi = wrap360(elongationDeg);
  const psiRad = d2r(psi);

  const cx = fMoon * Math.cos(2 * psiRad) + fSun;
  const sy = fMoon * Math.sin(2 * psiRad);
  const amplitudeRel = Math.hypot(cx, sy);
  const peakAngleDeg = wrap180(r2d(Math.atan2(sy, cx)) / 2);

  const scaleMeters = 0.96;
  const amplitudeMeters = amplitudeRel * scaleMeters;

  const obsRad = d2r(wrap360((localTimeHours - 12) * 15));
  const observerHeightRel = fMoon * Math.cos(2 * (obsRad - psiRad)) + fSun * Math.cos(2 * obsRad);
  const observerHeightMeters = observerHeightRel * scaleMeters;
  const dhDtheta = -2 * fMoon * Math.sin(2 * (obsRad - psiRad)) - 2 * fSun * Math.sin(2 * obsRad);
  const norm = amplitudeRel > 1e-6 ? observerHeightRel / amplitudeRel : 0;

  let statusId = 'falling';
  let statusTh = 'น้ำกำลังลง';
  if (norm >= 0.72) {
    statusId = 'high';
    statusTh = 'น้ำขึ้นสูงสุด';
  } else if (norm <= -0.72) {
    statusId = 'low';
    statusTh = 'น้ำลงต่ำสุด';
  } else if (dhDtheta > 0) {
    statusId = 'rising';
    statusTh = 'น้ำกำลังขึ้น';
  }

  const alignSin = Math.abs(Math.sin(psiRad));
  const isPerigee = d <= 368000;
  let tideType = 'moderate';
  let tideTypeTh = 'น้ำปานกลาง';
  if (alignSin <= 0.34) {
    tideType = isPerigee ? 'king' : 'spring';
    tideTypeTh = isPerigee ? 'น้ำเกิดสูงสุด (King Tide)' : 'น้ำเกิด (Spring Tide)';
  } else if (alignSin >= 0.92) {
    tideType = 'neap';
    tideTypeTh = 'น้ำตาย (Neap Tide)';
  }

  return {
    fMoon,
    fSun,
    amplitudeRel,
    amplitudeMeters,
    peakAngleDeg,
    observerHeightRel,
    observerHeightMeters,
    statusId,
    statusTh,
    tideType,
    tideTypeTh,
    nextHighPeriodText: '12 ชม. 25 นาที',
    isPerigee
  };
}

/**
 * Generates daily tide curve across 1 lunar day (24h 50m = 24.8333 hr).
 */
export function computeDailyTideCurve({
  elongationDeg = 0,
  localTimeHours = 0,
  distanceKm = MEAN_DISTANCE_KM,
  samples = 96
} = {}) {
  const count = Math.max(48, Math.floor(samples));
  const d = clamp(distanceKm, 320000, 440000);
  const fMoon = Math.pow(MEAN_DISTANCE_KM / d, 3);
  const fSun = TIDAL_SUN_RATIO;
  const scaleMeters = 0.96;
  const springEnvMeters = (1 + fSun) * scaleMeters;
  const neapEnvMeters = Math.max(0.2, (1 - fSun) * scaleMeters);
  const moonDriftDegPerHr = 360 / (SYNODIC_MONTH_DAYS * 24);

  const pts = [];
  for (let i = 0; i <= count; i += 1) {
    const hour = (i / count) * LUNAR_DAY_HOURS;
    const psiAtT = wrap360(elongationDeg + (hour - localTimeHours) * moonDriftDegPerHr);
    const obsRad = d2r(wrap360((hour - 12) * 15));
    const psiRad = d2r(psiAtT);
    const heightRel = fMoon * Math.cos(2 * (obsRad - psiRad)) + fSun * Math.cos(2 * obsRad);
    pts.push({
      hour,
      heightMeters: heightRel * scaleMeters,
      springEnvMeters,
      neapEnvMeters
    });
  }
  return pts;
}

/**
 * Pure continuous 360° ocean tidal bulge radius around Earth's equator.
 * Always wraps strictly outside Earth's surface (>= 1.035 * earthR) even at low tide.
 */
export function computeTidalBulgeRadius(thetaRad, elongationDeg, distanceKm, earthR) {
  const d = clamp(distanceKm, 320000, 440000);
  const fMoon = Math.pow(MEAN_DISTANCE_KM / d, 3);
  const fSun = TIDAL_SUN_RATIO;
  const psiRad = d2r(wrap360(elongationDeg));
  const cx = fMoon * Math.cos(2 * psiRad) + fSun;
  const sy = fMoon * Math.sin(2 * psiRad);
  const amplitudeRel = Math.hypot(cx, sy);

  const h = fMoon * Math.cos(2 * (thetaRad - psiRad)) + fSun * Math.cos(2 * thetaRad);
  const excess = Math.max(0, h + amplitudeRel);
  const maxPossibleSpan = 2 * (1.26 + fSun);
  const maxBulgePx = earthR * 0.52;
  return earthR * 1.035 + maxBulgePx * (excess / maxPossibleSpan);
}

/**
 * Exact unit vector for the Tidal Locking observation flag mounted on the Moon.
 * When tidalLocked=true: always points dead-center toward Earth (0 deg deviation).
 * When tidalLocked=false: fixed inertial direction (-1, 0, 0).
 */
export function computeTidalFlagVector(moonPos, earthPos = { x: 0, y: 0, z: 0 }, tidalLocked = true) {
  if (!tidalLocked) {
    return { x: -1, y: 0, z: 0 };
  }
  const dx = earthPos.x - moonPos.x;
  const dy = earthPos.y - moonPos.y;
  const dz = earthPos.z - moonPos.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-9) return { x: -1, y: 0, z: 0 };
  return { x: dx / len, y: dy / len, z: dz / len };
}

/**
 * Physically consistent visual length for Moon's Umbra and Penumbra cones.
 * Total crossover occurs near dCross = moonUmbraLenKm + EARTH_RADIUS_KM (~379,600 km).
 * - Perigee side (d <= dCross): umbra reaches past Earth's front surface -> Total.
 * - Apogee side (d > dCross): umbra ends strictly BEFORE Earth's surface -> Annular.
 */
export function computeMoonUmbraVisualLength(distanceKm, orbitR, earthR) {
  const d = clamp(distanceKm, 320000, 440000);
  const moonUmbraLenKm = (MOON_RADIUS_KM * (AU_KM - d)) / (SUN_RADIUS_KM - MOON_RADIUS_KM);
  const dCross = moonUmbraLenKm + EARTH_RADIUS_KM;
  const earthSurfaceDist = Math.max(earthR * 1.2, orbitR - earthR);

  let umbraLen;
  if (d <= dCross) {
    const t = clamp((dCross - d) / Math.max(1, dCross - PERIGEE_KM), 0, 1);
    umbraLen = earthSurfaceDist + earthR * (0.08 + 0.52 * t);
  } else {
    const t = clamp((d - dCross) / Math.max(1, APOGEE_KM - dCross), 0, 1);
    umbraLen = earthSurfaceDist * (1 - 0.28 * t);
  }

  const penumbraLen = Math.min(orbitR * 1.15, Math.max(umbraLen * 1.08, earthSurfaceDist * 0.92));
  return {
    umbraLen,
    penumbraLen,
    earthSurfaceDist,
    reachesEarthSurface: umbraLen >= earthSurfaceDist,
    moonUmbraLenKm,
    dCross
  };
}

/**
 * Phase-invariant wrapper for Moon shadow cone length across 0°..360°.
 * Depends ONLY on Earth-Moon distanceKm against a fixed mean-orbit scale (baseOrbitR)
 * so the shadow cone never jumps abruptly at psi = 90° or 270°.
 */
export function computeMoonShadowConeAtPhase(distanceKm, _elongationDeg, baseOrbitR, earthR) {
  return computeMoonUmbraVisualLength(distanceKm, baseOrbitR, earthR);
}

/**
 * Exact 3D P2 equilibrium tidal ellipsoid semi-axes (a >= b >= c >= 1.035 * earthR).
 * - Spring / King Tide (psi = 0° or 180°): hMid === hPole -> b === c < a (Prolate Spheroid).
 * - Neap Tide (psi = 90° or 270°) & intermediate angles: a > b > c (Triaxial Ellipsoid).
 */
export function computeTidalEllipsoidAxes(elongationDeg, distanceKm, earthR) {
  const d = clamp(distanceKm, 320000, 440000);
  const fMoon = Math.pow(MEAN_DISTANCE_KM / d, 3);
  const fSun = TIDAL_SUN_RATIO;
  const psiRad = d2r(wrap360(elongationDeg));

  const cx = fMoon * Math.cos(2 * psiRad) + fSun;
  const sy = fMoon * Math.sin(2 * psiRad);
  const amplitudeRel = Math.hypot(cx, sy);
  const peakAngleDeg = wrap180(r2d(Math.atan2(sy, cx)) / 2);

  // Exact zero-sum 3D P2 principal tidal potentials (hMax + hMid + hPole === 0)
  const hMax = 0.25 * (fMoon + fSun) + 0.75 * amplitudeRel;
  const hMid = 0.25 * (fMoon + fSun) - 0.75 * amplitudeRel;
  const hPole = -0.5 * (fMoon + fSun);

  const maxSpan = 2.58;
  const maxBulgePx = earthR * 0.56;
  const baseR = earthR * 1.035;

  const a = baseR + maxBulgePx * Math.max(0, (hMax - hPole) / maxSpan);
  const b = baseR + maxBulgePx * Math.max(0, (hMid - hPole) / maxSpan);
  const c = baseR;

  return {
    a,
    b,
    c,
    peakAngleDeg,
    isProlate: Math.abs(b - c) < 1e-4 * earthR,
    hMax,
    hMid,
    hPole
  };
}

/**
 * Exact 1:1 astronomical proportions for Earth-Moon orbit (30.17 Earth diameters).
 */
export function computeTrueScaleGeometry(orbitR) {
  const earthR = orbitR * (EARTH_RADIUS_KM / MEAN_DISTANCE_KM);
  const moonR = earthR * (MOON_RADIUS_KM / EARTH_RADIUS_KM);
  const earthDiametersPerOrbit = MEAN_DISTANCE_KM / (2 * EARTH_RADIUS_KM);
  const moonToEarthRatio = MOON_RADIUS_KM / EARTH_RADIUS_KM;
  return {
    orbitR,
    earthR,
    moonR,
    earthDiametersPerOrbit,
    moonToEarthRatio,
    eccentricity: REAL_ORBIT_E,
    inclinationDeg: ORBIT_INCLINATION_DEG
  };
}

/**
 * Physically proportioned visual length and cross-section radii for Earth's
 * tapered Umbra cone (apex at 3.4 * orbitR, real ratio ~3.6x lunar orbit)
 * and diverging Penumbra cone.
 */
export function computeEarthUmbraVisualLength(orbitR, earthR) {
  const umbraLen = orbitR * 3.4;
  const penumbraLen = orbitR * 3.4;
  const penumbraEndR = earthR * 2.65;
  const umbraRadiusAtOrbit = Math.max(2, earthR * (1 - orbitR / umbraLen));
  const penumbraRadiusAtOrbit = earthR + (orbitR / penumbraLen) * (penumbraEndR - earthR);
  return {
    umbraLen,
    penumbraLen,
    penumbraEndR,
    umbraRadiusAtOrbit,
    penumbraRadiusAtOrbit
  };
}

/**
 * Pure default layer visibility helper — hides advanced node/apsides overlays
 * on narrow portrait mobile viewports (<= 640px) so the orbit stays clean.
 */
export function getDefaultLayerVisibility(viewportWidth = 1280, viewportHeight = 800) {
  const w = Number(viewportWidth) || 1280;
  const h = Number(viewportHeight) || 800;
  const isNarrowPortrait = w <= 640 && h >= w;
  return {
    nodePlane: !isNarrowPortrait
  };
}
