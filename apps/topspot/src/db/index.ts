import * as schema from "./schema";
import * as path from "path";
import * as fs from "fs";

declare global {
  var __topspot_db_instance: any;
  var __topspot_init_promise: Promise<any> | null;
}

export async function getDb() {
  if (globalThis.__topspot_db_instance) {
    return globalThis.__topspot_db_instance;
  }

  if (globalThis.__topspot_init_promise) {
    return await globalThis.__topspot_init_promise;
  }

  globalThis.__topspot_init_promise = (async () => {
    const connectionString = process.env.DATABASE_URL;
    const isRemotePostgres =
      connectionString &&
      !connectionString.includes("localhost:5432") &&
      !connectionString.includes("127.0.0.1:5432");

    if (isRemotePostgres) {
      try {
        const { drizzle } = await import("drizzle-orm/postgres-js");
        const postgres = (await import("postgres")).default;
        const client = postgres(connectionString, {
          max: 10,
          idle_timeout: 20,
          connect_timeout: 10,
        });
        const remoteDb = drizzle(client, { schema });
        globalThis.__topspot_db_instance = remoteDb;
        return remoteDb;
      } catch (err) {
        console.warn("Could not connect to remote DATABASE_URL, using local embedded engine:", err);
      }
    }

    // Local embedded database using PGlite in single-process memory/storage
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");

    const pglite = new PGlite(); // In-memory instance per dev server lifecycle, fast and 0 lock contention
    const localDb = drizzle(pglite, { schema });

    // Apply schema statements
    const migrationSqlPath = path.resolve(process.cwd(), "src/db/migrations/0000_silly_brood.sql");
    if (fs.existsSync(migrationSqlPath)) {
      const sqlContent = fs.readFileSync(migrationSqlPath, "utf-8");
      const statements = sqlContent
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const statement of statements) {
        try {
          await pglite.exec(statement);
        } catch {
          // ignore already existing
        }
      }
    }

    // Seed default categories & founder listing
    try {
      const { runSeed } = await import("./seed");
      await runSeed(localDb);
    } catch (e) {
      console.error("Auto-seed error:", e);
    }

    globalThis.__topspot_db_instance = localDb;
    return localDb;
  })();

  return await globalThis.__topspot_init_promise;
}

export const db = new Proxy({} as any, {
  get(_target, prop) {
    if (globalThis.__topspot_db_instance) {
      return globalThis.__topspot_db_instance[prop];
    }
    return (...args: any[]) => {
      return (async () => {
        const resolved = await getDb();
        const fn = resolved[prop];
        if (typeof fn === "function") {
          return fn.apply(resolved, args);
        }
        return fn;
      })();
    };
  },
});

export type Database = typeof db;
