// v2.4: layer style (stroke/shadow/glow/gradient overlay) + adjustment layer (HSL, Curves, preset, LUT .cube).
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
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));

async function storedOverlays() {
  await page.waitForTimeout(900);
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readonly");
      const request = tx.objectStore("pending").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const json = rows.map((r) => r.layersJson || "").find((j) => j.includes('"shape"')) || "[]";
    return JSON.parse(json).filter((l) => l.type !== "raster");
  });
}

function pixel(x, y) {
  return page.evaluate(
    ({ x, y }) => {
      const canvas = document.querySelector(".canvas-layer");
      if (!(canvas instanceof HTMLCanvasElement)) return null;
      const ctx = canvas.getContext("2d");
      return ctx ? [...ctx.getImageData(x, y, 1, 1).data] : null;
    },
    { x, y },
  );
}

try {
  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 800, 600);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "bg.png", { type: "image/png" }));
    document.querySelector(".canvas-shell").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.waitForFunction(() => document.querySelector(".canvas-frame canvas:not(.canvas-layer)")?.width === 800);
  await page.waitForTimeout(400);
  const box = await page.locator(".canvas-layer").first().boundingBox();
  const S = (x, y) => ({ x: box.x + (box.width * x) / 800, y: box.y + (box.height * y) / 600 });
  const drag = async (a, b, steps = 12) => {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps });
    await page.mouse.up();
    await page.waitForTimeout(300);
  };

  // Shape + styles
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  await drag(S(150, 140), S(350, 340));
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.waitForTimeout(200);
  // Kiểm tra 4 tab tách nội dung gọn theo nhóm.
  const drawGrid = await page.locator(".shape-grid").count();
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.waitForTimeout(120);
  const addOk =
    (await page.locator('select[aria-label="Chèn template"]').count()) === 1 &&
    (await page.locator(".shape-grid").count()) === 0;
  await page.getByRole("tab", { name: "Lớp" }).click();
  await page.waitForTimeout(120);
  const layerOk =
    (await page.locator('select[aria-label="Nhãn màu layer"]').count()) === 1 &&
    (await page.locator(".style-toggle").count()) === 0;
  await page.getByRole("tab", { name: "Hiệu ứng" }).click();
  await page.waitForTimeout(120);
  const effectsOk = (await page.locator(".style-toggle").count()) >= 1;
  log(
    "Edit 4 tab tách nội dung: Vẽ / Thêm / Lớp / Hiệu ứng",
    drawGrid === 1 && addOk && layerOk && effectsOk,
    `draw=${drawGrid} add=${addOk} layer=${layerOk} effects=${effectsOk}`,
  );
  for (const label of ["Viền ngoài (stroke)", "Bóng đổ (drop shadow)", "Quầng sáng (glow)", "Phủ gradient (gradient overlay)"]) {
    await page.locator("label.style-toggle", { hasText: label }).locator("input").check();
    await page.waitForTimeout(180);
  }
  await page.waitForTimeout(300);
  let overlays = await storedOverlays();
  const shape = overlays.find((l) => l.type === "shape");
  const keys = shape?.style ? Object.keys(shape.style).filter((k) => shape.style[k]) : [];
  const shadowPixel = await pixel(250, 356);
  const bgPixel = await pixel(650, 500);
  log(
    "Layer style: stroke + shadow + glow + gradient overlay",
    keys.includes("stroke") &&
      keys.includes("dropShadow") &&
      keys.includes("glow") &&
      keys.includes("gradientOverlay") &&
      shadowPixel && Math.abs(shadowPixel[0] - bgPixel[0]) + Math.abs(shadowPixel[1] - bgPixel[1]) + Math.abs(shadowPixel[2] - bgPixel[2]) >= 4,
    `keys=${keys.join(",")} bóng=${shadowPixel} nền=${bgPixel}`,
  );

  // Chuyển sang công cụ Chỉnh màu & filter, tab Lớp điều chỉnh.
  const editBodyText = await page.locator(".inspector-body").innerText();
  const editTabs = await page.locator(".edit-tabs .seg-tab").allTextContents();
  const editAdjustButtons = await page
    .locator(".inspector-body .adj-add-row button")
    .allTextContents();
  log(
    "Edit inspector chia 4 tab (Vẽ/Thêm/Lớp/Hiệu ứng), không có Điều chỉnh màu",
    editTabs.join("|") === "Vẽ|Thêm|Lớp|Hiệu ứng" &&
      !editBodyText.includes("Điều chỉnh màu") &&
      !editAdjustButtons.some((label) => /Curves|Levels|HSL|LUT/.test(label)),
    `tabs=${editTabs.join("|")} buttons=${editAdjustButtons.join(",")}`,
  );
  await page.locator('.quick-tool[title="Chỉnh màu & filter"]').click();
  await page.waitForSelector(".seg-tabs");
  await page.getByRole("tab", { name: "Lớp điều chỉnh" }).click();
  await page.waitForTimeout(350);
  const layersTabInfo = await page.evaluate(() => {
    const panel = document.querySelector(".adj-panel");
    const preset = document.querySelector('select[aria-label="Chọn preset"]');
    const body = panel ? panel.innerText : "";
    return {
      hasPanel: Boolean(panel),
      hasSelect: preset instanceof HTMLSelectElement,
      hasOldExplanation:
        body.includes("không phá huỷ") ||
        body.includes("không phá hoại") ||
        body.includes("Chọn lớp điều chỉnh trong danh sách") ||
        body.includes("Chọn một lớp điều chỉnh để sửa"),
      addButtons: panel?.querySelectorAll(".adj-add-row button").length ?? 0,
    };
  });
  log(
    "Lớp điều chỉnh gọn: bỏ text giải thích thừa, preset trong select",
    layersTabInfo.hasPanel &&
      layersTabInfo.hasSelect &&
      !layersTabInfo.hasOldExplanation &&
      layersTabInfo.addButtons >= 4,
    JSON.stringify(layersTabInfo),
  );

  // HSL adjustment
  await page.locator(".adj-add-row button", { hasText: "HSL" }).click();
  await page.waitForTimeout(350);
  await page.locator('input[aria-label="Hue"]').fill("90");
  await page.waitForTimeout(350);
  const shifted = await pixel(650, 120);
  overlays = await storedOverlays();
  let adjust = overlays.find((l) => l.type === "adjust");
  log(
    "Adjustment HSL đổi màu ảnh phía dưới",
    adjust?.adjustment === "hsl" &&
      adjust.params.hue === 90 &&
      shifted &&
      Math.abs(shifted[0] - 30) + Math.abs(shifted[2] - 138) > 20,
    `params=${JSON.stringify(adjust?.params)} pixel=${shifted}`,
  );

  // Preset đen trắng trên adjustment đang chọn (preset nằm trong select)
  await page.getByLabel("Chọn preset").selectOption("builtin-bw");
  await page.waitForTimeout(400);
  const gray = await pixel(650, 120);
  overlays = await storedOverlays();
  adjust = overlays.find((l) => l.type === "adjust");
  log(
    "Preset màu áp vào adjustment",
    adjust?.adjustment === "hsl" &&
      adjust.params.saturation === -100 &&
      gray &&
      Math.abs(gray[0] - gray[1]) <= 3 &&
      Math.abs(gray[1] - gray[2]) <= 3,
    `params=${JSON.stringify(adjust?.params)} pixel=${gray}`,
  );

  // Lưu preset người dùng từ adjustment đang chọn
  await page.locator('input[aria-label="Tên preset màu"]').fill("Preset v2.4");
  await page.locator(".section-card .measure-row button", { hasText: "Lưu" }).click();
  await page.waitForTimeout(350);
  const userPresets = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("it_color_presets_v1") || "[]"),
  );
  const presetOptionTexts = await page
    .locator('select[aria-label="Chọn preset"] option')
    .allTextContents();
  log(
    "Lưu preset màu người dùng trong tab Lớp điều chỉnh + có trong select",
    Array.isArray(userPresets) &&
      userPresets.some((p) => p.name === "Preset v2.4" && p.adjustment === "hsl") &&
      presetOptionTexts.includes("Preset v2.4"),
    `presets=${userPresets.map((p) => p.name).join(",")} select=${presetOptionTexts.join(",")}`,
  );

  // Curves: kéo điểm giữa
  await page.locator(".adj-add-row button", { hasText: "Curves" }).click();
  await page.waitForTimeout(350);
  await page.locator(".curve-editor").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  const curve = await page.locator(".curve-editor").boundingBox();
  if (curve) {
    await page.mouse.move(curve.x + curve.width / 2, curve.y + curve.height / 2);
    await page.mouse.down();
    await page.mouse.move(curve.x + curve.width / 2, curve.y + curve.height * 0.28, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(350);
  }
  overlays = await storedOverlays();
  const curveAdjust = overlays.filter((l) => l.type === "adjust").at(-1);
  const point = curveAdjust?.params?.points?.[2];
  log(
    "Adjustment Curves kéo điểm",
    Boolean(curve) && curveAdjust?.adjustment === "curves" && point && point[1] > 150,
    `point=${JSON.stringify(point)}`,
  );

  // LUT .cube (đảo màu)
  const cube = [
    "TITLE \"invert\"",
    "LUT_3D_SIZE 2",
    "1 1 1",
    "0 1 1",
    "1 0 1",
    "0 0 1",
    "1 1 0",
    "0 1 0",
    "1 0 0",
    "0 0 0",
  ].join("\n");
  const chooserPromise = page.waitForEvent("filechooser");
  await page.locator(".adj-add-row button", { hasText: "LUT .cube" }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: "invert.cube", mimeType: "text/plain", buffer: Buffer.from(cube) });
  await page.waitForTimeout(700);
  overlays = await storedOverlays();
  const lut = overlays.filter((l) => l.type === "adjust").find((l) => l.adjustment === "lut");
  const inverted = await pixel(650, 120);
  log(
    "Nhập LUT .cube tạo adjustment",
    lut?.params?.size === 2 && inverted && inverted[0] > 150,
    `size=${lut?.params?.size} pixel=${inverted}`,
  );

  await page.screenshot({ path: "C:/Users/sonpt1/AppData/Local/Temp/opencode/v24-adjust.png" });
} catch (err) {
  log("Kiểm thử adjustment/style", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
