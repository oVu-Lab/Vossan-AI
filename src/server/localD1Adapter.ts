import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { UserSyncCoordinatorDO } from './cloudflare/userSyncCoordinatorDO';
import type {
  D1DatabaseLike,
  D1PreparedStatementLike,
  D1ResultLike,
  DurableObjectNamespaceLike,
  DurableObjectStateLike,
  DurableObjectStorageLike,
  DurableObjectStubLike,
} from './cloudflare/types';

/**
 * Node 24 SQLite-backed Cloudflare D1 & UserSyncCoordinatorDO Adapter (Local Dev & Tests Only).
 *
 * NEVER imported by `src/server/cloudflare/worker.ts` so the Workers bundle stays 100% Web-Standard
 * with zero `node:*` built-in dependencies.
 *
 * Executes the actual SQL migrations from `migrations/*.sql` against SQLite so local development
 * and automated tests exercise real relational constraints, indexes, and SQL queries.
 */

class SqlitePreparedStatement implements D1PreparedStatementLike {
  private readonly db: DatabaseSync;
  private readonly query: string;
  private readonly params: SQLInputValue[];

  constructor(db: DatabaseSync, query: string, params: SQLInputValue[] = []) {
    this.db = db;
    this.query = query;
    this.params = params;
  }

  bind(...values: unknown[]): D1PreparedStatementLike {
    const normalized = values.map((v) => {
      if (v === undefined) return null;
      if (typeof v === 'boolean') return v ? 1 : 0;
      return v as SQLInputValue;
    });
    return new SqlitePreparedStatement(this.db, this.query, normalized);
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.query);
    const row = stmt.get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName !== undefined) return (row[colName] as T) ?? null;
    return row as T;
  }

  async run<T = Record<string, unknown>>(): Promise<D1ResultLike<T>> {
    const stmt = this.db.prepare(this.query);
    const info = stmt.run(...this.params);
    return {
      results: [],
      success: true,
      meta: {
        changes: Number(info.changes ?? 0),
        last_row_id: Number(info.lastInsertRowid ?? 0),
      },
    };
  }

  async all<T = Record<string, unknown>>(): Promise<D1ResultLike<T>> {
    const stmt = this.db.prepare(this.query);
    const rows = stmt.all(...this.params) as T[];
    return {
      results: rows,
      success: true,
      meta: {
        rows_read: rows.length,
      },
    };
  }

  executeSync(): D1ResultLike {
    const trimmed = this.query.trim().toUpperCase();
    const stmt = this.db.prepare(this.query);
    if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.startsWith('PRAGMA')) {
      const rows = stmt.all(...this.params) as Record<string, unknown>[];
      return { results: rows, success: true, meta: { rows_read: rows.length } };
    }
    const info = stmt.run(...this.params);
    return {
      results: [],
      success: true,
      meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) },
    };
  }
}

export class LocalSqliteD1Database implements D1DatabaseLike {
  readonly raw: DatabaseSync;

  constructor(filename = ':memory:') {
    this.raw = new DatabaseSync(filename);
    this.raw.exec('PRAGMA foreign_keys = ON;');
  }

  prepare(query: string): D1PreparedStatementLike {
    return new SqlitePreparedStatement(this.raw, query);
  }

  async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]): Promise<D1ResultLike<T>[]> {
    this.raw.exec('BEGIN');
    try {
      const results: D1ResultLike<T>[] = [];
      for (const stmt of statements) {
        results.push((stmt as SqlitePreparedStatement).executeSync() as D1ResultLike<T>);
      }
      this.raw.exec('COMMIT');
      return results;
    } catch (err) {
      try {
        this.raw.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    const start = Date.now();
    this.raw.exec(query);
    return { count: 1, duration: Date.now() - start };
  }

  private hasTableColumn(tableName: string, columnName: string): boolean {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tableName)) return false;
    const rows = this.raw.prepare(`PRAGMA table_info("${tableName}")`).all() as Array<{ name?: string }>;
    return rows.some((r) => r.name?.toLowerCase() === columnName.toLowerCase());
  }

  private execMigrationIdempotently(sql: string): void {
    try {
      this.raw.exec(sql);
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes('duplicate column name')) {
        throw err;
      }
    }

    // Reconcile pre-existing local dev SQLite files created before _meridian_migrations tracking existed:
    // strip line comments, execute statement-by-statement, and skip ALTER TABLE ADD COLUMN if already present.
    const withoutLineComments = sql
      .split('\n')
      .map((line) => {
        const trimmed = line.trimStart();
        return trimmed.startsWith('--') ? '' : line;
      })
      .join('\n');

    const statements = withoutLineComments
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      const addColMatch = /^ALTER\s+TABLE\s+["'`]?([A-Za-z_][A-Za-z0-9_]*)["'`]?\s+ADD\s+COLUMN\s+["'`]?([A-Za-z_][A-Za-z0-9_]*)["'`]?/i.exec(
        stmt,
      );
      if (addColMatch && this.hasTableColumn(addColMatch[1], addColMatch[2])) {
        continue;
      }
      this.raw.exec(`${stmt};`);
    }
  }

  applyMigrationsDir(migrationsDir: string): string[] {
    this.raw.exec(`
      CREATE TABLE IF NOT EXISTS _meridian_migrations (
        name TEXT PRIMARY KEY,
        applied_at_ms INTEGER NOT NULL
      );
    `);

    const existingRows = this.raw
      .prepare('SELECT name FROM _meridian_migrations')
      .all() as Array<{ name?: string }>;
    const appliedSet = new Set(existingRows.map((r) => r.name).filter((n): n is string => Boolean(n)));

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const recordStmt = this.raw.prepare(
      'INSERT OR IGNORE INTO _meridian_migrations (name, applied_at_ms) VALUES (?, ?)',
    );

    for (const file of files) {
      if (appliedSet.has(file)) {
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      this.execMigrationIdempotently(sql);
      recordStmt.run(file, Date.now());
    }
    return files;
  }

  close(): void {
    this.raw.close();
  }
}

export function createInMemorySyncCoordinatorNamespace(now: () => number = () => Date.now()): DurableObjectNamespaceLike {
  const instances = new Map<string, UserSyncCoordinatorDO>();
  return {
    idFromName(name: string) {
      return { toString: () => name };
    },
    get(id) {
      const key = id.toString();
      let instance = instances.get(key);
      if (!instance) {
        const kv = new Map<string, unknown>();
        const storage: DurableObjectStorageLike = {
          async get<T>(k: string) {
            return kv.get(k) as T | undefined;
          },
          async put<T>(k: string, v: T) {
            kv.set(k, structuredClone(v));
          },
          async delete(k: string) {
            return kv.delete(k);
          },
          async deleteAll() {
            kv.clear();
          },
          async setAlarm() {},
          async deleteAlarm() {},
        };
        let chain = Promise.resolve();
        const state: DurableObjectStateLike = {
          id,
          storage,
          blockConcurrencyWhile<T>(cb: () => Promise<T>): Promise<T> {
            const next = chain.then(cb, cb);
            chain = next.then(
              () => undefined,
              () => undefined,
            );
            return next;
          },
        };
        instance = new UserSyncCoordinatorDO(state, undefined, now);
        instances.set(key, instance);
      }
      const stub: DurableObjectStubLike = {
        fetch: (input, init) => {
          const req = input instanceof Request ? input : new Request(String(input), init);
          return instance!.fetch(req);
        },
      };
      return stub;
    },
  };
}
