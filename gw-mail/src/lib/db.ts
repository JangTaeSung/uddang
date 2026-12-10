import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";

// Kept in the function bundle. The published host may not ship the migrations
// folder next to the function, and the build step is not guaranteed to run.
const BUNDLED_MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "001_create_mails.sql",
    sql: `create table if not exists mails (
  id uuid primary key,
  owner text not null,
  stage text not null,
  content_key text not null,
  filename text not null default '',
  subject text not null,
  from_name text not null,
  from_email text not null default '',
  mail_date timestamptz,
  date_raw text not null default '',
  body text not null,
  preview text not null default '',
  handled boolean not null default false,
  replied boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists mails_owner_stage_content_key_idx
  on mails (owner, stage, content_key);

create index if not exists mails_owner_stage_created_idx
  on mails (owner, stage, created_at desc);
`,
  },
  {
    name: "002_mail_recipients.sql",
    sql: `alter table mails add column if not exists to_line text not null default '';
alter table mails add column if not exists cc_line text not null default '';
`,
  },
  {
    name: "003_mail_held.sql",
    sql: `alter table mails add column if not exists held boolean not null default false;
`,
  },
  {
    name: "004_mail_deleted_at.sql",
    sql: `alter table mails add column if not exists deleted_at timestamptz;
`,
  },
];

function readEnv(name: string): string {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbPoolUrl?: string;
  dbReady?: Promise<void>;
  dbLocal?: Promise<LocalDb>;
};

type LocalDb = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
  transaction: <T>(fn: (tx: { exec: (sql: string) => Promise<unknown>; query: (text: string, params?: unknown[]) => Promise<unknown> }) => Promise<T>) => Promise<T>;
};

function migrationsDir(): string | null {
  const candidates = [
    join(__dirname, "../../migrations"),
    join(process.cwd(), "migrations"),
    join(process.cwd(), "gw-mail", "migrations"),
  ];
  return candidates.find((dir) => existsSync(dir)) ?? null;
}

async function loadMigrations(): Promise<{ name: string; sql: string }[]> {
  const dir = migrationsDir();
  if (!dir) return BUNDLED_MIGRATIONS;
  const names = (await readdir(dir).catch(() => [] as string[])).filter((file) => file.endsWith(".sql")).sort();
  if (names.length === 0) return BUNDLED_MIGRATIONS;
  const loaded = [];
  for (const name of names) {
    loaded.push({ name, sql: await readFile(join(dir, name), "utf8") });
  }
  return loaded;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const databaseUrl = readEnv("DATABASE_URL");
  if (databaseUrl !== "") {
    if (!cache.dbPool || cache.dbPoolUrl !== databaseUrl) {
      cache.dbPool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
      cache.dbPoolUrl = databaseUrl;
      cache.dbReady = undefined;
    }
    const pool = cache.dbPool;
    cache.dbReady ??= applyPostgresMigrations(databaseUrl).catch((error: unknown) => {
      cache.dbReady = undefined;
      throw error;
    });
    await cache.dbReady;
    return (await pool.query(text, params)).rows as T[];
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await (await cache.dbLocal).query<T>(text, params)).rows;
}

async function applyPostgresMigrations(databaseUrl: string): Promise<void> {
  const client = new pg.Client({ connectionString: readEnv("DATABASE_URL_UNPOOLED") || databaseUrl });
  await client.connect();
  try {
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    for (const migration of (await loadMigrations()).filter((item) => !done.has(item.name))) {
      await client.query("begin");
      try {
        await client.query(migration.sql);
        await client.query("insert into schema_migrations (name) values ($1)", [migration.name]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
    await client.end();
  }
}

async function startLocal(): Promise<LocalDb> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    for (const migration of (await loadMigrations()).filter((item) => !done.has(item.name))) {
      await db.transaction(async (tx) => {
        await tx.exec(migration.sql);
        await tx.query("insert into schema_migrations (name) values ($1)", [migration.name]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
