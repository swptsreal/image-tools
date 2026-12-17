// v2.5 W2: Template Gallery, lưu mẫu, .itdesign roundtrip, file lỗi.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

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
async function makePage() {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));
  await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
  await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));
  return { context, page };
}

try {
  const { context, page } = await makePage();
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Mở thư viện mẫu từ trang chủ" }).click();
  await page.waitForSelector(".design-drawer");
  await page.waitForTimeout(700);
  const countAll = await page.locator(".template-card").count();
  log("Gallery mở từ Home, đủ ≥24 mẫu built-in", countAll >= 24, `cards=${countAll}`);

  // Tìm không dấu + chọn mẫu Sale
  await page.getByLabel("Tìm mẫu thiết kế").fill("sale");
  await page.waitForTimeout(300);
  const found = await page.locator(".template-card").allInnerTexts();
  await page.getByRole("button", { name: "Mẫu Sale 50%" }).click();
  await page.waitForTimeout(500);
  const selectedDetail = await page.locator(".template-detail").innerText();
  log(
    "Tìm mẫu không dấu + preview",
    found.length === 1 && found[0].includes("Sale 50%") && selectedDetail.includes("Sale 50%"),
    found.map((t) => t.replace(/\n/g, " ")).join(","),
  );

  // Dùng mẫu tạo design
  await page.getByRole("button", { name: "Dùng mẫu" }).click();
  await page.waitForTimeout(1600);
  const canvasW = await page.locator(".canvas-frame canvas").first().getAttribute("width");
  const layerRows = await page.locator(".layers-panel .layer-row").count();
  const filmCount = await page.locator(".film-item").count();
  log(
    "Dùng mẫu tạo thiết kế mới (1080px, nhiều layer)",
    canvasW === "1080" && layerRows >= 6 && filmCount >= 1,
    `w=${canvasW}, layers=${layerRows}, film=${filmCount}`,
  );

  // Lưu thành mẫu người dùng
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.waitForSelector(".design-drawer");
  await page.getByRole("button", { name: /Lưu thành mẫu/ }).click();
  await page.waitForTimeout(200);
  await page.getByLabel("Tên mẫu").fill("Mẫu Test Shop");
  await page.getByRole("button", { name: "Xác nhận lưu mẫu" }).click();
  await page.waitForTimeout(1000);
  const userCards = await page.locator(".template-card").allInnerTexts();
  log(
    "Lưu thiết kế thành mẫu (Của tôi)",
    userCards.some((t) => t.includes("Mẫu Test Shop")),
    userCards.slice(0, 3).map((t) => t.replace(/\n/g, " ")).join("|"),
  );

  // Xuất design .itdesign
  await page.getByLabel("Đóng bảng thiết kế").click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Nhập/Xuất" }).click();
  await page.waitForTimeout(300);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất thiết kế .itdesign" }).click(),
  ]);
  const designZip = readFileSync(await download.path());
  const isZip = designZip[0] === 0x50 && designZip[1] === 0x4b;
  log("Xuất thiết kế .itdesign", isZip && designZip.length > 1000, `${download.suggestedFilename()} · ${designZip.length}B`);

  // F5 giữ mẫu người dùng
  await page.waitForTimeout(1000);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Mẫu", exact: true }).click();
  await page.getByRole("tab", { name: "Của tôi" }).click();
  await page.waitForTimeout(500);
  const mineAfterReload = await page.locator(".template-card").allInnerTexts();
  log("F5 giữ mẫu Của tôi", mineAfterReload.some((t) => t.includes("Mẫu Test Shop")), mineAfterReload.map((t) => t.replace(/\n/g, " ")).join("|"));

  // Nhập .itdesign ở context sạch
  const clean = await makePage();
  await clean.page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await clean.page.waitForSelector(".canvas-shell");
  await clean.page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await clean.page.getByRole("tab", { name: "Nhập/Xuất" }).click();
  await clean.page.getByLabel("Nhập file thiết kế .itdesign").setInputFiles({
    name: "roundtrip.itdesign",
    mimeType: "application/zip",
    buffer: designZip,
  });
  await clean.page.waitForTimeout(1800);
  const importedCanvasW = await clean.page.locator(".canvas-frame canvas").first().getAttribute("width");
  const importedLayers = await clean.page.locator(".layers-panel .layer-row").count();
  log(
    "Nhập .itdesign context sạch khôi phục thiết kế",
    importedCanvasW === "1080" && importedLayers >= 6,
    `w=${importedCanvasW}, layers=${importedLayers}`,
  );

  // Nhập file hỏng → từ chối, không tạo design
  const filmBefore = await clean.page.locator(".film-item").count();
  await clean.page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await clean.page.getByRole("tab", { name: "Nhập/Xuất" }).click();
  await clean.page.getByLabel("Nhập file thiết kế .itdesign").setInputFiles({
    name: "bad.itdesign",
    mimeType: "application/zip",
    buffer: Buffer.from("not a real zip file"),
  });
  await clean.page.waitForTimeout(600);
  const filmAfter = await clean.page.locator(".film-item").count();
  const drawerStill = await clean.page.locator(".design-drawer").count();
  log("File .itdesign lỗi bị từ chối (không tạo rác)", filmAfter === filmBefore && drawerStill === 1, `film=${filmBefore}→${filmAfter}, drawer=${drawerStill}`);

  // Select "Chèn template" cũ vẫn tồn tại
  await clean.page.getByLabel("Đóng bảng thiết kế").click();
  await clean.page.getByRole("tab", { name: "Thêm" }).click();
  const legacyTpl = await clean.page.locator('select[aria-label="Chèn template"]').count();
  log("Giữ select Chèn template cũ trong tab Thêm", legacyTpl === 1, `count=${legacyTpl}`);

  await clean.context.close();
  await context.close();
} catch (err) {
  log("Kiểm thử template/.itdesign", false, err instanceof Error ? err.message.slice(0, 220) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
