// v2.5 W5: Data Merge CSV — preview, placeholder, nhiều trang, giữ template gốc, PDF/ZIP, lỗi.
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";
import { unzipSync } from "fflate";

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
const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));

const readProdRecords = () =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("image-tools", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return new Promise((res, rej) => {
      const tx = db.transaction("pending", "readonly");
      const rq = tx.objectStore("pending").getAll();
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
  });

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1000);
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Thêm chữ" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("Xin {{Tên}} - {{Giá}}");
  await page.waitForTimeout(800);

  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Dữ liệu" }).click();
  await page.waitForTimeout(300);

  const csv = '\uFEFFTên;Giá;Ghi chú\r\nAn;100;"Xin chào, An"\r\nBình;200;"Dòng 1\nDòng 2"\r\nChi;300;OK\r\n';
  await page.getByLabel("Dữ liệu CSV").fill(csv);
  await page.waitForTimeout(400);
  const hintText = await page.locator(".design-data-hint, .data-section").innerText().catch(() => "");
  const rows = await page.locator(".csv-table tbody tr").count();
  const headers = await page.locator(".csv-table thead th").allInnerTexts();
  log(
    "Parse CSV BOM + ; + quote/newline + preview bảng",
    rows === 3 && headers.join(",") === "Tên,Giá,Ghi chú" && hintText.includes("{{Tên}}") && hintText.includes("{{Giá}}"),
    `rows=${rows}, headers=${headers.join("|")}`,
  );

  await page.getByRole("button", { name: /Trộn dữ liệu/ }).click();
  await page.waitForTimeout(2000);
  const chips = (await page.locator(".page-chip").allInnerTexts()).map((t) => t.replace(/\n/g, " "));
  log(
    "Trộn CSV tạo thiết kế 3 trang mới",
    chips.length === 3 && chips[0].includes("An") && chips[1].includes("Bình") && chips[2].includes("Chi"),
    chips.join(" | "),
  );

  await page.waitForTimeout(1100);
  const records = await readProdRecords();
  const original = records.find((r) => (r.layersJson || "").includes("{{Tên}}"));
  const merged = records.find((r) => (r.pagesJson || "").includes("Xin An - 100"));
  let mergedOk = false;
  let mergedDetail = "";
  if (merged) {
    try {
      const pages = JSON.parse(merged.pagesJson);
      const texts = pages.map((pg) => {
        const layers = JSON.parse(pg.layersJson);
        const text = layers.find((l) => l.type === "text");
        return text?.text;
      });
      mergedOk = pages.length === 3 && texts[0] === "Xin An - 100" && texts[1] === "Xin Bình - 200" && texts[2] === "Xin Chi - 300";
      mergedDetail = texts.join(" | ");
    } catch (err) {
      mergedDetail = String(err);
    }
  }
  log(
    "Placeholder thay đúng từng trang + template gốc không đổi",
    Boolean(original) && mergedOk,
    `original=${Boolean(original)}, texts=${mergedDetail}`,
  );

  // Xuất PDF nhiều trang bằng DownloadButton
  await page.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
  await page.waitForSelector(".download-pop");
  await page.getByLabel("Preset kênh").selectOption("a4-print");
  await page.getByLabel("Phạm vi xuất").selectOption("all");
  await page.waitForTimeout(250);
  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất theo preset" }).click(),
  ]);
  const pdfBytes = new Uint8Array(await pdfDownload.path().then((p) => import("node:fs").then((fs) => fs.readFileSync(p))));
  const pdfDoc = await PDFDocument.load(pdfBytes);
  log(
    "Xuất PDF nhiều trang từ thiết kế CSV",
    pdfDownload.suggestedFilename().endsWith(".pdf") && pdfDoc.getPageCount() === 3,
    `${pdfDownload.suggestedFilename()} · pages=${pdfDoc.getPageCount()}`,
  );

  // Xuất ZIP ảnh tất cả trang
  await page.waitForTimeout(400);
  await page.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
  await page.waitForSelector(".download-pop");
  await page.getByLabel("Preset kênh").selectOption("instagram-square");
  await page.getByLabel("Định dạng xuất preset").selectOption("png");
  await page.getByLabel("Phạm vi xuất").selectOption("all");
  await page.waitForTimeout(250);
  const [zipDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất theo preset" }).click(),
  ]);
  const fsmod = await import("node:fs");
  const zipBytes = new Uint8Array(fsmod.readFileSync(await zipDownload.path()));
  const entries = Object.keys(unzipSync(zipBytes));
  log(
    "Xuất ZIP tất cả trang (3 ảnh PNG)",
    zipDownload.suggestedFilename().endsWith(".zip") && entries.length === 3 && entries.every((name) => name.endsWith(".png")),
    entries.join(", "),
  );

  // CSV lỗi thiếu quote đóng → báo lỗi, không tạo trang
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Dữ liệu" }).click();
  await page.getByLabel("Dữ liệu CSV").fill('Tên;Giá\n"An;100');
  await page.waitForTimeout(300);
  const errorText = await page.locator(".notice.error").innerText().catch(() => "");
  const mergeDisabled = await page.getByRole("button", { name: /Trộn dữ liệu/ }).isDisabled();
  log(
    "CSV lỗi báo thông báo tiếng Việt, chặn trộn",
    errorText.includes("nháy") && mergeDisabled,
    errorText || "no error",
  );
} catch (err) {
  log("Kiểm thử CSV merge", false, err instanceof Error ? err.message.slice(0, 240) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
