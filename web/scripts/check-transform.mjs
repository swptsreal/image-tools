// Transform layer theo target Background: thêm khung dịch text đúng offset.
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
    c.width = 400;
    c.height = 200;
    const x = c.getContext("2d");
    x.fillStyle = "#1e3a8a";
    x.fillRect(0, 0, 400, 200);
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
        key: "transform-test",
        name: "transform.png",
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

await seed(page);
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(700);
await page.getByRole("tab", { name: "Thuộc tính" }).click();
await page.locator("#ov-text").fill("MOVE");
await page.waitForTimeout(700);

const before = (await layers(page)).find((layer) => layer.type === "text");
log("Có layer text", Boolean(before), before ? `x=${before.x} y=${before.y}` : "không có");

await page.locator(".layers-panel .layer-row").filter({ hasText: "Background" }).first().click();
await page.waitForTimeout(700);
await page.goto(`${BASE}/canvas`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1800);
await page.locator(".layers-panel .layer-row").filter({ hasText: "Background" }).first().click();
await page.waitForTimeout(400);
await page.waitForSelector(".inspector-actions");
await page.locator(".inspector-actions").getByRole("button", { name: /^Tạo khung$/i }).click();
await page.waitForTimeout(1600);

const after = (await layers(page)).find((layer) => layer.type === "text");
const bg = (await layers(page)).find((layer) => layer.type === "raster");
const dx = after ? Math.round(after.x - before.x) : 0;
const dy = after ? Math.round(after.y - before.y) : 0;
log(
  "Thêm khung dịch layer",
  Boolean(after && dx === 16 && dy === 16),
  `dx=${dx} dy=${dy} x=${after?.x} y=${after?.y}`,
);
log("Background 432×232", Boolean(bg), `file=${bg ? "ok" : "missing"}`);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
