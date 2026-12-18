// v2.6 Phase 6: Tích hợp Command Palette, Rail (Chân dung + Hàng loạt), và Gemini Agent v2.6 tools (mock).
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

await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".editor");

// 1. Rail & Quick Toolbar có: Clone Stamp (riêng), Transform (3 tab), Chân dung (3 tab: Retouch|Vá mụn|Mờ mặt), Tiện ích (6 tab) & Batch Recipe.
const hasCloneRail = (await page.locator('.rail-btn[aria-label="Clone Stamp"]').count()) === 1;
const hasTransform = (await page.locator('.quick-tool[title="Transform"]').count()) === 1;
const hasPortrait = (await page.locator('.rail-btn[aria-label="Chân dung"]').count()) === 1;
const hasUtilities = (await page.locator('.rail-btn[aria-label="Tiện ích"]').count()) === 1;
const hasBatch = (await page.locator('.rail-btn[aria-label="Batch Recipe"]').count()) === 1;
const oldSeparateGone =
  (await page.locator('.rail-btn[aria-label="Ảnh thẻ"]').count()) === 0 &&
  (await page.locator('.rail-btn[aria-label="Ảnh sản phẩm"]').count()) === 0 &&
  (await page.locator('.rail-btn[aria-label="Clone & Vá mụn"]').count()) === 0 &&
  (await page.locator('.rail-btn[aria-label="Làm mờ khuôn mặt"]').count()) === 0 &&
  (await page.locator('.rail-btn[aria-label="Trích chữ (OCR)"]').count()) === 0 &&
  (await page.locator('.rail-btn[aria-label="Nền & khung"]').count()) === 0;

// Kiểm tra đủ tab bên trong 3 hub gộp:
await page.locator('.quick-tool[title="Transform"]').click();
await page.waitForTimeout(200);
const transformTabs = await page
  .getByRole("tablist", { name: "Công cụ Transform" })
  .getByRole("tab")
  .allTextContents();

await page.locator('.rail-btn[aria-label="Chân dung"]').click();
await page.waitForTimeout(200);
const portraitTabs = await page
  .getByRole("tablist", { name: "Công cụ Chân dung" })
  .getByRole("tab")
  .allTextContents();

await page.locator('.rail-btn[aria-label="Tiện ích"]').click();
await page.waitForTimeout(200);
const utilTabs = await page
  .getByRole("tablist", { name: "Công cụ Tiện ích" })
  .getByRole("tab")
  .allTextContents();

log(
  "Rail có Clone Stamp riêng + Transform (3), Chân dung (3), Tiện ích (6) & Batch",
  hasCloneRail &&
    hasTransform &&
    hasPortrait &&
    hasUtilities &&
    hasBatch &&
    oldSeparateGone &&
    transformTabs.length === 3 &&
    portraitTabs.join("|") === "Retouch|Vá mụn|Mờ mặt" &&
    utilTabs.length === 6,
  `cloneRail=${hasCloneRail} transform=${transformTabs.join("|")} portrait=${portraitTabs.join("|")} utils=${utilTabs.length}`,
);

// 2. Command Palette tìm không dấu "thay nen" → mở Xoá nền tab Thay nền.
await page.keyboard.press("Control+Shift+P");
await page.waitForSelector(".cmd-palette");
await page.locator(".cmd-input").fill("thay nen");
await page.waitForTimeout(150);
await page.keyboard.press("Enter");
await page.waitForTimeout(450);
const replaceSelected = await page
  .getByRole("tab", { name: "Thay nền" })
  .getAttribute("aria-selected");
log("Command Palette mở tab Thay nền", replaceSelected === "true", `selected=${replaceSelected}`);

// 3. Command Palette tìm "clone stamp" → mở rail tool riêng "Clone Stamp".
await page.keyboard.press("Control+Shift+P");
await page.waitForSelector(".cmd-palette");
await page.locator(".cmd-input").fill("clone stamp");
await page.waitForTimeout(150);
await page.keyboard.press("Enter");
await page.waitForTimeout(350);
const cloneTitle = await page.locator(".inspector-title").innerText();
const cloneRailActive = await page
  .locator('.rail-btn[aria-label="Clone Stamp"]')
  .getAttribute("aria-pressed");
log(
  "Command Palette mở rail tool Clone Stamp độc lập",
  /Clone Stamp/.test(cloneTitle) && cloneRailActive === "true",
  `title="${cloneTitle}" railActive=${cloneRailActive}`,
);

// 4. Kiểm tra Gemini Agent expose đủ 6 tool v2.6 (mock planner trả list_recipes + spot_heal).
const imgUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 200;
  c.height = 200;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#3b82f6";
  ctx.fillRect(0, 0, 200, 200);
  return c.toDataURL("image/png");
});
const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "agent26.png",
  mimeType: "image/png",
  buffer: Buffer.from(imgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(600);

let declaredToolNames = [];
let callCount = 0;
await page.route("**generativelanguage.googleapis.com/**", async (route) => {
  callCount++;
  const post = route.request().postDataJSON();
  const decls = post?.tools?.[0]?.functionDeclarations ?? [];
  if (decls.length > 0) declaredToolNames = decls.map((d) => d.name);

  const body =
    callCount === 1
      ? {
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  { functionCall: { name: "list_recipes", args: {} } },
                  {
                    functionCall: {
                      name: "spot_heal",
                      args: { points: [{ x: 100, y: 100 }], radius: 16 },
                    },
                  },
                ],
              },
              finishReason: "STOP",
            },
          ],
        }
      : {
          candidates: [
            {
              content: { role: "model", parts: [{ text: "Đã kiểm tra recipe và vá điểm." }] },
              finishReason: "STOP",
            },
          ],
        };
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  });
});

await page.getByRole("button", { name: "Trợ lý AI", exact: true }).click();
await page.waitForSelector(".agent-panel");
await page.locator('.agent-field input[type="password"]').first().fill("AQ.mock-v26");
await page.locator('.agent-field input[type="password"]').nth(1).fill("pass123");
await page.getByRole("button", { name: /Lưu & mở khoá/ }).click();
await page.waitForSelector(".agent-compose textarea");
await page.locator(".agent-compose textarea").fill("Liệt kê recipe và vá giữa ảnh");
await page.locator(".agent-send").click();
await page.getByRole("button", { name: /Đồng ý & tiếp tục/ }).click();
await page.waitForFunction(
  () => document.querySelector(".agent-body")?.textContent?.includes("Đã kiểm tra recipe"),
  undefined,
  { timeout: 15000 },
);

const expected6 = [
  "generative_fill",
  "replace_background",
  "spot_heal",
  "retouch_portrait",
  "list_recipes",
  "run_recipe",
];
const hasAll6 = expected6.every((n) => declaredToolNames.includes(n));
const retouchLayer = await page
  .locator(".layers-panel .layer-row")
  .filter({ hasText: "Retouch" })
  .count();
log(
  "Gemini Agent expose đủ 6 tool v2.6 (51 tổng) & chạy spot_heal",
  hasAll6 && declaredToolNames.length >= 51 && retouchLayer >= 1,
  `total=${declaredToolNames.length} retouchLayer=${retouchLayer}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
