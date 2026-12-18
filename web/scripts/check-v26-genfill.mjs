// v2.6 Phase 2: Generative Fill theo vùng chọn (mock Gemini BYOK — 0đ, giữ nguyên 100% ngoài vùng chọn).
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

// Tạo ảnh màu vàng tươi (#facc15) làm output mock của Gemini để kiểm chứng pixel trong & ngoài vùng chọn.
await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

const [bgUrl, mockYellowB64] = await page.evaluate(() => {
  const mk = (fill) => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 300;
    const x = c.getContext("2d");
    x.fillStyle = fill;
    x.fillRect(0, 0, 400, 300);
    return c.toDataURL("image/png");
  };
  return [mk("#1e3a8a"), mk("#facc15").split(",")[1]];
});

let geminiCalls = 0;
let sentTwoImages = false;
await page.route("**generativelanguage.googleapis.com/**", async (route) => {
  geminiCalls++;
  const post = route.request().postDataJSON();
  const parts = post?.contents?.[0]?.parts ?? [];
  const imgs = parts.filter((p) => Boolean(p.inlineData));
  if (imgs.length >= 2) sentTwoImages = true;
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({
      candidates: [
        {
          content: {
            role: "model",
            parts: [{ inlineData: { mimeType: "image/png", data: mockYellowB64 } }],
          },
          finishReason: "STOP",
        },
      ],
    }),
  });
});

// Tải ảnh gốc xanh đậm (#1e3a8a).
const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "genfill.png",
  mimeType: "image/png",
  buffer: Buffer.from(bgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(800);

// Mở khoá key Gemini BYOK giả qua Agent Settings.
await page.getByRole("button", { name: "Trợ lý AI", exact: true }).click();
await page.waitForSelector(".agent-panel");
await page.locator('.agent-field input[type="password"]').first().fill("AQ.mock-genfill");
await page.locator('.agent-field input[type="password"]').nth(1).fill("pass123");
await page.getByRole("button", { name: /Lưu & mở khoá/ }).click();
await page.waitForSelector(".agent-compose textarea");
await page.keyboard.press("Escape");
await page.waitForTimeout(200);

// Tạo vùng chọn Marquee ở giữa ảnh (30%..70%).
await page.keyboard.press("m");
await page.waitForTimeout(150);
const box = await page.locator(".canvas-layer").first().boundingBox();
await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);

// Bấm nút "Điền AI" trên selection-bar → nhập prompt → tạo biến thể → chèn layer.
await page.getByRole("button", { name: /Điền AI/i }).click();
await page.waitForSelector(".genfill-modal");
await page.locator("#genfill-prompt").fill("Thêm khối vàng ở giữa");
await page.locator("#genfill-feather").fill("0");
await page.locator("#genfill-feather").dispatchEvent("input");
await page.getByRole("button", { name: /Điền bằng AI/i }).click();
await page.waitForSelector(".genfill-preview-img");
await page.getByRole("button", { name: "Chèn thành layer" }).click();
await page.waitForTimeout(600);

// Kiểm tra pixel TRONG vùng chọn (0.5, 0.5) chuyển sang vàng, NGOÀI vùng chọn (0.08, 0.08) vẫn giữ xanh đậm 100%!
const pixels = await page.evaluate(() => {
  const c = document.querySelector(".canvas-layer");
  const ctx = c.getContext("2d");
  const read = (fx, fy) => {
    const d = ctx.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  return { inside: read(0.5, 0.5), outside: read(0.08, 0.08) };
});

const genLayerCount = await page
  .locator(".layers-panel .layer-row")
  .filter({ hasText: "Gen Fill:" })
  .count();

log(
  "Gemini GenFill gửi 2 ảnh (context + mask)",
  geminiCalls === 1 && sentTwoImages,
  `calls=${geminiCalls} twoImgs=${sentTwoImages}`,
);
log(
  "Chèn layer GenFill chỉ thay đổi bên trong vùng chọn",
  genLayerCount === 1 &&
    pixels.inside[0] > 230 &&
    pixels.inside[1] > 180 &&
    pixels.outside[0] < 50 &&
    pixels.outside[2] > 110,
  `layer=${genLayerCount} inside=${pixels.inside} outside=${pixels.outside}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
