/**
 * Lunar Phases & Eclipses — Interactive Checklist Missions & Standard Problems
 * Strict hygiene: every plainTitle is free of raw `$` or `\text{}` LaTeX leaks.
 */

import { PERIGEE_KM, APOGEE_KM, MEAN_DISTANCE_KM } from './lunar-engine.js?v=66';

export const GLOSSARY_TERMS = {
  SynodicMonth: {
    titleTh: 'Synodic Month — เดือนจันทรคติ (29.53 วัน)',
    bodyTh: 'ช่วงเวลาที่ดวงจันทร์กลับมาอยู่ตำแหน่งดิถีเดิมเทียบกับดวงอาทิตย์ เช่น จากจันทร์เพ็ญถึงจันทร์เพ็ญถัดไป ใช้กำหนดปฏิทินข้างขึ้น–ข้างแรม'
  },
  SiderealMonth: {
    titleTh: 'Sidereal Month — เดือนดาราคติ (27.32 วัน)',
    bodyTh: 'คาบเวลาจริงที่ดวงจันทร์โคจรรอบโลกครบ 360° เทียบกับดาวฤกษ์พื้นหลัง สั้นกว่าเดือนจันทรคติราว 2.21 วันเพราะโลกโคจรรอบดวงอาทิตย์ไปพร้อมกัน'
  },
  Elongation: {
    titleTh: 'Elongation (ψ) — มุมห่างเชิงมุม',
    bodyTh: 'มุมระหว่างดวงจันทร์กับดวงอาทิตย์เมื่อมองจากโลก (0° = จันทร์ดับ, 90° = ขึ้น 8 ค่ำ, 180° = จันทร์เพ็ญ, 270° = แรม 8 ค่ำ) กำหนดสัดส่วนสว่าง k ≈ (1 − cos ψ)/2 (แม่นยำสูงเนื่องจาก ระยะโลก–ดวงจันทร์ ≪ 1 AU)'
  },
  LineOfNodes: {
    titleTh: 'Line of Nodes — แนวโหนดขึ้น–ลง',
    bodyTh: 'เส้นตรงที่เกิดจากการตัดกันระหว่างระนาบวงโคจรดวงจันทร์ (เอียง 5.145°) กับระนาบสุริยวิถี อุปราคาจะเกิดเฉพาะเมื่อจันทร์ดับหรือเพ็ญใกล้แนวนี้'
  },
  UmbraPenumbra: {
    titleTh: 'Umbra / Penumbra — เงามืดและเงามัว',
    bodyTh: 'Umbra คือกรวยเงาที่แสงอาทิตย์ถูกบดบังทั้งหมด ทำให้เกิดอุปราคาเต็มดวง ส่วน Penumbra คือบริเวณที่แสงถูกบังบางส่วน ทำให้เกิดอุปราคาบางส่วนหรือเงามัว'
  },
  Saros: {
    titleTh: 'Saros — วัฏจักรซารอส',
    bodyTh: 'วัฏจักรการเกิดอุปราคาที่คล้ายคลึงกันซ้ำทุกประมาณ 18 ปี 11 วัน 8 ชั่วโมง (6,585.3 วัน) จากการประสานกันของเดือนจันทรคติ เดือนดราโคนิก และเดือนอะนอมาลิสติก'
  }
};

export function canUnlockMissionSolve({ attempts = 0, hintViewed = false } = {}) {
  return Number(attempts) >= 1 || Boolean(hintViewed);
}

export const LUNAR_MISSIONS = [
  {
    id: 'mission-first-quarter',
    level: 1,
    plainTitle: 'ระดับ 1: ตั้งดิถีขึ้น 8 ค่ำ ให้ผ่านเมอริเดียน 18:00 น.',
    desc: 'ปรับมุมห่าง ψ เข้าใกล้ 90° (สว่าง 50% ข้างขึ้น) และตั้งเวลาท้องถิ่นให้ดวงจันทร์อยู่ใกล้เมอริเดียนทิศใต้/เหนือ',
    hintTh: 'เลื่อนมุมห่าง ψ ไปที่ 90° และตั้งเวลาท้องถิ่นเป็น 18:00 น.',
    solveExplanationTh: 'ขึ้น 8 ค่ำเกิดที่ ψ = 90° (สว่าง k = 50%) และดวงจันทร์จะผ่านจุดสูงสุดเมอริเดียนเวลาประมาณ 18:00 น.',
    solvePatch: { elongationDeg: 90, localTimeHours: 18, useTilt: true, nodeAngleDeg: 60, distanceKm: MEAN_DISTANCE_KM },
    presetState: { elongationDeg: 45, localTimeHours: 19.5, useTilt: true, nodeAngleDeg: 60, distanceKm: MEAN_DISTANCE_KM },
    evaluate(state, solved) {
      const psiOk = Math.abs(solved.elongationDeg - 90) <= 6;
      const kOk = Math.abs(solved.phase.illumination * 100 - 50) <= 5;
      const timeOk = Math.abs(solved.sky.moonHourAngleDeg) <= 18;
      const checks = [
        { label: 'มุมห่าง ψ ≈ 90° (ขึ้น 8 ค่ำ)', met: psiOk, detail: `${solved.elongationDeg.toFixed(0)}°` },
        { label: 'สัดส่วนสว่าง k ≈ 50%', met: kOk, detail: `${(solved.phase.illumination * 100).toFixed(0)}%` },
        { label: 'ดวงจันทร์ผ่านเมอริเดียน (~18:00)', met: timeOk, detail: `${solved.sky.moonHourAngleDeg.toFixed(0)}°` }
      ];
      return { passed: checks.every((c) => c.met), checks };
    }
  },
  {
    id: 'mission-solar-total',
    level: 2,
    plainTitle: 'ระดับ 2: สร้างสุริยุปราคาเต็มดวง (ใกล้โลกที่สุด)',
    desc: 'จัดดวงจันทร์ให้อยู่ตรงจันทร์ดับ (ψ ≈ 0°) บนแนวโหนด (β ≈ 0°) และปรับระยะห่างใกล้ Perigee เพื่อให้เงามืดแตะผิวโลก',
    hintTh: 'ตั้ง ψ = 0°, มุมแนวโหนด Ω = 0° และกดปุ่มใกล้สุด (Perigee)',
    solveExplanationTh: 'เมื่อจันทร์ดับตรงแนวโหนดที่ระยะใกล้โลกสุด (Perigee) ปลายกรวยเงามืดยาวถึงผิวโลกและขนาดปรากฏดวงจันทร์ใหญ่กว่าดวงอาทิตย์ จึงเกิดสุริยุปราคาเต็มดวง',
    solvePatch: { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, perigeeAngleDeg: 0, orbitShape: 'exaggerated', distanceKm: PERIGEE_KM, enableNodePlane: true },
    presetState: { elongationDeg: 18, localTimeHours: 12, useTilt: true, nodeAngleDeg: 35, perigeeAngleDeg: 0, orbitShape: 'exaggerated', distanceKm: MEAN_DISTANCE_KM, enableNodePlane: true },
    evaluate(state, solved) {
      const newOk = solved.elongationDeg <= 4 || solved.elongationDeg >= 356;
      const nodeOk = Math.abs(solved.eclipse.eclipticLatDeg) <= 0.5;
      const distOk = solved.distanceKm <= 368000;
      const kindOk = solved.eclipse.kind === 'solar-total';
      const checks = [
        { label: 'จันทร์ดับ (ψ ≈ 0°)', met: newOk, detail: `${solved.elongationDeg.toFixed(1)}°` },
        { label: 'ใกล้แนวโหนด (|β| ≤ 0.5°)', met: nodeOk, detail: `${solved.eclipse.eclipticLatDeg.toFixed(2)}°` },
        { label: 'ระยะใกล้โลก (Perigee ≤ 368,000 km)', met: distOk, detail: `${Math.round(solved.distanceKm).toLocaleString('en-US')} km` },
        { label: 'เกิดสุริยุปราคาเต็มดวง', met: kindOk, detail: solved.eclipse.nameTh }
      ];
      return { passed: checks.every((c) => c.met), checks };
    }
  },
  {
    id: 'mission-solar-annular',
    level: 3,
    plainTitle: 'ระดับ 3: เปรียบเทียบสุริยุปราคาวงแหวน (ไกลโลกที่สุด)',
    desc: 'คงตำแหน่งจันทร์ดับและแนวโหนดไว้ แต่เลื่อนระยะดวงจันทร์ไปใกล้ Apogee (406,700 km) เพื่อสังเกตวงแหวนไฟ',
    hintTh: 'คง ψ = 0° และ Ω = 0° แล้วกดปุ่มไกลสุด (Apogee) หรือเลื่อนระยะห่าง > 390,000 km',
    solveExplanationTh: 'ที่ระยะไกลโลกสุด (Apogee) ขนาดปรากฏดวงจันทร์เล็กกว่าดวงอาทิตย์และปลายกรวยเงามืดสั้นกว่าผิวโลก จึงเห็นขอบดวงอาทิตย์เป็นวงแหวน',
    solvePatch: { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, perigeeAngleDeg: 180, orbitShape: 'exaggerated', distanceKm: APOGEE_KM, enableNodePlane: true },
    presetState: { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, perigeeAngleDeg: 0, orbitShape: 'exaggerated', distanceKm: PERIGEE_KM, enableNodePlane: true },
    evaluate(state, solved) {
      const distOk = solved.distanceKm >= 390000;
      const ratioOk = solved.eclipse.angularRatio < 1;
      const kindOk = solved.eclipse.kind === 'solar-annular';
      const checks = [
        { label: 'ระยะไกลโลก (≥ 390,000 km)', met: distOk, detail: `${Math.round(solved.distanceKm).toLocaleString('en-US')} km` },
        { label: 'ขนาดปรากฏเล็กกว่าดวงอาทิตย์', met: ratioOk, detail: `อัตราส่วน ${solved.eclipse.angularRatio.toFixed(3)}` },
        { label: 'เกิดสุริยุปราคาวงแหวน', met: kindOk, detail: solved.eclipse.nameTh }
      ];
      return { passed: checks.every((c) => c.met), checks };
    }
  },
  {
    id: 'mission-lunar-total',
    level: 4,
    plainTitle: 'ระดับ 4: สร้างจันทรุปราคาเต็มดวง (พระจันทร์สีแดงอิฐ)',
    desc: 'จัดตำแหน่งจันทร์เพ็ญ (ψ ≈ 180°) ให้ตรงแนวโหนด (Ω ≈ 0° หรือ 180°) เพื่อพาดวงจันทร์เข้าไปในกรวยเงามืดของโลกทั้งดวง',
    hintTh: 'ตั้ง ψ = 180° และเลื่อนมุมแนวโหนด Ω ไปที่ 0° หรือ 180°',
    solveExplanationTh: 'ในวันจันทร์เพ็ญใกล้แนวโหนด ดวงจันทร์โคจรเข้าสู่กรวยเงามืดของโลกทั้งหมด และแสงสีแดงที่หักเหผ่านบรรยากาศโลกทำให้เห็นเป็นสีแดงอิฐ',
    solvePatch: { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 0, distanceKm: MEAN_DISTANCE_KM, enableNodePlane: true },
    presetState: { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 75, distanceKm: MEAN_DISTANCE_KM, enableNodePlane: true },
    evaluate(state, solved) {
      const fullOk = Math.abs(solved.elongationDeg - 180) <= 3;
      const latOk = Math.abs(solved.eclipse.eclipticLatDeg) <= 0.45;
      const kindOk = solved.eclipse.kind === 'lunar-total';
      const checks = [
        { label: 'จันทร์เพ็ญ (ψ ≈ 180°)', met: fullOk, detail: `${solved.elongationDeg.toFixed(1)}°` },
        { label: 'อยู่ในกรวยเงามืด (|β| ≤ 0.45°)', met: latOk, detail: `${solved.eclipse.eclipticLatDeg.toFixed(2)}°` },
        { label: 'เกิดจันทรุปราคาเต็มดวง', met: kindOk, detail: solved.eclipse.nameTh }
      ];
      return { passed: checks.every((c) => c.met), checks };
    }
  },
  {
    id: 'mission-king-tide',
    level: 5,
    plainTitle: 'ระดับ 5: สำรวจน้ำเกิดสูงสุดใกล้โลก (King Tide)',
    desc: 'เปิดสวิตช์น้ำขึ้น–น้ำลง เลื่อนดวงจันทร์มาตรงแนวเดียวกับโลกและดวงอาทิตย์ (จันทร์ดับหรือจันทร์เพ็ญ) ที่จุดใกล้โลกที่สุด (Perigee)',
    hintTh: 'เปิดสวิตช์น้ำขึ้น–น้ำลง ตั้ง ψ = 180° (หรือ 0°) และปรับระยะใกล้ Perigee',
    solveExplanationTh: 'เมื่อแรงไทดัลของดวงจันทร์และดวงอาทิตย์เสริมกันตามแนวตรงและดวงจันทร์อยู่ใกล้โลกสุด (Perigee) แรงไทดัลแปรผัน 1/d³ จึงเกิดน้ำเกิดสูงสุด (King Tide)',
    solvePatch: { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 55, perigeeAngleDeg: 180, orbitShape: 'exaggerated', distanceKm: PERIGEE_KM, enableTidalBulge: true },
    presetState: { elongationDeg: 110, localTimeHours: 18, useTilt: true, nodeAngleDeg: 55, perigeeAngleDeg: 180, orbitShape: 'exaggerated', enableTidalBulge: true },
    evaluate(state, solved) {
      const bulgeOn = Boolean(state.layers && state.layers.tidalBulge);
      const aligned = Math.abs(Math.sin((solved.elongationDeg * Math.PI) / 180)) <= 0.25;
      const distOk = solved.distanceKm <= 368000;
      const isKing = solved.tides && solved.tides.tideType === 'king';
      const checks = [
        { label: 'เปิดสวิตช์น้ำขึ้น–น้ำลง', met: bulgeOn, detail: bulgeOn ? 'เปิดอยู่' : 'ปิดอยู่' },
        { label: 'จันทร์ดับหรือจันทร์เพ็ญ (แนวเดียวกัน)', met: aligned, detail: `${solved.elongationDeg.toFixed(0)}°` },
        { label: 'ระยะใกล้โลก (Perigee ≤ 368,000 km)', met: distOk, detail: `${Math.round(solved.distanceKm).toLocaleString('en-US')} km` },
        { label: 'เกิดน้ำเกิดสูงสุด (King Tide)', met: isKing, detail: solved.tides?.tideTypeTh || '-' }
      ];
      return { passed: checks.every((c) => c.met), checks };
    }
  }
];

export const LUNAR_PROBLEMS = [
  {
    id: 'prob-illumination',
    tag: 'ดิถีและมุมห่าง',
    plainTitle: 'คำนวณสัดส่วนพื้นที่สว่างเมื่อมุมห่าง 120°',
    prompt: 'หากสังเกตดวงจันทร์มีมุมห่างจากดวงอาทิตย์ $\\psi = 120^\\circ$ ในช่วงข้างขึ้น สัดส่วนพื้นที่สว่าง ($k$) ของดวงจันทร์คิดเป็นร้อยละเท่าใด?',
    choices: ['25%', '50%', '75%', '87%'],
    correctIdx: 2,
    explanation: 'ใช้สมการ $k = \\frac{1 - \\cos\\psi}{2} = \\frac{1 - \\cos 120^\\circ}{2} = \\frac{1 - (-0.5)}{2} = 0.75$ หรือ $75\\%$ (ค่อนดวงข้างขึ้น)',
    simState: { elongationDeg: 120, localTimeHours: 20, useTilt: true, nodeAngleDeg: 45, distanceKm: MEAN_DISTANCE_KM }
  },
  {
    id: 'prob-rise-transit',
    tag: 'ดาราศาสตร์',
    plainTitle: 'เวลาขึ้นและผ่านเมอริเดียนของจันทร์เพ็ญ',
    prompt: 'ในวันจันทร์เพ็ญ (ขึ้น 15 ค่ำ) ผู้สังเกตในประเทศไทย ($15^\\circ\\mathrm{N}$) จะเห็นดวงจันทร์ขึ้นขอบฟ้าตะวันออกและผ่านเมอริเดียนประมาณเวลาใด?',
    choices: [
      'ขึ้น 06:00 น. • ผ่านเมอริเดียน 12:00 น.',
      'ขึ้น 12:00 น. • ผ่านเมอริเดียน 18:00 น.',
      'ขึ้น 18:00 น. • ผ่านเมอริเดียน 00:00 น.',
      'ขึ้น 00:00 น. • ผ่านเมอริเดียน 06:00 น.'
    ],
    correctIdx: 2,
    explanation: 'วันจันทร์เพ็ญ $\\psi = 180^\\circ$ ดวงจันทร์อยู่ตรงข้ามดวงอาทิตย์ จึงขึ้นประมาณ 18:00 น. ผ่านจุดสูงสุดเมอริเดียน ~00:00 น. และตก ~06:00 น.',
    simState: { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 60, distanceKm: MEAN_DISTANCE_KM }
  },
  {
    id: 'prob-inclination',
    tag: 'อุปราคา',
    plainTitle: 'เหตุใดจึงไม่เกิดอุปราคาทุกเดือน?',
    prompt: 'เหตุใดจึงไม่เกิดสุริยุปราคาทุกวันจันทร์ดับ และไม่เกิดจันทรุปราคาทุกวันจันทร์เพ็ญ?',
    choices: [
      'เพราะดวงจันทร์ไม่มีบรรยากาศจึงไม่เกิดเงา',
      'เพราะระนาบวงโคจรดวงจันทร์เอียงทำมุม $5.145^\\circ$ กับระนาบสุริยวิถี',
      'เพราะโลกหมุนรอบตัวเองเร็วกว่าวงโคจรดวงจันทร์',
      'เพราะดวงจันทร์อยู่ห่างจากโลกเท่าเดิมตลอดทั้งปี'
    ],
    correctIdx: 1,
    explanation: 'ระนาบวงโคจรของดวงจันทร์เอียง $5.145^\\circ$ กับสุริยวิถี จึงมีเพียงช่วงที่จันทร์ดับหรือจันทร์เพ็ญใกล้จุดตัดโหนด ($\\Omega$) เท่านั้นที่เงาจะทาบตรงกัน',
    simState: { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 90, distanceKm: MEAN_DISTANCE_KM }
  },
  {
    id: 'prob-annular',
    tag: 'วิเคราะห์เชิงลึก',
    plainTitle: 'สุริยุปราคาเต็มดวง vs วงแหวน',
    prompt: 'หากเกิดสุริยุปราคาแนวศูนย์กลางขณะที่ดวงจันทร์อยู่ใกล้ตำแหน่งไกลโลกที่สุด (Apogee $\\approx 406{,}700\\text{ km}$) จะเกิดอุปราคาชนิดใด?',
    choices: ['สุริยุปราคาเต็มดวง', 'สุริยุปราคาวงแหวน', 'จันทรุปราคาเงามัว', 'ไม่เกิดอุปราคา'],
    correctIdx: 1,
    explanation: 'ที่ระยะ Apogee ปลายกรวยเงามืดดวงจันทร์ ($L_u \\approx 373{,}000\\text{ km}$) สั้นกว่าระยะถึงผิวโลก ทำให้ขนาดปรากฏดวงจันทร์เล็กกว่าดวงอาทิตย์ จึงเห็นเป็นสุริยุปราคาวงแหวน',
    simState: { elongationDeg: 0, localTimeHours: 12, useTilt: true, nodeAngleDeg: 0, perigeeAngleDeg: 180, orbitShape: 'exaggerated', distanceKm: APOGEE_KM }
  },
  {
    id: 'prob-synodic',
    tag: 'ดาราศาสตร์ทรงกลม',
    plainTitle: 'ความต่างคาบดาราคติ vs คาบดิถี',
    prompt: 'เหตุใดคาบดิถี ($29.53$ วัน) จึงยาวกว่าคาบดาราคติ ($27.32$ วัน) ประมาณ $2.21$ วัน?',
    choices: [
      'เพราะโลกโคจรรอบดวงอาทิตย์ไปทางเดียวกันประมาณ $29.1^\\circ$ ระหว่างเดือน',
      'เพราะดวงจันทร์ชะลอความเร็วลงเมื่อใกล้จันทร์เพ็ญ',
      'เพราะความโน้มถ่วงของดวงอาทิตย์ดันโลกให้ถอยหลัง',
      'เพราะแกนโลกเอียง $23.5^\\circ$'
    ],
    correctIdx: 0,
    explanation: 'เมื่อดวงจันทร์โคจรครบรอบ $360^\\circ$ เทียบดาวฤกษ์ใน $27.32$ วัน โลกได้เคลื่อนที่ไปตามวงโคจรแล้ว ดวงจันทร์จึงต้องโคจรเพิ่มอีกราว $27^\\circ$ ($2.21$ วัน) เพื่อกลับเข้าแนวเดิมกับดวงอาทิตย์',
    simState: { elongationDeg: 29.1, localTimeHours: 15, useTilt: true, nodeAngleDeg: 45, showSiderealCompare: true, distanceKm: MEAN_DISTANCE_KM }
  },
  {
    id: 'prob-tidal',
    tag: 'เพิ่มเติม',
    plainTitle: 'เหตุใดเราจึงเห็นดวงจันทร์เพียงด้านเดียว?',
    prompt: 'เหตุใดผู้สังเกตบนโลกจึงมองเห็นดวงจันทร์ด้านใกล้ (Near Side) หันเข้าหาโลกอยู่เสมอ?',
    choices: [
      'ดวงจันทร์ไม่ได้หมุนรอบตัวเองเลย',
      'คาบหมุนรอบตัวเองของดวงจันทร์เท่ากับคาบโคจรรอบโลก (Tidal Locking)',
      'ดวงจันทร์หมุนรอบตัวเองเร็วกว่าโลก 2 เท่า',
      'แสงอาทิตย์ส่องกระทบด้านเดิมเพียงด้านเดียวตลอดเวลา'
    ],
    correctIdx: 1,
    explanation: 'ดวงจันทร์หมุนรอบตัวเอง 1 รอบพอดีกับการโคจรรอบโลก 1 รอบ (Synchronous Rotation) สังเกตได้จากธงบนผิวจันทร์ที่ชี้เข้าหาโลกเสมอเมื่อเปิดโหมด Tidal Locking',
    simState: { elongationDeg: 135, localTimeHours: 21, useTilt: true, nodeAngleDeg: 40, tidalLocked: true, distanceKm: MEAN_DISTANCE_KM }
  },
  {
    id: 'prob-tides-period',
    tag: 'ดิถีและมุมห่าง',
    plainTitle: 'เหตุใดน้ำขึ้นจึงเกิดวันละ 2 ครั้ง ห่างกัน 12 ชม. 25 นาที',
    prompt: 'เหตุใดบริเวณชายฝั่งส่วนใหญ่จึงเกิดน้ำขึ้นวันละ 2 ครั้ง และเวลาที่เกิดน้ำขึ้นในวันถัดไปจึงช้าลงประมาณ $50$ นาที (ห่างกันเฉลี่ย $12$ ชม. $25$ นาที)?',
    choices: [
      'เพราะโลกหมุนผ่านกระเปาะน้ำ 2 ด้าน และดวงจันทร์โคจรไปข้างหน้า ~13° ต่อวัน',
      'เพราะดวงจันทร์ดึงน้ำขึ้นเพียงด้านเดียวและหมุนย้อนกลับ',
      'เพราะดวงอาทิตย์ส่องน้ำให้ขยายตัวเฉพาะตอนเที่ยง',
      'เพราะแกนโลกส่ายครบ 1 รอบทุกวัน'
    ],
    correctIdx: 0,
    explanation: 'แรงไทดัลสร้างกระเปาะน้ำขึ้น 2 ฝั่งตรงข้ามกันของโลก และระหว่างที่โลกหมุน 24 ชม. ดวงจันทร์โคจรเดินหน้าไปทางตะวันออกราว $12.2^\\circ$ โลกจึงต้องหมุนเพิ่มอีก ~50 นาที (1 วันจันทรคติ = 24 ชม. 50 นาที)',
    simState: { elongationDeg: 180, localTimeHours: 0, useTilt: true, nodeAngleDeg: 55, perigeeAngleDeg: 180, orbitShape: 'exaggerated', enableTidalBulge: true }
  },
  {
    id: 'prob-spring-neap',
    tag: 'แรงไทดัล',
    plainTitle: 'เปรียบเทียบน้ำเกิด (Spring Tide) และน้ำตาย (Neap Tide)',
    prompt: 'หากดวงจันทร์อยู่ในดิถีขึ้น 8 ค่ำ ($\\psi = 90^\\circ$) เทียบกับวันจันทร์เพ็ญ ($\\psi = 180^\\circ$) ระดับน้ำขึ้น–น้ำลงจะแตกต่างกันอย่างไร?',
    choices: [
      'วันขึ้น 8 ค่ำเกิดน้ำเกิด เพราะแรงดวงจันทร์และดวงอาทิตย์ตั้งฉากเสริมกัน',
      'วันขึ้น 8 ค่ำเกิดน้ำตาย แอมพลิจูดต่ำกว่าวันจันทร์เพ็ญซึ่งเกิดน้ำเกิด',
      'ทั้งสองวันมีระดับน้ำขึ้นสูงสุดเท่ากันเสมอ',
      'วันจันทร์เพ็ญจะไม่มีน้ำลงตลอด 24 ชั่วโมง'
    ],
    correctIdx: 1,
    explanation: 'ในวันจันทร์เพ็ญและจันทร์ดับ แรงไทดัลของดวงจันทร์ ($F_M$) และดวงอาทิตย์ ($F_S$) เสริมกันตามแนวตรงจึงเกิดน้ำเกิด ($\\propto F_M + F_S$) ส่วนวัน 8 ค่ำแรงตั้งฉากหักล้างกันจึงเกิดน้ำตาย ($\\propto |F_M - F_S|$)',
    simState: { elongationDeg: 90, localTimeHours: 18, useTilt: true, nodeAngleDeg: 55, perigeeAngleDeg: 0, orbitShape: 'exaggerated', enableTidalBulge: true }
  }
];
