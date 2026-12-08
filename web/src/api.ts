const CLIENT_KEY = "it_client_id";
const BYPASS_KEY = "it_bypass_key";
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** ID ẩn danh của trình duyệt, chỉ dùng để tách lịch sử. Không phải bảo mật. */
export function clientId(): string {
  let id = localStorage.getItem(CLIENT_KEY);
  if (!id || !CLIENT_ID_RE.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(CLIENT_KEY, id);
  }
  return id;
}

/** Tuỳ chọn: đặt localStorage.setItem("it_bypass_key", "...") để bỏ qua giới hạn khi test. */
function bypassKey(): string | null {
  return localStorage.getItem(BYPASS_KEY);
}

export interface Usage {
  used: number;
  limit: number;
  remaining: number | null;
  resetAt: number;
}

export interface AppState {
  public: boolean;
  config: {
    fileTtlHours: number;
    maxUploadMb: number;
    avifMaxDim: number;
    dailyLimit: number;
  };
  usage: Usage;
}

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

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public payload?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(input: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("x-client-id", clientId());

  const bypass = bypassKey();
  if (bypass) headers.set("x-bypass-key", bypass);

  const res = await fetch(input, { ...init, headers });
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
    throw new ApiError(code, message, res.status, data);
  }

  return data as T;
}

export const api = {
  state(): Promise<AppState> {
    return request<AppState>("/api/state");
  },

  listJobs(limit = 30): Promise<ApiJob[]> {
    return request<{ jobs: ApiJob[] }>(`/api/jobs?limit=${limit}`).then((d) => d.jobs);
  },

  async createJob(
    file: File,
    tool: string,
    params: Record<string, unknown>,
  ): Promise<{ job: ApiJob; usage: Usage }> {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("tool", tool);
    fd.append("params", JSON.stringify(params));
    return request<{ job: ApiJob; usage: Usage }>("/api/jobs", { method: "POST", body: fd });
  },

  async deleteJob(id: string): Promise<void> {
    await request<{ ok: boolean }>(`/api/jobs/${id}`, { method: "DELETE" });
  },

  async fetchBytes(url: string): Promise<Uint8Array> {
    const res = await fetch(url, { headers: { "x-client-id": clientId() } });
    if (!res.ok) {
      throw new ApiError("DOWNLOAD_FAILED", `Không tải được file (${res.status}).`, res.status);
    }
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

export function hoursUntil(epochMs: number): number {
  return Math.max(0, Math.ceil((epochMs - Date.now()) / 3_600_000));
}
