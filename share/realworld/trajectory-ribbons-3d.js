/**
 * Aurora Real-World Engine v4.0 — 3D Tapered Glow Orbit Ribbons
 * Pure Vanilla ES Module (Zero-Build, ZERO per-frame GPU/Heap allocation).
 * Replaces thin 1px THREE.Line orbits on Windows WebGL with smooth, soft-edged,
 * camera-aware luminous ribbon strips (depthWrite: false).
 */

function hexToRgb01(hex) {
  const n = typeof hex === 'number' ? hex : 0x38bdf8;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function createOrbitRibbon3D(THREE, {
  maxPoints = 192,
  width = 0.045,
  color = 0x38bdf8,
  tailColor = null,
  opacity = 0.88,
  closed = false,
  taperHead = false,
  renderOrder = 2
} = {}) {
  const cap = Math.max(4, Math.min(512, maxPoints | 0));
  const vertCount = cap * 2;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const alphas = new Float32Array(vertCount);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array((cap - 1) * 6);

  for (let i = 0; i < cap - 1; i += 1) {
    const v0 = i * 2;
    const o = i * 6;
    indices[o] = v0;
    indices[o + 1] = v0 + 1;
    indices[o + 2] = v0 + 2;
    indices[o + 3] = v0 + 1;
    indices[o + 4] = v0 + 3;
    indices[o + 5] = v0 + 2;
  }

  for (let i = 0; i < cap; i += 1) {
    uvs[i * 4] = 0;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = 0;
    uvs[i * 4 + 3] = 1;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const uvAttr = new THREE.BufferAttribute(uvs, 2);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.setDrawRange(0, 0);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uOpacity: { value: opacity }
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vAcross;
      void main() {
        vColor = color;
        vAlpha = aAlpha;
        vAcross = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vAcross;
      void main() {
        float dist = abs(vAcross * 2.0 - 1.0);
        float core = 1.0 - smoothstep(0.0, 1.0, dist);
        float glow = pow(core, 1.45);
        float a = glow * vAlpha * uOpacity;
        if (a < 0.008) discard;
        vec3 col = mix(vColor, min(vColor * 1.25 + 0.14, vec3(1.0)), pow(core, 3.0) * 0.65);
        gl_FragColor = vec4(col, a);
      }
    `
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.userData = {
    maxPoints: cap,
    width,
    color,
    tailColor,
    opacity,
    closed,
    taperHead,
    positions,
    colors,
    alphas,
    posAttr,
    colAttr,
    alphaAttr,
    lastKey: ''
  };
  return mesh;
}

/**
 * Updates ribbon strip geometry strictly in-place (ZERO object or TypedArray allocations!).
 * Supports pts entries as { x, y, z } or [x, y, z].
 */
export function updateOrbitRibbon3D(ribbon, pts, opts = {}) {
  if (!ribbon || !ribbon.userData) return false;
  if (!pts || pts.length < 2) {
    ribbon.visible = false;
    ribbon.geometry.setDrawRange(0, 0);
    return false;
  }

  const ud = ribbon.userData;
  const maxN = ud.maxPoints;
  const n = Math.min(maxN, pts.length);
  if (n < 2) {
    ribbon.visible = false;
    return false;
  }

  const width = opts.width ?? ud.width;
  const halfW = Math.max(0.004, width * 0.5);
  const cHead = hexToRgb01(opts.color ?? ud.color);
  const cTail = opts.tailColor !== undefined
    ? hexToRgb01(opts.tailColor ?? opts.color ?? ud.color)
    : hexToRgb01(ud.tailColor ?? ud.color);
  const taperHead = opts.taperHead ?? ud.taperHead;
  const closed = opts.closed ?? ud.closed;
  const baseOpacity = opts.opacity ?? ud.opacity;

  if (ribbon.material?.uniforms?.uOpacity) {
    ribbon.material.uniforms.uOpacity.value = baseOpacity;
  }

  const camPos = opts.cameraPos || null;
  const cx = camPos ? camPos.x : 0;
  const cy = camPos ? camPos.y : 8;
  const cz = camPos ? camPos.z : 8;

  const pos = ud.positions;
  const col = ud.colors;
  const alp = ud.alphas;

  for (let i = 0; i < n; i += 1) {
    const p = pts[i];
    const px = Array.isArray(p) ? p[0] : (p.x ?? 0);
    const py = Array.isArray(p) ? p[1] : (p.y ?? 0);
    const pz = Array.isArray(p) ? p[2] : (p.z ?? 0);

    const prev = i > 0 ? pts[i - 1] : (closed ? pts[n - 2] : p);
    const next = i < n - 1 ? pts[i + 1] : (closed ? pts[1] : p);

    const ax = Array.isArray(prev) ? prev[0] : (prev.x ?? 0);
    const ay = Array.isArray(prev) ? prev[1] : (prev.y ?? 0);
    const az = Array.isArray(prev) ? prev[2] : (prev.z ?? 0);
    const bx = Array.isArray(next) ? next[0] : (next.x ?? 0);
    const by = Array.isArray(next) ? next[1] : (next.y ?? 0);
    const bz = Array.isArray(next) ? next[2] : (next.z ?? 0);

    let tx = bx - ax;
    let ty = by - ay;
    let tz = bz - az;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen; ty /= tLen; tz /= tLen;

    // View vector from point to camera for billboarded ribbon side vector
    let vx = cx - px;
    let vy = cy - py;
    let vz = cz - pz;
    const vLen = Math.hypot(vx, vy, vz) || 1;
    vx /= vLen; vy /= vLen; vz /= vLen;

    // side = normalize(tangent × viewDir)
    let sx = ty * vz - tz * vy;
    let sy = tz * vx - tx * vz;
    let sz = tx * vy - ty * vx;
    const sLen = Math.hypot(sx, sy, sz);
    if (sLen < 1e-4) {
      sx = -tz; sy = 0; sz = tx;
      const alt = Math.hypot(sx, sz) || 1;
      sx /= alt; sz /= alt;
    } else {
      sx /= sLen; sy /= sLen; sz /= sLen;
    }

    const t = n > 1 ? i / (n - 1) : 1;
    const wScale = taperHead ? (0.32 + 0.68 * t) : 1.0;
    const hw = halfW * wScale;
    const alpha = taperHead ? (0.08 + 0.92 * Math.pow(t, 1.35)) : 1.0;

    const r = cTail[0] + (cHead[0] - cTail[0]) * t;
    const g = cTail[1] + (cHead[1] - cTail[1]) * t;
    const b = cTail[2] + (cHead[2] - cTail[2]) * t;

    const v0 = i * 2;
    const p0 = v0 * 3;
    pos[p0] = px - sx * hw;
    pos[p0 + 1] = py - sy * hw;
    pos[p0 + 2] = pz - sz * hw;
    pos[p0 + 3] = px + sx * hw;
    pos[p0 + 4] = py + sy * hw;
    pos[p0 + 5] = pz + sz * hw;

    col[p0] = r; col[p0 + 1] = g; col[p0 + 2] = b;
    col[p0 + 3] = r; col[p0 + 4] = g; col[p0 + 5] = b;

    alp[v0] = alpha;
    alp[v0 + 1] = alpha;
  }

  ud.posAttr.needsUpdate = true;
  ud.colAttr.needsUpdate = true;
  ud.alphaAttr.needsUpdate = true;
  ribbon.geometry.setDrawRange(0, (n - 1) * 6);
  ribbon.visible = true;
  return true;
}
