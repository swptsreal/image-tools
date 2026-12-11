/**
 * Hạn mức 3 tầng:
 *   - toàn server theo ngày  (chống vượt hạn mức miễn phí)
 *   - toàn server theo tháng (chặn trước ngưỡng 5.000 transformation của Images)
 *   - theo IP trong ngày     (một người không đốt hết lượt của mọi người)
 *
 * Giá trị <= 0 nghĩa là bỏ giới hạn ở tầng đó.
 */

export interface LimitConfig {
  daily: number;
  monthly: number;
  perIp: number;
}

export interface Usage {
  used: number;
  limit: number;
  remaining: number | null;
  resetAt: number;
  monthly: { used: number; limit: number };
}

export type LimitReason = "monthly" | "daily" | "ip";

export function dayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function monthKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 7);
}

/** 00:00 UTC ngày kế tiếp. */
export function nextReset(now = Date.now()): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

/** Hash IP kèm ngày để không lưu IP thô và không thể đối chiếu giữa các ngày. */
export async function hashIp(ip: string, day: string): Promise<string> {
  const data = new TextEncoder().encode(`${ip}|${day}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .slice(0, 10)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function readCounter(
  db: D1Database,
  scope: string,
  key: string,
  period: string,
): Promise<number> {
  const row = await db
    .prepare(`SELECT used FROM counters WHERE scope = ? AND key = ? AND period = ?`)
    .bind(scope, key, period)
    .first<{ used: number }>();
  return row?.used ?? 0;
}

/** Tăng nếu còn dưới hạn mức. Trả false khi đã chạm trần. */
async function bump(
  db: D1Database,
  scope: string,
  key: string,
  period: string,
  limit: number,
): Promise<boolean> {
  await db
    .prepare(
      `INSERT INTO counters (scope, key, period, used) VALUES (?, ?, ?, 0)
        ON CONFLICT DO NOTHING`,
    )
    .bind(scope, key, period)
    .run();

  const result = await db
    .prepare(
      `UPDATE counters SET used = used + 1
        WHERE scope = ? AND key = ? AND period = ? AND used < ?`,
    )
    .bind(scope, key, period, limit)
    .run();

  return (result.meta?.changes ?? 0) > 0;
}

async function undo(
  db: D1Database,
  scope: string,
  key: string,
  period: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE counters SET used = CASE WHEN used > 0 THEN used - 1 ELSE 0 END
        WHERE scope = ? AND key = ? AND period = ?`,
    )
    .bind(scope, key, period)
    .run();
}

export async function readUsage(
  db: D1Database,
  limits: LimitConfig,
  now = Date.now(),
): Promise<Usage> {
  const used = await readCounter(db, "global", dayKey(now), "day");
  const monthlyUsed = await readCounter(db, "global", monthKey(now), "month");

  return {
    used,
    limit: limits.daily,
    remaining: limits.daily > 0 ? Math.max(0, limits.daily - used) : null,
    resetAt: nextReset(now),
    monthly: { used: monthlyUsed, limit: limits.monthly },
  };
}

export async function consume(
  db: D1Database,
  ipHash: string,
  limits: LimitConfig,
  now = Date.now(),
): Promise<{ ok: boolean; reason?: LimitReason; usage: Usage }> {
  const day = dayKey(now);
  const month = monthKey(now);

  let monthlyBumped = false;
  let dailyBumped = false;

  if (limits.monthly > 0) {
    const ok = await bump(db, "global", month, "month", limits.monthly);
    if (!ok) {
      return { ok: false, reason: "monthly", usage: await readUsage(db, limits, now) };
    }
    monthlyBumped = true;
  }

  if (limits.daily > 0) {
    const ok = await bump(db, "global", day, "day", limits.daily);
    if (!ok) {
      if (monthlyBumped) await undo(db, "global", month, "month");
      return { ok: false, reason: "daily", usage: await readUsage(db, limits, now) };
    }
    dailyBumped = true;
  }

  if (limits.perIp > 0) {
    const ok = await bump(db, "ip", ipHash, "day", limits.perIp);
    if (!ok) {
      if (dailyBumped) await undo(db, "global", day, "day");
      if (monthlyBumped) await undo(db, "global", month, "month");
      return { ok: false, reason: "ip", usage: await readUsage(db, limits, now) };
    }
  }

  return { ok: true, usage: await readUsage(db, limits, now) };
}

/** Hoàn lại một lượt khi xử lý thất bại. */
export async function refund(
  db: D1Database,
  ipHash: string,
  limits: LimitConfig,
  now = Date.now(),
): Promise<void> {
  if (limits.monthly > 0) await undo(db, "global", monthKey(now), "month");
  if (limits.daily > 0) await undo(db, "global", dayKey(now), "day");
  if (limits.perIp > 0) await undo(db, "ip", ipHash, "day");
}
