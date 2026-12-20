// Photo loading and cut-out helpers. Port of the Android app's ImageTools.kt.
import * as ort from '../vendor/ort/ort.wasm.min.mjs';

export const STORE_MAX = 1200;

/** File/Blob → canvas no larger than maxDim (browsers apply the photo's EXIF rotation). */
export async function loadPhoto(blob, maxDim = STORE_MAX) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
  const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

export function rotate90(src) {
  const c = document.createElement('canvas'); c.width = src.height; c.height = src.width;
  const ctx = c.getContext('2d'); ctx.translate(c.width, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(src, 0, 0);
  return c;
}

export function trimTransparent(src, pad = 4) {
  const w = src.width, h = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) {
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (maxX < 0) return src;
  const l = Math.max(0, minX - pad), t = Math.max(0, minY - pad), r = Math.min(w - 1, maxX + pad), b = Math.min(h - 1, maxY + pad);
  const c = document.createElement('canvas'); c.width = r - l + 1; c.height = b - t + 1;
  c.getContext('2d').drawImage(src, l, t, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}

/** True if the picture already has a transparent background (e.g. an iPhone "lift subject" cut-out). */
export function isAlreadyCutOut(src) {
  const w = src.width, h = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let clear = 0, n = 0;
  const a = (x, y) => d[(y * w + x) * 4 + 3];
  for (let x = 0; x < w; x += Math.max(1, (w / 40) | 0)) { n += 2; if (a(x, 0) < 20) clear++; if (a(x, h - 1) < 20) clear++; }
  for (let y = 0; y < h; y += Math.max(1, (h / 40) | 0)) { n += 2; if (a(0, y) < 20) clear++; if (a(w - 1, y) < 20) clear++; }
  return clear > n * 0.6;
}

/** No-model fallback: flood-fills the background from the border (plain bed / floor / wall). */
export function removeBackgroundSimple(src, tol = 40) {
  const w = src.width, h = src.height;
  const ctx0 = src.getContext('2d', { willReadFrequently: true });
  const img = ctx0.getImageData(0, 0, w, h), d = img.data;
  let sr = 0, sg = 0, sb = 0, n = 0;
  const addB = i => { sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; n++; };
  for (let x = 0; x < w; x++) { addB(x); addB((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { addB(y * w); addB(y * w + w - 1); }
  const mr = sr / n, mg = sg / n, mb = sb / n;
  const distM = i => Math.abs(d[i * 4] - mr) + Math.abs(d[i * 4 + 1] - mg) + Math.abs(d[i * 4 + 2] - mb);
  const dist = (i, j) => Math.abs(d[i * 4] - d[j * 4]) + Math.abs(d[i * 4 + 1] - d[j * 4 + 1]) + Math.abs(d[i * 4 + 2] - d[j * 4 + 2]);
  const bg = new Uint8Array(w * h), stack = new Int32Array(w * h);
  let sp = 0;
  const seed = i => { if (!bg[i] && distM(i) < tol * 3) { bg[i] = 1; stack[sp++] = i; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (sp > 0) {
    const i = stack[--sp], x = i % w, y = (i / w) | 0;
    const visit = j => { if (!bg[j] && dist(j, i) < tol && distM(j) < tol * 3) { bg[j] = 1; stack[sp++] = j; } };
    if (x > 0) visit(i - 1); if (x < w - 1) visit(i + 1); if (y > 0) visit(i - w); if (y < h - 1) visit(i + w);
  }
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) { d[i * 4 + 3] = 0; continue; }
    const x = i % w, y = (i / w) | 0;
    let nb = 0;
    if (x > 0 && bg[i - 1]) nb++; if (x < w - 1 && bg[i + 1]) nb++; if (y > 0 && bg[i - w]) nb++; if (y < h - 1 && bg[i + w]) nb++;
    if (nb >= 2) d[i * 4 + 3] = 0x90;
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(img, 0, 0);
  return trimTransparent(c);
}

// ---------- AI cut-out: bundled U²-Net ("silueta", Apache-2.0) via ONNX Runtime Web, on-device ----------

ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href;
ort.env.wasm.numThreads = 1; // works without cross-origin isolation (any static host)
let sessionP = null;
const session = () => sessionP ??= ort.InferenceSession.create(new URL('../models/silueta.onnx', import.meta.url).href, { executionProviders: ['wasm'] });

/** Starts downloading/compiling the model in the background (first use only). */
export function warmUpModel() { session().catch(() => { sessionP = null; }); }

export async function removeBackgroundAi(src) {
  const S = 320, s = await session();
  const small = document.createElement('canvas'); small.width = S; small.height = S;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(src, 0, 0, S, S);
  const px = sctx.getImageData(0, 0, S, S).data;
  let maxV = 1;
  for (let i = 0; i < S * S; i++) maxV = Math.max(maxV, px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225], plane = S * S;
  const input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) input[c * plane + i] = (px[i * 4 + c] / maxV - mean[c]) / std[c];
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, S, S]) });
  const pred = out[s.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity;
  for (const v of pred) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const range = Math.max(hi - lo, 1e-6);
  const m = sctx.createImageData(S, S);
  for (let i = 0; i < plane; i++) {
    const a = Math.round(Math.min(1, Math.max(0, ((pred[i] - lo) / range - 0.08) / 0.84)) * 255);
    m.data[i * 4] = m.data[i * 4 + 1] = m.data[i * 4 + 2] = 255; m.data[i * 4 + 3] = a;
  }
  sctx.putImageData(m, 0, 0);
  // Apply the (upscaled, smoothed) mask as alpha.
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(small, 0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-in';
  ctx.drawImage(src, 0, 0);
  return trimTransparent(c);
}

/** Best available: AI model, else the plain-background fill. Never a dead end. */
export async function autoCutout(src, onStatus = () => {}) {
  onStatus('Removing background…');
  try { return await removeBackgroundAi(src); } catch (e) { console.warn('AI cut-out failed', e); }
  return removeBackgroundSimple(src);
}
