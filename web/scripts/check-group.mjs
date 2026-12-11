// Group isolation: opacity nhóm áp lên composite, không nhân từng layer.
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
  const bg = make(400, 300, "#ffffff");
  const red = make(120, 120, "#ff0000");
  const bgBlob = await new Promise((resolve) => bg.toBlob(resolve, "image/png"));
  const redUrl = red.toDataURL("image/png");
  const layer = (id) => ({
    id,
    type: "image",
    name: `${id}.png`,
    url: redUrl,
    x: 140,
    y: 90,
    width: 120,
    height: 120,
    opacity: 1,
    hidden: false,
    locked: false,
    groupId: "g1",
  });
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
    layer("a"),
    layer("b"),
  ]);
  const groupsJson = JSON.stringify([
    {
      id: "g1",
      name: "Nhóm đỏ",
      collapsed: false,
      hidden: false,
      locked: false,
      opacity: 0.5,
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
      key: "group-test",
      name: "group.png",
      type: "image/png",
      lastModified: Date.now(),
      size: bgBlob.size,
      blob: bgBlob,
      original: bgBlob,
      layersJson,
      groupsJson,
      activeLayerId: null,
      updatedAt: Date.now(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
});

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(2200);

const pixel = await page.evaluate(() => {
  const canvas = document.querySelector(".canvas-layer:not(.doc-layer)");
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  const data = canvas.getContext("2d")?.getImageData(200, 150, 1, 1).data;
  return data ? [...data] : null;
});

log(
  "Group opacity isolation",
  Boolean(pixel && pixel[0] > 240 && pixel[1] > 100 && pixel[1] < 160),
  pixel ? `rgb=${pixel.slice(0, 3).join(",")}` : "không có pixel",
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
