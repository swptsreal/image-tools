// Giao diện di động/tablet: rail ngang ở đáy, canvas toàn màn, inspector bottom sheet,
// chạm để vẽ, pinch zoom và double-tap vừa khung.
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

async function makeContext(options) {
  const context = await browser.newContext(options);
  await context.route("**/api/state", (route) => route.fulfill({ json: STATE }));
  return context;
}

async function addImage(page) {
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 900, 600);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "bg.png", { type: "image/png" }));
    document.querySelector(".canvas-shell").dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
      }),
    );
  });
  await page.waitForFunction(
    () => document.querySelector(".canvas-frame canvas:not(.canvas-layer)")?.width === 900,
    undefined,
    { timeout: 15000 },
  );
  await page.waitForTimeout(350);
}

async function readStrokes(page) {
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
    const json = rows.map((row) => row.layersJson || "").find((item) => item.includes('"draw"')) || "[]";
    const draw = JSON.parse(json).find((layer) => layer.type === "draw");
    return draw ? draw.strokes.map((stroke) => stroke.points.length) : [];
  });
}

function touchClient(context, page) {
  return context.newCDPSession(page).then((client) => ({
    send: (type, points) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map((point) => ({
          x: point.x,
          y: point.y,
          id: point.id,
          radiusX: 5,
          radiusY: 5,
          force: 1,
        })),
      }),
  }));
}

try {
  // ------------------------------------------------------------ phone
  const mobile = await makeContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await mobile.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await addImage(page);

  const layout = await page.evaluate(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      return el ? el.getBoundingClientRect() : null;
    };
    const rail = rect(".rail");
    const shell = rect(".canvas-shell");
    const inspector = document.querySelector(".editor .inspector");
    const fab = document.querySelector(".inspector-fab");
    return {
      railBottom: rail ? Math.round(rail.bottom) : 0,
      railWidth: rail ? Math.round(rail.width) : 0,
      shellHeight: shell ? Math.round(shell.height) : 0,
      inspectorVisibility: inspector ? getComputedStyle(inspector).visibility : "",
      fabVisible: fab ? getComputedStyle(fab).display !== "none" : false,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  log(
    "Mobile: rail ngang dưới + canvas toàn màn + FAB",
    layout.railBottom >= 843 &&
      layout.railWidth >= 389 &&
      layout.shellHeight >= 320 &&
      layout.inspectorVisibility === "hidden" &&
      layout.fabVisible &&
      layout.overflow <= 0,
    JSON.stringify(layout),
  );

  await page.locator(".inspector-fab").click();
  await page.waitForTimeout(350);
  const sheet = await page.evaluate(() => {
    const el = document.querySelector(".editor .inspector");
    const body = document.querySelector(".inspector-body");
    const rect = el.getBoundingClientRect();
    return {
      visible: getComputedStyle(el).visibility === "visible",
      top: Math.round(rect.top),
      height: Math.round(rect.height),
      width: Math.round(rect.width),
      close: getComputedStyle(document.querySelector(".inspector-close")).display,
      backdrop: Boolean(document.querySelector(".inspector-backdrop")),
      bodyScrollable: body ? body.scrollHeight > body.clientHeight : false,
    };
  });
  log(
    "Mobile: mở inspector bottom sheet",
    sheet.visible && sheet.top > 40 && sheet.height >= 500 && sheet.width === 390 && sheet.close !== "none" && sheet.backdrop,
    JSON.stringify(sheet),
  );
  await page.locator(".inspector-backdrop").click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(300);
  const closedVisibility = await page.evaluate(
    () => getComputedStyle(document.querySelector(".editor .inspector")).visibility,
  );
  log("Mobile: chạm nền đóng sheet", closedVisibility === "hidden", `visibility=${closedVisibility}`);

  // v2.4: vùng chọn + tô màu + adjustment + layer style trên mobile.
  const mobileCanvasBox = await page.locator(".canvas-layer").first().boundingBox();
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  await page.waitForTimeout(200);
  await page.mouse.move(mobileCanvasBox.x + mobileCanvasBox.width * 0.2, mobileCanvasBox.y + mobileCanvasBox.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(mobileCanvasBox.x + mobileCanvasBox.width * 0.5, mobileCanvasBox.y + mobileCanvasBox.height * 0.55, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  const barInfo = await page.evaluate(() => {
    const bar = document.querySelector(".selection-bar");
    if (!bar) return null;
    const rect = bar.getBoundingClientRect();
    const buttons = [...bar.querySelectorAll("button")].map((button) => button.getBoundingClientRect().height);
    return {
      visible: rect.width > 0 && rect.height > 0,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      minBtn: buttons.length ? Math.round(Math.min(...buttons)) : 0,
      buttons: buttons.length,
      top: Math.round(rect.top),
    };
  });
  await page.getByRole("button", { name: /^Tô màu vùng chọn$/ }).click();
  await page.waitForTimeout(450);
  const rowsAfterFill = await page.locator(".layers-panel .layer-row").count();
  await page.locator(".inspector-fab").click();
  await page.waitForTimeout(350);
  const v24SheetTabs = await page.locator(".edit-tabs .seg-tab").allTextContents();
  await page.getByRole("tab", { name: "Hiệu ứng" }).click();
  await page.waitForTimeout(250);
  const v24Sheet = await page.evaluate(() => ({
    visible: getComputedStyle(document.querySelector(".editor .inspector")).visibility === "visible",
    styleToggles: document.querySelectorAll(".style-toggle").length,
    editAdjustButtons: [...document.querySelectorAll(".adj-add-row button")].map((el) => el.textContent?.trim() ?? ""),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  await page.locator(".inspector-close").click();
  await page.waitForTimeout(300);
  await page.locator('.quick-tool[title="Chỉnh màu & filter"]').click();
  await page.waitForSelector(".seg-tabs", { state: "attached" });
  await page.locator(".inspector-fab").click();
  await page.waitForTimeout(350);
  await page.getByRole("tab", { name: "Lớp điều chỉnh" }).click();
  await page.waitForTimeout(250);
  const adjustSheet = await page.evaluate(() => ({
    visible: getComputedStyle(document.querySelector(".editor .inspector")).visibility === "visible",
    adjButtons: document.querySelectorAll(".adj-add-row button").length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    tabs: document.querySelectorAll(".seg-tabs .seg-tab").length,
  }));
  await page.locator(".adj-add-row button", { hasText: "HSL" }).click();
  await page.waitForTimeout(450);
  const mobileLayers = await page.locator(".layers-panel .layer-row .layer-name").allTextContents();
  await page.locator(".inspector-close").click();
  await page.waitForTimeout(300);
  await page.locator('.rail-btn[aria-label="Edit"]').click();
  await page.waitForTimeout(350);
  log(
    "Mobile: vùng chọn + tô (Edit) + công cụ Chỉnh màu 2 tab (Lớp điều chỉnh HSL)",
    Boolean(
      barInfo &&
        barInfo.visible &&
        barInfo.buttons >= 5 &&
        barInfo.minBtn >= 30 &&
        barInfo.overflow <= 0 &&
        rowsAfterFill >= 2 &&
        v24Sheet.visible &&
        v24Sheet.styleToggles > 0 &&
        v24SheetTabs.join("|") === "Vẽ|Thêm|Hiệu ứng|Thuộc tính" &&
        !v24Sheet.editAdjustButtons.some((label) => /Curves|Levels|HSL|LUT/.test(label)) &&
        v24Sheet.overflow <= 0 &&
        adjustSheet.visible &&
        adjustSheet.tabs === 2 &&
        adjustSheet.adjButtons >= 4 &&
        adjustSheet.overflow <= 0 &&
        mobileLayers.some((name) => /HSL/.test(name)),
    ),
    `bar=${JSON.stringify(barInfo)} rows=${rowsAfterFill} editTabs=${v24SheetTabs.join("|")} editSheet=${JSON.stringify(v24Sheet)} adjustSheet=${JSON.stringify(adjustSheet)} layers=${mobileLayers.join(",")}`,
  );

  // Vẽ bằng cảm ứng.
  await page.locator('button[aria-label="Vẽ tay"]').click();
  await page.waitForTimeout(250);
  const box = await page.locator(".canvas-layer").first().boundingBox();
  const client = await touchClient(mobile, page);
  const point = (x, y, id = 1) => ({
    x: box.x + box.width * x,
    y: box.y + box.height * y,
    id,
  });
  const strokeStart = point(0.2, 0.35);
  const strokeEnd = point(0.7, 0.35);
  await client.send("touchStart", [strokeStart]);
  for (let i = 1; i <= 10; i++) {
    await client.send("touchMove", [
      {
        ...strokeStart,
        x: strokeStart.x + ((strokeEnd.x - strokeStart.x) * i) / 10,
        y: strokeStart.y + ((strokeEnd.y - strokeStart.y) * i) / 10,
      },
    ]);
  }
  await client.send("touchEnd", []);
  await page.waitForTimeout(250);
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
  const strokes = await readStrokes(page);
  log("Mobile: chạm kéo vẽ nét", strokes.length === 1 && strokes[0] >= 2, `strokes=${strokes.join(",")}`);

  // Pinch zoom, rồi double-tap vừa khung.
  const zoomBefore = await page.locator(".zoom-value").innerText();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const left = { x: cx - 40, y: cy, id: 1 };
  const right = { x: cx + 40, y: cy, id: 2 };
  await client.send("touchStart", [left, right]);
  for (let i = 1; i <= 6; i++) {
    await client.send("touchMove", [
      { ...left, x: left.x - i * 12 },
      { ...right, x: right.x + i * 12 },
    ]);
  }
  await client.send("touchEnd", []);
  await page.waitForTimeout(300);
  const zoomAfter = await page.locator(".zoom-value").innerText();
  await page.touchscreen.tap(cx, cy);
  await page.waitForTimeout(90);
  await page.touchscreen.tap(cx, cy);
  await page.waitForTimeout(300);
  const zoomFit = await page.locator(".zoom-value").innerText();
  log(
    "Mobile: pinch zoom + double-tap vừa khung",
    parseInt(zoomAfter, 10) > parseInt(zoomBefore, 10) && zoomFit === zoomBefore,
    `${zoomBefore} → ${zoomAfter} → ${zoomFit}`,
  );

  // Trang chủ không tràn ngang.
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".launcher, .tool-grid, .dropzone", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
  const homeOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  log("Mobile: trang chủ không tràn ngang", homeOverflow <= 0, `overflow=${homeOverflow}`);
  await mobile.close();

  // ------------------------------------------------------------ tablet
  const tablet = await makeContext({
    viewport: { width: 820, height: 1180 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const tabletPage = await tablet.newPage();
  await tabletPage.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await tabletPage.waitForSelector(".canvas-shell");
  await tabletPage.waitForTimeout(300);
  const tabletLayout = await tabletPage.evaluate(() => {
    const rail = document.querySelector(".rail").getBoundingClientRect();
    const shell = document.querySelector(".canvas-shell").getBoundingClientRect();
    const fab = document.querySelector(".inspector-fab");
    return {
      railBottom: Math.round(rail.bottom),
      railWidth: Math.round(rail.width),
      shellHeight: Math.round(shell.height),
      fabVisible: fab ? getComputedStyle(fab).display !== "none" : false,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  await tabletPage.locator(".inspector-fab").click();
  await tabletPage.waitForTimeout(350);
  const tabletSheet = await tabletPage.evaluate(() => {
    const el = document.querySelector(".editor .inspector");
    return { visible: getComputedStyle(el).visibility === "visible", width: Math.round(el.getBoundingClientRect().width) };
  });
  log(
    "Tablet: rail dưới + inspector sheet mở được",
    tabletLayout.railBottom >= 1179 &&
      tabletLayout.railWidth >= 819 &&
      tabletLayout.shellHeight >= 700 &&
      tabletLayout.fabVisible &&
      tabletLayout.overflow <= 0 &&
      tabletSheet.visible &&
      tabletSheet.width === 820,
    `${JSON.stringify(tabletLayout)} sheet=${JSON.stringify(tabletSheet)}`,
  );
  await tablet.close();

  // --------------------------------------------------- server tool (EditorPage)
  const serverCtx = await makeContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const serverPage = await serverCtx.newPage();
  await serverPage.goto(`${BASE}/resize-image`, { waitUntil: "domcontentloaded" });
  await serverPage.waitForSelector(".canvas-shell", { timeout: 10000 });
  await serverPage.waitForTimeout(300);
  const serverLayout = await serverPage.evaluate(() => {
    const fab = document.querySelector(".inspector-fab");
    const rail = document.querySelector(".rail").getBoundingClientRect();
    const shell = document.querySelector(".canvas-shell").getBoundingClientRect();
    return {
      fab: fab ? getComputedStyle(fab).display !== "none" : false,
      railBottom: Math.round(rail.bottom),
      shellHeight: Math.round(shell.height),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  await serverPage.locator(".inspector-fab").click();
  await serverPage.waitForTimeout(350);
  const serverSheet = await serverPage.evaluate(() => {
    const el = document.querySelector(".editor .inspector");
    return { visible: getComputedStyle(el).visibility === "visible", hasControls: Boolean(document.querySelector(".inspector-body .field")) };
  });
  log(
    "Mobile: tool server (EditorPage) dùng bottom sheet",
    serverLayout.fab && serverLayout.railBottom >= 843 && serverLayout.shellHeight >= 300 && serverLayout.overflow <= 0 && serverSheet.visible && serverSheet.hasControls,
    `${JSON.stringify(serverLayout)} sheet=${JSON.stringify(serverSheet)}`,
  );
  await serverCtx.close();

  // ------------------------------------------------------------ desktop
  const desktop = await makeContext({ viewport: { width: 1440, height: 900 } });
  const desktopPage = await desktop.newPage();
  await desktopPage.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await desktopPage.waitForSelector(".canvas-shell");
  await desktopPage.waitForTimeout(300);
  const desktopLayout = await desktopPage.evaluate(() => {
    const fab = document.querySelector(".inspector-fab");
    const inspector = document.querySelector(".editor .inspector");
    const rect = inspector.getBoundingClientRect();
    return {
      fab: fab ? getComputedStyle(fab).display : "",
      inspectorVisible: getComputedStyle(inspector).visibility === "visible",
      inspectorRight: Math.round(rect.right),
      inspectorWidth: Math.round(rect.width),
    };
  });
  log(
    "Desktop: giữ nguyên 2 cột, không có FAB",
    desktopLayout.fab === "none" &&
      desktopLayout.inspectorVisible &&
      desktopLayout.inspectorWidth === 320 &&
      desktopLayout.inspectorRight <= 1440,
    JSON.stringify(desktopLayout),
  );
  await desktop.close();
} catch (err) {
  log("Kiểm thử mobile/tablet", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
