// Everything stays on the device: app state as JSON and garment images as PNG blobs in IndexedDB.
import { defaultBody, Silhouette } from './body.js';

const DB = 'digital-closet', VER = 1;
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => { r.result.createObjectStore('state'); r.result.createObjectStore('images'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    const req = fn(s);
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}

export const defaultState = () => ({
  version: 1, items: [], outfits: [], body: defaultBody(),
  look: { themeMode: 0, accent: 0, backdrop: 0, exposure: 1, lightAngle: 35, warmth: 0.5 },
  hijab: { on: false, style: 0, color: 0xFF1F2A44 },
});

export async function loadState() {
  const s = await tx('state', 'readonly', st => st.get('main'));
  const d = defaultState();
  if (!s) return d;
  return { ...d, ...s, body: { ...d.body, ...s.body }, look: { ...d.look, ...s.look }, hijab: { ...d.hijab, ...s.hijab } };
}

let saveTimer = 0;
export function saveState(state, delay = 300) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => tx('state', 'readwrite', st => st.put(JSON.parse(JSON.stringify(state)), 'main')), delay);
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export async function putImage(canvas) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const name = uid() + '.png';
  await tx('images', 'readwrite', st => st.put(blob, name));
  return name;
}
export const getImageBlob = name => tx('images', 'readonly', st => st.get(name));
export const deleteImage = name => tx('images', 'readwrite', st => st.delete(name));
export const allImageNames = () => tx('images', 'readonly', st => st.getAllKeys());

// Decoded images + outline analysis, cached by file name (names change whenever an image changes).
const cache = new Map();
export function getImage(name) {
  if (!name) return Promise.resolve(null);
  if (!cache.has(name)) cache.set(name, (async () => {
    const blob = await getImageBlob(name);
    if (!blob) return null;
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    const url = URL.createObjectURL(blob);
    return { canvas: c, sil: Silhouette.of(c), url };
  })());
  return cache.get(name);
}

/** Ask the browser not to evict our data (Safari honours this best for home-screen apps). */
export async function requestPersistence() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}

// ---------- backup ----------

const blobToDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });

export async function exportBackup(state) {
  const images = {};
  const names = new Set(state.items.flatMap(i => [i.imageFile, i.backImageFile].filter(Boolean)));
  for (const n of names) { const b = await getImageBlob(n); if (b) images[n] = await blobToDataURL(b); }
  return new Blob([JSON.stringify({ app: 'digital-closet', state, images })], { type: 'application/json' });
}

export async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'digital-closet') throw new Error('Not a Digital Closet backup');
  for (const [n, url] of Object.entries(data.images || {})) {
    const blob = await (await fetch(url)).blob();
    await tx('images', 'readwrite', st => st.put(blob, n));
  }
  const d = defaultState();
  return { ...d, ...data.state };
}
