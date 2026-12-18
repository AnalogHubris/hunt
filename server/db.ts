import { Pool } from "pg";

export type Row = Record<string, unknown>;
export type QueryFn = (sql: string, params?: unknown[]) => Promise<Row[]>;

export interface Db {
  query: QueryFn;
  tx<T>(fn: (query: QueryFn) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const MIGRATION = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    recovery_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS hunts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    for_who TEXT NOT NULL,
    criteria JSONB NOT NULL,
    ceiling INTEGER NOT NULL,
    radius TEXT NOT NULL,
    stage TEXT NOT NULL,
    label TEXT NOT NULL,
    label_note TEXT,
    query JSONB NOT NULL DEFAULT '{"keywords":"","categories":[],"sources":[],"active":true}'::jsonb,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `ALTER TABLE hunts ADD COLUMN IF NOT EXISTS query JSONB NOT NULL DEFAULT '{"keywords":"","categories":[],"sources":[],"active":true}'::jsonb`,
  `CREATE INDEX IF NOT EXISTS hunts_user ON hunts(user_id)`,
  `CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    ask INTEGER NOT NULL,
    floor INTEGER NOT NULL,
    condition TEXT NOT NULL,
    description TEXT NOT NULL,
    highlights JSONB NOT NULL,
    includes JSONB NOT NULL,
    location TEXT NOT NULL,
    vehicle JSONB,
    photos JSONB NOT NULL,
    channels JSONB NOT NULL,
    stage TEXT NOT NULL,
    label TEXT NOT NULL,
    label_note TEXT,
    published INTEGER NOT NULL DEFAULT 0,
    value_snapshots JSONB NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS listings_user ON listings(user_id)`,
  `CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    deal_id TEXT NOT NULL,
    payload JSONB NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS cards_deal ON cards(user_id, deal_id)`,
  `CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    deal_id TEXT NOT NULL,
    card_id TEXT,
    action TEXT NOT NULL,
    amount INTEGER,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    decided_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS approvals_deal ON approvals(user_id, deal_id)`,
  `CREATE TABLE IF NOT EXISTS timeline (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    deal_id TEXT NOT NULL,
    at TEXT NOT NULL,
    text TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS timeline_deal ON timeline(user_id, deal_id)`,
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    deal_id TEXT NOT NULL,
    card_id TEXT,
    at TEXT NOT NULL,
    text TEXT NOT NULL,
    delivery TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,
    note TEXT NOT NULL,
    contact TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS feedback_user ON feedback(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    window_start TEXT NOT NULL,
    hits INTEGER NOT NULL
  )`,
];

export async function migrate(db: Db): Promise<void> {
  for (const statement of MIGRATION) await db.query(statement);
}

interface PgLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
  close(): Promise<void>;
  exec?(sql: string): Promise<unknown>;
}

function wrap(client: PgLike, serialized: boolean): Db {
  let chain: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    if (!serialized) return fn();
    const run = chain.then(fn, fn);
    chain = run.then(() => undefined, () => undefined);
    return run;
  };
  const direct: QueryFn = async (sql, params = []) => (await client.query(sql, params)).rows;
  const query: QueryFn = (sql, params) => enqueue(() => direct(sql, params));
  return {
    query,
    tx(fn) {
      return enqueue(async () => {
        await client.query("BEGIN");
        try {
          const out = await fn(direct);
          await client.query("COMMIT");
          return out;
        } catch (error) {
          try { await client.query("ROLLBACK"); } catch { /* the original error matters more */ }
          throw error;
        }
      });
    },
    close: () => client.close(),
  };
}

export async function createMemoryDb(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const client = new PGlite();
  await client.waitReady;
  return wrap(client as unknown as PgLike, true);
}

export async function createFileDb(dir: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const client = new PGlite(dir);
  await client.waitReady;
  return wrap(client as unknown as PgLike, true);
}

export interface PgSsl {
  rejectUnauthorized: boolean;
}

export function databaseMode(env: NodeJS.ProcessEnv = process.env): "postgres" | "embedded" {
  return env.DATABASE_URL?.trim() ? "postgres" : "embedded";
}

export function redactSecrets(text: string): string {
  return text.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgres://[redacted]");
}

function isLocalDbHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (name === "localhost" || name === "::1" || name === "127.0.0.1" || name.endsWith(".local")) return true;
  const mapped = name.startsWith("::ffff:") ? name.slice(7) : name;
  const parts = mapped.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  return a === 172 && b >= 16 && b <= 31;
}

/** TLS choice for a Postgres URL. sslmode and DATABASE_SSL win. Private hosts stay unencrypted unless asked. */
export function postgresSsl(connectionString: string, env: NodeJS.ProcessEnv = process.env): PgSsl | undefined {
  if (env.DATABASE_SSL === "disable") return undefined;
  let host = "";
  let mode = env.PGSSLMODE ?? "";
  try {
    const parsed = new URL(connectionString.replace(/^postgres(ql)?:/i, "http:"));
    host = parsed.hostname;
    mode = parsed.searchParams.get("sslmode") ?? mode;
  } catch { /* a bad URL fails later, at connect time */ }
  const modeName = mode.toLowerCase();
  if (modeName === "disable") return undefined;
  if (modeName === "no-verify" || modeName === "allow" || modeName === "prefer") return { rejectUnauthorized: false };
  if (modeName === "require" || modeName === "verify-ca" || modeName === "verify-full") {
    return { rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "0" };
  }
  if (isLocalDbHost(host)) return undefined;
  return { rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "0" };
}

function withoutSslMode(connectionString: string): string {
  return connectionString
    .replace(/([?&])sslmode=[^&]*/gi, "$1")
    .replace(/\?&/, "?")
    .replace(/[?&]$/, "");
}

export function createPostgresDb(connectionString: string): Db {
  const ssl = postgresSsl(connectionString);
  const pool = new Pool({ connectionString: withoutSslMode(connectionString), max: 8, ssl });
  const query: QueryFn = async (sql, params = []) => (await pool.query(sql, params)).rows as Row[];
  return {
    query,
    async tx(fn) {
      const client = await pool.connect();
      const q: QueryFn = async (sql, params = []) => (await client.query(sql, params)).rows as Row[];
      try {
        await client.query("BEGIN");
        const out = await fn(q);
        await client.query("COMMIT");
        return out;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { /* keep the original */ }
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function openDatabase(): Promise<Db> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) return createPostgresDb(url);
  if (process.env.NODE_ENV === "production") {
    console.warn("DealDesk is using the embedded database because DATABASE_URL is not set. Accounts live in local files and disappear if that disk is ephemeral. Set DATABASE_URL to use Postgres.");
  }
  try {
    const { mkdirSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const dir = process.env.HUNT_PG_DIR ?? resolve("data/pglite");
    mkdirSync(dir, { recursive: true });
    return await createFileDb(dir);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.warn("DealDesk could not open a file database (" + reason + "). Using an in-memory database for this process.");
    try {
      return await createMemoryDb();
    } catch (memoryError) {
      const memoryReason = memoryError instanceof Error ? memoryError.message : "unknown error";
      throw new Error("DATABASE_URL is not set and the embedded database could not start. " + reason + " " + memoryReason);
    }
  }
}
