/**
 * Không còn xác thực. Mọi người dùng là ẩn danh.
 *
 * `clientId` chỉ dùng để tách lịch sử giữa các trình duyệt — KHÔNG phải
 * cơ chế bảo mật. ID do chính trình duyệt sinh ra và lưu trong localStorage.
 * Nếu thiếu header, suy ra từ IP + User-Agent để lịch sử vẫn tách được.
 */

const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

async function shortHash(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function resolveClientId(req: Request): Promise<string> {
  const header = req.headers.get("x-client-id");
  if (header && CLIENT_ID_RE.test(header)) return header;

  const ip = req.headers.get("cf-connecting-ip") ?? "0.0.0.0";
  const ua = req.headers.get("user-agent") ?? "";
  return `anon-${await shortHash(`${ip}|${ua}`)}`;
}
