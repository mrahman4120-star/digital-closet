// Digital Closet — web app (iPhone / any browser). Everything is stored on the device.
import { CATEGORIES, HIJAB_STYLES, SKIN_PRESETS, skinColor, defaultBody, maleBody, femaleBody } from './body.js';
import { Viewer, BACKDROPS } from './render3d.js';
import * as store from './store.js';
import { loadPhoto, rotate90, autoCutout, removeBackgroundAi, removeBackgroundSimple, isAlreadyCutOut, warmUpModel } from './imagetools.js';

// ---------------- tiny DOM helper ----------------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
const $app = document.getElementById('app');
function toast(msg, ms = 2600) {
  const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), ms);
}
const hex = c => '#' + ((c >>> 0) & 0xFFFFFF).toString(16).padStart(6, '0');
const fromHex = s => (0xFF000000 | parseInt(s.slice(1), 16)) >>> 0;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------------- state ----------------
let S = store.defaultState();
const ui = { tab: 'closet', filter: null, mixCat: 'TOP', showOutfit: true, fitId: null, loadedOutfit: null, queue: [], editing: null };
let selection = [], tuck = false;
const save = (d) => { S.mix = { selection, tuck }; store.saveState(S, d); };
const item = id => S.items.find(i => i.id === id);
const selectedItems = () => selection.map(item).filter(Boolean);

const viewer = new Viewer(name => store.getImage(name));
function refreshViewer(bodyOnly = false) {
  viewer.setScene({ body: S.body, items: bodyOnly && !ui.showOutfit ? [] : selectedItems(), tuck, look: S.look, hijab: bodyOnly && !ui.showOutfit ? null : S.hijab });
}

// ---------------- theme ----------------
const ACCENTS = [
  { name: 'Plum', c: '#8C5A7A', d: '#E2B6D2' }, { name: 'Ocean', c: '#2F6690', d: '#9ECAF0' }, { name: 'Forest', c: '#3A6B47', d: '#A3D3AE' },
  { name: 'Terracotta', c: '#A0522D', d: '#FFB59A' }, { name: 'Graphite', c: '#4A4F57', d: '#C4C7CE' }, { name: 'Rose', c: '#B4546E', d: '#F2B8C6' },
];
function applyTheme() {
  const L = S.look;
  const dark = L.themeMode === 2 || (L.themeMode === 0 && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const a = ACCENTS[Math.min(ACCENTS.length - 1, L.accent | 0)];
  const acc = dark ? a.d : a.c;
  document.documentElement.style.setProperty('--accent', acc);
  document.documentElement.style.setProperty('--on-accent', dark ? '#1d1b1e' : '#fff');
  document.documentElement.style.setProperty('--accent-soft', `color-mix(in srgb, ${acc} ${dark ? 28 : 16}%, transparent)`);
  document.querySelector('meta[name=theme-color]').content = acc;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------------- render root ----------------
function render() {
  $app.replaceChildren(
    ui.tab === 'closet' ? closetScreen() : ui.tab === 'mix' ? mixScreen() : ui.tab === 'outfits' ? outfitsScreen() : bodyScreen(),
    h('nav', { class: 'tabs' }, ...[['closet', '👚', 'Closet'], ['mix', '✨', 'Mix & Try'], ['outfits', '📅', 'Outfits'], ['body', '🧍', 'Body']].map(([id, ico, label]) =>
      h('button', { class: ui.tab === id ? 'on' : '', onclick: () => { ui.tab = id; ui.fitId = null; render(); } }, h('span', { class: 'ico' }, ico), label))),
  );
}

// ---------------- Closet ----------------
function pickFiles({ capture = false, multiple = true } = {}) {
  return new Promise(res => {
    const inp = h('input', { type: 'file', accept: 'image/*', multiple, style: { display: 'none' } });
    if (capture) inp.setAttribute('capture', 'environment');
    inp.onchange = () => { res([...inp.files]); inp.remove(); };
    document.body.append(inp); inp.click();
  });
}
async function pasteImage() {
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) for (const t of it.types) if (t.startsWith('image/')) return [await it.getType(t)];
  } catch (e) { /* permission denied / unsupported */ }
  toast('No picture on the clipboard. On iPhone: touch and hold the garment in Photos, tap Copy, then Paste here.', 4500);
  return [];
}
function importFiles(files) { if (files.length) { ui.queue.push(...files); openEditor(); } }

function closetScreen() {
  const shown = S.items.filter(i => !ui.filter || i.category === ui.filter);
  const grid = shown.length ? h('div', { class: 'grid' }, shown.map(it => {
    const img = h('img', { alt: it.name });
    store.getImage(it.imageFile).then(r => { if (r) img.src = r.url; });
    return h('div', { class: 'card', onclick: () => { ui.editing = it.id; openEditor(); } },
      h('div', { class: 'thumb checker' }, img), h('div', { class: 'name' }, it.name));
  })) : h('div', { class: 'empty' }, 'No clothes here yet.', h('br'), 'Photograph each piece laid flat or hung on a plain background, or add photos from your library.');
  return h('div', { class: 'screen', style: { position: 'relative' } },
    h('div', { class: 'topbar' }, h('h1', {}, `My closet · ${S.items.length} items`), h('button', { class: 'iconbtn', title: 'Theme, lighting & backup', onclick: settingsSheet }, '⚙️')),
    h('div', { class: 'chips' },
      h('button', { class: 'chip' + (!ui.filter ? ' on' : ''), onclick: () => { ui.filter = null; render(); } }, 'All'),
      CATEGORIES.map(c => h('button', { class: 'chip' + (ui.filter === c.id ? ' on' : ''), onclick: () => { ui.filter = ui.filter === c.id ? null : c.id; render(); } },
        `${c.label} (${S.items.filter(i => i.category === c.id).length})`))),
    h('div', { class: 'scroll', style: { flex: 1 } }, grid),
    h('div', { class: 'fabs' },
      h('button', { class: 'fab alt', onclick: async () => importFiles(await pasteImage()) }, '📋 Paste cut-out'),
      h('button', { class: 'fab alt', onclick: async () => importFiles(await pickFiles()) }, '🖼️ Photos'),
      h('button', { class: 'fab', onclick: async () => importFiles(await pickFiles({ capture: true, multiple: false })) }, '📷 Camera'),
    ),
  );
}

// ---------------- Item editor ----------------
let lastCategory = 'TOP';
async function openEditor() {
  const existing = ui.editing ? item(ui.editing) : null;
  const file = existing ? null : ui.queue[0];
  if (!existing && !file) return;
  const st = { original: null, working: null, changed: !existing, back: null, backOriginal: null, backChanged: false, busy: 'Loading photo…' };
  let name = existing?.name ?? '', category = existing?.category ?? lastCategory;
  const root = h('div', { class: 'full' }); document.body.append(root);
  const close = () => { root.remove(); if (existing) ui.editing = null; else ui.queue.shift(); if (ui.queue.length && !existing) openEditor(); render(); };

  const draw = () => {
    const prev = h('div', { class: 'preview checker' });
    if (st.working) { const c = st.working; c.style.maxWidth = '96%'; c.style.maxHeight = '96%'; prev.append(c); }
    if (st.busy) prev.append(h('div', { class: 'busy' }, st.busy));
    const enabled = !st.busy && st.working;
    const backBox = h('div', { class: 'back-thumb checker' });
    if (st.back) { const c = st.back; c.style.maxWidth = '92%'; c.style.maxHeight = '92%'; backBox.append(c); } else backBox.append('None');
    root.replaceChildren(
      h('div', { class: 'topbar' },
        h('button', { class: 'iconbtn', onclick: close }, '←'),
        h('h1', {}, existing ? 'Edit item' : ui.queue.length > 1 ? `New item (${ui.queue.length} to go)` : 'New item'),
        existing ? h('button', { class: 'iconbtn', onclick: async () => {
          if (!confirm(`Delete ${existing.name}? It is removed from your closet and outfits. This can't be undone.`)) return;
          S.items = S.items.filter(i => i.id !== existing.id); selection = selection.filter(i => i !== existing.id);
          S.outfits.forEach(o => o.itemIds = o.itemIds.filter(i => i !== existing.id));
          store.deleteImage(existing.imageFile); if (existing.backImageFile) store.deleteImage(existing.backImageFile);
          save(0); close();
        } }, '🗑️') : (ui.queue.length > 1 ? h('button', { class: 'btn ghost', onclick: () => { ui.queue = [ui.queue[0]]; close(); } }, 'Skip all') : null)),
      h('div', { class: 'scroll', style: { flex: 1 } },
        prev,
        h('div', { class: 'wrap' },
          h('button', { class: 'btn outline', disabled: !enabled, onclick: () => run(async () => removeBackgroundAi(st.original), 'Removing background (AI)…') }, 'AI cut-out'),
          h('button', { class: 'btn outline', disabled: !enabled, onclick: () => run(async () => removeBackgroundSimple(st.original)) }, 'Plain-background cut-out'),
          h('button', { class: 'btn outline', disabled: !enabled, onclick: () => { st.working = rotate90(st.working); st.original = rotate90(st.original); st.changed = true; draw(); } }, '↻ Rotate'),
          h('button', { class: 'btn outline', disabled: !enabled || st.working === st.original, onclick: () => { st.working = st.original; draw(); } }, 'Undo cut-out')),
        h('div', { class: 'label', style: { padding: '10px 16px 4px' } }, 'Back of the garment (optional, used by the 3D view)'),
        h('div', { class: 'row', style: { padding: '0 14px' } }, backBox,
          h('div', { class: 'wrap', style: { padding: 0 } },
            h('button', { class: 'btn outline', disabled: !!st.busy, onclick: async () => addBack(await pickFiles({ capture: true, multiple: false })) }, 'Camera'),
            h('button', { class: 'btn outline', disabled: !!st.busy, onclick: async () => addBack(await pickFiles({ multiple: false })) }, 'Photos'),
            st.back ? h('button', { class: 'btn ghost', onclick: () => { st.back = st.backOriginal = null; st.backChanged = true; draw(); } }, 'Remove') : null)),
        h('div', { class: 'label', style: { padding: '12px 16px 4px' } }, 'Category'),
        h('div', { class: 'wrap' }, CATEGORIES.map(c => h('button', { class: 'chip' + (category === c.id ? ' on' : ''), onclick: () => { category = c.id; draw(); } }, c.single))),
        h('input', { class: 'field', placeholder: 'Name (e.g. Blue linen shirt)', value: name, oninput: e => { name = e.target.value; } }),
        h('div', { class: 'row', style: { padding: '8px 14px 30px' } },
          h('button', { class: 'btn outline', style: { flex: 1 }, onclick: close }, existing ? 'Cancel' : 'Discard'),
          h('button', { class: 'btn', style: { flex: 1 }, disabled: !enabled, onclick: saveItem }, 'Save')),
      ),
    );
  };
  async function run(fn, msg = 'Removing background…') {
    st.busy = msg; draw();
    try { st.working = await fn(); st.changed = true; } catch (e) { toast('That method did not work here: ' + (e.message || e)); }
    st.busy = null; draw();
  }
  async function addBack(files) {
    if (!files.length) return;
    st.busy = 'Loading back photo…'; draw();
    try {
      st.backOriginal = await loadPhoto(files[0]);
      st.back = isAlreadyCutOut(st.backOriginal) ? st.backOriginal : await autoCutout(st.backOriginal, m => { st.busy = m; draw(); });
      st.backChanged = true;
    } catch (e) { toast('Could not open that image'); }
    st.busy = null; draw();
  }
  async function saveItem() {
    st.busy = 'Saving…'; draw();
    lastCategory = category;
    const clean = name.trim() || CATEGORIES.find(c => c.id === category).single;
    const newFile = st.changed || !existing ? await store.putImage(st.working) : null;
    const newBack = st.backChanged && st.back ? await store.putImage(st.back) : null;
    if (!existing) {
      S.items.unshift({ id: store.uid(), name: clean, category, imageFile: newFile, backImageFile: newBack, scale: 1, dx: 0, dy: 0, createdAt: Date.now() });
    } else {
      const old = { ...existing };
      Object.assign(existing, { name: clean, category });
      if (newFile) { Object.assign(existing, { imageFile: newFile, scale: 1, dx: 0, dy: 0 }); store.deleteImage(old.imageFile); }
      else if (old.category !== category) Object.assign(existing, { scale: 1, dx: 0, dy: 0 });
      if (st.backChanged) { existing.backImageFile = newBack; if (old.backImageFile) store.deleteImage(old.backImageFile); }
    }
    save(0); close();
  }

  draw();
  try {
    if (existing) {
      const r = await store.getImage(existing.imageFile);
      st.original = st.working = r.canvas;
      if (existing.backImageFile) { const b = await store.getImage(existing.backImageFile); if (b) st.back = st.backOriginal = b.canvas; }
      st.busy = null; draw();
    } else {
      st.original = st.working = await loadPhoto(file);
      if (isAlreadyCutOut(st.original)) { st.busy = null; draw(); } // already cut out (e.g. iPhone "lift subject")
      else { st.busy = null; await run(() => autoCutout(st.original, m => { st.busy = m; draw(); })); }
    }
  } catch (e) { toast('Could not open that image'); close(); }
}

// ---------------- Mix & Try ----------------
function toggle(it) {
  if (selection.includes(it.id)) { selection = selection.filter(i => i !== it.id); if (ui.fitId === it.id) ui.fitId = null; }
  else {
    const conflicts = it.category === 'ACCESSORY' ? [] : it.category === 'DRESS' ? ['DRESS', 'TOP', 'BOTTOM'] : ['TOP', 'BOTTOM'].includes(it.category) ? [it.category, 'DRESS'] : [it.category];
    selection = selection.filter(id => !conflicts.includes(item(id)?.category));
    selection.push(it.id);
  }
  save(); render();
}
function shuffle() {
  const by = c => S.items.filter(i => i.category === c), pick = a => a.length ? a[(Math.random() * a.length) | 0].id : null;
  selection = []; ui.loadedOutfit = null; ui.fitId = null;
  const dresses = by('DRESS'), separates = by('TOP').length && by('BOTTOM').length;
  if (dresses.length && (!separates || Math.random() < 0.3)) selection.push(pick(dresses));
  else selection.push(pick(by('TOP')), pick(by('BOTTOM')));
  selection.push(pick(by('SHOES')));
  if (Math.random() < 0.5) selection.push(pick(by('OUTERWEAR')));
  selection = selection.filter(Boolean); save(); render();
}
function slider(label, value, min, max, step, text, oninput) {
  const val = h('span', {}, text(value));
  return h('div', { class: 'slider' },
    h('div', { class: 'top' }, h('span', {}, label), val),
    h('input', { type: 'range', min, max, step, value, oninput: e => { const v = parseFloat(e.target.value); val.textContent = text(v); oninput(v); } }));
}

function mixScreen() {
  const sel = selectedItems();
  const loaded = ui.loadedOutfit ? S.outfits.find(o => o.id === ui.loadedOutfit) : null;
  const vbox = h('div', { class: 'viewerbox' },
    h('div', { class: 'overlay-tr' },
      h('button', { class: 'chip' + (tuck ? ' on' : ''), onclick: () => { tuck = !tuck; save(); render(); } }, 'Tuck in top'),
      h('button', { class: 'chip', onclick: settingsSheet }, 'Lighting')),
    h('div', { class: 'hint' }, 'Drag to turn · pinch to zoom · double-tap to reset'));
  const fit = ui.fitId ? item(ui.fitId) : null;
  const hj = S.hijab;
  const named = HIJAB_COLORS.find(([, c]) => c === (hj.color >>> 0));
  const cat = CATEGORIES.find(c => c.id === ui.mixCat);
  const inCat = S.items.filter(i => i.category === ui.mixCat);
  const panel = h('div', { class: 'panel scroll', style: { maxHeight: '52dvh' } },
    sel.length ? h('div', { class: 'chips' }, h('span', { class: 'label' }, 'Fit:'),
      sel.map(it => h('button', { class: 'chip' + (ui.fitId === it.id ? ' on' : ''), onclick: () => { ui.fitId = ui.fitId === it.id ? null : it.id; render(); } }, it.name))) : null,
    fit ? h('div', { class: 'sliders', style: { paddingTop: 0, paddingBottom: 4 } },
      slider('Size', fit.scale ?? 1, 0.5, 2, 0.01, v => `${Math.round(v * 100)}%`, v => { fit.scale = v; save(400); refreshViewer(); }),
      slider('Up / down', fit.dy ?? 0, -25, 25, 0.5, v => `${v.toFixed(1)} cm`, v => { fit.dy = v; save(400); refreshViewer(); }),
      slider('Left / right', fit.dx ?? 0, -15, 15, 0.5, v => `${v.toFixed(1)} cm`, v => { fit.dx = v; save(400); refreshViewer(); }),
      h('button', { class: 'btn ghost', onclick: () => { Object.assign(fit, { scale: 1, dx: 0, dy: 0 }); save(); render(); } }, 'Reset fit')) : null,
    h('div', { class: 'chips' },
      h('button', { class: 'chip' + (hj.on ? ' on' : ''), onclick: () => { hj.on = !hj.on; save(); render(); } }, '🧕 Hijab'),
      hj.on ? HIJAB_STYLES.map((s, i) => h('button', { class: 'chip' + (hj.style === i ? ' on' : ''), title: s.hint, onclick: () => { hj.style = i; save(); render(); } }, s.label)) : null),
    hj.on ? h('div', { class: 'chips', style: { alignItems: 'center' } },
      h('span', { class: 'label', style: { width: '74px' } }, named ? named[0] : 'Custom'),
      h('label', { class: 'swatch rainbow' + (named ? '' : ' on'), title: 'Any colour' },
        h('input', { type: 'color', value: hex(hj.color), oninput: e => { hj.color = fromHex(e.target.value); save(); refreshViewer(); } })),
      HIJAB_COLORS.map(([n, c]) => h('button', { class: 'swatch' + (hj.color >>> 0 === c ? ' on' : ''), title: n, style: { background: hex(c) }, onclick: () => { hj.color = c; save(); render(); } }))) : null,
    h('div', { class: 'chips' }, CATEGORIES.map(c => h('button', { class: 'chip' + (ui.mixCat === c.id ? ' on' : ''), onclick: () => { ui.mixCat = c.id; render(); } },
      c.label + (sel.some(i => i.category === c.id) ? ' ✓' : '')))),
    inCat.length ? h('div', { class: 'strip' }, inCat.map(it => {
      const img = h('img', { alt: it.name }); store.getImage(it.imageFile).then(r => { if (r) img.src = r.url; });
      return h('div', { class: 'tile checker' + (selection.includes(it.id) ? ' on' : ''), title: it.name, onclick: () => toggle(it) }, img);
    })) : h('div', { class: 'empty', style: { padding: '24px' } }, `No ${cat.label.toLowerCase()} yet. Add some in Closet.`),
  );
  const scr = h('div', { class: 'screen' },
    h('div', { class: 'topbar' }, h('h1', {}, loaded?.name ?? 'New outfit'),
      h('button', { class: 'btn ghost', disabled: !S.items.length, onclick: shuffle }, 'Shuffle'),
      h('button', { class: 'btn ghost', disabled: !sel.length, onclick: () => { selection = []; ui.fitId = null; ui.loadedOutfit = null; save(); render(); } }, 'Clear'),
      h('button', { class: 'btn', disabled: !sel.length && !hj.on, onclick: () => saveOutfitSheet(loaded) }, 'Save')),
    h('div', { class: 'mixwrap', style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } }, vbox, panel),
  );
  queueMicrotask(() => { viewer.attach(vbox); refreshViewer(); });
  return scr;
}

export const HIJAB_COLORS = [
  ['Black', 0xFF111111], ['Charcoal', 0xFF36363A], ['Grey', 0xFF8A8A8E], ['Silver', 0xFFC4C4C8], ['White', 0xFFF6F4EF], ['Ivory', 0xFFF1EBDD],
  ['Cream', 0xFFEADFC8], ['Beige', 0xFFD8C6A8], ['Sand', 0xFFC9B08C], ['Taupe', 0xFF9E8B7A], ['Camel', 0xFFB58A5A], ['Mocha', 0xFF7B5A46],
  ['Chocolate', 0xFF4A2E22], ['Blush', 0xFFF0C9C3], ['Dusty pink', 0xFFD8A7A7], ['Rose', 0xFFC4767F], ['Mauve', 0xFF9C6B88], ['Lilac', 0xFFC6B3DE],
  ['Lavender', 0xFF9F8AC4], ['Plum', 0xFF6A3A63], ['Aubergine', 0xFF3E2340], ['Peach', 0xFFF2B99A], ['Coral', 0xFFE07A62], ['Terracotta', 0xFFB45A3C],
  ['Rust', 0xFF96492B], ['Red', 0xFFB3202F], ['Burgundy', 0xFF7A1F33], ['Maroon', 0xFF5A1825], ['Powder blue', 0xFFBFD4E6], ['Sky', 0xFF8FB4D8],
  ['Denim', 0xFF4F6F96], ['Royal', 0xFF2A4BA0], ['Navy', 0xFF1F2A44], ['Midnight', 0xFF141A2B], ['Teal', 0xFF2C7A7B], ['Mint', 0xFFB5DCCB],
  ['Sage', 0xFF9AAE8F], ['Olive', 0xFF6B6B3A], ['Emerald', 0xFF1F6B52], ['Forest', 0xFF234432], ['Butter', 0xFFF2E2A0], ['Mustard', 0xFFC9A227],
  ['Ochre', 0xFFB07D2B],
].map(([n, c]) => [n, c >>> 0]);

function sheet(title, ...content) {
  const s = h('div', { class: 'sheet', onclick: e => { if (e.target === s) s.remove(); } }, h('div', { class: 'body' }, h('h2', {}, title), ...content));
  document.body.append(s);
  return s;
}

function saveOutfitSheet(loaded) {
  const d = new Date();
  let name = loaded?.name ?? `Outfit ${d.toLocaleString(undefined, { month: 'short' })} ${d.getDate()}`;
  let date = loaded?.date ?? today(), scheduled = !!(loaded?.date ?? true);
  const doSave = overwrite => {
    const thumb = viewer.snapshot();
    const data = { name: name.trim() || `Outfit ${S.outfits.length + 1}`, itemIds: [...selection], date: scheduled ? date : null, tuckIn: tuck, hijab: { ...S.hijab }, thumb };
    if (overwrite && loaded) Object.assign(loaded, data);
    else { const o = { id: store.uid(), createdAt: Date.now(), ...data }; S.outfits.unshift(o); ui.loadedOutfit = o.id; }
    save(0); s.remove(); render(); toast('Outfit saved');
  };
  const s = sheet('Save outfit',
    h('input', { class: 'field', style: { margin: '6px 0', width: '100%' }, value: name, oninput: e => { name = e.target.value; } }),
    h('label', { class: 'row', style: { margin: '8px 0' } }, h('input', { type: 'checkbox', checked: scheduled, onchange: e => { scheduled = e.target.checked; } }), 'Plan it for a day'),
    h('input', { class: 'field', type: 'date', style: { margin: '6px 0', width: '100%' }, value: date, onchange: e => { date = e.target.value; } }),
    h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } },
      h('button', { class: 'btn ghost', onclick: () => s.remove() }, 'Cancel'),
      loaded ? h('button', { class: 'btn outline', onclick: () => doSave(false) }, 'Save as new') : null,
      h('button', { class: 'btn', onclick: () => doSave(!!loaded) }, loaded ? 'Update' : 'Save')));
}

// ---------------- Outfits ----------------
function outfitsScreen() {
  const t = today();
  const list = [...S.outfits].sort((a, b) => (b.date === t) - (a.date === t) || (b.date ?? '').localeCompare(a.date ?? '') || b.createdAt - a.createdAt);
  return h('div', { class: 'screen' },
    h('div', { class: 'topbar' }, h('h1', {}, 'Outfits')),
    h('div', { class: 'scroll', style: { flex: 1, paddingBottom: '20px' } },
      list.length ? list.map(o => {
        const isToday = o.date === t;
        const pieces = o.itemIds.map(item).filter(Boolean);
        const pretty = o.date ? new Date(o.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Not scheduled';
        return h('div', { class: 'outfit' + (isToday ? ' today' : '') },
          o.thumb ? h('img', { src: o.thumb, alt: '' }) : h('div', { style: { width: '90px', height: '150px', borderRadius: '10px', background: '#333' } }),
          h('div', { class: 'meta' },
            isToday ? h('div', { class: 'tag' }, 'TODAY') : null,
            h('b', {}, o.name), h('small', {}, `${pretty} · ${pieces.length} pieces${o.hijab?.on ? ' · hijab' : ''}`),
            h('div', { class: 'row', style: { marginTop: '8px', flexWrap: 'wrap' } },
              h('button', { class: 'btn', onclick: () => {
                selection = pieces.map(p => p.id); tuck = !!o.tuckIn;
                S.hijab = o.hijab?.on ? { ...o.hijab } : { ...S.hijab, on: false };
                ui.loadedOutfit = o.id; ui.tab = 'mix'; save(); render();
              } }, 'Open'),
              !isToday ? h('button', { class: 'btn outline', onclick: () => { o.date = t; save(0); render(); } }, 'Wear today') : null,
              h('button', { class: 'btn ghost', onclick: () => { if (confirm(`Delete "${o.name}"? The clothes stay in your closet.`)) { S.outfits = S.outfits.filter(x => x !== o); save(0); render(); } } }, 'Delete'))));
      }) : h('div', { class: 'empty' }, 'No saved outfits yet. Build one in Mix & Try and tap Save.')));
}

// ---------------- Body ----------------
const cmIn = cm => `${Math.round(cm)} cm · ${(cm / 2.54).toFixed(1)} in`;
const heightLabel = cm => { const t = Math.round(cm / 2.54); return `${Math.round(cm)} cm · ${(t / 12) | 0}'${t % 12}"`; };
function bodyScreen() {
  const b = S.body;
  const set = (k, v) => { b[k] = v; save(400); refreshViewer(true); };
  const vbox = h('div', { class: 'viewerbox' },
    h('div', { class: 'overlay-tr' },
      h('button', { class: 'chip' + (ui.showOutfit ? ' on' : ''), onclick: () => { ui.showOutfit = !ui.showOutfit; render(); } }, 'Show outfit'),
      h('button', { class: 'chip', onclick: settingsSheet }, 'Lighting')));
  const presetSkin = SKIN_PRESETS.map(([l, w]) => {
    const [r, g, bb] = skinColor(l, w).map(v => Math.round(v * 255));
    return h('button', { class: 'swatch' + (Math.abs(b.skinLight - l) < 0.01 && Math.abs(b.skinWarm - w) < 0.01 ? ' on' : ''), style: { width: '36px', height: '36px', background: `rgb(${r},${g},${bb})` },
      onclick: () => { b.skinLight = l; b.skinWarm = w; save(); render(); } });
  });
  const scr = h('div', { class: 'screen' },
    h('div', { class: 'mixwrap', style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } }, vbox,
      h('div', { class: 'panel scroll', style: { maxHeight: '50dvh' } },
        h('div', { class: 'row', style: { padding: '10px 16px 0' } }, h('b', { style: { flex: 1, fontSize: '17px' } }, 'Body'),
          h('button', { class: 'btn outline', onclick: () => { S.body = { ...maleBody(), skinLight: b.skinLight, skinWarm: b.skinWarm }; save(); render(); } }, 'Male'),
          h('button', { class: 'btn outline', onclick: () => { S.body = { ...femaleBody(), skinLight: b.skinLight, skinWarm: b.skinWarm }; save(); render(); } }, 'Female')),
        h('div', { class: 'sliders' },
          slider('Build', b.sex, 0, 1, 0.01, v => v < 0.2 ? 'Masculine' : v > 0.8 ? 'Feminine' : 'In between', v => set('sex', v)),
          slider('Height', b.heightCm, 140, 205, 0.5, heightLabel, v => set('heightCm', v)),
          slider('Shoulder width', b.shoulderCm, 32, 56, 0.5, cmIn, v => set('shoulderCm', v)),
          slider('Chest / bust', b.chestCm, 70, 140, 0.5, cmIn, v => set('chestCm', v)),
          slider('Bust shape (feminine build)', b.bust, 0, 1, 0.01, v => `${Math.round(v * 100)}%`, v => set('bust', v)),
          slider('Waist', b.waistCm, 55, 140, 0.5, cmIn, v => set('waistCm', v)),
          slider('Hips', b.hipsCm, 70, 150, 0.5, cmIn, v => set('hipsCm', v)),
          slider('Thigh', b.thighCm, 40, 80, 0.5, cmIn, v => set('thighCm', v)),
          slider('Upper arm', b.armCm, 20, 45, 0.5, cmIn, v => set('armCm', v)),
          slider('Leg length (inseam)', b.legRatio, 0.4, 0.52, 0.001, v => cmIn(v * b.heightCm), v => set('legRatio', v)),
          h('div', { class: 'label', style: { margin: '12px 0 6px' } }, 'Skin'),
          h('div', { class: 'row', style: { flexWrap: 'wrap' } }, presetSkin),
          slider('Skin tone', b.skinLight, 0, 1, 0.01, v => v < 0.35 ? 'Deep' : v < 0.65 ? 'Medium' : 'Light', v => set('skinLight', v)),
          slider('Undertone', b.skinWarm, 0, 1, 0.01, v => v < 0.35 ? 'Cool' : v < 0.65 ? 'Neutral' : 'Warm', v => set('skinWarm', v)),
          h('button', { class: 'btn ghost', onclick: () => { S.body = { ...defaultBody(), skinLight: b.skinLight, skinWarm: b.skinWarm }; save(); render(); } }, 'Reset measurements')))));
  queueMicrotask(() => { viewer.attach(vbox); refreshViewer(true); });
  return scr;
}

// ---------------- Settings: theme, lighting, backup ----------------
function settingsSheet() {
  const L = S.look;
  const upd = () => { save(); applyTheme(); refreshViewer(ui.tab === 'body'); };
  let s;
  const redraw = () => { s?.remove(); s = build(); };
  const build = () => sheet('Theme & lighting',
    h('h3', {}, 'App theme'),
    h('div', { class: 'row' }, ['Phone', 'Light', 'Dark'].map((n, i) => h('button', { class: 'chip' + (L.themeMode === i ? ' on' : ''), onclick: () => { L.themeMode = i; upd(); redraw(); } }, n))),
    h('h3', {}, 'Accent colour'),
    h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '12px' } }, ACCENTS.map((a, i) =>
      h('button', { class: 'accent-dot' + (L.accent === i ? ' on' : ''), title: a.name, style: { background: `linear-gradient(135deg, ${a.c}, ${a.d})` }, onclick: () => { L.accent = i; upd(); redraw(); } }))),
    h('h3', {}, '3D backdrop'),
    h('div', { class: 'row', style: { flexWrap: 'wrap' } }, BACKDROPS.map((b, i) => {
      const c = v => `rgb(${v.map(x => Math.round(x * 255)).join(',')})`;
      return h('button', { class: 'chip' + (L.backdrop === i ? ' on' : ''), onclick: () => { L.backdrop = i; upd(); redraw(); } },
        h('span', { style: { display: 'inline-block', width: '14px', height: '14px', borderRadius: '50%', marginRight: '6px', verticalAlign: '-2px', background: `linear-gradient(${c(b.top)}, ${c(b.bottom)})` } }), b.name);
    })),
    slider('Brightness', L.exposure, 0.5, 1.6, 0.01, v => `${Math.round(v * 100)}%`, v => { L.exposure = v; upd(); }),
    slider('Light direction', L.lightAngle, -180, 180, 1, v => v < -100 ? 'Behind left' : v < -20 ? 'Left' : v <= 20 ? 'Front' : v <= 100 ? 'Right' : 'Behind right', v => { L.lightAngle = v; upd(); }),
    slider('Light colour', L.warmth, 0, 1, 0.01, v => v < 0.35 ? 'Cool daylight' : v > 0.65 ? 'Warm' : 'Neutral', v => { L.warmth = v; upd(); }),
    h('button', { class: 'btn ghost', onclick: () => { Object.assign(L, { backdrop: 0, exposure: 1, lightAngle: 35, warmth: 0.5 }); upd(); redraw(); } }, 'Reset lighting'),
    h('h3', {}, 'Backup'),
    h('p', { class: 'small' }, 'Your closet lives only on this device. Add the app to your Home Screen so Safari keeps it, and save a backup now and then (it also moves your closet to a new phone).'),
    h('div', { class: 'row', style: { flexWrap: 'wrap' } },
      h('button', { class: 'btn outline', onclick: async () => {
        const blob = await store.exportBackup(S);
        const file = new File([blob], `digital-closet-${today()}.json`, { type: 'application/json' });
        if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Digital Closet backup' }); return; } catch { /* cancelled */ } }
        const a = h('a', { href: URL.createObjectURL(blob), download: file.name }); a.click();
      } }, 'Save backup'),
      h('button', { class: 'btn outline', onclick: async () => {
        const [f] = await new Promise(res => { const i = h('input', { type: 'file', accept: '.json,application/json' }); i.onchange = () => res([...i.files]); i.click(); });
        if (!f) return;
        if (!confirm('Replace this closet with the backup?')) return;
        try { S = await store.importBackup(f); selection = []; save(0); applyTheme(); s.remove(); render(); toast('Backup restored'); } catch (e) { toast('Could not read that backup: ' + e.message); }
      } }, 'Restore backup')),
    h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: () => s.remove() }, 'Done')));
  s = build();
}

// Test hook (used by automated checks; harmless otherwise).
window.__closet = { importFiles, state: () => S, render };

// ---------------- start ----------------
(async () => {
  S = await store.loadState();
  selection = (S.mix?.selection ?? []).filter(id => item(id)); tuck = !!S.mix?.tuck;
  applyTheme(); render();
  store.requestPersistence();
  setTimeout(warmUpModel, 1500); // fetch & compile the cut-out model in the background
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
