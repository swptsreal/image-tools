// v2.5 W1: multi-page, PageBar, undo/F5, layer riêng theo trang.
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
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));
page.on("dialog", (dialog) => void dialog.accept());
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.locator("#new-design-w").fill("640");
  await page.locator("#new-design-h").fill("480");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1200);
  await page.waitForFunction(() => document.querySelector(".canvas-frame canvas")?.width === 640);

  const canvasFrame = page.locator(".canvas-frame canvas").first();
  const dims = [await canvasFrame.getAttribute("width"), await canvasFrame.getAttribute("height")];
  const chipCount1 = await page.locator(".page-chip").count();
  log(
    "Tạo thiết kế mới 640×480 + PageBar 1 trang",
    dims[0] === "640" && dims[1] === "480" && chipCount1 === 1 && (await page.locator(".page-bar").count()) === 1,
    `dims=${dims.join("x")}, chips=${chipCount1}`,
  );

  // Trang 1: thêm chữ PAGE-ONE
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Thêm chữ" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("PAGE-ONE");
  await page.waitForTimeout(300);

  const heightBefore = await page.locator(".canvas-shell").evaluate((el) => Math.round(el.getBoundingClientRect().height));
  // Thêm trang 2 + chữ PAGE-TWO
  await page.locator(".page-add").click();
  await page.waitForTimeout(800);
  const chipsAfterAdd = await page.locator(".page-chip").allInnerTexts();
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Thêm chữ" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("PAGE-TWO");
  await page.waitForTimeout(300);
  const heightAfter = await page.locator(".canvas-shell").evaluate((el) => Math.round(el.getBoundingClientRect().height));
  log(
    "Thêm trang + chữ riêng trang 2, PageBar không đổi layout",
    chipsAfterAdd.length === 2 &&
      chipsAfterAdd[1].includes("Trang 2") &&
      Math.abs(heightAfter - heightBefore) <= 1,
    `chips=${chipsAfterAdd.map((c) => c.replace(/\n/g, " ")).join("|")}, h=${heightBefore}→${heightAfter}`,
  );

  // Chuyển lại trang 1 → thấy PAGE-ONE, không thấy PAGE-TWO
  await page.locator(".page-chip").nth(0).click();
  await page.waitForTimeout(700);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.waitForTimeout(250);
  const p1Text = await page.locator("#ov-text").inputValue().catch(() => "");
  await page.locator(".page-chip").nth(1).click();
  await page.waitForTimeout(700);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.waitForTimeout(250);
  const p2Text = await page.locator("#ov-text").inputValue().catch(() => "");
  log("Layer tách biệt theo trang", p1Text === "PAGE-ONE" && p2Text === "PAGE-TWO", `p1=${p1Text}, p2=${p2Text}`);

  // Nhân bản trang đang active (Trang 2)
  await page.locator(".page-chip.active").click({ button: "right" });
  await page.getByRole("menuitem", { name: /Nhân bản trang/ }).click();
  await page.waitForTimeout(800);
  const chipsDup = await page.locator(".page-chip").count();
  // Đổi tên trang mới
  await page.locator(".page-chip.active").dblclick();
  await page.locator(".page-chip-input").fill("Bìa");
  await page.locator(".page-chip-input").press("Enter");
  await page.waitForTimeout(600);
  const renamed = (await page.locator(".page-chip").allInnerTexts()).some((t) => t.includes("Bìa"));
  // Đổi thứ tự sang trái
  await page.locator(".page-chip", { hasText: "Bìa" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /Di chuyển sang trái/ }).click();
  await page.waitForTimeout(600);
  const ordered = (await page.locator(".page-chip").allInnerTexts()).map((t) => t.replace(/\n/g, " "));
  log(
    "Nhân bản, đổi tên, đổi thứ tự trang",
    chipsDup === 3 && renamed && ordered[1]?.includes("Bìa"),
    `count=${chipsDup}, order=${ordered.join("|")}`,
  );

  // Xoá trang Bìa rồi undo
  await page.locator(".page-chip", { hasText: "Bìa" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Xoá trang$/ }).click();
  await page.waitForTimeout(700);
  const afterDelete = await page.locator(".page-chip").count();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(700);
  const afterUndo = await page.locator(".page-chip").count();
  log("Xoá trang + undo", afterDelete === 2 && afterUndo === 3, `delete=${afterDelete}, undo=${afterUndo}`);

  // F5 giữ trang
  await page.waitForTimeout(1100);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1800);
  const chipsReload = (await page.locator(".page-chip").allInnerTexts()).map((t) => t.replace(/\n/g, " "));
  const reloadW = await page.locator(".canvas-frame canvas").first().getAttribute("width");
  log(
    "F5 giữ đủ trang, thứ tự, kích thước",
    chipsReload.length === 3 && chipsReload.some((t) => t.includes("Bìa")) && reloadW === "640",
    `chips=${chipsReload.join("|")}, w=${reloadW}`,
  );

  // Shortcut Alt+PageDown/PageUp chuyển trang
  const activeBefore = await page.locator(".page-chip.active").innerText();
  await page.keyboard.press("Alt+PageDown");
  await page.waitForTimeout(500);
  const activeAfter = await page.locator(".page-chip.active").innerText();
  log("Alt+PageDown chuyển trang", activeBefore !== activeAfter, `${activeBefore.replace(/\n/g, " ")} → ${activeAfter.replace(/\n/g, " ")}`);

  // Ảnh thường upload không tạo từ thiết kế → PageBar ẩn; quay lại thiết kế → hiện
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(0, 0, 320, 200);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "normal.png", { type: "image/png" }));
    document.querySelector(".canvas-shell").dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
  });
  await page.waitForTimeout(1000);
  const titles = await page
    .locator(".filmstrip .film-item[title]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("title") || ""));
  const designTitle =
    titles.find((title) => title && title !== "normal.png" && title !== "Thêm ảnh") || "";
  await page.locator('.filmstrip .film-item[title="normal.png"]').click();
  await page.waitForTimeout(900);
  const normalBar = await page.locator(".page-bar").count();
  await page.keyboard.press("Control+Alt+N");
  await page.waitForTimeout(400);
  const normalBarAfterShortcut = await page.locator(".page-bar").count();
  await page.locator(`.filmstrip .film-item[title="${designTitle}"]`).click();
  await page.waitForTimeout(900);
  const designBar = await page.locator(".page-bar").count();
  const designChips = await page.locator(".page-chip").count();
  log(
    "PageBar chỉ hiện với thiết kế, ẩn với ảnh thường",
    normalBar === 0 && normalBarAfterShortcut === 0 && designBar === 1 && designChips === 3,
    `normal=${normalBar}/${normalBarAfterShortcut}, design=${designBar}, chips=${designChips}, titles=${titles.join(",")}`,
  );
} catch (err) {
  log("Kiểm thử multi-page", false, err instanceof Error ? err.message.slice(0, 200) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
