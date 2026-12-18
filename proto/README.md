# Auto-redact prototype (DNI 3.0)

A local experiment. It finds the card in the photo, undoes the perspective, and
covers the fields a profile asks for with a fixed template. There is no OCR.
It is **not** deployed, the main build ignores it, and nothing on the real page
links to it.

All image work is plain JavaScript (`vision.js`, about 550 lines): no
OpenCV, no WebAssembly, no `eval`. It runs under the same CSP as the real page,
minus `'wasm-unsafe-eval'`, which it doesn't need.

## Run it

```bash
node proto/build.mjs                       # proto/dist/index.html (about 50 kB)
ROOT=proto/dist/ PORT=8791 node test/serve.mjs
```

Then open http://localhost:8791/. `proto/run.mjs` drives the same page in
headless Chromium. It saves both canvases and can run the synthetic test:

```bash
node proto/run.mjs photo.jpg out/ --side back --quad x1,y1,x2,y2,x3,y3,x4,y4 --synth 70
```

`--quad` gives the card corners by hand. The synthetic test reuses that card.
`--shot 2,4` saves those synthetic scenes with the true outline (white) and
the detected one (green).

The prototype decodes only what the browser decodes. It has no HEIC support,
unlike the real page.

## How it works

1. **Edges.** Gray copy at most 1000 px wide, Gaussian blur, Canny (L1
   gradient), and the direction of each edge's gradient.
2. **Candidates, two ways.**
   - *Regions:* 8-connected regions of closed Canny maps and of an Otsu
     threshold, and of their inverses. Each region becomes a convex hull,
     then 4 corners, then lines fitted to its boundary.
   - *Lines:* a Hough transform where each edge pixel votes only for lines
     perpendicular to its gradient. The 30 strongest lines are paired into
     near-parallel couples, and two couples that cross at a wide angle make
     a quad.
3. **Snap and check.** Each side moves (±offset, ±6°) to the nearby line
   with the most edge pixels whose gradient crosses that side. Texture
   inside the card has edges in every direction, so it doesn't count. Three
   sides must be at least 55 % covered, and the fourth at least 20 %, which
   allows for glare. The shape must have the card's aspect ratio (85.6 ×
   53.98 mm, within ±25 %).
4. **Pick.** Score = area × ratio fit × edge support². The biggest
   well-supported card wins.
5. **Way up.** Front: the dark portrait is on the left. Back: the gold chip
   is left of centre, and the mirrored spot is plain background.
6. **Template.** Field boxes (`LAYOUT` in `proto.js`) are fractions of the
   card, measured on the Policía's DNI 3.0 specimen after rectifying it. They
   are projected back onto the photo with a small margin.

## Results (2026-12-18)

### CSP and weight

| | OpenCV.js 4.12.0 (first version) | Plain JS (now) |
|---|---|---|
| Runs under the page's CSP | no, needs `'unsafe-eval'` | yes, without even `'wasm-unsafe-eval'` |
| Added to the page | 10.9 MB | about 50 kB (not minified) |
| Detection time, Chromium, M-series Mac | 35–70 ms | 250–380 ms median, up to about 1 s on tiles |
| Network requests | none | none |

The time is spent mostly in the Hough step and the side snapping. Both could
be made faster (fewer angles, a Web Worker) if this goes further.

### Accuracy (synthetic scenes)

The rectified specimen is pasted into random scenes: 45–80 % of the width,
random rotation, ±6 % perspective, noise. 70 scenes per side. "OK" means every
corner is within 2 % of the card diagonal.

| Background | Front OK | Back OK | Notes |
|---|---|---|---|
| plain | 10/10 | 10/10 | |
| dark | 10/10 | 10/10 | |
| light | 5/10 | 0/10 | the back is as pale as the table |
| wood stripes | 7/10 | 10/10 | |
| tiles / grid | 1/10 | 2/10 | the grid forms real rectangles with the card's shape |
| glare spot | 10/10 | 10/10 | |
| portrait (turned 90°) | 10/10 | 10/10 | |
| **total** | **53/70** | **52/70** | |

With OpenCV the same test gave 34/70 and 33/70. That run had a generator bug
that sometimes put portrait cards partly outside the image, so its portrait
row is not comparable. The rest is.

The way-up check was right in 104 of 105 correct detections. The corner error
of correct detections is 0.2–1.2 % of the diagonal (median).

### The weak point: confident wrong answers

On tiles, pale-on-pale backs and some stripes, the detector picks a wrong
quad, and it is just as sure of it as of a right one. Edge support does not
tell them apart: wrong picks reach 0.98, the same as right ones. So the page
can't warn by itself. A real version must:

- always show the detected outline and the proposed boxes before saving;
- let the user drag the four corners;
- fall back to manual boxes when no card is found.

### Template

Measured on the specimen, both sides (`LAYOUT` in `proto.js`). The boxes still
need one check on a real card photographed with a phone. The engraved window
on the back can't be read on the specimen. It is probably the support number
again, so the stricter profiles cover it.

## Not done

- Tests on real phone photos (only the specimen and synthetic scenes so far).
- Older DNI models (2.0), and 4.0 if its layout differs.
- Draggable corners, and the move into the real page.
