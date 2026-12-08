export interface QuotaState {
  used: number;
  limit: number;
  remaining: number | null;
}

export function todayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** limit <= 0 nghĩa là không giới hạn. */
export async function getQuota(
  db: D1Database,
  email: string,
  group: string,
  limit: number,
  now = Date.now(),
): Promise<QuotaState> {
  if (limit <= 0) return { used: 0, limit: 0, remaining: null };
  const row = await db
    .prepare(`SELECT used FROM quota WHERE user_email = ? AND day = ? AND grp = ?`)
    .bind(email, todayKey(now), group)
    .first<{ used: number }>();
  const used = row?.used ?? 0;
  return { used, limit, remaining: Math.max(0, limit - used) };
}

/**
 * Tăng bộ đếm một cách nguyên tử.
 * Trả ok=false khi đã chạm giới hạn (không có row nào bị update).
 */
export async function consumeQuota(
  db: D1Database,
  email: string,
  group: string,
  limit: number,
  now = Date.now(),
): Promise<{ ok: boolean; state: QuotaState }> {
  if (limit <= 0) return { ok: true, state: { used: 0, limit: 0, remaining: null } };

  const day = todayKey(now);
  await db
    .prepare(`INSERT INTO quota (user_email, day, grp, used) VALUES (?, ?, ?, 0) ON CONFLICT DO NOTHING`)
    .bind(email, day, group)
    .run();

  const res = await db
    .prepare(
      `UPDATE quota SET used = used + 1
        WHERE user_email = ? AND day = ? AND grp = ? AND used < ?`,
    )
    .bind(email, day, group, limit)
    .run();

  const ok = (res.meta?.changes ?? 0) > 0;
  return { ok, state: await getQuota(db, email, group, limit, now) };
}
