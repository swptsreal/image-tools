// Nhóm nhiều layer + di chuyển layer vào nhóm.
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
  const bgBlob = await new Promise((resolve) => bg.toBlob(resolve, "image/png"));
  const colors = ["#dc2626", "#16a34a", "#f59e0b"];
  const layers = colors.map((color, index) => ({
    id: `img-${index}`,
    type: "image",
    name: `${String.fromCharCode(97 + index)}.png`,
    url: make(60, 60, color).toDataURL("image/png"),
    x: 40 + index * 70,
    y: 60,
    width: 60,
    height: 60,
    opacity: 1,
    hidden: false,
    locked: false,
    groupId: null,
  }));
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
    ...layers,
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
      key: "grouping-test",
      name: "grouping.png",
      type: "image/png",
      lastModified: Date.now(),
      size: bgBlob.size,
      blob: bgBlob,
      original: bgBlob,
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

const state = () =>
  page.evaluate(async () => {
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
    const layers = JSON.parse(record.layersJson).filter((layer) => layer.groupId !== null || layer.type === "image");
    return {
      groups: JSON.parse(record.groupsJson),
      layers,
    };
  });

const rows = page.locator(".layer-dock .layer-row").filter({ hasNotText: "Background" });

// Chọn 2 layer, chuột phải → Nhóm 2 lớp.
await rows.nth(0).click();
await rows.nth(1).click({ modifiers: ["Control"] });
await rows.nth(1).click({ button: "right" });
await page.waitForSelector(".context-menu");
const menu = await page.locator(".context-menu-item").allTextContents();
await page.getByRole("menuitem", { name: /Nhóm 2 lớp/i }).click();
await page.waitForTimeout(700);
let current = await state();
const firstGroup = current.groups[0];
const grouped = current.layers.filter((layer) => layer.type === "image" && layer.groupId === firstGroup?.id);
log(
  "Chuột phải nhóm nhiều layer",
  menu.some((item) => item.includes("Nhóm 2 lớp")) &&
    current.groups.length === 1 &&
    grouped.length === 2,
  `groups=${current.groups.length} children=${grouped.length}`,
);

// Chọn group rồi kéo một layer con → cả nhóm di chuyển.
const groupHead = page.locator(".layer-group-head").filter({ hasText: "Nhóm 1" }).first();
await groupHead.click();
await page.waitForTimeout(300);
const groupControls = await page.locator('.layer-opacity input[aria-label="Độ mờ nhóm"]').count();
const beforeDrag = await state();
const canvasBox = await page.locator(".canvas-layer:not(.doc-layer)").first().boundingBox();
const dragScale = canvasBox.width / 400;
await page.mouse.move(canvasBox.x + 210 * dragScale, canvasBox.y + 90 * dragScale);
await page.mouse.down();
await page.mouse.move(
  canvasBox.x + 226 * dragScale,
  canvasBox.y + 106 * dragScale,
  { steps: 6 },
);
await page.mouse.up();
await page.waitForTimeout(700);
const afterDrag = await state();
const moved = ["a.png", "b.png", "c.png"].map((name) => {
  const before = beforeDrag.layers.find((layer) => layer.name === name);
  const after = afterDrag.layers.find((layer) => layer.name === name);
  return { name, dx: Math.round((after?.x ?? 0) - (before?.x ?? 0)), dy: Math.round((after?.y ?? 0) - (before?.y ?? 0)) };
});
const groupMoved = moved.filter((item) => item.dx > 10 && item.dy > 10);
log(
  "Chọn nhóm và kéo cả nhóm",
  groupControls === 1 && groupMoved.length === 2,
  `controls=${groupControls} moved=${JSON.stringify(moved)}`,
);

// Chọn layer còn lại, chuyển vào nhóm vừa tạo.
await rows.filter({ hasText: "a.png" }).click();
await rows.filter({ hasText: "a.png" }).click({ button: "right" });
await page.waitForSelector(".context-menu");
const moveMenu = await page.locator(".context-menu-item").allTextContents();
await page.getByRole("menuitem", { name: /Chuyển vào Nhóm 1/i }).click();
await page.waitForTimeout(700);
current = await state();
const allInside = current.layers.filter(
  (layer) => layer.type === "image" && layer.groupId === firstGroup?.id,
);
log(
  "Di chuyển layer vào nhóm",
  moveMenu.some((item) => item.includes("Chuyển vào Nhóm 1")) && allInside.length === 3,
  `children=${allInside.length} menu=${moveMenu.join(" | ")}`,
);

// Chọn cả 3, bấm nút Nhóm lớp → tạo nhóm mới cho tất cả.
await rows.nth(0).click();
await rows.nth(1).click({ modifiers: ["Control"] });
await rows.nth(2).click({ modifiers: ["Control"] });
await page.locator('[aria-label="Nhóm lớp"]').click();
await page.waitForTimeout(700);
current = await state();
const secondGroup = current.groups[1];
const inSecond = current.layers.filter(
  (layer) => layer.type === "image" && layer.groupId === secondGroup?.id,
);
log(
  "Nút Nhóm lớp gom nhiều layer",
  current.groups.length === 2 && inSecond.length === 3,
  `groups=${current.groups.length} children=${inSecond.length}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
