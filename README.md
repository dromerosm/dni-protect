# dni-protect

[![test](https://github.com/dromerosm/dni-protect/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/dromerosm/dni-protect/actions/workflows/test.yml)
[![production](https://github.com/dromerosm/dni-protect/actions/workflows/prod-check.yml/badge.svg)](https://github.com/dromerosm/dni-protect/actions/workflows/prod-check.yml)
[![codeql](https://github.com/dromerosm/dni-protect/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/dromerosm/dni-protect/actions/workflows/codeql.yml)
[![network requests: 0](https://img.shields.io/badge/network_requests-0-brightgreen)](#how-to-audit-it)
[![cookies: none](https://img.shields.io/badge/cookies-none-brightgreen)](#how-to-audit-it)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A small web page that prepares a copy of a Spanish ID card (DNI) before you send it to someone. It finds the card in the photo and straightens it by its four corners, turns it grayscale, blacks out the numbers the recipient does not need (you check and adjust every box), and covers the whole image with a watermark that says who the copy is for and why. The default text is "SOLO PARA VALIDACIÓN", followed by the recipient and the date, and every part of it can be edited.

First you pick who the copy is for. Each profile sets the colour and the watermark, and lists what to cover and what to leave visible:

| Profile | Colour | Watermark | Cover | Why |
|---|---|---|---|---|
| Bank or regulated firm | colour | light, "SOLO PARA IDENTIFICACIÓN" | the CAN only | Anti-money-laundering law: they must check your identity with your ID card ([Ley 10/2010, art. 3.2](https://www.boe.es/buscar/act.php?id=BOE-A-2010-6737#a3); [RD 304/2014, art. 6.1.a](https://www.boe.es/buscar/act.php?id=BOE-A-2014-4742#a6)) and keep a copy for ten years, stored so the data can be read correctly ([Ley 10/2010, art. 25](https://www.boe.es/buscar/act.php?id=BOE-A-2010-6737#a25); [RD 304/2014, art. 28.2](https://www.boe.es/buscar/act.php?id=BOE-A-2014-4742#a28)). Covered or edited copies may be rejected. |
| Hotel or car rental | grayscale | "SOLO PARA REGISTRO DE VIAJEROS" | CAN, equipment number, machine-readable zone. For a car rental, also cover the support number by hand: on the DNI 3.0 and 4.0 it is printed twice on the front (with the other details, and laser-engraved at the top right). The automatic boxes do not cover it | [RD 933/2021, art. 5](https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#a5) requires a record of your details. Hotels must also record the ID support number ([annex I](https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#ai)); car rental firms do not ([annex II](https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#ai-2)). It does not require a copy of the ID. |
| Rental, job or other company | grayscale | "SOLO PARA VALIDACIÓN" | CAN, support and equipment numbers, machine-readable zone, address, place of birth | In general, no law requires them to keep a copy. The GDPR says data must be "adequate, relevant and limited to what is necessary" ([art. 5.1.c](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807)). |
| Custom (default) | grayscale | "SOLO PARA VALIDACIÓN" | your choice | |

Each profile links its sources in the page. RD 304/2014 art. 28.1 has new wording from RD 813/2026 that applies from 8 April 2028; the page cites art. 28.2, which applies today. This is general guidance, not legal advice. When the page finds the card, it places the profile's boxes for you on the DNI 2.0, 3.0 or 4.0 layout. They are ordinary boxes: check that each one sits on its field, move the corners if the outline is off, and add, undo or clear boxes as you like. If the card is not found, you mark its corners or draw the boxes on the whole photo, as before.

**The image never leaves your device.** All the work happens in your browser. The hosted copy and the downloadable copy are the same file.

Live at https://dni-protect.crafted4ai.com. The offline copy is at https://dni-protect.crafted4ai.com/proteger-dni.

## How to audit it

You can check this yourself, in eight ways:

1. **No server code.** The site is deployed as a Cloudflare Worker with static assets only. `wrangler.jsonc` has no `main`, so no code of ours runs on any request. Cloudflare serves the page (`index.html`, also at `/proteger-dni` as a download), its `_headers`, and three files for search engines and link previews (`robots.txt`, `sitemap.xml`, `og-image.png`). Nothing else.
2. **No network code in the page.** All our logic is in three files, joined into one script at build time: [`src/vision.js`](src/vision.js) (image arithmetic: edges, lines, perspective), [`src/card.js`](src/card.js) (finds the card and knows where each field is) and [`src/app.js`](src/app.js) (the page). None of them ever calls `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, WebRTC or any other API that can send data, submits a form or navigates with data in a URL.
3. **No third-party code.** The page runs only our own script. The npm packages in `package.json` are build and test tools (Wrangler, Playwright); none of them reaches the page, and the audit fails if a runtime dependency appears. The browser decodes JPG, PNG and WebP itself. iPhone HEIC photos are not accepted: reading them took a whole HEVC decoder (libheif compiled to WebAssembly, about 2 MB), by far the largest and riskiest part of the page, so it was removed after a security review in December 2026. Convert HEIC photos to JPG first.
4. **The browser blocks it too.** The page carries a Content-Security-Policy, both as a `<meta>` tag inside the HTML and as an HTTP header:
   - `default-src 'none'` and `connect-src 'none'`: the browser refuses every connection.
   - `form-action 'none'`: forms cannot submit.
   - `base-uri 'none'`: the base URL cannot be changed.
   - `script-src` and `style-src` are pinned to the SHA-256 hashes of the inline code, so no other script can run, not even one injected by a proxy. Nothing else is allowed: no `eval()`, no `new Function()`, no WebAssembly.

   The `<meta>` copy keeps the downloaded file just as locked down when it is opened from disk.

   The header adds `frame-ancestors 'none'`, which only works as a header. There is no CSP `sandbox`: it gives the page an opaque origin, downloads become `blob:null/...` URLs and browsers save them as "null". Cookies and browser storage stay unused because the code never touches them, and the audit checks that.
5. **The build checks itself.** `npm test` builds the page and runs [`test/audit.mjs`](test/audit.mjs). It fails if a network or storage API appears in our code, if the page loads any external resource, if the CSP differs in any way from the policy it builds on its own (in the `<meta>` tag and in the header), if a runtime dependency appears, or if a Worker script or binding is added. The browser tests in [`test/e2e`](test/e2e) then load the built page in Chromium, Firefox and WebKit, with the production headers. They fail if the page makes any request, stores anything, names a download wrong, leaves a covered area visible at any angle or after any change of picture, fails to find and cover the CAN of a made-up card, or writes metadata into a PDF or JPG. Coverage is checked in the downloaded JPG and in the images inside the PDF, not only in the editor. They also open the offline copy from disk, where no header applies, and check that it blocks every request on its own and refuses to work inside another page. [GitHub Actions](.github/workflows/test.yml) runs both on every pull request and every push to `main`, and prints the SHA-256 of the built page. A [daily workflow](.github/workflows/prod-check.yml) checks that production serves exactly the page built from `main`.
6. **The page shows it.** The top of the page shows how many network requests have happened since it loaded (it should stay at 0) and how many the CSP blocked. Further down, "How it works" explains the flow with two diagrams, and "Nothing is stored" lists what is kept where.
7. **Compare the download with the source.** The offline copy is served as a plain download (`application/octet-stream`), so no edge feature can change it. Its SHA-256 must match the one `npm run build` prints, and the one in the CI log for the commit that is deployed:

   ```bash
   curl -s https://dni-protect.crafted4ai.com/proteger-dni | shasum -a 256
   ```
8. **Check it yourself.** Open the browser developer tools, go to the Network tab, process an image and watch: there are no requests. You can also download the offline copy, turn off the network and use it.

The output is rebuilt from pixels: blacked-out areas cannot be recovered, and the EXIF and GPS data of the original photo are dropped. The PDF is written by a small built-in writer ([`makePdf` in `src/app.js`](src/app.js)) and holds only the images, with no metadata.

## What to cover

The page shows these hints. The choice is yours:

- The **CAN** (six digits, bottom right of the front). Anyone who has it can read the chip over NFC.
- The **support number** (front). It also appears in the first line of the machine-readable zone on the back.
- The **equipment number** (back).
- The **machine-readable zone** repeats the number, name and date of birth. Covering it may make the recipient reject the copy.

## Limits

- Input is JPG, PNG or WebP only, up to 40 MB and 50 megapixels. The page checks the first bytes of each file, whatever its name says. HEIC (iPhone) is not accepted. On a Mac, Preview > File > Export converts a photo. On the iPhone, choosing the photo from the page usually hands it over as JPG (not checked on a device yet); Settings > Camera > Formats > Most Compatible makes future photos JPG. PDFs are not read either, because that would need a PDF renderer such as pdf.js.
- The page weighs about 165 KB.
- Output is capped at 1600 px on the long side.
- Finding the card works on plain, dark, wood and glare backgrounds, but often fails on a light table or on tiles (see [Automatic boxes](#automatic-boxes)). Then you mark the corners by hand, or use the whole photo.
- The field positions come from the official images of each model, not from reading the text. A box can be a little off on a real card: the page asks you to check each one.
- On the whole photo, straightening fixes rotation only (up to 20° either way), not perspective. It looks for long straight lines (card edges, lines of text) with a projection profile on an 800 px copy, which takes about 20 ms. If it finds too few, it leaves the photo as it is. A slider adjusts it by hand. Turning the image crops the corners a little, so no white wedges appear (about 3% at 2°).

## Automatic boxes

When a photo is loaded, the page looks for the card and, if it finds it, shows it rectified by its four corners with the profile's boxes already placed. All of it is plain JavaScript in the page: no model is downloaded, no WebAssembly, no eval. It takes about 0.15 s for the search and 0.05 s for the model check on a recent laptop.

1. **Find the outline.** On a gray copy at most 1000 px wide, edges are found (Canny). Card candidates come two ways: regions of two closed edge maps, and quads built from the strongest straight lines. Each side is then snapped to the nearby line with the most edge pixels, and candidates must have the card's shape (85.6 x 53.98 mm) and edges on all four sides.
2. **Tell the model and side.** The card is rectified, and the text boxes of each layout (DNI 2.0, 3.0 and 4.0, front and back, measured on the Policía's official images) are laid on it. The right layout puts every box on printed text. The backs of the 3.0 and 4.0 are nearly the same, so a 3.0 or 4.0 back gets boxes that cover both layouts.
3. **Way up.** A per-model check (where the photo, the chip or the machine-readable zone is) turns the card 180° if needed.
4. **Only when it fits.** The outline is used on its own only when a layout fits it well (fit 1.95 or more). On 140 test scenes every right outline passed and 12 of 30 wrong ones were dropped. A wrong outline that passes shows as an odd crop: fix the corners or use the whole photo.

On 140 synthetic scenes (the 3.0 specimen pasted on seven kinds of background), the outline was right in 105: all plain, dark, glare and turned photos, 16 of 20 on wood, 6 of 20 on a light table and 3 of 20 on tiles. On two real phone photos of a 3.0 card (front and back), both outlines, models and sides were right. The whole development record is in pull request #9 and its `proto/README.md`.

## Develop

```bash
npm install
npm test             # build + privacy audit
npm run test:e2e     # browser tests in Chromium, Firefox and WebKit
npm run dev          # wrangler dev on http://localhost:8788
npm run check:prod   # compare the live site with your build (run npm run build first)
```

The first `npm run test:e2e` needs the browsers: `npx playwright install chromium firefox webkit`. Node 22 or later.

`src/` holds the template, the CSS and the JS. `build.mjs` inlines them into `dist/index.html`, computes the CSP hashes and writes `dist/_headers`. Don't edit `dist/` by hand.

Search engines: the page is in Spanish and is its own canonical URL. It carries a description, Open Graph and Twitter tags, and one JSON-LD block (`WebApplication`). Browsers never run a JSON-LD block, and the audit checks it is plain data. The offline copy at `/proteger-dni` is the same content, so it is kept out of the index (`X-Robots-Tag: noindex` and `robots.txt`). The preview image `assets/og-image.png` shows a made-up card, never a real ID. To change it, edit `scripts/og-image.mjs` and run `node scripts/og-image.mjs`.

Deploy (maintainers): `npm run deploy` runs the build, the audit and `wrangler deploy`. Then run `npm run check:prod`.

Every change goes through a pull request: CI (audit and browser tests), CodeQL once the repository is public, and a review. Dependabot opens weekly updates for npm and the workflow actions, which are pinned by commit. Report security issues privately, as [SECURITY.md](SECURITY.md) explains.

## What Cloudflare adds at the edge

Cloudflare can rewrite HTML responses for features set on the whole zone. Two zone rules, which live in Cloudflare and not in this repo, apply to `dni-protect.crafted4ai.com` only:

- A configuration rule turns off Web Analytics, Zaraz, email obfuscation, Rocket Loader, Automatic HTTPS Rewrites, Cloudflare Fonts and the content converter.
- A response header rule removes `speculation-rules` (Speed Brain), `NEL` and `Report-To`. Without it, the browser would ask Cloudflare for prefetch rules and could send network error reports.

Cloudflare's bot JavaScript Detections are set for the whole zone and still add a small inline script to the page. The CSP blocks it, so it never runs and never sets a cookie. That is the "blocked attempts" count you see on the page. The offline copy never has it.

## Hosting cost

Requests to static assets on Workers are free and unlimited, and no Worker code runs, so the hosting uses no Worker CPU time. Image processing runs on the visitor's device. In local tests on a Mac, preparing a 12-megapixel JPEG took about 13 ms. Exporting a two-sided PDF about 110 ms.

## License

The code in this repository is under the [MIT License](LICENSE).
