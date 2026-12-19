// Finds a Spanish ID card (DNI 2.0, 3.0 or 4.0) in a photo, tells which model
// and side it is, and says where each printed field sits on it. Plain JS on
// top of vision.js: no WebAssembly, no eval, no network. app.js uses it to
// straighten the card by its four corners and to propose black boxes for the
// recipient profile. Every box stays editable, and nothing is ever automatic
// without the user seeing it.
const Card = (() => {
  'use strict';
  const V = Vision;

  // ID-1 card: 85.6 x 53.98 mm. Layout coordinates are fractions of the card
  // (0..1 from the top-left corner, card held landscape, text upright).
  const CARD_RATIO = 85.6 / 53.98;
  const FLAT_W = 856;
  const FLAT_H = Math.round(FLAT_W / CARD_RATIO);
  const DETECT_SIDE = 1000;     // detection runs on a copy with this longest side
  const LINE_QUADS_SNAPPED = 12;
  const MARGIN = 0.012;         // extra cover around each field, as a card fraction
  const MODEL_MARGIN = 0.15;    // below this gap between the two best fits, say we're unsure
  // A found outline is used on its own only when some layout fits it this
  // well. On 140 synthetic scenes every right outline fitted 2.0 or more,
  // and 12 of 30 wrong ones fitted less, so this drops those and keeps all
  // right ones. It is not proof of a DNI: any card with lines of text can
  // pass. The user always sees the result and can fix the corners.
  const FIT_MIN = 1.95;

  // Field boxes per card model, as [x, y, w, h] in card fractions. Each was
  // measured on the Policía's official image of that model, rectified.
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

  // The backs of the 3.0 and 4.0 share one layout with small shifts, so the
  // fit can't tell them apart: on a real 3.0 back the 4.0 template won by
  // 0.41. Its MRZ box stops at 91.5 % of the height where the 3.0 MRZ reaches
  // 96 %, so the wrong pick could leave the end of the last line uncovered.
  // On "automatic" a 3.0/4.0 back therefore gets boxes covering both.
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

  // Fields each recipient profile covers. Same advice as the profile texts in
  // app.js. The custom profile proposes nothing.
  const COVER = {
    custom: { front: [], back: [] },
    bank: { front: ['can'], back: [] },
    hotel: { front: ['can'], back: ['equipment', 'mrz'] },
    other: { front: ['can', 'support', 'supportLaser'], back: ['equipment', 'mrz', 'backLaser', 'address', 'birthplace', 'parents'] },
  };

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
  // Returns candidate card quads (image coordinates), best first.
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
    return { cards: out, ms: performance.now() - t0 };
  }

  // ---------- perspective ----------
  const flatCorners = (w, h) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  // Flat card (w x h) -> photo, for a quad given TL, TR, BR, BL.
  const toPhoto = (quad, w, h) => V.perspective(flatCorners(w, h), quad);
  // The four corners in drawing order: turned 180° swaps them.
  const cornersOf = (quad, flipped) => (flipped ? [quad[2], quad[3], quad[0], quad[1]] : quad);

  // The card, rectified to w x h (RGBA). Outside the photo it is white.
  function rectify(rgba, quad, flipped, w = FLAT_W, h = Math.round(w / CARD_RATIO)) {
    const out = V.warp(rgba, toPhoto(cornersOf(quad, flipped), w, h), w, h);
    const d = out.data;
    for (let i = 3; i < d.length; i += 4) if (d[i] === 0) { d[i - 3] = 255; d[i - 2] = 255; d[i - 1] = 255; d[i] = 255; }
    return out;
  }

  // Upright check on the rectified card, per model.
  function orientationScore(flatRGBA, side, model) {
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
  function modelFits(flat, layouts, sides) {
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
        }
        r.sort((a, b) => a - b);
        return r[0] + r[Math.floor(r.length / 2)];
      };
      return { model, side, fit: Math.max(fitOf(false), fitOf(true)) };
    }));
    return fits.sort((a, b) => b.fit - a.fit);
  }

  // Model, side and way up for a card outline. `slot` is the side the user
  // loaded the photo as; `choice` is 'auto' or a model the user picked.
  function judge(rgba, quad, slot, choice) {
    const flat = rectify(rgba, quad, false);
    const auto = choice === 'auto';
    const layouts = auto ? LAYOUTS : { [choice]: LAYOUTS[choice] };
    // A 3.0 and a 4.0 back count as one candidate (see BACK_UNION).
    const fits = modelFits(flat, layouts, ['front', 'back'])
      .filter((f, i, all) => !(auto && f.side === 'back' && BACK_ALIKE.includes(f.model)
        && all.findIndex((g) => g.side === 'back' && BACK_ALIKE.includes(g.model)) < i));
    // Trust the slot unless the other side fits clearly better.
    const bySide = (s) => fits.find((f) => f.side === s);
    let best = bySide(slot);
    const other = bySide(slot === 'front' ? 'back' : 'front');
    if (other && best && other.fit - best.fit >= MODEL_MARGIN) best = other;
    if (!best) best = fits[0];
    const rival = fits.find((f) => f !== best && f.side === best.side) || null;
    const merged = auto && best.side === 'back' && BACK_ALIKE.includes(best.model);
    return {
      quad,
      model: best.model,
      side: best.side,
      merged,
      fit: best.fit,
      unsure: !!rival && best.fit - rival.fit < MODEL_MARGIN,
      confident: best.fit >= FIT_MIN,
      flipped: orientationScore(flat, best.side, best.model) < 0,
    };
  }

  // Finds the card: judge()'s result for the best outline, or null when no
  // card-shaped outline is found at all.
  function find(rgba, slot, choice = 'auto') {
    const { cards } = detectCards(rgba);
    return cards.length ? judge(rgba, cards[0].quad, slot, choice) : null;
  }

  // A card-shaped outline in the middle of a w x h photo, to drag into place.
  function defaultQuad(w, h) {
    let cw = w * 0.7; let ch = cw / CARD_RATIO;
    if (ch > h * 0.7) { ch = h * 0.7; cw = ch * CARD_RATIO; }
    const x0 = (w - cw) / 2; const y0 = (h - ch) / 2;
    return [{ x: x0, y: y0 }, { x: x0 + cw, y: y0 }, { x: x0 + cw, y: y0 + ch }, { x: x0, y: y0 + ch }];
  }

  // Maps between the rectified card (fractions u, v of its width and height,
  // for a card { quad, flipped }) and the photo the quad was found in
  // (pixels of that photo). app.js uses them to move boxes the user drew
  // whenever the card's corners, its way up or the mode change.
  function fromCard(card, u, v) {
    const W = 1000; const H = W / CARD_RATIO;
    return V.apply(toPhoto(cornersOf(card.quad, card.flipped), W, H), u * W, v * H);
  }
  // A polygon in the photo, mapped onto the card. Only the part inside the
  // card outline can show on the rectified card, so the polygon is first cut
  // to that outline (a convex quadrilateral, Sutherland-Hodgman). Inside it
  // the perspective is well defined: no point can flip to the far side.
  function toCardPolygon(card, pts) {
    const W = 1000; const H = W / CARD_RATIO;
    const M = V.perspective(cornersOf(card.quad, card.flipped), flatCorners(W, H));
    const q = card.quad;
    let area = 0;
    for (let i = 0; i < 4; i += 1) area += q[i].x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * q[i].y;
    const sgn = Math.sign(area);
    let poly = pts;
    for (let e = 0; e < 4 && poly.length; e += 1) {
      const a = q[e], b = q[(e + 1) % 4];
      const side = (p) => sgn * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
      const out = [];
      poly.forEach((p, k) => {
        const n = poly[(k + 1) % poly.length];
        const sp = side(p), sn = side(n);
        if (sp >= 0) out.push(p);
        if ((sp >= 0) !== (sn >= 0)) { const t = sp / (sp - sn); out.push({ x: p.x + t * (n.x - p.x), y: p.y + t * (n.y - p.y) }); }
      });
      poly = out;
    }
    return poly.map((p) => { const r = V.apply(M, p.x, p.y); return { x: r.x / W, y: r.y / H }; });
  }

  function toCard(card, x, y) {
    const W = 1000; const H = W / CARD_RATIO;
    const q = V.apply(V.perspective(cornersOf(card.quad, card.flipped), flatCorners(W, H)), x, y);
    return { x: q.x / W, y: q.y / H };
  }

  // Boxes to cover for a profile, as card fractions with a margin, clipped
  // to the card.
  function boxes(card, profile) {
    const layout = card.merged ? BACK_UNION : LAYOUTS[card.model][card.side];
    const m = MARGIN;
    const clip = (v) => Math.min(1, Math.max(0, v));
    return (COVER[profile] || COVER.custom)[card.side].filter((k) => k in layout).map((k) => {
      const [x, y, w, h] = layout[k];
      const x0 = clip(x - m); const y0 = clip(y - m);
      return { field: k, x: x0, y: y0, w: clip(x + w + m) - x0, h: clip(y + h + m) - y0 };
    });
  }

  return { CARD_RATIO, find, judge, rectify, boxes, fromCard, toCard, toCardPolygon, defaultQuad, orderQuad, cornersOf, MODELS: Object.keys(LAYOUTS) };
})();
