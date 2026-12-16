// v2.4 tích hợp Gemini Agent (mock, không gọi API thật): schema tool mới + luồng selection/mask/style/text/guide/merge.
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
await page.route("**generativelanguage.googleapis.com/**", (route) => route.abort("blockedbyclient"));

let plannerCalls = 0;
let declaredTools = [];
let realCalls = 0;

const batch1 = [
  ["select_region", { shape: "rect", x: 100, y: 100, width: 220, height: 160 }],
  ["fill_selection", { mode: "solid" }],
  ["add_adjustment_layer", { adjustment: "hsl", hue: 140, saturation: 15, lightness: 0, name: "Tint AI" }],
  ["add_guide", { axis: "x", pos: 240 }],
  ["add_guide", { axis: "y", pos: 180 }],
  ["add_shape_layer", { shape: "rect", x: 40, y: 40, width: 160, height: 120, fill: "#22c55e" }],
  ["create_layer_mask", { shape: "ellipse", x: 45, y: 45, width: 150, height: 110, feather: 2 }],
];
const batch2 = [
  ["set_layer_style", { strokeEnabled: true, strokeColor: "#ff0000", strokeWidth: 5, glowEnabled: true, glowColor: "#00ffff" }],
  ["add_text_layer", { text: "AI v2.4", x: 300, y: 180, fontSize: 72, color: "#ffffff" }],
  [
    "set_text_style",
    {
      fontId: "georgia",
      fontWeight: 700,
      letterSpacing: 4,
      lineHeight: 1.5,
      boxWidth: 320,
      autoFit: true,
      textAlign: "center",
    },
  ],
  ["toggle_clip", {}],
];
const batch3 = [
  ["merge_down", {}],
  ["delete_selection", {}],
  ["clear_guides", {}],
];

await page.route("**/models/*:generateContent", async (route) => {
  if (route.request().method() === "OPTIONS") {
    await route.fulfill({
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "x-goog-api-key,content-type",
      },
    });
    return;
  }
  if (/flash-image/.test(route.request().url())) {
    realCalls += 1;
    await route.abort("blockedbyclient");
    return;
  }
  plannerCalls += 1;
  const post = route.request().postDataJSON();
  if (plannerCalls === 1) {
    for (const tool of post?.tools ?? []) {
      const decls = tool?.functionDeclarations ?? tool?.function_declarations ?? [];
      for (const decl of decls) {
        if (typeof decl?.name === "string") declaredTools.push(decl.name);
      }
    }
  }
  let body;
  const batch =
    plannerCalls === 1 ? batch1 : plannerCalls === 3 ? batch2 : plannerCalls === 5 ? batch3 : null;
  if (batch) {
    body = {
      candidates: [
        {
          content: {
            role: "model",
            parts: batch.map(([name, args]) => ({ functionCall: { name, args } })),
          },
          finishReason: "STOP",
        },
      ],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80 },
    };
  } else {
    const text =
      plannerCalls === 2
        ? "Da xong phan 1."
        : plannerCalls === 4
          ? "Da xong phan 2."
          : "Da xong phan 3.";
    body = {
      candidates: [
        {
          content: { role: "model", parts: [{ text }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: { promptTokenCount: 160, candidatesTokenCount: 12 },
    };
  }
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  });
});

async function savedOverlays() {
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readonly");
      const request = tx.objectStore("pending").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const json =
      rows
        .map((row) => row.layersJson || "")
        .find(
          (item) =>
            item.includes('"image"') || item.includes('"shape"') || item.includes('"adjust"'),
        ) || "[]";
    return JSON.parse(json).filter((layer) => layer.type !== "raster");
  });
}

async function sendPrompt(text) {
  await page.locator(".agent-compose textarea").fill(text);
  await page.locator(".agent-send").click();
  const consent = page.getByRole("button", { name: /Đồng ý & tiếp tục/ });
  if (await consent.count()) await consent.click();
}

async function waitReply(text) {
  await page.waitForFunction(
    (expected) => document.querySelector(".agent-body")?.textContent?.includes(expected),
    text,
    { timeout: 25000 },
  );
  await page.waitForTimeout(500);
}

async function readDocView() {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.startsWith("it_docview_"));
    return key ? JSON.parse(localStorage.getItem(key) || "{}") : null;
  });
}

try {
  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".editor");
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 800, 600);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "agent-bg.png", { type: "image/png" }));
    document.querySelector(".canvas-shell").dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
  });
  await page.waitForTimeout(700);

  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Trợ lý AI", exact: true }).click();
  await page.waitForSelector(".agent-panel");
  await page.locator('.agent-field input[type="password"]').first().fill("AQ.test-key-v24");
  await page.locator('.agent-field input[type="password"]').nth(1).fill("test123");
  await page.getByRole("button", { name: /Lưu (thay đổi|& mở khoá)/ }).click();
  await page.waitForSelector(".agent-compose textarea", { timeout: 10000 });

  // Lượt 1: select_region + fill_selection + adjustment + guides + shape + mask.
  await sendPrompt("Tạo vùng chọn, tô màu, adjustment màu, guide, hình và layer mask");
  await waitReply("Da xong phan 1.");
  let overlays = await savedOverlays();
  const fill = overlays.find((layer) => layer.type === "image" && layer.name === "Tô vùng chọn");
  const adjust = overlays.find((layer) => layer.type === "adjust");
  let shape = overlays.find((layer) => layer.type === "shape");
  const guideText = await page.locator(".guide-chip").allTextContents();
  const view = await readDocView();

  const requiredTools = [
    "select_region",
    "fill_selection",
    "delete_selection",
    "create_layer_mask",
    "toggle_clip",
    "add_adjustment_layer",
    "set_text_style",
    "set_layer_style",
    "merge_down",
    "add_guide",
    "clear_guides",
  ];
  const schemaOk = requiredTools.every((name) => declaredTools.includes(name));
  log(
    "Agent schema có 11 tool v2.4",
    schemaOk && realCalls === 0,
    `declared=${declaredTools.length} missing=${requiredTools.filter((n) => !declaredTools.includes(n)).join(",")}`,
  );

  log(
    "Agent: select_region + fill_selection tạo lớp ảnh",
    Boolean(fill) && fill.width === 220 && fill.height === 160 && fill.x === 100 && fill.y === 100,
    `fill=${Boolean(fill)} ${fill?.width}x${fill?.height}@${fill?.x},${fill?.y}`,
  );
  log(
    "Agent: add_adjustment_layer HSL",
    adjust?.name === "Tint AI" && adjust?.params?.hue === 140 && adjust?.params?.saturation === 15,
    `adjust=${JSON.stringify(adjust?.params)}`,
  );
  log(
    "Agent: create_layer_mask ellipse",
    Boolean(shape?.mask?.ref) && shape?.mask?.feather === 2,
    `mask=${Boolean(shape?.mask?.ref)} feather=${shape?.mask?.feather}`,
  );
  log(
    "Agent: add_guide cập nhật guide + localStorage",
    guideText.length === 2 &&
      Array.isArray(view?.guides) &&
      view.guides.length === 2 &&
      view.guides.some((g) => g.axis === "x" && Math.round(g.pos) === 240) &&
      view.guides.some((g) => g.axis === "y" && Math.round(g.pos) === 180),
    `chips=${guideText.join("|")} viewGuides=${view?.guides?.length}`,
  );

  // Lượt 2: set_layer_style + add_text_layer + set_text_style + toggle_clip.
  await sendPrompt("Thêm layer style, chữ nâng cao và clipping mask");
  await waitReply("Da xong phan 2.");
  overlays = await savedOverlays();
  shape = overlays.find((layer) => layer.type === "shape");
  const text = overlays.find((layer) => layer.type === "text");
  log(
    "Agent: set_layer_style stroke + glow",
    shape?.style?.stroke?.color === "#ff0000" &&
      shape?.style?.stroke?.width === 5 &&
      Boolean(shape?.style?.glow),
    `style=${JSON.stringify(shape?.style)}`,
  );
  log(
    "Agent: set_text_style + toggle_clip",
    text?.text === "AI v2.4" &&
      text?.fontId === "georgia" &&
      text?.fontWeight === 700 &&
      text?.letterSpacing === 4 &&
      Math.abs(Number(text?.lineHeight) - 1.5) < 0.01 &&
      text?.boxWidth === 320 &&
      text?.autoFit === true &&
      text?.textAlign === "center" &&
      text?.clippedTo === shape?.id,
    `font=${text?.fontId}/${text?.fontWeight} ls=${text?.letterSpacing} clip=${Boolean(text?.clippedTo)}`,
  );

  // Lượt 3: merge_down + delete_selection + clear_guides.
  await sendPrompt("Gộp xuống, xoá vùng chọn và xoá toàn bộ guide");
  await waitReply("Da xong phan 3.");
  overlays = await savedOverlays();
  const merged = overlays.find(
    (layer) => layer.type === "image" && layer.width === 800 && layer.height === 600,
  );
  const remainingGuides = await page.locator(".guide-chip").count();
  const viewAfter = await readDocView();
  log(
    "Agent: merge_down tạo ảnh raster gộp",
    Boolean(merged) && !overlays.some((layer) => layer.type === "shape" || layer.type === "text"),
    `overlays=${overlays.map((l) => l.type).join(",")} merged=${merged?.width}x${merged?.height}`,
  );
  log(
    "Agent: delete_selection tạo layer mask trên lớp gộp",
    Boolean(merged?.mask?.ref),
    `mask=${Boolean(merged?.mask?.ref)}`,
  );
  log(
    "Agent: clear_guides xoá guide",
    remainingGuides === 0 && Array.isArray(viewAfter?.guides) && viewAfter.guides.length === 0,
    `chips=${remainingGuides} viewGuides=${viewAfter?.guides?.length}`,
  );
} catch (err) {
  const bodyText = await page.locator(".agent-body").innerText().catch(() => "");
  log(
    "Kiểm thử Agent v2.4",
    false,
    `${String(err).slice(0, 160)} calls=${plannerCalls} body=${bodyText.replace(/\s+/g, " ").slice(-500)}`,
  );
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
