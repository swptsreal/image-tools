// v2.5 W6: SVG export vector/fallback, import sanitize, thư viện tài nguyên.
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
const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));
const externalRequests = [];
page.on("request", (req) => {
  if (/example\.com|evil\.test/.test(req.url())) externalRequests.push(req.url());
});
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));

const fs = await import("node:fs");

async function exportSvg() {
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất SVG trang này" }).click(),
  ]);
  return fs.readFileSync(await dl.path(), "utf8");
}

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.locator("#new-design-w").fill("900");
  await page.locator("#new-design-h").fill("600");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1000);

  // Thêm chữ + hình chữ nhật
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Thêm chữ" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("SVG TEST");
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Vẽ" }).click();
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  const box = await page.locator(".canvas-layer").first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.75, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(700);

  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Nhập/Xuất" }).click();
  await page.waitForTimeout(300);
  const svgVector = await exportSvg();
  const noExternal =
    !/href=["']https?:/i.test(svgVector) &&
    !svgVector.includes("http://example") &&
    !/<script/i.test(svgVector);
  log(
    "Xuất SVG vector cho text + shape",
    svgVector.includes("<svg") &&
      svgVector.includes('width="900"') &&
      svgVector.includes('height="600"') &&
      svgVector.includes("<text") &&
      svgVector.includes("SVG TEST") &&
      svgVector.includes("<rect") &&
      noExternal,
    `len=${svgVector.length}, text=${svgVector.includes("<text")}, rect=${svgVector.includes("<rect")}, image=${svgVector.includes("<image")}`,
  );

  // Bật layer style (stroke) → fallback raster toàn trang
  await page.getByLabel("Đóng bảng thiết kế").click();
  await page.getByRole("tab", { name: "Hiệu ứng" }).click();
  await page.locator("label.style-toggle", { hasText: "Viền ngoài (stroke)" }).locator("input").check();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Nhập/Xuất" }).click();
  await page.waitForTimeout(250);
  const svgComplex = await exportSvg();
  log(
    "Xuất SVG fallback raster khi có layer style",
    svgComplex.includes("<image") && svgComplex.includes("data:image/png;base64,") && !svgComplex.includes("<text"),
    `len=${svgComplex.length}`,
  );

  // Nhập SVG độc hại
  const evil = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" onload="window.__svgpwn=1">
    <script>window.__svgpwn=2</script>
    <foreignObject width="100" height="50"><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>
    <rect width="240" height="120" fill="#22c55e" onclick="window.__svgpwn=3"/>
    <image href="http://example.com/a.png" width="10" height="10"/>
    <text x="20" y="60" fill="#fff">SAFE</text>
  </svg>`;
  const layersBefore = await page.locator(".layers-panel .layer-row").count();
  await page.getByLabel("Nhập file SVG").setInputFiles({
    name: "evil.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(evil),
  });
  await page.waitForTimeout(1300);
  const layersAfter = await page.locator(".layers-panel .layer-row").count();
  const pwn = await page.evaluate(() => window.__svgpwn);
  await page.waitForTimeout(900);
  const savedSvg = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("image-tools", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const rows = await new Promise((res, rej) => {
      const tx = db.transaction("pending", "readonly");
      const rq = tx.objectStore("pending").getAll();
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    const layers = JSON.parse(rows[0]?.layersJson || "[]");
    const layer = layers.find((l) => l.svgSource);
    if (!layer) return null;
    const ref = String(layer.svgSource);
    if (!ref.startsWith("blob-ref://")) return null;
    const hash = ref.slice("blob-ref://".length);
    const bdb = await new Promise((res, rej) => {
      const r = indexedDB.open("image-tools-blobs", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const rec = await new Promise((res, rej) => {
      const tx = bdb.transaction("blobs", "readonly");
      const rq = tx.objectStore("blobs").get(hash);
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return rec?.blob ? await rec.blob.text() : null;
  });
  log(
    "Nhập SVG sanitize: bỏ script/onclick/foreignObject/URL ngoài",
    layersAfter === layersBefore + 1 &&
      pwn === undefined &&
      externalRequests.length === 0 &&
      Boolean(savedSvg) &&
      !/<script/i.test(savedSvg) &&
      !/onclick|onload/i.test(savedSvg) &&
      !/foreignObject/i.test(savedSvg) &&
      !/example\.com/i.test(savedSvg) &&
      savedSvg.includes("SAFE"),
    `layers=${layersBefore}→${layersAfter}, pwn=${pwn}, external=${externalRequests.length}, savedLen=${savedSvg?.length ?? 0}`,
  );

  // SVG dị dạng DOCTYPE bị từ chối
  await page.getByLabel("Nhập file SVG").setInputFiles({
    name: "doctype.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<!DOCTYPE svg [<!ENTITY xxe "x">]><svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>'),
  });
  await page.waitForTimeout(700);
  const layersAfterBad = await page.locator(".layers-panel .layer-row").count();
  log("SVG DOCTYPE/ENTITY bị từ chối", layersAfterBad === layersAfter, `layers=${layersAfterBad}`);

  // Thư viện tài nguyên: 50+ built-in, chèn icon, upload user resource, F5
  await page.getByRole("tab", { name: "Mẫu", exact: true }).click();
  await page.getByRole("tab", { name: "Tài nguyên" }).click();
  await page.waitForTimeout(500);
  const resCount = await page.locator(".resource-card").count();
  await page.getByLabel("Tìm tài nguyên").fill("sao");
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "Chèn Sao" }).click();
  await page.waitForTimeout(900);
  const layersAfterRes = await page.locator(".layers-panel .layer-row").count();
  log(
    "Thư viện tài nguyên ≥50 + chèn icon vào trang",
    resCount >= 50 && layersAfterRes === layersAfter + 1,
    `resources=${resCount}, layers=${layersAfter}→${layersAfterRes}`,
  );

  // Upload resource SVG của tôi
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.waitForSelector(".design-drawer");
  await page.getByRole("tab", { name: "Mẫu", exact: true }).click();
  await page.getByRole("tab", { name: "Tài nguyên" }).click();
  await page.waitForTimeout(300);
  const userResSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" rx="14" fill="currentColor"/></svg>`;
  await page.getByLabel("Tải lên tài nguyên SVG").setInputFiles({
    name: "badge-cua-toi.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(userResSvg),
  });
  await page.waitForTimeout(900);
  const hasUserRes = (await page.locator(".resource-card").allInnerTexts()).some((t) => t.includes("badge-cua-toi"));
  await page.getByLabel("Đóng bảng thiết kế").click();
  await page.waitForTimeout(1200);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1700);
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.waitForSelector(".design-drawer");
  await page.getByRole("tab", { name: "Mẫu", exact: true }).click();
  await page.getByRole("tab", { name: "Tài nguyên" }).click();
  await page.waitForTimeout(600);
  const hasUserResAfter = (await page.locator(".resource-card").allInnerTexts()).some((t) => t.includes("badge-cua-toi"));
  const importedLayerStill = await page.locator(".layers-panel .layer-row").count();
  log(
    "Tài nguyên user F5 còn + layer SVG nhập còn",
    hasUserRes && hasUserResAfter && importedLayerStill === layersAfterRes,
    `beforeReload=${hasUserRes}, afterReload=${hasUserResAfter}, layers=${importedLayerStill}`,
  );
} catch (err) {
  log("Kiểm thử SVG/tài nguyên", false, err instanceof Error ? err.message.slice(0, 260) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
