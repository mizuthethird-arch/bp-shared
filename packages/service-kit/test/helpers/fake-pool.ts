import type { DbPool } from '../../src/db.js';

/** An in-memory stand-in for the pool: keeps the schema_migrations ledger and records every other statement. */
export class FakePool {
  ledger = new Map<string, string>();
  executed: string[] = [];

  query = (sql: string, params: string[] = []): Promise<unknown> => {
    if (sql.startsWith('SELECT name, checksum')) {
      const rows = [...this.ledger.keys()].sort().map((name) => ({ name, checksum: this.ledger.get(name) }));
      return Promise.resolve([rows]);
    }
    if (sql.startsWith('INSERT INTO schema_migrations')) {
      this.ledger.set(String(params[0]), String(params[1]));
    } else if (sql.startsWith('DELETE FROM schema_migrations')) {
      this.ledger.delete(String(params[0]));
    } else if (!sql.startsWith('CREATE TABLE IF NOT EXISTS schema_migrations')) {
      this.executed.push(sql);
    }
    return Promise.resolve([[]]);
  };

  asPool(): DbPool {
    return this as unknown as DbPool;
  }
}
