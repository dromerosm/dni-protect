(() => {
'use strict';

// Everything below runs locally. The page has no network code at all, and its
// Content-Security-Policy (connect-src 'none', form-action 'none') blocks any
// connection the browser might attempt. test/audit.mjs fails the build if a
// network API appears in this file.

const MAX_SIDE = 1600;   // longest side of the output, in pixels
const JPEG_QUALITY = 0.88;

const I18N = {
  es: {
    title: 'Proteger DNI',
    docTitle: 'Proteger DNI: tacha y pon marca de agua sin subir nada | Crafted4AI',
    profileTitle: '1. ¿Para quién es la copia?',
    profileHelp: 'Cada destinatario necesita datos distintos. Al elegir uno se ajustan el color y la marca de agua, y verás qué conviene tachar.',
    coverTitle: 'Tacha',
    keepTitle: 'Deja visible',
    purposeId: 'SOLO PARA IDENTIFICACIÓN',
    purposeGuests: 'SOLO PARA REGISTRO DE VIAJEROS',
    profiles: {
      custom: {
        name: 'Personalizado',
        note: 'Elige tú qué tachar y cómo es la marca de agua.',
        cover: [
          'El CAN: 6 dígitos abajo a la derecha del anverso. Permite leer el chip por NFC.',
          'El número de soporte (anverso). También aparece en la primera línea de la zona de lectura mecánica del reverso.',
          'El número de equipo (reverso).',
          'La zona de lectura mecánica repite número, nombre y fecha de nacimiento. Tacharla puede hacer que el destinatario rechace la copia: decide según lo que te pidan.',
        ],
        keep: [],
      },
      bank: {
        name: 'Banco o entidad regulada',
        note: 'Bancos, aseguradoras, notarios, inmobiliarias o plataformas de criptomonedas tienen que comprobar tu identidad con el DNI antes de operar contigo ([Ley 10/2010, art. 3.2](ley10-3); [RD 304/2014, art. 6.1.a](rd304-6)). Además deben guardar una copia durante diez años, en un soporte que garantice «la correcta lectura de los datos» ([Ley 10/2010, art. 25](ley10-25); [RD 304/2014, art. 28.2](rd304-28)). Si la copia tiene datos tapados o está retocada, pueden rechazarla. Por eso este perfil deja el color y pone una marca de agua suave. Si el alta es online con selfie o videollamada, usa su aplicación: esta copia no sirve ahí.',
        cover: ['El CAN: 6 dígitos abajo a la derecha del anverso. Solo sirve para leer el chip y no lo necesitan.'],
        keep: ['Nombre y apellidos, número de DNI, número de soporte, foto, firma, fechas y la zona de lectura mecánica: todo lo que necesitan para comprobar que el documento es válido.'],
      },
      hotel: {
        name: 'Hotel o alquiler de coche',
        note: 'El [RD 933/2021](rd933-5) obliga a hoteles, apartamentos turísticos y empresas de alquiler de coches a llevar un registro con tus datos ([art. 5](rd933-5)). Un hotel tiene que anotar también el número de soporte del DNI ([anexo I](rd933-a1)); una empresa de alquiler de coches, no ([anexo II](rd933-a2)). La norma no les obliga a guardar una copia del DNI: puedes ofrecer que copien los datos o enseñarlo en persona.',
        cover: [
          'El CAN: 6 dígitos abajo a la derecha del anverso.',
          'El número de equipo (reverso).',
          'La zona de lectura mecánica del reverso: repite datos que ya se ven en el resto del documento.',
          'Para un alquiler de coche, también el número de soporte (anverso).',
        ],
        keep: ['Nombre y apellidos, sexo, número de DNI, nacionalidad, fecha de nacimiento y domicilio.', 'Para un hotel, también el número de soporte.'],
      },
      other: {
        name: 'Alquiler, trabajo u otra empresa',
        note: 'A un casero, una empresa o un gimnasio, en general, ninguna ley les obliga a guardar una copia de tu DNI. El RGPD les exige que los datos sean «adecuados, pertinentes y limitados a lo necesario» ([RGPD, art. 5.1.c](rgpd-5)), y muchas veces basta con verlo o con apuntar el nombre y el número. Pregunta qué necesitan de verdad.',
        cover: [
          'El CAN: 6 dígitos abajo a la derecha del anverso.',
          'El número de soporte (anverso) y el número de equipo (reverso).',
          'La zona de lectura mecánica del reverso.',
          'El domicilio y el lugar de nacimiento, y los nombres de los padres si aparecen.',
        ],
        keep: ['Nombre y apellidos, número de DNI y foto.'],
      },
    },
    offline: 'Descargar versión offline',
    langBtn: 'English',
    heroEyebrow: 'Herramienta · todo en tu navegador',
    heroTitleA: 'Protege tu DNI',
    heroTitleB: 'antes de enviarlo.',
    heroText: 'Endereza la foto, pásala a escala de grises, tapa los números que sobran y añade una marca de agua con quién la recibe y para qué. La imagen nunca sale de tu dispositivo.',
    madeBy: 'Un proyecto de Crafted4AI, un taller personal',
    privacy: 'Todo se procesa en tu navegador. La imagen no se sube a ningún servidor: la página bloquea cualquier conexión de red.',
    netLabel: 'Peticiones de red desde que cargó la página:',
    blockedLabel: 'intentos bloqueados:',
    step1: '2. Carga las fotos',
    front: 'Anverso',
    back: 'Reverso',
    dropHint: 'Haz clic o arrastra una imagen',
    step2: '3. Tacha los datos que no hacen falta',
    drawHelp: 'La foto se endereza sola al cargarla; puedes ajustarlo con el control. Después, arrastra sobre la imagen para dibujar un rectángulo negro.',
    tipsTitle: '¿Qué conviene tachar?',
    rotate: 'Girar 90°',
    straighten: 'Enderezar',
    autoStraight: 'Automático',
    undo: 'Deshacer',
    clear: 'Borrar tachones',
    gray: 'Escala de grises',
    step3: '4. Marca de agua',
    purpose: 'Finalidad',
    purposeDefault: 'SOLO PARA VALIDACIÓN',
    recipient: 'Destinatario',
    recipientPh: 'Empresa u organismo',
    date: 'Fecha',
    opacity: 'Opacidad',
    size: 'Tamaño del texto',
    wmPreview: 'Texto:',
    step4: '5. Descarga',
    dlPdf: 'Descargar PDF (las dos caras)',
    dlFront: 'JPG anverso',
    dlBack: 'JPG reverso',
    exportHelp: 'El resultado se genera de nuevo a partir de los píxeles: lo tachado no se puede recuperar y no lleva metadatos de la foto original (EXIF, GPS).',
    repo: 'Código fuente y auditoría en GitHub',
    howLink: 'Cómo funciona',
    footer: 'Sin servidor, sin cookies, sin analítica. Puedes comprobarlo en las herramientas de desarrollo del navegador, pestaña Red.',
    credits: 'Las fotos HEIC se decodifican con libheif (LGPL-3.0), incluida sin cambios a partir de libheif-js:',
    errPdf: 'Por ahora solo se aceptan imágenes (JPG, PNG, WebP o HEIC). Si tienes un PDF, haz una captura o expórtalo como imagen.',
    errFormat: 'El navegador no puede abrir este archivo. Prueba con JPG o PNG.',
    errHeic: 'No se ha podido leer la foto HEIC. Prueba a abrir la página en Safari o a exportarla como JPG.',
    timing: (ms) => `Último procesado: ${ms} ms en este dispositivo.`,
    filePrefix: 'DNI',
    fileDefault: 'protegido',
    sideFront: 'anverso',
    sideBack: 'reverso',
  },
  en: {
    title: 'Protect your ID card',
    docTitle: 'Protect your ID card: redact and watermark, nothing uploaded | Crafted4AI',
    profileTitle: '1. Who is the copy for?',
    profileHelp: 'Each recipient needs different data. Picking one sets the colour and the watermark, and shows what to cover.',
    coverTitle: 'Cover',
    keepTitle: 'Leave visible',
    purposeId: 'FOR IDENTIFICATION ONLY',
    purposeGuests: 'FOR GUEST REGISTRATION ONLY',
    profiles: {
      custom: {
        name: 'Custom',
        note: 'You choose what to cover and how the watermark looks.',
        cover: [
          'The CAN: 6 digits at the bottom right of the front. It lets anyone read the chip over NFC.',
          'The support number (front). It also appears in the first line of the machine-readable zone on the back.',
          'The equipment number (back).',
          'The machine-readable zone repeats the number, name and date of birth. Covering it may make the recipient reject the copy: decide based on what they asked for.',
        ],
        keep: [],
      },
      bank: {
        name: 'Bank or regulated firm',
        note: 'Banks, insurers, notaries, estate agents and crypto platforms must check your identity with your ID card before they deal with you (Spanish anti-money-laundering law: [Ley 10/2010, art. 3.2](ley10-3); [RD 304/2014, art. 6.1.a](rd304-6)). They must also keep a copy for ten years, stored so that the data can be read correctly ([Ley 10/2010, art. 25](ley10-25); [RD 304/2014, art. 28.2](rd304-28)). If data is covered or the copy looks edited, they may reject it. So this profile keeps the colour and uses a light watermark. If you sign up online with a selfie or a video call, use their app: this copy does not work there.',
        cover: ['The CAN: 6 digits at the bottom right of the front. It is only used to read the chip, and they do not need it.'],
        keep: ['Name, ID number, support number, photo, signature, dates and the machine-readable zone: everything they need to check the document is valid.'],
      },
      hotel: {
        name: 'Hotel or car rental',
        note: '[RD 933/2021](rd933-5) requires hotels, holiday flats and car rental firms to keep a record of your details ([art. 5](rd933-5)). A hotel must also record the ID card support number ([annex I](rd933-a1)); a car rental firm does not ([annex II](rd933-a2)). It does not require them to keep a copy of your ID: you can offer to let them copy the details, or show it in person.',
        cover: [
          'The CAN: 6 digits at the bottom right of the front.',
          'The equipment number (back).',
          'The machine-readable zone on the back: it repeats data that is already visible elsewhere.',
          'For a car rental, also the support number (front).',
        ],
        keep: ['Name, sex, ID number, nationality, date of birth and address.', 'For a hotel, also the support number.'],
      },
      other: {
        name: 'Rental, job or other company',
        note: 'In general, no law requires a landlord, an employer or a gym to keep a copy of your ID. The GDPR says personal data must be "adequate, relevant and limited to what is necessary" ([GDPR, art. 5.1.c](rgpd-5)), and often seeing it or noting your name and number is enough. Ask what they really need.',
        cover: [
          'The CAN: 6 digits at the bottom right of the front.',
          'The support number (front) and the equipment number (back).',
          'The machine-readable zone on the back.',
          'Your address and place of birth, and your parents\' names if they appear.',
        ],
        keep: ['Name, ID number and photo.'],
      },
    },
    offline: 'Download offline version',
    langBtn: 'Español',
    heroEyebrow: 'A tool · all in your browser',
    heroTitleA: 'Protect your ID card',
    heroTitleB: 'before you send it.',
    heroText: 'Straighten the photo, turn it grayscale, black out the numbers nobody needs and add a watermark that says who gets it and why. The image never leaves your device.',
    madeBy: 'A Crafted4AI project, a personal workshop',
    privacy: 'Everything is processed in your browser. The image is never uploaded: the page blocks every network connection.',
    netLabel: 'Network requests since the page loaded:',
    blockedLabel: 'blocked attempts:',
    step1: '2. Load the photos',
    front: 'Front',
    back: 'Back',
    dropHint: 'Click or drop an image',
    step2: '3. Cover what the recipient does not need',
    drawHelp: 'The photo is straightened when it loads; you can adjust it with the slider. Then drag over the image to draw a black box.',
    tipsTitle: 'What should I cover?',
    rotate: 'Rotate 90°',
    straighten: 'Straighten',
    autoStraight: 'Automatic',
    undo: 'Undo',
    clear: 'Clear boxes',
    gray: 'Grayscale',
    step3: '4. Watermark',
    purpose: 'Purpose',
    purposeDefault: 'FOR VALIDATION ONLY',
    recipient: 'Recipient',
    recipientPh: 'Company or agency',
    date: 'Date',
    opacity: 'Opacity',
    size: 'Text size',
    wmPreview: 'Text:',
    step4: '5. Download',
    dlPdf: 'Download PDF (both sides)',
    dlFront: 'Front JPG',
    dlBack: 'Back JPG',
    exportHelp: 'The output is rebuilt from the pixels: covered areas cannot be recovered and the original photo metadata (EXIF, GPS) is gone.',
    repo: 'Source code and audit on GitHub',
    howLink: 'How it works',
    footer: 'No server, no cookies, no analytics. You can check it in your browser developer tools, Network tab.',
    credits: 'HEIC photos are decoded with libheif (LGPL-3.0), included unchanged from libheif-js:',
    errPdf: 'Only images are accepted for now (JPG, PNG, WebP or HEIC). If you have a PDF, take a screenshot or export it as an image.',
    errFormat: 'Your browser cannot open this file. Try JPG or PNG.',
    errHeic: 'Could not read the HEIC photo. Try opening the page in Safari or exporting it as JPG.',
    timing: (ms) => `Last processing: ${ms} ms on this device.`,
    filePrefix: 'ID',
    fileDefault: 'protected',
    sideFront: 'front',
    sideBack: 'back',
  },
};

const $ = (id) => document.getElementById(id);
let lang = (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
const t = (key) => I18N[lang][key];

// Legal sources linked from the profile notes, written there as [text](key).
// Links open in a new tab (the photo in this tab stays) and send no referrer.
const SOURCES = {
  'ley10-3': 'https://www.boe.es/buscar/act.php?id=BOE-A-2010-6737#a3',
  'ley10-25': 'https://www.boe.es/buscar/act.php?id=BOE-A-2010-6737#a25',
  'rd304-6': 'https://www.boe.es/buscar/act.php?id=BOE-A-2014-4742#a6',
  'rd304-28': 'https://www.boe.es/buscar/act.php?id=BOE-A-2014-4742#a28',
  'rd933-5': 'https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#a5',
  'rd933-a1': 'https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#ai',
  'rd933-a2': 'https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#ai-2',
  'rgpd-5': 'https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807',
};

function sourceLink(text, key) {
  const a = document.createElement('a');
  a.href = SOURCES[key];
  a.rel = 'noreferrer noopener';
  a.target = '_blank';
  a.textContent = text;
  return a;
}

// Fills el with plain text, turning [text](key) into a link to that source.
function setLinkedText(el, s) {
  const parts = [];
  let last = 0;
  for (const m of s.matchAll(/\[([^\]]+)\]\(([a-z0-9-]+)\)/g)) {
    parts.push(s.slice(last, m.index));
    parts.push(SOURCES[m[2]] ? sourceLink(m[1], m[2]) : m[1]);
    last = m.index + m[0].length;
  }
  parts.push(s.slice(last));
  el.replaceChildren(...parts);
}

// What each recipient profile changes. Texts live in I18N[lang].profiles.
const PROFILES = {
  custom: { gray: true, purposeKey: 'purposeDefault', opacity: 0.35, size: 3.5 },
  bank: { gray: false, purposeKey: 'purposeId', opacity: 0.2, size: 3 },
  hotel: { gray: true, purposeKey: 'purposeGuests', opacity: 0.3, size: 3.5 },
  other: { gray: true, purposeKey: 'purposeDefault', opacity: 0.35, size: 3.5 },
};

const newSide = () => ({ bitmap: null, rotation: 0, fine: 0, autoFine: 0, base: null, rects: [], fileName: '' });
const state = {
  active: 'front',
  gray: true,
  sides: { front: newSide(), back: newSide() },
  profile: 'custom',
  // purposeKey names the I18N string the purpose came from, so it can follow a
  // language switch; it is cleared as soon as the user types their own text.
  wm: { purpose: '', purposeKey: 'purposeDefault', recipient: '', date: '', opacity: 0.35, size: 3.5 },
  drag: null,
  blocked: 0,
};

// ---------- i18n ----------
function defaultDate() {
  const d = new Date();
  const m = new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-GB', { month: 'short' }).format(d);
  return `${m.replace('.', '').toUpperCase()} ${d.getFullYear()}`;
}

function applyLang(first) {
  document.documentElement.lang = lang;
  document.title = t('docTitle');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const el of document.querySelectorAll('[data-lang]')) el.hidden = el.dataset.lang !== lang;
  $('lang').textContent = t('langBtn');
  for (const a of document.querySelectorAll('a[data-i18n="howLink"]')) a.hash = lang === 'es' ? 'como-funciona' : 'how-it-works';
  for (const key of ['front', 'back']) {
    const s = state.sides[key];
    if (s.fileName) $(`hint-${key}`).textContent = s.fileName;
  }
  // Swap the default purpose and date only if the user has not edited them.
  if (state.wm.purposeKey) state.wm.purpose = t(state.wm.purposeKey);
  if (first || state.wm.date === state.wm.autoDate) { state.wm.date = defaultDate(); state.wm.autoDate = state.wm.date; }
  $('wm-purpose').value = state.wm.purpose;
  $('wm-date').value = state.wm.date;
  renderProfile();
  updateWmText();
  redraw();
}

// ---------- recipient profiles ----------
function fillList(id, items) {
  const ul = $(id);
  ul.replaceChildren(...items.map((x) => { const li = document.createElement('li'); li.textContent = x; return li; }));
  ul.hidden = !items.length;
  $(`${id}-title`).hidden = !items.length;
  // The two profile lists sit in columns: hide the empty column itself.
  if (ul.parentElement.tagName === 'DIV') ul.parentElement.hidden = !items.length;
}

function renderProfile() {
  const p = t('profiles')[state.profile];
  for (const key of Object.keys(PROFILES)) {
    const b = $(`profile-${key}`);
    b.textContent = t('profiles')[key].name;
    b.setAttribute('aria-checked', String(key === state.profile));
  }
  setLinkedText($('profile-note'), p.note);
  fillList('profile-cover', p.cover);
  fillList('profile-keep', p.keep);
  fillList('tips-list', p.cover);
}

function setProfile(key) {
  const p = PROFILES[key];
  state.profile = key;
  state.wm.purposeKey = p.purposeKey;
  state.wm.purpose = t(p.purposeKey);
  state.wm.opacity = p.opacity;
  state.wm.size = p.size;
  $('wm-purpose').value = state.wm.purpose;
  $('wm-opacity').value = String(Math.round(p.opacity * 100));
  $('wm-size').value = String(p.size);
  if (state.gray !== p.gray) {
    state.gray = p.gray;
    $('gray').checked = p.gray;
    buildBase(state.sides.front);
    buildBase(state.sides.back);
  }
  renderProfile();
  updateWmText();
  redraw();
}

// ---------- network transparency ----------
function refreshNet() {
  // Resource entries the browser recorded after the page itself loaded.
  $('netCount').textContent = String(performance.getEntriesByType('resource').length);
  $('blockedCount').textContent = String(state.blocked);
}
document.addEventListener('securitypolicyviolation', () => { state.blocked += 1; refreshNet(); });
if (typeof PerformanceObserver === 'function') {
  try { new PerformanceObserver(refreshNet).observe({ type: 'resource', buffered: true }); } catch (_) { /* older browsers */ }
}

// ---------- HEIC ----------
async function isHeif(file) {
  if (/\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type)) return true;
  // ISO-BMFF: bytes 4..8 are "ftyp", then the major brand.
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = String.fromCharCode(...head.slice(4, 12));
  return /^ftyp(heic|heix|heim|heis|hevc|hevx|mif1|msf1)/.test(ascii);
}

let heifModule = null;
async function heif() {
  if (!heifModule) {
    let m = globalThis.libheif;
    if (!m) throw new Error('libheif missing');
    if (typeof m === 'function') m = m();
    if (m && typeof m.then === 'function') m = await m;
    if (m && m.ready && typeof m.ready.then === 'function') await m.ready;
    heifModule = m;
  }
  return heifModule;
}

async function decodeHeif(file) {
  const t0 = performance.now();
  const lib = await heif();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const images = new lib.HeifDecoder().decode(bytes);
  if (!images || !images.length) throw new Error('no image');
  const img = images[0];
  const w = img.get_width();
  const h = img.get_height();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const data = ctx.createImageData(w, h);
  await new Promise((resolve, reject) => {
    img.display(data, (out) => (out ? resolve() : reject(new Error('decode failed'))));
  });
  ctx.putImageData(data, 0, 0);
  for (const i of images) if (typeof i.free === 'function') i.free();
  const bmp = await createImageBitmap(c);
  c.width = 0; c.height = 0;
  showTiming(performance.now() - t0);
  return bmp;
}

// ---------- loading ----------
function showError(msg) {
  const el = $('error');
  el.textContent = msg || '';
  el.hidden = !msg;
}

async function loadFile(key, file) {
  showError('');
  if (!file) return;
  const tLoad = performance.now();
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) { showError(t('errPdf')); return; }
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (_) {
    // Chrome, Edge and Firefox cannot decode HEIC (iPhone photos); Safari can.
    // For those, decode it here with the bundled libheif (WebAssembly).
    if (await isHeif(file)) {
      try {
        bmp = await decodeHeif(file);
      } catch (e) {
        showError(`${t('errHeic')} (${e.message})`);
        return;
      }
    } else {
      showError(t('errFormat'));
      return;
    }
  }
  const s = state.sides[key];
  if (s.bitmap) s.bitmap.close();
  s.bitmap = bmp;
  s.rotation = 0;
  s.rects = [];
  s.fileName = file.name;
  s.autoFine = -detectSkew(bmp);   // rotate against the detected tilt
  s.fine = s.autoFine;
  $(`hint-${key}`).textContent = file.name;
  $(`drop-${key}`).classList.add('loaded');
  buildBase(s);
  showTiming(performance.now() - tLoad);  // decode + rotate + scale + grayscale
  for (const id of ['editor', 'mark', 'export']) $(id).hidden = false;
  setActive(key);
}

function wireDrop(key) {
  const input = $(`file-${key}`);
  const zone = $(`drop-${key}`);
  input.addEventListener('change', () => { loadFile(key, input.files[0]); input.value = ''; });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    loadFile(key, e.dataTransfer.files[0]);
  });
}

// ---------- image pipeline ----------
// base = source rotated, scaled to MAX_SIDE and (optionally) grayscale.
function buildBase(s) {
  if (!s.bitmap) { s.base = null; return; }
  const t0 = performance.now();
  const w0 = s.bitmap.width;
  const h0 = s.bitmap.height;
  const swap = s.rotation % 180 !== 0;
  let W = swap ? h0 : w0;
  let H = swap ? w0 : h0;
  const k = Math.min(1, MAX_SIDE / Math.max(W, H));
  W = Math.round(W * k);
  H = Math.round(H * k);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(((s.rotation + s.fine) * Math.PI) / 180);
  // Straightening by a small angle would leave white wedges in the corners;
  // zoom in just enough to cover the frame (a 2° turn crops about 3%).
  const cover = coverScale(W, H, s.fine);
  ctx.scale(cover, cover);
  ctx.drawImage(s.bitmap, (-w0 * k) / 2, (-h0 * k) / 2, w0 * k, h0 * k);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state.gray) {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      d[i] = y; d[i + 1] = y; d[i + 2] = y;
    }
    ctx.putImageData(img, 0, 0);
  }
  s.base = c;
  showTiming(performance.now() - t0);
}

function coverScale(W, H, deg) {
  const a = Math.abs((deg * Math.PI) / 180);
  const c = Math.cos(a), si = Math.sin(a);
  return Math.max(c + (H / W) * si, c + (W / H) * si);
}

// ---------- straightening ----------
// Finds how far the photo is tilted from horizontal with a projection profile,
// the classic document deskew method. Card edges and lines of text are long
// horizontal or vertical lines on the card. For each candidate angle, the edge
// points are projected onto rows (and columns); at the true tilt they pile up
// into a few sharp lines, which maximises the sum of squared bin weights.
// Short edges in the background barely count. Runs on a copy whose longest
// side is 800 px; takes about 20 ms. Returns the tilt in degrees (clockwise
// positive, as canvas rotate() measures it), or 0 when unsure.
const SKEW_RANGE = 20;   // degrees searched either way

function sampleForSkew(bitmap, target) {
  // Halve in steps with high-quality smoothing: one big downscale leaves
  // stair-stepped edges that bias every gradient towards 0° and 90°.
  let source = bitmap;
  let w = bitmap.width;
  let h = bitmap.height;
  while (Math.max(w, h) / 2 >= target) {
    const t = document.createElement('canvas');
    t.width = Math.round(w / 2);
    t.height = Math.round(h / 2);
    const tx = t.getContext('2d');
    tx.imageSmoothingQuality = 'high';
    tx.drawImage(source, 0, 0, t.width, t.height);
    source = t;
    w = t.width;
    h = t.height;
  }
  const k = Math.min(1, target / Math.max(w, h));
  const f = document.createElement('canvas');
  f.width = Math.max(16, Math.round(w * k));
  f.height = Math.max(16, Math.round(h * k));
  const fx = f.getContext('2d', { willReadFrequently: true });
  fx.imageSmoothingQuality = 'high';
  fx.drawImage(source, 0, 0, f.width, f.height);
  return { d: fx.getImageData(0, 0, f.width, f.height).data, w: f.width, h: f.height };
}

function detectSkew(bitmap) {
  const { d, w, h } = sampleForSkew(bitmap, 800);
  const L = new Float32Array(w * h);
  for (let i = 0, j = 0; j < L.length; i += 4, j += 1) L[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

  // Strong edge points, split into near-horizontal and near-vertical edges
  // (within about ±20° of the axis), with coordinates from the centre.
  const tan20 = 0.36;
  const hx = [], hy = [], hw = [], vx = [], vy = [], vw = [];
  const cx = w / 2, cy = h / 2;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const gx = L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - 1] - L[i + w - 1];
      const gy = L[i + w - 1] + 2 * L[i + w] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - w] - L[i - w + 1];
      const m = Math.hypot(gx, gy);
      if (m < 80) continue;
      const ax = Math.abs(gx), ay = Math.abs(gy);
      if (ay > ax) {
        if (ax > ay * tan20) continue;
        hx.push(x - cx); hy.push(y - cy); hw.push(m);
      } else {
        if (ay > ax * tan20) continue;
        vx.push(x - cx); vy.push(y - cy); vw.push(m);
      }
    }
  }
  if (hx.length + vx.length < 200) return 0;

  const D = Math.ceil(Math.hypot(w, h)) + 4;
  const off = D / 2;
  const rows = new Float64Array(D);
  const cols = new Float64Array(D);
  const score = (deg) => {
    const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    rows.fill(0);
    cols.fill(0);
    for (let k = 0; k < hx.length; k += 1) rows[Math.round(hy[k] * c - hx[k] * s + off)] += hw[k];
    for (let k = 0; k < vx.length; k += 1) cols[Math.round(vx[k] * c + vy[k] * s + off)] += vw[k];
    let q = 0;
    for (let i = 0; i < D; i += 1) q += rows[i] * rows[i] + cols[i] * cols[i];
    return q;
  };
  // Coarse search every 0.5°, then fine every 0.05° around the best.
  let best = 0;
  let bestScore = -1;
  for (let a = -SKEW_RANGE; a <= SKEW_RANGE; a += 0.5) {
    const q = score(a);
    if (q > bestScore) { bestScore = q; best = a; }
  }
  const coarse = best;
  for (let a = coarse - 0.6; a <= coarse + 0.6; a += 0.05) {
    const q = score(a);
    if (q > bestScore) { bestScore = q; best = a; }
  }
  return Math.abs(best) < 0.1 ? 0 : Math.round(best * 10) / 10;
}

function setFine(s, deg) {
  const next = Math.max(-SKEW_RANGE, Math.min(SKEW_RANGE, Math.round(deg * 10) / 10));
  if (next === s.fine) { syncFine(); return; }   // same geometry: keep everything
  s.fine = next;
  buildBase(s);
  syncFine();
  redraw();
}

// Boxes follow the image when the angle changes, so nothing they covered is
// uncovered. Each box keeps the rectangle and angle it was drawn with, and is
// always placed from that original, so moving the slider back and forth never
// makes it grow. The centre turns and scales with the image; the box becomes
// the bounding box of the turned original, so it still covers all of it.
function placeRect(s, r, W, H) {
  return r.deg === s.fine ? r : moveRect(r, W, H, r.deg, s.fine);
}

function moveRect(r, W, H, fromDeg, toDeg) {
  const ratio = coverScale(W, H, toDeg) / coverScale(W, H, fromDeg);
  const t = ((toDeg - fromDeg) * Math.PI) / 180;
  const c = Math.cos(t), sn = Math.sin(t);
  const px = (r.x + r.w / 2) * W - W / 2;
  const py = (r.y + r.h / 2) * H - H / 2;
  const nx = (px * c - py * sn) * ratio + W / 2;
  const ny = (px * sn + py * c) * ratio + H / 2;
  const wpx = r.w * W * ratio, hpx = r.h * H * ratio;
  const bw = wpx * Math.abs(c) + hpx * Math.abs(sn);
  const bh = wpx * Math.abs(sn) + hpx * Math.abs(c);
  return { x: (nx - bw / 2) / W, y: (ny - bh / 2) / H, w: bw / W, h: bh / H };
}

function syncFine() {
  const s = cur();
  $('fine').value = String(s.fine);
  $('fine-val').textContent = `${s.fine > 0 ? '+' : ''}${s.fine.toFixed(1)}°`;
  $('fine').disabled = !s.base;
  $('auto-straight').disabled = !s.base;
}

function wmText() {
  return [state.wm.purpose, state.wm.recipient, state.wm.date]
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean)
    .join(' · ');
}

function drawWatermark(ctx, W, H) {
  const text = wmText();
  if (!text) return;
  const fs = Math.max(10, Math.round((Math.max(W, H) * state.wm.size) / 100));
  ctx.save();
  ctx.font = `700 ${fs}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const unit = `${text}     `;
  const uw = ctx.measureText(unit).width;
  const diag = Math.hypot(W, H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 7);
  const gap = fs * 2.6;
  let row = 0;
  for (let y = -diag / 2; y <= diag / 2 + gap; y += gap, row += 1) {
    const off = (row % 2) * (uw / 2);
    for (let x = -diag / 2 - uw + off; x <= diag / 2; x += uw) {
      // A light halo first, so the text reads on dark and light areas alike.
      ctx.globalAlpha = state.wm.opacity * 0.7;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1, fs / 8);
      ctx.strokeText(unit, x, y);
      ctx.globalAlpha = state.wm.opacity;
      ctx.fillStyle = '#000';
      ctx.fillText(unit, x, y);
    }
  }
  ctx.restore();
}

function compose(s, ctx, W, H, draft) {
  ctx.drawImage(s.base, 0, 0, W, H);
  ctx.fillStyle = '#000';
  for (const r0 of s.rects) {
    const r = placeRect(s, r0, s.base.width, s.base.height);
    ctx.fillRect(r.x * W, r.y * H, r.w * W, r.h * H);
  }
  drawWatermark(ctx, W, H);
  if (draft) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(draft.x * W, draft.y * H, draft.w * W, draft.h * H);
    ctx.strokeStyle = '#e53935';
    ctx.lineWidth = Math.max(2, W / 400);
    ctx.strokeRect(draft.x * W, draft.y * H, draft.w * W, draft.h * H);
    ctx.restore();
  }
}

function cur() { return state.sides[state.active]; }

function redraw() {
  const s = cur();
  const c = $('preview');
  if (!s.base) { c.width = 1; c.height = 1; return; }
  if (c.width !== s.base.width || c.height !== s.base.height) {
    c.width = s.base.width;
    c.height = s.base.height;
  }
  compose(s, c.getContext('2d'), c.width, c.height, state.drag && normRect(state.drag));
  updateButtons();
}

function showTiming(ms) { $('timing').textContent = t('timing')(Math.round(ms)); }

// ---------- editor ----------
function setActive(key) {
  state.active = key;
  syncFine();
  for (const k of ['front', 'back']) {
    const tab = $(`tab-${k}`);
    tab.setAttribute('aria-selected', String(k === key));
    tab.disabled = !state.sides[k].base;
  }
  redraw();
}

function updateButtons() {
  const s = cur();
  $('undo').disabled = !s.rects.length;
  $('clear').disabled = !s.rects.length;
  $('rotate').disabled = !s.base;
  $('dl-front').disabled = !state.sides.front.base;
  $('dl-back').disabled = !state.sides.back.base;
  $('dl-pdf').disabled = !state.sides.front.base && !state.sides.back.base;
  for (const k of ['front', 'back']) $(`tab-${k}`).disabled = !state.sides[k].base;
}

function pointerPos(e) {
  const r = $('preview').getBoundingClientRect();
  const clamp = (v) => Math.min(1, Math.max(0, v));
  return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
}

function normRect(d) {
  return { x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
}

function wireCanvas() {
  const c = $('preview');
  c.addEventListener('pointerdown', (e) => {
    if (!cur().base) return;
    e.preventDefault();
    c.setPointerCapture(e.pointerId);
    const p = pointerPos(e);
    state.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  });
  c.addEventListener('pointermove', (e) => {
    if (!state.drag) return;
    const p = pointerPos(e);
    state.drag.x1 = p.x;
    state.drag.y1 = p.y;
    redraw();
  });
  const end = () => {
    if (!state.drag) return;
    const r = normRect(state.drag);
    state.drag = null;
    if (r.w > 0.004 && r.h > 0.004) cur().rects.push({ ...r, deg: cur().fine });
    redraw();
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

// ---------- watermark controls ----------
function updateWmText() { $('wm-text').textContent = wmText(); }

function wireWatermark() {
  const bind = (id, key, parse) => {
    $(id).addEventListener('input', (e) => {
      state.wm[key] = parse ? parse(e.target.value) : e.target.value;
      updateWmText();
      redraw();
    });
  };
  bind('wm-purpose', 'purpose');
  $('wm-purpose').addEventListener('input', () => { state.wm.purposeKey = null; });
  bind('wm-recipient', 'recipient');
  bind('wm-date', 'date');
  bind('wm-opacity', 'opacity', (v) => Number(v) / 100);
  bind('wm-size', 'size', Number);
}

// ---------- export ----------
function renderSide(s) {
  const c = document.createElement('canvas');
  c.width = s.base.width;
  c.height = s.base.height;
  compose(s, c.getContext('2d'), c.width, c.height, null);
  return c;
}

async function toJpeg(canvas) {
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', JPEG_QUALITY);
  });
  return new Blob([stripJpegMetadata(new Uint8Array(await blob.arrayBuffer()))], { type: 'image/jpeg' });
}

// Browsers may add metadata of their own when they encode a canvas (Safari
// writes a small EXIF block with the colour space and the pixel size). Drop
// every APP1-APP15 and comment segment before the image data, so the output
// carries no metadata in any browser. APP0 (JFIF) only says how to read the
// pixels, so it stays.
function stripJpegMetadata(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return b;
  const keep = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    if (marker === 0xda) break; // start of scan: the rest is image data
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
    if (end > b.length) return b; // malformed: leave it as the browser wrote it
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) keep.push(b.subarray(i, end));
    i = end;
  }
  keep.push(b.subarray(i));
  const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of keep) { out.set(p, o); o += p.length; }
  return out;
}

// Minimal PDF 1.4 writer: one A4 page with each side as a JPEG (DCTDecode)
// image. No metadata, no fonts, no scripts.
function makePdf(images) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); length += b.length; };
  const obj = (n, ...body) => { offsets[n] = length; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };

  const PW = 595.28, PH = 841.89, M = 56, GAP = 28;
  const slotW = PW - 2 * M;
  const slotH = (PH - 2 * M - (images.length - 1) * GAP) / images.length;
  let content = '';
  images.forEach((im, i) => {
    const k = Math.min(slotW / im.w, slotH / im.h);
    const w = im.w * k, h = im.h * k;
    const x = (PW - w) / 2;
    const slotTop = PH - M - i * (slotH + GAP);
    const y = slotTop - slotH + (slotH - h) / 2;
    content += `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im${i} Do Q\n`;
  });

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  const xobjects = images.map((_, i) => `/Im${i} ${5 + i} 0 R`).join(' ');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << ${xobjects} >> >> /Contents 4 0 R >>`);
  const contentBytes = enc.encode(content);
  obj(4, `<< /Length ${contentBytes.length} >>\nstream\n`, contentBytes, '\nendstream');
  images.forEach((im, i) => {
    obj(5 + i,
      `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`,
      im.bytes, '\nendstream');
  });
  const count = 4 + images.length;
  const xref = length;
  push(`xref\n0 ${count + 1}\n0000000000 65535 f \n`);
  for (let n = 1; n <= count; n += 1) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

function slug(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

function fileName(suffix, ext) {
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const who = slug(state.wm.recipient) || t('fileDefault');
  return [t('filePrefix'), who, suffix, stamp].filter(Boolean).join('-') + ext;
}

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function exportPdf() {
  const t0 = performance.now();
  const images = [];
  for (const key of ['front', 'back']) {
    const s = state.sides[key];
    if (!s.base) continue;
    const c = renderSide(s);
    const bytes = new Uint8Array(await (await toJpeg(c)).arrayBuffer());
    images.push({ bytes, w: c.width, h: c.height });
  }
  if (!images.length) return;
  const pdf = makePdf(images);
  showTiming(performance.now() - t0);
  save(pdf, fileName('', '.pdf'));
}

async function exportJpeg(key) {
  const s = state.sides[key];
  if (!s.base) return;
  const t0 = performance.now();
  const blob = await toJpeg(renderSide(s));
  showTiming(performance.now() - t0);
  save(blob, fileName(t(key === 'front' ? 'sideFront' : 'sideBack'), '.jpg'));
}

// ---------- wiring ----------
function init() {
  wireDrop('front');
  wireDrop('back');
  wireCanvas();
  wireWatermark();
  $('tab-front').addEventListener('click', () => setActive('front'));
  $('tab-back').addEventListener('click', () => setActive('back'));
  $('rotate').addEventListener('click', () => {
    const s = cur();
    if (!s.bitmap) return;
    s.rotation = (s.rotation + 90) % 360;
    s.rects = [];
    buildBase(s);
    redraw();
  });
  $('fine').addEventListener('input', (e) => { if (cur().bitmap) setFine(cur(), Number(e.target.value)); });
  $('auto-straight').addEventListener('click', () => { const s = cur(); if (s.bitmap) setFine(s, s.autoFine); });
  $('undo').addEventListener('click', () => { cur().rects.pop(); redraw(); });
  $('clear').addEventListener('click', () => { cur().rects = []; redraw(); });
  $('gray').addEventListener('change', (e) => {
    state.gray = e.target.checked;
    buildBase(state.sides.front);
    buildBase(state.sides.back);
    redraw();
  });
  for (const key of Object.keys(PROFILES)) $(`profile-${key}`).addEventListener('click', () => setProfile(key));
  $('dl-pdf').addEventListener('click', () => exportPdf().catch((e) => showError(String(e))));
  $('dl-front').addEventListener('click', () => exportJpeg('front').catch((e) => showError(String(e))));
  $('dl-back').addEventListener('click', () => exportJpeg('back').catch((e) => showError(String(e))));
  $('lang').addEventListener('click', () => { lang = lang === 'es' ? 'en' : 'es'; applyLang(false); });
  // The offline copy is this same file; from file:// there is nothing to download.
  if (location.protocol === 'file:') $('offline').hidden = true;
  applyLang(true);
  refreshNet();
}

init();
})();
