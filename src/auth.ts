import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AuthUser, Env } from "./types";
import { cfg } from "./config";

type Jwks = ReturnType<typeof createRemoteJWKSet>;

const jwksCache = new Map<string, Jwks>();

function jwksFor(teamDomain: string): Jwks {
  let cache = jwksCache.get(teamDomain);
  if (!cache) {
    cache = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksCache.set(teamDomain, cache);
  }
  return cache;
}

/**
 * Xác thực người dùng qua Cloudflare Access JWT.
 * Trả null nếu không hợp lệ.
 */
export async function authenticate(req: Request, env: Env): Promise<AuthUser | null> {
  const c = cfg(env);

  // Chỉ dùng cho local dev. Không bao giờ bật trên production.
  if (c.devBypassAuth) {
    return { email: c.devUserEmail, isAdmin: true };
  }

  const token = req.headers.get("Cf-Access-Jwt-Assertion");
  const teamDomain = env.TEAM_DOMAIN;
  const audience = env.ACCESS_AUD;
  if (!token || !teamDomain || !audience) return null;

  try {
    const { payload } = await jwtVerify(token, jwksFor(teamDomain), {
      issuer: `https://${teamDomain}`,
      audience,
    });

    const raw = typeof payload.email === "string" ? payload.email : "";
    const email = raw.toLowerCase();
    if (!email) return null;

    const isAdmin = c.adminEmails.includes(email);

    // Defense in depth: Access policy đã giới hạn, nhưng vẫn kiểm tra domain.
    const domain = (env.ALLOWED_DOMAIN ?? "").toLowerCase();
    if (domain && !isAdmin && !email.endsWith(`@${domain}`)) return null;

    return { email, isAdmin };
  } catch {
    return null;
  }
}
