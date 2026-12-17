import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import * as fs from "fs";
import * as path from "path";
import { runSeed } from "@/db/seed";

export async function createTestDatabase() {
  const pglite = new PGlite();
  const db = drizzle(pglite, { schema });

  // Read and apply migration SQL
  const migrationSqlPath = path.resolve(process.cwd(), "src/db/migrations/0000_silly_brood.sql");
  const sqlContent = fs.readFileSync(migrationSqlPath, "utf-8");
  
  // Split statements by Drizzle statement-breakpoint
  const statements = sqlContent
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const statement of statements) {
    await pglite.exec(statement);
  }

  // Seed default categories, settings, and founder listing
  await runSeed(db);

  return { pglite, db };
}
