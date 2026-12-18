(() => {
'use strict';

// Auto-redact prototype for the Spanish DNI 3.0 (2015). It finds the card in
// the photo with plain-JS image code (vision.js), maps a fixed field layout onto it through the
// perspective transform, and proposes black boxes for the selected recipient
// profile. Nothing leaves the browser: the page CSP blocks every connection.

// ID-1 card: 85.6 x 53.98 mm. Layout coordinates are fractions of the card
// (0..1 from the top-left corner, card held landscape, text upright).
const CARD_RATIO = 85.6 / 53.98;
const FLAT_W = 856;
const FLAT_H = Math.round(FLAT_W / CARD_RATIO);

// Field boxes per card model, as [x, y, w, h] in card fractions, with a small
// margin added when used. Each was measured on the Policía's official image
// of that model, rectified (see proto/README.md).
const LAYOUTS = {
  // DNIe, also called 2.0 (2006-2015). The Policía has no flat specimen of it,
  // only the drawing dnie_descrip.jpg, in strong and not quite true
  // perspective. These boxes come from that drawing, rectified by hand, so
  // they are rough (a few % of the card) and deliberately generous. The photo
  // is on the right and the chip on the front; there is no CAN.
  dni2: {
    front: {
      photo: [0.72, 0.34, 0.28, 0.64],
      dni: [0.0, 0.87, 0.22, 0.13],              // DNI number, bottom left
      name: [0.27, 0.07, 0.26, 0.29],
      sexNat: [0.27, 0.35, 0.22, 0.09],
      birth: [0.27, 0.44, 0.24, 0.09],
      support: [0.27, 0.52, 0.22, 0.1],          // support number (IDESP)
      expiry: [0.27, 0.62, 0.22, 0.09],
      laserImage: [0.06, 0.65, 0.23, 0.22],      // changeable laser image
      signature: [0.36, 0.7, 0.3, 0.26],
    },
    back: {
      birthplace: [0.0, 0.0, 0.3, 0.2],
      parents: [0.0, 0.18, 0.3, 0.11],
      address: [0.0, 0.27, 0.3, 0.26],
      equipment: [0.55, 0.27, 0.22, 0.18],       // issuing office, top right
      mrz: [0.0, 0.54, 1.0, 0.42],
    },
  },
  // DNI 3.0 (2015-2021). Specimen DNI_PERSPECTIVA_3.jpg, rectified to 856 x 540 px.
  dni3: {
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
      backLaser: [0.12, 0.17, 0.115, 0.09],      // engraved window; unreadable on the specimen, likely the support number again
      equipment: [0.0, 0.25, 0.068, 0.37],       // equipment number, vertical on the left edge
      birthplace: [0.264, 0.325, 0.39, 0.135],
      parents: [0.264, 0.51, 0.39, 0.1],
      mrz: [0.018, 0.69, 0.958, 0.27],
    },
  },
  // DNI 4.0 (2021-). Official image Imagen_DNI_4.0.JPG, which shows both
  // sides flat (each card about 254 x 162 px).
  dni4: {
    front: {
      photo: [0.015, 0.255, 0.38, 0.705],
      dni: [0.39, 0.165, 0.385, 0.09],           // DNI number, top, next to the title
      dniSmall: [0.02, 0.19, 0.145, 0.05],       // the same number, small, under the EU flag
      name: [0.39, 0.265, 0.26, 0.225],
      sexNat: [0.39, 0.495, 0.215, 0.085],
      birth: [0.79, 0.495, 0.2, 0.085],
      issue: [0.39, 0.585, 0.19, 0.09],          // issue date
      expiry: [0.59, 0.585, 0.19, 0.09],
      support: [0.39, 0.685, 0.18, 0.085],
      supportLaser: [0.79, 0.155, 0.125, 0.09],  // engraved window, top right
      signature: [0.44, 0.77, 0.32, 0.135],
      can: [0.79, 0.82, 0.2, 0.09],
    },
    back: {
      address: [0.27, 0.04, 0.33, 0.185],
      backLaser: [0.105, 0.14, 0.125, 0.105],    // engraved window
      equipment: [0.0, 0.28, 0.075, 0.27],
      birthplace: [0.27, 0.31, 0.22, 0.14],
      parents: [0.27, 0.485, 0.26, 0.1],
      mrz: [0.03, 0.665, 0.94, 0.25],
    },
  },
};

// What each profile covers (black), by field name, for every model; all
// other fields are kept (outlined). Same advice as the profiles on the real
// page.
const PROFILES = {
  bank: { front: ['can'], back: [] },
  hotel: { front: ['can'], back: ['equipment', 'mrz'] },
  rental: { front: ['can', 'support', 'supportLaser'], back: ['equipment', 'mrz', 'backLaser'] },
  other: { front: ['can', 'support', 'supportLaser'], back: ['equipment', 'mrz', 'backLaser', 'address', 'birthplace', 'parents'] },
};

// The backs of the 3.0 and 4.0 share one layout with small shifts, so the
// fit can't tell them apart: on a real 3.0 back (2026-12-18) the 4.0
// template won by 0.41, a "sure" pick. Its MRZ box stops at 91.5 % of the
// height where the 3.0 MRZ reaches 96 %, so the wrong pick could leave the
// end of the last line uncovered. On "Automático" a 3.0/4.0 back therefore
// gets every field's box covering both templates. A model picked by hand
// keeps its own layout.
const BACK_ALIKE = ['dni3', 'dni4'];
const unionBox = (a, b) => {
  const x0 = Math.min(a[0], b[0]); const y0 = Math.min(a[1], b[1]);
  return [x0, y0, Math.max(a[0] + a[2], b[0] + b[2]) - x0, Math.max(a[1] + a[3], b[1] + b[3]) - y0];
};
const BACK_UNION = (() => {
  const [a, b] = BACK_ALIKE.map((m) => LAYOUTS[m].back);
  const out = { ...a, ...b };
  for (const k of Object.keys(a)) if (k in b) out[k] = unionBox(a[k], b[k]);
  return out;
})();
const backMerged = (side, model) => side === 'back' && BACK_ALIKE.includes(model) && $('model').value === 'auto';
const layoutFor = (side) => (backMerged(side, currentModel()) ? BACK_UNION : LAYOUTS[currentModel()][side]);
function profileFor(side) {
  const layout = layoutFor(side);
  const cover = PROFILES[$('profile').value][side].filter((k) => k in layout);
  return { cover, keep: Object.keys(layout).filter((k) => !cover.includes(k)) };
}

const MARGIN = 0.012;   // extra cover around each field, as a card fraction
const DETECT_SIDE = 1000; // detection runs on a copy with this longest side (700 lost accuracy)
const LINE_QUADS_SNAPPED = 12;
const V = Vision;

const $ = (id) => document.getElementById(id);
const state = { img: null, rgba: null, quad: null, flipped: false, info: '', manual: false, drag: null, sel: null, model: 'dni3', side: 'front', modelInfo: '' };

// ---------- geometry ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Orders four points TL, TR, BR, BL, with the long side of the card on top.
function orderQuad(pts) {
  const c = { x: pts.reduce((s, p) => s + p.x, 0) / 4, y: pts.reduce((s, p) => s + p.y, 0) / 4 };
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  let start = 0;
  let best = Infinity;
  sorted.forEach((p, i) => { const v = p.x + p.y; if (v < best) { best = v; start = i; } });
  let q = [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]);
  // Portrait card in the photo: rotate so the long side is on top.
  if (dist(q[0], q[1]) < dist(q[0], q[3])) q = [q[3], q[0], q[1], q[2]];
  return q;
}

function quadRatio(q) {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return w / h;
}

// ---------- detection ----------
// Returns candidate card quads (image coordinates), best first. Candidates
// come two ways: regions of two closed Canny edge maps (low and high
// thresholds, closed so small gaps join), and quads built from the strongest
// straight lines of a mid-threshold Canny map.
function detectCards(rgba) {
  const t0 = performance.now();
  const { gray: small, scale } = V.grayScaled(rgba, DETECT_SIDE);
  const blur = V.blur(small, V.G5);
  const W0 = small.w; const H0 = small.h;
  const imgArea = W0 * H0;
  // Low-threshold edges with their gradient direction: the evidence each side
  // must sit on.
  const fine = V.canny(blur, 20, 60);
  const support = V.orientedEdges(fine);
  const mid = V.canny(blur, 30, 90);         // for the line finder below
  // Two closed edge maps feed the region candidates. On 140 synthetic scenes
  // (2026-12-18), the other sources once used here (the mid-threshold map,
  // an Otsu threshold, and the inverse of every map) never found a card
  // that these two maps and the lines missed; the inverses never found one
  // at all. Removing them changed no result and cut the median time by a
  // third. If real photos show a need, they are in the git history.
  const maps = [V.close(fine, 2), V.close(V.canny(blur, 60, 180), 2)];
  const found = [];
  const rejected = [];
  for (const bin of maps) {
    for (const reg of V.regions(bin, imgArea * 0.05)) {
      const hull = V.hull(reg.pts);
      const hullArea = V.polyArea(hull);
      if (hullArea < imgArea * 0.05 || hullArea > imgArea * 0.98) continue;
      const rough = V.reduceToQuad(hull);
      if (!rough) continue;
      // Hull area over the inscribed quad: about 1 for a quadrilateral,
      // higher for round or many-sided shapes.
      const fill = hullArea / V.polyArea(rough);
      // Snap every side onto a straight edge; a region that merged with the
      // background, or one inside the card, ends up on the real outline or
      // fails the support test.
      const snapped = V.snapQuad(V.refineQuad(rough, reg.pts), support, Math.round(0.04 * Math.max(W0, H0)));
      const q = orderQuad(snapped.quad);
      const ratio = quadRatio(q);
      const ratioErr = Math.abs(Math.log(ratio / CARD_RATIO));
      // The photo's own frame (a border around the whole image) is not a card.
      const tol = 0.02 * Math.max(W0, H0);
      const atFrame = [[0, 0], [W0, 0], [W0, H0], [0, H0]].filter(([fx, fy]) => q.some((p) => Math.hypot(p.x - fx, p.y - fy) < tol)).length >= 3;
      const qa = V.polyArea(q);
      // Three sides must sit on clear edges; the fourth may be faint (glare,
      // a pale card on a pale table).
      const covs = [...snapped.covs].sort((x, y) => x - y);
      snapped.support = covs.reduce((x, y) => x + y, 0) / 4;
      if (atFrame || ratioErr > 0.25 || fill > 1.2 || covs[1] < 0.55 || covs[0] < 0.2 || qa < imgArea * 0.04) {
        rejected.push({ areaPct: +(100 * qa / imgArea).toFixed(1), ratio: +ratio.toFixed(2), fill: +fill.toFixed(2), support: +snapped.support.toFixed(2), quad: q.map((p) => ({ x: p.x / scale, y: p.y / scale })), hull: hull.map((p) => ({ x: p.x / scale, y: p.y / scale })) });
        continue;
      }
      const score = (qa / imgArea) * (1 - ratioErr) * snapped.support ** 2;
      found.push({ quad: q.map((p) => ({ x: p.x / scale, y: p.y / scale })), score, ratio, fill, support: snapped.support, how: 'poly' });
    }
  }
  // Line candidates: quads built from the strongest straight lines.
  const lines = V.houghLines(mid, 30, Math.round(0.08 * Math.min(W0, H0)));
  // Snapping is the costly step, so only the best line quads are snapped.
  // Their rough score uses the same formula as the final one (area x shape
  // x mean edge cover squared), and near-duplicates are merged first, so one
  // card can't fill several of the slots. On busy backgrounds there were up
  // to ~300 quads per photo; keeping 12 changed no synthetic result and cut
  // the worst case from ~1 s to under 0.2 s.
  const rough = [];
  for (const raw of V.lineQuads(lines, W0, H0)) {
    const qa0 = V.polyArea(raw);
    if (qa0 < imgArea * 0.04 || qa0 > imgArea * 0.95) continue;
    const q0 = orderQuad(raw);
    const ratio0 = quadRatio(q0);
    if (Math.abs(Math.log(ratio0 / CARD_RATIO)) > 0.25) continue;
    const covs0 = raw.map((p, i) => V.coverage(support, p, raw[(i + 1) % 4])).sort((x, y) => x - y);
    if (covs0[1] < 0.55 || covs0[0] < 0.2) continue;
    rough.push({ raw, q0, s: (qa0 / imgArea) * (1 - Math.abs(Math.log(ratio0 / CARD_RATIO))) * (covs0.reduce((x, y) => x + y, 0) / 4) ** 2 });
  }
  rough.sort((a, b) => b.s - a.s);
  const shortlist = [];
  const near = 0.03 * Math.max(W0, H0);
  for (const r of rough) {
    if (shortlist.length === LINE_QUADS_SNAPPED) break;
    if (!shortlist.some((o) => o.q0.every((p, i) => dist(p, r.q0[i]) < near))) shortlist.push(r);
  }
  for (const { raw } of shortlist) {
    const snapped = V.snapQuad(raw, support, 4);
    const q = orderQuad(snapped.quad);
    const ratio = quadRatio(q);
    const ratioErr = Math.abs(Math.log(ratio / CARD_RATIO));
    const covs = [...snapped.covs].sort((x, y) => x - y);
    const sup = covs.reduce((x, y) => x + y, 0) / 4;
    const qa = V.polyArea(q);
    if (ratioErr > 0.25 || covs[1] < 0.55 || covs[0] < 0.2) continue;
    const score = (qa / imgArea) * (1 - ratioErr) * sup ** 2;
    found.push({ quad: q.map((p) => ({ x: p.x / scale, y: p.y / scale })), score, ratio, fill: 1, support: sup, how: 'lines' });
  }

  // Merge near-duplicates (the same card found by several maps).
  found.sort((a, b) => b.score - a.score);
  const out = [];
  for (const f of found) {
    const dup = out.some((o) => o.quad.every((p, i) => dist(p, f.quad[i]) < 0.03 * Math.max(rgba.w, rgba.h)));
    if (!dup) out.push(f);
  }
  rejected.sort((a, b) => b.areaPct - a.areaPct);
  state.rejected = rejected.slice(0, 8);
  return { cards: out, ms: performance.now() - t0 };
}

// ---------- perspective ----------
const flatCorners = (w, h) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
// Photo -> flat card (inverse false) or flat card -> photo (inverse true).
function homography(quad, w, h, inverse) {
  return inverse ? V.perspective(flatCorners(w, h), quad) : V.perspective(quad, flatCorners(w, h));
}

// The card, rectified to FLAT_W x FLAT_H.
function flatten(rgba, quad) {
  return V.warp(rgba, homography(quad, FLAT_W, FLAT_H, true), FLAT_W, FLAT_H);
}

function cardQuad() {
  // "Girar 180°" swaps the corners, so the layout lands upside down on the photo.
  const q = state.quad;
  return state.flipped ? [q[2], q[3], q[0], q[1]] : q;
}

// Maps a card-fraction rectangle onto the photo: returns 4 image points.
function projectRect(M, [x, y, w, h]) {
  const m = MARGIN;
  return [[x - m, y - m], [x + w + m, y - m], [x + w + m, y + h + m], [x - m, y + h + m]]
    .map(([u, v]) => V.apply(M, Math.min(1, Math.max(0, u)) * FLAT_W, Math.min(1, Math.max(0, v)) * FLAT_H));
}

// Upright check on the rectified card, to suggest a 180° flip.
// Front: the photo is the darkest large block on the left. Back: the gold
// chip sits left of centre; turned 180° it would be at the mirrored spot on
// the right, which is plain pale background.
function orientationScore(flatRGBA, side, model = currentModel()) {
  const g = V.toGray(flatRGBA);
  const band = (x, y, w, h) => V.bandStats(g, Math.round(x * FLAT_W), Math.round(y * FLAT_H), Math.round(w * FLAT_W), Math.round(h * FLAT_H));
  if (model === 'dni2') {
    if (side === 'front') {
      // The field text (and the chip's contacts) sit left of centre; turned
      // 180°, those spots fall on the photo and the signature. Brightness is
      // not used: the official drawing has a white line-art photo, a real
      // card a grey one, so it points the wrong way on one of them.
      const chip = band(0.07, 0.3, 0.18, 0.25);
      const chipR = band(0.75, 0.45, 0.18, 0.25);
      const text = band(0.27, 0.07, 0.23, 0.6);
      const textR = band(0.5, 0.33, 0.23, 0.6);
      return (text.edges - textR.edges) + (chip.edges - chipR.edges);
    }
    // Back: the three MRZ lines sit at the bottom and carry many edges.
    const mrz = band(0.05, 0.6, 0.9, 0.33);
    const top = band(0.05, 0.07, 0.9, 0.33);
    return mrz.edges - top.edges;
  }
  if (side === 'front') {
    const left = band(0.04, 0.2, 0.3, 0.65);
    const right = band(0.66, 0.15, 0.3, 0.65);
    return right.mean - left.mean;            // > 0 when the dark photo is on the left
  }
  // 3.0 and 4.0 backs: the chip sits left of centre (measured on both).
  const chip = band(0.08, 0.31, 0.15, 0.22);
  const mirror = band(0.77, 0.47, 0.15, 0.22);
  return (mirror.mean - chip.mean) + (chip.edges - mirror.edges);  // > 0 when upright
}

// Which model is this card? Each model's text boxes (all but the photo) are
// laid on the rectified card, as it lies and turned 180°. For each box we
// take its mean edge strength over the whole card's mean; a model's fit is
// its weakest box plus its median box. The right model puts every box on
// printed text; a wrong one leaves some on plain background, which pulls its
// weakest box down. Glare (blown-out white) is left out of every mean. Edges come from a twice box-blurred copy, so the fine
// security pattern and JPEG noise count less than letters. Self-contained
// (no Vision, no globals) so the same code can be measured on any image.
function modelFits(flat, layouts, sides, detail = false) {
  const { w: W, h: H, data: d } = flat;
  let g = new Float32Array(W * H);
  for (let j = 0, i = 0; j < g.length; j += 1, i += 4) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const blur = (a) => {                       // 3x3 box, separable
    const t = new Float32Array(a.length); const o = new Float32Array(a.length);
    for (let y = 0; y < H; y += 1) for (let x = 1; x < W - 1; x += 1) { const i = y * W + x; t[i] = (a[i - 1] + a[i] + a[i + 1]) / 3; }
    for (let y = 1; y < H - 1; y += 1) for (let x = 0; x < W; x += 1) { const i = y * W + x; o[i] = (t[i - W] + t[i] + t[i + W]) / 3; }
    return o;
  };
  // Glare: pixels blown out to white. They say nothing about any model, so
  // means skip them, and a box that is nearly all glare counts as neutral.
  const blown = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i += 1) blown[i] = g[i] >= 245 ? 1 : 0;
  g = blur(blur(g));
  const pad = Math.round(0.02 * W);           // skip the card's own outline
  // Integral images of the gradient (I) and of the glare mask (B).
  const I = new Float64Array((W + 1) * (H + 1));
  const B = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y += 1) {
    let row = 0; let rowB = 0;
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      const inside = x >= pad && x < W - pad && y >= pad && y < H - pad;
      row += inside && !blown[i] ? Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + W] - g[i - W]) : 0;
      rowB += blown[i];
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row;
      B[(y + 1) * (W + 1) + x + 1] = B[y * (W + 1) + x + 1] + rowB;
    }
  }
  // Mean of an integral image over a box (card fractions), or null if empty.
  const mean = (T, bx, by, bw, bh) => {
    const x0 = Math.max(pad, Math.round(bx * W)); const x1 = Math.min(W - pad, Math.round((bx + bw) * W));
    const y0 = Math.max(pad, Math.round(by * H)); const y1 = Math.min(H - pad, Math.round((by + bh) * H));
    if (x1 <= x0 || y1 <= y0) return null;
    const S = T[y1 * (W + 1) + x1] - T[y0 * (W + 1) + x1] - T[y1 * (W + 1) + x0] + T[y0 * (W + 1) + x0];
    return S / ((x1 - x0) * (y1 - y0));
  };
  // Mean gradient over the box's pixels that are not glare.
  const clearMean = (bx, by, bw, bh) => {
    const e = mean(I, bx, by, bw, bh); const b = mean(B, bx, by, bw, bh);
    return e === null || b > 0.8 ? null : e / (1 - b);
  };
  const all = clearMean(0, 0, 1, 1) + 1e-6;
  const fits = Object.entries(layouts).flatMap(([model, L]) => [].concat(sides).map((side) => {
    const fitOf = (turned) => {
      const r = [];
      const parts = [];
      for (const [key, b] of Object.entries(L[side])) {
        if (key === 'photo') continue;          // a face is mostly smooth: it says nothing about text
        // The MRZ has letters all the way across. As one big box it would
        // also fit a front's busy lower half, so it is scored as six strips
        // side by side, each of which must sit on text.
        if (key === 'mrz') for (let k = 0; k < 6; k += 1) parts.push([`mrz${k}`, [b[0] + (b[2] * k) / 6, b[1], b[2] / 6, b[3]]]);
        else parts.push([key, b]);
      }
      for (const [key, [bx, by, bw, bh]] of parts) {
        const box = turned ? [1 - bx - bw, 1 - by - bh, bw, bh] : [bx, by, bw, bh];
        // A box hidden by glare counts as neutral (the card's average), not as
        // missing: otherwise the model with the fewest visible boxes would win.
        const e = clearMean(...box);
        const v = e === null ? 1 : e / all;
        r.push(v);
        if (detail) boxes.push(`${turned ? 'T' : 'U'}:${key}=${v.toFixed(2)}`);
      }
      r.sort((a, b) => a - b);
      return r[0] + r[Math.floor(r.length / 2)];
    };
    const boxes = [];
    return { model, side, fit: Math.max(fitOf(false), fitOf(true)), ...(detail ? { boxes } : {}) };
  }));
  return fits.sort((a, b) => b.fit - a.fit);
}

const MODEL_NAMES = { dni2: 'DNIe 2.0', dni3: 'DNI 3.0', dni4: 'DNI 4.0' };
const MODEL_MARGIN = 0.15;  // below this gap between the two best fits, say we're unsure

const SIDE_NAMES = { front: 'anverso', back: 'reverso' };

// The model and side in use: the menu's choice, or the detected one on "Automático".
const currentModel = () => ($('model').value === 'auto' ? state.model : $('model').value);
const currentSide = () => ($('side').value === 'auto' ? state.side : $('side').value);

// For each menu on "Automático", pick what fits the current outline best:
// every model x side pair is scored (only the fixed one when a menu is set).
function chooseCard() {
  state.modelInfo = '';
  const autoModel = $('model').value === 'auto';
  const autoSide = $('side').value === 'auto';
  if ((!autoModel && !autoSide) || !state.quad) return;
  const t = performance.now();
  const layouts = autoModel ? LAYOUTS : { [$('model').value]: LAYOUTS[$('model').value] };
  const sides = autoSide ? ['front', 'back'] : [$('side').value];
  // A 3.0 and a 4.0 back count as one candidate (see BACK_UNION).
  const fits = modelFits(flatten(state.rgba, state.quad), layouts, sides)
    .filter((f, i, all) => !(autoModel && f.side === 'back' && BACK_ALIKE.includes(f.model)
      && all.findIndex((g) => g.side === 'back' && BACK_ALIKE.includes(g.model)) < i));
  const [best, next] = fits;
  if (autoModel) state.model = best.model;
  if (autoSide) state.side = best.side;
  const unsure = best.fit - next.fit < MODEL_MARGIN;
  const modelName = (f) => (autoModel && f.side === 'back' && BACK_ALIKE.includes(f.model) ? 'DNI 3.0/4.0' : MODEL_NAMES[f.model]);
  const name = (f) => [autoModel && modelName(f), autoSide && SIDE_NAMES[f.side]].filter(Boolean).join(', ');
  state.modelInfo = `card: ${name(best)} (fit ${best.fit.toFixed(2)}, next ${name(next)} ${next.fit.toFixed(2)}, ${(performance.now() - t).toFixed(0)} ms)`
    + (unsure ? ' - unsure: check it, or pick it by hand' : '');
  const q = unsure ? '?' : '';
  if (autoModel) $('model-auto').textContent = `Automático (${modelName(best)}${q})`;
  if (autoSide) $('side-auto').textContent = `Automático (${SIDE_NAMES[best.side]}${q})`;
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
  out.width = state.rgba.w; out.height = state.rgba.h;
  const ctx = out.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const lw = Math.max(2, out.width / 400);
  const side = currentSide();
  const prof = profileFor(side);
  const layout = layoutFor(side);
  const flat = $('flat');
  flat.width = FLAT_W; flat.height = FLAT_H;
  const fctx = flat.getContext('2d');
  fctx.clearRect(0, 0, FLAT_W, FLAT_H);
  if (!state.quad) { $('metrics').textContent = state.info; return; }
  const info = [state.info, state.modelInfo].filter(Boolean).join('\n');

  const q = cardQuad();
  const toImg = homography(q, FLAT_W, FLAT_H, true);
  for (const key of prof.cover) drawPoly(ctx, projectRect(toImg, layout[key]), '#000', null, 0);
  if ($('showKeep').checked) for (const key of prof.keep) drawPoly(ctx, projectRect(toImg, layout[key]), null, 'rgba(56,189,248,.9)', lw);
  drawPoly(ctx, q, null, '#22c55e', lw * 1.5);
  // Corner handles: the card's top-left one is filled, so the user can see
  // which way up the template sits.
  const r = handleRadius();
  q.forEach((p, i) => {
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
    ctx.fillStyle = i === 0 ? '#22c55e' : 'rgba(255,255,255,.35)';
    ctx.fill();
    ctx.lineWidth = lw; ctx.strokeStyle = activeCorner() === i ? '#facc15' : '#22c55e'; ctx.stroke();
  });
  if (activeCorner() !== null) drawLoupe(ctx, q, activeCorner());

  // Rectified view with the layout and a 5 % grid, to check the template.
  V.toCanvas(flatten(state.rgba, q), flat);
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
  $('metrics').textContent = state.manual ? `${info}\n${$('metrics').dataset.note}` : info;
}

// ---------- manual corners ----------
// Handle size: about 14 CSS pixels, whatever the photo's resolution.
function handleRadius() {
  const out = $('out');
  const shown = out.getBoundingClientRect().width || out.width;
  return Math.max(4, (14 * out.width) / shown);
}

// Magnifier shown while a corner is dragged: the raw photo around the corner,
// 3x larger, in a circle placed above the finger (below it near the top
// edge), so the finger never hides the spot being placed.
const LOUPE = { radius: 64, zoom: 3, gap: 110 };   // CSS pixels
function drawLoupe(ctx, q, i) {
  const out = $('out');
  const k = out.width / (out.getBoundingClientRect().width || out.width);  // photo px per CSS px
  const R = LOUPE.radius * k;
  const c = q[i];
  let cx = Math.min(out.width - R, Math.max(R, c.x));
  let cy = c.y - LOUPE.gap * k;
  if (cy - R < 0) cy = c.y + LOUPE.gap * k;
  cy = Math.min(out.height - R, Math.max(R, cy));
  const z = LOUPE.zoom;
  // Photo point -> loupe point.
  const map = (p) => ({ x: cx + (p.x - c.x) * z, y: cy + (p.y - c.y) * z });
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.closePath();
  ctx.fillStyle = '#0f172a'; ctx.fill();
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(state.img, c.x - R / z, c.y - R / z, (2 * R) / z, (2 * R) / z, cx - R, cy - R, 2 * R, 2 * R);
  // The two card sides that meet at this corner, thin, so the edge stays visible.
  ctx.strokeStyle = 'rgba(34,197,94,.9)'; ctx.lineWidth = Math.max(1, k * 1.5);
  ctx.beginPath();
  const a = map(q[(i + 3) % 4]); const b = map(c); const d = map(q[(i + 1) % 4]);
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(d.x, d.y); ctx.stroke();
  // Crosshair on the exact corner.
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = Math.max(1, k);
  const t = 10 * k;
  ctx.beginPath();
  ctx.moveTo(b.x - t, b.y); ctx.lineTo(b.x - t / 3, b.y); ctx.moveTo(b.x + t / 3, b.y); ctx.lineTo(b.x + t, b.y);
  ctx.moveTo(b.x, b.y - t); ctx.lineTo(b.x, b.y - t / 3); ctx.moveTo(b.x, b.y + t / 3); ctx.lineTo(b.x, b.y + t);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7);
  ctx.lineWidth = 3 * k; ctx.strokeStyle = '#facc15'; ctx.stroke();
  state.loupe = { cx, cy, R };
}

// The corner being dragged, or the one picked with the keyboard while the
// photo has focus.
function activeCorner() {
  if (state.drag) return state.drag.i;
  return state.sel !== null && document.activeElement === $('out-zone') ? state.sel : null;
}

// Pointer position in photo pixels.
function photoPoint(e) {
  const out = $('out');
  const b = out.getBoundingClientRect();
  return {
    x: Math.min(out.width, Math.max(0, ((e.clientX - b.left) * out.width) / b.width)),
    y: Math.min(out.height, Math.max(0, ((e.clientY - b.top) * out.height) / b.height)),
  };
}

// The displayed corner i is state.quad[i], or its opposite when flipped.
const quadIndex = (i) => (state.flipped ? (i + 2) % 4 : i);

// A card-shaped quad in the middle of the photo, to drag into place.
function defaultQuad() {
  const { w, h } = state.rgba;
  let cw = w * 0.7; let ch = cw / CARD_RATIO;
  if (ch > h * 0.7) { ch = h * 0.7; cw = ch * CARD_RATIO; }
  const x0 = (w - cw) / 2; const y0 = (h - ch) / 2;
  return [{ x: x0, y: y0 }, { x: x0 + cw, y: y0 }, { x: x0 + cw, y: y0 + ch }, { x: x0, y: y0 + ch }];
}

function setManual(note) {
  state.manual = true;
  $('metrics').dataset.note = note;
}

let frame = 0;
function renderSoon() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; render(); });
}

function bindDrag() {
  const out = $('out');
  // Listen on the figure around the canvas, not the canvas: its rounded
  // corners would swallow a press right on the photo's corner, and a handle
  // on the edge sticks out past the canvas.
  const zone = out.parentElement;
  zone.addEventListener('pointerdown', (e) => {
    if (!state.quad) return;
    const p = photoPoint(e);
    const q = cardQuad();
    let best = -1; let bestD = handleRadius() * 2.2;
    q.forEach((c, i) => { const d = dist(c, p); if (d < bestD) { bestD = d; best = i; } });
    if (best < 0) return;
    e.preventDefault();
    zone.setPointerCapture(e.pointerId);
    // Keep the offset between the finger and the corner, so the corner
    // does not jump under the pointer.
    state.drag = { i: best, id: e.pointerId, dx: q[best].x - p.x, dy: q[best].y - p.y };
    renderSoon();
  });
  zone.addEventListener('pointermove', (e) => {
    const d = state.drag;
    if (!d || d.id !== e.pointerId) {
      if (state.quad && !d) {
        const p = photoPoint(e);
        zone.style.cursor = cardQuad().some((c) => dist(c, p) < handleRadius() * 2.2) ? 'grab' : 'default';
      }
      return;
    }
    const p = photoPoint(e);
    state.quad = state.quad.slice();
    state.quad[quadIndex(d.i)] = { x: Math.min(out.width, Math.max(0, p.x + d.dx)), y: Math.min(out.height, Math.max(0, p.y + d.dy)) };
    setManual('corners adjusted by hand');
    zone.style.cursor = 'grabbing';
    renderSoon();
  });
  const end = (e) => {
    if (!state.drag || state.drag.id !== e.pointerId) return;
    state.drag = null;
    state.loupe = null;
    zone.style.cursor = 'grab';
    if (state.manual) chooseCard();
    renderSoon();
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  // Keyboard, once the photo has focus: 1-4 pick a corner (Tab keeps its
  // normal job), N moves to the next one, arrows move it by one
  // screen pixel, Shift+arrows by ten, Escape lets go.
  const NAMES = ['superior izquierda', 'superior derecha', 'inferior derecha', 'inferior izquierda'];
  const announce = () => {
    if (state.sel === null) { $('corner-live').textContent = 'Ninguna esquina seleccionada.'; return; }
    const c = cardQuad()[state.sel];
    $('corner-live').textContent = `Esquina ${NAMES[state.sel]} de la tarjeta: x ${Math.round(c.x)}, y ${Math.round(c.y)}.`;
  };
  let keyTimer = 0;
  zone.addEventListener('keydown', (e) => {
    if (!state.quad || e.altKey || e.ctrlKey || e.metaKey) return;
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (/^[1-4]$/.test(e.key)) state.sel = Number(e.key) - 1;
    else if (e.key === 'n' || e.key === 'N') state.sel = state.sel === null ? 0 : (state.sel + 1) % 4;
    else if (e.key === 'Escape') state.sel = null;
    else if (moves[e.key]) {
      if (state.sel === null) state.sel = 0;
      const k = out.width / out.getBoundingClientRect().width;   // photo px per screen px
      const step = (e.shiftKey ? 10 : 1) * k;
      const [dx, dy] = moves[e.key];
      const j = quadIndex(state.sel);
      const c = state.quad[j];
      state.quad = state.quad.slice();
      state.quad[j] = { x: Math.min(out.width, Math.max(0, c.x + dx * step)), y: Math.min(out.height, Math.max(0, c.y + dy * step)) };
      setManual('corners adjusted by hand');
      clearTimeout(keyTimer);
      keyTimer = setTimeout(() => { chooseCard(); renderSoon(); }, 400);
    } else return;
    e.preventDefault();
    announce();
    renderSoon();
  });
  zone.addEventListener('focus', () => { if (state.quad && state.sel === null) state.sel = 0; announce(); renderSoon(); });
  zone.addEventListener('blur', renderSoon);
  $('manual').addEventListener('click', () => {
    if (!state.rgba) return;
    state.quad = defaultQuad();
    state.flipped = false;
    setManual('manual corners: drag them onto the card');
    render();
  });
  $('redetect').addEventListener('click', () => state.img && analyse(state.img));
}

// ---------- flow ----------
async function analyse(img) {
  state.rgba = V.fromImage(img);
  const { cards, ms } = detectCards(state.rgba);
  state.cards = cards.map((c) => ({ quad: c.quad.map((p) => [Math.round(p.x), Math.round(p.y)]), ratio: +c.ratio.toFixed(3), fill: +c.fill.toFixed(2), support: +c.support.toFixed(2), score: +c.score.toFixed(3) }));
  state.quad = cards.length ? cards[0].quad : null;
  state.flipped = false;
  state.manual = false;
  delete $('metrics').dataset.note;
  let orient = '';
  chooseCard();
  if (state.quad) {
    const s = orientationScore(flatten(state.rgba, state.quad), currentSide());
    state.flipped = s < 0;
    orient = `orientation score ${s.toFixed(1)} -> ${state.flipped ? 'flipped 180°' : 'upright'}`;
  }
  const c = cards[0];
  state.info = [
    `image ${state.rgba.w}x${state.rgba.h}, detection ${ms.toFixed(0)} ms, ${cards.length} candidate(s)`,
    c ? `best: ratio ${c.ratio.toFixed(3)} (card ${CARD_RATIO.toFixed(3)}), fill ${c.fill.toFixed(2)}, edge support ${c.support.toFixed(2)}` : '',
    orient,
  ].filter(Boolean).join('\n');
  if (!state.quad) {
    // Nothing found: start from a card-shaped outline the user can drag.
    state.quad = defaultQuad();
    setManual('no card found: drag the four corners onto the card');
    state.modelInfo = $('model').value === 'auto' || $('side').value === 'auto' ? 'card: model and side are picked once the corners are on the card' : '';
  }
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

function synthScene(card, r, kind) {
  const W = 1600;
  const H = 1200;
  const cnv = document.createElement('canvas');
  cnv.width = W; cnv.height = H;
  const ctx = cnv.getContext('2d', { willReadFrequently: true });
  const base = kind === 'dark' ? 40 : kind === 'light' ? 225 : 140;
  ctx.fillStyle = `rgb(${base},${base * 0.95},${base * 0.9})`;
  ctx.fillRect(0, 0, W, H);
  if (kind === 'wood' || kind === 'pattern') {
    // Stripes or a grid of tiles as a busy background.
    for (let i = 0; i < 60; i += 1) {
      const y = Math.round(r() * H);
      const c = base + (r() - 0.5) * 60;
      ctx.strokeStyle = `rgb(${c},${c * 0.9},${c * 0.75})`;
      ctx.lineWidth = 2 + Math.round(r() * 8);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, Math.round(y + (r() - 0.5) * 200)); ctx.stroke();
    }
    if (kind === 'pattern') {
      ctx.strokeStyle = 'rgb(60,60,60)'; ctx.lineWidth = 3;
      for (let x = 0; x < W; x += 120) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    }
  }
  const scene = { w: W, h: H, data: ctx.getImageData(0, 0, W, H).data };
  const px = scene.data;
  for (let i = 0; i < px.length; i += 4) {
    const n = (r() + r() + r() - 1.5) * 16;
    px[i] += n; px[i + 1] += n; px[i + 2] += n;
  }

  // A random card position: 45-80 % of the width, rotated, with perspective.
  const cw = W * (0.45 + r() * 0.35);
  const ch = cw / CARD_RATIO;
  const cx = W / 2 + (r() - 0.5) * (W - cw) * 0.6;
  const cy = H / 2 + (r() - 0.5) * (H - ch) * 0.6;
  const ang = (r() - 0.5) * (kind === 'portrait' ? 0 : 0.7) + (kind === 'portrait' ? Math.PI / 2 : 0);
  const persp = 0.12;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
    const dx = (u * cw) / 2 * (1 + (r() - 0.5) * persp);
    const dy = (v * ch) / 2 * (1 + (r() - 0.5) * persp);
    return { x: cx + dx * Math.cos(ang) - dy * Math.sin(ang), y: cy + dx * Math.sin(ang) + dy * Math.cos(ang) };
  });
  // Keep the whole card inside the frame (a portrait card can be taller than
  // the scene): shrink it about its centre, then shift it in.
  {
    const xs = corners.map((p) => p.x); const ys = corners.map((p) => p.y);
    const k = Math.min(1, (0.94 * W) / (Math.max(...xs) - Math.min(...xs)), (0.94 * H) / (Math.max(...ys) - Math.min(...ys)));
    corners.forEach((p) => { p.x = cx + (p.x - cx) * k; p.y = cy + (p.y - cy) * k; });
    const x0 = Math.min(...corners.map((p) => p.x)); const x1 = Math.max(...corners.map((p) => p.x));
    const y0 = Math.min(...corners.map((p) => p.y)); const y1 = Math.max(...corners.map((p) => p.y));
    const sx = x0 < 0.03 * W ? 0.03 * W - x0 : x1 > 0.97 * W ? 0.97 * W - x1 : 0;
    const sy = y0 < 0.03 * H ? 0.03 * H - y0 : y1 > 0.97 * H ? 0.97 * H - y1 : 0;
    corners.forEach((p) => { p.x += sx; p.y += sy; });
  }
  // Scene pixel -> card pixel; warp() leaves pixels outside the card alone.
  V.warp(card, V.perspective(corners, flatCorners(card.w - 1, card.h - 1)), W, H, scene, corners);
  if (kind === 'glare') {
    // A soft white spot on the upper half of the card.
    const gx = corners.reduce((t, p) => t + p.x, 0) / 4; const gy = corners.reduce((t, p) => t + p.y, 0) / 4 - ch / 4; const rad = ch / 3; const sig = ch / 8;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const d = Math.max(0, Math.hypot(x - gx, y - gy) - rad);
        if (d > 3 * sig) continue;
        const a = 255 * Math.exp(-(d * d) / (2 * sig * sig));
        const i = (y * W + x) * 4;
        px[i] += a; px[i + 1] += a; px[i + 2] += a;
      }
    }
  }
  // The generation order is the card's own TL, TR, BR, BL: keep it as the
  // ground truth (re-sorting by position would lose it on portrait shots).
  return { scene: V.blur(scene, V.G3, 4), corners, diag: Math.hypot(corners[2].x - corners[0].x, corners[2].y - corners[0].y) };
}

function synthTest(n, seed) {
  const side = currentSide();
  if (!state.quad) throw new Error('load a photo with a detected card first');
  const card = flatten(state.rgba, cardQuad());
  const r = rng(seed || 1);
  const kinds = ['plain', 'dark', 'light', 'wood', 'pattern', 'glare', 'portrait'];
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const kind = kinds[i % kinds.length];
    const { scene, corners, diag } = synthScene(card, r, kind);
    const { cards, ms } = detectCards(scene);
    let err = null;
    let orientOk = null;
    let model = null;
    const top = cards[0];
    if (top) {
      const q = top.quad;
      // The detector does not know which way is up: compare with the best of
      // the two 180° orders, then check what the orientation test picks.
      const e1 = Math.max(...q.map((p, k) => dist(p, corners[k])));
      const e2 = Math.max(...q.map((p, k) => dist(p, corners[(k + 2) % 4])));
      err = Math.min(e1, e2) / diag;
      const flat = flatten(scene, q);
      orientOk = (e1 <= e2) === (orientationScore(flat, side, 'dni3') > 0);
      const fits = modelFits(flat, LAYOUTS, ['front', 'back']);
      model = `${fits[0].model}/${fits[0].side} ${(fits[0].fit - fits[1].fit).toFixed(2)}`;
    }
    rows.push({ kind, found: !!top, errPct: err === null ? null : +(err * 100).toFixed(2), ms: Math.round(ms), orientOk, model,
      n: cards.length, ratio: top ? +top.ratio.toFixed(2) : null, support: top ? +top.support.toFixed(2) : null, areaRel: top ? +(V.polyArea(top.quad) / V.polyArea(corners)).toFixed(2) : null });
  }
  return rows;
}

// Debug: scene number `i` of synthTest(…, seed) as a PNG data URL, with the
// true outline (white) and the detected one (green).
function synthShot(i, seed, side) {
  const card = flatten(state.rgba, cardQuad());
  const r = rng(seed || 1);
  const kinds = ['plain', 'dark', 'light', 'wood', 'pattern', 'glare', 'portrait'];
  let sc = null;
  for (let k = 0; k <= i; k += 1) sc = synthScene(card, r, kinds[k % kinds.length]);
  const { cards } = detectCards(sc.scene);
  const c = document.createElement('canvas');
  V.toCanvas(sc.scene, c);
  const ctx = c.getContext('2d');
  drawPoly(ctx, sc.corners, null, '#fff', 4);
  (state.rejected || []).slice(0, 3).forEach((rj) => { drawPoly(ctx, rj.hull, null, 'rgba(0,128,255,.9)', 2); drawPoly(ctx, rj.quad, null, 'rgba(255,0,0,.9)', 3); });
  cards.forEach((cd, j) => drawPoly(ctx, cd.quad, null, j ? 'rgba(255,0,255,.8)' : '#22c55e', j ? 3 : 5));
  return { url: c.toDataURL('image/jpeg', 0.8), rejected: state.rejected.map(({ quad, hull, ...r }) => r), cards: cards.map((cd) => ({ ratio: +cd.ratio.toFixed(2), support: +cd.support.toFixed(2) })) };
}

function init() {
  $('status').textContent = 'Detección en JS puro (sin OpenCV, sin eval, sin WASM).';
  $('file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    state.img = await loadImage(f);
    await analyse(state.img);
  });
  $('profile').addEventListener('change', render);
  // A new model or side needs a new orientation check, so detection runs again;
  // corners placed by hand are kept, and only the model is picked again.
  for (const id of ['model', 'side']) {
    $(id).addEventListener('change', () => {
      if (!state.img) return;
      if (state.manual) { chooseCard(); render(); } else analyse(state.img);
    });
  }
  $('showKeep').addEventListener('change', render);
  bindDrag();
  $('flip').addEventListener('click', () => { state.flipped = !state.flipped; render(); });
  // Pick another detected card (a photo with both sides, like the specimen).
  const useCard = (i) => { state.quad = state.cards[i].quad.map(([x, y]) => ({ x, y })); render(); };
  // Orientation score of the current quad, as given and turned 180°.
  const modelCheck = (side) => {
    return modelFits(flatten(state.rgba, state.quad), LAYOUTS, side || ['front', 'back']).map((r) => [`${r.model} ${r.side}`, +r.fit.toFixed(2)]);
  };
  const orientCheck = (side) => [0, 2].map((k) => {
    const q = state.quad.map((_, i) => state.quad[(i + k) % 4]);
    return +orientationScore(flatten(state.rgba, q), side).toFixed(1);
  });
  const modelDebug = (i, side, seed) => {
    const card = flatten(state.rgba, cardQuad());
    const r = rng(seed || 1);
    const kinds = ['plain', 'dark', 'light', 'wood', 'pattern', 'glare', 'portrait'];
    let sc = null;
    for (let k = 0; k <= i; k += 1) sc = synthScene(card, r, kinds[k % kinds.length]);
    const { cards } = detectCards(sc.scene);
    const f = flatten(sc.scene, cards[0].quad);
    const c = document.createElement('canvas'); V.toCanvas(f, c);
    return { url: c.toDataURL('image/jpeg', 0.8), fits: modelFits(f, LAYOUTS, side, true) };
  };
  window.__proto = { modelDebug, flat: () => flatten(state.rgba, state.quad), synthShot, orientCheck, modelCheck, synthTest, state, LAYOUTS, analyse, useCard, render, ready: true };
}

init();
})();
