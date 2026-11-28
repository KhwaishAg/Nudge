import { Pool, types, type QueryResultRow } from "pg";

// Keep DATE columns as plain 'YYYY-MM-DD' strings (no timezone surprises).
types.setTypeParser(1082, (v) => v);
// BIGINT -> number (amounts fit comfortably).
types.setTypeParser(20, (v) => Number(v));

const g = globalThis as unknown as { __nudgePool?: Pool };

function makePool() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  return new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
}

export function pool(): Pool {
  if (!g.__nudgePool) g.__nudgePool = makePool();
  return g.__nudgePool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function one<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (q: typeof query) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  const run = async <R extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) =>
    (await client.query<R>(text, params)).rows;
  try {
    await client.query("BEGIN");
    const out = await fn(run as typeof query);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
