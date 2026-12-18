import type { Db } from "./db.js";
import { sha256 } from "./ids.js";

export async function rateLimit(db: Db, key: string, limit: number, windowMs: number, now: Date): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  const bucket = sha256(key);
  const rows = await db.query("SELECT window_start, hits FROM rate_limits WHERE bucket_key = $1", [bucket]);
  const t = now.getTime();
  const start = rows[0] ? Date.parse(String(rows[0].window_start)) : Number.NaN;
  if (!rows[0] || Number.isNaN(start) || t - start >= windowMs) {
    await db.query(
      `INSERT INTO rate_limits (bucket_key, window_start, hits) VALUES ($1, $2, 1)
       ON CONFLICT (bucket_key) DO UPDATE SET window_start = EXCLUDED.window_start, hits = 1`,
      [bucket, now.toISOString()],
    );
    return { ok: true };
  }
  const hits = Number(rows[0].hits) + 1;
  if (hits > limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((start + windowMs - t) / 1000)) };
  await db.query("UPDATE rate_limits SET hits = $2 WHERE bucket_key = $1", [bucket, hits]);
  return { ok: true };
}
