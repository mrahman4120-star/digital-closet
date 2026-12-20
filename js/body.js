// Body, garment and hijab geometry. A direct port of the Android app's TryOn.kt / Body3D.kt.
// World units are centimetres; y up from the floor; +z towards the viewer.
// "2D" y (y2d) runs down from the top of the head, as in the Android code.

export const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const CATEGORIES = [
  { id: 'TOP', label: 'Tops', single: 'Top' },
  { id: 'BOTTOM', label: 'Bottoms', single: 'Bottom' },
  { id: 'DRESS', label: 'Dresses', single: 'Dress' },
  { id: 'OUTERWEAR', label: 'Outerwear', single: 'Outerwear' },
  { id: 'SHOES', label: 'Shoes', single: 'Shoes' },
  { id: 'HAT', label: 'Hats', single: 'Hat' },
  { id: 'ACCESSORY', label: 'Accessories', single: 'Accessory' },
];

export const defaultBody = () => ({
  heightCm: 170, sex: 0.5, shoulderCm: 42, chestCm: 94, bust: 0.5, waistCm: 78, hipsCm: 98,
  thighCm: 56, armCm: 29, legRatio: 0.45, skinLight: 0.7, skinWarm: 0.6,
});
export const maleBody = () => ({ ...defaultBody(), heightCm: 178, sex: 0, shoulderCm: 46, chestCm: 100, bust: 0, waistCm: 84, hipsCm: 98, thighCm: 56, armCm: 32, legRatio: 0.46 });
export const femaleBody = () => ({ ...defaultBody(), heightCm: 164, sex: 1, shoulderCm: 39, chestCm: 92, bust: 0.55, waistCm: 71, hipsCm: 100, thighCm: 57, armCm: 27, legRatio: 0.45 });

export const SKIN_PRESETS = [[0.95, 0.55], [0.82, 0.75], [0.68, 0.45], [0.55, 0.8], [0.4, 0.6], [0.25, 0.5], [0.1, 0.4]];

/** Continuous skin colour, returns [r,g,b] 0..1. light 0 deep..1 light; warm 0 cool..1 golden. */
export function skinColor(light, warm) {
  const l = clamp(light, 0, 1), w = clamp(warm, 0, 1);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const lightC = mix([242, 207, 199], [245, 216, 186], w);
  const midC = mix([190, 128, 112], [201, 143, 96], w);
  const darkC = mix([62, 38, 36], [84, 52, 30], w);
  const c = l < 0.5 ? mix(darkC, midC, l * 2) : mix(midC, lightC, (l - 0.5) * 2);
  return c.map(v => v / 255);
}

export class BodyGeometry {
  constructor(p) {
    const sex = clamp(p.sex, 0, 1);
    this.sex = sex;
    this.bust = clamp(p.bust, 0, 1) * sex;
    const h = this.h = p.heightCm;
    this.headH = h / lerp(7.7, 7.4, sex);
    this.headW = this.headH * 0.76;
    this.chinY = this.headH;
    this.neckW = this.headW * lerp(0.58, 0.47, sex);
    this.shoulderY = this.headH + h * 0.045;
    this.crotchY = h * (1 - p.legRatio);
    this.chestY = this.shoulderY + (this.crotchY - this.shoulderY) * 0.25;
    this.waistY = this.shoulderY + (this.crotchY - this.shoulderY) * lerp(0.6, 0.55, sex);
    this.hipY = this.shoulderY + (this.crotchY - this.shoulderY) * 0.84;
    this.ankleY = h * 0.955;
    this.kneeY = this.crotchY + (this.ankleY - this.crotchY) * 0.5;
    this.shoulderW = p.shoulderCm;
    this.chestCirc = p.chestCm; this.waistCirc = p.waistCm; this.hipCirc = p.hipsCm;
    this.chestW = p.chestCm * lerp(0.37, 0.35, sex);
    this.waistW = p.waistCm * 0.34;
    this.hipW = p.hipsCm * lerp(0.35, 0.37, sex);
    this.thighD = p.thighCm / Math.PI;
    this.armD = p.armCm / Math.PI;
  }
}

function anchor(g, cat) {
  switch (cat) {
    case 'TOP': return { cx: 0, top: g.shoulderY - g.headH * 0.18, width: g.shoulderW * 1.25, span: g.hipY - g.shoulderY };
    case 'OUTERWEAR': return { cx: 0, top: g.shoulderY - g.headH * 0.22, width: g.shoulderW * 1.35, span: g.hipY - g.shoulderY };
    case 'DRESS': return { cx: 0, top: g.shoulderY - g.headH * 0.15, width: Math.max(g.shoulderW, g.hipW) * 1.2, span: g.kneeY - g.shoulderY };
    case 'BOTTOM': return { cx: 0, top: g.waistY - 2, width: g.hipW * 1.2, span: g.ankleY - g.waistY };
    case 'SHOES': return { cx: 0, top: g.ankleY - 3, width: g.hipW * 0.9 + 6, span: g.h - g.ankleY + 3 };
    case 'HAT': return { cx: 0, top: -g.headH * 0.3, width: g.headW * 1.45, span: g.headH };
    default: return { cx: 0, top: g.chinY + 1, width: g.shoulderW * 0.55, span: g.chestY - g.chinY };
  }
}
const REF = new BodyGeometry(defaultBody());

export function layer(cat, tuck) {
  return { SHOES: 0, BOTTOM: tuck ? 2 : 1, TOP: tuck ? 1 : 2, DRESS: 2, OUTERWEAR: 3, ACCESSORY: 4, HAT: 5 }[cat] ?? 2;
}

const fitLength = (item, sil, aspect) => item.category === 'BOTTOM' && sil.isPants && aspect < 0.75;

/** Garment photo rectangle in 2D cm: { x, y (top), w, h }. Same rules as the Android app. */
export function itemRect(item, aspect, g, sil) {
  const a = anchor(g, item.category);
  const scale = item.scale ?? 1, dx = item.dx ?? 0, dy = item.dy ?? 0;
  if (sil && fitLength(item, sil, aspect)) {
    const hgt = a.span * 0.98 * scale, w = hgt * aspect;
    return { x: a.cx - w / 2 + dx, y: a.top + dy, w, h: hgt };
  }
  let physical = null;
  if (sil) {
    if (item.category === 'TOP' || item.category === 'OUTERWEAR') {
      const half = sil.minCentralHalf(sil.shoulderV + 0.15, 0.92);
      const ease = item.category === 'OUTERWEAR' ? 1.18 : 1.08;
      physical = Math.max(g.chestCirc, g.hipCirc) / 2 * ease / (2 * half);
    } else if (item.category === 'DRESS') {
      physical = g.waistCirc / 2 * 1.06 / (2 * sil.minCentralHalf(sil.shoulderV + 0.2, 0.55));
    } else if (item.category === 'BOTTOM') {
      physical = lerp(g.waistCirc, g.hipCirc, 0.4) / 2 * 1.04 / (2 * sil.rowHalf(0, 0.08));
    }
    if (physical != null) physical = clamp(physical, a.width * 0.6, a.width * 1.7);
  }
  let w = (physical ?? a.width) * scale;
  let hgt;
  if (physical != null) hgt = w / aspect;
  else { const ref = anchor(REF, item.category); hgt = (ref.width * scale / aspect) * (a.span / ref.span); }
  const maxH = (g.ankleY - g.shoulderY) * 1.05 * scale;
  if (physical != null && item.category !== 'BOTTOM' && hgt > maxH) { hgt = maxH; w = hgt * aspect; }
  const top = sil && ['TOP', 'OUTERWEAR', 'DRESS'].includes(item.category) ? g.shoulderY + 1.5 - sil.shoulderV * hgt : a.top;
  return { x: a.cx - w / 2 + dx, y: top + dy, w, h: hgt };
}

// ---------------- vectors & rings ----------------

const V = (x, y, z) => ({ x, y, z });
const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, s) => V(a.x * s, a.y * s, a.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = a => Math.sqrt(dot(a, a));
const norm = a => { const l = len(a); return l < 1e-6 ? a : mul(a, 1 / l); };

/** Elliptical cross-section: half-width rx, front/back half-depth rzf/rzb, optional forward lobes (bust / nose). */
const ring = (c, axis, rx, rzf, rzb, o = {}) => ({ c, axis, rx, rzf, rzb, bump: o.bump ?? 0, bumpX: o.bumpX ?? 0.5, bumpW: o.bumpW ?? 0.3, bridged: o.bridged ?? false });
const offsetRing = (r, d) => ({ ...r, rx: r.rx + d, rzf: r.rzf + d, rzb: r.rzb + d, bridged: true });

const SEG = 44;

function semiDepth(halfW, circ) {
  let lo = 0.3, hi = Math.max(halfW * 3, 2);
  for (let i = 0; i < 40; i++) {
    const b = (lo + hi) / 2, a = halfW;
    const p = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
    if (p > circ) hi = b; else lo = b;
  }
  return Math.max((lo + hi) / 2, halfW * 0.4);
}

const cr = (p0, p1, p2, p3, t) => {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
};

export function smoothRings(keys, steps) {
  const out = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const k0 = keys[Math.max(i - 1, 0)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(i + 2, keys.length - 1)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const f = sel => cr(sel(k0), sel(k1), sel(k2), sel(k3), t);
      const li = sel => sel(k1) + (sel(k2) - sel(k1)) * t;
      out.push({
        c: V(li(r => r.c.x), li(r => r.c.y), li(r => r.c.z)),
        axis: norm(add(mul(k1.axis, 1 - t), mul(k2.axis, t))),
        rx: Math.max(f(r => r.rx), 0.05), rzf: Math.max(f(r => r.rzf), 0.05), rzb: Math.max(f(r => r.rzb), 0.05),
        bump: Math.max(f(r => r.bump), 0), bumpX: li(r => r.bumpX), bumpW: li(r => r.bumpW), bridged: k1.bridged,
      });
    }
  }
  out.push(keys[keys.length - 1]);
  return out;
}

function frame(axis) {
  const ref = Math.abs(axis.z) > 0.9 ? V(0, 1, 0) : V(0, 0, 1);
  const z = norm(sub(ref, mul(axis, dot(ref, axis))));
  const x = norm(cross(z, axis));
  return [x, z];
}

function ringPoint(r, phi, fx, fz) {
  const c = Math.cos(phi), s = Math.sin(phi);
  let zr = s >= 0 ? r.rzf : r.rzb;
  if (s > 0 && r.bump > 0) {
    const ac = Math.abs(c);
    const g = r.bridged && ac < r.bumpX ? 1 : Math.exp(-(((ac - r.bumpX) / r.bumpW) ** 2));
    zr += r.bump * g;
  }
  return add(add(r.c, mul(fx, r.rx * c)), mul(fz, zr * s));
}

/** Tube through rings → { pos, nor, proj (Float32Array), idx (Uint32Array) }. proj(ring, p) → [u, v] or null for (x, y). */
export function tubeMesh(rings, proj) {
  const n = rings.length, N = n * SEG;
  const pos = new Array(N);
  rings.forEach((r, i) => {
    const [fx, fz] = frame(r.axis);
    for (let j = 0; j < SEG; j++) pos[i * SEG + j] = ringPoint(r, 2 * Math.PI * j / SEG, fx, fz);
  });
  const nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N);
  const idx = new Uint32Array((n - 1) * SEG * 6);
  let k = 0;
  const addN = (i, v) => { nx[i] += v.x; ny[i] += v.y; nz[i] += v.z; };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < SEG; j++) {
    const a = i * SEG + j, b = i * SEG + (j + 1) % SEG, c = (i + 1) * SEG + j, d = (i + 1) * SEG + (j + 1) % SEG;
    const f1 = cross(sub(pos[c], pos[a]), sub(pos[b], pos[a]));
    const f2 = cross(sub(pos[c], pos[b]), sub(pos[d], pos[b]));
    addN(a, f1); addN(c, f1); addN(b, f1); addN(b, f2); addN(c, f2); addN(d, f2);
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const P = new Float32Array(N * 3), Nr = new Float32Array(N * 3), Pr = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const p = pos[i], r = rings[(i / SEG) | 0];
    const radial = norm(sub(p, r.c));
    let nn = norm(V(nx[i], ny[i], nz[i]));
    if (len(nn) < 0.5) nn = radial;
    if (dot(nn, radial) < 0) nn = mul(nn, -1);
    P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
    Nr[i * 3] = nn.x; Nr[i * 3 + 1] = nn.y; Nr[i * 3 + 2] = nn.z;
    const uv = proj ? proj(r, p) : null;
    Pr[i * 2] = uv ? uv[0] : p.x; Pr[i * 2 + 1] = uv ? uv[1] : p.y;
  }
  return { pos: P, nor: Nr, proj: Pr, idx };
}

// ---------------- body ----------------

export function buildBodyRings(g) {
  const down = V(0, -1, 0);
  const y = y2d => g.h - y2d;
  const key = (y2d, hw, zf, zb, bump = 0, z = 0) => ring(V(0, y(y2d), z), down, hw, zf, zb, { bump });
  const sex = g.sex, armR = g.armD / 2;
  const hipB = semiDepth(g.hipW / 2, g.hipCirc);
  const waistB = semiDepth(g.waistW / 2, g.waistCirc);
  const chestB = semiDepth(g.chestW / 2, g.chestCirc * (1 - 0.1 * g.bust));
  const bumpAmp = g.bust * 7.5 + (1 - sex) * 1.2;
  const s = g.h / 170;

  const torso = smoothRings([
    key(g.crotchY + 2.5, g.hipW * 0.3, hipB * 0.55, hipB * 0.6),
    key(g.crotchY, g.hipW * 0.44, hipB * 0.8, hipB * 0.9),
    key(lerp(g.hipY, g.crotchY, 0.45), g.hipW / 2 * 0.97, hipB * 0.88, hipB * (1.08 + 0.1 * sex)),
    key(g.hipY, g.hipW / 2, hipB * 0.95, hipB * (1.04 + 0.08 * sex)),
    key(lerp(g.waistY, g.hipY, 0.5), lerp(g.waistW, g.hipW, 0.55) / 2, lerp(waistB, hipB, 0.5), lerp(waistB, hipB, 0.5) * 0.98),
    key(g.waistY, g.waistW / 2, waistB * 1.02, waistB * 0.96),
    key(lerp(g.chestY, g.waistY, 0.3), lerp(g.chestW, g.waistW, 0.35) / 2, lerp(chestB, waistB, 0.35), lerp(chestB, waistB, 0.35) * 0.98, bumpAmp * 0.3),
    key(lerp(g.chestY, g.waistY, 0.1), g.chestW / 2, chestB * 0.97, chestB * 0.97, bumpAmp),
    key(g.chestY - g.h * 0.02, lerp(g.chestW, g.shoulderW * 0.9, 0.5) / 2, chestB * 0.93, chestB * 0.95, bumpAmp * 0.35),
    key(g.shoulderY + 3, g.shoulderW / 2 - armR * 0.75, chestB * 0.7, chestB * 0.8),
    key(g.shoulderY - 1, lerp(g.neckW / 2, g.shoulderW / 2, 0.6), chestB * 0.52, chestB * 0.6),
    key(g.shoulderY - 4, g.neckW / 2 + 1.5, g.neckW * 0.5, g.neckW * 0.55),
    key(g.chinY + 1, g.neckW / 2, g.neckW * 0.48, g.neckW * 0.48, 0, 0.8),
    key(g.chinY - 3, g.neckW / 2 * 0.95, g.neckW * 0.45, g.neckW * 0.45, 0, 1.2),
  ], 5);

  const hw = g.headW / 2, hd = g.headW * 0.6;
  const headProfile = [
    [0, .06, .06, .06, 0], [.05, .5, .5, .55, 0], [.15, .8, .78, .88, 0], [.3, .95, .9, .98, 0],
    [.45, 1, .93, .95, 0], [.55, .98, .95, .88, 0], [.62, .95, .95, .8, .13], [.7, .9, .93, .7, .08],
    [.8, .78, .88, .55, 0], [.9, .58, .8, .4, 0], [.97, .35, .65, .25, 0], [1, .1, .4, .1, 0],
  ];
  const head = smoothRings(headProfile.map(([sf, w, zf, zb, nose]) => {
    const jaw = sf > 0.72 ? 1 - 0.08 * sex : 1;
    return ring(V(0, y(sf * g.headH), 1), down, w * hw * jaw, zf * hd, zb * hd, { bump: nose * hd, bumpX: 0, bumpW: 0.12 });
  }), 4);

  const thighR = g.thighD / 2;
  const legCx = Math.max(g.hipW / 2 - thighR * 1.05, thighR * 0.92);
  const legs = [], feet = [];
  for (const sx of [-1, 1]) {
    const top = V(sx * legCx, y(g.hipY - 4), 0);
    const ankle = V(sx * legCx * 0.62, y(g.ankleY), -0.5);
    const axis = norm(sub(ankle, top));
    const at = t => add(top, mul(sub(ankle, top), t));
    const span = g.ankleY - (g.hipY - 4);
    const tC = (g.crotchY - (g.hipY - 4)) / span, tK = (g.kneeY - (g.hipY - 4)) / span;
    const r = (t, w, f, b) => ring(at(t), axis, thighR * w, thighR * f, thighR * b);
    legs.push(smoothRings([
      r(0, 0.95, 0.9, 0.95), r(tC * 0.6, 1.08, 1.02, 1.1), r(tC, 1, 0.98, 1.02),
      r(lerp(tC, tK, 0.5), 0.86, 0.86, 0.84), r(tK, 0.58, 0.6, 0.55),
      r(tK + (1 - tK) * 0.25, 0.62, 0.58, 0.75), r(tK + (1 - tK) * 0.6, 0.45, 0.45, 0.5), r(1, 0.36, 0.36, 0.38),
      ring(add(at(1), V(0, -2.5 * s, 0)), axis, thighR * 0.34, thighR * 0.34, thighR * 0.36),
    ], 5));
    const footL = g.h * 0.152, fx = sx * legCx * 0.62, zHeel = -0.2 * footL, fwd = V(0, 0, 1);
    const prof = [[0, 4, .6, .6, .6], [.05, 4.2, 2.8, 3.4, 3.6], [.25, 4.6, 3.3, 4.6, 3], [.55, 3.5, 4.1, 3, 3.2], [.75, 2.6, 4.3, 2, 2.3], [.92, 1.9, 3.8, 1.5, 1.6], [1, 1.8, 1.2, .6, .5]];
    feet.push(smoothRings(prof.map(([t, cy, rx, up, dn]) => ring(V(fx + sx * t * 1.5 * s, cy * s, zHeel + t * footL), fwd, rx * s, up * s, dn * s)), 4));
  }

  const arms = [];
  const theta = lerp(12, 15, sex) * Math.PI / 180;
  const armL = g.h * 0.33, handL = g.h * 0.108;
  for (const sx of [-1, 1]) {
    const sh = V(sx * (g.shoulderW / 2 - armR * 1.1), y(g.shoulderY + armR * 1.25), -0.5);
    const axis = V(sx * Math.sin(theta), -Math.cos(theta), 0);
    const r = (d, w, f, b) => ring(add(sh, mul(axis, d)), axis, w, f, b);
    arms.push(smoothRings([
      r(-armR * 0.5, armR * 0.7, armR * 0.8, armR * 0.8), r(armL * 0.06, armR * 1.15, armR * 1.1, armR * 1.05),
      r(armL * 0.22, armR * 1.05, armR * 1.05, armR), r(armL * 0.38, armR * 0.95, armR * 1.02, armR * 0.95),
      r(armL * 0.52, armR * 0.72, armR * 0.75, armR * 0.75), r(armL * 0.64, armR * 0.82, armR * 0.85, armR * 0.85),
      r(armL * 0.85, armR * 0.62, armR * 0.66, armR * 0.66), r(armL, armR * 0.48, armR * 0.62, armR * 0.62),
      r(armL + handL * 0.12, 1.7 * s, 2.9 * s, 2.9 * s), r(armL + handL * 0.4, 1.6 * s, 4.1 * s, 4.1 * s),
      r(armL + handL * 0.62, 1.25 * s, 4 * s, 4 * s), r(armL + handL * 0.85, 1 * s, 3.4 * s, 3.4 * s),
      r(armL + handL * 0.97, 0.8 * s, 2.4 * s, 2.4 * s), r(armL + handL, 0.3 * s, 0.9 * s, 0.9 * s),
    ], 4));
  }

  const extents = [torso, ...legs].flat().map(r => ({ y: r.c.y, half: Math.abs(r.c.x) + r.rx, front: r.c.z + r.rzf + r.bump, back: r.rzb - r.c.z }));
  return {
    torso, head, legs, arms, feet,
    all() { return [torso, head, ...legs, ...arms, ...feet]; },
    extentAt(yw) {
      let near = extents.filter(e => Math.abs(e.y - yw) < 2.5);
      if (!near.length) near = [extents.reduce((a, b) => Math.abs(a.y - yw) < Math.abs(b.y - yw) ? a : b)];
      return [Math.max(...near.map(e => e.half)), Math.max(...near.map(e => e.front)), Math.max(...near.map(e => e.back))];
    },
  };
}

// ---------------- garment outline analysis ----------------

export class Silhouette {
  /** From an RGBA image (canvas); analyses a 128×96 version. */
  static of(canvas) {
    const cols = 128, rows = 96;
    const c = document.createElement('canvas'); c.width = cols; c.height = rows;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, cols, rows);
    const px = ctx.getImageData(0, 0, cols, rows).data;
    const mask = new Uint8Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) mask[i] = px[i * 4 + 3] > 128 ? 1 : 0;
    return new Silhouette(mask, cols, rows);
  }
  constructor(mask, cols, rows) {
    this.mask = mask; this.cols = cols; this.rows = rows;
    this.left = new Float32Array(rows); this.right = new Float32Array(rows);
    this.gap = new Uint8Array(rows); this.gapL = new Float32Array(rows); this.gapR = new Float32Array(rows);
    for (let y = 0; y < rows; y++) {
      let lo = -1, hi = -1;
      for (let x = 0; x < cols; x++) if (this.on(x, y)) { if (lo < 0) lo = x; hi = x; }
      if (lo < 0) continue;
      this.left[y] = lo / (cols - 1); this.right[y] = hi / (cols - 1);
      const mid = (lo + hi) >> 1;
      this.gap[y] = !this.on(mid, y) && hi - lo > cols / 6 ? 1 : 0;
      let a = mid, b = mid;
      if (this.gap[y]) { while (a > lo && !this.on(a, y)) a--; while (b < hi && !this.on(b, y)) b++; }
      this.gapL[y] = a / (cols - 1); this.gapR[y] = b / (cols - 1);
    }
    this.isPants = this._isPants();
    this.shoulderV = this._shoulderV();
  }
  on(x, y) { return this.mask[y * this.cols + x] === 1; }
  occupied(r) { return this.right[r] > this.left[r]; }
  _isPants() {
    let g = 0, n = 0;
    for (let r = (this.rows * 0.45) | 0; r < (this.rows * 0.95) | 0; r++) if (this.occupied(r)) { n++; if (this.gap[r]) g++; }
    return n > 0 && g > n / 2;
  }
  _shoulderV() {
    const occ = []; for (let r = 0; r < this.rows; r++) if (this.occupied(r)) occ.push(r);
    if (!occ.length) return 0;
    const first = occ[0], upper = occ.filter(r => r < first + (occ[occ.length - 1] - first) * 0.4);
    const maxW = Math.max(...upper.map(r => this.right[r] - this.left[r]));
    const row = upper.find(r => this.right[r] - this.left[r] >= maxW * 0.7) ?? first;
    return row / (this.rows - 1);
  }
  centralRun(row) {
    if (!this.occupied(row)) return [0.5, 0.5];
    const mid = Math.round((this.left[row] + this.right[row]) / 2 * (this.cols - 1));
    if (!this.on(mid, row)) return [this.left[row], this.right[row]];
    let a = mid, b = mid;
    while (a > 0 && this.on(a - 1, row)) a--;
    while (b < this.cols - 1 && this.on(b + 1, row)) b++;
    if ((b - a) / (this.cols - 1) < (this.right[row] - this.left[row]) * 0.35) return [this.left[row], this.right[row]];
    return [a / (this.cols - 1), b / (this.cols - 1)];
  }
  rowsBetween(v0, v1) {
    const out = [];
    for (let r = Math.round(clamp(v0, 0, 1) * (this.rows - 1)); r <= Math.round(clamp(v1, 0, 1) * (this.rows - 1)); r++) if (this.occupied(r)) out.push(r);
    return out;
  }
  minCentralHalf(v0, v1) {
    const h = this.rowsBetween(v0, v1).map(r => { const [a, b] = this.centralRun(r); return (b - a) / 2; }).sort((a, b) => a - b);
    if (!h.length) return 0.25;
    return Math.max(h[Math.min((h.length * 0.2) | 0, h.length - 1)], 0.05);
  }
  rowHalf(v0, v1) {
    const h = this.rowsBetween(v0, v1).map(r => (this.right[r] - this.left[r]) / 2);
    return Math.max(h.length ? h.reduce((a, b) => a + b, 0) / h.length : 0.25, 0.05);
  }
  torsoAt(v, dv = 0.05) {
    const runs = this.rowsBetween(v - dv, v + dv).map(r => this.centralRun(r));
    if (!runs.length) return [0.5, 0.25];
    const c = runs.map(r => (r[0] + r[1]) / 2).sort((a, b) => a - b)[runs.length >> 1];
    const h = runs.map(r => (r[1] - r[0]) / 2).sort((a, b) => a - b)[runs.length >> 1];
    return [c, Math.max(h, 0.05)];
  }
  get shoeRegions() {
    if (this._shoes) return this._shoes;
    const { cols, rows } = this;
    const rowsOn = [...Array(rows)].map((_, y) => { for (let x = 0; x < cols; x++) if (this.on(x, y)) return true; return false; });
    const colsOn = [...Array(cols)].map((_, x) => { for (let y = 0; y < rows; y++) if (this.on(x, y)) return true; return false; });
    const innerGap = occ => {
      const first = occ.indexOf(true), last = occ.lastIndexOf(true);
      if (first < 0) return null;
      let best = -1, bestLen = 0, i = first;
      while (i <= last) {
        if (!occ[i]) { const st = i; while (i <= last && !occ[i]) i++; if (i - st > bestLen) { bestLen = i - st; best = (st + i) >> 1; } } else i++;
      }
      return best >= 0 ? best : null;
    };
    const box = (x0, x1, y0, y1) => {
      let a = cols, b = -1, c = rows, d = -1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.on(x, y)) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
      if (b < 0) return [x0 / (cols - 1), y0 / (rows - 1), x1 / (cols - 1), y1 / (rows - 1)];
      return [a / (cols - 1), c / (rows - 1), b / (cols - 1), d / (rows - 1)];
    };
    const gy = innerGap(rowsOn), gx = innerGap(colsOn);
    const boxes = gy != null ? [box(0, cols - 1, 0, gy), box(0, cols - 1, gy, rows - 1)]
      : gx != null ? [box(0, gx, 0, rows - 1), box(gx, cols - 1, 0, rows - 1)]
        : [box(0, cols >> 1, 0, rows - 1), box(cols >> 1, cols - 1, 0, rows - 1)];
    this._shoes = boxes.map(bx => {
      const x0 = Math.round(bx[0] * (cols - 1)), x1 = Math.round(bx[2] * (cols - 1));
      const y0 = Math.round(bx[1] * (rows - 1)), y1 = Math.round(bx[3] * (rows - 1));
      const span = Math.max(x1 - x0, 1);
      const height = (xa, xb) => { let n = 0; for (let x = xa; x <= xb; x++) for (let y = y0; y <= y1; y++) if (this.on(x, y)) n++; return n; };
      return [bx, height(x0, x0 + ((span / 3) | 0)) >= height(x1 - ((span / 3) | 0), x1)];
    });
    return this._shoes;
  }
}

/** Back of a garment when there's no back photo: the front with central holes (necklines) filled. */
export function synthesizeBack(front) {
  const w = front.width, h = front.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(front, 0, 0);
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let y = (h / 50) | 0; y < h; y++) {
    let lo = -1, hi = -1;
    for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 128) { if (lo < 0) lo = x; hi = x; }
    if (lo < 0 || hi - lo < 8) continue;
    const cx = (lo + hi) >> 1, band = ((hi - lo) * 0.3) | 0;
    let last = (y * w + lo) * 4;
    for (let x = lo; x <= hi; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 200) last = i;
      else if (Math.abs(x - cx) <= band) { d[i] = d[last]; d[i + 1] = d[last + 1]; d[i + 2] = d[last + 2]; d[i + 3] = 255; }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ---------------- garment shells ----------------

/** rect = [left x, top y (world), width, height] of the photo projected from the front. */
function torsoWrapMap(rect, sil, torso, refY) {
  const vRef = clamp((rect[1] - refY) / rect[3], 0.05, 0.95);
  const [center, half] = sil.torsoAt(vRef);
  const rxRef = torso.reduce((a, b) => Math.abs(a.c.y - refY) < Math.abs(b.c.y - refY) ? a : b).rx;
  return (r, p) => {
    const rel = clamp((p.x - r.c.x) / r.rx, -1, 1);
    const u = center + rel * half * (r.rx / rxRef) * 0.98;
    return [rect[0] + clamp(u, 0, 1) * rect[2], p.y];
  };
}
function wrapMap(rect, sil) {
  return (r, p) => {
    const row = Math.round(clamp((rect[1] - p.y) / rect[3], 0, 1) * (sil.rows - 1));
    if (!sil.occupied(row)) return null;
    const rel = clamp((p.x - r.c.x) / r.rx, -1, 1);
    return [rect[0] + (sil.left[row] + (rel * 0.97 + 1) / 2 * (sil.right[row] - sil.left[row])) * rect[2], p.y];
  };
}
function pantsLegMap(leftLeg, rect, sil) {
  return (r, p) => {
    const row = Math.round(clamp((rect[1] - p.y) / rect[3], 0, 1) * (sil.rows - 1));
    if (!sil.gap[row] || !sil.occupied(row)) return null;
    const lo = leftLeg ? sil.left[row] : sil.gapR[row], hi = leftLeg ? sil.gapL[row] : sil.right[row];
    const rel = clamp((p.x - r.c.x) / r.rx, -1, 1);
    return [rect[0] + (lo + (rel * 0.96 + 1) / 2 * (hi - lo)) * rect[2], p.y];
  };
}
function shoeMap(foot, rect, sil, rings) {
  const regions = sil.shoeRegions;
  const [box, toePlusU] = regions[clamp(foot, 0, regions.length - 1)];
  const z0 = rings[0].c.z, z1 = rings[rings.length - 1].c.z;
  const yTop = Math.max(...rings.map(r => r.c.y + r.rzf)) + 1.5;
  return (_, p) => {
    let t = clamp((p.z - z0) / (z1 - z0), 0, 1);
    if (!toePlusU) t = 1 - t;
    const u = box[0] + t * (box[2] - box[0]);
    const v = box[3] - clamp(p.y / yTop, 0, 1) * (box[3] - box[1]);
    return [rect[0] + u * rect[2], rect[1] - v * rect[3]];
  };
}
function skirtShell(body, off, rect, sil, startY) {
  const [, top, w, h] = rect;
  const from = Math.min(startY, top), to = top - h, out = [];
  for (let i = 0; i <= 48; i++) {
    const yw = from + (to - from) * i / 48;
    const [bodyHalf, bodyF, bodyB] = body.extentAt(yw);
    const row = Math.round(clamp((top - yw) / h, 0, 1) * (sil.rows - 1));
    let half = bodyHalf + off;
    if (sil.occupied(row)) half = Math.max(half, (sil.right[row] - sil.left[row]) * w / 2 * 0.72);
    const flare = Math.max(half - bodyHalf, 0);
    out.push(ring(V(0, yw, 0), V(0, -1, 0), half, Math.max(bodyF + off, bodyF + flare * 0.6), Math.max(bodyB + off, bodyB + flare * 0.6), { bridged: true }));
  }
  return out;
}

/** Shells (each { rings, proj }) a garment is painted onto. */
export function garmentShells(cat, body, off, rect, sil, g) {
  const torso = body.torso.map(r => offsetRing(r, off));
  const arms = body.arms.map(a => ({ rings: a.map(r => offsetRing(r, off)) }));
  const waistY = g.h - g.waistY, hipY = g.h - g.hipY, hemY = rect[1] - rect[3];
  const neckBase = g.h - (g.shoulderY - 4.5);
  const bodice = torso.filter(r => r.c.y <= neckBase);
  switch (cat) {
    case 'TOP': case 'OUTERWEAR': return [{ rings: bodice, proj: torsoWrapMap(rect, sil, torso, hemY + 4) }, ...arms];
    case 'ACCESSORY': return [{ rings: torso }, ...arms];
    case 'HAT': return [{ rings: body.head.map(r => offsetRing(r, off + 0.6)) }];
    case 'SHOES': return body.feet.map((f, i) => ({ rings: f.map(r => offsetRing(r, 0.8)), proj: shoeMap(i, rect, sil, f) }));
    case 'BOTTOM':
      return sil.isPants
        ? [{ rings: torso.filter(r => r.c.y < waistY + 4), proj: wrapMap(rect, sil) },
          ...body.legs.map((l, i) => ({ rings: l.map(r => offsetRing(r, off + 0.6)), proj: pantsLegMap(i === 0, rect, sil) }))]
        : [{ rings: skirtShell(body, off, rect, sil, waistY + 3), proj: wrapMap(rect, sil) }];
    case 'DRESS':
      return [{ rings: bodice.filter(r => r.c.y > hipY - 2), proj: torsoWrapMap(rect, sil, torso, hipY) }, ...arms,
        { rings: skirtShell(body, off, rect, sil, hipY + 2), proj: wrapMap(rect, sil) }];
  }
  return [];
}

/** Outer layers enclose inner ones: tracks the extent of garments worn so far. */
export class Envelope {
  constructor() { this.e = []; }
  static centred(shell) { return shell.rings.every(r => Math.abs(r.c.x) < 4); }
  add(shell) {
    if (!Envelope.centred(shell)) return;
    for (const r of shell.rings) this.e.push({ y: r.c.y, half: Math.abs(r.c.x) + r.rx, front: r.c.z + r.rzf + r.bump, back: r.rzb - r.c.z });
  }
  enclose(shell) {
    if (!Envelope.centred(shell) || !this.e.length) return shell;
    return {
      ...shell,
      rings: shell.rings.map(r => {
        const near = this.e.filter(e => Math.abs(e.y - r.c.y) < 2);
        if (!near.length) return r;
        return { ...r, rx: Math.max(r.rx, Math.max(...near.map(e => e.half)) + 0.5), rzf: Math.max(r.rzf, Math.max(...near.map(e => e.front)) + 0.5), rzb: Math.max(r.rzb, Math.max(...near.map(e => e.back)) + 0.5) };
      }),
    };
  }
}

// ---------------- hijab ----------------

export const HIJAB_STYLES = [
  { id: 'SQUARE', label: 'Square', hint: 'Folded square pinned under the chin, drape to the chest' },
  { id: 'SHAYLA', label: 'Shayla', hint: 'Long rectangle wrapped round, one tail over the shoulder' },
  { id: 'AL_AMIRA', label: 'Al-Amira', hint: 'Snug two-piece: cap and tube scarf, short drape' },
  { id: 'KHIMAR', label: 'Khimar', hint: 'Long cape over the shoulders and arms to the waist' },
  { id: 'TURBAN', label: 'Turban', hint: 'Wrapped on the head, neck left uncovered' },
];

/** Per-pixel cut lines for the shader (hem by angle; face opening). */
export function hijabCuts(g, style) {
  const turban = style === 'TURBAN';
  const hem = {
    TURBAN: [9999, 9999, 9999, 1],
    SQUARE: [g.chestY + g.h * 0.06, g.shoulderY + 6, g.chestY - 2, 1.6],
    SHAYLA: [g.chestY + 2, g.shoulderY + 8, g.chestY + 4, 1.0],
    AL_AMIRA: [g.chestY + 1, g.shoulderY + 7, g.chestY - 3, 0.8],
    KHIMAR: [g.waistY + g.h * 0.03, g.waistY - 2, g.waistY + g.h * 0.02, 0.7],
  }[style];
  const face = [(turban ? 0.27 : 0.3) * g.headH, 0.9 * g.headH, g.headW / 2 * (turban ? 0.8 : 0.66), turban ? -2 : 1];
  return { hem, face, chin: g.chinY + 2 };
}

/** Hijab shells for a style. Fabric coordinates (|angle|*12, cm from crown) are cut per pixel in the shader. */
export function hijabShells(body, g, style) {
  const y = y2d => g.h - y2d;
  const down = V(0, -1, 0), hd = g.headW * 0.6;
  const turban = style === 'TURBAN', snug = style === 'AL_AMIRA';
  const headBottom = turban ? 0.72 : 0.8, grow = snug ? 0.9 : 1.3;
  const head = body.head.filter(r => r.c.y >= y(headBottom * g.headH)).map(r => {
    const s2d = (g.h - r.c.y) / g.headH, crown = s2d >= 0.1 && s2d <= 0.6;
    const bun = turban && crown ? 3.2 : crown ? 1.4 : 0.4;
    const lift = turban && s2d < 0.2 ? 1.5 : 0;
    return { ...r, c: add(r.c, V(0, lift, 0)), rx: r.rx + grow + (turban && crown ? 1.2 : 0), rzf: r.rzf + grow * 0.85, rzb: r.rzb + grow + bun, bump: 0 };
  });
  const armOut = yw => {
    const near = body.arms.flat().filter(r => Math.abs(r.c.y - yw) < 3);
    return near.length ? Math.max(...near.map(r => Math.abs(r.c.x) + r.rx)) : 0;
  };
  const drape = (y2d, minHalf, ease, zc = 0, overArms = false) => {
    const yw = y(y2d), [half, front, back] = body.extentAt(yw);
    const rx = Math.max(Math.max(minHalf, half + ease), overArms ? armOut(yw) + 2.5 : 0);
    const de = overArms ? ease + 3 : ease;
    return ring(V(0, yw, zc), down, rx, front + de, back + de, { bridged: true });
  };
  const chin = ring(V(0, y(g.headH * 0.9), 1), down, g.headW / 2 * 0.82 + 1.5, hd * 0.85 + 1, hd * 0.55 + 1.5, { bridged: true });
  const neck = ring(V(0, y(g.chinY + 1.5), 0.8), down, g.neckW / 2 + (snug ? 2.5 : 3.5), hd * 0.7, g.neckW * 0.55 + 3, { bridged: true });
  const cuts = hijabCuts(g, style);
  const lowest = Math.max(cuts.hem[0], cuts.hem[2]) + 2;
  let keys = [];
  if (style === 'KHIMAR') keys = [chin, neck,
    drape(g.shoulderY - 4, g.neckW / 2 + 5, 3.2, 0.4), drape(g.shoulderY, g.shoulderW * 0.45, 2.5, 0, true),
    drape(g.shoulderY + 6, g.shoulderW * 0.5, 3, 0, true), drape(g.chestY + 4, g.shoulderW * 0.52, 3.5, 0, true),
    drape(g.waistY, g.shoulderW * 0.52, 4, 0, true), drape(lowest, g.shoulderW * 0.52, 4.5, 0, true)];
  else if (!turban) keys = [chin, neck,
    drape(g.shoulderY - 4, g.neckW / 2 + (snug ? 4 : 5), snug ? 2.4 : 3.2, 0.4), drape(g.shoulderY, g.shoulderW * 0.36, 2),
    drape(g.shoulderY + 6, 0, 2.2), drape(g.chestY + 3, 0, 2.4), drape(lowest, 0, 2.6)];
  const rings = keys.length ? head.concat(smoothRings(keys, 5)) : head;
  const proj = (r, p) => [Math.abs(Math.atan2(p.x - r.c.x, p.z - r.c.z)) * 12, g.h - p.y];
  const shells = [{ rings, proj, cut: true }];
  if (style === 'SHAYLA') {
    const top = g.shoulderY + 1, bottom = g.waistY + 6, tail = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, y2d = lerp(top, bottom, t), [, front] = body.extentAt(y(y2d));
      tail.push(ring(V(-lerp(g.shoulderW * 0.26, g.shoulderW * 0.16, t), y(y2d), front + 3.4 + 0.6 * t), down, lerp(5, 6.5, t), 0.8, 0.8, { bridged: true }));
    }
    shells.push({ rings: tail, proj: (r, p) => [p.x + 40, g.h - p.y], cut: false });
  }
  return shells;
}
