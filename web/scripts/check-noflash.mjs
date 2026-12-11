// Không được nháy màn "Chưa có ảnh" khi đổi tool mà danh sách ảnh đã có.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".editor");
await page.waitForSelector(".inspector-actions");

await page
  .locator('input[type="file"]')
  .last()
  .setInputFiles({ name: "a.png", mimeType: "image/png", buffer: readFileSync(FIXTURE) });
await page.waitForTimeout(800);

await page.evaluate(() => {
  window.__emptySeen = [];
  const check = () => {
    for (const node of document.querySelectorAll(".canvas-empty-title")) {
      const text = node.textContent ?? "";
      if (text.includes("Chưa có ảnh")) window.__emptySeen.push(text);
    }
  };
  check();
  new MutationObserver(check).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
});

const tools = [
  "Trích chữ (OCR)",
  "Ghép ảnh",
  "Xoá vật thể",
  "Xuất ICO / BMP",
  "Tách lưới",
  "Ghép ảnh thành PDF",
  "Làm mờ khuôn mặt",
  "Edit",
  "Nén ảnh",
  "Cắt ảnh",
  "Xoá nền",
];

for (const name of tools) {
  const rail = page.locator(`.rail-btn[aria-label="${name}"]`);
  if ((await rail.count()) > 0) {
    await rail.first().click();
  } else {
    await page.locator(`button[title="${name}"]`).first().click();
  }
  await page.waitForTimeout(250);
}

const seen = await page.evaluate(() => window.__emptySeen ?? []);

if (seen.length === 0) {
  console.log(`PASS  không nháy "Chưa có ảnh" qua ${tools.length} tool`);
} else {
  console.log(`FAIL  thấy ${seen.length} lần nháy "Chưa có ảnh"`);
}

await browser.close();
process.exit(seen.length === 0 ? 0 : 1);
