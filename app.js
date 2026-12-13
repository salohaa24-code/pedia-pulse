import { analyzeTrend, categorize, thresholds, CATEGORY_AR, fallbackSummary, CONFIDENCE_AR } from './trend.js';
import { SimulatedDevice, SerialDevice, SITES } from './device.js';

/* ============================== helpers ============================== */
const $main = document.getElementById('main');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Safe element builder: strings become text nodes, never HTML. */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const kid of kids.flat()) if (kid) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}

const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM8.5 13.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  chip: 'M6 6h12v12H6zM10 10h4v4h-4zM9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5',
  nail: 'M8 22V10a4 4 0 0 1 8 0v12M10 10.5a2 2 0 0 1 4 0V13h-4z',
  hand: 'M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 10.5v-6a1.5 1.5 0 0 1 3 0v6M13 10.5V5.5a1.5 1.5 0 0 1 3 0V11M16 11V8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.2a6 6 0 0 1-4.8-2.4L3.4 15.2a1.5 1.5 0 0 1 2.3-1.9L7 14.6',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6 6 18',
  alert: 'M12 3.5 2.5 20h19zM12 10v4.5M12 17.2v.1',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  pin: 'M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM9.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  leaf: 'M5 19C5 10 11 5 20 5c0 9-5 14.5-13.5 15M5 19l7.5-7.5',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  plus: 'M12 5v14M5 12h14',
  target: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M7.5 12a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  power: 'M12 3v8M7 6.3a7 7 0 1 0 10 0',
  plug: 'M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5',
  flask: 'M9 3h6M10 3v6L4.6 18.8A1.5 1.5 0 0 0 5.9 21h12.2a1.5 1.5 0 0 0 1.3-2.2L14 9V3M7 15h10',
  arrow: 'M19 12H5M11 6l-6 6 6 6',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  scale: 'M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0zM8 21h8',
  info: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v6M12 7.5v.1',
  sprout: 'M12 21v-9M12 12C12 8 9 6 5 6c0 4 3 6 7 6zM12 14c0-3 2.5-5 6-5 0 3-2.5 5-6 5z',
  stetho: 'M6 3v6a4 4 0 0 0 8 0V3M10 13v2a5 5 0 0 0 10 0v-2M18 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
};
function ic(name, cls = 'ic') {
  return s('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    s('path', { d: ICONS[name] || ICONS.info }));
}

let toastTimer;
function toast(msg, ms = 3200) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

const fmtDate = (d) => new Date(d).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
const fmtNum = (n, d = 1) => (n === null || n === undefined ? '-' : Number(n).toFixed(d));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const SITE_AR = { nail: 'ضافر الإيد', palm: 'كف الإيد', eyelid: 'باطن الجفن السفلي' };
const SITE_IC = { nail: 'nail', palm: 'hand', eyelid: 'eye' };
const SITE_HINT = {
  nail: 'قرّب الكاميرا من ضوافر إيدك، ومن غير مناكير.',
  palm: 'افتح كف إيدك قدام الكاميرا في نور النهار.',
  eyelid: 'شدّ الجفن السفلي لتحت بلطف لحد ما الجزء الوردي يبان.',
};
const ISSUE_AR = {
  wrong_site: 'مش المكان المطلوب', blurry: 'الصورة مهزوزة', too_dark: 'الإضاءة ضعيفة', too_bright: 'الإضاءة جامدة',
  flash_glare: 'لمعة فلاش', colour_cast: 'ألوان الإضاءة مش طبيعية', nail_polish: 'فيه مناكير', too_far: 'الكاميرا بعيدة',
  obstructed: 'حاجة مغطّية المكان', not_a_photo_of_person: 'مش صورة لشخص',
};
const PALLOR_AR = { none: 'مفيش شحوب واضح', mild: 'شحوب خفيف', marked: 'شحوب واضح', unclear: 'مش واضح' };

/* ============================== storage ============================== */
const store = {
  mem: {}, blocked: false,
  get(k, def) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; }
    catch { this.blocked = true; return k in this.mem ? this.mem[k] : def; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch { this.blocked = true; this.mem[k] = v; }
  },
  del(k) { try { localStorage.removeItem(k); } catch { delete this.mem[k]; } },
};

const state = {
  profile: store.get('pp.profile', { name: '', ageYears: 6, sex: 'm' }),
  scans: store.get('pp.scans', []),
  cbc: store.get('pp.cbc', []),
  consent: store.get('pp.consent', false),
  captures: { nail: null, palm: null, eyelid: null },
  lastResultId: null,
  insightCache: new Map(),
};
const save = () => {
  store.set('pp.profile', state.profile);
  store.set('pp.scans', state.scans);
  store.set('pp.cbc', state.cbc);
  store.set('pp.consent', state.consent);
};

/* ============================== image pipeline ============================== */
function srgbToLin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
function labF(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }

/** Analyse pixels on a small canvas: brightness, sharpness, redness (mean CIELAB a* of the centre). */
function inspect(canvas) {
  const w = canvas.width, hgt = canvas.height;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, hgt);
  const gray = new Float32Array(w * hgt);
  let lumaSum = 0, aSum = 0, aN = 0;
  const x0 = Math.floor(w * 0.25), x1 = Math.ceil(w * 0.75), y0 = Math.floor(hgt * 0.25), y1 = Math.ceil(hgt * 0.75);
  for (let y = 0; y < hgt; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      gray[y * w + x] = l; lumaSum += l;
      if (x >= x0 && x < x1 && y >= y0 && y < y1 && (x + y) % 2 === 0) {
        const R = srgbToLin(r), G = srgbToLin(g), B = srgbToLin(b);
        const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
        const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        aSum += 500 * (labF(X) - labF(Y)); aN++;
      }
    }
  }
  let lapSum = 0, lapSq = 0, n = 0;
  for (let y = 1; y < hgt - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      lapSum += v; lapSq += v * v; n++;
    }
  }
  const mean = lapSum / n;
  const luma = lumaSum / (w * hgt);
  const blur = lapSq / n - mean * mean;
  const issues = [];
  if (luma < 60) issues.push('too_dark');
  if (luma > 215) issues.push('too_bright');
  if (blur < 25) issues.push('blurry');
  return { luma: Math.round(luma), blur: Math.round(blur), redness: Math.round((aSum / Math.max(1, aN)) * 10) / 10, issues };
}

/** Draw any image source to a ≤1024px JPEG and inspect it. */
function processSource(src, sw, sh) {
  const scale = Math.min(1, 1024 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL('image/jpeg', 0.85);
  const small = document.createElement('canvas');
  const k = Math.min(1, 256 / Math.max(c.width, c.height));
  small.width = Math.max(8, Math.round(c.width * k)); small.height = Math.max(8, Math.round(c.height * k));
  small.getContext('2d').drawImage(c, 0, 0, small.width, small.height);
  return { dataUrl, check: inspect(small) };
}

async function processFile(file) {
  if (!file) throw new Error('NO_FILE');
  if (file.size > 25 * 1024 * 1024) throw new Error('TOO_BIG');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    bmp = await new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('DECODE')); };
      img.src = url;
    });
  }
  const w = bmp.width || bmp.naturalWidth, hh = bmp.height || bmp.naturalHeight;
  if (!w || !hh) throw new Error('DECODE');
  return processSource(bmp, w, hh);
}

/* ============================== API ============================== */
async function api(path, body, timeoutMs = 35000) {
  if (!navigator.onLine) throw Object.assign(new Error('offline'), { userMsg: 'إنت مش متصل بالإنترنت.' });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON */ }
    if (!res.ok) throw Object.assign(new Error('api'), { userMsg: data?.error?.message || 'حصلت مشكلة في السيرفر.', code: data?.error?.code, site: data?.error?.site });
    return data;
  } catch (e) {
    if (e.name === 'AbortError') e.userMsg = 'السيرفر اتأخر في الرد. جرب تاني.';
    if (!e.userMsg) e.userMsg = 'مش قادرين نوصل للسيرفر. جرب تاني.';
    throw e;
  } finally { clearTimeout(t); }
}

/* ============================== router ============================== */
const routes = { home: renderHome, scan: renderScan, result: renderResult, track: renderTrack, device: renderDevice };
const ORDER = { home: 0, scan: 1, result: 2, track: 3, device: 4 };
let prevRoute = null;
function route() {
  let name = (location.hash.replace('#', '') || 'home').split('?')[0];
  if (!routes[name]) name = 'home';
  const dir = prevRoute === null || prevRoute === name ? 0 : Math.sign(ORDER[name] - ORDER[prevRoute]);
  prevRoute = name;
  const root = document.documentElement;
  root.dataset.nav = dir > 0 ? 'fwd' : dir < 0 ? 'back' : 'none';
  const render = () => {
    document.querySelectorAll('.tabbar a').forEach((a) => {
      if (a.dataset.tab === name || (name === 'result' && a.dataset.tab === 'scan')) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    $main.replaceChildren();
    const screen = h('div', { class: 'screen' });
    $main.append(screen);
    routes[name](screen);
    window.scrollTo({ top: 0, behavior: 'auto' });
    $main.focus({ preventScroll: true });
  };
  // Directional page transition: View Transitions where supported, CSS slide otherwise.
  if (dir !== 0 && !reduceMotion && document.startViewTransition) {
    root.classList.add('vt');
    const t = document.startViewTransition(render);
    // A newer navigation can skip this one; that's expected, so swallow the rejection.
    t.ready.catch(() => {});
    t.updateCallbackDone.catch(() => {});
    t.finished.catch(() => {}).finally(() => root.classList.remove('vt'));
  } else {
    render();
  }
}
window.addEventListener('hashchange', route);

/* ============================== HOME ============================== */
function renderHome(root) {
  const last = state.scans[state.scans.length - 1];
  root.append(
    h('section', { class: 'hero reveal', style: { '--i': 0 } },
      h('h1', { text: 'اطمّن على هيموجلوبين طفلك بـ 3 صور' }),
      h('p', { text: 'من غير سن إبرة. بنراجع الصور، ونديك تقدير مبدئي، ونتابع معاك طول فترة العلاج.' }),
      h('div', { class: 'sites' }, SITES.map((st) => h('div', { class: 'site-chip' }, ic(SITE_IC[st], 'ic lg'), SITE_AR[st]))),
      pulseLine(),
    ),
    h('div', { class: 'stack', style: { marginTop: '14px' } },
      h('a', { class: 'btn block reveal', href: '#scan', style: { '--i': 1 } }, 'ابدأ الفحص'),
      h('a', { class: 'btn ghost block reveal', href: '#track', style: { '--i': 2 } }, 'سجل المتابعة'),
    ),
  );
  if (last) {
    const cat = categorize(last.hb, last.ageYears, last.sex);
    root.append(h('div', { class: 'card reveal', style: { '--i': 3, marginTop: '14px' } },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } },
        h('div', {}, h('div', { class: 'muted small', text: `آخر فحص · ${fmtDate(last.date)}` }),
          h('b', { style: { fontSize: '22px', direction: 'ltr', display: 'inline-block' }, text: `${fmtNum(last.hb)} g/dL` })),
        h('span', { class: `badge ${cat === 'normal' ? 'b-ok' : cat === 'mild' ? 'b-warn' : 'b-bad'}`, text: CATEGORY_AR[cat] }),
      )));
  }
  root.append(
    h('div', { class: 'section-title', text: 'بيشتغل إزاي' }),
    h('div', { class: 'card flat how reveal', style: { '--i': 4 } },
      [['camera', 'صوّر 3 صور', 'ضافر الإيد، وكف الإيد، وباطن الجفن السفلي، في نور النهار.'], ['check', 'بنراجع كل صورة', 'لو صورة مش واضحة أو مش المكان الصح، هنقولك تعيدها إزاي.'], ['trend', 'تابع مع العلاج', 'كل فحص بيتسجّل، ولو ضفت نتيجة تحليل المعمل بنعدّل التقديرات على أساسها.']]
        .map(([n, t, d]) => h('div', { class: 'how-row' }, h('span', { class: 'how-ic' }, ic(n)), h('div', {}, h('h3', { text: t }), h('p', { class: 'muted small', text: d }))))),
    h('div', { class: 'card flat reveal', style: { '--i': 7, marginTop: '12px' } },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } },
        h('div', {}, h('h3', { text: 'جهاز التصوير للعيادات' }), h('p', { class: 'muted small', text: 'محاكاة للجهاز، ومكان جاهز لتوصيل الأردوينو.' })),
        h('a', { class: 'btn soft sm', href: '#device' }, 'افتح'))),
    h('p', { class: 'disclaimer reveal', style: { '--i': 8, marginTop: '14px' } }, 'نبض الحياة بيساعدك تعرف إمتى تعمل تحليل دم. النتيجة فحص مبدئي، والتأكيد بيكون بتحليل CBC والدكتور.'),
  );
  if (store.blocked) toast('المتصفح مانع الحفظ، فالسجل هيتمسح لما تقفل الصفحة.');
}

function pulseLine() {
  return s('svg', { class: 'pulse-line', viewBox: '0 0 600 70', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    s('path', { d: 'M0 45 H180 L200 45 L215 15 L235 65 L250 30 L262 45 H600', stroke: '#fff', 'stroke-width': '3', fill: 'none' }));
}

/* ============================== SCAN ============================== */
function renderScan(root) {
  const p = state.profile;
  const analyzeBtn = h('button', { class: 'btn block', type: 'button', onclick: runAnalysis }, 'افحص الصور');
  const consentBox = h('input', { type: 'checkbox', id: 'consent', checked: state.consent || null, onchange: (e) => { state.consent = e.target.checked; save(); refresh(); } });

  function refresh() {
    const ready = SITES.every((st) => state.captures[st]) && state.consent && validAge();
    analyzeBtn.disabled = !ready;
  }
  function validAge() { const a = Number(state.profile.ageYears); return a >= 0.5 && a <= 120; }

  root.append(
    h('h1', { class: 'reveal', text: 'فحص جديد' }),
    h('p', { class: 'muted reveal', text: 'صوّر الـ 3 أماكن في نور النهار، من غير فلاش.' }),
    h('div', { class: 'card reveal', style: { '--i': 1 } },
      h('div', { class: 'grid2' },
        h('label', { class: 'field' }, 'اسم الطفل (اختياري)',
          h('input', { type: 'text', maxlength: '40', value: p.name || '', autocomplete: 'off', oninput: (e) => { p.name = e.target.value.slice(0, 40); save(); } })),
        h('label', { class: 'field' }, 'السن (بالسنين)',
          h('input', { type: 'number', min: '0.5', max: '120', step: '0.5', inputmode: 'decimal', value: p.ageYears, oninput: (e) => { p.ageYears = Number(e.target.value); save(); refresh(); } })),
      ),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'النوع', style: { marginTop: '10px' } },
        ['m', 'f'].map((v) => h('button', { type: 'button', 'aria-pressed': String(p.sex === v), onclick: (e) => {
          p.sex = v; save(); e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        } }, v === 'm' ? 'ولد' : 'بنت'))),
    ),
    h('div', { class: 'section-title', text: 'الصور' }),
    h('div', { class: 'stack' }, SITES.map((st, i) => slotEl(st, i, refresh))),
    h('div', { class: 'card flat reveal', style: { '--i': 5, marginTop: '14px' } },
      h('label', { class: 'check', for: 'consent' }, consentBox,
        h('span', {}, 'أوافق إن الصور تتبعت لخدمة Gemini من Google عشان تتفحص. ', h('b', { text: 'مش بنحفظ الصور على السيرفر' }), '، والسجل بيتحفظ على جهازك بس.')),
    ),
    h('div', { style: { marginTop: '14px' } }, analyzeBtn),
    h('p', { class: 'muted small center', style: { marginTop: '8px' }, text: 'الزرار هيشتغل لما ترفع الـ 3 صور وتوافق على الخصوصية. أي صورة بتتقبل، وكل ما تكون أوضح النتيجة بتبقى أدق.' }),
  );
  refresh();
}

function slotEl(site, i, onChange) {
  const cap = () => state.captures[site];
  const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', id: `f-${site}`, 'aria-label': `صورة ${SITE_AR[site]}` });
  const thumb = h('div', { class: 'thumb', 'aria-hidden': 'true' });
  const status = h('div', { class: 'status' });
  const qbar = h('div', { class: 'qbar', hidden: true }, h('i'));
  const actions = h('div', { class: 'row', style: { marginTop: '6px' } },
    h('label', { class: 'btn soft sm', for: `f-${site}` }, ic('camera'), 'صوّر أو ارفع صورة'));
  const el = h('div', { class: 'slot reveal', style: { '--i': 2 + i }, dataset: { site } },
    thumb, h('div', {}, h('h3', { text: SITE_AR[site] }), status, qbar, actions), input);

  function paint() {
    const c = cap();
    el.classList.remove('has', 'good', 'bad', 'rejected');
    thumb.replaceChildren();
    qbar.hidden = true;
    if (!c) {
      thumb.append(ic(SITE_IC[site], 'ic lg'));
      status.className = 'status'; status.textContent = SITE_HINT[site];
      return;
    }
    el.classList.add('has');
    thumb.append(h('img', { src: c.dataUrl, alt: '' }));
    if (c.busy) { thumb.classList.add('scanning'); status.className = 'status'; status.textContent = 'بنراجع الصورة…'; return; }
    thumb.classList.remove('scanning');
    if (c.ai) {
      qbar.hidden = false;
      requestAnimationFrame(() => { qbar.firstChild.style.width = `${c.ai.quality}%`; });
      const why = c.ai.issues.map((x) => ISSUE_AR[x]).filter(Boolean).join('، ');
      if (c.ai.usable && c.ai.siteMatch && c.ai.quality >= 60) {
        el.classList.add('good'); status.className = 'status ok';
        status.replaceChildren(tickSvg(), `اتحسبت · الجودة ${c.ai.quality}%`);
      } else {
        el.classList.add('bad'); status.className = 'status warn';
        status.replaceChildren(ic('alert'), `اتحسبت بثقة أقل${why ? ` (${why})` : ''}. ${c.ai.tip || ''}`);
      }
      return;
    }
    if (c.check.issues.length) {
      el.classList.add('bad'); status.className = 'status warn';
      status.replaceChildren(ic('alert'), `${c.check.issues.map((x) => ISSUE_AR[x]).join('، ')}. ممكن تعيد التصوير.`);
    } else {
      el.classList.add('good'); status.className = 'status ok';
      status.replaceChildren(tickSvg(), 'الفحص المبدئي على الجهاز تمام');
    }
  }
  input.addEventListener('change', async () => {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    try {
      status.textContent = 'بنجهّز الصورة…';
      state.captures[site] = await processFile(f);
      paint(); onChange();
    } catch (e) {
      toast(e.message === 'TOO_BIG' ? 'الصورة أكبر من 25 ميجا.' : 'المتصفح مش قادر يفتح الصورة دي. جرب JPEG أو PNG.');
    }
  });
  el._paint = paint;
  paint();
  return el;
}

function tickSvg() {
  return s('svg', { class: 'tick', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    s('circle', { cx: '12', cy: '12', r: '11', fill: '#E8F6EE' }),
    s('path', { d: 'M7 12.5l3.2 3.2L17 9', stroke: '#1F7A4D', 'stroke-width': '2.4', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

function repaintSlots() { document.querySelectorAll('.slot').forEach((el) => el._paint && el._paint()); }

async function runAnalysis() {
  const p = state.profile;
  SITES.forEach((st) => { state.captures[st].busy = true; state.captures[st].ai = null; });
  repaintSlots();
  const ov = analyzingOverlay();
  try {
    const body = {
      consent: true, ageYears: Number(p.ageYears), sex: p.sex,
      images: Object.fromEntries(SITES.map((st) => [st, state.captures[st].dataUrl])),
      redness: Object.fromEntries(SITES.map((st) => [st, state.captures[st].check.redness])),
    };
    ov.step(1);
    const data = await api('api/analyze', body);
    ov.step(2);
    SITES.forEach((st) => { state.captures[st].busy = false; state.captures[st].ai = data.photos[st]; });
    await new Promise((r) => setTimeout(r, reduceMotion ? 0 : 500));
    ov.close();
    repaintSlots();
    if (!data.estimate) { toast('ماقدرناش نحسب نتيجة من الصور دي. جرب صور أوضح.', 4500); return; }
    const scan = {
      id: uid(), date: new Date().toISOString(), ageYears: Number(p.ageYears), sex: p.sex, name: p.name || '',
      hb: data.estimate.hb, low: data.estimate.low, high: data.estimate.high, demo: data.estimate.demo === true,
      confidence: data.estimate.confidence || 'medium',
      confidencePct: Number.isFinite(data.estimate.confidencePct) ? data.estimate.confidencePct : null,
      issues: Object.fromEntries(SITES.map((st) => [st, (data.photos[st].issues || []).concat(data.photos[st].siteMatch ? [] : ['wrong_site']).filter((v, i, a) => a.indexOf(v) === i)])),
      pallor: Object.fromEntries(SITES.map((st) => [st, data.photos[st].pallor])),
      quality: Object.fromEntries(SITES.map((st) => [st, data.photos[st].quality])),
    };
    state.scans.push(scan);
    state.lastResultId = scan.id;
    state.captures = { nail: null, palm: null, eyelid: null };
    save();
    location.hash = '#result';
  } catch (e) {
    ov.close();
    SITES.forEach((st) => { if (state.captures[st]) state.captures[st].busy = false; });
    repaintSlots();
    toast(e.userMsg || 'حصلت مشكلة. جرب تاني.', 4500);
  }
}

function analyzingOverlay() {
  const items = ['تجهيز الصور ورفعها', 'مراجعة كل صورة', 'حساب التقدير'].map((t) => h('li', {}, ic('check'), t));
  const ov = h('div', { class: 'overlay', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'جاري التحليل' },
    h('div', { class: 'box' },
      s('svg', { class: 'heart-loader', viewBox: '0 0 32 32', 'aria-hidden': 'true' },
        s('path', { d: 'M16 28s-11-7-11-15a6 6 0 0 1 11-3.3A6 6 0 0 1 27 13c0 8-11 15-11 15z', fill: 'currentColor' }),
        s('path', { class: 'ecg', d: 'M7 15h5l2-4 3 8 2-4h6', stroke: '#fff', 'stroke-width': '2', fill: 'none', 'stroke-linecap': 'round' })),
      h('h3', { text: 'بنحلّل الصور…' }),
      h('ul', { class: 'steps-list' }, items)));
  document.body.append(ov);
  const step = (n) => items.forEach((li, i) => { li.className = i < n ? 'done' : i === n ? 'on' : ''; });
  step(0);
  return { step, close: () => ov.remove() };
}

/* ============================== RESULT ============================== */
function renderResult(root) {
  const scan = state.scans.find((x) => x.id === state.lastResultId) || state.scans[state.scans.length - 1];
  if (!scan) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'big' }, ic('stetho', 'ic xl')), h('p', { text: 'لسه مفيش نتيجة.' }), h('a', { class: 'btn', href: '#scan' }, 'ابدأ فحص')));
    return;
  }
  const cat = categorize(scan.hb, scan.ageYears, scan.sex);
  const t = thresholds(scan.ageYears, scan.sex);
  const num = h('span', { class: 'hb-num', text: '0.0' });

  root.append(
    h('div', { class: 'row reveal', style: { justifyContent: 'space-between' } },
      h('h1', { text: scan.name ? `نتيجة ${scan.name}` : 'النتيجة' }),
      h('span', { class: 'muted small', text: fmtDate(scan.date) })),
    h('div', { class: 'card reveal', style: { '--i': 2 } },
      h('div', { class: 'gauge-wrap' }, gaugeSvg(scan.hb, t),
        h('div', { class: 'center', style: { marginTop: '4px' } }, h('bdi', { dir: 'ltr' }, num, ' ', h('span', { class: 'hb-unit', text: 'g/dL' })),
          h('div', { class: 'muted small' }, 'المدى المتوقع: ', h('bdi', { dir: 'ltr', text: `${fmtNum(scan.low)} – ${fmtNum(scan.high)}` })),
          scan.confidence ? h('span', { class: `badge ${scan.confidence === 'high' ? 'b-ok' : scan.confidence === 'medium' ? 'b-warn' : 'b-bad'}`, style: { marginTop: '6px' } }, scan.confidencePct ? ['ثقة النتيجة ', h('bdi', { dir: 'ltr', text: `${scan.confidencePct}%` })] : CONFIDENCE_AR[scan.confidence]) : null)),
      scan.confidence && scan.confidence !== 'high' ? h('p', { class: 'muted small center', style: { marginTop: '6px' }, text: 'الصور مش مثالية، فالمدى أوسع. صور أوضح في نور النهار بتدّي نتيجة أدق.' }) : null,
      h('div', { class: `cat ${cat}`, style: { marginTop: '10px' }, text: `${CATEGORY_AR[cat]}${cat === 'normal' ? '' : ' · اعمل تحليل CBC للتأكيد'}` }),
    ),
    h('div', { class: 'section-title', text: 'الخطوة الجاية' }),
    h('div', { class: 'stack' }, nextSteps(cat).map((n, i) => h('div', { class: 'next reveal', style: { '--i': 3 + i } },
      h('div', { class: 'ic-box' }, ic(n[0])), h('div', {}, h('b', { text: n[1] }), h('p', { class: 'muted small', style: { margin: 0 } }, n[2]))))),
    h('div', { class: 'section-title', text: 'ملاحظات على الصور' }),
    h('div', { class: 'card flat reveal', style: { '--i': 7 } },
      SITES.map((st) => h('div', { class: 'obs' }, h('span', { class: 'row', style: { gap: '8px' } }, ic(SITE_IC[st]), SITE_AR[st]),
        h('span', { class: 'row', style: { gap: '6px' } }, h('span', { class: 'badge b-info', text: PALLOR_AR[scan.pallor?.[st]] || '-' }), h('span', { class: 'muted small', text: `الجودة ${scan.quality?.[st] ?? '-'}%` })),
        scan.issues?.[st]?.length ? h('div', { class: 'small', style: { color: 'var(--warn)', width: '100%' }, text: scan.issues[st].map((x) => ISSUE_AR[x]).filter(Boolean).join('، ') }) : null)),
      h('p', { class: 'muted small', style: { marginTop: '8px' }, text: 'ملاحظة بصرية من الصورة، ومش تشخيص.' })),
    h('div', { class: 'grid2', style: { marginTop: '16px' } },
      h('a', { class: 'btn', href: '#track' }, ic('trend'), 'المتابعة'),
      h('a', { class: 'btn ghost', href: '#scan' }, 'فحص جديد')),
  );
  countUp(num, scan.hb);
}

function nextSteps(cat) {
  const maps = h('a', { href: 'https://www.google.com/maps/search/%D9%85%D8%B9%D9%85%D9%84+%D8%AA%D8%AD%D8%A7%D9%84%D9%8A%D9%84', target: '_blank', rel: 'noopener noreferrer' }, 'افتح الخريطة', ic('arrow', 'ic sm'));
  if (cat === 'severe') return [['alert', 'اعمل تحليل CBC النهارده', 'وكلّم الدكتور. القراءة دي محتاجة تأكيد سريع.'], ['pin', 'أقرب معمل أو دكتور', maps], ['trend', 'تابع بعد العلاج', 'سجّل نتيجة المعمل في المتابعة عشان نعدّل التقديرات على أساسها.']];
  if (cat === 'normal') return [['check', 'القراءة كويسة', 'كمّل أكل متوازن، وافحص تاني بعد أسبوعين لو بتتابع.'], ['leaf', 'نصايح أكل عامة', 'عدس، وفول، وكبدة، وخضار ورقي، ومعاهم فاكهة فيها فيتامين C.'], ['drop', 'لو فيه أعراض', 'زي تعب أو شحوب مستمر، اعمل تحليل CBC.']];
  return [['drop', 'اعمل تحليل CBC', 'هو الطريقة الوحيدة اللي تأكّد النتيجة.'], ['pin', 'أقرب معمل أو دكتور', maps], ['leaf', 'نصايح أكل عامة', 'عدس، وكبدة، وخضار ورقي مع عصير برتقال. وبلاش شاي مع الأكل.']];
}

function gaugeSvg(hb, t) {
  const min = 6, max = 16;
  const ang = (v) => Math.PI * (1 - (Math.min(max, Math.max(min, v)) - min) / (max - min)); // left=min … right=max
  const pt = (v, r) => [150 + r * Math.cos(ang(v)), 150 - r * Math.sin(ang(v))];
  const arc = (a, b, color) => {
    const [x1, y1] = pt(a, 120), [x2, y2] = pt(b, 120);
    return s('path', { d: `M${x1} ${y1} A120 120 0 0 1 ${x2} ${y2}`, stroke: color, 'stroke-width': '22', fill: 'none' });
  };
  const deg = (1 - (Math.min(max, Math.max(min, hb)) - min) / (max - min)) * 180; // 0..180 from right
  const needle = s('g', { class: 'needle', style: `transform:rotate(${-90}deg)` },
    s('path', { d: 'M150 150 L146 150 L150 48 L154 150 Z', fill: '#2B2F38' }), s('circle', { cx: '150', cy: '150', r: '9', fill: '#2B2F38' }));
  const svg = s('svg', { class: 'gauge', viewBox: '-14 -16 328 192', role: 'img', 'aria-label': `مقياس الهيموجلوبين: ${hb} جرام لكل ديسيلتر` },
    arc(min, t.moderate, '#A50E2D'), arc(t.moderate, t.mild, '#E07B39'), arc(t.mild, t.normal, '#F2C94C'), arc(t.normal, max, '#3BA272'),
    ...[min, t.moderate, t.normal, max].map((v) => { const [x, y] = pt(v, 146); return s('text', { x, y, 'font-size': '11', 'text-anchor': 'middle', fill: '#7A6468', style: 'direction:ltr' }, String(v)); }),
    needle);
  requestAnimationFrame(() => requestAnimationFrame(() => { needle.style.transform = `rotate(${90 - deg}deg)`; }));
  return svg;
}

function countUp(el, target, ms = 1300) {
  if (reduceMotion) { el.textContent = fmtNum(target); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    el.textContent = fmtNum(target * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ============================== TRACK ============================== */
const FLAG_TEXT = {
  VERY_LOW: () => ['alert', 'القراءة واطية جدًا. اعمل تحليل CBC وكلّم الدكتور النهارده.'],
  FAST_DROP: (f) => ['down', `القراءة نزلت ${f.drop} في أقل من شهر. يُفضّل تعمل تحليل CBC خلال أسبوع.`],
  NEEDS_CBC: () => ['drop', 'مفيش تحليل CBC متسجّل من 3 شهور. التحليل هو المرجع الأساسي.'],
  LARGE_GAP: (f) => ['scale', `فيه فرق ${f.gap} بين التطبيق والمعمل، فعدّلنا التقديرات على أساس المعمل.`],
  IMPROVING: () => ['sprout', 'القراءات بتتحسن. واضح إن العلاج ماشي كويس.'],
  NO_DATA: () => ['info', 'لسه مفيش بيانات.'],
};

function renderTrack(root) {
  const p = state.profile;
  root.append(h('div', { class: 'row reveal', style: { justifyContent: 'space-between' } },
    h('h1', { text: p.name ? `متابعة ${p.name}` : 'المتابعة' }),
    h('button', { class: 'btn soft sm', type: 'button', onclick: () => openCbcDialog() }, ic('plus'), 'نتيجة CBC من المعمل')));

  if (!state.scans.length && !state.cbc.length) {
    root.append(h('div', { class: 'card empty reveal', style: { '--i': 1 } }, h('div', { class: 'big' }, ic('trend', 'ic xl')),
      h('p', { text: 'لسه مفيش فحوصات. أول ما تعمل فحص، هتلاقي هنا المنحنى وملخص المتابعة.' }),
      h('div', { class: 'row', style: { justifyContent: 'center' } }, h('a', { class: 'btn', href: '#scan' }, 'ابدأ أول فحص'),
        h('button', { class: 'btn ghost', type: 'button', onclick: addSampleData }, 'اعرض مثال للمتابعة'))));
    return;
  }
  const scansPts = state.scans.map((x) => ({ date: x.date, hb: x.hb }));
  const m = analyzeTrend({ scans: scansPts, cbc: state.cbc, ageYears: p.ageYears, sex: p.sex });

  const slopeTxt = m.slopePerWeek === null ? '-' : `${m.slopePerWeek > 0 ? '+' : ''}${fmtNum(m.slopePerWeek, 2)}`;
  root.append(h('div', { class: 'kpis', style: { marginTop: '6px' } },
    kpi('آخر تقدير', fmtNum(m.adjustedLatest), m.calibration ? 'معدّل حسب المعمل' : 'g/dL', 0),
    kpi('التغيير من أول فحص', m.change === null ? '-' : `${m.change > 0 ? '+' : ''}${fmtNum(m.change)}`, m.change > 0 ? 'تحسن' : m.change < 0 ? 'نزول' : 'ثابت', 1, m.change > 0 ? 'up' : m.change < 0 ? 'down' : ''),
    kpi('المعدل في الأسبوع', slopeTxt, 'g/dL / أسبوع', 2),
    kpi('الفرق عن المعمل', m.calibration ? `${m.calibration.meanGap > 0 ? '+' : ''}${fmtNum(m.calibration.meanGap)}` : '-', m.calibration ? `من ${m.calibration.pairs.length} مقارنة` : 'ضيف نتيجة CBC', 3),
  ));

  root.append(h('div', { class: 'card chart-card reveal', style: { '--i': 4, marginTop: '12px' } }, chartSvg(state.scans, state.cbc, p),
    h('div', { class: 'legend' },
      h('span', {}, h('i', { style: { background: '#A50E2D' } }), 'تقدير التطبيق'),
      h('span', {}, h('i', { style: { background: '#1D4E89', borderRadius: '2px', transform: 'rotate(45deg)' } }), 'تحليل CBC'),
      h('span', {}, h('i', { style: { background: '#CDEBD9' } }), 'المعدل الطبيعي للسن'))));

  if (m.flags.length) root.append(h('div', { class: 'stack', style: { marginTop: '12px' } },
    m.flags.filter((f) => FLAG_TEXT[f.code]).map((f, i) => { const [icn, t] = FLAG_TEXT[f.code](f); return h('div', { class: `flag ${f.level} reveal`, style: { '--i': 5 + i } }, h('span', { class: 'flag-ic' }, ic(icn)), h('span', { text: t })); })));

  // AI insight
  const aiBody = h('div', {}, h('div', { class: 'skeleton', style: { width: '90%' } }), h('div', { class: 'skeleton', style: { width: '75%' } }), h('div', { class: 'skeleton', style: { width: '60%' } }));
  const aiBadge = h('span', { class: 'badge b-muted', text: 'بيتكتب…' });
  const aiCard = h('div', { class: 'card ai-card thinking reveal', style: { '--i': 8, marginTop: '12px' } },
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h3', { text: 'ملخص المتابعة' }), aiBadge), aiBody);
  root.append(aiCard);
  loadInsight(m, aiCard, aiBody, aiBadge);

  // Next check
  if (m.nextCheck) {
    const urgent = m.flags.some((f) => f.level === 'urgent');
    root.append(h('div', { class: 'card flat reveal', style: { '--i': 9, marginTop: '12px' } },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } },
        h('div', {}, h('div', { class: 'muted small', text: 'الفحص الجاي' }), h('b', { text: urgent ? 'النهارده + تحليل CBC' : fmtDate(m.nextCheck) })),
        h('button', { class: 'btn soft sm', type: 'button', onclick: () => downloadIcs(m.nextCheck) }, ic('bell'), 'ضيفه للتقويم'))));
  }

  // History
  const items = [
    ...state.scans.map((x) => ({ ...x, kind: 'scan' })),
    ...state.cbc.map((x) => ({ ...x, kind: 'cbc' })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));
  root.append(h('div', { class: 'section-title', text: 'السجل' }),
    h('div', { class: 'card flat' }, items.map((it) => h('div', { class: 'hist-item' },
      h('span', { class: 'row', style: { gap: '6px' } }, ic(it.kind === 'cbc' ? 'drop' : 'camera', 'ic sm'), it.kind === 'cbc' ? 'تحليل معمل · ' : '', fmtDate(it.date)),
      h('span', { class: 'v', style: { color: it.kind === 'cbc' ? '#1D4E89' : undefined }, text: fmtNum(it.hb) }),
      h('button', { class: 'linkbtn small', type: 'button', 'aria-label': 'حذف', onclick: () => deleteItem(it) }, 'حذف')))),
    h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '12px' } },
      h('button', { class: 'btn danger sm', type: 'button', onclick: confirmClearAll }, 'امسح كل البيانات')));
}

function kpi(label, value, sub, i, cls = '') {
  return h('div', { class: 'kpi reveal', style: { '--i': i } }, h('small', { text: label }), h('b', { text: value }), h('div', { class: `sub muted ${cls}`, text: sub }));
}

function chartSvg(scans, cbc, p) {
  const W = 420, H = 230, L = 30, R = 12, T = 12, B = 30;
  const all = [...scans, ...cbc].map((x) => ({ t: new Date(x.date).getTime(), hb: x.hb }));
  const t = thresholds(p.ageYears, p.sex);
  const hbs = all.map((x) => x.hb).concat([t.normal]);
  const yMin = Math.floor(Math.min(...hbs) - 1), yMax = Math.ceil(Math.max(...hbs) + 1);
  let tMin = Math.min(...all.map((x) => x.t)), tMax = Math.max(...all.map((x) => x.t));
  if (tMax - tMin < 86400000) { tMin -= 86400000 * 3; tMax += 86400000 * 3; }
  const X = (tt) => L + ((tt - tMin) / (tMax - tMin)) * (W - L - R);
  const Y = (v) => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `منحنى الهيموجلوبين: ${scans.length} فحص و${cbc.length} تحليل معمل`, style: 'direction:ltr' });
  svg.append(s('rect', { x: L, y: Y(Math.min(yMax, 16)), width: W - L - R, height: Math.max(0, Y(t.normal) - Y(Math.min(yMax, 16))), fill: '#CDEBD9', opacity: '.6', rx: '6' }));
  for (let v = yMin; v <= yMax; v++) {
    if ((yMax - yMin) > 8 && v % 2) continue;
    svg.append(s('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: '#F1D6DA', 'stroke-dasharray': '3 4' }),
      s('text', { x: L - 6, y: Y(v) + 4, 'font-size': '11', 'text-anchor': 'end', fill: '#7A6468' }, String(v)));
  }
  const sp = scans.map((x) => ({ t: new Date(x.date).getTime(), hb: x.hb })).sort((a, b) => a.t - b.t);
  if (sp.length > 1) {
    const d = sp.map((q, i) => `${i ? 'L' : 'M'}${X(q.t).toFixed(1)} ${Y(q.hb).toFixed(1)}`).join(' ');
    const path = s('path', { d, class: 'chart-line' });
    svg.append(path);
    requestAnimationFrame(() => { try { path.style.setProperty('--len', String(Math.ceil(path.getTotalLength()))); } catch { path.style.strokeDasharray = 'none'; } });
    path.style.setProperty('--len', '2000');
  }
  sp.forEach((q, i) => svg.append(s('circle', { cx: X(q.t), cy: Y(q.hb), r: i === sp.length - 1 ? 6 : 4.5, fill: '#A50E2D', stroke: '#fff', 'stroke-width': '2', class: 'chart-pt', style: `animation-delay:${300 + i * 110}ms;transform-origin:${X(q.t)}px ${Y(q.hb)}px` })));
  cbc.forEach((q, i) => {
    const x = X(new Date(q.date).getTime()), y = Y(q.hb);
    svg.append(s('rect', { x: x - 6, y: y - 6, width: 12, height: 12, fill: '#1D4E89', stroke: '#fff', 'stroke-width': '2', transform: `rotate(45 ${x} ${y})`, class: 'chart-pt', style: `animation-delay:${500 + i * 110}ms;transform-origin:${x}px ${y}px` }));
  });
  const ticks = Math.min(5, Math.max(2, all.length));
  for (let i = 0; i < ticks; i++) {
    const tt = tMin + ((tMax - tMin) * i) / (ticks - 1);
    svg.append(s('text', { x: X(tt), y: H - 10, 'font-size': '11', 'text-anchor': i === 0 ? 'start' : i === ticks - 1 ? 'end' : 'middle', fill: '#7A6468' },
      new Date(tt).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })));
  }
  return svg;
}

async function loadInsight(m, card, body, badge) {
  const p = state.profile;
  const payload = { scans: state.scans.map((x) => ({ date: x.date, hb: x.hb })), cbc: state.cbc.map((x) => ({ date: x.date, hb: x.hb })), ageYears: Number(p.ageYears), sex: p.sex };
  const key = JSON.stringify(payload);
  let res = state.insightCache.get(key);
  if (!res) {
    try { res = await api('api/insight', payload, 30000); state.insightCache.set(key, res); }
    catch { res = { summary: fallbackSummary(m), tips: [], aiUsed: false, failed: true }; }
  }
  if (!card.isConnected) return;
  card.classList.remove('thinking');
  badge.textContent = res.aiUsed ? 'اتكتب بـ Gemini' : 'ملخص تلقائي';
  badge.className = 'badge b-muted';
  body.replaceChildren(h('p', { class: 'fade-lines', text: res.summary }));
  if (res.tips?.length) body.append(h('ul', { class: 'small', style: { margin: '6px 0 0', paddingInlineStart: '18px' } }, res.tips.map((t, i) => h('li', { class: 'reveal', style: { '--i': i }, text: t }))));
  body.append(h('p', { class: 'muted small', style: { marginTop: '8px' }, text: 'الأرقام والتنبيهات محسوبة بقواعد ثابتة، والملخص بيوصفها بس. تحليل الدم هو المرجع.' }));
  if (res.failed) body.append(h('button', { class: 'linkbtn small', type: 'button', onclick: () => { state.insightCache.delete(key); route(); } }, 'جرّب تاني'));
}

function openCbcDialog() {
  const today = new Date().toISOString().slice(0, 10);
  const hbIn = h('input', { type: 'number', min: '3', max: '22', step: '0.1', inputmode: 'decimal', required: true, placeholder: 'مثلًا 10.8' });
  const dIn = h('input', { type: 'date', max: today, value: today, required: true });
  const err = h('p', { class: 'small', style: { color: '#A50E2D', minHeight: '1.4em' } });
  const dlg = h('dialog', { 'aria-label': 'إضافة نتيجة CBC' },
    h('form', { class: 'inner stack', method: 'dialog', onsubmit: (e) => {
      e.preventDefault();
      const hb = Number(hbIn.value);
      if (!(hb >= 3 && hb <= 22)) { err.textContent = 'اكتب قيمة هيموجلوبين بين 3 و 22.'; return; }
      if (!dIn.value || dIn.value > today) { err.textContent = 'اختار تاريخ صحيح.'; return; }
      state.cbc.push({ id: uid(), date: new Date(dIn.value + 'T12:00:00').toISOString(), hb: Math.round(hb * 10) / 10 });
      save(); dlg.close(); toast('اتضافت نتيجة المعمل'); route();
    } },
      h('h2', { text: 'نتيجة تحليل CBC' }),
      h('p', { class: 'muted small', text: 'اكتب قيمة الهيموجلوبين (Hb أو HGB) من ورقة المعمل.' }),
      h('label', { class: 'field' }, 'الهيموجلوبين (g/dL)', hbIn),
      h('label', { class: 'field' }, 'تاريخ التحليل', dIn), err,
      h('div', { class: 'grid2' }, h('button', { class: 'btn', type: 'submit' }, 'حفظ'), h('button', { class: 'btn ghost', type: 'button', onclick: () => dlg.close() }, 'إلغاء'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  hbIn.focus();
}

function confirmDialog(title, text, okLabel, onOk) {
  const dlg = h('dialog', { 'aria-label': title }, h('div', { class: 'inner stack' }, h('h2', { text: title }), h('p', { class: 'muted', text }),
    h('div', { class: 'grid2' }, h('button', { class: 'btn', type: 'button', onclick: () => { dlg.close(); onOk(); } }, okLabel), h('button', { class: 'btn ghost', type: 'button', onclick: () => dlg.close() }, 'إلغاء'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}
function deleteItem(it) {
  confirmDialog('حذف القراءة؟', `هتتمسح القراءة بتاعة ${fmtDate(it.date)}.`, 'احذف', () => {
    if (it.kind === 'cbc') state.cbc = state.cbc.filter((x) => x.id !== it.id); else state.scans = state.scans.filter((x) => x.id !== it.id);
    save(); route();
  });
}
function confirmClearAll() {
  confirmDialog('مسح كل البيانات؟', 'كل الفحوصات ونتايج المعمل اللي على الجهاز ده هتتمسح، ومش هتقدر ترجّعها.', 'امسح الكل', () => {
    state.scans = []; state.cbc = []; save(); toast('اتمسح كل حاجة'); route();
  });
}
function addSampleData() {
  const now = Date.now(), d = 86400000;
  state.scans = [[-70, 9.4], [-56, 9.9], [-42, 10.3], [-28, 10.6], [-14, 11.1], [0, 11.4]].map(([k, hb]) => ({ id: uid(), date: new Date(now + k * d).toISOString(), hb, low: hb - 0.8, high: hb + 0.8, demo: true, ageYears: Number(state.profile.ageYears), sex: state.profile.sex, sample: true }));
  state.cbc = [{ id: uid(), date: new Date(now - 41 * d).toISOString(), hb: 10.0 }];
  save(); toast('اتضاف مثال للمتابعة'); route();
}
function downloadIcs(dateStr) {
  const d = dateStr.replace(/-/g, '');
  const next = new Date(dateStr); next.setDate(next.getDate() + 1);
  const d2 = next.toISOString().slice(0, 10).replace(/-/g, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PediaPulse//AR', 'BEGIN:VEVENT', `UID:${uid()}@pedia-pulse`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${d2}`, 'SUMMARY:نبض الحياة - فحص المتابعة', 'DESCRIPTION:صوّر الـ3 صور في نفس الإضاءة.', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = h('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'pedia-pulse-next-check.ics' });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ============================== DEVICE ============================== */
const dev = {
  mode: 'sim', adapter: null, status: { led: 0, lux: null, cct: null, ready: false }, calib: null, info: null,
  log: [], stream: null, auto: false, queue: [], ui: null,
};
function devLog(text) {
  dev.log.push(`${new Date().toLocaleTimeString('en-GB')}  ${text}`);
  if (dev.log.length > 80) dev.log.shift();
  if (dev.ui) dev.ui.paintLog();
}
function attachAdapter(a) {
  dev.adapter = a;
  a.addEventListener('state', (e) => { devLog(`state: ${e.detail}`); if (e.detail === 'disconnected') { dev.status = { led: 0, lux: null, cct: null, ready: false }; dev.calib = null; dev.auto = false; } dev.ui?.paint(); });
  a.addEventListener('message', (e) => onDeviceMessage(e.detail));
}
function onDeviceMessage(msg) {
  switch (msg.type) {
    case 'hello': dev.info = msg; devLog(`hello ${msg.device || ''} fw=${msg.fw || '?'}`); break;
    case 'status': dev.status = { led: +msg.led || 0, lux: msg.lux ?? null, cct: msg.cct ?? null, ready: !!msg.ready }; break;
    case 'calibration': dev.calib = msg; devLog(`calibration ΔE=${msg.deltaE} ${msg.ok ? 'OK' : 'FAIL'}`); if (dev.auto) autoNext(); break;
    case 'capture': devLog(`capture -> ${msg.site}`); grabFrame(msg.site); break;
    case 'button': devLog('button pressed'); startAuto(); break;
    case 'error': devLog(`error ${msg.code}`); toast(msg.code === 'LIGHT_NOT_READY' ? 'شغّل الإضاءة الأول (180 أو أكتر).' : `خطأ من الجهاز: ${msg.code}`); dev.auto = false; break;
    case 'log': devLog(String(msg.text || '').slice(0, 120)); break;
    default: break;
  }
  dev.ui?.paint();
}
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { toast('الكاميرا مش متاحة على المتصفح ده.'); return; }
  try {
    dev.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    dev.ui?.paint();
  } catch { toast('ماقدرناش نفتح الكاميرا. اسمح بالكاميرا من إعدادات المتصفح.'); }
}
function stopCamera() { dev.stream?.getTracks().forEach((t) => t.stop()); dev.stream = null; }
function grabFrame(site) {
  const video = document.getElementById('dev-video');
  if (!video || !dev.stream || !video.videoWidth) {
    toast(`الكاميرا مش شغالة. اختار صورة ${SITE_AR[site]} من جهازك.`);
    const inp = h('input', { type: 'file', accept: 'image/*' });
    inp.addEventListener('change', async () => {
      try { state.captures[site] = await processFile(inp.files[0]); devLog(`frame stored (file) -> ${site}`); dev.ui?.paint(); if (dev.auto) autoNext(); }
      catch { toast('ماقدرناش نفتح الصورة.'); }
    });
    inp.click();
    return;
  }
  document.querySelector('.cam .flash')?.classList.remove('go');
  void document.querySelector('.cam .flash')?.offsetWidth;
  document.querySelector('.cam .flash')?.classList.add('go');
  state.captures[site] = processSource(video, video.videoWidth, video.videoHeight);
  devLog(`frame stored -> ${site} (luma ${state.captures[site].check.luma})`);
  dev.ui?.paint();
  if (dev.auto) autoNext();
}
async function send(cmd) {
  try { await dev.adapter.send(cmd); devLog(`-> ${JSON.stringify(cmd)}`); }
  catch (e) { toast('الجهاز مش متصل.'); devLog(`send failed: ${e.message}`); }
}
function startAuto() {
  if (dev.adapter?.state !== 'connected') return;
  dev.auto = true;
  dev.queue = ['led', 'calibrate', ...SITES];
  devLog('auto sequence started');
  autoNext();
}
function autoNext() {
  const step = dev.queue.shift();
  dev.ui?.paint();
  if (!step) { dev.auto = false; devLog('auto sequence done'); toast('الـ 3 صور جاهزين. روح لشاشة الفحص'); dev.ui?.paint(); return; }
  if (step === 'led') { send({ cmd: 'led', value: 220 }); setTimeout(autoNext, 600); return; }
  if (step === 'calibrate') { send({ cmd: 'calibrate' }); return; }
  setTimeout(() => send({ cmd: 'capture', site: step }), 500);
}

function renderDevice(root) {
  const realSupported = SerialDevice.supported();
  const led = s('g', { class: 'led-ring' });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    led.append(s('circle', { cx: 160 + Math.cos(a) * 44, cy: 92 + Math.sin(a) * 44, r: '6', fill: '#FFE9A8' }));
  }
  const glow = s('circle', { cx: '160', cy: '92', r: '70', fill: 'url(#glow)', opacity: '0' });
  const statusDot = s('circle', { cx: '262', cy: '40', r: '6', fill: '#bbb' });
  const visual = s('svg', { viewBox: '0 0 320 230', role: 'img', 'aria-label': 'رسم توضيحي لجهاز التصوير' },
    s('defs', {}, s('radialGradient', { id: 'glow' }, s('stop', { offset: '0', 'stop-color': '#FFF4C2', 'stop-opacity': '.95' }), s('stop', { offset: '1', 'stop-color': '#FFF4C2', 'stop-opacity': '0' }))),
    s('rect', { x: '40', y: '20', width: '240', height: '150', rx: '22', fill: '#5E0718' }),
    s('rect', { x: '52', y: '32', width: '216', height: '126', rx: '16', fill: '#2B0A12' }),
    glow, led,
    s('circle', { cx: '160', cy: '92', r: '26', fill: '#111', stroke: '#444', 'stroke-width': '4' }),
    s('circle', { cx: '160', cy: '92', r: '10', fill: '#1D4E89' }), s('circle', { cx: '155', cy: '87', r: '3', fill: '#fff', opacity: '.7' }),
    statusDot,
    s('rect', { x: '70', y: '170', width: '180', height: '34', rx: '8', fill: '#F1D6DA' }),
    s('text', { x: '160', y: '192', 'text-anchor': 'middle', 'font-size': '12', fill: '#5E0718' }, 'مكان الإيد / الوش'),
    s('text', { x: '62', y: '150', 'font-size': '9', fill: '#F6C9D0', style: 'direction:ltr', 'letter-spacing': '1' }, 'PEDIA PULSE'));

  const readings = h('div', { class: 'dev-readings' });
  const steps = h('div', { class: 'steps', 'aria-hidden': 'true' });
  const camBox = h('div', {});
  const logBox = h('div', { class: 'devlog', 'aria-live': 'off' });
  const connectBtn = h('button', { class: 'btn', type: 'button' });
  const ledRange = h('input', { type: 'range', min: '0', max: '255', value: '0', 'aria-label': 'شدة الإضاءة', style: { width: '100%', accentColor: '#A50E2D' } });
  const ctrl = h('div', { class: 'stack' });
  const capBtns = h('div', { class: 'grid3' });
  const gotoScan = h('a', { class: 'btn block', href: '#scan' }, 'روح للفحص بالصور دي', ic('arrow', 'ic sm'));

  const modeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'نوع الجهاز' },
    h('button', { type: 'button', 'aria-pressed': String(dev.mode === 'sim'), onclick: () => switchMode('sim') }, ic('flask', 'ic sm'), 'محاكاة داخلية'),
    h('button', { type: 'button', 'aria-pressed': String(dev.mode === 'real'), onclick: () => switchMode('real') }, ic('plug', 'ic sm'), 'جهاز حقيقي (أردوينو)'));

  async function switchMode(m) {
    if (dev.mode === m) return;
    if (dev.adapter) await dev.adapter.disconnect();
    dev.adapter = null; dev.mode = m; route();
  }
  connectBtn.addEventListener('click', async () => {
    if (dev.adapter?.state === 'connected') { await dev.adapter.disconnect(); return; }
    try {
      attachAdapter(dev.mode === 'sim' ? new SimulatedDevice() : new SerialDevice());
      paint();
      await dev.adapter.connect();
    } catch (e) {
      devLog(`connect failed: ${e.message}`);
      toast(e.message === 'WEB_SERIAL_UNSUPPORTED' ? 'التوصيل بالجهاز محتاج Chrome أو Edge على الكمبيوتر.' : 'ماقدرناش نوصل للجهاز.');
      paint();
    }
  });
  ledRange.addEventListener('change', () => send({ cmd: 'led', value: Number(ledRange.value) }));

  function paint() {
    const connected = dev.adapter?.state === 'connected';
    const connecting = dev.adapter?.state === 'connecting';
    connectBtn.textContent = connected ? 'افصل' : connecting ? 'بيتصل…' : dev.mode === 'sim' ? 'شغّل المحاكاة' : 'وصّل الجهاز (USB)';
    connectBtn.disabled = connecting || (dev.mode === 'real' && !realSupported);
    connectBtn.className = connected ? 'btn ghost' : 'btn';
    statusDot.setAttribute('fill', connected ? '#3BA272' : connecting ? '#F2C94C' : '#bbb');
    const k = dev.status.led / 255;
    led.style.opacity = String(0.25 + k * 0.75);
    led.style.filter = k > 0.1 ? `drop-shadow(0 0 ${4 + k * 8}px #FFE9A8)` : 'none';
    glow.setAttribute('opacity', String(k * 0.9));
    ledRange.value = String(dev.status.led); ledRange.disabled = !connected;
    readings.replaceChildren(
      reading('الاتصال', connected ? 'متصل' : connecting ? '…' : 'مفصول'),
      reading('الإضاءة (lux)', dev.status.lux ?? '-'),
      reading('حرارة اللون (K)', dev.status.cct ?? '-'),
      reading('المعايرة ΔE', dev.calib ? `${dev.calib.deltaE} ${dev.calib.ok ? 'سليمة' : 'محتاجة إعادة'}` : '-'));
    const done = SITES.filter((st) => state.captures[st]).length;
    steps.replaceChildren(...['الإضاءة', 'المعايرة', ...SITES].map((_, i) => {
      const stepDone = i === 0 ? dev.status.led >= 180 : i === 1 ? dev.calib?.ok : !!state.captures[SITES[i - 2]];
      return h('span', { class: stepDone ? 'done' : '' });
    }));
    ctrl.replaceChildren(
      h('div', { class: 'row' }, connectBtn,
        h('button', { class: 'btn soft', type: 'button', disabled: !connected || null, onclick: () => send({ cmd: 'calibrate' }) }, ic('target'), 'معايرة الألوان'),
        dev.mode === 'sim' ? h('button', { class: 'btn soft', type: 'button', disabled: !connected || dev.auto || null, onclick: () => dev.adapter.pressButton() }, ic('power'), 'زرار الجهاز (تصوير تلقائي)') :
          h('button', { class: 'btn soft', type: 'button', disabled: !connected || dev.auto || null, onclick: startAuto }, ic('camera'), 'تصوير تلقائي')),
      h('label', { class: 'field' }, `شدة إضاءة الـ LED: ${dev.status.led}`, ledRange));
    capBtns.replaceChildren(...SITES.map((st) => h('button', { class: `btn ${state.captures[st] ? 'soft' : 'ghost'} sm`, type: 'button', disabled: !connected || null, onclick: () => send({ cmd: 'capture', site: st }) },
      ic(state.captures[st] ? 'check' : SITE_IC[st], 'ic sm'), SITE_AR[st])));
    gotoScan.hidden = done < 3;
    // camera
    if (dev.stream) {
      if (!document.getElementById('dev-video')) {
        const v = h('video', { id: 'dev-video', autoplay: true, playsinline: true, muted: true });
        v.srcObject = dev.stream;
        camBox.replaceChildren(h('div', { class: 'cam' }, v, h('div', { class: 'frame' }), h('div', { class: 'flash' })),
          h('button', { class: 'linkbtn small', type: 'button', onclick: () => { stopCamera(); camBox.replaceChildren(); paint(); } }, 'اقفل الكاميرا'));
      }
    } else {
      camBox.replaceChildren(h('button', { class: 'btn soft block', type: 'button', onclick: startCamera }, ic('camera'), 'شغّل الكاميرا'),
        h('p', { class: 'muted small', text: 'من غير كاميرا، هنطلب منك تختار صورة لكل مكان لما الجهاز يطلب تصوير.' }));
    }
  }
  function paintLog() { logBox.replaceChildren(...dev.log.slice(-40).map((l) => h('div', { text: l }))); logBox.scrollTop = logBox.scrollHeight; }
  function reading(label, v) { return h('div', { class: 'reading' }, h('small', { text: label }), h('b', { text: String(v) })); }

  root.append(
    h('h1', { class: 'reveal', text: 'جهاز التصوير' }),
    h('p', { class: 'muted reveal', text: 'الجهاز بيثبّت الإضاءة ويعاير الألوان، عشان كل الصور تتاخد بنفس الظروف.' }),
    h('div', { class: 'reveal', style: { '--i': 1 } }, modeSeg),
  );
  if (dev.mode === 'real' && !realSupported) {
    root.append(h('div', { class: 'card reserved reveal', style: { '--i': 2, marginTop: '12px' } },
      h('h3', { class: 'row', style: { gap: '8px' } }, ic('plug'), 'مكان محجوز لتوصيل الأردوينو أو المتحكم'),
      h('p', { class: 'small', text: 'التوصيل بالـ USB محتاج Chrome أو Edge على الكمبيوتر (Web Serial). افتح الصفحة من هناك ووصّل الجهاز.' })));
  }
  root.append(
    h('div', { class: `card reveal ${dev.mode === 'real' ? 'reserved' : ''}`, style: { '--i': 2, marginTop: '12px' } },
      dev.mode === 'real' ? h('p', { class: 'small', style: { marginTop: 0 } }, h('b', { text: 'وضع الجهاز الحقيقي: ' }), 'أي متحكم (Arduino أو ESP32 أو Raspberry Pi Pico) بيبعت ويستقبل JSON سطر بسطر على سرعة 115200. ',
        h('a', { href: 'pedia_pulse_device.ino', download: true }, 'نزّل كود الأردوينو')) : null,
      h('div', { class: 'dev-visual' }, visual), readings, h('div', { style: { marginTop: '10px' } }, steps), h('div', { style: { marginTop: '10px' } }, ctrl)),
    h('div', { class: 'section-title', text: 'التصوير' }),
    h('div', { class: 'card flat stack' }, camBox, capBtns, gotoScan),
    h('details', { class: 'card flat', style: { marginTop: '12px' } },
      h('summary', { text: 'بروتوكول الاتصال (للمطوّرين)' }),
      h('pre', { class: 'devlog', style: { height: 'auto', marginTop: '8px' }, text: [
        'Serial 115200, one JSON object per line (\\n)',
        'APP -> DEVICE',
        '  {"cmd":"ping"}',
        '  {"cmd":"led","value":0-255}',
        '  {"cmd":"calibrate"}',
        '  {"cmd":"capture","site":"nail|palm|eyelid"}',
        'DEVICE -> APP',
        '  {"type":"hello","fw":"pp-0.1","device":"pedia-pulse-capture"}',
        '  {"type":"status","led":220,"lux":690,"cct":5000,"ready":true}',
        '  {"type":"calibration","deltaE":1.8,"ok":true}',
        '  {"type":"capture","site":"nail"}   // app grabs a camera frame now',
        '  {"type":"button"}                   // physical button: auto sequence',
        '  {"type":"error","code":"LIGHT_NOT_READY"}',
      ].join('\n') })),
    h('div', { class: 'section-title', text: 'سجل الجهاز' }), logBox,
  );
  dev.ui = { paint, paintLog };
  paint(); paintLog();
}

// Stop the camera when leaving the device screen.
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#device')) { stopCamera(); dev.ui = null; } });

route();
