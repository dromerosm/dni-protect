(() => {
'use strict';

// Auto-redact prototype for the Spanish DNI 3.0 (2015). It finds the card in
// the photo with OpenCV, maps a fixed field layout onto it through the
// perspective transform, and proposes black boxes for the selected recipient
// profile. Nothing leaves the browser: the page CSP blocks every connection.

// ID-1 card: 85.6 x 53.98 mm. Layout coordinates are fractions of the card
// (0..1 from the top-left corner, card held landscape, text upright).
const CARD_RATIO = 85.6 / 53.98;
const FLAT_W = 856;
const FLAT_H = Math.round(FLAT_W / CARD_RATIO);

// DNI 3.0 fields, measured on the Policía's specimen (rectified). Each is
// [x, y, w, h] in card fractions, with a small margin added when used.
const LAYOUT = {
  // Measured on the Policía's DNI 3.0 specimen, rectified to 856 x 540 px.
  front: {
    photo: [0.012, 0.157, 0.362, 0.713],
    dni: [0.029, 0.87, 0.345, 0.108],          // DNI number, under the photo
    name: [0.38, 0.246, 0.2, 0.239],           // surnames and name
    sexNat: [0.385, 0.485, 0.255, 0.08],       // sex and nationality
    birth: [0.385, 0.574, 0.173, 0.089],
    support: [0.38, 0.67, 0.175, 0.089],       // support number (IDESP)
    supportLaser: [0.724, 0.12, 0.14, 0.135],  // the same number, laser-engraved at the top right
    expiry: [0.563, 0.663, 0.187, 0.096],
    signature: [0.403, 0.765, 0.339, 0.207],
    can: [0.791, 0.82, 0.197, 0.119],
  },
  back: {
    address: [0.021, 0.052, 0.376, 0.17],
    backLaser: [0.12, 0.17, 0.115, 0.09],     // engraved window; unreadable on the specimen, likely the support number again
    equipment: [0.0, 0.25, 0.068, 0.37],       // equipment number, vertical on the left edge
    birthplace: [0.264, 0.325, 0.39, 0.135],
    parents: [0.264, 0.51, 0.39, 0.1],
    mrz: [0.018, 0.69, 0.958, 0.27],
  },
};

// What each profile covers (black) and keeps (outlined). Same advice as the
// profiles on the real page.
const PROFILES = {
  bank: {
    front: { cover: ['can'], keep: ['dni', 'photo', 'name', 'sexNat', 'birth', 'support', 'supportLaser', 'expiry', 'signature'] },
    back: { cover: [], keep: ['address', 'backLaser', 'equipment', 'birthplace', 'parents', 'mrz'] },
  },
  hotel: {
    front: { cover: ['can'], keep: ['dni', 'photo', 'name', 'sexNat', 'birth', 'support', 'supportLaser', 'expiry', 'signature'] },
    back: { cover: ['equipment', 'mrz'], keep: ['address', 'backLaser', 'birthplace', 'parents'] },
  },
  rental: {
    front: { cover: ['can', 'support', 'supportLaser'], keep: ['dni', 'photo', 'name', 'sexNat', 'birth', 'expiry', 'signature'] },
    back: { cover: ['equipment', 'mrz', 'backLaser'], keep: ['address', 'birthplace', 'parents'] },
  },
  other: {
    front: { cover: ['can', 'support', 'supportLaser'], keep: ['dni', 'photo', 'name', 'sexNat', 'birth', 'expiry', 'signature'] },
    back: { cover: ['equipment', 'mrz', 'backLaser', 'address', 'birthplace', 'parents'], keep: [] },
  },
};

const MARGIN = 0.012;   // extra cover around each field, as a card fraction
const DETECT_SIDE = 1000; // detection runs on a copy with this longest side

const $ = (id) => document.getElementById(id);
let cv = null;
const state = { img: null, quad: null, flipped: false, lastMs: 0, info: '' };

// ---------- OpenCV ----------
async function loadCv() {
  // opencv.js sets a global `cv`: a module that calls onRuntimeInitialized, or
  // a promise of the module, depending on the build.
  // This build's module has a then() that hands back the module itself, so
  // `await cv` resolves into itself forever and freezes the page. Wait for the
  // runtime instead, and drop then() before handing the module out.
  const g = window.cv;
  if (!g) throw new Error('OpenCV did not load (check the CSP report in the console)');
  const ready = (m) => { delete m.then; return m; };
  if (g.calledRun && g.Mat) return ready(g);
  return await new Promise((resolve) => {
    const old = g.onRuntimeInitialized;
    g.onRuntimeInitialized = () => { if (old) old(); resolve(ready(g)); };
  });
}

// ---------- geometry ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Orders four points TL, TR, BR, BL, with the long side of the card on top.
function orderQuad(pts) {
  const c = { x: pts.reduce((s, p) => s + p.x, 0) / 4, y: pts.reduce((s, p) => s + p.y, 0) / 4 };
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  // atan2 order from -pi: starts near the top-left going clockwise in screen coords.
  let start = 0;
  let best = Infinity;
  sorted.forEach((p, i) => { const v = p.x + p.y; if (v < best) { best = v; start = i; } });
  let q = [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]);
  // Portrait card in the photo: rotate so the long side is on top.
  if (dist(q[0], q[1]) < dist(q[0], q[3])) q = [q[3], q[0], q[1], q[2]];
  return q;
}

function quadArea(q) {
  let a = 0;
  for (let i = 0; i < 4; i += 1) { const p = q[i]; const n = q[(i + 1) % 4]; a += p.x * n.y - n.x * p.y; }
  return Math.abs(a) / 2;
}

function quadRatio(q) {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return w / h;
}

// ---------- detection ----------
// Returns candidate card quads (image coordinates), best first. Several edge
// maps are tried, because one threshold does not fit every background.
function detectCards(srcRGBA) {
  const t0 = performance.now();
  const scale = Math.min(1, DETECT_SIDE / Math.max(srcRGBA.cols, srcRGBA.rows));
  const small = new cv.Mat();
  cv.resize(srcRGBA, small, new cv.Size(0, 0), scale, scale, cv.INTER_AREA);
  const gray = new cv.Mat();
  cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);
  const blur = new cv.Mat();
  cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
  const imgArea = small.cols * small.rows;
  const found = [];
  const rejected = [];

  const edgeMaps = [];
  for (const [lo, hi] of [[30, 90], [60, 180]]) {
    const e = new cv.Mat();
    cv.Canny(blur, e, lo, hi);
    edgeMaps.push(e);
  }
  // A threshold map catches a light card on a dark table (and the reverse)
  // when edges are broken by glare.
  const th = new cv.Mat();
  cv.threshold(blur, th, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
  edgeMaps.push(th);

  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
  for (const e of edgeMaps) {
    const closed = new cv.Mat();
    if (e === th) e.copyTo(closed); else cv.morphologyEx(e, closed, cv.MORPH_CLOSE, kernel);
    for (const inv of e === th ? [false, true] : [false]) {
      const m = new cv.Mat();
      if (inv) cv.bitwise_not(closed, m); else closed.copyTo(m);
      const contours = new cv.MatVector();
      const hier = new cv.Mat();
      cv.findContours(m, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
      for (let i = 0; i < contours.size(); i += 1) {
        const c = contours.get(i);
        const area = cv.contourArea(c);
        if (area < imgArea * 0.05 || area > imgArea * 0.98) { c.delete(); continue; }
        const hull = new cv.Mat();
        cv.convexHull(c, hull);
        const peri = cv.arcLength(hull, true);
        let pts = null;
        for (const eps of [0.02, 0.03, 0.045]) {
          const ap = new cv.Mat();
          cv.approxPolyDP(hull, ap, eps * peri, true);
          if (ap.rows === 4) pts = [0, 1, 2, 3].map((k) => ({ x: ap.data32S[k * 2], y: ap.data32S[k * 2 + 1] }));
          ap.delete();
          if (pts) break;
        }
        let how = 'poly';
        if (!pts) {
          // Rounded or broken corners: fall back to the minimum-area rectangle.
          const r = cv.minAreaRect(hull);
          pts = cv.RotatedRect.points(r).map((p) => ({ x: p.x, y: p.y }));
          how = 'rect';
        }
        hull.delete();
        c.delete();
        const q = orderQuad(pts);
        const ratio = quadRatio(q);
        const qa = quadArea(q);
        // Contour area close to quad area means the shape really is a quadrilateral.
        const fill = area / qa;
        const ratioErr = Math.abs(Math.log(ratio / CARD_RATIO));
        // The photo's own frame (a border around the whole image) is not a card.
        const W0 = small.cols; const H0 = small.rows; const tol = 0.02 * Math.max(W0, H0);
        const atFrame = [[0, 0], [W0, 0], [W0, H0], [0, H0]].filter(([fx, fy]) => q.some((p) => Math.hypot(p.x - fx, p.y - fy) < tol)).length >= 3;
        if (atFrame || ratioErr > 0.35 || fill < 0.8) { rejected.push({ areaPct: +(100 * qa / imgArea).toFixed(1), ratio: +ratio.toFixed(2), fill: +fill.toFixed(2), how }); continue; }
        const score = (qa / imgArea) * (1 - ratioErr) * fill * (how === 'poly' ? 1 : 0.9);
        found.push({ quad: q.map((p) => ({ x: p.x / scale, y: p.y / scale })), score, ratio, fill, how });
      }
      contours.delete(); hier.delete(); m.delete();
    }
    closed.delete();
  }
  for (const e of edgeMaps) e.delete();
  kernel.delete(); small.delete(); gray.delete(); blur.delete();

  // Merge near-duplicates (the same card found by several maps).
  found.sort((a, b) => b.score - a.score);
  const out = [];
  for (const f of found) {
    const dup = out.some((o) => o.quad.every((p, i) => dist(p, f.quad[i]) < 0.03 * Math.max(srcRGBA.cols, srcRGBA.rows)));
    if (!dup) out.push(f);
  }
  rejected.sort((a, b) => b.areaPct - a.areaPct);
  state.rejected = rejected.slice(0, 8);
  return { cards: out, ms: performance.now() - t0 };
}

// ---------- perspective ----------
function homography(quad, w, h, inverse) {
  const src = cv.matFromArray(4, 1, cv.CV_32FC2, quad.flatMap((p) => [p.x, p.y]));
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]);
  const M = inverse ? cv.getPerspectiveTransform(dst, src) : cv.getPerspectiveTransform(src, dst);
  src.delete(); dst.delete();
  return M;
}

function cardQuad() {
  // "Girar 180°" swaps the corners, so the layout lands upside down on the photo.
  const q = state.quad;
  return state.flipped ? [q[2], q[3], q[0], q[1]] : q;
}

// Maps a card-fraction rectangle onto the photo: returns 4 image points.
function projectRect(M, [x, y, w, h]) {
  const m = MARGIN;
  const pts = [[x - m, y - m], [x + w + m, y - m], [x + w + m, y + h + m], [x - m, y + h + m]]
    .map(([u, v]) => [Math.min(1, Math.max(0, u)) * FLAT_W, Math.min(1, Math.max(0, v)) * FLAT_H]);
  const src = cv.matFromArray(4, 1, cv.CV_32FC2, pts.flat());
  const dst = new cv.Mat();
  cv.perspectiveTransform(src, dst, M);
  const out = [0, 1, 2, 3].map((i) => ({ x: dst.data32F[i * 2], y: dst.data32F[i * 2 + 1] }));
  src.delete(); dst.delete();
  return out;
}

// Upright-orientation check on the rectified card, to suggest a 180° flip.
// Front: the photo is the darkest large block on the left. Back: the MRZ is a
// dense band of text at the bottom.
function orientationScore(flatGray, side) {
  const band = (x, y, w, h) => {
    const r = flatGray.roi(new cv.Rect(Math.round(x * FLAT_W), Math.round(y * FLAT_H), Math.round(w * FLAT_W), Math.round(h * FLAT_H)));
    const mean = cv.mean(r)[0];
    const lap = new cv.Mat();
    cv.Laplacian(r, lap, cv.CV_16S);
    const abs = new cv.Mat();
    cv.convertScaleAbs(lap, abs);
    const edges = cv.mean(abs)[0];
    r.delete(); lap.delete(); abs.delete();
    return { mean, edges };
  };
  if (side === 'front') {
    const left = band(0.04, 0.2, 0.3, 0.65);
    const right = band(0.66, 0.15, 0.3, 0.65);
    return right.mean - left.mean;            // > 0 when the dark photo is on the left
  }
  // The gold chip sits left of centre; turned 180° it would be at the
  // mirrored spot on the right, which is plain pale background.
  const chip = band(0.08, 0.31, 0.15, 0.22);
  const mirror = band(0.77, 0.47, 0.15, 0.22);
  return (mirror.mean - chip.mean) + (chip.edges - mirror.edges);  // > 0 when upright
}

// ---------- drawing ----------
function drawPoly(ctx, pts, fill, stroke, width) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function render() {
  const out = $('out');
  const img = state.img;
  if (!img) return;
  out.width = img.width; out.height = img.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const lw = Math.max(2, img.width / 400);
  const side = $('side').value;
  const prof = PROFILES[$('profile').value][side];
  const layout = LAYOUT[side];
  const flat = $('flat');
  flat.width = FLAT_W; flat.height = FLAT_H;
  const fctx = flat.getContext('2d');
  fctx.clearRect(0, 0, FLAT_W, FLAT_H);
  if (!state.quad) { $('metrics').textContent = `${state.info}\nNo card found.`; return; }

  const q = cardQuad();
  const toImg = homography(q, FLAT_W, FLAT_H, true);
  for (const key of prof.cover) drawPoly(ctx, projectRect(toImg, layout[key]), '#000', null, 0);
  if ($('showKeep').checked) for (const key of prof.keep) drawPoly(ctx, projectRect(toImg, layout[key]), null, 'rgba(56,189,248,.9)', lw);
  drawPoly(ctx, q, null, '#22c55e', lw * 1.5);
  ctx.fillStyle = '#22c55e';
  ctx.beginPath(); ctx.arc(q[0].x, q[0].y, lw * 4, 0, 7); ctx.fill();
  toImg.delete();

  // Rectified view with the layout and a 5 % grid, to check the template.
  const src = cv.imread(img);
  const toFlat = homography(q, FLAT_W, FLAT_H, false);
  const warped = new cv.Mat();
  cv.warpPerspective(src, warped, toFlat, new cv.Size(FLAT_W, FLAT_H), cv.INTER_LINEAR);
  cv.imshow(flat, warped);
  src.delete(); toFlat.delete(); warped.delete();
  fctx.strokeStyle = 'rgba(255,255,255,.25)';
  fctx.lineWidth = 1;
  for (let i = 1; i < 20; i += 1) {
    fctx.beginPath(); fctx.moveTo((i * FLAT_W) / 20, 0); fctx.lineTo((i * FLAT_W) / 20, FLAT_H); fctx.stroke();
    fctx.beginPath(); fctx.moveTo(0, (i * FLAT_H) / 20); fctx.lineTo(FLAT_W, (i * FLAT_H) / 20); fctx.stroke();
  }
  for (const [key, r] of Object.entries(layout)) {
    const cover = prof.cover.includes(key);
    fctx.strokeStyle = cover ? '#ef4444' : '#38bdf8';
    fctx.lineWidth = 2;
    fctx.strokeRect(r[0] * FLAT_W, r[1] * FLAT_H, r[2] * FLAT_W, r[3] * FLAT_H);
    fctx.fillStyle = fctx.strokeStyle;
    fctx.font = '12px ui-monospace, monospace';
    fctx.fillText(key, r[0] * FLAT_W + 3, r[1] * FLAT_H + 13);
  }
  $('metrics').textContent = state.info;
}

// ---------- flow ----------
async function analyse(img) {
  const src = cv.imread(img);
  const { cards, ms } = detectCards(src);
  state.cards = cards.map((c) => ({ quad: c.quad.map((p) => [Math.round(p.x), Math.round(p.y)]), ratio: +c.ratio.toFixed(3), fill: +c.fill.toFixed(2), score: +c.score.toFixed(3), how: c.how }));
  state.quad = cards.length ? cards[0].quad : null;
  state.flipped = false;
  let orient = '';
  if (state.quad) {
    const toFlat = homography(state.quad, FLAT_W, FLAT_H, false);
    const warped = new cv.Mat();
    cv.warpPerspective(src, warped, toFlat, new cv.Size(FLAT_W, FLAT_H));
    const g = new cv.Mat();
    cv.cvtColor(warped, g, cv.COLOR_RGBA2GRAY);
    const s = orientationScore(g, $('side').value);
    state.flipped = s < 0;
    orient = `orientation score ${s.toFixed(1)} -> ${state.flipped ? 'flipped 180°' : 'upright'}`;
    toFlat.delete(); warped.delete(); g.delete();
  }
  src.delete();
  const c = cards[0];
  state.info = [
    `image ${img.width}x${img.height}, detection ${ms.toFixed(0)} ms, ${cards.length} candidate(s)`,
    c ? `best: ratio ${c.ratio.toFixed(3)} (card ${CARD_RATIO.toFixed(3)}), fill ${c.fill.toFixed(2)}, via ${c.how}` : '',
    orient,
  ].filter(Boolean).join('\n');
  render();
  return { cards, ms };
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('cannot decode image')); };
    img.src = url;
  });
}

// ---------- synthetic test ----------
// Puts the current rectified card into random scenes with a known perspective
// and checks how far the detected corners land from the true ones.
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

function synthScene(cardRGBA, r, kind) {
  const W = 1600;
  const H = 1200;
  const bg = new cv.Mat(H, W, cv.CV_8UC4);
  const base = kind === 'dark' ? 40 : kind === 'light' ? 225 : 140;
  bg.setTo(new cv.Scalar(base, base * 0.95, base * 0.9, 255));
  if (kind === 'wood' || kind === 'pattern') {
    // Stripes or a grid of tiles as a busy background.
    for (let i = 0; i < 60; i += 1) {
      const y = Math.round(r() * H);
      const c = base + (r() - 0.5) * 60;
      cv.line(bg, new cv.Point(0, y), new cv.Point(W, Math.round(y + (r() - 0.5) * 200)), new cv.Scalar(c, c * 0.9, c * 0.75, 255), 2 + Math.round(r() * 8));
    }
    if (kind === 'pattern') for (let x = 0; x < W; x += 120) cv.line(bg, new cv.Point(x, 0), new cv.Point(x, H), new cv.Scalar(60, 60, 60, 255), 3);
  }
  // Sensor-like noise, added in JS (randn is not in every opencv.js build).
  const px = bg.data;
  for (let i = 0; i < px.length; i += 4) {
    const n = (r() + r() + r() - 1.5) * 16;
    px[i] = Math.max(0, Math.min(255, px[i] + n));
    px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + n));
    px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + n));
  }

  // A random card position: 45-80 % of the width, rotated, with perspective.
  const cw = W * (0.45 + r() * 0.35);
  const ch = cw / CARD_RATIO;
  const cx = W / 2 + (r() - 0.5) * (W - cw) * 0.6;
  const cy = H / 2 + (r() - 0.5) * (H - ch) * 0.6;
  const ang = (r() - 0.5) * (kind === 'portrait' ? 0 : 0.7) + (kind === 'portrait' ? Math.PI / 2 : 0);
  const persp = 0.12;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
    const px = (u * cw) / 2 * (1 + (r() - 0.5) * persp);
    const py = (v * ch) / 2 * (1 + (r() - 0.5) * persp);
    return { x: cx + px * Math.cos(ang) - py * Math.sin(ang), y: cy + px * Math.sin(ang) + py * Math.cos(ang) };
  });
  const M = homography(corners, cardRGBA.cols, cardRGBA.rows, true);
  const warped = new cv.Mat();
  cv.warpPerspective(cardRGBA, warped, M, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(0, 0, 0, 0));
  // Paste through a mask of the card shape.
  const mask = cv.Mat.zeros(H, W, cv.CV_8UC1);
  const poly = cv.matFromArray(4, 1, cv.CV_32SC2, corners.flatMap((p) => [Math.round(p.x), Math.round(p.y)]));
  const polys = new cv.MatVector();
  polys.push_back(poly);
  cv.fillPoly(mask, polys, new cv.Scalar(255));
  warped.copyTo(bg, mask);
  if (kind === 'glare') {
    const glare = cv.Mat.zeros(H, W, cv.CV_8UC4);
    cv.circle(glare, new cv.Point(Math.round(cx), Math.round(cy - ch / 4)), Math.round(ch / 3), new cv.Scalar(255, 255, 255, 0), -1);
    cv.GaussianBlur(glare, glare, new cv.Size(0, 0), ch / 8);
    cv.add(bg, glare, bg);
    glare.delete();
  }
  cv.GaussianBlur(bg, bg, new cv.Size(3, 3), 0);
  M.delete(); warped.delete(); mask.delete(); poly.delete(); polys.delete();
  // The generation order is the card's own TL, TR, BR, BL: keep it as the
  // ground truth (re-sorting by position would lose it on portrait shots).
  return { scene: bg, corners, diag: Math.hypot(cw, ch) };
}

function synthTest(n, seed) {
  const side = $('side').value;
  if (!state.quad) throw new Error('load a photo with a detected card first');
  const src = cv.imread(state.img);
  const toFlat = homography(cardQuad(), FLAT_W, FLAT_H, false);
  const card = new cv.Mat();
  cv.warpPerspective(src, card, toFlat, new cv.Size(FLAT_W, FLAT_H));
  src.delete(); toFlat.delete();
  const r = rng(seed || 1);
  const kinds = ['plain', 'dark', 'light', 'wood', 'pattern', 'glare', 'portrait'];
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const kind = kinds[i % kinds.length];
    const { scene, corners, diag } = synthScene(card, r, kind);
    const { cards, ms } = detectCards(scene);
    let err = null;
    let orientOk = null;
    if (cards.length) {
      const q = cards[0].quad;
      // The detector does not know which way is up: compare with the best of
      // the two 180° orders.
      const e1 = Math.max(...q.map((p, k) => dist(p, corners[k])));
      const e2 = Math.max(...q.map((p, k) => dist(p, corners[(k + 2) % 4])));
      err = Math.min(e1, e2) / diag;
      // Did the orientation heuristic pick the right way up?
      const M = homography(q, FLAT_W, FLAT_H, false);
      const flat = new cv.Mat(); const g = new cv.Mat();
      cv.warpPerspective(scene, flat, M, new cv.Size(FLAT_W, FLAT_H));
      cv.cvtColor(flat, g, cv.COLOR_RGBA2GRAY);
      const upright = orientationScore(g, side) > 0;
      orientOk = (e1 <= e2) === upright;
      M.delete(); flat.delete(); g.delete();
    }
    const top = cards[0];
    const area = (q) => Math.abs(q.reduce((a, p, k) => a + p.x * q[(k + 1) % 4].y - q[(k + 1) % 4].x * p.y, 0)) / 2;
    rows.push({ kind, found: cards.length > 0, errPct: err === null ? null : +(err * 100).toFixed(2), ms: Math.round(ms), orientOk,
      n: cards.length, ratio: top ? +top.ratio.toFixed(2) : null, areaRel: top ? +(area(top.quad) / area(corners)).toFixed(2) : null, how: top ? top.how : null });
    scene.delete();
  }
  card.delete();
  return rows;
}

async function init() {
  const t0 = performance.now();
  try {
    cv = await loadCv();
  } catch (e) {
    $('status').textContent = `OpenCV no ha cargado: ${e.message}`;
    return;
  }
  $('status').textContent = `OpenCV ${cv.getBuildInformation ? (cv.getBuildInformation().match(/Version control:\s*(\S+)/) || [])[1] || '' : ''} listo en ${Math.round(performance.now() - t0)} ms (desde que se ejecuta este script).`;
  $('file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    state.img = await loadImage(f);
    await analyse(state.img);
  });
  $('side').addEventListener('change', () => state.img && analyse(state.img));
  $('profile').addEventListener('change', render);
  $('showKeep').addEventListener('change', render);
  $('flip').addEventListener('click', () => { state.flipped = !state.flipped; render(); });
  // Pick another detected card (a photo with both sides, like the specimen).
  const useCard = (i) => { state.quad = state.cards[i].quad.map(([x, y]) => ({ x, y })); render(); };
  // Orientation score of the current quad, as given and turned 180°.
  const orientCheck = (side) => [0, 2].map((k) => {
    const q = state.quad.map((_, i) => state.quad[(i + k) % 4]);
    const src = cv.imread(state.img);
    const M = homography(q, FLAT_W, FLAT_H, false);
    const flat = new cv.Mat(); const g = new cv.Mat();
    cv.warpPerspective(src, flat, M, new cv.Size(FLAT_W, FLAT_H));
    cv.cvtColor(flat, g, cv.COLOR_RGBA2GRAY);
    const sc = orientationScore(g, side);
    src.delete(); M.delete(); flat.delete(); g.delete();
    return +sc.toFixed(1);
  });
  window.__proto = { orientCheck, synthTest, state, LAYOUT, analyse, useCard, render, ready: true };
}

init();
})();
