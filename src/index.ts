import { Hono } from "hono";
import type { AuthUser, Env } from "./types";
import { authenticate } from "./auth";
import { cfg } from "./config";
import { detectFormat, mimeOf, readDimensions } from "./format";
import { applyAvifLimit, buildSpec, isToolId, ToolError } from "./tools";
import { transformImage } from "./images";
import { deleteJobRow, getJob, insertJob, listJobs, purgeExpired, type JobRow } from "./db";
import { consumeQuota, getQuota } from "./quota";

type Variables = { user: AuthUser };

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// ---------------------------------------------------------------- auth guard

app.use("/api/*", async (c, next) => {
  const user = await authenticate(c.req.raw, c.env);
  if (!user) {
    return c.json({ error: "UNAUTHORIZED", message: "Cần đăng nhập qua Cloudflare Access." }, 401);
  }
  c.set("user", user);
  await next();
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
  result.r2 = "ok";
  const healthy = result.db === "ok";
  return c.json({ status: healthy ? "ok" : "degraded", ...result }, healthy ? 200 : 503);
});

// ------------------------------------------------------------------------ me

app.get("/api/me", async (c) => {
  const user = c.get("user");
  const cf = cfg(c.env);
  const altText = await getQuota(c.env.DB, user.email, "alt-text", cf.quotaAltTextPerDay);
  return c.json({
    email: user.email,
    isAdmin: user.isAdmin,
    config: {
      fileTtlHours: cf.fileTtlHours,
      maxUploadMb: cf.maxUploadMb,
      avifMaxDim: cf.avifMaxDim,
      watermarkMode: cf.watermarkMode,
      devBypassAuth: cf.devBypassAuth,
    },
    quota: { altText },
  });
});

// --------------------------------------------------------------------- jobs

app.post("/api/jobs", async (c) => {
  const user = c.get("user");
  const cf = cfg(c.env);

  const declared = Number(c.req.header("content-length") ?? "0");
  if (declared > cf.maxUploadMb * 1024 * 1024 + 1024 * 1024) {
    return c.json({ error: "FILE_TOO_LARGE", message: `Tối đa ${cf.maxUploadMb}MB.` }, 413);
  }

  const form = await c.req.formData().catch(() => null);
  if (!form) {
    return c.json({ error: "INVALID_BODY", message: "Cần multipart/form-data." }, 400);
  }

  const toolRaw = form.get("tool");
  if (!isToolId(toolRaw)) {
    return c.json({ error: "INVALID_TOOL", message: "Tool không hợp lệ." }, 400);
  }

  const fileEntry = form.get("file");
  if (!fileEntry || typeof fileEntry === "string") {
    return c.json({ error: "NO_FILE", message: "Thiếu file." }, 400);
  }
  const file = fileEntry as File;
  if (file.size === 0) {
    return c.json({ error: "EMPTY_FILE", message: "File rỗng." }, 422);
  }
  if (file.size > cf.maxUploadMb * 1024 * 1024) {
    return c.json({ error: "FILE_TOO_LARGE", message: `Tối đa ${cf.maxUploadMb}MB.` }, 413);
  }

  const buffer = await file.arrayBuffer();
  const format = detectFormat(buffer);
  if (format === "unknown") {
    return c.json(
      { error: "UNSUPPORTED_FORMAT", message: "Không nhận dạng được định dạng ảnh." },
      415,
    );
  }

  const dims = readDimensions(buffer, format);
  if (dims && dims.width * dims.height > cf.maxPixels) {
    return c.json(
      { error: "TOO_MANY_PIXELS", message: "Ảnh vượt giới hạn số điểm ảnh." },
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
      return c.json({ error: "INVALID_PARAMS", message: "params phải là JSON object." }, 400);
    }
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + cf.fileTtlHours * 3_600_000;

  try {
    const { spec } = buildSpec(toolRaw, params, format, dims, cf.avifMaxDim);
    const warnings = applyAvifLimit(spec, dims, cf.avifMaxDim);

    const output = await transformImage(c.env, buffer, spec, cf.devPassthrough);

    await Promise.all([
      c.env.BUCKET.put(`in/${id}`, buffer, {
        httpMetadata: { contentType: mimeOf(format) },
      }),
      c.env.BUCKET.put(`out/${id}`, output.body, {
        httpMetadata: { contentType: output.contentType },
      }),
    ]);

    const row: JobRow = {
      id,
      user_email: user.email,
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

    return c.json({ job: publicJob(row, warnings) }, 201);
  } catch (err) {
    if (err instanceof ToolError) {
      return c.json({ error: err.code, message: err.message }, err.status as 400);
    }
    const message = err instanceof Error ? err.message : "Lỗi không xác định";
    return c.json({ error: "PROCESSING_FAILED", message }, 500);
  }
});

app.get("/api/jobs", async (c) => {
  const user = c.get("user");
  const limit = Number(c.req.query("limit") ?? "30");
  const offset = Number(c.req.query("offset") ?? "0");
  const rows = await listJobs(c.env.DB, {
    email: user.email,
    isAdmin: user.isAdmin,
    limit: Number.isFinite(limit) ? limit : 30,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  return c.json({ jobs: rows.map((row) => publicJob(row, [])) });
});

app.get("/api/jobs/:id", async (c) => {
  const user = c.get("user");
  const row = await getJob(c.env.DB, c.req.param("id"));
  if (!row) return c.json({ error: "NOT_FOUND" }, 404);
  if (!user.isAdmin && row.user_email !== user.email) {
    return c.json({ error: "FORBIDDEN" }, 403);
  }
  return c.json({ job: publicJob(row, []) });
});

app.delete("/api/jobs/:id", async (c) => {
  const user = c.get("user");
  const row = await getJob(c.env.DB, c.req.param("id"));
  if (!row) return c.json({ error: "NOT_FOUND" }, 404);
  if (!user.isAdmin && row.user_email !== user.email) {
    return c.json({ error: "FORBIDDEN" }, 403);
  }

  const keys = [row.input_key, row.output_key].filter((k): k is string => Boolean(k));
  if (keys.length > 0) await c.env.BUCKET.delete(keys);
  await deleteJobRow(c.env.DB, row.id);
  return c.json({ ok: true });
});

// -------------------------------------------------------------------- files

app.get("/api/files/:id", async (c) => {
  const user = c.get("user");
  const row = await getJob(c.env.DB, c.req.param("id"));
  if (!row) return c.json({ error: "NOT_FOUND" }, 404);
  if (!user.isAdmin && row.user_email !== user.email) {
    return c.json({ error: "FORBIDDEN" }, 403);
  }

  const variant = c.req.query("variant") === "in" ? "in" : "out";
  const key = variant === "in" ? row.input_key : row.output_key;
  if (!key) return c.json({ error: "NOT_FOUND" }, 404);

  const object = await c.env.BUCKET.get(key);
  if (!object) {
    return c.json({ error: "EXPIRED", message: "File đã hết hạn lưu trữ." }, 410);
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

// ---------------------------------------------------------------- fallthrough

app.all("/api/*", (c) => c.json({ error: "NOT_FOUND" }, 404));

app.get("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  if (res.status !== 404) return res;
  const url = new URL(c.req.url);
  url.pathname = "/";
  return c.env.ASSETS.fetch(new Request(url.toString(), c.req.raw));
});

// -------------------------------------------------------------------- helpers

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
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function fileName(row: JobRow): string {
  const ext = row.out_format === "jpeg" ? "jpg" : (row.out_format ?? "bin");
  return `${row.tool}-${row.id.slice(0, 8)}.${ext}`;
}

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const keepMs = 30 * 24 * 3_600_000;
    ctx.waitUntil(purgeExpired(env.DB, Date.now(), keepMs).then(() => undefined));
  },
};
