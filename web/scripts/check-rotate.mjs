// Quick tool xoay/lật bên phải; không còn tool Xoay/Lật bên trái.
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
      {
        id: "txt",
        type: "text",
        text: "ROTATE",
        x: 50,
        y: 50,
        fontSize: 40,
        color: "#FFFFFF",
        opacity: 1,
        bold: true,
        italic: false,
        shadow: false,
        background: null,
        hidden: false,
        locked: false,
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
        key: "rotate-test",
        name: "rotate.png",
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
    let blob = record.blob;
    if (!blob && record.blobHash) {
      const bdb = await new Promise((resolve, reject) => {
        const request = indexedDB.open("image-tools-blobs", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const blobRec = await new Promise((resolve, reject) => {
        const tx = bdb.transaction("blobs", "readonly");
        const request = tx.objectStore("blobs").get(record.blobHash);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      blob = blobRec?.blob;
    }
    const bitmap = await createImageBitmap(blob);
    const layers = JSON.parse(record.layersJson);
    const text = layers.find((layer) => layer.type === "text");
    return {
      w: bitmap.width,
      h: bitmap.height,
      rotation: text?.rotation ?? 0,
      mirror: Boolean(text?.mirror),
      x: text?.x,
      y: text?.y,
    };
  });
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await seed(page);

const leftTool = await page.locator('.quick-tools .quick-tool[title="Xoay & lật"]').count();
const rightButtons = await page
  .locator(
    '.toolbar-right button[aria-label="Xoay trái 90°"], .toolbar-right button[aria-label="Xoay phải 90°"], .toolbar-right button[aria-label="Lật ngang"], .toolbar-right button[aria-label="Lật dọc"]',
  )
  .count();
log("Bỏ tool Xoay/Lật bên trái", leftTool === 0, `left=${leftTool}`);
log("Giữ quick tool xoay/lật bên phải", rightButtons === 4, `right=${rightButtons}`);

const before = await state(page);
log("Ảnh gốc 400×200", before.w === 400 && before.h === 200, `${before.w}×${before.h}`);

await page.getByRole("button", { name: "Xoay phải 90°" }).click();
await page.waitForTimeout(2600);
const rotated = await state(page);
log(
  "Xoay phải 90° + layer",
  rotated.w === 200 && rotated.h === 400 && rotated.rotation === 90,
  `${rotated.w}×${rotated.h} rotation=${rotated.rotation} xy=${Math.round(rotated.x)},${Math.round(rotated.y)}`,
);

await page.getByRole("button", { name: "Lật ngang" }).click();
await page.waitForTimeout(2600);
const flipped = await state(page);
log(
  "Lật ngang + layer",
  flipped.w === 200 && flipped.h === 400 && flipped.mirror === true,
  `mirror=${flipped.mirror}`,
);

await page.keyboard.press("Control+z");
await page.waitForTimeout(800);
const undone = await state(page);
log(
  "Undo xoay/lật",
  undone.mirror === false && undone.rotation === 90,
  `mirror=${undone.mirror} rotation=${undone.rotation}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
