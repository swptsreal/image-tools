// Thêm ảnh từ filmstrip thành layer riêng; opacity, F5, undo.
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
    const make = (w, h, color) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d");
      x.fillStyle = color;
      x.fillRect(0, 0, w, h);
      return c;
    };
    const blobOf = (canvas) =>
      new Promise((resolve) => canvas.toBlob(resolve, "image/png"));

    const main = await blobOf(make(400, 300, "#1e3a8a"));
    const tray = await blobOf(make(200, 100, "#dc2626"));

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
        key: "doc-main",
        name: "main.png",
        type: "image/png",
        lastModified: Date.now(),
        size: main.size,
        blob: main,
        original: main,
        layersJson,
        groupsJson: "[]",
        activeLayerId: null,
        updatedAt: Date.now(),
      });
      tx.objectStore("pending").put({
        key: "doc-tray",
        name: "tray.png",
        type: "image/png",
        lastModified: Date.now() + 1,
        size: tray.size,
        blob: tray,
        original: tray,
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
  await page.waitForTimeout(2000);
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
    const main = records.find((record) => record.key === "doc-main");
    return JSON.parse(main?.layersJson ?? "[]");
  });
}

function redPixels(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".canvas-layer:not(.doc-layer)");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 150 && data[i + 1] < 100 && data[i + 2] < 100 && data[i + 3] > 20) {
        count++;
      }
    }
    return count;
  });
}

function pixelAt(page, x, y) {
  return page.evaluate(
    ({ x, y }) => {
      const canvas = document.querySelector(".canvas-layer:not(.doc-layer)");
      if (!(canvas instanceof HTMLCanvasElement)) return null;
      const data = canvas.getContext("2d")?.getImageData(x, y, 1, 1).data;
      return data ? [...data] : null;
    },
    { x, y },
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await seed(page);
const trayCount = await page
  .locator(".filmstrip .film-item")
  .filter({ hasNotText: "+" })
  .count();
log("Khay ảnh có thumbnail", trayCount === 2, `thumbs=${trayCount}`);

await page.locator('.filmstrip .film-item[title="tray.png"]').click({ button: "right" });
await page.waitForSelector(".context-menu");
await page.getByRole("menuitem", { name: /Thêm vào layer/i }).click();
await page.waitForTimeout(900);
const afterAdd = await layers(page);
const image = afterAdd.find((layer) => layer.type === "image");
const overlayRed = await redPixels(page);
log(
  "Thêm ảnh thành layer",
  Boolean(image) && image.width > 0 && image.height > 0 && overlayRed > 500,
  image ? `${image.width}×${image.height} name=${image.name} red=${overlayRed}` : "không có layer",
);

const rowText = await page.locator(".layer-dock .layer-row").filter({ hasText: "tray.png" }).count();
log("LayerDock hiện layer ảnh", rowText === 1, `rows=${rowText}`);

// Smart guide: kéo lệch 4px rồi thả gần tâm canvas → snap về tâm.
const canvasBox = await page.locator(".canvas-layer:not(.doc-layer)").first().boundingBox();
const scale = canvasBox.width / 400;
const start = { x: canvasBox.x + 200 * scale, y: canvasBox.y + 150 * scale };
await page.mouse.move(start.x, start.y);
await page.mouse.down();
await page.mouse.move(start.x + 4 * scale, start.y + 4 * scale, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(700);
const snapped = (await layers(page)).find((layer) => layer.type === "image");
log(
  "Smart guide snap tâm",
  Boolean(snapped && Math.abs(snapped.x - 100) < 2 && Math.abs(snapped.y - 100) < 2),
  `x=${snapped?.x} y=${snapped?.y}`,
);

// Blend mode: multiply làm tối vùng ảnh trên nền xanh.
const beforePixel = await pixelAt(page, 200, 150);
await page.locator(".layer-blend select").selectOption("multiply");
await page.waitForTimeout(900);
const blendPixel = await pixelAt(page, 200, 150);
const blended = (await layers(page)).find((layer) => layer.type === "image");
log(
  "Blend mode multiply",
  Boolean(
    beforePixel &&
      blendPixel &&
      blended?.blendMode === "multiply" &&
      blendPixel[0] < beforePixel[0] * 0.7,
  ),
  `before=${beforePixel?.slice(0, 3).join(",")} after=${blendPixel?.slice(0, 3).join(",")}`,
);
await page.locator(".layer-blend select").selectOption("normal");
await page.waitForTimeout(700);

// Đổi opacity bằng range trong LayerDock.
await page.locator('.layer-dock .layer-row').filter({ hasText: "tray.png" }).first().click();
await page.waitForTimeout(300);
await page.locator('.layer-opacity input[type="range"]').evaluate((el) => {
  const input = el;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, "0.4");
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});
await page.waitForTimeout(900);
const faded = (await layers(page)).find((layer) => layer.type === "image");
log(
  "Đổi độ mờ riêng layer",
  Boolean(faded) && Math.abs(Number(faded.opacity) - 0.4) < 0.05,
  `opacity=${faded?.opacity}`,
);

await page.locator('.layer-opacity input[type="range"]').evaluate((el) => {
  const input = el;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, "1");
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});
await page.waitForTimeout(800);

// Snap cạnh trái vào mép canvas.
await page.mouse.move(start.x, start.y);
await page.mouse.down();
await page.mouse.move(start.x - 98 * scale, start.y, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(700);
const edgeSnapped = (await layers(page)).find((layer) => layer.type === "image");
log(
  "Smart guide snap cạnh",
  Boolean(edgeSnapped && Math.abs(edgeSnapped.x) < 2),
  `x=${edgeSnapped?.x}`,
);

// Layer style cho ảnh: viền + bóng đổ.
await page.getByRole("tab", { name: "Thuộc tính" }).click();
await page.waitForTimeout(150);
await page.getByLabel("Màu viền lớp ảnh").fill("#ff0000");
await page.getByRole("button", { name: /^Bóng đổ$/i }).click();
await page.waitForTimeout(700);
const styled = (await layers(page)).find((layer) => layer.type === "image");
log(
  "Layer style ảnh",
  Boolean(
    styled &&
      Number(styled.borderWidth) === 4 &&
      styled.borderColor === "#ff0000" &&
      styled.shadow === true,
  ),
  `border=${styled?.borderWidth} color=${styled?.borderColor} shadow=${styled?.shadow}`,
);

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(2200);
const restored = (await layers(page)).find((layer) => layer.type === "image");
const restoredRed = await redPixels(page);
log(
  "F5 giữ layer ảnh",
  Boolean(restored) && restored.name === "tray.png" && restoredRed > 100,
  `name=${restored?.name} red=${restoredRed}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
