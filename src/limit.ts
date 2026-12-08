/**
 * Bộ đếm lượt dùng chung cho toàn server, reset theo ngày UTC.
 * `limit <= 0` nghĩa là không giới hạn.
 */

const COUNTER_GROUP = "all";

export function todayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Thời điểm reset kế tiếp (00:00 UTC), dạng epoch ms. */
export function nextReset(now = Date.now()): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 0, 0, 0);
}

export interface Usage {
  used: number;
  limit: number;
  remaining: number | null;
  resetAt: number;
}

export async function readUsage(db: D1Database, limit: number, now = Date.now()): Promise<Usage> {
  const resetAt = nextReset(now);
  if (limit <= 0) return { used: 0, limit: 0, remaining: null, resetAt };

  const row = await db
    .prepare(`SELECT used FROM daily_counter WHERE day = ? AND grp = ?`)
    .bind(todayKey(now), COUNTER_GROUP)
    .first<{ used: number }>();

  const used = row?.used ?? 0;
  return { used, limit, remaining: Math.max(0, limit - used), resetAt };
}

/**
 * Tăng bộ đếm nguyên tử. Trả ok=false khi đã chạm giới hạn.
 * Chỉ một câu UPDATE điều kiện, nên không có race condition.
 */
export async function consume(
  db: D1Database,
  limit: number,
  now = Date.now(),
): Promise<{ ok: boolean; usage: Usage }> {
  if (limit <= 0) {
    return { ok: true, usage: { used: 0, limit: 0, remaining: null, resetAt: nextReset(now) } };
  }

  const day = todayKey(now);
  await db
    .prepare(`INSERT INTO daily_counter (day, grp, used) VALUES (?, ?, 0) ON CONFLICT DO NOTHING`)
    .bind(day, COUNTER_GROUP)
    .run();

  const result = await db
    .prepare(
      `UPDATE daily_counter SET used = used + 1
        WHERE day = ? AND grp = ? AND used < ?`,
    )
    .bind(day, COUNTER_GROUP, limit)
    .run();

  const ok = (result.meta?.changes ?? 0) > 0;
  return { ok, usage: await readUsage(db, limit, now) };
}

/** Hoàn lại một lượt khi xử lý thất bại. */
export async function refund(db: D1Database, now = Date.now()): Promise<void> {
  await db
    .prepare(
      `UPDATE daily_counter SET used = CASE WHEN used > 0 THEN used - 1 ELSE 0 END
        WHERE day = ? AND grp = ?`,
    )
    .bind(todayKey(now), COUNTER_GROUP)
    .run();
}
