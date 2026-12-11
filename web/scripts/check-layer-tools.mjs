// Tool client (Nén theo KB) xử lý riêng layer ảnh, preview toàn document.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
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

await page.evaluate(async () => {
  const make = (w, h, color) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d");
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    return c;
  };
  const bg = make(400, 300, "#1e3a8a");
  const layer = make(200, 100, "#dc2626");
  const bgBlob = await new Promise((resolve) => bg.toBlob(resolve, "image/png"));
  const layerUrl = layer.toDataURL("image/png");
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
      id: "img",
      type: "image",
      name: "layer.png",
      url: layerUrl,
      x: 100,
      y: 100,
      width: 200,
      height: 100,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: null,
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
      key: "layer-tool",
      name: "layer-tool.png",
      type: "image/png",
      lastModified: Date.now(),
      size: bgBlob.size,
      blob: bgBlob,
      original: bgBlob,
      layersJson,
      groupsJson: "[]",
      activeLayerId: "img",
      updatedAt: Date.now(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
});

await page.goto(`${BASE}/compress-to-size`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(2400);

const preview = await page.evaluate(() => {
  const canvas = document.querySelector(
    ".canvas-frame canvas:not(.canvas-layer):not(.canvas-overlay)",
  );
  return canvas instanceof HTMLCanvasElement
    ? { w: canvas.width, h: canvas.height }
    : null;
});
log(
  "Preview layer theo document",
  Boolean(preview && preview.w === 400 && preview.h === 300),
  preview ? `${preview.w}×${preview.h}` : "không có",
);

await page.locator(".inspector-actions").getByRole("button", { name: /^Nén ảnh$/i }).click();
await page.waitForTimeout(1800);

const state = await page.evaluate(async () => {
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
  const layers = JSON.parse(record.layersJson);
  const image = layers.find((layer) => layer.type === "image");
  return {
    bgW: bitmap.width,
    bgH: bitmap.height,
    image: Boolean(image),
    hidden: image?.hidden ?? true,
    urlChanged: image?.url?.length > 100,
  };
});
log(
  "Apply vào layer, không đổi Background",
  state.bgW === 400 && state.bgH === 300 && state.image && !state.hidden,
  `bg=${state.bgW}×${state.bgH} image=${state.image} hidden=${state.hidden} layerUrl=${state.urlChanged}`,
);

// Crop theo layer: canvas chỉ hiện layer, apply không đổi Background.
await page.goto(`${BASE}/crop-image`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1400);
const cropCanvas = await page.evaluate(() => {
  const canvas = document.querySelector(
    ".canvas-frame canvas:not(.canvas-layer):not(.canvas-overlay)",
  );
  return canvas instanceof HTMLCanvasElement
    ? { w: canvas.width, h: canvas.height }
    : null;
});
log(
  "Crop layer hiển thị riêng layer",
  Boolean(cropCanvas && cropCanvas.w === 200 && cropCanvas.h === 100),
  cropCanvas ? `${cropCanvas.w}×${cropCanvas.h}` : "không có",
);
await page.getByRole("button", { name: /^1:1$/ }).click();
await page.waitForTimeout(300);
await page.locator(".inspector-actions").getByRole("button", { name: /^Cắt ảnh$/i }).click();
await page.waitForTimeout(1600);
const cropped = await page.evaluate(async () => {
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
  const layers = JSON.parse(record.layersJson);
  const image = layers.find((layer) => layer.type === "image");
  return {
    bgW: bitmap.width,
    bgH: bitmap.height,
    image: Boolean(image),
    width: image?.width,
    height: image?.height,
  };
});
log(
  "Crop layer không đổi Background",
  cropped.bgW === 400 &&
    cropped.bgH === 300 &&
    cropped.image &&
    cropped.width === 200 &&
    cropped.height === 200,
  `bg=${cropped.bgW}×${cropped.bgH} layer=${cropped.width}×${cropped.height}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
