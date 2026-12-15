// Kiểm tra Straighten (nắn thẳng + auto-crop) và Perspective (4 góc homography).
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/crop-image`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

const imgUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 300;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#1d4ed8";
  ctx.fillRect(0, 0, 400, 300);
  ctx.fillStyle = "#facc15";
  ctx.fillRect(80, 60, 240, 180);
  return c.toDataURL("image/png");
});

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "tilt.png",
  mimeType: "image/png",
  buffer: Buffer.from(imgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(900);

// 1. Tab Nắn thẳng: xoay +10°, bật auto-crop → không bị pixel trong suốt ở góc, kích thước thu gọn đúng.
await page.getByRole("tab", { name: "Nắn thẳng" }).click();
await page.waitForTimeout(200);
const slider = page.locator("#straighten-angle");
await slider.fill("10");
await slider.dispatchEvent("input");
await page.waitForTimeout(450);

const noticeText = await page.locator(".inspector-body .notice").innerText();
await page.getByRole("button", { name: "Áp dụng nắn thẳng" }).click();
await page.waitForTimeout(700);

const dimsAfterStraighten = await page.evaluate(() => {
  const canvas = document.querySelector(".canvas-frame > canvas");
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  const corner = ctx.getImageData(2, 2, 1, 1).data;
  return { w: canvas.width, h: canvas.height, cornerAlpha: corner[3] };
});
log(
  "Straighten +10° auto-crop kín 4 góc",
  Boolean(
    dimsAfterStraighten &&
      dimsAfterStraighten.w < 400 &&
      dimsAfterStraighten.h < 300 &&
      dimsAfterStraighten.cornerAlpha === 255,
  ),
  `notice="${noticeText.replace(/\s+/g, " ").trim()}" dims=${JSON.stringify(dimsAfterStraighten)}`,
);

// Undo về ảnh 400×300 gốc trước khi test Phối cảnh.
await page.keyboard.press("Control+z");
await page.waitForTimeout(500);

// 2. Tab Phối cảnh: bật xem trước và áp dụng 4 góc mặc định (0.08..0.92 → ~336×252).
await page.getByRole("tab", { name: "Phối cảnh" }).click();
await page.waitForTimeout(250);
await page.getByLabel("Xem trước ảnh đã duỗi").check();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Áp dụng phối cảnh" }).click();
await page.waitForTimeout(800);

const dimsAfterPersp = await page.evaluate(() => {
  const canvas = document.querySelector(".canvas-frame > canvas");
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  const center = ctx.getImageData(
    Math.floor(canvas.width / 2),
    Math.floor(canvas.height / 2),
    1,
    1,
  ).data;
  return {
    w: canvas.width,
    h: canvas.height,
    centerRgb: [center[0], center[1], center[2]],
  };
});

log(
  "Perspective 4 góc duỗi ảnh đúng kích thước & màu tâm",
  Boolean(
    dimsAfterPersp &&
      dimsAfterPersp.w >= 320 &&
      dimsAfterPersp.w <= 350 &&
      dimsAfterPersp.h >= 240 &&
      dimsAfterPersp.h <= 265 &&
      dimsAfterPersp.centerRgb[0] > 230 &&
      dimsAfterPersp.centerRgb[1] > 180,
  ),
  JSON.stringify(dimsAfterPersp),
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
