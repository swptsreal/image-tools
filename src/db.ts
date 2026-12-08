export interface JobRow {
  id: string;
  client_id: string;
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

const COLUMNS = `id, client_id, tool, params, status, input_key, output_key, in_bytes,
  out_bytes, out_format, width, height, error, created_at, finished_at, expires_at`;

export async function insertJob(db: D1Database, job: JobRow): Promise<void> {
  await db
    .prepare(`INSERT INTO jobs (${COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(
      job.id,
      job.client_id,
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
  opts: { clientId: string; limit: number; offset: number },
): Promise<JobRow[]> {
  const limit = Math.min(Math.max(opts.limit, 1), 100);
  const offset = Math.max(opts.offset, 0);
  const result = await db
    .prepare(
      `SELECT ${COLUMNS} FROM jobs WHERE client_id = ?
        ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    )
    .bind(opts.clientId, limit, offset)
    .all<JobRow>();
  return result.results ?? [];
}

export async function deleteJobRow(db: D1Database, id: string): Promise<void> {
  await db.prepare(`DELETE FROM jobs WHERE id = ?`).bind(id).run();
}

/** Xoá metadata cũ (file do R2 lifecycle lo). */
export async function purgeExpired(db: D1Database, now: number, keepMs: number): Promise<number> {
  const result = await db
    .prepare(`DELETE FROM jobs WHERE created_at < ?`)
    .bind(now - keepMs)
    .run();
  return result.meta?.changes ?? 0;
}
