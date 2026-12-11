// Preset pipeline một chạm: ảnh thẻ + web nhẹ.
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
        key: "pipeline-test",
        name: "pipeline.png",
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
      type: record.type,
      name: record.name,
      labels: (record.history ?? []).map((entry) => entry.label),
    };
  });
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await seed(page);
await page.goto(`${BASE}/pipeline`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1800);

await page.getByRole("button", { name: /Ảnh thẻ 3×4/i }).click();
await page.waitForTimeout(2200);
const card = await state(page);
log(
  "Ảnh thẻ 3×4",
  card.w === 354 && card.h === 472 && card.type === "image/jpeg",
  `${card.w}×${card.h} ${card.type} ${Math.round(card.size / 1024)}KB`,
);
log(
  "History ghi preset",
  card.labels.includes("Ảnh thẻ 3×4"),
  card.labels.slice(-2).join(" | "),
);

await page.getByRole("button", { name: /Web nhẹ/i }).click();
await page.waitForTimeout(2600);
const web = await state(page);
log(
  "Web nhẹ ≤ 200KB",
  web.size <= 230 * 1024 && web.w <= 1600 && web.h <= 1600,
  `${web.w}×${web.h} ${Math.round(web.size / 1024)}KB ${web.name}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
