// v2.5 W9: Command Palette, ShortcutHelp, Context Menu trang, DesignDrawer Escape.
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
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));

async function paletteRun(query, optionName) {
  await page.keyboard.press("Control+Shift+P");
  await page.waitForSelector(".cmd-palette");
  await page.locator(".cmd-input").fill(query);
  await page.waitForTimeout(250);
  const option = page.getByRole("option", { name: optionName });
  const count = await option.count();
  if (count > 0) await option.first().click();
  await page.waitForTimeout(600);
  return count;
}

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1000);

  // Command Palette: mở thư viện mẫu
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const tplCount = await paletteRun("thu vien mau", /Mở thư viện mẫu/);
  const drawerOpen = await page.locator(".design-drawer").count();
  const tabSelected = await page.getByRole("tab", { name: "Mẫu", exact: true }).getAttribute("aria-selected");
  log(
    "Command Palette: Mở thư viện mẫu (không dấu)",
    tplCount >= 1 && drawerOpen === 1 && tabSelected === "true",
    `options=${tplCount}, drawer=${drawerOpen}, tab=${tabSelected}`,
  );

  // Escape đóng drawer (capture phase)
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  log("Escape đóng DesignDrawer", (await page.locator(".design-drawer").count()) === 0);

  // Command Palette: thêm trang
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const addCount = await paletteRun("them trang", /Thêm trang trống/);
  const chips = await page.locator(".page-chip").count();
  log("Command Palette: Thêm trang trống", addCount >= 1 && chips === 2, `options=${addCount}, chips=${chips}`);

  // Command Palette mở đúng tab Brand / Dữ liệu / Nhập-Xuất
  const brandCount = await paletteRun("brand kit", /Mở Brand Kit/);
  const brandTab = await page.getByRole("tab", { name: "Brand" }).getAttribute("aria-selected");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const dataCount = await paletteRun("tron csv", /Trộn dữ liệu CSV/);
  const dataTab = await page.getByRole("tab", { name: "Dữ liệu" }).getAttribute("aria-selected");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  log(
    "Command Palette mở đúng tab Brand / Dữ liệu",
    brandCount >= 1 && brandTab === "true" && dataCount >= 1 && dataTab === "true",
    `brand=${brandTab}(${brandCount}), data=${dataTab}(${dataCount})`,
  );

  // Command Palette: xuất Shopee mở Download popover đúng preset
  const exportCount = await paletteRun("xuat shopee", /Xuất Shopee/);
  await page.waitForSelector(".download-pop");
  const presetValue = await page.locator("#dl-preset").inputValue();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  log(
    "Command Palette xuất Shopee mở Download popover preset",
    exportCount >= 1 && presetValue === "shopee" && (await page.locator(".download-pop").count()) === 0,
    `options=${exportCount}, preset=${presetValue}`,
  );

  // Context Menu trang: Magic Resize…
  await page.locator(".page-chip.active").click({ button: "right" });
  await page.waitForTimeout(200);
  const resizeItem = page.getByRole("menuitem", { name: /Magic Resize/ });
  const hasResizeItem = await resizeItem.count();
  await resizeItem.click();
  await page.waitForTimeout(400);
  const pagesTab = await page.getByRole("tab", { name: "Trang & kích thước" }).getAttribute("aria-selected");
  log(
    "Context Menu trang → Magic Resize mở đúng tab",
    hasResizeItem === 1 && pagesTab === "true",
    `item=${hasResizeItem}, tab=${pagesTab}`,
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  log("Escape đóng drawer lần 2", (await page.locator(".design-drawer").count()) === 0);

  // ShortcutHelp có phím trang mới
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press("?");
  await page.waitForTimeout(400);
  const helpText = await page.locator(".shortcut-card").innerText().catch(() => "");
  log(
    "ShortcutHelp có Trang sau / Thêm trang trống",
    helpText.includes("Trang sau") && helpText.includes("PageDown") && helpText.includes("Thêm trang trống"),
    helpText.slice(0, 120).replace(/\n/g, " | "),
  );
  await page.keyboard.press("Escape");
} catch (err) {
  log("Kiểm thử tích hợp v2.5", false, err instanceof Error ? err.message.slice(0, 240) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
