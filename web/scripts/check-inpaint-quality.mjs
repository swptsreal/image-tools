// Kiểm tra chất lượng inpaint bằng ảnh tổng hợp: nền trắng + một ô đen.
// Nếu đúng, vùng bị tô phải được lấp thành màu trắng (gần với nền).
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 160)));

await page.goto(`${BASE}/inpaint`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

// Ảnh 400×300 nền trắng, ô đen 80×80 tại (100,100)
const dataUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 300;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 400, 300);
  ctx.fillStyle = "#000000";
  ctx.fillRect(100, 100, 80, 80);
  return c.toDataURL("image/png");
});

await page
  .locator('.inspector-actions input[type="file"]')
  .last()
  .setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  });
await page.waitForTimeout(1200);

await page.waitForFunction(() => {
  const mask = document.querySelector(".canvas-layer:not(.doc-layer)");
  return mask instanceof HTMLCanvasElement && mask.width > 0;
}, undefined, { timeout: 30000 });

const mask = page.locator(".canvas-layer:not(.doc-layer)");
const box = await mask.boundingBox();
if (!box) throw new Error("không lấy được canvas");

const sx = box.width / 400;
const sy = box.height / 300;
const toPage = (x, y) => ({ x: box.x + x * sx, y: box.y + y * sy });

// Tô kín ô đen bằng nhiều đường ngang
for (const y of [108, 126, 144, 162, 178]) {
  const a = toPage(100, y);
  const b = toPage(180, y);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
}
await page.waitForTimeout(200);

await page
  .locator(".inspector-actions")
  .getByRole("button", { name: /^Xoá vật thể$/ })
  .click();
await page.waitForFunction(
  () => document.body.innerText.includes("Đã xoá vật thể"),
  undefined,
  { timeout: 300000 },
);

const diag = await page.locator(".notice .mono").allInnerTexts();
console.log("---- chẩn đoán ----");
console.log(diag.join("\n"));

const sample = await page.evaluate(() => {
  const canvas = document.querySelector(".canvas-frame > canvas");
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const center = [...ctx.getImageData(140, 140, 1, 1).data];
  const corner = [...ctx.getImageData(30, 30, 1, 1).data];
  return { w: canvas.width, h: canvas.height, center, corner };
});

console.log("kích thước:", sample?.w, "×", sample?.h);
console.log("pixel giữa ô đen (mong đợi ~255):", sample?.center);
console.log("pixel nền ngoài   (mong đợi ~255):", sample?.corner);

const filled = (sample?.center?.[0] ?? 0) > 180;
console.log(filled ? "PASS  vùng xoá đã được lấp" : "FAIL  vùng xoá vẫn còn tối");

await browser.close();
process.exit(filled ? 0 : 1);

