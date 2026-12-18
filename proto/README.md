# Auto-redact prototype (DNI 3.0)

A local experiment: find the card in the photo with OpenCV.js, undo the
perspective, and cover the fields a profile asks for, using a fixed template.
No OCR. It is **not** deployed, the main build ignores it, and it is not
linked from the real page.

## Run it

```bash
proto/vendor/fetch.sh                      # official OpenCV.js 4.12.0, SHA-256 checked
PROTO_UNSAFE_EVAL=1 node proto/build.mjs   # proto/dist/index.html (10.9 MB)
ROOT=proto/dist/ PORT=8791 node test/serve.mjs
```

Then open http://localhost:8791/. `proto/run.mjs` drives the same page in
headless Chromium. It saves both canvases and can run the synthetic test:

```bash
node proto/run.mjs photo.jpg out/ --side back --synth 70
```

## How it works

1. **Detection.** Canny and Otsu edge maps, morphological close, outer
   contours, then a 4-point polygon (or `minAreaRect` as a fallback). A
   candidate must have a card-like aspect ratio (85.6 × 53.98 mm) and fill its
   own polygon. A candidate that touches three corners of the image is the
   photo's frame, not a card, so it is dropped.
2. **Perspective.** A homography maps the card to a flat 856 × 540 image.
3. **Way up.** Front: the dark portrait is on the left. Back: the gold chip
   is left of centre, and the mirrored spot is plain background.
4. **Template.** The field boxes (`LAYOUT` in `proto.js`) are fractions of
   the card. They were measured on the Policía's DNI 3.0 specimen after
   rectifying it. They are projected back onto the photo with a small margin.

## Results (2026-12-18)

### CSP: the official build needs `unsafe-eval`

The official `opencv.js` (embind) builds functions with `new Function` while
it starts. Under the real page's CSP (`script-src` hashes plus
`'wasm-unsafe-eval'`) it fails with `EvalError`. So this local build adds
`'unsafe-eval'`, and the page shows a warning that says so.

The real page must not ship `'unsafe-eval'`. Two ways out:

- A custom OpenCV.js build without dynamic code (Emscripten
  `-sDYNAMIC_EXECUTION=0`) and with only `core` and `imgproc`. It should also
  be much smaller. Not tried yet.
- No OpenCV: the steps above (edges, contours, polygon, homography) are a few
  hundred lines of plain JS.

The official build also has an init bug with a wrapper script. Its module has
a `then()` that hands back the module itself, so `await cv` never ends and the
tab freezes. `loadCv()` waits for `onRuntimeInitialized` and removes `then`.

### Weight and speed

- OpenCV.js 4.12.0 is 10.9 MB inline (the WASM is base64 inside the JS). The
  real page is about 2 MB today.
- The runtime is ready about 35 ms after its script runs (Chromium, M-series
  Mac). Most of the cost is downloading and parsing 10.9 MB.
- Detection takes about 35–70 ms per photo.
- The page made no network request besides itself.

### Accuracy (synthetic scenes)

The rectified specimen is pasted into random scenes: 45–80 % of the width,
random rotation, ±6 % perspective and noise. 70 scenes per side. "OK" means
every corner lands within 2 % of the card diagonal.

| Background | Front OK | Back OK | Notes |
|---|---|---|---|
| plain | 8/10 | 8/10 | |
| dark | 10/10 | 10/10 | |
| light | 10/10 | 0/10 | the back is pale too, so it has almost no edge |
| wood stripes | 0/10 | 5/10 | often picks a box inside the card |
| tiles / grid | 0/10 | 0/10 | |
| glare spot | 0/10 | 4/10 | |
| portrait (turned 90°) | 6/10 | 6/10 | |

When the card was found, the way-up check was right every time (front
scores about ±80, back about ±59 on the specimen).

The weak point is a **wrong card**. On busy backgrounds the detector can lock
onto an inner box of the card (about 16 % of its area, same aspect ratio) and
report it with confidence. A tool that covers data cannot trust that
silently. Any real version must:

- always show the detected outline and the proposed boxes before saving;
- let the user drag the four corners when the outline is wrong;
- fall back to manual boxes when no card is found.

### Template

Measured on the specimen (front and back), `LAYOUT` in `proto.js`. One real
card from a phone is still needed to confirm the boxes. The engraved window on
the back is unreadable on the specimen; it is probably the support number
again, so the stricter profiles cover it.

## Not done

- Testing on real phone photos (only the specimen and synthetic scenes).
- Older DNI models (2.0, 4.0 if it differs).
- The custom OpenCV build, or the plain-JS version.
