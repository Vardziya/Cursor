import { newId, sql } from "./db";

/** Sliding window: max `limit` attempts per `windowSec` for kind+key. */
export async function hitRateLimit(
  kind: string,
  key: string,
  limit: number,
  windowSec: number,
): Promise<boolean> {
  const k = `${kind}:${key}`.slice(0, 200);
  await sql(
    `insert into auth_attempts (id, kind, key) values ($1, $2, $3)`,
    [newId(), kind, k],
  );
  // prune old rows opportunistically
  await sql(
    `delete from auth_attempts where created_at < now() - interval '1 day'`,
  );
  const rows = await sql<{ c: string | number }>(
    `select count(*) as c from auth_attempts
     where kind = $1 and key = $2
       and created_at > now() - ($3::text || ' seconds')::interval`,
    [kind, k, String(windowSec)],
  );
  return Number(rows[0]?.c || 0) > limit;
}
