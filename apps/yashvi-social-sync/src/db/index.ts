import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { EMBEDDED_MIGRATIONS } from './migration-sql';

declare global {
  var __yssPgPool: Pool | undefined;
  var __yssSchemaReady: Promise<void> | undefined;
}

const MIGRATION_VERSIONS = ['001_initial_schema', '002_api_credentials'] as const;
const SCHEMA_ADVISORY_LOCK_ID = 72839104;

function shouldUseSsl(connectionString: string): boolean {
  if (
    connectionString.includes('sslmode=require') ||
    connectionString.includes('ssl=true') ||
    connectionString.includes('neon.tech') ||
    connectionString.includes('supabase.co') ||
    connectionString.includes('supabase.com')
  ) {
    return true;
  }
  return (
    isCloudServerlessRuntime() &&
    !connectionString.includes('localhost') &&
    !connectionString.includes('127.0.0.1') &&
    !connectionString.includes('sslmode=disable')
  );
}

export function isCloudServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.NETLIFY);
}

export function getDatabaseConnectionString(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.NETLIFY_DB_URL?.trim() ||
    ''
  );
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getDatabaseConnectionString());
}

export function isLocalFallbackEnabled(): boolean {
  return !isDatabaseConfigured() && !isCloudServerlessRuntime();
}

export function isStorageReady(): boolean {
  return isDatabaseConfigured() || isLocalFallbackEnabled();
}

export function persistLocalEnvEntries(entries: Record<string, string>): void {
  if (isCloudServerlessRuntime()) return;

  for (const [key, val] of Object.entries(entries)) {
    process.env[key] = val;
  }

  const envPath = path.join(process.cwd(), '.env.local');
  const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const lines = existing.split(/\r?\n/);
  const updatedKeys = new Set<string>();

  const nextLines = lines.map((line) => {
    const match = /^([A-Z0-9_]+)\s*=/.exec(line);
    if (!match) return line;
    const key = match[1];
    if (key in entries) {
      updatedKeys.add(key);
      const escaped = entries[key].replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `${key}="${escaped}"`;
    }
    return line;
  });

  for (const [key, val] of Object.entries(entries)) {
    if (!updatedKeys.has(key)) {
      const escaped = val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      nextLines.push(`${key}="${escaped}"`);
    }
  }

  const normalized = nextLines.join('\n').replace(/\n+$/, '\n');
  fs.writeFileSync(envPath, normalized, 'utf8');
}

export async function configureDatabaseUrl(
  rawUrl: string
): Promise<{ applied: string[]; alreadyApplied: string[] }> {
  const connectionString = rawUrl.trim();
  if (
    !connectionString.startsWith('postgres://') &&
    !connectionString.startsWith('postgresql://')
  ) {
    throw new Error(
      'Invalid PostgreSQL URL. It must start with postgresql:// or postgres://'
    );
  }

  const testPool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 10_000,
    ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : undefined,
  });

  let migrationResult: { applied: string[]; alreadyApplied: string[] };
  try {
    const client = await testPool.connect();
    try {
      await client.query('SELECT 1');
      migrationResult = await runMigrations(client);
    } finally {
      client.release();
    }
  } finally {
    await testPool.end().catch(() => undefined);
  }

  if (globalThis.__yssPgPool) {
    await globalThis.__yssPgPool.end().catch(() => undefined);
    globalThis.__yssPgPool = undefined;
  }
  globalThis.__yssSchemaReady = undefined;
  process.env.DATABASE_URL = connectionString;

  if (!isCloudServerlessRuntime()) {
    persistLocalEnvEntries({ DATABASE_URL: connectionString });
  }

  return migrationResult;
}

export function getPool(): Pool {
  const connectionString = getDatabaseConnectionString();
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL / NETLIFY_DB_URL environment variable is not set. Configure PostgreSQL first.'
    );
  }

  if (!globalThis.__yssPgPool) {
    globalThis.__yssPgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      ssl: shouldUseSsl(connectionString)
        ? { rejectUnauthorized: false }
        : undefined,
    });
  }

  return globalThis.__yssPgPool;
}

export async function runMigrations(
  client?: PoolClient
): Promise<{ applied: string[]; alreadyApplied: string[] }> {
  const pool = client ? null : getPool();
  const db = client ?? (await pool!.connect());

  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock($1)', [SCHEMA_ADVISORY_LOCK_ID]);

    const existing = await db.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'schema_migrations'
       ) AS exists`
    );

    const appliedSet = new Set<string>();
    if (existing.rows[0]?.exists) {
      const appliedRows = await db.query<{ version: string }>(
        'SELECT version FROM schema_migrations'
      );
      appliedRows.rows.forEach((r) => appliedSet.add(r.version));
    }

    const applied: string[] = [];
    const alreadyApplied: string[] = [];

    for (const version of MIGRATION_VERSIONS) {
      if (appliedSet.has(version)) {
        alreadyApplied.push(version);
        continue;
      }
      const sql = EMBEDDED_MIGRATIONS[version];
      await db.query(sql);
      await db.query(
        'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
        [version]
      );
      applied.push(version);
    }

    await db.query('COMMIT');
    return { applied, alreadyApplied };
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    if (!client && 'release' in db) {
      db.release();
    }
  }
}

export async function ensureSchema(): Promise<void> {
  if (isLocalFallbackEnabled()) {
    return;
  }
  if (!globalThis.__yssSchemaReady) {
    globalThis.__yssSchemaReady = runMigrations()
      .then(() => undefined)
      .catch((err) => {
        globalThis.__yssSchemaReady = undefined;
        throw err;
      });
  }
  await globalThis.__yssSchemaReady;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  await ensureSchema();
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
