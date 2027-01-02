import fs from 'node:fs/promises';
import path from 'node:path';
import { DbClient } from './client';

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

function resolveMigrationsDir(): string {
  return path.resolve(process.cwd(), 'db', 'migrations');
}

/**
 * Splits a multi-statement PostgreSQL SQL migration file cleanly on top-level
 * semicolons (outside quotes/comments) so both `pg` and `PGlite` can execute
 * each statement inside a single transaction.
 */
function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1] ?? '';

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }

    if (inBlockComment) {
      current += ch;
      if (ch === '*' && next === '/') {
        current += next;
        i += 1;
        inBlockComment = false;
      }
      continue;
    }

    if (!inSingleQuote) {
      if (ch === '-' && next === '-') {
        current += ch + next;
        i += 1;
        inLineComment = true;
        continue;
      }
      if (ch === '/' && next === '*') {
        current += ch + next;
        i += 1;
        inBlockComment = true;
        continue;
      }
    }

    if (ch === "'") {
      current += ch;
      if (inSingleQuote && next === "'") {
        current += next;
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === ';' && !inSingleQuote) {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) {
    statements.push(tail);
  }

  return statements;
}

export async function listMigrationFiles(): Promise<string[]> {
  const migrationsDir = resolveMigrationsDir();
  const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Idempotently runs all `.sql` files in `db/migrations/` ordered lexicographically,
 * tracking applied versions inside `schema_migrations` within a transaction.
 */
export async function ensureMigrated(db: DbClient): Promise<MigrationResult> {
  const migrationsDir = resolveMigrationsDir();
  const migrationFiles = await listMigrationFiles();

  const applied: string[] = [];
  const skipped: string[] = [];

  await db.transaction(async (tx) => {
    await tx.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const existingRes = await tx.query<{ version: string }>(
      `SELECT version FROM schema_migrations ORDER BY version ASC`
    );
    const appliedSet = new Set(existingRes.rows.map((r) => r.version));

    for (const fileName of migrationFiles) {
      if (appliedSet.has(fileName)) {
        skipped.push(fileName);
        continue;
      }

      const filePath = path.join(migrationsDir, fileName);
      const sqlContent = await fs.readFile(filePath, 'utf8');
      const statements = splitSqlStatements(sqlContent);

      for (const stmt of statements) {
        await tx.query(stmt);
      }

      await tx.query(
        `INSERT INTO schema_migrations (version, applied_at) VALUES ($1, NOW()) ON CONFLICT (version) DO NOTHING`,
        [fileName]
      );
      applied.push(fileName);
    }
  });

  return { applied, skipped };
}
