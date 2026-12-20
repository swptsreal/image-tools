import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "../web/node_modules/playwright/index.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const publicDir = resolve(root, "web/public");
const iconsDir = resolve(publicDir, "icons");

mkdirSync(iconsDir, { recursive: true });

const faviconSvg = readFileSync(resolve(publicDir, "favicon.svg"), "utf8");
const fontBase64 = readFileSync(resolve(publicDir, "fonts/BeVietnamPro-Regular.ttf")).toString("base64");

const symbolOnlySvg = faviconSvg
  .replace(/<!-- Squircle tile -->[\s\S]*?<!-- Top-left crop bracket -->/, "<!-- Top-left crop bracket -->");

function iconHtml(svgMarkup, size, { maskable = false } = {}) {
  const inner = maskable
    ? `<div style="width:100%;height:100%;display:grid;place-items:center;background:radial-gradient(65% 65% at 18% 14%, rgba(255,255,255,0.24), transparent 100%), linear-gradient(135deg,#3f7cff 0%,#697bff 52%,#9b72ff 100%);">
         <div style="width:82%;height:82%;">${symbolOnlySvg.replace("<svg ", '<svg style="width:100%;height:100%;display:block;" ')}</div>
       </div>`
    : `<div style="width:100%;height:100%;">${svgMarkup.replace("<svg ", '<svg style="width:100%;height:100%;display:block;" ')}</div>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${size}px; height: ${size}px; overflow: hidden; background: transparent; }
</style>
</head>
<body>${inner}</body>
</html>`;
}

function ogHtml(svgMarkup, fontB64) {
  const inlineLogo = svgMarkup.replace("<svg ", '<svg width="56" height="56" style="display:block;flex-shrink:0;" ');
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'Be Vietnam Pro';
    src: url(data:font/ttf;base64,${fontB64}) format('truetype');
    font-weight: 400;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #0a0c11;
    color: #e9ecf4;
    font-family: 'Be Vietnam Pro', 'Segoe UI', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .frame {
    position: relative;
    width: 1200px;
    height: 630px;
    padding: 58px 64px;
    display: grid;
    grid-template-columns: 1.24fr 0.88fr;
    gap: 44px;
    align-items: center;
    background:
      radial-gradient(62% 85% at 94% 8%, rgba(91, 140, 255, 0.28), transparent 62%),
      radial-gradient(56% 78% at 6% 96%, rgba(157, 124, 255, 0.22), transparent 60%),
      radial-gradient(35% 45% at 54% 100%, rgba(61, 220, 151, 0.10), transparent 60%),
      #0a0c11;
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
    background-size: 40px 40px;
    mask-image: radial-gradient(ellipse 80% 80% at 50% 50%, black 40%, transparent 100%);
    pointer-events: none;
  }
  .left {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .brand-name {
    font-size: 28px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #f4f7ff;
  }
  .domain-pill {
    margin-left: 6px;
    padding: 6px 13px;
    border-radius: 999px;
    border: 1px solid rgba(91, 140, 255, 0.35);
    background: rgba(91, 140, 255, 0.12);
    color: #b8ceff;
    font-size: 14px;
    font-weight: 500;
  }
  h1 {
    font-size: 48px;
    line-height: 1.16;
    font-weight: 700;
    letter-spacing: -0.028em;
    color: #ffffff;
  }
  .hl {
    background: linear-gradient(90deg, #7aa4ff 0%, #b79dff 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .sub {
    font-size: 20px;
    line-height: 1.5;
    color: #9ba5bc;
    max-width: 560px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 4px;
  }
  .chip {
    padding: 8px 14px;
    border-radius: 10px;
    border: 1px solid #262e40;
    background: rgba(21, 25, 34, 0.88);
    color: #dbe3f5;
    font-size: 15px;
    font-weight: 500;
  }
  .chip.ok {
    border-color: rgba(61, 220, 151, 0.35);
    background: rgba(61, 220, 151, 0.10);
    color: #7df0bb;
  }
  .right {
    position: relative;
    z-index: 2;
  }
  .studio {
    border-radius: 20px;
    border: 1px solid #283044;
    background: linear-gradient(180deg, rgba(20, 24, 35, 0.96) 0%, rgba(13, 16, 23, 0.98) 100%);
    box-shadow: 0 28px 60px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }
  .studio-bar {
    height: 40px;
    padding: 0 16px;
    border-bottom: 1px solid #222836;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    color: #8b95ab;
  }
  .dots {
    display: flex;
    gap: 7px;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #2b3347;
  }
  .studio-body {
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .canvas-box {
    position: relative;
    height: 224px;
    border-radius: 14px;
    border: 1px solid #2b3449;
    background:
      linear-gradient(45deg, #161b26 25%, transparent 25%),
      linear-gradient(-45deg, #161b26 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #161b26 75%),
      linear-gradient(-45deg, transparent 75%, #161b26 75%),
      #10141d;
    background-size: 20px 20px;
    background-position: 0 0, 0 10px, 10px -10px, -10px 0;
    display: grid;
    place-items: center;
    overflow: hidden;
  }
  .crop-rect {
    position: relative;
    width: 266px;
    height: 158px;
    border-radius: 12px;
    border: 2px solid #5b8cff;
    background:
      radial-gradient(60% 80% at 78% 30%, rgba(157, 124, 255, 0.42), transparent 65%),
      radial-gradient(65% 85% at 24% 80%, rgba(61, 220, 151, 0.25), transparent 65%),
      linear-gradient(135deg, rgba(63, 124, 255, 0.34), rgba(155, 114, 255, 0.28));
    box-shadow: 0 16px 34px rgba(10, 12, 17, 0.55);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 14px 16px;
  }
  .crop-guides {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      linear-gradient(to right, transparent 33.2%, rgba(255,255,255,0.12) 33.2%, rgba(255,255,255,0.12) 33.6%, transparent 33.6%, transparent 66.4%, rgba(255,255,255,0.12) 66.4%, rgba(255,255,255,0.12) 66.8%, transparent 66.8%),
      linear-gradient(to bottom, transparent 33.2%, rgba(255,255,255,0.12) 33.2%, rgba(255,255,255,0.12) 33.6%, transparent 33.6%, transparent 66.4%, rgba(255,255,255,0.12) 66.4%, rgba(255,255,255,0.12) 66.8%, transparent 66.8%);
  }
  .corner {
    position: absolute;
    width: 14px;
    height: 14px;
    border-color: #ffffff;
    border-style: solid;
  }
  .c-tl { top: -3px; left: -3px; border-width: 3px 0 0 3px; border-top-left-radius: 4px; }
  .c-tr { top: -3px; right: -3px; border-width: 3px 3px 0 0; border-top-right-radius: 4px; }
  .c-bl { bottom: -3px; left: -3px; border-width: 0 0 3px 3px; border-bottom-left-radius: 4px; }
  .c-br { bottom: -3px; right: -3px; border-width: 0 3px 3px 0; border-bottom-right-radius: 4px; }
  .badge-ai {
    align-self: flex-start;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(10, 12, 17, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.18);
    font-size: 12px;
    color: #dbe6ff;
  }
  .dim-label {
    align-self: flex-end;
    font-size: 12px;
    color: #e9ecf4;
    background: rgba(10, 12, 17, 0.72);
    padding: 4px 8px;
    border-radius: 6px;
  }
  .layers {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .layer-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-radius: 10px;
    background: #141925;
    border: 1px solid #22293a;
    font-size: 13.5px;
  }
  .layer-row.active {
    border-color: rgba(91, 140, 255, 0.5);
    background: rgba(91, 140, 255, 0.13);
  }
  .layer-left {
    display: flex;
    align-items: center;
    gap: 10px;
    color: #e9ecf4;
  }
  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 4px;
  }
  .layer-tag {
    font-size: 12px;
    color: #8f9bb3;
  }
</style>
</head>
<body>
  <div class="frame">
    <div class="grid-overlay"></div>
    <div class="left">
      <div class="brand-row">
        ${inlineLogo}
        <span class="brand-name">Image Tools</span>
        <span class="domain-pill">image-tools.sonpt.dev</span>
      </div>
      <h1>27 công cụ <span class="hl">xử lý &amp; thiết kế ảnh</span> trên trình duyệt</h1>
      <p class="sub">Miễn phí, không cần đăng nhập, không watermark. Ưu tiên xử lý trực tiếp trên máy bạn — an toàn và tức thì.</p>
      <div class="chips">
        <span class="chip ok">Miễn phí · Không đăng nhập</span>
        <span class="chip">Xoá nền AI</span>
        <span class="chip">Nén theo KB</span>
        <span class="chip">Ảnh thẻ 3×4</span>
        <span class="chip">OCR Tiếng Việt</span>
        <span class="chip">Layer &amp; PDF</span>
      </div>
    </div>

    <div class="right">
      <div class="studio">
        <div class="studio-bar">
          <div class="dots"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>
          <span>Editor thống nhất · Đa lớp</span>
          <span style="color:#3ddc97;">0đ cục bộ</span>
        </div>
        <div class="studio-body">
          <div class="canvas-box">
            <div class="crop-rect">
              <div class="crop-guides"></div>
              <span class="corner c-tl"></span>
              <span class="corner c-tr"></span>
              <span class="corner c-bl"></span>
              <span class="corner c-br"></span>
              <span class="badge-ai">AI BiRefNet · ESRGAN · Gemini</span>
              <span class="dim-label">1080 × 1080 px · WebP</span>
            </div>
          </div>
          <div class="layers">
            <div class="layer-row active">
              <span class="layer-left"><span class="swatch" style="background:#5b8cff;"></span>Chữ, Logo &amp; Mẫu thiết kế</span>
              <span class="layer-tag">Layer Mask</span>
            </div>
            <div class="layer-row">
              <span class="layer-left"><span class="swatch" style="background:#9d7cff;"></span>Lớp điều chỉnh màu · LUT</span>
              <span class="layer-tag">Non-destructive</span>
            </div>
            <div class="layer-row">
              <span class="layer-left"><span class="swatch" style="background:#3ddc97;"></span>Background · Tách nền</span>
              <span class="layer-tag">100% trình duyệt</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

/** Pack PNG buffers into a standard multi-size Windows/browser .ico file. */
function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(entries.length, 4);

  const dirBuffers = [];
  let offset = 6 + entries.length * 16;

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir.writeUInt8(size >= 256 ? 0 : size, 0);
    dir.writeUInt8(size >= 256 ? 0 : size, 1);
    dir.writeUInt8(0, 2); // color palette
    dir.writeUInt8(0, 3); // reserved
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    offset += png.length;
    dirBuffers.push(dir);
  }

  return Buffer.concat([header, ...dirBuffers, ...entries.map((e) => e.png)]);
}

async function launchBrowser() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel });
    } catch {
      /* try next */
    }
  }
  return chromium.launch();
}

const browser = await launchBrowser();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });

  async function renderPng(html, width, height, omitBackground = false) {
    await page.setViewportSize({ width, height });
    await page.setContent(html, { waitUntil: "load" });
    return page.screenshot({ type: "png", omitBackground });
  }

  const icoEntries = [];
  for (const size of [16, 32, 48]) {
    const png = await renderPng(iconHtml(faviconSvg, size), size, size, true);
    icoEntries.push({ size, png });
  }
  writeFileSync(resolve(publicDir, "favicon.ico"), buildIco(icoEntries));

  const appleTouch = await renderPng(iconHtml(faviconSvg, 180, { maskable: true }), 180, 180, false);
  writeFileSync(resolve(publicDir, "apple-touch-icon.png"), appleTouch);

  const icon192 = await renderPng(iconHtml(faviconSvg, 192), 192, 192, true);
  writeFileSync(resolve(iconsDir, "icon-192.png"), icon192);

  const icon512 = await renderPng(iconHtml(faviconSvg, 512), 512, 512, true);
  writeFileSync(resolve(iconsDir, "icon-512.png"), icon512);

  const iconMaskable = await renderPng(iconHtml(faviconSvg, 512, { maskable: true }), 512, 512, false);
  writeFileSync(resolve(iconsDir, "icon-maskable-512.png"), iconMaskable);

  const ogPng = await renderPng(ogHtml(faviconSvg, fontBase64), 1200, 630, false);
  writeFileSync(resolve(publicDir, "og-image.png"), ogPng);

  console.log("Generated brand assets successfully:");
  console.log(" - web/public/favicon.svg");
  console.log(" - web/public/favicon.ico (16/32/48)");
  console.log(" - web/public/apple-touch-icon.png (180x180)");
  console.log(" - web/public/icons/icon-192.png");
  console.log(" - web/public/icons/icon-512.png");
  console.log(" - web/public/icons/icon-maskable-512.png");
  console.log(" - web/public/og-image.png (1200x630)");
} finally {
  await browser.close();
}
