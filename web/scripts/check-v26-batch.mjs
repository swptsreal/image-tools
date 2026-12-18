// v2.6 Phase 5: Batch Recipe (5 mẫu built-in, chạy hàng loạt client 0đ, lưu recipe cá nhân qua F5, cảnh báo quota server).
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/batch-recipe`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

const makePng = (fill) =>
  page.evaluate((color) => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 400;
    const ctx = c.getContext("2d");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 600, 400);
    return c.toDataURL("image/png");
  }, fill);

const [img1, img2, img3] = await Promise.all([
  makePng("#1d4ed8"),
  makePng("#059669"),
  makePng("#b91c1c"),
]);

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles([
  { name: "a.png", mimeType: "image/png", buffer: Buffer.from(img1.split(",")[1], "base64") },
  { name: "b.png", mimeType: "image/png", buffer: Buffer.from(img2.split(",")[1], "base64") },
  { name: "c.png", mimeType: "image/png", buffer: Buffer.from(img3.split(",")[1], "base64") },
]);
await page.waitForTimeout(800);

// 1. Recipe mặc định (Ảnh web siêu nhẹ 0đ): chạy hàng loạt 3 ảnh → tải ZIP thành công.
await page.getByRole("button", { name: /Chạy tất cả \(3 ảnh\)/ }).click();
await page.waitForSelector('button:has-text("Tải ZIP")', { timeout: 20000 });
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "Tải ZIP" }).click(),
]);
log(
  "Chạy Batch Recipe 0đ cho 3 ảnh & xuất ZIP",
  download.suggestedFilename().endsWith(".zip"),
  download.suggestedFilename(),
);

// 2. Chọn Recipe Shopee (có bước remove-bg server) → phải hiện hộp xác nhận 3 lượt trước khi chạy!
await page.locator("#recipe-select").selectOption("builtin:shopee");
await page.waitForTimeout(200);
const costAttr = await page.locator("[data-server-cost]").getAttribute("data-server-cost");
await page.getByRole("button", { name: /Chạy tất cả \(3 ảnh\)/ }).click();
await page.waitForTimeout(250);
const confirmVisible = (await page.locator(".batch-confirm").count()) === 1;
await page.locator(".batch-confirm").getByRole("button", { name: "Huỷ" }).click();
log(
  "Recipe có bước Cloudflare hiện xác nhận đúng số lượt (3)",
  costAttr === "3" && confirmVisible,
  `cost=${costAttr} confirm=${confirmVisible}`,
);

// 3. Lưu Recipe cá nhân vào IndexedDB → F5 vẫn còn trong dropdown.
await page.locator("#recipe-select").selectOption("builtin:doc-scan");
await page.locator("#recipe-name").fill("My Custom v26");
await page.getByRole("button", { name: "Lưu Recipe" }).click();
await page.waitForTimeout(500);
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector("#recipe-select");
await page.waitForTimeout(700);
const optionsText = await page.locator("#recipe-select option").allTextContents();
log(
  "Lưu Recipe cá nhân & giữ qua F5",
  optionsText.some((t) => t.includes("My Custom v26")),
  optionsText.join(" | "),
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
