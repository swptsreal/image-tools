// v2.6 Phase 4: Retouch chân dung (Mịn da, sáng mặt, xoá mắt đỏ click tay, Undo).
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/portrait-retouch`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

// Tạo ảnh chân dung giả lập: tông da ấm (#e0ac69) + 1 điểm mắt đỏ rực (#dc1414) ở tâm.
const imgUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 360;
  c.height = 360;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e0ac69";
  ctx.fillRect(0, 0, 360, 360);
  // Hạt nhiễu da nhẹ để kiểm chứng mịn da.
  for (let y = 40; y < 320; y += 6) {
    for (let x = 40; x < 320; x += 6) {
      ctx.fillStyle = (x + y) % 12 === 0 ? "#c68e4d" : "#f1c27d";
      ctx.fillRect(x, y, 3, 3);
    }
  }
  // Điểm mắt đỏ ở chính giữa (180, 180).
  ctx.fillStyle = "#e61919";
  ctx.beginPath();
  ctx.arc(180, 180, 12, 0, Math.PI * 2);
  ctx.fill();
  return c.toDataURL("image/png");
});

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "portrait.png",
  mimeType: "image/png",
  buffer: Buffer.from(imgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(1200);

const readCenter = () =>
  page.evaluate(() => {
    const c = document.querySelector(".canvas-frame > canvas");
    const ctx = c.getContext("2d");
    const d = ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
    return [d[0], d[1], d[2]];
  });

const beforeRed = await readCenter();

// 1. Click điểm mắt đỏ tại tâm ảnh + tăng mịn da & sáng khuôn mặt → áp dụng.
await page.getByRole("button", { name: "Click điểm mắt đỏ" }).click();
const box = await page.locator(".canvas-layer").first().boundingBox();
await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
await page.locator("#p-skin").fill("65");
await page.locator("#p-skin").dispatchEvent("input");
await page.locator("#p-bright").fill("15");
await page.locator("#p-bright").dispatchEvent("input");
await page.waitForTimeout(700);

await page.getByRole("button", { name: "Áp dụng retouch" }).click();
await page.waitForTimeout(800);

const afterRed = await readCenter();
log(
  "Xoá mắt đỏ (click tay) & áp dụng Retouch chân dung",
  beforeRed[0] > 200 && beforeRed[1] < 50 && afterRed[0] < 90,
  `before=${beforeRed} after=${afterRed}`,
);

// 2. Undo khôi phục ảnh trước retouch.
await page.keyboard.press("Control+z");
await page.waitForTimeout(500);
const afterUndo = await readCenter();
log(
  "Undo khôi phục ảnh gốc trước retouch",
  afterUndo[0] > 200 && afterUndo[1] < 50,
  `afterUndo=${afterUndo}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
