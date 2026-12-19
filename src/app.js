(() => {
'use strict';

// Everything below runs locally. The page has no network code at all, and its
// Content-Security-Policy (connect-src 'none', form-action 'none') blocks any
// connection the browser might attempt. test/audit.mjs fails the build if a
// network API appears in this file.

const MAX_SIDE = 1600;   // longest side of the output, in pixels
const JPEG_QUALITY = 0.88;
const SRC_SIDE = 2400;   // longest side of the copy the card is found and rectified from
const MAX_FILE_BYTES = 40 * 1024 * 1024;   // a 48-megapixel phone JPEG is about 15 MB
const MAX_PIXELS = 50e6;   // decoded size, checked before any full-size copy is made
const MIN_SIDE = 32;       // smaller photos cannot show an ID card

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
          'El número de soporte (anverso). En el DNI 3.0 y 4.0 está dos veces en el anverso: junto a los demás datos y grabado en láser arriba a la derecha. También aparece en la primera línea de la zona de lectura mecánica del reverso.',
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
          'Para un alquiler de coche, también el número de soporte. En el DNI 3.0 y 4.0 aparece dos veces en el anverso: junto a los demás datos y grabado en láser arriba a la derecha.',
        ],
        keep: ['Nombre y apellidos, sexo, número de DNI, nacionalidad, fecha de nacimiento y domicilio.', 'Para un hotel, también el número de soporte.'],
      },
      other: {
        name: 'Alquiler, trabajo u otra empresa',
        note: 'A un casero, una empresa o un gimnasio, en general, ninguna ley les obliga a guardar una copia de tu DNI. El RGPD les exige que los datos sean «adecuados, pertinentes y limitados a lo necesario» ([RGPD, art. 5.1.c](rgpd-5)), y muchas veces basta con verlo o con apuntar el nombre y el número. Pregunta qué necesitan de verdad.',
        cover: [
          'El CAN: 6 dígitos abajo a la derecha del anverso.',
          'El número de soporte (anverso) y el número de equipo (reverso). En el DNI 3.0 y 4.0 está dos veces en el anverso: junto a los demás datos y grabado en láser arriba a la derecha.',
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
    drawHelp: 'Si encuentra la tarjeta, la endereza por sus cuatro esquinas y tapa los campos del perfil elegido. Revisa siempre el resultado: arrastra sobre la imagen para añadir más rectángulos negros, deshaz o ajusta las esquinas. Si no la encuentra, la foto se endereza sola y tapas tú.',
    models: { dni2: 'DNIe 2.0', dni3: 'DNI 3.0', dni4: 'DNI 4.0', merged: 'DNI 3.0 o 4.0' },
    cardFound: (model, side) => `Tarjeta encontrada: ${model}, ${side}. Está enderezada por sus esquinas y lleva tapados los campos del perfil.`,
    cardFoundCustom: (model, side) => `Tarjeta encontrada: ${model}, ${side}. Está enderezada por sus esquinas. Con el perfil Personalizado no se tapa nada solo: dibuja tú los rectángulos.`,
    cardCheck: 'Comprueba que cada caja negra cae sobre su dato antes de descargar.',
    cardUnsure: 'No estoy seguro del modelo: comprueba las cajas con cuidado o elige el modelo.',
    cardSideSwap: (side) => `La foto parece el ${side}: se tapan los campos del ${side}.`,
    cardNone: 'No he encontrado la tarjeta. Puedes marcar sus esquinas o tapar a mano sobre la foto entera.',
    cardWhole: 'Usas la foto entera: endereza y tapa a mano.',
    cornersHelp: 'Arrastra cada esquina verde hasta la esquina de la tarjeta; la lupa te ayuda. Con teclado: 1 a 4 eligen esquina, las flechas la mueven y Mayúsculas más flecha va más rápido. Después pulsa «Listo».',
    corners: 'Ajustar esquinas',
    markCorners: 'Marcar esquinas',
    cornersDone: 'Listo',
    cornersCancel: 'Cancelar',
    useWhole: 'Usar la foto entera',
    useCard: 'Usar solo la tarjeta',
    rotate180: 'Girar 180°',
    modelLabel: 'Modelo',
    modelAuto: 'Automático',
    cornerNames: ['superior izquierda', 'superior derecha', 'inferior derecha', 'inferior izquierda'],
    cornerLive: (name, x, y) => `Esquina ${name}: x ${x}, y ${y}.`,
    cornerArea: 'Foto con las cuatro esquinas de la tarjeta',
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
    formatsHelp: 'Formatos: JPG, PNG o WebP. Las fotos HEIC del iPhone no se admiten. En el iPhone, elegir la foto desde esta página suele entregarla ya como JPG; para las fotos que hagas a partir de ahora, Ajustes > Cámara > Formatos > Más compatible. En el Mac, abre la foto en Vista Previa y usa Archivo > Exportar como JPEG.',
    errPdf: 'Solo se aceptan imágenes JPG, PNG o WebP. Si tienes un PDF, haz una captura o expórtalo como imagen.',
    errFormat: 'Este archivo no es una imagen JPG, PNG o WebP que el navegador pueda abrir.',
    errHeic: 'Las fotos HEIC no se admiten. Conviértela a JPG antes: en el Mac, ábrela en Vista Previa y usa Archivo > Exportar como JPEG. En el iPhone, elígela desde esta página, que suele recibirla ya como JPG; si no, guárdala en la app Archivos, mantenla pulsada y elige Acciones rápidas > Convertir imagen > JPEG.',
    errRebuild: 'No se ha podido rehacer la imagen. No ha cambiado nada.',
    errCorners: 'Esas esquinas no forman una tarjeta: muévelas hasta las cuatro esquinas de la tarjeta. Las cajas siguen como estaban.',
    errTooBig: 'La imagen es demasiado grande (máximo 40 MB y 50 megapíxeles).',
    errTooSmall: 'La imagen es demasiado pequeña para ver una tarjeta.',
    errExport: 'No se ha podido generar el archivo. Prueba de nuevo o con otro navegador.',
    errFramed: 'Esta página no funciona dentro de otra página. Ábrela directamente.',
    cardRental: 'Si la copia es para un alquiler de coches, tapa tú también el número de soporte. En el DNI 3.0 y 4.0 aparece dos veces en el anverso: junto a los demás datos y grabado en láser arriba a la derecha. Esta propuesta solo tapa lo que un hotel no necesita.',
    saveAs: (names) => `Se guardará como: ${names}. El nombre incluye el destinatario que escribiste en la marca de agua.`,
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
          'The support number (front). On the DNI 3.0 and 4.0 it is printed twice on the front: next to the other details and laser-engraved at the top right. It also appears in the first line of the machine-readable zone on the back.',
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
          'For a car rental, also the support number. On the DNI 3.0 and 4.0 it appears twice on the front: next to the other details and laser-engraved at the top right.',
        ],
        keep: ['Name, sex, ID number, nationality, date of birth and address.', 'For a hotel, also the support number.'],
      },
      other: {
        name: 'Rental, job or other company',
        note: 'In general, no law requires a landlord, an employer or a gym to keep a copy of your ID. The GDPR says personal data must be "adequate, relevant and limited to what is necessary" ([GDPR, art. 5.1.c](rgpd-5)), and often seeing it or noting your name and number is enough. Ask what they really need.',
        cover: [
          'The CAN: 6 digits at the bottom right of the front.',
          'The support number (front) and the equipment number (back). On the DNI 3.0 and 4.0 it is printed twice on the front: next to the other details and laser-engraved at the top right.',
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
    drawHelp: 'If the card is found, it is straightened by its four corners and the fields for the chosen profile are covered. Always check the result: drag over the image to add more black boxes, undo, or adjust the corners. If it is not found, the photo is straightened and you cover by hand.',
    models: { dni2: 'DNIe 2.0', dni3: 'DNI 3.0', dni4: 'DNI 4.0', merged: 'DNI 3.0 or 4.0' },
    cardFound: (model, side) => `Card found: ${model}, ${side}. It is straightened by its corners and the profile's fields are covered.`,
    cardFoundCustom: (model, side) => `Card found: ${model}, ${side}. It is straightened by its corners. The Custom profile covers nothing by itself: draw the boxes yourself.`,
    cardCheck: 'Check that each black box sits on its field before you download.',
    cardUnsure: 'Not sure about the model: check the boxes carefully, or pick the model.',
    cardSideSwap: (side) => `The photo looks like the ${side}: the ${side} fields are covered.`,
    cardNone: 'The card was not found. You can mark its corners, or cover by hand on the whole photo.',
    cardWhole: 'Using the whole photo: straighten and cover by hand.',
    cornersHelp: 'Drag each green corner onto the corner of the card; the magnifier helps. With a keyboard: 1 to 4 pick a corner, the arrows move it, and Shift plus an arrow moves faster. Then press "Done".',
    corners: 'Adjust corners',
    markCorners: 'Mark corners',
    cornersDone: 'Done',
    cornersCancel: 'Cancel',
    useWhole: 'Use the whole photo',
    useCard: 'Use only the card',
    rotate180: 'Rotate 180°',
    modelLabel: 'Model',
    modelAuto: 'Automatic',
    cornerNames: ['top left', 'top right', 'bottom right', 'bottom left'],
    cornerLive: (name, x, y) => `Corner ${name}: x ${x}, y ${y}.`,
    cornerArea: 'Photo with the four corners of the card',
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
    formatsHelp: 'Formats: JPG, PNG or WebP. iPhone HEIC photos are not accepted. On the iPhone, choosing the photo from this page usually hands it over as JPG; for the photos you take from now on, Settings > Camera > Formats > Most Compatible. On a Mac, open the photo in Preview and use File > Export as JPEG.',
    errPdf: 'Only JPG, PNG or WebP images are accepted. If you have a PDF, take a screenshot or export it as an image.',
    errFormat: 'This file is not a JPG, PNG or WebP image your browser can open.',
    errHeic: 'HEIC photos are not accepted. Convert it to JPG first: on a Mac, open it in Preview and use File > Export as JPEG. On the iPhone, choose it from this page, which usually receives it as JPG; if not, save it to the Files app, touch and hold it and choose Quick Actions > Convert Image > JPEG.',
    errRebuild: 'Could not rebuild the picture. Nothing has changed.',
    errCorners: 'Those corners do not make a card: move them to the four corners of the card. The boxes stay as they were.',
    errTooBig: 'The image is too large (40 MB and 50 megapixels at most).',
    errTooSmall: 'The image is too small to show a card.',
    errExport: 'Could not create the file. Try again or use another browser.',
    errFramed: 'This page does not work inside another page. Open it directly.',
    cardRental: 'If the copy is for a car rental, also cover the support number yourself. On the DNI 3.0 and 4.0 it appears twice on the front: next to the other details and laser-engraved at the top right. This proposal only covers what a hotel does not need.',
    saveAs: (names) => `It will be saved as: ${names}. The name includes the recipient you typed in the watermark.`,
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

// card: the outline, model, side and way up (Card.judge), or null. useCard:
// the editor shows the card rectified by its corners instead of the photo.
// edit: the four corners while the user adjusts them (photo pixels of pix).
const newSide = () => ({ bitmap: null, rotation: 0, fine: 0, autoFine: 0, base: null, rects: [], fileName: '',
  pix: null, pixCanvas: null, card: null, useCard: false, choice: 'auto', edit: null, sel: null });
const state = {
  active: 'front',
  gray: true,
  sides: { front: newSide(), back: newSide() },
  profile: 'custom',
  // purposeKey names the I18N string the purpose came from, so it can follow a
  // language switch; it is cleared as soon as the user types their own text.
  wm: { purpose: '', purposeKey: 'purposeDefault', recipient: '', date: '', opacity: 0.35, size: 3.5 },
  drag: null,
  corner: null,   // the corner being dragged: { i, dx, dy, id }
  blocked: 0,
  loading: 0,     // photos being read: downloads wait until they are done
  framed: true,    // until init() has checked that the page is not inside another page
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
  syncCardTools();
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
  if (held()) return;   // it changes the boxes: not while one is being drawn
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
  for (const k of ['front', 'back']) autoBoxes(state.sides[k]);
  renderProfile();
  syncCardTools();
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

// ---------- formats ----------
// Reads the first bytes: only JPEG, PNG and WebP are opened, whatever the file
// name or type says. HEIC and PDF are recognised only to explain what to do.
async function sniff(file) {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = (i, j) => String.fromCharCode(...b.slice(i, j));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(ascii(8, 12))) return 'heic';
  if (ascii(0, 5) === '%PDF-') return 'pdf';
  return '';
}

// Width and height from the file's own header, read before the browser
// decodes it, so an oversized image is refused without being decoded.
// Returns null when the header cannot be read.
async function imageSize(file, kind, alive = () => true) {
  const read = async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer());
  if (kind === 'png') {
    const b = await read(16, 8);
    if (b.length < 8) return null;
    const be = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    return { w: be(0), h: be(4) };
  }
  if (kind === 'webp') {
    const b = await read(12, 20);
    if (b.length < 18) return null;
    const tag = String.fromCharCode(...b.slice(0, 4));
    if (tag === 'VP8 ' && b.length >= 18) return { w: (b[14] | (b[15] << 8)) & 0x3fff, h: (b[16] | (b[17] << 8)) & 0x3fff };
    if (tag === 'VP8L') return { w: 1 + (b[9] | ((b[10] & 0x3f) << 8)), h: 1 + ((b[10] >> 6) | (b[11] << 2) | ((b[12] & 0x0f) << 10)) };
    if (tag === 'VP8X' && b.length >= 18) return { w: 1 + (b[12] | (b[13] << 8) | (b[14] << 16)), h: 1 + (b[15] | (b[16] << 8) | (b[17] << 16)) };
    return null;
  }
  // JPEG: walk the segments to the first start-of-frame marker, reading
  // the file in 64 KB blocks; fill bytes are skipped in memory. The walk
  // only moves forward, so it ends at the end of the file (at most 40 MB),
  // and it stops as soon as a newer photo is chosen for this side.
  let blockAt = 0, block = new Uint8Array(0);
  const fetchAt = async (at) => {
    if (!alive()) throw new Error('superseded');
    blockAt = at; block = await read(at, 65536);
  };
  const has = (at, n) => at >= blockAt && at + n <= blockAt + block.length;
  let at = 2;
  while (at + 4 <= file.size) {
    if (!has(at, 2)) await fetchAt(at);
    if (block[at - blockAt] !== 0xff) return null;
    if (block[at + 1 - blockAt] === 0xff) { at += 1; continue; }   // fill byte
    const solo = block[at + 1 - blockAt];
    if (solo === 0x01 || (solo >= 0xd0 && solo <= 0xd7)) { at += 2; continue; }   // TEM, RSTn: no length
    if (!has(at, 9)) { await fetchAt(at); if (!has(at, 4)) return null; }
    const b = (k) => block[at + k - blockAt];
    const m = b(1);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return has(at, 9) ? { w: (b(7) << 8) | b(8), h: (b(5) << 8) | b(6) } : null;
    }
    const len = (b(2) << 8) | b(3);
    if (len < 2) return null;
    at += 2 + len;
  }
  return null;
}

// ---------- loading ----------
// One message line. A message about the corners being edited is cleared only
// by the corner actions, and only clears its own kind: a warning about a
// photo that failed to load stays until the next load.
// One message line, built from separate messages: each side's load warning,
// the corner editor's, and any other. Each is replaced or cleared only by its
// own source, so a warning about one side survives work on the other.
const messages = { front: '', back: '', other: '', cornersfront: '', cornersback: '' };
function showError(msg, kind = 'other') {
  messages[kind] = msg || '';
  const text = [...new Set(['front', 'back', 'other', 'cornersfront', 'cornersback'].map((k) => messages[k]).filter(Boolean))].join(' ');
  const el = $('error');
  el.textContent = text;
  el.hidden = !text;
}
function clearCornerError(key = state.active) { showError('', `corners${key}`); }

const loads = { front: 0, back: 0 };

async function loadFile(key, file) {
  if (!file || state.framed) return;
  showError('', key);
  showError('', 'other');
  const gen = ++loads[key];   // a later file for this side replaces this one
  state.loading += 1;
  updateButtons();
  try {
    await readSide(key, file, gen);
  } catch (_) {
    if (gen === loads[key]) showError(t('errFormat'), key);
  } finally {
    state.loading -= 1;
    updateButtons();
  }
}

// The new photo is prepared in a side of its own. The current side (photo,
// boxes, preview) is replaced only once the new one is complete, so a photo
// that fails half way can never leave the old picture without its boxes.
async function readSide(key, file, gen) {
  const tLoad = performance.now();
  // Only the latest selection for this side may report or change anything.
  const current = () => gen === loads[key];
  const fail = (msg) => { if (current()) showError(t(msg), key); };
  const kind = await sniff(file);
  if (!current()) return;
  if (kind === 'pdf') { fail('errPdf'); return; }
  if (kind === 'heic') { fail('errHeic'); return; }
  if (!kind) { fail('errFormat'); return; }
  if (file.size > MAX_FILE_BYTES) { fail('errTooBig'); return; }
  const size = await imageSize(file, kind, current);
  if (!current()) return;
  if (!size) { fail('errFormat'); return; }
  if (size.w * size.h > MAX_PIXELS) { fail('errTooBig'); return; }
  if (Math.min(size.w, size.h) < MIN_SIDE) { fail('errTooSmall'); return; }
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (_) {
    fail('errFormat');
    return;
  }
  if (!current()) { bmp.close(); return; }
  if (bmp.width * bmp.height > MAX_PIXELS) { bmp.close(); fail('errTooBig'); return; }
  if (Math.min(bmp.width, bmp.height) < MIN_SIDE) { bmp.close(); fail('errTooSmall'); return; }
  const n = newSide();
  try {
    n.bitmap = bmp;
    n.fileName = file.name;
    n.autoFine = -detectSkew(bmp);   // rotate against the detected tilt
    n.fine = n.autoFine;
    findCard(n, key);
    buildBase(n);
    autoBoxes(n);
  } catch (_) {
    bmp.close();
    fail('errFormat');
    return;
  }
  if (!current()) { bmp.close(); return; }
  const old = state.sides[key];
  // A box or corner being dragged on the photo that is being replaced is
  // dropped: it belongs to the old picture.
  if (state.drag && state.drag.side === old) { state.drag = null; updateButtons(); }
  if (state.active === key) state.corner = null;
  if (old.edit) clearCornerError(key);   // its corner editor goes with it
  state.sides[key] = n;
  if (old.bitmap) old.bitmap.close();
  $(`hint-${key}`).textContent = file.name;
  $(`drop-${key}`).classList.add('loaded');
  showTiming(performance.now() - tLoad);  // decode + find + rotate + scale + grayscale
  for (const id of ['editor', 'mark', 'export']) $(id).hidden = false;
  // Not while a box or a corner is being dragged on the other side: it stays
  // there. The side just loaded is repainted before downloads are enabled.
  if (state.drag || state.corner) updateButtons();
  else setActive(key);
  if (state.active === key) redraw();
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
  if (s.useCard && s.card) { buildCardBase(s); return; }
  const t0 = performance.now();
  const { w0, h0, W, H, k, cover } = wholeGeometry(s);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(((s.rotation + s.fine) * Math.PI) / 180);
  ctx.scale(cover, cover);
  ctx.drawImage(s.bitmap, (-w0 * k) / 2, (-h0 * k) / 2, w0 * k, h0 * k);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state.gray) {
    const img = ctx.getImageData(0, 0, W, H);
    toGray(img.data);
    ctx.putImageData(img, 0, 0);
  }
  s.base = c;
  showTiming(performance.now() - t0);
}

// Size and placement of the whole photo in the editor: turned by the quarter
// turns and the straightening angle, scaled to MAX_SIDE. Straightening by a
// small angle would leave white wedges in the corners, so the photo is zoomed
// just enough to cover the frame (a 2° turn crops about 3%).
function wholeGeometry(s, fine = s.fine) {
  const w0 = s.bitmap.width;
  const h0 = s.bitmap.height;
  const swap = s.rotation % 180 !== 0;
  const k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
  const W = Math.max(1, Math.round((swap ? h0 : w0) * k));
  const H = Math.max(1, Math.round((swap ? w0 : h0) * k));
  return { w0, h0, W, H, k, cover: coverScale(W, H, fine), theta: ((s.rotation + fine) * Math.PI) / 180 };
}

// What the editor shows (fractions of the picture) and the photo copy the
// card is found in (pixels of s.pix), in both directions. Boxes the user drew
// go through the photo whenever the picture changes (quarter turn, corners,
// model, way up, card or whole photo), so they keep covering the same spot.
function frameOf(s, fine = s.fine) {
  if (s.useCard && s.card) {
    const card = s.card;   // this card, not whatever s.card becomes later
    return {
      toPix: (u, v) => Card.fromCard(card, u, v),
      fromPoly: (pts) => Card.toCardPolygon(card, pts),
      card: true,
    };
  }
  const g = wholeGeometry(s, fine);
  const kx = s.pix.w / g.w0, ky = s.pix.h / g.h0;
  const c = Math.cos(g.theta), sn = Math.sin(g.theta);
  const m = g.cover * g.k;
  return {
    toPix: (u, v) => {
      const px = u * g.W - g.W / 2, py = v * g.H - g.H / 2;
      return { x: ((px * c + py * sn) / m + g.w0 / 2) * kx, y: ((-px * sn + py * c) / m + g.h0 / 2) * ky };
    },
    fromPoly: (pts) => pts.map(({ x, y }) => {
      const qx = x / kx - g.w0 / 2, qy = y / ky - g.h0 / 2;
      return { x: ((qx * c - qy * sn) * m + g.W / 2) / g.W, y: ((qx * sn + qy * c) * m + g.H / 2) / g.H };
    }),
    card: false,
  };
}

// Runs `change` (which alters the side's picture) and moves the boxes the
// user drew onto the new picture. Each box remembers the four photo corners it
// was first placed from, and is drawn as their bounding box in the current
// picture: it covers at least what it covered, and repeated changes never make
// it grow. Boxes are not cut at the picture's edge, so moving a corner back
// brings them back whole. All or nothing: if the new picture cannot be built
// or a box cannot be placed on it, the side is left exactly as it was.
function keepDrawn(s, change, msg = 'errRebuild') {
  const saved = { rotation: s.rotation, fine: s.fine, useCard: s.useCard, card: s.card, rects: s.rects, base: s.base };
  try {
    change();
    s.rects = s.rects.filter((r) => !r.field).map((r) => ({ photo: r.photo }));
    placeDrawn(s);
    buildBase(s);
    autoBoxes(s);
    return true;
  } catch (_) {
    Object.assign(s, saved);
    showError(t(msg), msg === 'errCorners' ? `corners${s.key}` : 'other');
    return false;
  }
}

// The four photo corners of a box drawn on the current picture.
function photoCorners(s, r) {
  const f = frameOf(s);
  return [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([u, v]) => f.toPix(u, v));
}

// Every box the user drew keeps the four photo corners it was drawn over,
// and only those. Its place on the current picture is worked out from them
// each time the picture changes (quarter turn, angle, corners, model, card or
// whole photo), as the bounding box of where they land: it always covers at
// least what it covered when drawn, never grows from one change to the next,
// and comes back whole when its pixels come back into view. On the card,
// only the part inside the card outline counts. Throws if a box cannot be
// placed, so the caller can undo the change.
function placeDrawn(s) {
  const f = frameOf(s);
  const clip = (v) => Math.min(2, Math.max(-1, v));   // the picture is 0..1
  for (const r of s.rects) {
    if (!r.photo) continue;
    const pts = f.fromPoly(r.photo);
    if (!pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) throw new Error('box');
    if (!pts.length) { Object.assign(r, { x: 0, y: 0, w: 0, h: 0, deg: 0 }); continue; }   // outside the card
    const x0 = clip(Math.min(...pts.map((p) => p.x))), x1 = clip(Math.max(...pts.map((p) => p.x)));
    const y0 = clip(Math.min(...pts.map((p) => p.y))), y1 = clip(Math.max(...pts.map((p) => p.y)));
    Object.assign(r, { x: x0, y: y0, w: x1 - x0, h: y1 - y0, deg: f.card ? 0 : s.fine });
  }
}

// Four corners that make a usable card outline: a convex quadrilateral
// covering at least 1% of the photo.
function goodQuad(s, quad) {
  const q = Card.orderQuad(quad);
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (!Number.isFinite(cross) || Math.abs(cross) < 1e-6) return false;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  let area = 0;
  for (let i = 0; i < 4; i += 1) area += q[i].x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * q[i].y;
  return Math.abs(area) / 2 >= 0.01 * s.pix.w * s.pix.h;
}

function toGray(d) {
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    d[i] = y; d[i + 1] = y; d[i + 2] = y;
  }
}

// ---------- card ----------
// The card, found in a copy of the photo (pix, at most SRC_SIDE) and drawn
// flat from its four corners. Nothing here leaves the page either: it is
// plain arithmetic on pixels (vision.js, card.js).
function findCard(s, key) {
  const t0 = performance.now();
  const k = Math.min(1, SRC_SIDE / Math.max(s.bitmap.width, s.bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(s.bitmap.width * k));
  c.height = Math.max(1, Math.round(s.bitmap.height * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s.bitmap, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  s.pix = { w: c.width, h: c.height, data: d.data };
  s.pixCanvas = c;
  s.key = key;
  s.choice = 'auto';
  s.card = Card.find(s.pix, key, s.choice);
  s.useCard = !!(s.card && s.card.confident);
  s.edit = null;
  showTiming(performance.now() - t0);
}

function buildCardBase(s) {
  const W = MAX_SIDE;
  const H = Math.round(W / Card.CARD_RATIO);
  const img = Card.rectify(s.pix, s.card.quad, s.card.flipped, W, H);
  if (state.gray) toGray(img.data);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  c.getContext('2d').putImageData(new ImageData(img.data, W, H), 0, 0);
  s.base = c;
}

// Replaces the proposed boxes with those of the current profile. Boxes the
// user drew stay.
function autoBoxes(s) {
  s.rects = s.rects.filter((r) => !r.field);
  if (!s.useCard || !s.card) return;
  for (const b of Card.boxes(s.card, state.profile)) s.rects.push({ x: b.x, y: b.y, w: b.w, h: b.h, deg: 0, field: b.field });
}

// Starts the card again from new corners or a new model choice. Boxes the
// user drew keep covering the same spot of the photo.
function rejudge(s, quad, msg) {
  return keepDrawn(s, () => {
    s.card = Card.judge(s.pix, Card.orderQuad(quad), s.key, s.choice);
    s.useCard = true;
  }, msg);
}

function cardStatus(s) {
  if (!s.bitmap) return '';
  if (s.edit) return t('cornersHelp');
  if (!s.useCard) return s.card && s.card.confident ? t('cardWhole') : t('cardNone');
  const c = s.card;
  const sideName = t(c.side === 'front' ? 'sideFront' : 'sideBack');
  const model = t('models')[c.merged ? 'merged' : c.model];
  const parts = [t(state.profile === 'custom' ? 'cardFoundCustom' : 'cardFound')(model, sideName)];
  if (c.side !== s.key) parts.push(t('cardSideSwap')(sideName));
  if (c.unsure || !c.confident) parts.push(t('cardUnsure'));
  if (state.profile === 'hotel' && c.side === 'front') parts.push(t('cardRental'));
  parts.push(t('cardCheck'));
  return parts.join(' ');
}

// Shows the card tools that fit the active side's state.
function syncCardTools() {
  const s = cur();
  const status = $('card-status');
  status.textContent = cardStatus(s);
  status.hidden = !s.bitmap;
  status.classList.toggle('warn', !!s.bitmap && (!s.useCard || !!s.edit || s.card.unsure || !s.card.confident || s.card.side !== s.key));
  const editing = !!s.edit;
  $('corners').hidden = editing || !s.bitmap;
  $('corners').textContent = t(s.card ? 'corners' : 'markCorners');
  $('corners-done').hidden = !editing;
  $('corners-cancel').hidden = !editing;
  $('whole').hidden = editing || !s.card;
  $('whole').textContent = t(s.useCard ? 'useWhole' : 'useCard');
  $('model-box').hidden = editing || !s.useCard;
  $('model').value = s.choice;
  $('rotate').textContent = t(s.useCard ? 'rotate180' : 'rotate');
  $('preview').tabIndex = editing ? 0 : -1;
  if (editing) $('preview').setAttribute('aria-label', t('cornerArea'));
  else $('preview').removeAttribute('aria-label');
  // While the corners move, only "Done" applies. On the rectified card the
  // straightening slider has nothing to do, so it is hidden too.
  for (const id of ['rotate', 'undo', 'clear']) $(id).hidden = editing;
  $('gray').closest('label').hidden = editing;
  $('fine').closest('label').hidden = editing || s.useCard;
  $('auto-straight').hidden = editing || s.useCard;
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
  const prev = { fine: s.fine, base: s.base, rects: s.rects };
  s.fine = next;
  try {
    s.rects = s.rects.map((r) => ({ ...r }));
    placeDrawn(s);
    buildBase(s);
  } catch (_) {
    Object.assign(s, prev);   // boxes, angle and picture always go together
    showError(t('errRebuild'));
  }
  syncFine();
  redraw();
}

// Boxes follow the image when the angle changes, so nothing they covered is
// uncovered. Each box keeps the rectangle and angle it was drawn with, and is
// always placed from that original, so moving the slider back and forth never
// makes it grow. The centre turns and scales with the image; the box becomes
// the bounding box of the turned original, so it still covers all of it.
function placeRect(s, r, W, H) {
  // On the rectified card there is no straightening angle: boxes stay put.
  return s.useCard || r.deg === s.fine ? r : moveRect(r, W, H, r.deg, s.fine);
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
  $('fine').disabled = held() || !s.base || s.useCard;
  $('auto-straight').disabled = held() || !s.base || s.useCard;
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
    // Whole pixels, rounded outwards: a box never leaves a half-covered edge.
    const x0 = Math.floor(r.x * W), y0 = Math.floor(r.y * H);
    ctx.fillRect(x0, y0, Math.ceil((r.x + r.w) * W) - x0, Math.ceil((r.y + r.h) * H) - y0);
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
  if (s.edit) { drawCorners(s, c); updateButtons(); syncCardTools(); return; }
  if (!s.base) { c.width = 1; c.height = 1; return; }
  if (c.width !== s.base.width || c.height !== s.base.height) {
    c.width = s.base.width;
    c.height = s.base.height;
  }
  compose(s, c.getContext('2d'), c.width, c.height, state.drag && normRect(state.drag));
  updateButtons();
  syncCardTools();
}

// ---------- corners ----------
// The photo with the card outline and four handles. While a corner is moved,
// a magnifier shows the photo around it, 3x larger, above the finger (below
// it near the top edge), so the finger never hides the spot being placed.
const LOUPE = { radius: 64, zoom: 3, gap: 110 };   // CSS pixels
const pxPerCss = (c) => c.width / (c.getBoundingClientRect().width || c.width);
const handleRadius = (c) => Math.max(4, 14 * pxPerCss(c));

function drawCorners(s, c) {
  if (c.width !== s.pix.w || c.height !== s.pix.h) { c.width = s.pix.w; c.height = s.pix.h; }
  const ctx = c.getContext('2d');
  ctx.drawImage(s.pixCanvas, 0, 0);
  const q = s.edit;
  const k = pxPerCss(c);
  ctx.save();
  ctx.beginPath();
  q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.lineWidth = Math.max(2, 3 * k);
  ctx.strokeStyle = '#22c55e';
  ctx.stroke();
  const active = state.corner ? state.corner.i : (document.activeElement === c ? s.sel : null);
  q.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, handleRadius(c), 0, 2 * Math.PI);
    ctx.fillStyle = i === active ? 'rgba(250,204,21,.55)' : 'rgba(34,197,94,.35)';
    ctx.fill();
    ctx.lineWidth = Math.max(2, 2 * k);
    ctx.strokeStyle = i === active ? '#facc15' : '#fff';
    ctx.stroke();
  });
  ctx.restore();
  if (active !== null && active !== undefined) drawLoupe(s, c, ctx, q, active);
}

function drawLoupe(s, c, ctx, q, i) {
  const k = pxPerCss(c);
  const R = LOUPE.radius * k;
  const p = q[i];
  const cx = Math.min(c.width - R, Math.max(R, p.x));
  let cy = p.y - LOUPE.gap * k;
  if (cy - R < 0) cy = p.y + LOUPE.gap * k;
  cy = Math.min(c.height - R, Math.max(R, cy));
  const z = LOUPE.zoom;
  const map = (a) => ({ x: cx + (a.x - p.x) * z, y: cy + (a.y - p.y) * z });
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.closePath();
  ctx.fillStyle = '#0f172a'; ctx.fill();
  ctx.clip();
  ctx.drawImage(s.pixCanvas, p.x - R / z, p.y - R / z, (2 * R) / z, (2 * R) / z, cx - R, cy - R, 2 * R, 2 * R);
  // The two card sides that meet here, thin, so the real edge stays visible.
  ctx.strokeStyle = 'rgba(34,197,94,.9)'; ctx.lineWidth = Math.max(1, k * 1.5);
  const a = map(q[(i + 3) % 4]); const b = map(p); const d = map(q[(i + 1) % 4]);
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(d.x, d.y); ctx.stroke();
  // Crosshair on the exact corner.
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = Math.max(1, k);
  const t = 10 * k;
  ctx.beginPath();
  ctx.moveTo(b.x - t, b.y); ctx.lineTo(b.x - t / 3, b.y); ctx.moveTo(b.x + t / 3, b.y); ctx.lineTo(b.x + t, b.y);
  ctx.moveTo(b.x, b.y - t); ctx.lineTo(b.x, b.y - t / 3); ctx.moveTo(b.x, b.y + t / 3); ctx.lineTo(b.x, b.y + t);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI);
  ctx.lineWidth = 3 * k; ctx.strokeStyle = '#facc15'; ctx.stroke();
}

function startCorners() {
  const s = cur();
  if (!s.pix || held()) return;
  const q = s.card ? s.card.quad : Card.defaultQuad(s.pix.w, s.pix.h);
  s.edit = q.map((p) => ({ x: p.x, y: p.y }));
  s.sel = null;
  redraw();
  $('preview').focus({ preventScroll: true });
}

// Leaves corner editing without changing anything.
function cancelCorners() {
  const s = cur();
  if (!s.edit || held()) return;
  s.edit = null;
  clearCornerError();
  redraw();
}

function finishCorners() {
  const s = cur();
  if (!s.edit || held()) return;
  const q = s.edit;
  // Corners that do not make a card stay in edit mode; nothing changes.
  if (!goodQuad(s, q)) { showError(t('errCorners'), `corners${s.key}`); redraw(); return; }
  s.edit = null;
  state.corner = null;
  if (!rejudge(s, q, 'errCorners')) s.edit = q;
  else clearCornerError();
  redraw();
  $('corners').focus({ preventScroll: true });
}

function announceCorner(s) {
  const live = $('corner-live');
  if (!s.edit || s.sel === null) { live.textContent = ''; return; }
  const p = s.edit[s.sel];
  live.textContent = t('cornerLive')(t('cornerNames')[s.sel], Math.round(p.x), Math.round(p.y));
}

function showTiming(ms) { $('timing').textContent = t('timing')(Math.round(ms)); }

// ---------- editor ----------
function setActive(key) {
  if ((state.drag || state.corner) && key !== state.active) return;
  state.active = key;
  syncFine();
  for (const k of ['front', 'back']) {
    const tab = $(`tab-${k}`);
    tab.setAttribute('aria-selected', String(k === key));
    tab.disabled = !state.sides[k].base;
  }
  redraw();
}

// A box or a corner is being dragged. Nothing may change the picture under
// it until it is let go.
const held = () => !!(state.drag || state.corner);

function updateButtons() {
  const s = cur();
  $('undo').disabled = held() || !s.rects.length;
  $('clear').disabled = held() || !s.rects.length;
  $('rotate').disabled = held() || !s.base;
  for (const id of ['corners', 'whole', 'model', 'corners-done', 'corners-cancel']) $(id).disabled = held();
  for (const k of Object.keys(PROFILES)) $(`profile-${k}`).disabled = held();
  $('fine').disabled = held() || !s.base || s.useCard;
  $('auto-straight').disabled = held() || !s.base || s.useCard;
  // Not while a photo loads, or while a box or corner is being dragged: the
  // file must be what the editor shows once the finger is lifted.
  // Nor while corners are being adjusted: the outline shown is not applied
  // until "Done".
  const busy = state.loading > 0 || !!state.drag || !!state.corner
    || !!state.sides.front.edit || !!state.sides.back.edit;
  $('dl-front').disabled = busy || !state.sides.front.base;
  $('dl-back').disabled = busy || !state.sides.back.base;
  $('dl-pdf').disabled = busy || (!state.sides.front.base && !state.sides.back.base);
  // No switching sides in the middle of a drag: the draft stays with its side.
  for (const k of ['front', 'back']) $(`tab-${k}`).disabled = !state.sides[k].base || !!state.drag || !!state.corner;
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
  const pixPoint = (e, s) => { const p = pointerPos(e); return { x: p.x * s.pix.w, y: p.y * s.pix.h }; };
  c.addEventListener('pointerdown', (e) => {
    const s = cur();
    if (held()) return;   // one gesture at a time, by one finger
    if (s.edit) {
      const p = pixPoint(e, s);
      let best = -1;
      let bestD = handleRadius(c) * 2.2;
      s.edit.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bestD) { bestD = d; best = i; } });
      if (best < 0) return;
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch (_) { /* keeps working without capture */ }
      // Keep the offset between finger and corner, so the corner does not jump.
      state.corner = { i: best, id: e.pointerId, dx: s.edit[best].x - p.x, dy: s.edit[best].y - p.y, from: s.edit[best] };
      updateButtons();
      s.sel = best;
      redraw();
      return;
    }
    if (!s.base) return;
    e.preventDefault();
    try { c.setPointerCapture(e.pointerId); } catch (_) { /* keeps working without capture */ }
    const p = pointerPos(e);
    state.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, side: s, id: e.pointerId };
    updateButtons();
  });
  c.addEventListener('pointermove', (e) => {
    const s = cur();
    if (s.edit) {
      const g = state.corner;
      if (!g || g.id !== e.pointerId) return;
      const p = pixPoint(e, s);
      s.edit[g.i] = { x: Math.min(s.pix.w, Math.max(0, p.x + g.dx)), y: Math.min(s.pix.h, Math.max(0, p.y + g.dy)) };
      redraw();
      return;
    }
    if (!state.drag || state.drag.id !== e.pointerId) return;
    const p = pointerPos(e);
    state.drag.x1 = p.x;
    state.drag.y1 = p.y;
    redraw();
  });
  // Let go: the box is committed where the finger lifted. An interrupted
  // gesture (cancelled, or capture lost) is dropped, never committed short.
  const end = (e, commit) => {
    if (state.corner) {
      const g = state.corner;
      if (g.id !== e.pointerId) return;
      const s = cur();
      if (s.edit) {
        if (commit) { const p = pixPoint(e, s); s.edit[g.i] = { x: Math.min(s.pix.w, Math.max(0, p.x + g.dx)), y: Math.min(s.pix.h, Math.max(0, p.y + g.dy)) }; }
        else s.edit[g.i] = g.from;   // interrupted: the corner goes back
      }
      state.corner = null; announceCorner(s); updateButtons(); redraw(); return;
    }
    if (!state.drag || state.drag.id !== e.pointerId) return;
    if (commit) { const p = pointerPos(e); state.drag.x1 = p.x; state.drag.y1 = p.y; }
    const r = normRect(state.drag);
    const side = state.drag.side;
    state.drag = null;
    // The box goes to the side it was drawn on, and only if that photo is
    // still the one loaded (a new photo replaces the side object).
    const live = side === state.sides.front || side === state.sides.back;
    // Only a tap that did not move at all is not a box. Any drag, however
    // small, is kept as drawn and made at least 3 image pixels thick: a box
    // the user saw while drawing is never dropped when the finger lifts.
    const W = side.base ? side.base.width : 1, H = side.base ? side.base.height : 1;
    if (commit && live && (r.w > 0 || r.h > 0)) {
      const mw = 3 / W, mh = 3 / H;
      const w = Math.max(r.w, mw), h = Math.max(r.h, mh);
      const box = { x: Math.max(0, Math.min(1 - w, r.x - (w - r.w) / 2)), y: Math.max(0, Math.min(1 - h, r.y - (h - r.h) / 2)), w, h, deg: side.fine };
      side.rects.push({ ...box, photo: photoCorners(side, box) });
    }
    updateButtons();
    redraw();
  };
  // On the window, so a release outside the editor still ends the gesture.
  window.addEventListener('pointerup', (e) => end(e, true));
  window.addEventListener('pointercancel', (e) => end(e, false));
  c.addEventListener('lostpointercapture', (e) => end(e, false));
  // Keyboard while adjusting corners: 1-4 pick a corner (Tab keeps its normal
  // job), N the next one, arrows move it by one screen pixel, Shift+arrows by
  // ten, Enter is "Done", Escape lets go of the corner.
  c.addEventListener('keydown', (e) => {
    const s = cur();
    if (!s.edit || held() || e.altKey || e.ctrlKey || e.metaKey) return;
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (/^[1-4]$/.test(e.key)) s.sel = Number(e.key) - 1;
    else if (e.key === 'n' || e.key === 'N') s.sel = s.sel === null ? 0 : (s.sel + 1) % 4;
    else if (e.key === 'Escape') s.sel = null;
    else if (e.key === 'Enter') { e.preventDefault(); finishCorners(); return; }
    else if (moves[e.key]) {
      if (s.sel === null) s.sel = 0;
      const step = (e.shiftKey ? 10 : 1) * pxPerCss(c);
      const [dx, dy] = moves[e.key];
      const p = s.edit[s.sel];
      s.edit[s.sel] = { x: Math.min(s.pix.w, Math.max(0, p.x + dx * step)), y: Math.min(s.pix.h, Math.max(0, p.y + dy * step)) };
    } else return;
    e.preventDefault();
    announceCorner(s);
    redraw();
  });
  c.addEventListener('focus', () => { const s = cur(); if (s.edit && s.sel === null) s.sel = 0; announceCorner(s); if (s.edit) redraw(); });
  c.addEventListener('blur', () => { if (cur().edit) redraw(); });
}

// ---------- watermark controls ----------
function updateWmText() {
  $('wm-text').textContent = wmText();
  const names = [fileName('', '.pdf'), fileName(t('sideFront'), '.jpg'), fileName(t('sideBack'), '.jpg')];
  $('save-as').textContent = t('saveAs')(names.join(', '));
}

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
  // Anything other than a well-formed JPEG is refused, rather than passed on
  // unchecked. Segments are walked by their lengths, scans by their markers.
  const bad = () => { throw new Error(t('errExport')); };
  const len = (i) => (b[i + 2] << 8) | b[i + 3];
  // APP1-APP15, comments, and any APP0 other than the bare 16-byte JFIF
  // header (an APP0 extension can carry a thumbnail).
  const isMeta = (i) => {
    const m = b[i + 1];
    if (m === 0xfe || (m >= 0xe1 && m <= 0xef)) return true;
    return m === 0xe0 && !(len(i) === 16 && String.fromCharCode(...b.subarray(i + 4, i + 9)) === 'JFIF\0');
  };
  if (b[0] !== 0xff || b[1] !== 0xd8) bad();
  const keep = [b.subarray(0, 2)];
  let i = 2;
  let start = 2;     // first byte not yet copied or dropped
  let inScan = false;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) { if (!inScan) bad(); i += 1; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i += 1; continue; }                                   // fill byte
    if (inScan && (m === 0x00 || (m >= 0xd0 && m <= 0xd7))) { i += 2; continue; }   // data, restart
    if (m === 0xd9) { keep.push(b.subarray(start, i + 2)); start = -1; break; }      // end of image
    if (m === 0x00 || (m >= 0xd0 && m <= 0xd8) || m === 0x01) bad();
    if (i + 4 > b.length || len(i) < 2 || i + 2 + len(i) > b.length) bad();
    const end = i + 2 + len(i);
    if (isMeta(i)) { keep.push(b.subarray(start, i)); start = end; }
    inScan = m === 0xda;
    i = end;
  }
  if (start !== -1) bad();   // no end-of-image marker; anything after it is dropped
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

// Both exports take everything they need (pictures, boxes, file name) before
// the first wait, so an edit or a photo loaded meanwhile cannot mix in.
async function exportPdf() {
  if (state.loading || state.drag || state.corner || state.sides.front.edit || state.sides.back.edit) return;
  const t0 = performance.now();
  const name = fileName('', '.pdf');
  const canvases = ['front', 'back'].map((k) => state.sides[k]).filter((s) => s.base).map(renderSide);
  if (!canvases.length) return;
  const images = [];
  for (const c of canvases) {
    const bytes = new Uint8Array(await (await toJpeg(c)).arrayBuffer());
    images.push({ bytes, w: c.width, h: c.height });
  }
  const pdf = makePdf(images);
  showTiming(performance.now() - t0);
  save(pdf, name);
}

async function exportJpeg(key) {
  const s = state.sides[key];
  if (state.loading || state.drag || state.corner || s.edit || !s.base) return;
  const t0 = performance.now();
  const name = fileName(t(key === 'front' ? 'sideFront' : 'sideBack'), '.jpg');
  const blob = await toJpeg(renderSide(s));
  showTiming(performance.now() - t0);
  save(blob, name);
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
    if (held()) return;
    const s = cur();
    if (!s.bitmap) return;
    // The card is always landscape, so it is turned over; the whole photo
    // turns by a quarter. The drawn boxes turn with it.
    keepDrawn(s, () => {
      if (s.useCard) s.card = { ...s.card, flipped: !s.card.flipped };
      else s.rotation = (s.rotation + 90) % 360;
    });
    redraw();
  });
  $('corners').addEventListener('click', startCorners);
  $('corners-done').addEventListener('click', finishCorners);
  $('corners-cancel').addEventListener('click', cancelCorners);
  $('whole').addEventListener('click', () => {
    if (held()) return;
    const s = cur();
    if (!s.card) return;
    keepDrawn(s, () => { s.useCard = !s.useCard; });
    syncFine();
    redraw();
  });
  $('model').addEventListener('change', (e) => {
    if (held()) { e.target.value = cur().choice; return; }
    const s = cur();
    const prev = s.choice;
    s.choice = e.target.value;
    if (s.card && s.useCard && !rejudge(s, s.card.quad)) { s.choice = prev; e.target.value = prev; }
    redraw();
  });
  $('fine').addEventListener('input', (e) => { if (held()) { syncFine(); return; } if (cur().bitmap) setFine(cur(), Number(e.target.value)); });
  $('auto-straight').addEventListener('click', () => { const s = cur(); if (!held() && s.bitmap) setFine(s, s.autoFine); });
  $('undo').addEventListener('click', () => { if (held()) return; cur().rects.pop(); redraw(); });
  $('clear').addEventListener('click', () => { if (held()) return; cur().rects = []; redraw(); });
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
  // Inside another page (the hosted copy forbids it by header; the offline
  // file cannot), the page refuses photos so no one can trick the user.
  // The file inputs start disabled in the HTML and are enabled only here.
  try { state.framed = window.top !== window.self; } catch (_) { state.framed = true; }
  if (state.framed) showError(t('errFramed'));
  else for (const k of ['front', 'back']) $(`file-${k}`).disabled = false;
}

init();
})();
