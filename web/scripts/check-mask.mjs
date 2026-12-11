// Mask xoá nền non-destructive: render, restore F5, bỏ mask, undo.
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

const seeded = await page.evaluate(async () => {
  const bg = document.createElement("canvas");
  bg.width = 400;
  bg.height = 200;
  const bx = bg.getContext("2d");
  bx.fillStyle = "#1e3a8a";
  bx.fillRect(0, 0, 400, 200);

  const mask = document.createElement("canvas");
  mask.width = 400;
  mask.height = 200;
  const mx = mask.getContext("2d");
  mx.fillStyle = "#ffffff";
  mx.beginPath();
  mx.arc(200, 100, 60, 0, Math.PI * 2);
  mx.fill();

  const blob = await new Promise((resolve) => bg.toBlob(resolve, "image/png"));
  const maskUrl = mask.toDataURL("image/png");
  const layersJson = JSON.stringify([
    {
      id: "mask-bg",
      type: "raster",
      name: "Background",
      hidden: false,
      locked: true,
      groupId: null,
      isBackground: true,
      maskUrl,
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
      key: "mask-test",
      name: "mask.png",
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
  return { size: blob.size, maskLength: maskUrl.length };
});

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(2200);

const pixels = () =>
  page.evaluate(() => {
    const canvas = document.querySelector(
      ".canvas-frame canvas:not(.canvas-layer):not(.canvas-overlay)",
    );
    if (!(canvas instanceof HTMLCanvasElement)) return null;
    const ctx = canvas.getContext("2d");
    const corner = ctx.getImageData(2, 2, 1, 1).data;
    const center = ctx.getImageData(200, 100, 1, 1).data;
    return { corner: corner[3], center: center[3], w: canvas.width, h: canvas.height };
  });

const restored = await pixels();
const chip = await page.locator(".mask-chip").count();
log(
  "Mask render + F5 restore",
  Boolean(restored && restored.corner === 0 && restored.center > 200 && chip === 1),
  `cornerA=${restored?.corner} centerA=${restored?.center} chip=${chip} seed=${seeded.size}B`,
);

await page.locator(".mask-chip").click();
await page.waitForTimeout(900);
const removed = await pixels();
log(
  "Bỏ mask khôi phục nền",
  Boolean(removed && removed.corner === 255 && removed.center > 200),
  `cornerA=${removed?.corner}`,
);

await page.keyboard.press("Control+z");
await page.waitForTimeout(900);
const undone = await pixels();
const chipBack = await page.locator(".mask-chip").count();
log(
  "Undo trả lại mask",
  Boolean(undone && undone.corner === 0 && chipBack === 1),
  `cornerA=${undone?.corner} chip=${chipBack}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
