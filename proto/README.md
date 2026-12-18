# Auto-redact prototype (DNI 2.0, 3.0 and 4.0)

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
   - *Regions:* 8-connected regions of two closed Canny maps (low and high
     thresholds). Each region becomes a convex hull, then 4 corners, then
     lines fitted to its boundary. An Otsu threshold and the inverse of
     every map were dropped: on 140 synthetic scenes they never found a
     card that the rest missed.
   - *Lines:* a Hough transform where each edge pixel votes only for lines
     perpendicular to its gradient. The 30 strongest lines are paired into
     near-parallel couples, and two couples that cross at a wide angle make
     a quad. Only the 12 best quads (same score as the final ranking,
     near-duplicates merged) go on to the costly snapping step.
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
6. **Manual corners.** The four corners are handles. Drag them with a mouse
   or a finger when the outline is wrong. The filled handle is the card's
   top-left corner. When no card is found, a card-shaped outline appears in
   the middle of the photo, ready to drag. "Esquinas a mano" brings that
   outline back at any time, and "Detectar otra vez" runs detection again.
   While a corner is dragged, a magnifier shows the photo around it, 3×
   larger, with the two sides that meet there and a crosshair on the exact
   point. It sits above the finger, or below it near the top edge, so the
   finger never hides the spot. It shows the raw photo, without the black
   boxes, so the card's edge stays visible.
   The corners also move from the keyboard. Tab to the photo (it gets a
   yellow outline), pick a corner with 1–4 or N, and move it with the arrow
   keys: one screen pixel per press, ten with Shift. Escape lets go. The
   magnifier shows while a corner is picked. A hidden live region reads out
   the corner's name and position for screen readers.
7. **Template.** Each model (DNIe 2.0, 3.0, 4.0) has its own field boxes
   (`LAYOUTS` in `proto.js`), as fractions of the card, projected back onto
   the photo with a small margin. Profiles list fields by name, so one list
   works for every model; a field a model doesn't have (the CAN on 2.0) is
   skipped.
8. **Model and side.** The "Modelo" and "Cara" menus start on
   "Automático". For each model and side, the page lays that layout's text
   boxes (not the photo) on the straightened card, as it lies and turned
   180°, and measures the edges inside each box against the card's average.
   The fit is the weakest box plus the median box: the right layout puts
   every box on printed text, a wrong one leaves some on plain background.
   The MRZ counts as six strips side by side, because it has letters all the
   way across, while one big box would also fit a front's busy lower half.
   The best pair wins, and the menus show it, for example "Automático (DNI
   4.0)" and "Automático (reverso)". If the two best fits are less than 0.15
   apart, a question mark and a note ask the user to check. Blown-out glare
   is left out of the means, and a box that is almost all glare counts as
   neutral. It takes 10–50 ms. The choice is made again whenever the
   corners are moved by hand. Setting a menu by hand overrides it, and the
   other menu, if still on "Automático", is then chosen within that limit.

## Results (2026-12-18)

### CSP and weight

| | OpenCV.js 4.12.0 (first version) | Plain JS (now) |
|---|---|---|
| Runs under the page's CSP | no, needs `'unsafe-eval'` | yes, without even `'wasm-unsafe-eval'` |
| Added to the page | 10.9 MB | about 50 kB (not minified) |
| Detection time, Chromium, M-series Mac | 35–70 ms | about 140 ms median, under 0.2 s worst case |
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
| light | 6/10 | 0/10 | the back is as pale as the table |
| wood stripes | 7/10 | 9/10 | |
| tiles / grid | 1/10 | 2/10 | the grid forms real rectangles with the card's shape |
| glare spot | 10/10 | 10/10 | |
| portrait (turned 90°) | 10/10 | 10/10 | |
| **total** | **54/70** | **51/70** | |

With OpenCV the same test gave 34/70 and 33/70. That run had a generator bug
that sometimes put portrait cards partly outside the image, so its portrait
row is not comparable. The rest is.

The way-up check was right in 104 of 105 correct detections.

### Trimming the detector

The first plain-JS detector tried 9 candidate sources per photo and snapped
every line quad it built. Profiling 140 synthetic scenes showed:

- Building the edge maps took 28–35 % of the time, the region passes
  22–27 %, and snapping line quads 25–40 % (about 300 snaps per photo on
  busy backgrounds).
- The inverse of every map never produced a correct outline. The Otsu map
  and the mid-threshold region map never produced one that the others
  missed. Lines plus two region maps cover exactly what all nine covered.
- In 12 scenes a correct outline was among the candidates but ranked
  second.

What changed, and what it did:

| Version | Front OK | Back OK | Median | Worst case |
|---|---|---|---|---|
| Before | 53 | 52 | 365 / 241 ms | 910 / 1064 ms |
| Two region maps + lines | 53 | 52 | 264 / 143 ms | 804 / 996 ms |
| + only the 12 best line quads are snapped | 53 | 52 | 148 / 140 ms | 176 / 173 ms |
| + review fixes (see below) | 54 | 51 | 145 / 137 ms | 173 / 179 ms |

A review by Codex pointed out that the shortlist's rough score left out the
shape penalty that the final ranking uses, and that near-duplicates could
fill several of the 12 slots. Both are fixed. The front gained a light
scene and the back lost a wood scene. Shortlists of 16 and 24 give the same
result, so the loss isn't the cutoff. Most likely the merge now keeps a
slightly worse twin of the right quad.

Tried and dropped:

- Working at 700 px instead of 1000 px: faster, but it lost 1–2 scenes per
  side.
- Choosing between outlines with the layout fit (the model-detection
  score), to fix the 12 ranking misses: much worse (26–45 correct per side).
- Orientation from the layout fit instead of the per-model rules: 102 of
  105 against 104, and not checked on 2.0 or 4.0. The rules stay.

Detection now runs in under 0.2 s, so a Web Worker is not needed for speed. The corner error
of correct detections is 0.2–1.2 % of the diagonal (median).

### The weak point: confident wrong answers

On tiles, pale-on-pale backs and some stripes, the detector picks a wrong
quad, and it is just as sure of it as of a right one. Edge support does not
tell them apart: wrong picks reach 0.98, the same as right ones. So the page
can't warn by itself. A real version must always show the detected outline
and the proposed boxes before saving, and let the user fix the corners. The
prototype now does the second part.

### Manual corners (tested in headless Chromium)

- The specimen's front is a case the detector gets wrong (the callout lines
  in the official image join both cards). Dragging the four handles with the
  mouse to the hand-measured corners put every corner within 0 px of its
  target, and the rectified card lines up with the template.
- A touch drag (CDP touch events, `hasTouch`) moves only the touched corner,
  by the expected amount, without scrolling the page.
- A click away from the handles changes nothing. A corner dragged past the
  photo's edge stops at the edge.
- The magnifier, captured mid-drag: above the bottom-left corner with the
  mouse held, below the top-right corner with a finger held (no room above),
  and gone after release.
- A photo with no card gets the default outline and the note "no card found:
  drag the four corners onto the card".

Two bugs turned up and are fixed:

- The readout above the photo grew by one line when the "adjusted by hand"
  note appeared, so the photo moved under the pointer mid-drag. The readout
  is now below the images.
- The canvas's rounded corners swallowed a press right on the photo's
  corner, where a failed detection often leaves a handle. The pointer
  events now go to the figure around the canvas.

### Keyboard (tested in headless Chromium)

- Tab from the last control lands on the photo, and corner 1 is picked.
- "3", then Right ×5 and Shift+Up ×2, moved only the bottom-right corner.
  It moved up by exactly 20 screen pixels. It moved right by a little less
  than 5, because the corner hit the photo's edge and stopped there.
- The live region named the corner and its position, the magnifier showed,
  N moved to the next corner, and Escape cleared the pick. Tab then leaves
  the photo. No page scroll, no console errors.

### Model and side detection

Fits on the official images (hand corners): the right pair, the best wrong
model on the same side, and the best layout of the other side.

| Source | Right | Wrong model | Other side |
|---|---|---|---|
| 3.0 specimen, front | 2.65 | 1.69 | 1.73 |
| 3.0 specimen, back | 2.66 | 2.43 | 1.99 |
| 4.0 official image, front | 2.30 | 1.80 | below 1.58 |
| 4.0 official image, back | 3.06 | 2.71 | 2.17 |
| 2.0 official drawing, front | 2.34 | 1.46 | 1.72 |
| 2.0 official drawing, back | 2.13 | 1.84 | 1.52 |

The side is never close: at least 0.6 between the right side and the other
one. Before the MRZ was split into strips, the 2.0 front was only 0.08
ahead of the 2.0 back layout.

On the synthetic scenes (3.0 cards only, 70 per side), counting only those
where the outline was right:

| Side | Right | Right, flagged unsure | Wrong, flagged unsure | Wrong, not flagged |
|---|---|---|---|---|
| Front | 50 | 0 | 3 | 0 |
| Back | 46 | 4 | 2 | 0 |

The side was right in all 105. The wrong picks are all the model, and all
come from glare scenes. A large white spot hides the fields in the middle
of the card, so the evidence really is thin there. Two earlier versions were
worse. Leaving glare boxes out entirely made the model with the fewest
visible boxes win, sometimes with a large margin. Without any glare
handling, 3 of 52 backs were called 2.0 with margins of 0.24–0.39, so they
would not have been flagged.

The back of 3.0 has the thinnest model margin (0.23 on the specimen),
because 3.0 and 4.0 backs share most of their layout.

### First real photos: one 3.0 card, both sides

Two phone photos of a real DNI 3.0 (HEIC, about 2800x1600), tested locally
in headless Chromium. The script printed numbers only, and no one looked at
the images. Temporary copies were deleted afterwards, and the page made no
request beyond its own origin and `blob:` URLs.

| Photo | Outline ratio (card 1.586) | Edge support | Detection | Model and side |
|---|---|---|---|---|
| Front | 1.590 | 0.97 | 179 ms | DNI 3.0, front: 2.79, next 2.0 front 1.99 |
| Back | 1.591 | 1.00 | 145 ms | was **DNI 4.0**, back: 3.04, next 3.0 back 2.63 |

The back was called 4.0 with a margin of 0.41, so it was not flagged. The
boxes show why: the 3.0 template's birthplace box is almost twice as wide
as the 4.0 one (0.39 against 0.22 of the card), and on a real card the
text is shorter than on the specimen, so the box is half empty. The real
MRZ also sits a little higher than on the specimen. That wrong pick
mattered: the 4.0 MRZ box ends at 91.5 % of the height and the 3.0 MRZ
reaches 96 %, and the 4.0 equipment-number box is shorter too.

So on "Automático" a 3.0 or 4.0 back is no longer split into two models. It
shows as "DNI 3.0/4.0, reverso", and every field gets a box that covers
both templates. On this photo the next candidate is then 1.0 behind (2.0
front, 2.04), and with the hotel profile the bottom of the MRZ and both
ends of the vertical number are black. A model picked by hand still uses its
own template.

Not checked: whether the outlines sit exactly on the card's edges. That
needs someone to look at the photo.

### Templates

Each model was measured on an image the Policía publishes on
dnielectronico.es. Nothing was downloaded; the measuring was done in the
browser.

| Model | Source | How good |
|---|---|---|
| 3.0 (2015–2021) | Specimen photo, rectified | Good, checked on the specimen |
| 4.0 (2021–) | `Imagen_DNI_4.0.JPG`, both sides flat | Good, boxes drawn back on the image line up |
| DNIe / 2.0 (2006–2015) | `dnie_descrip.jpg`, a drawing in strong perspective | Rough: the drawing is not a true perspective, so boxes are a few % off and kept wide |

The 2.0 layout is different from the others: the photo is on the right, the
chip on the front, and there is no CAN. The back has the personal data at the
top left, the issuing office at the top right, and the machine-readable zone
at the bottom. PRADO (the EU's document register) has a 2.0 entry but sits
behind a bot check, so it wasn't used.

Orientation (a positive score means upright; the card turned 180° should
give the same number, negative):

| Model | Front | Back | Rule |
|---|---|---|---|
| 3.0 | +80 / −80 | +59 / −59 | photo darker on the left; chip on the back's left |
| 4.0 | +75 / −75 | +76 / −76 | same rules as 3.0 |
| 2.0 | +39 / −39 | +19 / −19 | text and chip edges on the left of the front; MRZ edges at the bottom of the back |

The 4.0 and 2.0 numbers come from the official images, not from photos. On
2.0, brightness can't be used for the front: the drawing's photo is white
line art and a real one is grey, so the two would point opposite ways.

The boxes still need one check on a real card of each model photographed
with a phone. The engraved window
on the back can't be read on the specimen. It is probably the support number
again, so the stricter profiles cover it.

## Not done

- Tests on real phone photos (only the specimen and synthetic scenes so far).
- A real 2.0 card, to correct its rough boxes and check its orientation rule.
- Model detection on real photos of 2.0 and 4.0 cards, and on 3.0 photos
  other than the specimen.
- The move into the real page.
