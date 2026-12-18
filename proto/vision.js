// Small image toolkit in plain JS for the auto-redact prototype. It does what
// the prototype needs from OpenCV (edges, regions, convex hull, quad fitting,
// homography, warp) without eval, WASM or any network access.
//
// Images: RGBA is { w, h, data: Uint8ClampedArray }, gray is
// { w, h, data: Float32Array }, binary maps are { w, h, data: Uint8Array } (0/1).
const Vision = (() => {
  'use strict';

  // ---------- conversion ----------
  function fromImage(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height);
    return { w: c.width, h: c.height, data: d.data };
  }

  function toCanvas(rgba, canvas) {
    canvas.width = rgba.w;
    canvas.height = rgba.h;
    canvas.getContext('2d').putImageData(new ImageData(rgba.data, rgba.w, rgba.h), 0, 0);
  }

  // Gray, shrunk by area averaging so the longest side is at most `maxSide`.
  function grayScaled(rgba, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(rgba.w, rgba.h));
    const w = Math.max(1, Math.round(rgba.w * scale));
    const h = Math.max(1, Math.round(rgba.h * scale));
    const sum = new Float32Array(w * h);
    const cnt = new Float32Array(w * h);
    const src = rgba.data;
    for (let y = 0; y < rgba.h; y += 1) {
      const dy = Math.min(h - 1, Math.floor(y * scale)) * w;
      for (let x = 0; x < rgba.w; x += 1) {
        const i = (y * rgba.w + x) * 4;
        const j = dy + Math.min(w - 1, Math.floor(x * scale));
        sum[j] += 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
        cnt[j] += 1;
      }
    }
    for (let j = 0; j < sum.length; j += 1) sum[j] /= cnt[j] || 1;
    return { gray: { w, h, data: sum }, scale: w / rgba.w };
  }

  function toGray(rgba) {
    const out = new Float32Array(rgba.w * rgba.h);
    const s = rgba.data;
    for (let j = 0, i = 0; j < out.length; j += 1, i += 4) out[j] = 0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2];
    return { w: rgba.w, h: rgba.h, data: out };
  }

  // ---------- filters ----------
  // Separable blur with an odd binomial-like kernel, edges clamped.
  function blur(img, kernel, channels = 1) {
    const { w, h } = img;
    const k = kernel;
    const r = (k.length - 1) / 2;
    const norm = k.reduce((a, b) => a + b, 0);
    const tmp = new Float32Array(img.data.length);
    const out = img.data instanceof Float32Array ? new Float32Array(img.data.length) : new Uint8ClampedArray(img.data.length);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        for (let c = 0; c < channels; c += 1) {
          let s = 0;
          for (let t = -r; t <= r; t += 1) s += k[t + r] * img.data[(y * w + Math.min(w - 1, Math.max(0, x + t))) * channels + c];
          tmp[(y * w + x) * channels + c] = s / norm;
        }
      }
    }
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        for (let c = 0; c < channels; c += 1) {
          let s = 0;
          for (let t = -r; t <= r; t += 1) s += k[t + r] * tmp[(Math.min(h - 1, Math.max(0, y + t)) * w + x) * channels + c];
          out[(y * w + x) * channels + c] = s / norm;
        }
      }
    }
    return { w, h, data: out };
  }
  const G5 = [1, 4, 6, 4, 1];
  const G3 = [1, 2, 1];

  // Canny with an L1 gradient (|gx| + |gy|, as OpenCV's default), non-maximum
  // suppression and hysteresis.
  function canny(gray, lo, hi) {
    const { w, h, data: g } = gray;
    const mag = new Float32Array(w * h);
    const dir = new Uint8Array(w * h);
    const ang = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const i = y * w + x;
        const gx = (g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1]) - (g[i - w - 1] + 2 * g[i - 1] + g[i + w - 1]);
        const gy = (g[i + w - 1] + 2 * g[i + w] + g[i + w + 1]) - (g[i - w - 1] + 2 * g[i - w] + g[i - w + 1]);
        mag[i] = Math.abs(gx) + Math.abs(gy);
        ang[i] = Math.atan2(gy, gx);
        const a = Math.abs(gy) / (Math.abs(gx) + 1e-9);
        // 0: horizontal gradient, 1: diagonal /, 2: vertical, 3: diagonal \
        dir[i] = a < 0.4142 ? 0 : a > 2.4142 ? 2 : (gx * gy > 0 ? 3 : 1);
      }
    }
    const off = [[1, 0], [1, -1], [0, 1], [1, 1]];
    const out = new Uint8Array(w * h);
    const stack = [];
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const i = y * w + x;
        const m = mag[i];
        if (m < lo) continue;
        const [dx, dy] = off[dir[i]];
        if (m < mag[i + dy * w + dx] || m <= mag[i - dy * w - dx]) continue;
        out[i] = m >= hi ? 2 : 1;   // 2 strong, 1 weak
        if (out[i] === 2) stack.push(i);
      }
    }
    while (stack.length) {
      const i = stack.pop();
      for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) {
        if (out[i + d] === 1) { out[i + d] = 2; stack.push(i + d); }
      }
    }
    for (let i = 0; i < out.length; i += 1) out[i] = out[i] === 2 ? 1 : 0;
    return { w, h, data: out, dir, ang };
  }

  // Edge pixels as a bit mask of their gradient direction (bit k for bin k,
  // see canny), spread to the 3x3 neighbourhood. A side of the card must be
  // backed by edges whose gradient crosses it, not by any edge nearby: the
  // printed texture inside a card has edges in every direction.
  function orientedEdges(edges) {
    const { w, h, data, dir } = edges;
    const bits = new Uint8Array(w * h);
    for (let i = 0; i < data.length; i += 1) if (data[i]) bits[i] = 1 << dir[i];
    const out = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const i = y * w + x;
        out[i] = bits[i] | bits[i - 1] | bits[i + 1] | bits[i - w] | bits[i + w] | bits[i - w - 1] | bits[i - w + 1] | bits[i + w - 1] | bits[i + w + 1];
      }
    }
    return { w, h, data: out, oriented: true };
  }

  // Direction bins accepted for a side running along angle `ang` (radians):
  // the bin of its normal and the nearer neighbouring bin.
  function sideMask(ang) {
    let phi = ((ang + Math.PI / 2) * 180) / Math.PI;
    phi = ((phi % 180) + 180) % 180;
    // bin centres: 0 -> 0°, 3 -> 45°, 2 -> 90°, 1 -> 135°
    const order = [0, 3, 2, 1];
    const k = Math.floor(phi / 45 + 0.5) % 4;
    const frac = phi / 45 - Math.floor(phi / 45);
    const other = frac < 0.5 ? (Math.floor(phi / 45) + 1) % 4 : Math.floor(phi / 45) % 4;
    return (1 << order[k]) | (1 << order[other]);
  }

  function otsu(gray) {
    const hist = new Float64Array(256);
    const g = gray.data;
    for (let i = 0; i < g.length; i += 1) hist[Math.max(0, Math.min(255, Math.round(g[i])))] += 1;
    let total = 0;
    for (let t = 0; t < 256; t += 1) total += t * hist[t];
    let wB = 0; let sB = 0; let best = 0; let thr = 127;
    for (let t = 0; t < 256; t += 1) {
      wB += hist[t];
      if (!wB) continue;
      const wF = g.length - wB;
      if (!wF) break;
      sB += t * hist[t];
      const d = sB / wB - (total - sB) / wF;
      const v = wB * wF * d * d;
      if (v > best) { best = v; thr = t; }
    }
    const out = new Uint8Array(g.length);
    for (let i = 0; i < g.length; i += 1) out[i] = g[i] > thr ? 1 : 0;
    return { w: gray.w, h: gray.h, data: out };
  }

  // Morphological close (dilate, then erode) with a square of side 2r+1.
  function close(bin, r) { return morph(bin, r, true); }
  function dilate(bin, r) { return morph(bin, r, false); }
  function morph(bin, r, alsoErode) {
    const pass = (src, horizontal, isMax) => {
      const { w, h } = src;
      const out = new Uint8Array(w * h);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          let v = isMax ? 0 : 1;
          for (let t = -r; t <= r; t += 1) {
            const xx = horizontal ? x + t : x;
            const yy = horizontal ? y : y + t;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const s = src.data[yy * w + xx];
            if (isMax ? s : !s) { v = s; break; }
          }
          out[y * w + x] = v;
        }
      }
      return { w, h, data: out };
    };
    const d = pass(pass(bin, true, true), false, true);
    return alsoErode ? pass(pass(d, true, false), false, false) : d;
  }

  function invert(bin) {
    const out = new Uint8Array(bin.data.length);
    for (let i = 0; i < out.length; i += 1) out[i] = bin.data[i] ? 0 : 1;
    return { w: bin.w, h: bin.h, data: out };
  }

  // ---------- regions ----------
  // 8-connected regions of 1-pixels. For each region big enough, returns its
  // boundary samples (the extreme pixels of every row and column) and its
  // pixel count.
  function regions(bin, minBoxArea) {
    const { w, h, data } = bin;
    const seen = new Uint8Array(w * h);
    const rowMin = new Int32Array(h).fill(w); const rowMax = new Int32Array(h).fill(-1);
    const colMin = new Int32Array(w).fill(h); const colMax = new Int32Array(w).fill(-1);
    const stack = new Int32Array(w * h);
    const out = [];
    for (let start = 0; start < w * h; start += 1) {
      if (!data[start] || seen[start]) continue;
      let top = 0; stack[top++] = start; seen[start] = 1;
      let count = 0; let x0 = w; let x1 = -1; let y0 = h; let y1 = -1;
      while (top) {
        const i = stack[--top];
        const x = i % w; const y = (i - x) / w;
        count += 1;
        if (x < rowMin[y]) rowMin[y] = x; if (x > rowMax[y]) rowMax[y] = x;
        if (y < colMin[x]) colMin[x] = y; if (y > colMax[x]) colMax[x] = y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const j = yy * w + xx;
            if (data[j] && !seen[j]) { seen[j] = 1; stack[top++] = j; }
          }
        }
      }
      const big = (x1 - x0 + 1) * (y1 - y0 + 1) >= minBoxArea;
      const pts = [];
      for (let y = y0; y <= y1; y += 1) {
        if (rowMax[y] >= 0) { if (big) pts.push({ x: rowMin[y], y }, { x: rowMax[y], y }); rowMin[y] = w; rowMax[y] = -1; }
      }
      for (let x = x0; x <= x1; x += 1) {
        if (colMax[x] >= 0) { if (big) pts.push({ x, y: colMin[x] }, { x, y: colMax[x] }); colMin[x] = h; colMax[x] = -1; }
      }
      if (big) out.push({ pts, count, box: [x0, y0, x1, y1] });
    }
    return out;
  }

  // ---------- geometry ----------
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  // Convex hull (monotone chain), clockwise in image coordinates.
  function hull(points) {
    const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
    if (p.length < 3) return p;
    const lower = []; const upper = [];
    for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
    for (let i = p.length - 1; i >= 0; i -= 1) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }

  function polyArea(q) {
    let a = 0;
    for (let i = 0; i < q.length; i += 1) { const p = q[i]; const n = q[(i + 1) % q.length]; a += p.x * n.y - n.x * p.y; }
    return Math.abs(a) / 2;
  }

  // Reduces a convex hull to 4 corners by dropping, one at a time, the vertex
  // whose removal loses the least area.
  function reduceToQuad(hullPts) {
    const v = hullPts.slice();
    if (v.length < 4) return null;
    const loss = (i) => Math.abs(cross(v[(i - 1 + v.length) % v.length], v[i], v[(i + 1) % v.length])) / 2;
    while (v.length > 4) {
      let best = 0; let bestLoss = Infinity;
      for (let i = 0; i < v.length; i += 1) { const l = loss(i); if (l < bestLoss) { bestLoss = l; best = i; } }
      v.splice(best, 1);
    }
    return v;
  }

  // Total-least-squares line through points: { cx, cy, dx, dy }.
  function fitLine(pts) {
    let cx = 0; let cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    cx /= pts.length; cy /= pts.length;
    let sxx = 0; let sxy = 0; let syy = 0;
    for (const p of pts) { const dx = p.x - cx; const dy = p.y - cy; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { cx, cy, dx: Math.cos(ang), dy: Math.sin(ang) };
  }

  function intersect(a, b) {
    const den = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((b.cx - a.cx) * b.dy - (b.cy - a.cy) * b.dx) / den;
    return { x: a.cx + t * a.dx, y: a.cy + t * a.dy };
  }

  // Refines a rough quad: fits a line to the boundary samples along the
  // middle of each side and intersects neighbouring lines. This puts the
  // corners where the straight edges meet, so rounded card corners do not
  // pull them inwards.
  function refineQuad(quad, samples) {
    const diag = Math.hypot(quad[2].x - quad[0].x, quad[2].y - quad[0].y);
    const tol = Math.max(1.5, diag * 0.012);
    const lines = quad.map((a, i) => {
      const b = quad[(i + 1) % 4];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / len; const uy = (b.y - a.y) / len;
      const near = samples.filter((p) => {
        const t = (p.x - a.x) * ux + (p.y - a.y) * uy;
        const d = Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux);
        return t > len * 0.15 && t < len * 0.85 && d < tol;
      });
      return near.length >= 8 ? fitLine(near) : { cx: a.x, cy: a.y, dx: ux, dy: uy };
    });
    const out = lines.map((l, i) => intersect(lines[(i + 3) % 4], l));
    if (out.some((p) => !p)) return quad;
    // A refined corner far from the rough one means a bad fit: keep the rough quad.
    if (out.some((p, i) => Math.hypot(p.x - quad[i].x, p.y - quad[i].y) > diag * 0.08)) return quad;
    return out;
  }

  // Share of a segment's middle 80 % that lies on edge pixels.
  function coverage(edges, a, b) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const mask = edges.oriented ? sideMask(Math.atan2(b.y - a.y, b.x - a.x)) : 1;
    const n = Math.max(8, Math.round(len * 0.8));
    let hit = 0; let seen = 0;
    for (let k = 0; k < n; k += 1) {
      const t = 0.1 + (0.8 * k) / (n - 1);
      const x = Math.round(a.x + t * (b.x - a.x)); const y = Math.round(a.y + t * (b.y - a.y));
      if (x < 0 || y < 0 || x >= edges.w || y >= edges.h) continue;
      seen += 1;
      if (edges.data[y * edges.w + x] & mask) hit += 1;
    }
    return seen ? hit / n : 0;
  }

  // Moves and turns each side of the quad to the nearby straight line with the
  // most edge pixels: offsets up to `reach` pixels along the normal, angles up
  // to ±6° around the side's midpoint. Then intersects the new sides. Returns
  // the new quad and the coverage of each side.
  function snapQuad(quad, edges, reach) {
    const angles = [];
    for (let a = -6; a <= 6; a += 1) angles.push((a * Math.PI) / 180);
    const sides = quad.map((a, i) => {
      const b = quad[(i + 1) % 4];
      const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
      const half = Math.hypot(b.x - a.x, b.y - a.y) / 2 || 1;
      const base = Math.atan2(b.y - a.y, b.x - a.x);
      let best = { cov: -1, cost: Infinity };
      // Coarse pass every 2 px, then a fine pass around the winner.
      const tryLine = (ang, d) => {
        const ux = Math.cos(base + ang); const uy = Math.sin(base + ang);
        const cx = mx - uy * d; const cy = my + ux * d;
        const cov = coverage(edges, { x: cx - ux * half, y: cy - uy * half }, { x: cx + ux * half, y: cy + uy * half });
        const cost = Math.abs(d) + Math.abs(ang) * half;
        if (cov > best.cov + 1e-9 || (Math.abs(cov - best.cov) < 1e-9 && cost < best.cost)) best = { cov, cost, ang, d, line: { cx, cy, dx: ux, dy: uy } };
      };
      for (const ang of angles) for (let d = -reach; d <= reach; d += 2) tryLine(ang, d);
      const { ang: a0, d: d0 } = best;
      for (let da = -0.75; da <= 0.75; da += 0.25) for (let dd = -2; dd <= 2; dd += 1) tryLine(a0 + (da * Math.PI) / 180, d0 + dd);
      return best;
    });
    const q = sides.map((s, i) => intersect(sides[(i + 3) % 4].line, s.line));
    if (q.some((p) => !p)) return { quad, covs: [0, 0, 0, 0] };
    return { quad: q, covs: sides.map((s) => s.cov) };
  }

  // ---------- straight lines ----------
  // Hough transform where each edge pixel votes only for lines close to
  // perpendicular to its gradient. Returns up to `max` lines as
  // { theta, rho, votes } (x cos θ + y sin θ = ρ), strongest first.
  function houghLines(edges, max, minVotes) {
    const { w, h, data, ang } = edges;
    const T = 180;
    const diag = Math.ceil(Math.hypot(w, h));
    const R = 2 * diag + 1;
    const acc = new Uint16Array(T * R);
    const cos = new Float32Array(T); const sin = new Float32Array(T);
    for (let t = 0; t < T; t += 1) { cos[t] = Math.cos((t * Math.PI) / T); sin[t] = Math.sin((t * Math.PI) / T); }
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (!data[i]) continue;
        let g = Math.round((ang[i] * 180) / Math.PI);
        g = ((g % 180) + 180) % 180;
        for (let dt = -6; dt <= 6; dt += 1) {
          const t = (g + dt + T) % T;
          const r = Math.round(x * cos[t] + y * sin[t]) + diag;
          acc[t * R + r] += 1;
        }
      }
    }
    const peaks = [];
    for (let t = 0; t < T; t += 1) {
      for (let r = 0; r < R; r += 1) {
        const v = acc[t * R + r];
        if (v < minVotes) continue;
        let isMax = true;
        for (let dt = -3; dt <= 3 && isMax; dt += 1) {
          const tt = (t + dt + T) % T;
          // Wrapping θ past 180° flips the sign of ρ.
          const flip = (t + dt < 0 || t + dt >= T);
          for (let dr = -6; dr <= 6; dr += 1) {
            if (!dt && !dr) continue;
            const rr = flip ? 2 * diag - (r + dr) : r + dr;
            if (rr < 0 || rr >= R) continue;
            const u = acc[tt * R + rr];
            if (u > v || (u === v && (dt < 0 || (dt === 0 && dr < 0)))) { isMax = false; break; }
          }
        }
        if (isMax) peaks.push({ theta: (t * Math.PI) / T, rho: r - diag, votes: v });
      }
    }
    peaks.sort((a, b) => b.votes - a.votes);
    return peaks.slice(0, max);
  }

  // Intersection of two lines in normal form.
  function meet(a, b) {
    const den = Math.cos(a.theta) * Math.sin(b.theta) - Math.sin(a.theta) * Math.cos(b.theta);
    if (Math.abs(den) < 1e-6) return null;
    return {
      x: (a.rho * Math.sin(b.theta) - b.rho * Math.sin(a.theta)) / den,
      y: (b.rho * Math.cos(a.theta) - a.rho * Math.cos(b.theta)) / den,
    };
  }

  // Quads made of two pairs of near-parallel lines that cross at a wide
  // angle. Corners in drawing order.
  function lineQuads(lines, w, h) {
    const angDiff = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
    const pairs = [];
    for (let i = 0; i < lines.length; i += 1) {
      for (let j = i + 1; j < lines.length; j += 1) {
        const a = lines[i]; const b = lines[j];
        if (angDiff(a.theta, b.theta) > (15 * Math.PI) / 180) continue;
        // Distance between the two lines at the image centre.
        const c = { x: w / 2, y: h / 2 };
        const da = c.x * Math.cos(a.theta) + c.y * Math.sin(a.theta) - a.rho;
        const db = c.x * Math.cos(b.theta) + c.y * Math.sin(b.theta) - b.rho;
        const sameSign = Math.cos(a.theta - b.theta) > 0 ? 1 : -1;
        if (Math.abs(da - sameSign * db) < 0.12 * Math.min(w, h)) continue;
        pairs.push([a, b, (a.theta + (sameSign > 0 ? b.theta : b.theta + Math.PI)) / 2]);
      }
    }
    const out = [];
    for (let i = 0; i < pairs.length; i += 1) {
      for (let j = i + 1; j < pairs.length; j += 1) {
        const [a1, a2, ta] = pairs[i]; const [b1, b2, tb] = pairs[j];
        const cross = angDiff(ta, tb);
        if (cross < (55 * Math.PI) / 180) continue;
        const q = [meet(a1, b1), meet(b1, a2), meet(a2, b2), meet(b2, a1)];
        if (q.some((p) => !p || p.x < -0.05 * w || p.y < -0.05 * h || p.x > 1.05 * w || p.y > 1.05 * h)) continue;
        out.push(q);
      }
    }
    return out;
  }

  // ---------- perspective ----------
  // Solves A x = b (n x n) by Gaussian elimination with partial pivoting.
  function solve(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c += 1) {
      let p = c;
      for (let r = c + 1; r < n; r += 1) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r += 1) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k += 1) M[r][k] -= f * M[c][k];
      }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r -= 1) {
      let s = M[r][n];
      for (let k = r + 1; k < n; k += 1) s -= M[r][k] * x[k];
      x[r] = s / M[r][r];
    }
    return x;
  }

  // 3x3 matrix (row-major array of 9) mapping the 4 `from` points onto `to`.
  function perspective(from, to) {
    const A = []; const b = [];
    for (let i = 0; i < 4; i += 1) {
      const { x, y } = from[i]; const { x: u, y: v } = to[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    return [...solve(A, b), 1];
  }

  function apply(M, x, y) {
    const d = M[6] * x + M[7] * y + M[8];
    return { x: (M[0] * x + M[1] * y + M[2]) / d, y: (M[3] * x + M[4] * y + M[5]) / d };
  }

  // Warps `src` into a new w x h RGBA image. `dstToSrc` maps output pixels to
  // source pixels. Pixels that fall outside the source are transparent.
  function warp(src, dstToSrc, w, h, into, poly) {
    const out = into || { w, h, data: new Uint8ClampedArray(w * h * 4) };
    const s = src.data; const o = out.data; const M = dstToSrc;
    let x0 = 0; let y0 = 0; let x1 = w - 1; let y1 = h - 1;
    if (poly) {
      x0 = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.x)))); x1 = Math.min(w - 1, Math.ceil(Math.max(...poly.map((p) => p.x))));
      y0 = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.y)))); y1 = Math.min(h - 1, Math.ceil(Math.max(...poly.map((p) => p.y))));
    }
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const d = M[6] * x + M[7] * y + M[8];
        const sx = (M[0] * x + M[1] * y + M[2]) / d;
        const sy = (M[3] * x + M[4] * y + M[5]) / d;
        if (sx < 0 || sy < 0 || sx > src.w - 1 || sy > src.h - 1) continue;
        const ix = Math.min(src.w - 2, Math.floor(sx)); const iy = Math.min(src.h - 2, Math.floor(sy));
        const fx = sx - ix; const fy = sy - iy;
        const i00 = (iy * src.w + ix) * 4; const i10 = i00 + 4; const i01 = i00 + src.w * 4; const i11 = i01 + 4;
        const j = (y * w + x) * 4;
        for (let c = 0; c < 4; c += 1) {
          o[j + c] = (s[i00 + c] * (1 - fx) + s[i10 + c] * fx) * (1 - fy) + (s[i01 + c] * (1 - fx) + s[i11 + c] * fx) * fy;
        }
      }
    }
    return out;
  }

  // Mean value and mean |Laplacian| of a gray rectangle.
  function bandStats(gray, x, y, w, h) {
    const { w: W, data: g } = gray;
    let sum = 0; let lap = 0; let n = 0;
    for (let yy = Math.max(1, y); yy < Math.min(gray.h - 1, y + h); yy += 1) {
      for (let xx = Math.max(1, x); xx < Math.min(W - 1, x + w); xx += 1) {
        const i = yy * W + xx;
        sum += g[i];
        lap += Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W]);
        n += 1;
      }
    }
    return { mean: sum / (n || 1), edges: lap / (n || 1) };
  }

  return { fromImage, toCanvas, grayScaled, toGray, blur, G5, G3, canny, orientedEdges, houghLines, lineQuads, coverage, otsu, close, dilate, invert, snapQuad, regions, hull, polyArea, reduceToQuad, refineQuad, perspective, apply, warp, bandStats };
})();
