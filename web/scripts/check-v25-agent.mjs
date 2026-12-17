// v2.5 W9: Gemini Agent mock — schema 12 tool mới, luồng pages/template/brand/textpath/svg/csv/resize.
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
await page.route("**generativelanguage.googleapis.com/**", (route) => route.abort("blockedbyclient"));

let plannerCalls = 0;
let realCalls = 0;
const declaredTools = [];
const toolResponses = [];

const safeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#22c55e"/><circle cx="60" cy="40" r="24" fill="#ffffff"/></svg>`;
const batch1 = [
  ["list_templates", { query: "sale" }],
  ["create_blank_design", { width: 640, height: 480, background: "#ffffff", name: "Agent Design" }],
];
const batch2 = [
  ["add_page", { name: "Trang AI" }],
  ["update_page", { index: 0, name: "Bìa AI" }],
  ["set_active_page", { index: 0 }],
  ["add_text_layer", { text: "AI {{Tên}}", x: 50, y: 80, fontSize: 40, color: "#111111" }],
  ["apply_brand", { action: "add_color", name: "Cam AI", color: "#f97316" }],
];
const batch2b = [
  ["apply_brand", { action: "apply_color", color: "#f97316" }],
  ["apply_brand", { action: "add_font", name: "Georgia AI", fontId: "georgia", role: "heading" }],
  ["apply_brand", { action: "apply_font", fontId: "georgia" }],
  ["set_text_path", { kind: "arc", radius: 120, sweep: 140, offset: 10 }],
  ["magic_resize", { width: 640, height: 960, scope: "page", layout: "smart", backgroundMode: "cover" }],
];
const batch3 = [
  ["get_document_state", {}],
  ["import_svg", { svg: safeSvg, name: "SVG AI" }],
  ["merge_csv", { csv: "Tên\nAn\nBình", name: "Agent CSV" }],
];
const batch4 = [
  ["delete_page", { index: 1 }],
  ["create_from_template", { templateId: "builtin-quote-noi-bat" }],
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
  // Thu thập functionResponse từ các lượt trước.
  for (const content of post?.contents ?? []) {
    for (const part of content?.parts ?? []) {
      const fr = part?.functionResponse;
      if (fr && typeof fr.name === "string") {
        toolResponses.push({ name: fr.name, response: fr.response });
      }
    }
  }
  if (plannerCalls === 1) {
    for (const tool of post?.tools ?? []) {
      const decls = tool?.functionDeclarations ?? tool?.function_declarations ?? [];
      for (const decl of decls) {
        if (typeof decl?.name === "string") declaredTools.push(decl.name);
      }
    }
  }
  const batch =
    plannerCalls === 1 ? batch1 : plannerCalls === 3 ? batch2 : plannerCalls === 5 ? batch2b : plannerCalls === 7 ? batch3 : plannerCalls === 9 ? batch4 : null;
  let body;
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
    const round = Math.floor(plannerCalls / 2);
    body = {
      candidates: [
        {
          content: { role: "model", parts: [{ text: `Da xong phan ${round}.` }] },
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

const readRecords = () =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("image-tools", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const pending = await new Promise((res, rej) => {
      const tx = db.transaction("pending", "readonly");
      const rq = tx.objectStore("pending").getAll();
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    const bdb = await new Promise((res, rej) => {
      const r = indexedDB.open("image-tools-library", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const brands = await new Promise((res, rej) => {
      const tx = bdb.transaction("brandKits", "readonly");
      const rq = tx.objectStore("brandKits").getAll();
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return { pending, brands };
  });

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
    { timeout: 30000 },
  );
  await page.waitForTimeout(500);
}

try {
  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".editor");
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 300;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 400, 300);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "agent-bg.png", { type: "image/png" }));
    document.querySelector(".canvas-shell").dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }),
    );
  });
  await page.waitForTimeout(800);

  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Trợ lý AI", exact: true }).click();
  await page.waitForSelector(".agent-panel");
  await page.locator('.agent-field input[type="password"]').first().fill("AQ.test-key-v25");
  await page.locator('.agent-field input[type="password"]').nth(1).fill("test123");
  await page.getByRole("button", { name: /Lưu (thay đổi|& mở khoá)/ }).click();
  await page.waitForSelector(".agent-compose textarea", { timeout: 12000 });

  const requiredTools = [
    "list_templates",
    "create_from_template",
    "create_blank_design",
    "add_page",
    "delete_page",
    "set_active_page",
    "update_page",
    "magic_resize",
    "apply_brand",
    "set_text_path",
    "import_svg",
    "merge_csv",
  ];

  await sendPrompt("Liệt kê mẫu sale và tạo thiết kế trống");
  await waitReply("Da xong phan 1.");
  const schemaOk = requiredTools.every((name) => declaredTools.includes(name));
  log(
    "Agent schema có 12 tool v2.5 (tổng 45)",
    schemaOk && declaredTools.length === 45 && realCalls === 0,
    `declared=${declaredTools.length}, missing=${requiredTools.filter((n) => !declaredTools.includes(n)).join(",")}`,
  );

  await sendPrompt("Thêm trang, đổi tên và thêm chữ có placeholder");
  await waitReply("Da xong phan 2.");
  await sendPrompt("Áp brand màu/font, chữ cong và magic resize");
  await waitReply("Da xong phan 3.");
  await sendPrompt("Đọc state, nhập SVG rồi trộn CSV");
  await waitReply("Da xong phan 4.");
  await page.waitForTimeout(1100);

  let data = await readRecords();
  const agentDesign = data.pending.find((r) => r.title === "Agent Design");
  const pages = agentDesign?.pagesJson ? JSON.parse(agentDesign.pagesJson) : [];
  const pageLayers = pages.map((pg) => JSON.parse(pg.layersJson || "[]"));
  const textLayer = pageLayers.flat().find((l) => l.type === "text");
  const svgLayer = pageLayers.flat().find((l) => l.type === "image" && l.svgSource);
  const brandKit = data.brands[0];
  const listResp = toolResponses.find((r) => r.name === "list_templates")?.response;
  const stateResp = toolResponses.find((r) => r.name === "get_document_state")?.response;
  const summary = stateResp?.summary;
  log(
    "Agent: list_templates tìm Sale + create_blank_design",
    Boolean(agentDesign) &&
      Array.isArray(listResp?.templates) &&
      listResp.templates.some((t) => t.id === "builtin-sale-50"),
    `templates=${listResp?.templates?.map((t) => t.id).join(",")}`,
  );
  log(
    "Agent: add_page / update_page / set_active_page / delete_page / magic_resize",
    pages.length === 2 &&
      pages[0].name === "Bìa AI" &&
      pages[0].width === 640 &&
      pages[0].height === 960 &&
      pages[1].name === "Trang AI" &&
      pages[1].width === 640 &&
      pages[1].height === 480,
    pages.map((pg) => `${pg.name}:${pg.width}x${pg.height}`).join(" | "),
  );
  log(
    "Agent: apply_brand (màu/font) + set_text_path + import_svg",
    brandKit?.colors?.some((c) => c.hex === "#F97316") &&
      brandKit?.fonts?.some((f) => f.fontId === "georgia") &&
      textLayer?.color === "#F97316" &&
      textLayer?.fontId === "georgia" &&
      textLayer?.textPath?.kind === "arc" &&
      textLayer?.textPath?.radius === 120 &&
      Boolean(svgLayer) &&
      Boolean(agentDesign?.pagesJson?.includes("SVG AI")),
    `color=${textLayer?.color}/${textLayer?.fontId}, path=${textLayer?.textPath?.kind}/${textLayer?.textPath?.radius}, svg=${Boolean(svgLayer)}`,
  );
  log(
    "Agent: get_document_state có pages + placeholder",
    Array.isArray(summary?.pages) &&
      summary.pages.length === 2 &&
      Array.isArray(summary?.placeholders) &&
      summary.placeholders.includes("Tên"),
    `pages=${summary?.pages?.length}, placeholders=${summary?.placeholders?.join(",")}`,
  );

  // Batch 4: delete_page trên merged doc + create_from_template
  await sendPrompt("Xoá trang 2 của CSV rồi tạo thiết kế từ mẫu Quote");
  await waitReply("Da xong phan 5.");
  await page.waitForTimeout(1100);

  data = await readRecords();
  const mergedRec = data.pending.find((r) => r.pagesJson?.includes("Agent CSV") || r.pagesJson?.includes("AI An"));
  const csvRec = data.pending.find((r) => (r.pagesJson || "").includes("AI An"));
  const csvPages = csvRec?.pagesJson ? JSON.parse(csvRec.pagesJson) : [];
  const quoteRec = data.pending.find((r) => r.title === "Quote nổi bật");
  const quotePages = quoteRec?.pagesJson ? JSON.parse(quoteRec.pagesJson) : [];
  log(
    "Agent: merge_csv tạo 2 trang + delete_page còn 1 trang",
    csvPages.length === 1 && csvPages[0]?.layersJson?.includes("AI An"),
    `merged=${Boolean(mergedRec)}, pages=${csvPages.length}, text=${csvPages[0]?.layersJson?.includes("AI An")}`,
  );
  log(
    "Agent: create_from_template Quote nổi bật",
    Boolean(quoteRec) && quotePages.length === 1 && quotePages[0]?.layersJson?.includes("{{Nội dung}}"),
    `template=${Boolean(quoteRec)}, layers=${quotePages[0]?.layersJson?.length ?? 0}`,
  );
  log("Agent v2.5 không gọi Gemini thật (mock 0 real call)", realCalls === 0, `realCalls=${realCalls}`);
} catch (err) {
  const bodyText = await page.locator(".agent-body").innerText().catch(() => "");
  log(
    "Kiểm thử Agent v2.5",
    false,
    `${String(err).slice(0, 180)} calls=${plannerCalls} body=${bodyText.replace(/\s+/g, " ").slice(-500)}`,
  );
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
