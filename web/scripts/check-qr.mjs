// Kiểm tra tạo mã QR, chèn layer, sửa lại nội dung QR, và F5 khôi phục.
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

const bgUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 360;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 480, 360);
  return c.toDataURL("image/png");
});

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "poster.png",
  mimeType: "image/png",
  buffer: Buffer.from(bgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(900);

// Mở modal QR và chèn layer QR.
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: "Thêm mã QR" }).click();
await page.waitForSelector(".qr-modal");
await page.locator("#qr-text").fill("https://sonpt.dev/promo");
await page.getByRole("button", { name: "Chèn vào ảnh" }).click();
await page.waitForTimeout(500);

const rowsAfterInsert = await page.locator(".layers-panel .layer-row").count();
const firstName = await page.locator(".layers-panel .layer-row").first().innerText();
log(
  "Chèn layer QR vào canvas",
  rowsAfterInsert === 2 && /QR:/.test(firstName),
  `rows=${rowsAfterInsert} name=${firstName.trim()}`,
);

// Sửa lại mã QR trực tiếp từ inspector.
await page.getByRole("tab", { name: "Thuộc tính" }).click();
await page.getByRole("button", { name: "Sửa mã QR" }).click();
await page.waitForSelector(".qr-modal");
const prevVal = await page.locator("#qr-text").inputValue();
await page.locator("#qr-text").fill("https://sonpt.dev/v23");
await page.getByRole("button", { name: "Cập nhật lớp QR" }).click();
await page.waitForTimeout(1000);

const updatedName = await page.locator(".layers-panel .layer-row").first().innerText();
log(
  "Sửa nội dung lớp QR",
  prevVal === "https://sonpt.dev/promo" && updatedName.includes("v23"),
  `prev=${prevVal} -> ${updatedName.trim()}`,
);

// F5 vẫn giữ lớp QR và metadata sửa được.
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1800);
const rowsAfterF5 = await page.locator(".layers-panel .layer-row").count();
await page.locator(".layers-panel .layer-row").first().click();
await page.getByRole("tab", { name: "Thuộc tính" }).click();
await page.waitForTimeout(300);
const hasEditBtn = (await page.getByRole("button", { name: "Sửa mã QR" }).count()) === 1;
log(
  "F5 giữ nguyên layer QR + metadata",
  rowsAfterF5 === 2 && hasEditBtn,
  `rows=${rowsAfterF5} editBtn=${hasEditBtn}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
