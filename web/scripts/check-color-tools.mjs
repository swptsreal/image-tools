// Kiểm tra Histogram (RGB/Luma), Palette chủ đạo và Eyedropper (I).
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

await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

// Tạo ảnh 2 màu rõ ràng: nửa trái đỏ (#e11d48), nửa phải xanh (#0284c7).
const imgUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 240;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e11d48";
  ctx.fillRect(0, 0, 200, 240);
  ctx.fillStyle = "#0284c7";
  ctx.fillRect(200, 0, 200, 240);
  return c.toDataURL("image/png");
});

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "split.png",
  mimeType: "image/png",
  buffer: Buffer.from(imgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(1000);

// 1. Palette trong Edit phải trích được ít nhất 2 màu khớp #e11d48 và #0284c7.
const editSwatches = await page
  .locator('.palette-swatches[aria-label="Bảng màu ảnh"] .palette-swatch')
  .evaluateAll((els) => els.map((el) => el.getAttribute("data-hex") ?? ""));
log(
  "Palette trích màu chủ đạo (Edit)",
  editSwatches.includes("#e11d48") && editSwatches.includes("#0284c7"),
  editSwatches.join(", "),
);

// 2. Thêm chữ, bật Hút màu bằng phím I, click nửa trái ảnh → lấy đúng #e11d48 và đổi màu chữ.
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(300);
await page.getByRole("tab", { name: "Vẽ" }).click();
await page.waitForTimeout(150);
await page.keyboard.press("i");
await page.waitForTimeout(150);
const eyedropPressed = await page
  .locator('button[aria-label="Hút màu"]')
  .getAttribute("aria-pressed");

const box = await page.locator(".canvas-layer").first().boundingBox();
if (!box) throw new Error("Không thấy canvas-layer");
await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.5);
await page.waitForTimeout(150);
const loupeHex = await page.locator(".eyedrop-loupe").innerText().catch(() => "");
await page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.5);
await page.waitForTimeout(300);

const recentHexes = await page
  .locator('.palette-swatches[aria-label="Màu vừa hút"] .palette-swatch')
  .evaluateAll((els) => els.map((el) => el.getAttribute("data-hex") ?? ""));
log(
  "Eyedropper (I) hút đúng màu & lưu gần đây",
  eyedropPressed === "true" &&
    loupeHex.toLowerCase().includes("#e11d48") &&
    recentHexes.includes("#e11d48"),
  `pressed=${eyedropPressed}, loupe=${loupeHex.trim()}, recent=${recentHexes.join(",")}`,
);

// 3. Chuyển sang Chỉnh màu (Adjust) → Histogram RGB/Luma + cập nhật khi tăng độ sáng.
await page.locator('.quick-tool[title="Chỉnh màu & filter"]').click();
await page.waitForSelector(".histogram-box");
await page.waitForTimeout(600);

const mean0 = Number(
  (await page.locator(".histogram-box").getAttribute("data-mean")) ?? "0",
);
await page.getByRole("button", { name: "Độ sáng" }).click();
const modeAfter = await page.locator(".histogram-box").getAttribute("data-mode");

// Tăng slider Độ sáng lên 1.5
const brightSlider = page.locator('.inspector-body input[type="range"]').first();
await brightSlider.fill("1.5");
await brightSlider.dispatchEvent("input");
await page.waitForTimeout(700);
const mean1 = Number(
  (await page.locator(".histogram-box").getAttribute("data-mean")) ?? "0",
);

const adjustSwatches = await page
  .locator('.palette-swatches[aria-label="Bảng màu ảnh"] .palette-swatch')
  .count();

log(
  "Histogram cập nhật theo độ sáng & đổi RGB/Luma",
  mean0 > 0 && mean1 > mean0 + 20 && modeAfter === "luma" && adjustSwatches >= 2,
  `mean=${mean0}→${mean1}, mode=${modeAfter}, swatches=${adjustSwatches}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
