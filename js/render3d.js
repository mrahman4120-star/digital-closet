// 3D try-on viewer (three.js). Same scene, shader and lighting as the Android app's Render3D.kt.
import * as THREE from '../vendor/three.module.min.js';
import {
  BodyGeometry, buildBodyRings, tubeMesh, garmentShells, Envelope, itemRect, layer, skinColor,
  hijabShells, hijabCuts, HIJAB_STYLES, synthesizeBack,
} from './body.js';

export const BACKDROPS = [
  { name: 'Studio grey', top: [.36, .36, .40], bottom: [.13, .13, .15], floor: [.30, .30, .33] },
  { name: 'White studio', top: [.96, .96, .97], bottom: [.80, .80, .82], floor: [.88, .88, .90] },
  { name: 'Boutique', top: [.58, .45, .36], bottom: [.20, .14, .11], floor: [.42, .32, .26] },
  { name: 'Sunset', top: [.96, .64, .46], bottom: [.33, .22, .40], floor: [.46, .36, .42] },
  { name: 'Night out', top: [.12, .13, .28], bottom: [.02, .03, .07], floor: [.12, .13, .20] },
  { name: 'Garden', top: [.66, .82, .95], bottom: [.44, .60, .40], floor: [.40, .55, .32] },
];

const VS = /* glsl */`
attribute vec2 aProj;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vProj;
void main() { vPos = position; vNor = normal; vProj = aProj; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FS = /* glsl */`
precision highp float;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vProj;
uniform float uMode;      // 0 skin, 1 cloth
uniform vec3 uSkin;
uniform vec3 uEye;
uniform vec4 uRect;
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform float uHasBack;
uniform float uBackFlip;
uniform vec3 uBgTop;
uniform vec3 uFloorCol;
uniform vec3 uKey;
uniform vec3 uFill;
uniform vec3 uKeyCol;
uniform float uExposure;
uniform float uTile;
uniform vec3 uHijabCol;
uniform vec4 uHem;
uniform vec4 uFace;
uniform float uChin;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  vec3 G = normalize(vNor);
  vec3 V = normalize(uEye - vPos);
  bool inside = dot(G, V) < 0.0;
  vec3 N = inside ? -G : G;
  vec3 albedo; float spec; float wrap; float sheen; float gloss;
  if (uMode > 0.5 && uTile > 0.5) {
    float y2d = vProj.y;
    float ca = cos(vProj.x / 12.0);
    float hem = uHem.y + pow(max(ca, 0.0), uHem.w) * (uHem.x - uHem.y) + pow(max(-ca, 0.0), uHem.w) * (uHem.z - uHem.y);
    if (y2d > uChin && y2d > hem) discard;
    float k = clamp((y2d - uFace.x) / (uFace.y - uFace.x), 0.0, 1.0);
    float fh = uFace.z * (1.0 - 0.45 * max(k - 0.6, 0.0) / 0.4) * (0.85 + 0.15 * sin(k * 3.1416));
    if (y2d > uFace.x && y2d < uFace.y && vPos.z > uFace.w && abs(vPos.x) < fh) discard;
    float fold = 0.9 + 0.1 * sin(vProj.x * 0.55 + sin(vProj.y * 0.12) * 2.0);
    float weave = 0.985 + 0.015 * sin(vProj.x * 9.0) * sin(vProj.y * 9.0);
    albedo = lin(uHijabCol) * fold * weave;
    spec = 0.06; wrap = 0.35; sheen = 0.4; gloss = 12.0;
    if (inside) albedo *= 0.55;
  } else if (uMode > 0.5) {
    vec2 uv = vec2((vProj.x - uRect.x) / uRect.z, (uRect.y - vProj.y) / uRect.w);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    vec4 f = texture2D(uFront, uv);
    vec2 bu = uBackFlip > 0.5 ? vec2(1.0 - uv.x, uv.y) : uv;
    vec4 b = uHasBack > 0.5 ? texture2D(uBack, bu) * vec4(0.93, 0.93, 0.93, 1.0) : f * vec4(0.9, 0.9, 0.9, 1.0);
    vec4 c = mix(b, f, smoothstep(-0.35, 0.35, G.z));
    if (c.a < 0.45) discard;
    albedo = lin(c.rgb / c.a);
    spec = 0.05; wrap = 0.3; sheen = 0.3; gloss = 10.0;
    if (inside) albedo *= 0.55;
  } else {
    albedo = lin(uSkin);
    spec = 0.16; wrap = 0.5; sheen = 0.0; gloss = 30.0;
  }
  vec3 L1 = normalize(uKey);
  vec3 L2 = normalize(uFill);
  vec3 L3 = normalize(vec3(-0.2, 0.45, -0.9));
  float d1 = max((dot(N, L1) + wrap) / (1.0 + wrap), 0.0);
  float d2 = max((dot(N, L2) + wrap) / (1.0 + wrap), 0.0);
  float d3 = max(dot(N, L3), 0.0);
  vec3 hemi = mix(uFloorCol * 0.35 + 0.06, uBgTop * 0.45 + 0.08, N.y * 0.5 + 0.5);
  vec3 col = albedo * (hemi + d1 * uKeyCol * 1.1 + d2 * mix(vec3(0.55, 0.62, 0.75), uBgTop, 0.4) * 0.35);
  if (uMode < 0.5) { float term = 1.0 - abs(dot(N, L1)); col += albedo * vec3(0.30, 0.08, 0.04) * term * term * 0.35; }
  vec3 H = normalize(L1 + V);
  col += uKeyCol * spec * pow(max(dot(N, H), 0.0), gloss);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += d3 * vec3(0.85, 0.9, 1.0) * 0.55 * fr + albedo * sheen * fr;
  col *= uExposure;
  col = col / (col + vec3(0.8)) * 1.8;
  gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}`;

const BG_VS = `varying vec2 vUv; void main() { vUv = position.xy; gl_Position = vec4(position.xy, 0.999, 1.0); }`;
const BG_FS = `precision mediump float; varying vec2 vUv; uniform vec3 uTop; uniform vec3 uBot;
void main() { gl_FragColor = vec4(mix(uBot, uTop, vUv.y * 0.5 + 0.5), 1.0); }`;
const FLOOR_VS = `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLOOR_FS = `precision mediump float; varying vec3 vPos; uniform vec3 uCol; uniform vec2 uFloor;
void main() {
  float r = length(vPos.xz) / uFloor.x;
  float sh = exp(-pow(length(vec2(vPos.x * 1.3, vPos.z * 1.9)) / uFloor.y, 2.0));
  gl_FragColor = vec4(uCol * (1.0 - 0.6 * sh), smoothstep(1.0, 0.3, r) * 0.85);
}`;

function geometryFrom(m) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
  geo.setAttribute('aProj', new THREE.BufferAttribute(m.proj, 2));
  geo.setIndex(new THREE.BufferAttribute(m.idx, 1));
  return geo;
}

function look(lk) {
  const a = (lk.lightAngle ?? 35) * Math.PI / 180, w = Math.min(1, Math.max(0, lk.warmth ?? 0.5));
  const cool = [0.82, 0.92, 1.08], neutral = [1, 0.97, 0.92], warm = [1.1, 0.86, 0.66];
  const keyCol = w < 0.5 ? cool.map((c, i) => c + (neutral[i] - c) * w * 2) : neutral.map((c, i) => c + (warm[i] - c) * (w - 0.5) * 2);
  return {
    bd: BACKDROPS[Math.min(BACKDROPS.length - 1, Math.max(0, lk.backdrop ?? 0))],
    exposure: lk.exposure ?? 1,
    key: [Math.sin(a), 0.9, Math.cos(a)],
    fill: [-Math.sin(a) * 0.9, 0.3, Math.cos(a) * 0.6 + 0.2],
    keyCol,
  };
}

/**
 * One WebGL viewer; move it between screens with attach(). Drag to turn, pinch / wheel to zoom,
 * double-tap to reset. getImage(file) must return { canvas, sil } for a stored garment image.
 */
export class Viewer {
  constructor(getImage) {
    this.getImage = getImage;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'viewer';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 10, 4000);
    this.yaw = 0; this.pitch = 0.08; this.zoom = 1; this.panY = 0;
    this.textures = new Map(); // key -> THREE.Texture
    this.objects = [];
    this.uniformsCommon = {
      uEye: { value: new THREE.Vector3() }, uBgTop: { value: new THREE.Vector3() }, uFloorCol: { value: new THREE.Vector3() },
      uKey: { value: new THREE.Vector3() }, uFill: { value: new THREE.Vector3() }, uKeyCol: { value: new THREE.Vector3() },
      uExposure: { value: 1 }, uSkin: { value: new THREE.Vector3() },
    };
    // Backdrop
    const quad = new THREE.PlaneGeometry(2, 2);
    this.bgMat = new THREE.ShaderMaterial({ vertexShader: BG_VS, fragmentShader: BG_FS, depthTest: false, depthWrite: false,
      uniforms: { uTop: { value: new THREE.Vector3() }, uBot: { value: new THREE.Vector3() } } });
    const bg = new THREE.Mesh(quad, this.bgMat); bg.frustumCulled = false; bg.renderOrder = -2; this.scene.add(bg);
    // Floor with contact shadow
    const disc = new THREE.CircleGeometry(75, 72); disc.rotateX(-Math.PI / 2);
    this.floorMat = new THREE.ShaderMaterial({ vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS, transparent: true, depthWrite: false,
      uniforms: { uCol: { value: new THREE.Vector3() }, uFloor: { value: new THREE.Vector2(75, 22) } } });
    const floor = new THREE.Mesh(disc, this.floorMat); floor.renderOrder = -1; this.scene.add(floor);
    this._gestures();
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this.canvas);
    this.key = null;
  }

  attach(container) {
    if (this.canvas.parentElement !== container) container.appendChild(this.canvas);
    this._resize();
  }

  _resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.render();
  }

  _gestures() {
    const pts = new Map();
    let lastDist = 0, lastTap = 0;
    const c = this.canvas;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        const now = Date.now();
        if (now - lastTap < 300) { this.yaw = 0; this.pitch = 0.08; this.zoom = 1; this.panY = 0; this.render(); }
        lastTap = now;
      }
    });
    c.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastDist) this.zoom = Math.min(3.5, Math.max(0.8, this.zoom * d / lastDist));
        lastDist = d;
      } else {
        this.yaw -= dx * 0.01;
        if (this.zoom > 1.15) this.panY = Math.min(90, Math.max(-90, this.panY + dy * 0.15 / this.zoom));
        else this.pitch = Math.min(0.75, Math.max(-0.15, this.pitch + dy * 0.005));
      }
      this.render();
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) lastDist = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom = Math.min(3.5, Math.max(0.8, this.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); this.render(); }, { passive: false });
  }

  _texture(key, source) {
    let t = this.textures.get(key);
    if (!t) {
      t = new THREE.CanvasTexture(source);
      t.flipY = false; t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace;
      t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      this.textures.set(key, t);
    }
    return t;
  }

  _material(extra) {
    return new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide,
      uniforms: {
        ...this.uniformsCommon,
        uMode: { value: 0 }, uRect: { value: new THREE.Vector4() }, uFront: { value: null }, uBack: { value: null },
        uHasBack: { value: 0 }, uBackFlip: { value: 0 }, uTile: { value: 0 }, uHijabCol: { value: new THREE.Vector3() },
        uHem: { value: new THREE.Vector4(9999, 9999, 9999, 1) }, uFace: { value: new THREE.Vector4(9999, 9999, 0, 0) }, uChin: { value: 9999 },
        ...extra,
      },
    });
  }

  /** scene = { body, items, tuck, look, hijab } (items with imageFile / backImageFile ready in the cache). */
  async setScene(s) {
    this.state = s;
    const needed = [...new Set(s.items.flatMap(it => [it.imageFile, it.backImageFile].filter(Boolean)))];
    const imgs = new Map(await Promise.all(needed.map(async f => [f, await this.getImage(f)])));
    if (this.state !== s) return; // superseded by a newer scene
    this._build(s, imgs);
  }

  _clear() {
    for (const o of this.objects) { this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    this.objects = [];
  }

  _add(mesh, material) {
    const m = new THREE.Mesh(geometryFrom(mesh), material);
    this.scene.add(m); this.objects.push(m);
  }

  _build(s, imgs) {
    this._clear();
    const g = this.geo = new BodyGeometry(s.body);
    const rings = buildBodyRings(g);
    const skin = skinColor(s.body.skinLight, s.body.skinWarm);
    this.uniformsCommon.uSkin.value.set(...skin);
    const bodyMat = this._material({ uMode: { value: 0 } });
    for (const r of rings.all()) this._add(tubeMesh(r), bodyMat.clone());

    const env = new Envelope();
    const wanted = new Set();
    const items = [...s.items].sort((a, b) => layer(a.category, s.tuck) - layer(b.category, s.tuck));
    for (const item of items) {
      const img = imgs.get(item.imageFile);
      if (!img) continue;
      const front = this._texture(item.imageFile, img.canvas); wanted.add(item.imageFile);
      let back = null, backIsPhoto = false;
      if (item.backImageFile) {
        const b = imgs.get(item.backImageFile);
        if (b) { back = this._texture(item.backImageFile, b.canvas); backIsPhoto = true; wanted.add(item.backImageFile); }
      }
      if (!back && !(item.category === 'BOTTOM' && img.sil.isPants)) {
        const k = item.imageFile + '#back';
        if (!this.textures.has(k)) this._texture(k, synthesizeBack(img.canvas));
        back = this.textures.get(k); wanted.add(k);
      }
      const aspect = img.canvas.width / img.canvas.height;
      const r = itemRect(item, aspect, g, img.sil);
      const rect = [r.x, g.h - r.y, r.w, r.h];
      const off = 0.45 + layer(item.category, s.tuck) * 0.55;
      const mat = this._material({
        uMode: { value: 1 }, uFront: { value: front }, uBack: { value: back ?? front },
        uHasBack: { value: back ? 1 : 0 }, uBackFlip: { value: backIsPhoto ? 1 : 0 },
        uRect: { value: new THREE.Vector4(...rect) },
      });
      for (const sh of garmentShells(item.category, rings, off, rect, img.sil, g)) {
        if (sh.rings.length < 2) continue;
        const enclosed = env.enclose(sh); env.add(enclosed);
        this._add(tubeMesh(enclosed.rings, enclosed.proj), mat);
      }
    }
    for (const [k, t] of this.textures) if (!wanted.has(k)) { t.dispose(); this.textures.delete(k); }

    if (s.hijab?.on) {
      const st = HIJAB_STYLES[Math.min(HIJAB_STYLES.length - 1, Math.max(0, s.hijab.style | 0))].id;
      const cuts = hijabCuts(g, st);
      const col = s.hijab.color >>> 0;
      const rgb = new THREE.Vector3(((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255);
      for (const sh of hijabShells(rings, g, st)) {
        const enclosed = env.enclose(sh);
        const mat = this._material({
          uMode: { value: 1 }, uTile: { value: 1 }, uHijabCol: { value: rgb },
          uHem: { value: sh.cut ? new THREE.Vector4(...cuts.hem) : new THREE.Vector4(9999, 9999, 9999, 1) },
          uFace: { value: sh.cut ? new THREE.Vector4(...cuts.face) : new THREE.Vector4(9999, 9999, 0, 0) },
          uChin: { value: sh.cut ? cuts.chin : 9999 },
        });
        this._add(tubeMesh(enclosed.rings, enclosed.proj), mat);
      }
    }
    this.render();
  }

  render() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this._draw(); });
  }

  _draw() {
    const s = this.state; if (!s) return;
    const L = look(s.look || {});
    this.bgMat.uniforms.uTop.value.set(...L.bd.top); this.bgMat.uniforms.uBot.value.set(...L.bd.bottom);
    this.floorMat.uniforms.uCol.value.set(...L.bd.floor);
    const u = this.uniformsCommon;
    u.uBgTop.value.set(...L.bd.top); u.uFloorCol.value.set(...L.bd.floor);
    u.uKey.value.set(...L.key); u.uFill.value.set(...L.fill); u.uKeyCol.value.set(...L.keyCol); u.uExposure.value = L.exposure;
    const h = this.geo ? this.geo.h : 170;
    this.floorMat.uniforms.uFloor.value.set(75, 22 * h / 170);
    const halfTan = Math.tan(28 / 2 * Math.PI / 180);
    const dist = Math.max(h * 0.6 / halfTan, 48 / (halfTan * this.camera.aspect)) / this.zoom;
    const ty = h * 0.5 + this.panY;
    const ex = Math.sin(this.yaw) * Math.cos(this.pitch) * dist, ey = ty + Math.sin(this.pitch) * dist, ez = Math.cos(this.yaw) * Math.cos(this.pitch) * dist;
    this.camera.position.set(ex, ey, ez); this.camera.lookAt(0, ty, 0); this.camera.updateProjectionMatrix();
    u.uEye.value.set(ex, ey, ez);
    for (const o of this.objects) { const mu = o.material.uniforms; for (const k in u) mu[k] = u[k]; }
    this.renderer.setClearColor(new THREE.Color(...L.bd.bottom), 1);
    this.renderer.render(this.scene, this.camera);
  }

  /** Small JPEG of the current view (for outfit thumbnails), front-on. */
  snapshot() {
    const saved = [this.yaw, this.pitch, this.zoom, this.panY];
    this.yaw = 0; this.pitch = 0.08; this.zoom = 1; this.panY = 0;
    this._draw();
    const w = 180, h = 300, c = document.createElement('canvas'); c.width = w; c.height = h;
    const src = this.canvas, sw = src.width, sh = src.height;
    const scale = Math.max(w / sw, h / sh) * 1.05;
    c.getContext('2d').drawImage(src, (w - sw * scale) / 2, (h - sh * scale) / 2, sw * scale, sh * scale);
    [this.yaw, this.pitch, this.zoom, this.panY] = saved; this._draw();
    return c.toDataURL('image/jpeg', 0.82);
  }
}
