import type { Database, DatabaseTransaction } from "../../lib/db/client";

class RollbackAfterTest extends Error {
  constructor() {
    super("ROLLBACK_TEST_TRANSACTION");
    this.name = "RollbackAfterTest";
  }
}

/**
 * Runs an ordinary PostgreSQL integration test in one outer transaction.
 * Nested service transactions become savepoints; the sentinel error always
 * rolls back the outer transaction after the callback succeeds.
 *
 * Do not use for tests that assert cross-connection concurrency, lock waits,
 * commit visibility, or HTTP routes running in a separate process.
 */
export async function withRollbackTransaction<T>(
  database: Database,
  operation: (tx: DatabaseTransaction) => Promise<T>,
): Promise<T> {
  const rollback = new RollbackAfterTest();
  let result!: T;
  try {
    await database.transaction(async (tx) => {
      result = await operation(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result;
}
