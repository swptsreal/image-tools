// v2.5 mobile/tablet: DesignDrawer full-screen, PageBar compact, không tràn ngang.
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
  usage: { used: 0, limit: 100, remaining: 100, resetAt: Date.now() + 86400000 },
};

const browser = await chromium.launch();

async function makePage(options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
  await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));
  return { context, page };
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

try {
  // ---------------- Phone 390×844
  const phone = await makePage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const p = phone.page;
  await p.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await p.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await p.waitForSelector(".design-drawer");
  await p.waitForTimeout(300);
  const drawerRect = await p.locator(".design-drawer").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) };
  });
  const overflow1 = await overflow(p);
  log(
    "Mobile: DesignDrawer full-screen, không tràn ngang",
    drawerRect.w >= 388 && drawerRect.w <= 392 && drawerRect.h >= 800 && overflow1 <= 0,
    `rect=${JSON.stringify(drawerRect)}, overflow=${overflow1}`,
  );

  // Tạo thiết kế từ tab Trang & kích thước
  await p.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await p.waitForTimeout(1100);
  const toggleVisible = await p.locator(".page-bar-toggle").isVisible();
  await p.locator(".page-bar-toggle").click();
  await p.waitForTimeout(300);
  const sheetVisible = await p.locator(".page-bar-sheet").isVisible();
  await p.locator(".page-bar-sheet").getByRole("button", { name: /Thêm trang/ }).click();
  await p.waitForTimeout(700);
  await p.locator(".page-bar-toggle").click();
  await p.waitForTimeout(250);
  const chips = await p.locator(".page-chip").count();
  log(
    "Mobile: PageBar compact + sheet thêm trang",
    toggleVisible && sheetVisible && chips === 2 && (await overflow(p)) <= 0,
    `toggle=${toggleVisible}, sheet=${sheetVisible}, chips=${chips}`,
  );

  // Mở DesignDrawer qua option "Thiết kế" trên thanh rail
  await p.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await p.waitForSelector(".design-drawer");
  await p.getByRole("tab", { name: "Mẫu", exact: true }).click();
  await p.waitForTimeout(500);
  const tplCols = await p.locator(".template-grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  const tplCards = await p.locator(".template-card").count();
  const overflow2 = await overflow(p);
  log(
    "Mobile: Template gallery 2 cột trong Drawer",
    tplCards >= 24 && tplCols === 2 && overflow2 <= 0,
    `cards=${tplCards}, cols=${tplCols}, overflow=${overflow2}`,
  );

  // Tài nguyên trong drawer mobile
  await p.getByRole("tab", { name: "Tài nguyên" }).click();
  await p.waitForTimeout(400);
  const resCards = await p.locator(".resource-card").count();
  const overflow3 = await overflow(p);
  log("Mobile: thư viện tài nguyên hiển thị, không tràn", resCards >= 50 && overflow3 <= 0, `cards=${resCards}, overflow=${overflow3}`);

  // Brand tab trên mobile
  await p.getByRole("tab", { name: "Brand" }).click();
  await p.waitForTimeout(300);
  const brandVisible = await p.getByLabel("Tên màu thương hiệu").isVisible();
  log("Mobile: Brand panel dùng được", brandVisible && (await overflow(p)) <= 0, `visible=${brandVisible}`);

  // Data tab: bảng CSV cuộn trong card, body không tràn
  await p.getByRole("tab", { name: "Dữ liệu" }).click();
  await p.getByLabel("Dữ liệu CSV").fill("Tên;Giá\n" + Array.from({ length: 10 }, (_, i) => `Sản phẩm ${i};${10000 + i * 1000}`).join("\n"));
  await p.waitForTimeout(300);
  const wrapScrolls = await p.locator(".csv-table-wrap").evaluate((el) => ({
    client: el.clientWidth,
    scroll: el.scrollWidth,
    overflowX: getComputedStyle(el).overflowX,
  }));
  log(
    "Mobile: bảng CSV cuộn ngang trong card, body không tràn",
    wrapScrolls.overflowX === "auto" && (await overflow(p)) <= 0,
    `wrap=${wrapScrolls.client}/${wrapScrolls.scroll}, bodyOverflow=${await overflow(p)}`,
  );

  await p.getByLabel("Đóng bảng thiết kế").click();
  await p.waitForTimeout(250);
  log("Mobile: nút đóng Drawer hoạt động", (await p.locator(".design-drawer").count()) === 0);

  await phone.context.close();

  // ---------------- Tablet 820×1180
  const tablet = await makePage({ viewport: { width: 820, height: 1180 } });
  const t = tablet.page;
  await t.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await t.waitForSelector(".canvas-shell");
  await t.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 600;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(0, 0, 900, 600);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "tablet.png", { type: "image/png" }));
    document.querySelector(".canvas-shell").dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
  });
  await t.waitForTimeout(1000);
  await t.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await t.waitForSelector(".design-drawer");
  await t.waitForTimeout(300);
  const tabletRect = await t.locator(".design-drawer").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  const overflowT = await overflow(t);
  log(
    "Tablet: DesignDrawer vừa viewport 820px, không tràn",
    tabletRect.w <= 820 && tabletRect.w >= 700 && overflowT <= 0,
    `rect=${JSON.stringify(tabletRect)}, overflow=${overflowT}`,
  );
  await t.keyboard.press("Escape");
  await t.waitForTimeout(250);
  log("Tablet: Escape đóng drawer", (await t.locator(".design-drawer").count()) === 0);
  await tablet.context.close();
} catch (err) {
  log("Kiểm thử mobile/tablet v2.5", false, err instanceof Error ? err.message.slice(0, 240) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
