// v2.5 W8: Export presets (kích thước, JPEG nền trắng, quality, PDF A4/bleed, apply size, 0 server).
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const STATE = {
  public: true,
  config: { fileTtlHours: 24, maxUploadMb: 25, avifMaxDim: 1200, dailyLimit: 100 },
  usage: { used: 0, limit: 100, remaining: 100, resetAt: Date.now() + 86400000 },
};

const browser = await chromium.launch();
const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));
let apiCalls = 0;
page.on("request", (req) => {
  if (/\/api\/jobs/.test(req.url())) apiCalls += 1;
});
const fs = await import("node:fs");

async function openDownload() {
  await page.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
  await page.waitForSelector(".download-pop");
}

async function runExport() {
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất theo preset" }).click(),
  ]);
  return { name: dl.suggestedFilename(), buf: fs.readFileSync(await dl.path()) };
}

const imageSize = (b64, mime) =>
  page.evaluate(
    async ({ b64, mime }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: mime });
      const bmp = await createImageBitmap(blob);
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(bmp, 0, 0);
      const px = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      return { w: bmp.width, h: bmp.height, corner: px(2, 2) };
    },
    { b64, mime },
  );

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.locator("#new-design-w").fill("1080");
  await page.locator("#new-design-h").fill("1080");
  await page.locator("#new-design-bg").selectOption("transparent");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1000);
  // Thêm chữ để ảnh có nội dung, kiểm tra JPEG quality đổi dung lượng rõ ràng.
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Thêm chữ" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("QUALITY TEST 123");
  await page.waitForTimeout(500);
  const apiBefore = apiCalls;

  // 1. Instagram Vuông JPEG
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("instagram-square");
  await page.getByLabel("Định dạng xuất preset").selectOption("jpeg");
  const ig = await runExport();
  const igInfo = await imageSize(ig.buf.toString("base64"), "image/jpeg");
  log(
    "Preset Instagram Vuông JPEG 1080×1080",
    ig.name.endsWith(".jpg") && igInfo.w === 1080 && igInfo.h === 1080,
    `${ig.name} · ${igInfo.w}x${igInfo.h} · ${ig.buf.length}B`,
  );

  // 2. Instagram Story PNG 1080×1920
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("instagram-story");
  await page.getByLabel("Định dạng xuất preset").selectOption("png");
  const story = await runExport();
  const storyInfo = await imageSize(story.buf.toString("base64"), "image/png");
  log(
    "Preset Instagram Story PNG 1080×1920",
    story.name.endsWith(".png") && storyInfo.w === 1080 && storyInfo.h === 1920,
    `${story.name} · ${storyInfo.w}x${storyInfo.h}`,
  );

  // 3. Shopee JPEG nền trắng cho trang trong suốt + quality thay đổi dung lượng
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("shopee");
  await page.getByLabel("Định dạng xuất preset").selectOption("jpeg");
  await page.locator("#dl-preset-quality").fill("0.95");
  const shopeeHigh = await runExport();
  const shopeeInfo = await imageSize(shopeeHigh.buf.toString("base64"), "image/jpeg");
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("shopee");
  await page.getByLabel("Định dạng xuất preset").selectOption("jpeg");
  await page.locator("#dl-preset-quality").fill("0.55");
  const shopeeLow = await runExport();
  const white = shopeeInfo.corner[0] > 245 && shopeeInfo.corner[1] > 245 && shopeeInfo.corner[2] > 245;
  log(
    "Preset Shopee 1000×1000 JPEG nền trắng + quality đổi dung lượng",
    shopeeInfo.w === 1000 && shopeeInfo.h === 1000 && white && shopeeLow.buf.length < shopeeHigh.buf.length,
    `corner=${shopeeInfo.corner.join(",")}, sizes=${shopeeHigh.buf.length}/${shopeeLow.buf.length}`,
  );

  // 4. A4 PDF 300DPI bleed 0 và bleed 3mm
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("a4-print");
  await page.getByLabel("Định dạng xuất preset").selectOption("pdf");
  await page.getByLabel("Phạm vi xuất").selectOption("page");
  await page.getByLabel("Bleed (mm)").selectOption("0");
  const pdf0 = await runExport();
  const doc0 = await PDFDocument.load(new Uint8Array(pdf0.buf));
  const size0 = [doc0.getPage(0).getWidth(), doc0.getPage(0).getHeight()];
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("a4-print");
  await page.getByLabel("Định dạng xuất preset").selectOption("pdf");
  await page.getByLabel("Bleed (mm)").selectOption("3");
  const pdf3 = await runExport();
  const doc3 = await PDFDocument.load(new Uint8Array(pdf3.buf));
  const size3 = [doc3.getPage(0).getWidth(), doc3.getPage(0).getHeight()];
  const near = (v, t) => Math.abs(v - t) < 0.5;
  log(
    "A4 PDF 300DPI: bleed 0mm (A4) vs bleed 3mm mở rộng trang",
    near(size0[0], 595.28) && near(size0[1], 841.89) && near(size3[0], 612.24) && near(size3[1], 858.96),
    `0mm=${size0.map((n) => n.toFixed(2)).join("x")}pt, 3mm=${size3.map((n) => n.toFixed(2)).join("x")}pt`,
  );

  // 5. A4 PNG bleed 3mm đúng pixel 2551×3579
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("a4-print");
  await page.getByLabel("Định dạng xuất preset").selectOption("png");
  await page.getByLabel("Bleed (mm)").selectOption("3");
  const pngBleed = await runExport();
  const pngW = pngBleed.buf.readUInt32BE(16);
  const pngH = pngBleed.buf.readUInt32BE(20);
  log(
    "A4 PNG bleed 3mm ra 2551×3579",
    pngW === 2551 && pngH === 3579,
    `${pngW}x${pngH}`,
  );

  // 6. Apply size checkbox áp vào document
  await openDownload();
  await page.getByLabel("Preset kênh").selectOption("instagram-story");
  await page.getByLabel("Định dạng xuất preset").selectOption("png");
  await page.getByLabel("Phạm vi xuất").selectOption("page");
  await page.getByLabel("Áp dụng kích thước vào thiết kế").check();
  await runExport();
  await page.waitForTimeout(1200);
  const newDims = [
    Number(await page.locator(".canvas-frame canvas").first().getAttribute("width")),
    Number(await page.locator(".canvas-frame canvas").first().getAttribute("height")),
  ];
  log(
    "Tick Áp dụng kích thước vào thiết kế đổi trang thành 1080×1920",
    newDims[0] === 1080 && newDims[1] === 1920,
    newDims.join("x"),
  );

  log("Không gọi server khi xuất preset (0 request /api/jobs)", apiCalls === apiBefore, `apiCalls=${apiCalls - apiBefore}`);
} catch (err) {
  log("Kiểm thử export presets", false, err instanceof Error ? err.message.slice(0, 260) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
