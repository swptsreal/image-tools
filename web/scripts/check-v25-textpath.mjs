// v2.5 W7: Text on path — arc/circle/curve, slider, flip, undo, F5, export.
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
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));

const canvasHash = () =>
  page.evaluate(() => {
    const c = document.querySelector(".canvas-layer");
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let h = 2166136261;
    for (let i = 0; i < d.length; i += 7) {
      h ^= d[i];
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  });

const readSavedTextLayer = () =>
  page.evaluate(async () => {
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
    const row = rows.find((r) => (r.layersJson || "").includes("textPath"));
    if (!row) return null;
    const layers = JSON.parse(row.layersJson || "[]");
    return layers.find((l) => l.type === "text") || null;
  });

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.locator("#new-design-w").fill("900");
  await page.locator("#new-design-h").fill("900");
  await page.locator("#new-design-color").fill("#06101f");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1000);
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Thêm chữ" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator("#ov-text").fill("CHỮ CONG TIẾNG VIỆT");
  await page.waitForTimeout(700);
  await page.waitForFunction(() => document.querySelector(".canvas-frame canvas")?.width === 900);
  const straightHash = await canvasHash();

  await page.getByLabel("Kiểu đường chữ").selectOption("arc");
  await page.waitForTimeout(700);
  const arcHash = await canvasHash();
  await page.getByLabel("Bán kính đường chữ").fill("260");
  await page.waitForTimeout(700);
  const arcHash2 = await canvasHash();
  await page.getByLabel("Vị trí chữ trên đường").fill("35");
  await page.waitForTimeout(700);
  const arcHash3 = await canvasHash();
  await page.getByLabel("Lật hướng chữ").check();
  await page.waitForTimeout(700);
  const arcHash4 = await canvasHash();
  log(
    "Chữ cung tròn: đổi kiểu/bán kính/offset/lật đổi canvas",
    straightHash !== arcHash && arcHash !== arcHash2 && arcHash2 !== arcHash3 && arcHash3 !== arcHash4,
    `${straightHash} → ${arcHash} → ${arcHash2} → ${arcHash3} → ${arcHash4}`,
  );

  await page.getByLabel("Kiểu đường chữ").selectOption("circle");
  await page.waitForTimeout(800);
  const circleHash = await canvasHash();
  await page.getByLabel("Kiểu đường chữ").selectOption("curve");
  await page.waitForTimeout(800);
  const curveHash = await canvasHash();
  await page.getByLabel("Độ cong chữ").fill("-0.8");
  await page.waitForTimeout(800);
  const curveHash2 = await canvasHash();
  log(
    "Chữ vòng tròn + đường cong (đổi độ cong)",
    circleHash !== curveHash && curveHash !== curveHash2 && circleHash !== arcHash4,
    `circle=${circleHash}, curve=${curveHash}, curve2=${curveHash2}`,
  );

  // Undo trở về trạng thái trước đó (bend 0.5) — blur khỏi input range để shortcut chạy.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.waitForTimeout(200);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(900);
  const undoHash = await canvasHash();
  const afterUndoLayer = await page.evaluate(async () => {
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
    const row = rows.find((r) => (r.layersJson || "").includes("textPath"));
    if (!row) return null;
    const layers = JSON.parse(row.layersJson || "[]");
    const text = layers.find((l) => l.type === "text");
    return text ? { bend: text.textPath?.bend, text: text.text } : null;
  });
  log(
    "Undo thay đổi text path",
    Boolean(afterUndoLayer && Math.abs((afterUndoLayer.bend ?? 0) - 0.5) < 0.001 && afterUndoLayer.text === "CHỮ CONG TIẾNG VIỆT"),
    `${curveHash2} → undo ${undoHash} (${curveHash}) · bend=${afterUndoLayer?.bend}, text=${afterUndoLayer?.text}`,
  );

  // F5 giữ textPath + controls
  await page.waitForTimeout(1100);
  const saved = await readSavedTextLayer();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1800);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.waitForTimeout(300);
  const kindAfter = await page.getByLabel("Kiểu đường chữ").inputValue();
  const bendExists = await page.getByLabel("Độ cong chữ").count();
  const reloadHash = await canvasHash();
  log(
    "F5 giữ textPath (curve) + slider + render",
    Boolean(saved && saved.textPath?.kind === "curve") && kindAfter === "curve" && bendExists === 1 && reloadHash === undoHash,
    `saved=${saved?.textPath?.kind}/${saved?.textPath?.bend}, kind=${kindAfter}, hash=${reloadHash} vs ${undoHash}`,
  );

  // Export PNG qua preset tuỳ chỉnh 900x900
  await page.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
  await page.waitForSelector(".download-pop");
  await page.locator("#dl-w").fill("900");
  await page.locator("#dl-h").fill("900");
  await page.getByLabel("Định dạng xuất preset").selectOption("png");
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất theo preset" }).click(),
  ]);
  const fs = await import("node:fs");
  const buf = fs.readFileSync(await dl.path());
  log(
    "Xuất PNG 900×900 có text path",
    buf[0] === 0x89 && buf.readUInt32BE(16) === 900 && buf.readUInt32BE(20) === 900 && buf.length > 1000,
    `${dl.suggestedFilename()} · ${buf.length}B`,
  );
} catch (err) {
  log("Kiểm thử text path", false, err instanceof Error ? err.message.slice(0, 240) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
