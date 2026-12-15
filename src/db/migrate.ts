import path from "node:path";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
import { getConfig } from "@/lib/config";
import { createDatabaseHandle } from "./index";
import * as schema from "./schema";

async function main() {
  const cfg = getConfig();
  const targetUrl = cfg.databaseUrlUnpooled || cfg.databaseUrl;
  if (!targetUrl) {
    throw new Error("DATABASE_URL_UNPOOLED or DATABASE_URL is required to migrate.");
  }

  if (
    targetUrl === ":memory:" ||
    targetUrl.startsWith("pglite://") ||
    targetUrl.startsWith("./") ||
    targetUrl.startsWith("/")
  ) {
    const handle = await createDatabaseHandle(targetUrl);
    await handle.close();
    console.log("PGlite migrations applied cleanly.");
    return;
  }

  if (!neonConfig.webSocketConstructor && typeof globalThis.WebSocket !== "undefined") {
    neonConfig.webSocketConstructor = globalThis.WebSocket;
  }
  const pool = new Pool({ connectionString: targetUrl, max: 1 });
  try {
    const db = drizzleNeon(pool, { schema });
    await migrateNeon(db, {
      migrationsFolder: path.resolve(process.cwd(), "drizzle"),
    });
    console.log("Neon Postgres migrations applied cleanly.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
