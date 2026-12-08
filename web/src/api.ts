export interface ApiJob {
  id: string;
  tool: string;
  status: "done" | "failed";
  createdAt: number;
  finishedAt: number | null;
  expiresAt: number | null;
  inBytes: number | null;
  outBytes: number | null;
  outFormat: string | null;
  width: number | null;
  height: number | null;
  error: string | null;
  warnings: string[];
  fileUrl: string;
  inputUrl: string;
  downloadUrl: string;
  fileName: string;
}

export interface Me {
  email: string;
  isAdmin: boolean;
  config: {
    fileTtlHours: number;
    maxUploadMb: number;
    avifMaxDim: number;
    watermarkMode: string;
    devBypassAuth: boolean;
  };
  quota: {
    altText: { used: number; limit: number; remaining: number | null };
  };
}

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, { credentials: "include", ...init });
  const text = await res.text();

  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const body = (data ?? {}) as { error?: unknown; message?: unknown };
    const code = typeof body.error === "string" ? body.error : `HTTP_${res.status}`;
    const message = typeof body.message === "string" ? body.message : `Lỗi ${res.status}`;
    throw new ApiError(code, message, res.status);
  }

  return data as T;
}

export const api = {
  me(): Promise<Me> {
    return request<Me>("/api/me");
  },

  listJobs(limit = 30): Promise<ApiJob[]> {
    return request<{ jobs: ApiJob[] }>(`/api/jobs?limit=${limit}`).then((d) => d.jobs);
  },

  async createJob(file: File, tool: string, params: Record<string, unknown>): Promise<ApiJob> {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("tool", tool);
    fd.append("params", JSON.stringify(params));
    const data = await request<{ job: ApiJob }>("/api/jobs", { method: "POST", body: fd });
    return data.job;
  },

  async deleteJob(id: string): Promise<void> {
    await request<{ ok: boolean }>(`/api/jobs/${id}`, { method: "DELETE" });
  },

  async fetchBytes(url: string): Promise<Uint8Array> {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) throw new ApiError("DOWNLOAD_FAILED", `Không tải được file (${res.status}).`, res.status);
    return new Uint8Array(await res.arrayBuffer());
  },
};

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

export function savedPercent(before: number | null, after: number | null): number | null {
  if (!before || !after || before <= 0) return null;
  return Math.round((1 - after / before) * 100);
}
