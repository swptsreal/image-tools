// Target: Background chỉ sửa ảnh gốc; Tổng hợp làm phẳng và ẩn layer nguồn.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function layers(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const records = await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readonly");
      const request = tx.objectStore("pending").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return JSON.parse(records[0]?.layersJson ?? "[]");
  });
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
const dataUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 200;
  const x = c.getContext("2d");
  x.fillStyle = "#1e3a8a";
  x.fillRect(0, 0, 400, 200);
  return c.toDataURL("image/png");
});
await page.locator('.inspector-actions input[type="file"]').last().setInputFiles({
  name: "bg.png",
  mimeType: "image/png",
  buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(1200);
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(300);
await page.getByRole("tab", { name: "Thuộc tính" }).click();
await page.locator("#ov-text").fill("TARGET");
await page.waitForTimeout(800);

const chip = page.locator(".target-chip");
const chipOk = (await chip.count()) === 0;
log("Không còn target chip ở header", chipOk, chipOk ? "đã bỏ" : "vẫn còn");

// Composite target: preview đã gồm layer nên overlay toàn cục bị tắt.
await page.locator('.quick-tool[title="Nén theo KB"]').click();
await page.waitForTimeout(1400);

// Background target: chọn layer Background trong LayerDock, text vẫn hiện.
await page.locator(".layers-panel .layer-row").filter({ hasText: "Background" }).first().click();
await page.waitForTimeout(1200);
const backgroundPainted = await page.evaluate(() => {
  const canvas = document.querySelector(".canvas-layer");
  if (!(canvas instanceof HTMLCanvasElement)) return 0;
  const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!data) return 0;
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 20) count++;
  return count;
});
await page.locator(".inspector-actions").getByRole("button", { name: /^Nén ảnh$/i }).click();
await page.waitForTimeout(1600);
const afterBackground = await layers(page);
const textAfterBackground = afterBackground.find((layer) => layer.type === "text");

// Composite target: chọn layer text trong LayerDock, nén bản tổng hợp.
await page.locator(".layers-panel .layer-row").filter({ hasText: "TARGET" }).first().click();
await page.waitForTimeout(1200);
await page.locator(".inspector-actions").getByRole("button", { name: /^Nén ảnh$/i }).click();
await page.waitForTimeout(1600);
const afterComposite = await layers(page);
const textAfterComposite = afterComposite.find((layer) => layer.type === "text");

const backgroundOk = backgroundPainted > 100 && textAfterBackground && !textAfterBackground.hidden;
const compositeOk = textAfterComposite && textAfterComposite.hidden === true;
log(
  "Background target",
  Boolean(backgroundOk),
  `overlay=${backgroundPainted} hidden=${textAfterBackground?.hidden}`,
);
log(
  "Composite target",
  Boolean(compositeOk),
  `hidden=${textAfterComposite?.hidden}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
