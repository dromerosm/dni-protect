// Renders assets/og-image.png (1200x630), the preview image that search
// engines and social sites show for the page. It draws a synthetic card,
// never a real ID. Run: node scripts/og-image.mjs (needs Playwright's
// Chromium: npx playwright install chromium). The PNG is committed, so the
// build does not need a browser.
import { chromium } from '@playwright/test';

const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#020617;color:#f8fafc;font-family:Inter,-apple-system,"SF Pro Display","Segoe UI",Roboto,sans-serif;position:relative;overflow:hidden}
.g1,.g2{position:absolute;width:640px;height:640px;filter:blur(90px);border-radius:50%}
.g1{top:-260px;right:-200px;background:radial-gradient(circle,rgba(139,92,246,.55),transparent 70%)}
.g2{bottom:-300px;left:-220px;background:radial-gradient(circle,rgba(6,182,212,.35),transparent 70%)}
.wrap{position:absolute;inset:0;padding:64px 72px;display:flex;gap:56px;align-items:center}
.left{flex:1.05}
.logo{font-size:30px;font-weight:700;letter-spacing:-1px;margin-bottom:46px}.logo span{color:#8b5cf6}
.eyebrow{color:#8b5cf6;text-transform:uppercase;letter-spacing:5px;font-weight:700;font-size:17px;margin-bottom:20px}
h1{font-size:62px;line-height:1.05;letter-spacing:-2px;margin-bottom:26px}
.grad{background:linear-gradient(135deg,#8b5cf6,#06b6d4);-webkit-background-clip:text;background-clip:text;color:transparent}
p{font-size:24px;color:#94a3b8;line-height:1.4;max-width:520px}
.pill{display:inline-flex;gap:10px;align-items:center;margin-top:30px;padding:10px 20px;border-radius:99px;border:1px solid rgba(74,222,128,.35);background:rgba(74,222,128,.08);color:#4ade80;font:600 18px ui-monospace,"SF Mono",Menlo,monospace}
.right{flex:.95;display:flex;justify-content:center}
.card{width:470px;height:296px;border-radius:22px;background:linear-gradient(160deg,#e9eef3,#c9d2db);transform:rotate(-4deg);position:relative;overflow:hidden;box-shadow:0 30px 80px rgba(139,92,246,.35),0 0 0 1px rgba(255,255,255,.15);filter:grayscale(1)}
.photo{position:absolute;left:28px;top:62px;width:110px;height:140px;border-radius:10px;background:linear-gradient(180deg,#9aa6b2,#6f7c89)}
.hdr{position:absolute;left:28px;top:22px;width:230px;height:18px;border-radius:5px;background:#5b6675}
.line{position:absolute;left:160px;height:14px;border-radius:4px;background:#7a8592}
.bar{position:absolute;left:160px;height:22px;border-radius:3px;background:#000}
.mrz{position:absolute;left:28px;right:28px;height:12px;border-radius:3px;background:#8a95a1}
.wm{position:absolute;inset:-160px -120px;align-items:center;display:flex;flex-direction:column;justify-content:center;gap:34px;transform:rotate(-24deg);color:rgba(60,60,70,.45);font-weight:800;font-size:21px;letter-spacing:2px;white-space:nowrap}
</style></head><body><div class="g1"></div><div class="g2"></div><div class="wrap">
<div class="left">
  <div class="logo">Crafted<span>4</span>AI</div>
  <div class="eyebrow">Proteger DNI</div>
  <h1>Protege tu DNI<br><span class="grad">antes de enviarlo.</span></h1>
  <p>Tacha lo que sobra y añade una marca de agua. Todo en tu navegador: la imagen no se sube.</p>
  <div class="pill">● 0 peticiones de red</div>
</div>
<div class="right"><div class="card">
  <div class="hdr"></div><div class="photo"></div>
  <div class="line" style="top:66px;width:210px"></div>
  <div class="bar" style="top:94px;width:250px"></div>
  <div class="line" style="top:130px;width:170px"></div>
  <div class="line" style="top:158px;width:230px"></div>
  <div class="bar" style="top:184px;width:130px"></div>
  <div class="mrz" style="top:228px"></div><div class="mrz" style="top:250px;right:90px"></div>
  <div class="wm">${'<div>SOLO PARA VALIDACIÓN · EMPRESA · 2026 · SOLO PARA VALIDACIÓN</div>'.repeat(11)}</div>
</div></div>
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: 'assets/og-image.png', type: 'png' });
await browser.close();
console.log('wrote assets/og-image.png');
