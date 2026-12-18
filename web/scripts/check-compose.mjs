// Chữ & logo trực tiếp: nhiều lớp, sửa nội dung, áp dụng vào ảnh.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function darkImage(page, w = 400, h = 200) {
  return page.evaluate(
    ({ w, h }) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d");
      x.fillStyle = "#1e3a8a";
      x.fillRect(0, 0, w, h);
      return c.toDataURL("image/png");
    },
    { w, h },
  );
}

async function storedLayers(page) {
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
    return records
      .map((record) => `${record.layersJson ?? ""}|${record.groupsJson ?? ""}`)
      .join("|");
  });
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
let downloads = 0;
page.on("download", () => downloads++);

// ---------------------------------------------------------------- chữ
try {
  await page.goto(`${BASE}/watermark`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  const dataUrl = await darkImage(page);
  await page.locator('.inspector-actions input[type="file"]').last().setInputFiles({
    name: "bg.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  });
  await page.waitForTimeout(1500);

  await page.getByRole("tab", { name: "Thêm" }).click();
  const button = await page.evaluate(() => {
    const button = document.querySelector('button[aria-label="Thêm chữ"]');
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  await page.getByRole("button", { name: /Thêm chữ/i }).click();
  await page.waitForTimeout(250);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("SHOP ABC");
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: /Thêm chữ/i }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("KHUYEN MAI 50%");
  await page.waitForTimeout(300);

  const layers = await page.locator(".layers-panel .layer-row").count();
  await page.getByRole("button", { name: /Nhóm lớp/i }).click();
  await page.waitForTimeout(250);
  const groups = await page.locator(".layer-group-head").count();
  const overlayPainted = await page.evaluate(() => {
    const canvas = document.querySelector(".canvas-layer");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 200) count++;
    return count;
  });

  await page.waitForTimeout(5600);
  const autoSaved = await storedLayers(page);
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(600);
  const saved = await storedLayers(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1800);
  const restored = await page.locator(".layers-panel .layer-row").count();
  log(
    "Chữ trực tiếp",
    layers >= 2 &&
      groups >= 1 &&
      overlayPainted > 100 &&
      autoSaved.includes("SHOP ABC") &&
      saved.includes("SHOP ABC") &&
      restored >= 2 &&
      downloads === 0,
    `lớp=${layers} nhóm=${groups} overlay=${overlayPainted} auto=${autoSaved.includes("SHOP ABC")} restored=${restored} download=${downloads}`,
  );
} catch (err) {
  log("Chữ trực tiếp", false, String(err).slice(0, 160));
}

// ---------------------------------------------------------------- logo
try {
  await page.goto(`${BASE}/watermark-logo`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  const clearAll = page.getByRole("button", { name: /Bỏ tất cả/i });
  if ((await clearAll.count()) > 0) {
    await clearAll.click();
    await page.waitForTimeout(500);
  }
  const dataUrl = await darkImage(page);
  await page.locator('.inspector-actions input[type="file"]').last().setInputFiles({
    name: "bg.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  });
  await page.waitForTimeout(900);

  const logoUrl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 80;
    c.height = 80;
    const x = c.getContext("2d");
    x.clearRect(0, 0, 80, 80);
    x.fillStyle = "#ef4444";
    x.beginPath();
    x.arc(40, 40, 36, 0, Math.PI * 2);
    x.fill();
    return c.toDataURL("image/png");
  });
  await page.locator('.inspector-body input[type="file"]').setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: Buffer.from(logoUrl.split(",")[1], "base64"),
  });
  await page.waitForTimeout(700);

  await page.keyboard.press("Control+s");
  await page.waitForTimeout(400);
  const red = await page.evaluate(() => {
    const canvas = document.querySelector(".canvas-layer");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 180 && data[i + 1] < 100 && data[i + 2] < 100) count++;
    }
    return count;
  });
  log("Logo trực tiếp", red > 100 && downloads === 0, `pixel đỏ=${red} download=${downloads}`);
} catch (err) {
  log("Logo trực tiếp", false, String(err).slice(0, 160));
}

// --------------------------------------------------------------- hình khối
try {
  const page3 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page3.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  await page3.goto(`${BASE}/watermark`, { waitUntil: "domcontentloaded" });
  await page3.waitForSelector(".canvas-shell");
  const dataUrl = await darkImage(page3);
  await page3.locator('.inspector-actions input[type="file"]').last().setInputFiles({
    name: "bg.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  });
  await page3.waitForTimeout(900);
  await page3.waitForFunction(() => Boolean(document.querySelector('.canvas-layer')), undefined, { timeout: 15000 });
  const box3 = await page3.locator(".canvas-layer").first().boundingBox();
  if (!box3) throw new Error("không có canvas");
  await page3.getByRole("button", { name: /^Chữ nhật$/ }).click();
  await page3.mouse.move(box3.x + box3.width * 0.25, box3.y + box3.height * 0.25);
  await page3.mouse.down();
  await page3.mouse.move(box3.x + box3.width * 0.7, box3.y + box3.height * 0.7, { steps: 10 });
  await page3.mouse.up();
  await page3.waitForTimeout(300);

  const hasLayer = (await page3.locator(".layer-row").count()) >= 1;
  await page3.keyboard.press("Control+s");
  await page3.waitForTimeout(400);
  const blue = await page3.evaluate(() => {
    const canvas = document.querySelector(".canvas-layer");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (Math.abs(data[i] - 91) < 20 && Math.abs(data[i + 1] - 140) < 20 && data[i + 2] > 220) {
        count++;
      }
    }
    return count;
  });
  log("Hình khối", hasLayer && blue > 100, `layer=${hasLayer} pixel xanh=${blue}`);
  await page3.close();
} catch (err) {
  log("Hình khối", false, String(err).slice(0, 160));
}

// ------------------------------------------------- sticker, template, brush, arrow
try {
  const page4 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page4.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  await page4.goto(`${BASE}/watermark`, { waitUntil: "domcontentloaded" });
  await page4.waitForSelector(".canvas-shell");
  const dataUrl = await darkImage(page4);
  await page4.locator('.inspector-actions input[type="file"]').last().setInputFiles({
    name: "bg.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  });
  await page4.waitForTimeout(900);

  await page4.getByRole("tab", { name: "Thêm" }).click();
  await page4
    .locator('select[aria-label="Chèn template"]')
    .selectOption("sale");
  await page4.waitForTimeout(250);
  await page4.getByRole("tab", { name: "Vẽ" }).click();
  await page4.getByRole("button", { name: /Thêm sticker Sao/i }).click();
  await page4.waitForTimeout(300);

  await page4.getByRole("button", { name: /^Vẽ tay$/ }).click();
  const box = await page4.locator(".canvas-layer").boundingBox();
  if (!box) throw new Error("không có canvas");
  await page4.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.7);
  await page4.mouse.down();
  await page4.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 8 });
  await page4.mouse.up();
  await page4.waitForTimeout(300);

  await page4.getByRole("button", { name: /^Chọn$/ }).click();
  await page4.getByRole("button", { name: /^Mũi tên$/ }).click();
  await page4.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.2);
  await page4.mouse.down();
  await page4.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.35, { steps: 10 });
  await page4.mouse.up();
  await page4.waitForTimeout(300);

  const layers = await page4.locator(".layers-panel .layer-row").count();
  await page4.keyboard.press("Control+s");
  await page4.waitForTimeout(500);
  const painted = await page4.evaluate(() => {
    const canvas = document.querySelector(".canvas-layer");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 20) count++;
    return count;
  });
  log(
    "Sticker + template + brush + arrow",
    layers >= 5 && painted > 200,
    `lớp=${layers} pixel khác nền=${painted}`,
  );
  await page4.close();
} catch (err) {
  log("Sticker + template + brush + arrow", false, String(err).slice(0, 160));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);

