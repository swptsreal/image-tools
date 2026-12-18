// Ảnh thẻ có 2 tab; Cắt nhanh luôn dựng từ ảnh gốc, không cộng dồn.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function seed(page) {
  await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 800;
    const x = c.getContext("2d");
    const grad = x.createLinearGradient(0, 0, 1200, 800);
    grad.addColorStop(0, "#1e3a8a");
    grad.addColorStop(1, "#f97316");
    x.fillStyle = grad;
    x.fillRect(0, 0, 1200, 800);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    const layersJson = JSON.stringify([
      {
        id: "bg",
        type: "raster",
        name: "Background",
        hidden: false,
        locked: true,
        groupId: null,
        isBackground: true,
      },
    ]);
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("pending")) {
          database.createObjectStore("pending", { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      tx.objectStore("pending").clear();
      tx.objectStore("pending").put({
        key: "id-photo-test",
        name: "id-photo.png",
        type: "image/png",
        lastModified: Date.now(),
        size: blob.size,
        blob,
        layersJson,
        groupsJson: "[]",
        activeLayerId: null,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1800);
}

async function state(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readonly");
      const request = tx.objectStore("pending").getAll();
      request.onsuccess = () => resolve(request.result[0]);
      request.onerror = () => reject(request.error);
    });
    const bitmap = await createImageBitmap(record.blob);
    return {
      w: bitmap.width,
      h: bitmap.height,
      size: record.size,
      name: record.name,
      labels: (record.history ?? []).map((entry) => entry.label),
    };
  });
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await seed(page);
await page.goto(`${BASE}/id-photo`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1400);

const tabs = await page.locator('[aria-label="Cách cắt ảnh thẻ"] .seg-tab').allTextContents();
log("Hai tab trong ảnh thẻ", tabs.join(",") === "Cắt AI,Cắt nhanh", tabs.join(","));
log("Tab AI có control", (await page.locator("#c-size").count()) === 1);

await page.getByRole("tab", { name: "Cắt nhanh" }).click();
await page.waitForTimeout(500);
log(
  "Tab cắt nhanh thay control AI",
  (await page.locator("#c-size").count()) === 0 &&
    (await page.getByRole("button", { name: /Ảnh thẻ 3×4/i }).count()) === 1,
);

await page.getByRole("button", { name: /Ảnh thẻ 3×4/i }).click();
await page.waitForTimeout(2200);
const first = await state(page);
log("Cắt nhanh 3×4", first.w === 354 && first.h === 472, `${first.w}×${first.h}`);

// Web nhẹ phải dựng từ ảnh gốc 1200×800, không phải từ ảnh 354×472 vừa tạo.
// Reload để chắc ảnh gốc cũng được lưu qua F5.
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(2000);
await page.getByRole("tab", { name: "Cắt nhanh" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Web nhẹ/i }).click();
await page.waitForTimeout(2600);
const web = await state(page);
log(
  "Đổi size vẫn dùng ảnh gốc",
  web.w > 800 && web.h > 500 && web.w !== 354,
  `${web.w}×${web.h} ${Math.round(web.size / 1024)}KB`,
);

await page.getByRole("button", { name: /Ảnh thẻ 3×4/i }).click();
await page.waitForTimeout(2200);
const again = await state(page);
log(
  "Quay lại 3×4 vẫn đúng",
  again.w === 354 && again.h === 472 && again.labels.includes("Ảnh thẻ 3×4"),
  `${again.w}×${again.h}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
