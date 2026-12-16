// v2.4 tích hợp: ShortcutHelp, Command Palette, Context Menu LayerDock (style/mask/clip/color tag/merge down).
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

async function savedOverlays() {
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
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
    const json =
      rows
        .map((row) => row.layersJson || "")
        .find((item) =>
          item.includes('"shape"') ||
          item.includes('"text"') ||
          item.includes('"adjust"') ||
          item.includes('"image"'),
        ) || "[]";
    return JSON.parse(json).filter((layer) => layer.type !== "raster");
  });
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

  // 1. ShortcutHelp có phím tắt v2.4.
  await page.keyboard.press("Shift+Slash");
  await page.waitForSelector(".shortcut-overlay");
  const helpText = await page.locator(".shortcut-overlay").innerText();
  const helpOk = [
    /Vùng chọn chữ nhật/i,
    /Vùng chọn ellipse/i,
    /Vùng chọn lasso/i,
    /Magic wand/i,
    /Bỏ chọn vùng \/ lớp/i,
    /Gộp xuống/i,
    /Sao chép vùng chọn/i,
    /Tô màu vùng chọn/i,
  ].every((pattern) => pattern.test(helpText));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  const helpClosed = (await page.locator(".shortcut-overlay").count()) === 0;
  log("ShortcutHelp cập nhật phím tắt v2.4", helpOk && helpClosed, `help=${helpOk} closed=${helpClosed}`);

  // 2. Command Palette: chọn mode marquee (Edit) + thêm adjustment trong công cụ Chỉnh màu (tab Lớp điều chỉnh).
  await page.keyboard.press("Control+Shift+P");
  await page.waitForSelector(".cmd-palette");
  await page.locator(".cmd-input").fill("chon vung hinh chu nhat");
  await page.waitForTimeout(180);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  const marqueeBar = await page.locator(".selection-bar").isVisible();
  await page.keyboard.press("v");
  await page.waitForTimeout(200);
  const marqueeCleared = (await page.locator(".selection-bar").count()) === 0;

  await page.locator('.quick-tool[title="Chỉnh màu & filter"]').click();
  await page.waitForSelector(".seg-tabs");
  const tabInfo = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll(".seg-tabs .seg-tab")].map((el) => el.textContent?.trim()),
    filtersSelected: document.querySelector('.seg-tab[aria-selected="true"]')?.textContent?.trim(),
    histogram: Boolean(document.querySelector(".histogram-box")),
  }));
  await page.getByRole("tab", { name: "Lớp điều chỉnh" }).click();
  await page.waitForTimeout(250);
  await page.keyboard.press("Control+Shift+P");
  await page.waitForSelector(".cmd-palette");
  await page.locator(".cmd-input").fill("dieu chinh hsl");
  await page.waitForTimeout(180);
  const topHsl = await page.locator(".cmd-item").first().innerText();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
  let overlays = await savedOverlays();
  const hslLayer = overlays.find((layer) => layer.type === "adjust" && layer.adjustment === "hsl");
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(450);

  log(
    "Công cụ Chỉnh màu: 2 tab + Command Palette thêm adjustment HSL",
    tabInfo.tabs.join("|") === "Bộ lọc|Lớp điều chỉnh" &&
      tabInfo.filtersSelected === "Bộ lọc" &&
      tabInfo.histogram &&
      /HSL/i.test(topHsl) &&
      hslLayer?.params?.hue === 0 &&
      marqueeBar &&
      marqueeCleared,
    `tabs=${tabInfo.tabs.join("|")} filter=${tabInfo.filtersSelected} hist=${tabInfo.histogram} top=${topHsl.replace(/\s+/g, " ").trim().slice(0, 50)} adjust=${Boolean(hslLayer)} bar=${marqueeBar} cleared=${marqueeCleared}`,
  );

  // Trở lại Edit để kiểm tra Context Menu.
  await page.locator('.rail-btn[aria-label="Edit"]').click();
  await page.waitForSelector(".shape-grid");
  await page.waitForTimeout(350);

  // 3. Context Menu LayerDock: style copy/paste, color tag, lock alpha, mask, clipping, merge down.
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  const canvasBox = await page.locator(".canvas-layer").boundingBox();
  const S = (x, y) => ({ x: canvasBox.x + (canvasBox.width * x) / 800, y: canvasBox.y + (canvasBox.height * y) / 600 });
  async function drag(a, b, steps = 10) {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps });
    await page.mouse.up();
    await page.waitForTimeout(320);
  }
  await drag(S(150, 140), S(400, 360));
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /^Thêm chữ$/ }).click();
  await page.waitForTimeout(450);

  // Bật stroke cho text để copy style.
  await page.getByRole("tab", { name: "Hiệu ứng" }).click();
  await page.waitForTimeout(150);
  await page.locator("label.style-toggle", { hasText: "Viền ngoài (stroke)" }).locator("input").check();
  await page.waitForTimeout(300);

  const textRow = page.locator(".layer-row").filter({ hasText: "Nội dung mới" }).first();
  const shapeRow = page.locator(".layer-row").filter({ hasText: /Chữ nhật|rect/i }).first();
  await textRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  const menuText = await page.locator(".context-menu-item").allTextContents();
  const menuOk = [
    /Clipping mask/i,
    /Sao chép layer style/i,
    /Dán layer style/i,
    /Khoá alpha/i,
    /Nhãn màu layer/i,
    /Gộp xuống \(Merge down\)/i,
  ].every((pattern) => menuText.some((item) => pattern.test(item)));
  await page.getByRole("menuitem", { name: /Sao chép layer style/i }).click();
  await page.waitForTimeout(200);

  await shapeRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Dán layer style/i }).click();
  await page.waitForTimeout(350);
  overlays = await savedOverlays();
  const shape = overlays.find((layer) => layer.type === "shape");
  const shapeStyleOk = Boolean(shape?.style?.stroke);
  log("Context Menu: sao chép / dán layer style", menuOk && shapeStyleOk, `menu=${menuOk} styleStroke=${Boolean(shape?.style?.stroke)}`);

  await textRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Nhãn màu layer/i }).hover();
  await page.waitForSelector(".context-submenu");
  await page.getByRole("menuitem", { name: "Đỏ" }).click();
  await page.waitForTimeout(350);
  const redTags = await page.locator(".layer-tag-red").count();
  await textRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Khoá alpha/i }).click();
  await page.waitForTimeout(350);
  overlays = await savedOverlays();
  const textLayer = overlays.find((layer) => layer.type === "text");
  log(
    "Context Menu: nhãn màu + khoá alpha",
    redTags >= 1 && textLayer?.colorTag === "red" && textLayer?.lockAlpha === true,
    `tags=${redTags} colorTag=${textLayer?.colorTag} lockAlpha=${textLayer?.lockAlpha}`,
  );

  // Tạo mask từ vùng chọn rồi xoá mask qua context menu.
  await shapeRow.click();
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  await drag(S(180, 170), S(320, 300));
  await page.getByRole("button", { name: /^Mask$/ }).click();
  await page.waitForTimeout(450);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  overlays = await savedOverlays();
  const maskedShape = overlays.find((layer) => layer.type === "shape");
  const maskCreated = Boolean(maskedShape?.mask?.ref);
  await shapeRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  const maskMenu = await page.locator(".context-menu-item").allTextContents();
  await page.getByRole("menuitem", { name: /Xoá layer mask/i }).click();
  await page.waitForTimeout(350);
  overlays = await savedOverlays();
  const maskRemoved = !overlays.find((layer) => layer.type === "shape")?.mask?.ref;
  log(
    "Context Menu: xoá layer mask",
    maskCreated && maskMenu.some((item) => /Xoá layer mask/i.test(item)) && maskRemoved,
    `created=${maskCreated} removed=${maskRemoved}`,
  );

  // Clipping + merge down.
  await textRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Clipping mask/i }).click();
  await page.waitForTimeout(350);
  overlays = await savedOverlays();
  const clippedText = overlays.find((layer) => layer.type === "text");
  const clippedOk = Boolean(clippedText?.clippedTo) && clippedText.clippedTo === overlays.find((layer) => layer.type === "shape")?.id;
  await textRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Gộp xuống \(Merge down\)/i }).click();
  await page.waitForTimeout(900);
  overlays = await savedOverlays();
  const mergedOk = overlays.length === 1 && overlays[0]?.type === "image" && overlays[0]?.width === 800 && overlays[0]?.height === 600;
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(500);
  overlays = await savedOverlays();
  const undoMergeOk = overlays.length === 2 && overlays.some((layer) => layer.type === "text") && overlays.some((layer) => layer.type === "shape");
  log(
    "Context Menu: clipping mask + gộp xuống + undo",
    clippedOk && mergedOk && undoMergeOk,
    `clipped=${clippedOk} merged=${mergedOk} undo=${undoMergeOk} layers=${JSON.stringify(overlays.map((l) => [l.type, l.width, l.height]))}`,
  );
} catch (err) {
  log("Kiểm thử tích hợp v2.4", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
