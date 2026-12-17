import { getPool, runMigrations } from './index';

async function main() {
  try {
    const result = await runMigrations();
    console.log(
      result.applied.length > 0
        ? `Applied migrations: ${result.applied.join(', ')}`
        : `All migrations already applied (${result.alreadyApplied.join(', ')}).`
    );
  } finally {
    await getPool().end().catch(() => undefined);
  }
}

main().catch((error) => {
  console.error('Migration failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
