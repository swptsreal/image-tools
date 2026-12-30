import { Hono } from "hono";
import type { Env } from "./types";
import { cfg } from "./config";
import type { Cfg } from "./config";
import { resolveClientId } from "./client";
import { detectFormat, mimeOf, readDimensions } from "./format";
import { applyAvifLimit, buildSpec, isToolId, ToolError } from "./tools";
import { transformImage } from "./images";
import { deleteJobRow, getJob, insertJob, listJobs, purgeExpired, type JobRow } from "./db";
import { consume, dayKey, hashIp, readUsage, refund, type LimitConfig, type LimitReason } from "./limit";
import {
  ALIAS_REDIRECTS,
  buildPrerenderHtml,
  buildSitemapXml,
  normalizePathname,
  resolveSeo,
  serializeJsonLd,
  type PageSeo,
} from "./seo";
import {
  localizePath,
  parseLocalePath,
  registerMessages,
  translate,
  type Locale,
} from "../shared/i18n";
import { vi } from "../shared/i18n/messages/vi/index";

registerMessages("vi", vi);

const app = new Hono<{ Bindings: Env }>();

// Chặn lập chỉ mục cho các endpoint API & kiểm tra sức khoẻ.
app.use("/api/*", async (c, next) => {
  await next();
  c.header("X-Robots-Tag", "noindex, nofollow");
});

app.use("/health", async (c, next) => {
  await next();
  c.header("X-Robots-Tag", "noindex, nofollow");
});

// ----------------------------------------------------------------------- seo

app.get("/sitemap.xml", () => {
  return new Response(buildSitemapXml(), {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
});

// -------------------------------------------------------------------- health

app.get("/health", async (c) => {
  const result: Record<string, string> = {};
  try {
    await c.env.DB.prepare("SELECT 1").first();
    result.db = "ok";
  } catch {
    result.db = "down";
  }
  result.images = c.env.IMAGES ? "bound" : "missing";
  const healthy = result.db === "ok";
  return c.json({ status: healthy ? "ok" : "degraded", ...result }, healthy ? 200 : 503);
});

// --------------------------------------------------------------------- state

app.get("/api/state", async (c) => {
  const cf = cfg(c.env);
  const usage = await readUsage(c.env.DB, limitsOf(cf));
  return c.json({
    public: true,
    config: {
      fileTtlHours: cf.fileTtlHours,
      maxUploadMb: cf.maxUploadMb,
      avifMaxDim: cf.avifMaxDim,
      dailyLimit: cf.dailyLimit,
      perIpLimit: cf.perIpLimit,
    },
    usage,
  });
});

// ---------------------------------------------------------------------- jobs

app.post("/api/jobs", async (c) => {
  const cf = cfg(c.env);
  const locale = requestLocale(c.req.raw);

  const declared = Number(c.req.header("content-length") ?? "0");
  if (declared > cf.maxUploadMb * 1024 * 1024 + 1024 * 1024) {
    return c.json(
      { error: "FILE_TOO_LARGE", message: apiMessage(locale, "FILE_TOO_LARGE", { maxMb: cf.maxUploadMb }) },
      413,
    );
  }

  const form = await c.req.formData().catch(() => null);
  if (!form) {
    return c.json({ error: "INVALID_BODY", message: apiMessage(locale, "INVALID_BODY") }, 400);
  }

  const toolRaw = form.get("tool");
  if (!isToolId(toolRaw)) {
    return c.json({ error: "INVALID_TOOL", message: apiMessage(locale, "INVALID_TOOL") }, 400);
  }

  const fileEntry = form.get("file");
  if (!fileEntry || typeof fileEntry === "string") {
    return c.json({ error: "NO_FILE", message: apiMessage(locale, "NO_FILE") }, 400);
  }
  const file = fileEntry as File;

  if (file.size === 0) {
    return c.json({ error: "EMPTY_FILE", message: apiMessage(locale, "EMPTY_FILE") }, 422);
  }
  if (file.size > cf.maxUploadMb * 1024 * 1024) {
    return c.json(
      { error: "FILE_TOO_LARGE", message: apiMessage(locale, "FILE_TOO_LARGE", { maxMb: cf.maxUploadMb }) },
      413,
    );
  }

  const buffer = await file.arrayBuffer();
  const format = detectFormat(buffer);
  if (format === "unknown") {
    return c.json(
      { error: "UNSUPPORTED_FORMAT", message: apiMessage(locale, "UNSUPPORTED_FORMAT") },
      415,
    );
  }

  const dims = readDimensions(buffer, format);
  if (dims && dims.width * dims.height > cf.maxPixels) {
    return c.json(
      { error: "TOO_MANY_PIXELS", message: apiMessage(locale, "TOO_MANY_PIXELS") },
      422,
    );
  }

  let params: Record<string, unknown> = {};
  const rawParams = form.get("params");
  if (typeof rawParams === "string" && rawParams.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawParams);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("params must be an object");
      }
      params = parsed as Record<string, unknown>;
    } catch {
      return c.json({ error: "INVALID_PARAMS", message: apiMessage(locale, "INVALID_PARAMS") }, 400);
    }
  }

  // Chỉ tính lượt khi file đã hợp lệ.
  const bypassKey = cf.bypassKey;
  const bypass = bypassKey.length > 0 && c.req.header("x-bypass-key") === bypassKey;

  const limits = limitsOf(cf);
  const ipHash = await hashIp(c.req.header("cf-connecting-ip") ?? "0.0.0.0", dayKey());

  if (!bypass) {
    const gate = await consume(c.env.DB, ipHash, limits);
    if (!gate.ok) {
      return c.json(
        {
          error: "LIMIT_REACHED",
          reason: gate.reason,
          message: limitMessage(gate.reason, cf, locale),
          usage: gate.usage,
        },
        429,
      );
    }
  }

  const clientId = await resolveClientId(c.req.raw);
  const id = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + cf.fileTtlHours * 3_600_000;

  try {
    const { spec, warnings: specWarnings } = buildSpec(
      toolRaw,
      params,
      format,
      dims,
      {
        avifMaxDim: cf.avifMaxDim,
        watermarkFontUrl: cf.watermarkFontUrl,
      },
      locale,
    );
    const avifWarnings = applyAvifLimit(spec, dims, cf.avifMaxDim, locale);

    const output = await transformImage(c.env, buffer, spec, cf.devPassthrough, locale);
    const warnings = [
      ...specWarnings,
      ...avifWarnings,
      ...(output.warning ? [output.warning] : []),
    ];

    await Promise.all([
      c.env.BUCKET.put(`in/${id}`, buffer, { httpMetadata: { contentType: mimeOf(format) } }),
      c.env.BUCKET.put(`out/${id}`, output.body, {
        httpMetadata: { contentType: output.contentType },
      }),
    ]);

    const row: JobRow = {
      id,
      client_id: clientId,
      tool: toolRaw,
      params: JSON.stringify(params),
      status: "done",
      input_key: `in/${id}`,
      output_key: `out/${id}`,
      in_bytes: buffer.byteLength,
      out_bytes: output.body.byteLength,
      out_format: spec.format,
      width: spec.width ?? dims?.width ?? null,
      height: spec.height ?? dims?.height ?? null,
      error: null,
      created_at: now,
      finished_at: Date.now(),
      expires_at: expiresAt,
    };
    await insertJob(c.env.DB, row);

    const usage = await readUsage(c.env.DB, limits);
    return c.json({ job: publicJob(row, warnings), usage }, 201);
  } catch (err) {
    if (!bypass) await refund(c.env.DB, ipHash, limits);

    if (err instanceof ToolError) {
      return c.json({ error: err.code, message: err.message }, err.status as 400);
    }
    const message =
      err instanceof Error && err.message
        ? err.message
        : translate(locale, "api.errors.UNKNOWN");
    return c.json({ error: "PROCESSING_FAILED", message }, 500);
  }
});

app.get("/api/jobs", async (c) => {
  const clientId = await resolveClientId(c.req.raw);
  const limit = Number(c.req.query("limit") ?? "30");
  const offset = Number(c.req.query("offset") ?? "0");
  const rows = await listJobs(c.env.DB, {
    clientId,
    limit: Number.isFinite(limit) ? limit : 30,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  return c.json({ jobs: rows.map((row) => publicJob(row, [])) });
});

app.get("/api/jobs/:id", async (c) => {
  const row = await getJob(c.env.DB, c.req.param("id"));
  if (!row) {
    return c.json(
      { error: "NOT_FOUND", message: apiMessage(requestLocale(c.req.raw), "NOT_FOUND") },
      404,
    );
  }
  return c.json({ job: publicJob(row, []) });
});

app.delete("/api/jobs/:id", async (c) => {
  const row = await getJob(c.env.DB, c.req.param("id"));
  if (!row) {
    return c.json(
      { error: "NOT_FOUND", message: apiMessage(requestLocale(c.req.raw), "NOT_FOUND") },
      404,
    );
  }

  const keys = [row.input_key, row.output_key].filter((key): key is string => Boolean(key));
  if (keys.length > 0) await c.env.BUCKET.delete(keys);
  await deleteJobRow(c.env.DB, row.id);
  return c.json({ ok: true });
});

// --------------------------------------------------------------------- files

app.get("/api/files/:id", async (c) => {
  const locale = requestLocale(c.req.raw);
  const row = await getJob(c.env.DB, c.req.param("id"));
  if (!row) {
    return c.json({ error: "NOT_FOUND", message: apiMessage(locale, "NOT_FOUND") }, 404);
  }

  const variant = c.req.query("variant") === "in" ? "in" : "out";
  const key = variant === "in" ? row.input_key : row.output_key;
  if (!key) {
    return c.json({ error: "NOT_FOUND", message: apiMessage(locale, "NOT_FOUND") }, 404);
  }

  const object = await c.env.BUCKET.get(key);
  if (!object) {
    return c.json({ error: "EXPIRED", message: apiMessage(locale, "EXPIRED") }, 410);
  }

  const download = c.req.query("download") === "1";
  const headers = new Headers();
  headers.set("content-type", object.httpMetadata?.contentType ?? "application/octet-stream");
  headers.set("cache-control", "private, max-age=3600");
  headers.set("x-content-type-options", "nosniff");
  headers.set(
    "content-disposition",
    `${download ? "attachment" : "inline"}; filename="${fileName(row)}"`,
  );

  return new Response(object.body, { headers });
});

app.post("/api/report", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") return c.json({ ok: false }, 400);

  const record = body as Record<string, unknown>;
  const tool = String(record.tool ?? "unknown").slice(0, 40);
  const message = String(record.message ?? "").slice(0, 300);
  if (message) console.error(`[client] ${tool}: ${message}`);

  return c.json({ ok: true });
});

// ---------------------------------------------------------------- fallthrough

app.all("/api/*", (c) => c.json({ error: "NOT_FOUND" }, 404));

app.get("*", async (c) => {
  const reqUrl = new URL(c.req.url);
  const localeInfo = parseLocalePath(reqUrl.pathname);

  // Legacy /en prefix → unprefixed English default URLs.
  if (localeInfo.isLegacyEnglish) {
    const target = new URL(reqUrl.toString());
    target.pathname = localizePath(localeInfo.basePath, "en");
    return c.redirect(target.toString(), 301);
  }

  if (localeInfo.hadTrailingSlash) {
    const target = new URL(reqUrl.toString());
    target.pathname = localizePath(localeInfo.basePath, localeInfo.locale);
    return c.redirect(target.toString(), 301);
  }

  const normalizedPath = normalizePathname(localeInfo.basePath);
  const aliasTarget = ALIAS_REDIRECTS[normalizedPath];
  if (aliasTarget) {
    const target = new URL(localizePath(aliasTarget, localeInfo.locale), reqUrl.origin);
    target.search = reqUrl.search;
    return c.redirect(target.toString(), 301);
  }

  const isHtmlRoot = normalizedPath === "/" || normalizedPath === "/index.html";
  if (!isHtmlRoot) {
    const assetRes = await c.env.ASSETS.fetch(c.req.raw);
    if (assetRes.status !== 404) return assetRes;

    // Chỉ trả index.html cho điều hướng. Asset thiếu (js/wasm/css/img) phải 404,
    // nếu không trình duyệt sẽ nhận HTML với MIME sai.
    const accept = c.req.header("accept") ?? "";
    const looksLikeFile = /\.[a-z0-9]{1,8}$/i.test(reqUrl.pathname);
    if (!accept.includes("text/html") && looksLikeFile) {
      return c.json({ error: "NOT_FOUND" }, 404);
    }
  }

  const indexUrl = new URL("/", reqUrl.origin);
  const indexRes = await c.env.ASSETS.fetch(new Request(indexUrl.toString(), { method: "GET" }));
  if (!indexRes.ok) return indexRes;

  const seo = resolveSeo(reqUrl.pathname);
  return rewriteSeoHtml(indexRes, seo);
});

// -------------------------------------------------------------------- helpers

function rewriteSeoHtml(indexRes: Response, seo: PageSeo): Response {
  const jsonLd = serializeJsonLd(seo.jsonLd);
  const prerenderHtml = buildPrerenderHtml(seo);
  const headers = new Headers(indexRes.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  headers.set("link", `<${seo.canonical}>; rel="canonical"`);
  if (seo.robots.includes("noindex")) headers.set("x-robots-tag", seo.robots);
  else headers.delete("x-robots-tag");

  const baseRes = new Response(indexRes.body, { status: 200, headers });

  const localeAlternate = seo.locale === "en" ? "vi_VN" : "en_US";
  const ogLocale = seo.locale === "en" ? "en_US" : "vi_VN";

  return new HTMLRewriter()
    .on("html", {
      element(el) {
        el.setAttribute("lang", seo.locale);
      },
    })
    .on("body", {
      element(el) {
        el.prepend(prerenderHtml, { html: true });
      },
    })
    .on("title", {
      element(el) {
        el.setInnerContent(seo.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", seo.description);
      },
    })
    .on('meta[name="robots"]', {
      element(el) {
        el.setAttribute("content", seo.robots);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", seo.canonical);
      },
    })
    .on('link[rel="alternate"][hreflang="en"]', {
      element(el) {
        el.setAttribute("href", seo.alternates.en);
      },
    })
    .on('link[rel="alternate"][hreflang="vi"]', {
      element(el) {
        el.setAttribute("href", seo.alternates.vi);
      },
    })
    .on('link[rel="alternate"][hreflang="x-default"]', {
      element(el) {
        el.setAttribute("href", seo.alternates.xDefault);
      },
    })
    .on('meta[property="og:locale"]', {
      element(el) {
        el.setAttribute("content", ogLocale);
      },
    })
    .on('meta[property="og:locale:alternate"]', {
      element(el) {
        el.setAttribute("content", localeAlternate);
      },
    })
    .on('meta[property="og:type"]', {
      element(el) {
        el.setAttribute("content", seo.ogType);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", seo.title);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", seo.description);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", seo.canonical);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", seo.title);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", seo.description);
      },
    })
    .on('script#seo-jsonld', {
      element(el) {
        el.setInnerContent(jsonLd, { html: true });
      },
    })
    .transform(baseRes);
}

function publicJob(row: JobRow, warnings: string[]) {
  return {
    id: row.id,
    tool: row.tool,
    status: row.status,
    params: safeJson(row.params),
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    expiresAt: row.expires_at,
    inBytes: row.in_bytes,
    outBytes: row.out_bytes,
    outFormat: row.out_format,
    width: row.width,
    height: row.height,
    error: row.error,
    warnings,
    fileUrl: `/api/files/${row.id}`,
    inputUrl: `/api/files/${row.id}?variant=in`,
    downloadUrl: `/api/files/${row.id}?download=1`,
    fileName: fileName(row),
  };
}

function safeJson(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function fileName(row: JobRow): string {
  const ext = row.out_format === "jpeg" ? "jpg" : (row.out_format ?? "bin");
  return `${row.tool}-${row.id.slice(0, 8)}.${ext}`;
}

function requestLocale(req: Request): Locale {
  const explicit = req.headers.get("x-it-locale")?.trim().toLowerCase();
  if (explicit === "vi" || explicit === "en") return explicit;
  const accept = req.headers.get("accept-language")?.toLowerCase() ?? "";
  if (/^\s*vi\b/.test(accept)) return "vi";
  return "en";
}

function apiMessage(
  locale: Locale,
  code: string,
  params?: Record<string, string | number>,
): string {
  const key = `api.errors.${code}`;
  const message = translate(locale, key, params);
  if (message !== key) return message;
  return translate(locale, "api.errors.GENERIC");
}

function limitsOf(cf: Cfg): LimitConfig {
  return { daily: cf.dailyLimit, monthly: cf.monthlyLimit, perIp: cf.perIpLimit };
}

function limitMessage(reason: LimitReason | undefined, cf: Cfg, locale: Locale): string {
  if (reason === "monthly") return translate(locale, "api.limitMonthly");
  if (reason === "ip") return translate(locale, "api.limitIp", { limit: cf.perIpLimit });
  return translate(locale, "api.limitDaily", { limit: cf.dailyLimit });
}

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const keepMs = 30 * 24 * 3_600_000;
    ctx.waitUntil(purgeExpired(env.DB, Date.now(), keepMs).then(() => undefined));
  },
};
