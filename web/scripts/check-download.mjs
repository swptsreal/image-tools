// Download ở header: tải ảnh hiện tại + tải toàn bộ ZIP.
import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page
  .locator('input[type="file"]')
  .last()
  .setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: readFileSync(FIXTURE) },
    { name: "b.png", mimeType: "image/png", buffer: readFileSync(FIXTURE) },
  ]);
await page.waitForTimeout(900);

const header = page.locator(".topbar");
const trigger = header.getByRole("button", { name: /Tải xuống/i });
const triggerCount = await trigger.count();
await trigger.click();
await page.waitForSelector(".download-pop");
const popText = await page.locator(".download-pop").innerText();

const [zipDownload] = await Promise.all([
  page.waitForEvent("download", { timeout: 30000 }),
  page.getByRole("button", { name: /Tải tất cả 2 ảnh/i }).click(),
]);
const zipStream = await zipDownload.createReadStream();
const zipChunks = [];
for await (const chunk of zipStream) zipChunks.push(chunk);
const zipBuf = Buffer.concat(zipChunks);
const isZip = zipBuf[0] === 0x50 && zipBuf[1] === 0x4b;

await trigger.click();
await page.waitForSelector(".download-pop");
const [imgDownload] = await Promise.all([
  page.waitForEvent("download", { timeout: 30000 }),
  page.getByRole("button", { name: /Tải ảnh này/i }).click(),
]);
const imgStream = await imgDownload.createReadStream();
const imgChunks = [];
for await (const chunk of imgStream) imgChunks.push(chunk);
const imgBuf = Buffer.concat(imgChunks);
const isPng = imgBuf[0] === 0x89 && imgBuf[1] === 0x50;

const hasAll = popText.includes("Tải tất cả 2 ảnh");
const ok = triggerCount === 1 && hasAll && isZip && isPng;
console.log(
  ok
    ? "PASS  download ở header + tải toàn bộ ZIP"
    : `FAIL  trigger=${triggerCount} all=${hasAll} zip=${isZip} png=${isPng}`,
);

// Chọn định dạng WebP rồi tải tất cả → ảnh trong ZIP phải được chuyển sang WebP.
await trigger.click();
await page.waitForSelector(".download-pop");
await page.locator("#dl-format").selectOption("image/webp");
const [webpZipDownload] = await Promise.all([
  page.waitForEvent("download", { timeout: 30000 }),
  page.getByRole("button", { name: /Tải tất cả 2 ảnh/i }).click(),
]);
const webpZipBuf = new Uint8Array(readFileSync(await webpZipDownload.path()));
const webpEntries = unzipSync(webpZipBuf);
const webpNames = Object.keys(webpEntries);
const isWebpBytes = (bytes) => {
  if (!bytes || bytes.length < 12) return false;
  const tag = (start, end) =>
    String.fromCharCode(...bytes.slice(start, end));
  return tag(0, 4) === "RIFF" && tag(8, 12) === "WEBP";
};
const webpZipOk =
  webpNames.length === 2 &&
  webpNames.every((name) => name.endsWith(".webp")) &&
  Object.values(webpEntries).every(isWebpBytes);
console.log(
  webpZipOk
    ? "PASS  chọn WebP + tải tất cả → file trong ZIP là .webp đúng định dạng"
    : `FAIL  webpZip names=${webpNames.join(",")} magic=${Object.values(webpEntries).map(isWebpBytes).join(",")}`,
);

// Header phải tải preview chưa commit, không phải ảnh gốc.
const p2 = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
await p2.goto(`${BASE}/compress-to-size`, { waitUntil: "domcontentloaded" });
await p2.waitForSelector(".canvas-shell");
await p2
  .locator('.inspector-actions input[type="file"]')
  .last()
  .setInputFiles({ name: "p.png", mimeType: "image/png", buffer: readFileSync(FIXTURE) });
await p2.waitForTimeout(1600);
await p2.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
await p2.waitForSelector(".download-pop");
const [previewDownload] = await Promise.all([
  p2.waitForEvent("download", { timeout: 30000 }),
  p2.getByRole("button", { name: /Tải ảnh này/i }).click(),
]);
const pStream = await previewDownload.createReadStream();
const pChunks = [];
for await (const chunk of pStream) pChunks.push(chunk);
const pBuf = Buffer.concat(pChunks);
const previewOk = pBuf.length > 100 && pBuf.length < 2000;
console.log(
  previewOk
    ? "PASS  header tải preview đã nén, không phải ảnh gốc"
    : `FAIL  preview size=${pBuf.length}`,
);
await p2.close();

// Header cũng phải tải preview chữ/logo chưa commit.
const p3 = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
await p3.goto(`${BASE}/watermark`, { waitUntil: "domcontentloaded" });
await p3.waitForSelector(".canvas-shell");
await p3
  .locator('.inspector-actions input[type="file"]')
  .last()
  .setInputFiles({ name: "c.png", mimeType: "image/png", buffer: readFileSync(FIXTURE) });
await p3.waitForTimeout(900);
await p3.getByRole("tab", { name: "Thêm" }).click();
await p3.getByRole("button", { name: /Thêm chữ/i }).click();
await p3.waitForTimeout(1200);
await p3.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
await p3.waitForSelector(".download-pop");
const [composeDownload] = await Promise.all([
  p3.waitForEvent("download", { timeout: 30000 }),
  p3.getByRole("button", { name: /Tải ảnh này/i }).click(),
]);
const composeOk = composeDownload.suggestedFilename().includes("compose-preview");
console.log(
  composeOk
    ? "PASS  header tải preview chữ/logo chưa commit"
    : `FAIL  filename=${composeDownload.suggestedFilename()}`,
);
await p3.close();

await browser.close();
process.exit(ok && webpZipOk && previewOk && composeOk ? 0 : 1);
