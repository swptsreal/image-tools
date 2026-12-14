// Vẽ trong Edit: bút/pen nhiều loại, nét dài mượt, gộp nét vào một layer,
// hình dựng sẵn (mũi tên/đường/cong/vuông/tròn…) kéo trực tiếp trên ảnh.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const STATE = {
  public: true,
  config: { fileTtlHours: 24, maxUploadMb: 25, avifMaxDim: 1200, dailyLimit: 100 },
  usage: { used: 0, limit: 100, remaining: 100, resetAt: 0 },
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.route("**/api/state", (route) => route.fulfill({ json: STATE }));
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 200)));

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
    return records.map((record) => record.layersJson ?? "");
  });
}

async function addImage(page) {
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 800, 600);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const file = new File([blob], "bg.png", { type: "image/png" });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    document.querySelector(".canvas-shell").dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
      }),
    );
  });
  await page.waitForFunction(
    () => {
      const canvas = document.querySelector(".canvas-frame canvas:not(.canvas-layer)");
      return canvas instanceof HTMLCanvasElement && canvas.width === 800;
    },
    undefined,
    { timeout: 15000 },
  );
  await page.waitForTimeout(250);
}

async function canvasBox(page) {
  const box = await page.locator(".canvas-layer").first().boundingBox();
  if (!box) throw new Error("không có canvas");
  return box;
}

async function drawStroke(page, from, to) {
  const box = await canvasBox(page);
  const at = (point) => ({
    x: box.x + box.width * point[0],
    y: box.y + box.height * point[1],
  });
  const a = at(from);
  const b = at(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 48 });
  return { release: () => page.mouse.up() };
}

function livePainted(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".canvas-live");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count++;
    return count;
  });
}

try {
  await page.goto(`${BASE}/watermark`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await addImage(page);

  const rows = () => page.locator(".layers-panel .layer-row").count();
  const before = await rows();

  // Brush nét dài: state không đổi trong lúc kéo, canvas preview có nét.
  await page.getByRole("button", { name: /^Vẽ tay$/ }).click();
  const stroke1 = await drawStroke(page, [0.2, 0.35], [0.8, 0.6]);
  const duringRows = await rows();
  const duringLive = await livePainted(page);
  await stroke1.release();
  await page.waitForTimeout(350);
  const afterBrush = await rows();

  // Đổi bút mực + select độ mờ 65%, vẽ nét thứ hai.
  await page.getByRole("button", { name: /^Bút mực$/ }).click();
  await page
    .locator('select[aria-label="Độ mờ nhanh"]')
    .selectOption("65");
  const stroke2 = await drawStroke(page, [0.25, 0.65], [0.75, 0.45]);
  await stroke2.release();
  await page.waitForTimeout(300);
  const afterPen = await rows();

  // Hình mũi tên kéo chéo lên phải (đảo hướng), rồi hình vuông.
  await page.getByRole("button", { name: /^Mũi tên$/ }).click();
  const arrow = await drawStroke(page, [0.65, 0.75], [0.85, 0.55]);
  await arrow.release();
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /^Vuông$/ }).click();
  const square = await drawStroke(page, [0.1, 0.1], [0.22, 0.24]);
  await square.release();
  await page.waitForTimeout(250);
  const afterShapes = await rows();

  const layerNames = await page.locator(".layers-panel .layer-row .layer-name").allTextContents();
  const shapeSelects = await page.locator('select[aria-label="Độ dày nhanh"] option').count();
  const opacitySelects = await page.locator('select[aria-label="Độ mờ nhanh"] option').count();

  await page.keyboard.press("Control+s");
  await page.waitForTimeout(700);
  const saved = await storedLayers(page);
  const savedLayers = saved.find((json) => json.includes('"draw"')) ?? "[]";
  let overlays = [];
  try {
    const parsed = JSON.parse(savedLayers);
    overlays = parsed.filter((layer) => layer.type !== "raster");
  } catch {
    overlays = [];
  }
  const drawLayers = overlays.filter((layer) => layer.type === "draw");
  const shapeLayers = overlays.filter((layer) => layer.type === "shape");
  const brushLayer = drawLayers[0];
  const pens = (brushLayer?.strokes ?? []).map((stroke) => stroke.pen);
  const strokeOpacity = brushLayer?.strokes?.[1]?.opacity;
  const arrowLayer = shapeLayers.find((layer) => layer.shape === "arrow");
  const squareLayer = shapeLayers.find((layer) => layer.shape === "square");
  const squareRatio =
    squareLayer && squareLayer.width === squareLayer.height ? "1:1" : "khác";

  const overlayPainted = await page.evaluate(() => {
    const canvas = document.querySelector(".canvas-layer");
    if (!(canvas instanceof HTMLCanvasElement)) return 0;
    const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!data) return 0;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 20) count++;
    return count;
  });

  const layerOk =
    before === 1 &&
    duringRows === 1 &&
    afterBrush === 2 &&
    afterPen === 2 &&
    afterShapes === 4 &&
    drawLayers.length === 1 &&
    shapeLayers.length === 2 &&
    pens.join(",") === "brush,pen";
  log(
    "Nét vẽ gộp một layer, không re-render khi kéo",
    layerOk,
    `rows=${before}/${duringRows}/${afterBrush}/${afterPen}/${afterShapes} draw=${drawLayers.length} shape=${shapeLayers.length} pens=${pens.join(",")}`,
  );

  log(
    "Nét đang vẽ nằm ở canvas preview",
    duringLive > 500 && overlayPainted > 1000,
    `live=${duringLive} overlay=${overlayPainted}`,
  );

  log(
    "Độ dày/độ mờ dạng input + select",
    shapeSelects >= 4 && opacitySelects >= 5 && strokeOpacity === 0.65,
    `widthOptions=${shapeSelects} opacityOptions=${opacitySelects} opacity=${strokeOpacity}`,
  );

  log(
    "Hình dựng sẵn: mũi tên + vuông",
    Boolean(arrowLayer) &&
      Boolean(squareLayer) &&
      arrowLayer?.invertY === true &&
      squareRatio === "1:1" &&
      layerNames.includes("Mũi tên") &&
      layerNames.includes("Vuông"),
    `names=${layerNames.join(",")} invertY=${arrowLayer?.invertY} square=${squareRatio}`,
  );

  // F5: layer vẽ tay + hình dựng sẵn phải khôi phục và render lại.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForFunction(
    () => {
      const canvas = document.querySelector(".canvas-layer");
      if (!(canvas instanceof HTMLCanvasElement)) return false;
      const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
      if (!data) return false;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 20) count++;
      return count > 1000;
    },
    undefined,
    { timeout: 15000 },
  );
  const restoredRows = await rows();
  const restoredNames = await page
    .locator(".layers-panel .layer-row .layer-name")
    .allTextContents();
  log(
    "F5 giữ layer vẽ tay + hình",
    restoredRows === 4 &&
      restoredNames.includes("Vẽ tay") &&
      restoredNames.includes("Mũi tên") &&
      restoredNames.includes("Vuông"),
    `rows=${restoredRows} names=${restoredNames.join(",")}`,
  );

  const readOverlays = async () => {
    const saved = await storedLayers(page);
    const json = saved.find((item) => item.includes('"shape"')) ?? "[]";
    try {
      return JSON.parse(json).filter((layer) => layer.type !== "raster");
    } catch {
      return [];
    }
  };
  const canvas = await canvasBox(page);
  const toScreen = (x, y) => ({
    x: canvas.x + (x / 800) * canvas.width,
    y: canvas.y + (y / 600) * canvas.height,
  });

  // Tẩy theo điểm: hình, sticker và nét vẽ chỉ bị khoét một phần.
  let current = await readOverlays();
  const squareToErase = current.find((layer) => layer.shape === "square");
  const eraseDrag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(350);
  };
  await page.getByRole("button", { name: /^Tẩy$/ }).click();
  await eraseDrag(
    toScreen(
      squareToErase.x + squareToErase.width * 0.2,
      squareToErase.y + squareToErase.height * 0.5,
    ),
    toScreen(
      squareToErase.x + squareToErase.width * 0.8,
      squareToErase.y + squareToErase.height * 0.5,
    ),
  );
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
  current = await readOverlays();
  const squareAfter = current.find((layer) => layer.shape === "square");
  const afterEraseRows = await rows();
  log(
    "Tẩy một phần hình",
    Boolean(squareAfter) &&
      (squareAfter.eraseHoles?.length ?? 0) > 0 &&
      current.some((layer) => layer.shape === "arrow") &&
      afterEraseRows === 4,
    `rows=${afterEraseRows} holes=${squareAfter?.eraseHoles?.length ?? 0}`,
  );

  await page.getByRole("button", { name: /^Thêm sticker Sao$/ }).click();
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
  current = await readOverlays();
  let sticker = current.find((layer) => layer.type === "sticker");
  await eraseDrag(
    toScreen(sticker.x + sticker.width * 0.3, sticker.y + sticker.height * 0.5),
    toScreen(sticker.x + sticker.width * 0.7, sticker.y + sticker.height * 0.5),
  );
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
  current = await readOverlays();
  sticker = current.find((layer) => layer.type === "sticker");
  log(
    "Tẩy một phần sticker",
    Boolean(sticker) && (sticker.eraseHoles?.length ?? 0) > 0 && (await rows()) === 5,
    `holes=${sticker?.eraseHoles?.length ?? 0}`,
  );

  const drawBefore = current.find((layer) => layer.type === "draw");
  const pointsBefore = (drawBefore?.strokes ?? []).reduce(
    (sum, stroke) => sum + stroke.points.length,
    0,
  );
  const firstStroke = (drawBefore?.strokes ?? []).find(
    (stroke) => stroke.points.length >= 2,
  );
  if (firstStroke) {
    const a = firstStroke.points[0];
    const b = firstStroke.points[firstStroke.points.length - 1];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = (-dy / length) * 40;
    const ny = (dx / length) * 40;
    await page
      .locator('input[aria-label="Độ dày (tuỳ chỉnh)"]')
      .fill("40");
    await eraseDrag(
      toScreen(mid.x - nx, mid.y - ny),
      toScreen(mid.x + nx, mid.y + ny),
    );
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(500);
    current = await readOverlays();
  }
  const drawAfter = current.find((layer) => layer.type === "draw");
  const pointsAfter = (drawAfter?.strokes ?? []).reduce(
    (sum, stroke) => sum + stroke.points.length,
    0,
  );
  log(
    "Tẩy một phần nét vẽ",
    Boolean(drawAfter) && pointsAfter < pointsBefore,
    `points=${pointsBefore} → ${pointsAfter} strokes=${(drawBefore?.strokes ?? [])
      .map((stroke) => stroke.points.length)
      .join(",")}`,
  );

  // Chọn + kéo di chuyển mũi tên, rồi xoay bằng tay nắm góc trên phải.
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  let arrowLayerNow = current.find((layer) => layer.shape === "arrow");
  const beforeMove = { x: arrowLayerNow.x, y: arrowLayerNow.y };
  const center = toScreen(
    arrowLayerNow.x + arrowLayerNow.width / 2,
    arrowLayerNow.y + arrowLayerNow.height / 2,
  );
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 40, center.y + 25, { steps: 24 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(450);
  current = await readOverlays();
  arrowLayerNow = current.find((layer) => layer.shape === "arrow");
  const moved = Math.abs(arrowLayerNow.x - beforeMove.x) > 10 || Math.abs(arrowLayerNow.y - beforeMove.y) > 10;

  const handle = toScreen(arrowLayerNow.x + arrowLayerNow.width, arrowLayerNow.y);
  const pivot = toScreen(
    arrowLayerNow.x + arrowLayerNow.width / 2,
    arrowLayerNow.y + arrowLayerNow.height / 2,
  );
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(pivot.x, pivot.y - arrowLayerNow.height, { steps: 20 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(450);
  current = await readOverlays();
  arrowLayerNow = current.find((layer) => layer.shape === "arrow");
  log(
    "Kéo di chuyển + tay nắm xoay",
    moved && Math.abs(Number(arrowLayerNow.rotation ?? 0)) > 5,
    `moved=${moved} rotation=${Number(arrowLayerNow.rotation ?? 0).toFixed(1)}`,
  );

  // Khung chọn + guide chỉ hiện ở chế độ Chọn; click ra ngoài ảnh thì bỏ chọn.
  const selectionPixels = () =>
    page.evaluate(() => {
      const canvas = document.querySelector(".canvas-layer");
      if (!(canvas instanceof HTMLCanvasElement)) return -1;
      const data = canvas
        .getContext("2d")
        ?.getImageData(0, 0, canvas.width, canvas.height).data;
      if (!data) return -1;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (
          data[i] > 60 &&
          data[i] < 140 &&
          data[i + 1] > 110 &&
          data[i + 1] < 175 &&
          data[i + 2] > 225
        ) {
          count++;
        }
      }
      return count;
    });
  const inSelect = await selectionPixels();
  await page.getByRole("button", { name: /^Vẽ tay$/ }).click();
  await page.waitForTimeout(250);
  const inBrush = await selectionPixels();
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.waitForTimeout(250);
  const backSelect = await selectionPixels();
  const shell = await page.locator(".canvas-shell").boundingBox();
  await page.mouse.click(shell.x + 20, shell.y + 20);
  await page.waitForTimeout(300);
  const afterOutside = await selectionPixels();
  log(
    "Khung chọn chỉ hiện ở chế độ Chọn",
    inSelect > 20 &&
      inBrush === 0 &&
      backSelect > 20 &&
      afterOutside === 0,
    `select=${inSelect} brush=${inBrush} back=${backSelect} outside=${afterOutside}`,
  );
} catch (err) {
  log("Vẽ trong Edit", false, String(err).slice(0, 200));
}

await browser.close();
const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
