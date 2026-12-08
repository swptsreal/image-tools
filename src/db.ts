export interface JobRow {
  id: string;
  user_email: string;
  tool: string;
  params: string;
  status: "done" | "failed";
  input_key: string | null;
  output_key: string | null;
  in_bytes: number | null;
  out_bytes: number | null;
  out_format: string | null;
  width: number | null;
  height: number | null;
  error: string | null;
  created_at: number;
  finished_at: number | null;
  expires_at: number | null;
}

const COLUMNS = `id, user_email, tool, params, status, input_key, output_key, in_bytes,
  out_bytes, out_format, width, height, error, created_at, finished_at, expires_at`;

export async function insertJob(db: D1Database, job: JobRow): Promise<void> {
  await db
    .prepare(
      `INSERT INTO jobs (${COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      job.id,
      job.user_email,
      job.tool,
      job.params,
      job.status,
      job.input_key,
      job.output_key,
      job.in_bytes,
      job.out_bytes,
      job.out_format,
      job.width,
      job.height,
      job.error,
      job.created_at,
      job.finished_at,
      job.expires_at,
    )
    .run();
}

export async function getJob(db: D1Database, id: string): Promise<JobRow | null> {
  return db.prepare(`SELECT ${COLUMNS} FROM jobs WHERE id = ?`).bind(id).first<JobRow>();
}

export async function listJobs(
  db: D1Database,
  opts: { email: string; isAdmin: boolean; limit: number; offset: number },
): Promise<JobRow[]> {
  const limit = Math.min(Math.max(opts.limit, 1), 100);
  const offset = Math.max(opts.offset, 0);
  if (opts.isAdmin) {
    const res = await db
      .prepare(`SELECT ${COLUMNS} FROM jobs ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(limit, offset)
      .all<JobRow>();
    return res.results ?? [];
  }
  const res = await db
    .prepare(
      `SELECT ${COLUMNS} FROM jobs WHERE user_email = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    )
    .bind(opts.email, limit, offset)
    .all<JobRow>();
  return res.results ?? [];
}

export async function deleteJobRow(db: D1Database, id: string): Promise<void> {
  await db.prepare(`DELETE FROM jobs WHERE id = ?`).bind(id).run();
}

/** Xoá metadata của job đã hết hạn (file do R2 lifecycle lo). */
export async function purgeExpired(db: D1Database, now: number, keepMs: number): Promise<number> {
  const cutoff = now - keepMs;
  const res = await db
    .prepare(`DELETE FROM jobs WHERE created_at < ?`)
    .bind(cutoff)
    .run();
  return res.meta?.changes ?? 0;
}
