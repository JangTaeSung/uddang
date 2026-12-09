import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

// Bracket access stays a runtime read. A build that did not have the variable
// must not freeze an empty string into the server.
function readDatabaseUrl(): string {
  const value = process.env["DATABASE_URL"];
  return typeof value === "string" ? value.trim() : "";
}

// On globalThis, not in module variables: dev servers such as Next.js load this
// module more than once and reload it on edits, and each copy must share one database.
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbPoolUrl?: string;
  dbReady?: Promise<void>;
  dbLocal?: Promise<PGlite>;
};

function migrationsDir(): string {
  const candidates = [join(process.cwd(), "migrations"), join(process.cwd(), "gw-mail", "migrations")];
  return candidates.find((dir) => existsSync(dir)) ?? candidates[0];
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const databaseUrl = readDatabaseUrl();
  if (databaseUrl !== "") {
    if (!cache.dbPool || cache.dbPoolUrl !== databaseUrl) {
      cache.dbPool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
      cache.dbPoolUrl = databaseUrl;
      cache.dbReady = undefined;
    }
    const pool = cache.dbPool;
    cache.dbReady ??= applyMigrations(pool).catch((error: unknown) => {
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

async function applyMigrations(pool: pg.Pool): Promise<void> {
  const dir = migrationsDir();
  const files = (await readdir(dir).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  const client = await pool.connect();
  try {
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    for (const file of files.filter((name) => !done.has(name))) {
      await client.query("begin");
      try {
        await client.query(await readFile(join(dir, file), "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    client.release();
  }
}

async function startLocal(): Promise<PGlite> {
  // Two processes writing one PGlite folder corrupt it, and production builds run
  // several workers, so production builds and servers get a fresh in-memory database.
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const dir = migrationsDir();
    const files = (await readdir(dir).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(join(dir, file), "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
