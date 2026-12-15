import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Pool, neonConfig } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { getConfig } from "@/lib/config";
import * as schema from "./schema";

export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DatabaseHandle {
  db: AppDb;
  kind: "pglite" | "neon";
  close: () => Promise<void>;
}

const MIGRATIONS_DIR = path.resolve(process.cwd(), "drizzle");

function resolvePgliteTarget(databaseUrl: string): string {
  if (
    databaseUrl === ":memory:" ||
    databaseUrl === "memory://" ||
    databaseUrl === "pglite://:memory:"
  ) {
    return "memory://";
  }
  const stripped = databaseUrl.startsWith("pglite://")
    ? databaseUrl.slice("pglite://".length)
    : databaseUrl;
  const resolved = path.resolve(/*turbopackIgnore: true*/ process.cwd(), stripped);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export async function createDatabaseHandle(
  databaseUrl: string
): Promise<DatabaseHandle> {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (
    databaseUrl === ":memory:" ||
    databaseUrl === "memory://" ||
    databaseUrl.startsWith("pglite://") ||
    databaseUrl.startsWith("./") ||
    databaseUrl.startsWith("/")
  ) {
    const dataDir = resolvePgliteTarget(databaseUrl);
    const client = new PGlite(dataDir);
    await client.waitReady;
    const db = drizzlePglite(client, { schema });
    await migratePglite(db, { migrationsFolder: MIGRATIONS_DIR });
    return {
      db: db as unknown as AppDb,
      kind: "pglite",
      close: async () => {
        await client.close();
      },
    };
  }

  if (!neonConfig.webSocketConstructor && typeof globalThis.WebSocket !== "undefined") {
    neonConfig.webSocketConstructor = globalThis.WebSocket;
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
  });
  const db = drizzleNeon(pool, { schema });
  return {
    db: db as unknown as AppDb,
    kind: "neon",
    close: async () => {
      await pool.end();
    },
  };
}

const globalForDb = globalThis as unknown as {
  __sarOakDbPromise?: Promise<DatabaseHandle>;
  __sarOakDbUrl?: string;
};

export async function getDbHandle(): Promise<DatabaseHandle> {
  const cfg = getConfig();
  if (
    globalForDb.__sarOakDbPromise &&
    globalForDb.__sarOakDbUrl === cfg.databaseUrl
  ) {
    return globalForDb.__sarOakDbPromise;
  }
  const promise = createDatabaseHandle(cfg.databaseUrl);
  globalForDb.__sarOakDbPromise = promise;
  globalForDb.__sarOakDbUrl = cfg.databaseUrl;
  return promise;
}

export async function getDb(): Promise<AppDb> {
  const handle = await getDbHandle();
  return handle.db;
}

export async function resetDbCache(): Promise<void> {
  if (globalForDb.__sarOakDbPromise) {
    try {
      const handle = await globalForDb.__sarOakDbPromise;
      await handle.close();
    } catch {
      // ignore close errors during reset
    }
  }
  globalForDb.__sarOakDbPromise = undefined;
  globalForDb.__sarOakDbUrl = undefined;
}
