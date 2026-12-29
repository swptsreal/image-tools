// Tách lưới: đường kẻ trắng kéo được + chọn định dạng ảnh + tự động tải ZIP.
import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const fixture = readFileSync(
  fileURLToPath(new URL("../../fixtures/test-64x64.png", import.meta.url)),
);
const state = {
  public: true,
  config: { fileTtlHours: 24, maxUploadMb: 25, avifMaxDim: 1200, dailyLimit: 100, perIpLimit: 60 },
  usage: { used: 0, limit: 100, remaining: 100, resetAt: Date.now() + 86400000 },
};

const pngSize = (bytes) => ({
  width:
    ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0,
  height:
    ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0,
});
const fourcc = (bytes, start) => String.fromCharCode(...bytes.slice(start, start + 4));
const isWebp = (bytes) => bytes.length > 12 && fourcc(bytes, 0) === "RIFF" && fourcc(bytes, 8) === "WEBP";
const isJpeg = (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isPng = (bytes) =>
  bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  await context.route("**/api/state", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state) }),
  );
  await context.route("**/api/jobs*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jobs: [] }) }),
  );
  const page = await context.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  await page.goto(`${BASE}/vi/grid-split`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.locator('input[type="file"]').last().setInputFiles({
    name: "fixture.png",
    mimeType: "image/png",
    buffer: fixture,
  });
  await page.waitForTimeout(700);

  const lineColor = await page.evaluate(() => {
    const bar = document.querySelector(".grid-line-bar");
    return bar ? getComputedStyle(bar).backgroundColor : "";
  });
  const initialLines = await page.evaluate(() => ({
    v: document.querySelectorAll(".grid-line-v").length,
    h: document.querySelectorAll(".grid-line-h").length,
  }));
  log(
    "Lưới mặc định 3×3 có đường kẻ màu trắng",
    lineColor === "rgb(255, 255, 255)" && initialLines.v === 2 && initialLines.h === 2,
    `color=${lineColor} v=${initialLines.v} h=${initialLines.h}`,
  );

  const field = (label) =>
    page
      .locator(".inspector-body .field")
      .filter({ has: page.locator("label", { hasText: label }) })
      .locator("input");
  await field(/^Số cột$/).fill("2");
  await field(/^Số hàng$/).fill("2");
  await page.waitForTimeout(250);
  const twoLines = await page.evaluate(() => ({
    v: document.querySelectorAll(".grid-line-v").length,
    h: document.querySelectorAll(".grid-line-h").length,
  }));

  // Kéo đường dọc từ 50% → 25%, đường ngang từ 50% → 75%.
  const overlay = await page.locator(".grid-overlay").boundingBox();
  const vLine = page.locator(".grid-line-v").first();
  const hLine = page.locator(".grid-line-h").first();
  const vBox = await vLine.boundingBox();
  const hBox = await hLine.boundingBox();
  // Tránh giao điểm để không trúng đường ngang nằm trên cùng.
  const grabY = overlay.y + overlay.height * 0.25;
  await page.mouse.move(vBox.x + vBox.width / 2, grabY);
  await page.mouse.down();
  await page.mouse.move(overlay.x + overlay.width * 0.25, grabY, { steps: 8 });
  await page.mouse.up();
  const grabX = overlay.x + overlay.width * 0.75;
  await page.mouse.move(grabX, hBox.y + hBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(grabX, overlay.y + overlay.height * 0.75, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const positions = await page.evaluate(() => {
    const v = document.querySelector(".grid-line-v");
    const h = document.querySelector(".grid-line-h");
    return { left: parseFloat(v?.style.left ?? ""), top: parseFloat(h?.style.top ?? "") };
  });
  log(
    "Kéo được đường dọc/ngang để đổi kích thước vùng",
    twoLines.v === 1 &&
      twoLines.h === 1 &&
      Math.abs(positions.left - 25) < 1.5 &&
      Math.abs(positions.top - 75) < 1.5,
    `lines=${twoLines.v}/${twoLines.h} left=${positions.left} top=${positions.top}`,
  );

  const splitAndReadZip = async (format) => {
    await page.getByLabel("Định dạng ảnh").selectOption(format);
    await page.waitForTimeout(100);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("button", { name: /^Tách 2×2$/ }).click(),
    ]);
    const zipBytes = new Uint8Array(readFileSync(await download.path()));
    return { name: download.suggestedFilename(), entries: unzipSync(zipBytes) };
  };

  // PNG với đường kẻ đã kéo: 25% và 75% của 64px → 16/48.
  const pngZip = await splitAndReadZip("png");
  const pngNames = Object.keys(pngZip.entries).sort();
  const pngSizes = Object.values(pngZip.entries).map(pngSize);
  const pngWidths = [...new Set(pngSizes.map((s) => s.width))].sort((a, b) => a - b);
  const pngHeights = [...new Set(pngSizes.map((s) => s.height))].sort((a, b) => a - b);
  log(
    "Nhấn tách tự tải ZIP PNG + vùng cắt theo đường kẻ đã kéo",
    pngZip.name === "grid-2x2.zip" &&
      pngNames.length === 4 &&
      pngNames.every((name) => name.endsWith(".png")) &&
      Object.values(pngZip.entries).every(isPng) &&
      pngWidths.join(",") === "16,48" &&
      pngHeights.join(",") === "16,48",
    `name=${pngZip.name} files=${pngNames.join(",")} widths=${pngWidths.join(",")} heights=${pngHeights.join(",")}`,
  );

  await page.waitForTimeout(200);
  const webpZip = await splitAndReadZip("webp");
  const webpNames = Object.keys(webpZip.entries);
  log(
    "Chọn định dạng WebP xuất các ô .webp đúng định dạng",
    webpNames.length === 4 &&
      webpNames.every((name) => name.endsWith(".webp")) &&
      Object.values(webpZip.entries).every(isWebp),
    `files=${webpNames.join(",")} magic=${Object.values(webpZip.entries).map(isWebp).join(",")}`,
  );

  await page.waitForTimeout(200);
  const jpegZip = await splitAndReadZip("jpeg");
  const jpegNames = Object.keys(jpegZip.entries);
  log(
    "Chọn định dạng JPEG xuất các ô .jpg đúng định dạng",
    jpegNames.length === 4 &&
      jpegNames.every((name) => name.endsWith(".jpg")) &&
      Object.values(jpegZip.entries).every(isJpeg),
    `files=${jpegNames.join(",")} magic=${Object.values(jpegZip.entries).map(isJpeg).join(",")}`,
  );

  await context.close();
} catch (error) {
  log("Kiểm thử tách lưới", false, String(error).slice(0, 300));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed > 0 ? 1 : 0);
