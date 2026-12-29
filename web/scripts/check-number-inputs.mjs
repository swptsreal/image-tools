// Ô nhập số cho phép xoá trắng rồi gõ số mới (không bị kẹp về min/default khi đang gõ).
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const fixture = readFileSync(
  fileURLToPath(new URL("../../fixtures/test-64x64.png", import.meta.url)),
);
const state = {
  public: true,
  config: { fileTtlHours: 24, maxUploadMb: 25, avifMaxDim: 1200, dailyLimit: 100, perIpLimit: 60 },
  usage: { used: 0, limit: 100, remaining: 100, resetAt: Date.now() + 86400000 },
};

async function routeApi(target) {
  await target.route("**/api/state", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(state),
    }),
  );
  await target.route("**/api/jobs*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jobs: [] }) }),
  );
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  await routeApi(context);

  async function open(path) {
    const page = await context.newPage();
    page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 120)));
    await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".canvas-shell");
    return page;
  }

  async function uploadFixture(page) {
    await page.locator('input[type="file"]').last().setInputFiles({
      name: "fixture.png",
      mimeType: "image/png",
      buffer: fixture,
    });
    await page.waitForTimeout(700);
  }

  async function replaceValue(locator, text) {
    await locator.click();
    await pageKey(locator, "Control+A");
    await pageKey(locator, "Backspace");
    const cleared = await locator.inputValue();
    await locator.pressSequentially(text, { delay: 35 });
    const typed = await locator.inputValue();
    await locator.blur();
    const blurred = await locator.inputValue();
    return { cleared, typed, blurred };
  }

  async function pageKey(locator, key) {
    await locator.page().keyboard.press(key);
  }

  // NumberField (dùng chung: Grid, Collage, Canvas, Compose, Target KB…)
  {
    const page = await open("/vi/grid-split");
    await uploadFixture(page);
    const cols = page
      .locator(".inspector-body .field")
      .filter({ has: page.locator("label", { hasText: /^Số cột$/ }) })
      .locator("input");
    const before = await cols.inputValue();
    const res = await replaceValue(cols, "6");
    const action = await page.locator(".inspector-actions .btn-primary").innerText();
    log(
      "NumberField xoá trắng rồi nhập 6 (Số cột)",
      before === "3" && res.cleared === "" && res.typed === "6" && res.blurred === "6" && /6×3/.test(action),
      `before=${before} cleared=${JSON.stringify(res.cleared)} typed=${res.typed} blurred=${res.blurred} action=${action}`,
    );

    const outOfRange = await replaceValue(cols, "22");
    log(
      "NumberField gõ quá max vẫn gõ được, blur mới kẹp max=10",
      outOfRange.cleared === "" && outOfRange.typed === "22" && outOfRange.blurred === "10",
      `cleared=${JSON.stringify(outOfRange.cleared)} typed=${outOfRange.typed} blurred=${outOfRange.blurred}`,
    );
    await page.close();
  }

  // Target KB: đổi 300 -> 22
  {
    const page = await open("/vi/compress-to-size");
    await uploadFixture(page);
    const target = page
      .locator(".inspector-body .field")
      .filter({ has: page.locator("label", { hasText: /^Dung lượng mục tiêu$/ }) })
      .locator("input");
    const res = await replaceValue(target, "22");
    log(
      "NumberField đổi Dung lượng mục tiêu sang 22",
      res.cleared === "" && res.typed === "22" && res.blurred === "22",
      JSON.stringify(res),
    );
    await page.close();
  }

  // CanvasSizePanel: xoá trắng rồi nhập 22
  {
    const page = await open("/vi/canvas-size");
    await uploadFixture(page);
    const width = page.getByLabel("Chiều rộng canvas");
    const before = await width.inputValue();
    const res = await replaceValue(width, "22");
    log(
      "Chiều rộng canvas xoá trắng rồi nhập 22",
      before === "64" && res.cleared === "" && res.typed === "22" && res.blurred === "22",
      `before=${before} ${JSON.stringify(res)}`,
    );
    await page.close();
  }

  // EditorPage control dạng số: width ban đầu 0 (Tự động) -> gõ 22, rồi xoá về rỗng
  {
    const page = await open("/vi/resize-image");
    await uploadFixture(page);
    const width = page.locator("#c-width");
    const before = await width.inputValue();
    await width.click();
    await page.keyboard.type("22", { delay: 35 });
    const typed = await width.inputValue();
    await width.blur();
    const blurred = await width.inputValue();
    await width.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    const cleared = await width.inputValue();
    await width.blur();
    const afterClear = await width.inputValue();
    log(
      "Control số (Resize): nhập 22, xoá trắng quay lại Tự động",
      before === "" && typed === "22" && blurred === "22" && cleared === "" && afterClear === "",
      `before=${JSON.stringify(before)} typed=${typed} blurred=${blurred} cleared=${JSON.stringify(cleared)} afterClear=${JSON.stringify(afterClear)}`,
    );
    await page.close();
  }

  // DownloadButton: ô Rộng/Cao preset tự nhập
  {
    const page = await open("/vi/editor");
    await uploadFixture(page);
    await page.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
    await page.waitForSelector(".download-pop");
    const w = page.locator("#dl-w");
    const before = await w.inputValue();
    const res = await replaceValue(w, "900");
    log(
      "Download preset Rộng xoá 1080 rồi nhập 900",
      before === "1080" && res.cleared === "" && res.typed === "900" && res.blurred === "900",
      `before=${before} ${JSON.stringify(res)}`,
    );
    await page.close();
  }

  // ComposePanel: nhập số âm và số thập phân bằng bàn phím (context sạch)
  {
    const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await routeApi(fresh);
    const page = await fresh.newPage();
    page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 120)));
    await page.goto(`${BASE}/vi/editor`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".canvas-shell");
    await uploadFixture(page);
    await page.getByRole("tab", { name: "Thêm" }).click();
    await page.getByRole("button", { name: /^Thêm chữ$/ }).click();
    await page.waitForTimeout(350);
    await page.getByRole("tab", { name: "Thuộc tính" }).click();
    await page.waitForTimeout(150);
    const spacing = page.locator('input[aria-label="Giãn cách chữ (px)"]');
    const lineHeight = page.locator('input[aria-label="Chiều cao dòng"]');
    const spacingRes = await replaceValue(spacing, "-5");
    const lineHeightRes = await replaceValue(lineHeight, "2.5");
    log(
      "Compose nhập số âm (-5) và số thập phân (2.5)",
      spacingRes.cleared === "" &&
        spacingRes.typed === "-5" &&
        spacingRes.blurred === "-5" &&
        lineHeightRes.cleared === "" &&
        lineHeightRes.typed === "2.5" &&
        lineHeightRes.blurred === "2.5",
      `spacing=${JSON.stringify(spacingRes)} lineHeight=${JSON.stringify(lineHeightRes)}`,
    );
    await fresh.close();
  }
} catch (error) {
  log("Kiểm thử ô nhập số", false, String(error).slice(0, 300));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed > 0 ? 1 : 0);
