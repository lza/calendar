class RollbackAfterTest extends Error {
  constructor() {
    super("ROLLBACK_TEST_TRANSACTION");
    this.name = "RollbackAfterTest";
  }
}

type TransactionOf<Database extends { transaction: (operation: never) => Promise<unknown> }> =
  Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Runs an ordinary PostgreSQL integration test in one outer transaction.
 * Nested service transactions become savepoints; the sentinel error always
 * rolls back the outer transaction after the callback succeeds.
 *
 * The helper is app-neutral: callers must supply the exact owning runtime.
 * It does not import, infer, or fall back to the legacy root database.
 *
 * Do not use for tests that assert cross-connection concurrency, lock waits,
 * commit visibility, or HTTP routes running in a separate process.
 */
export async function withRollbackTransaction<
  Database extends { transaction: (...args: never[]) => Promise<unknown> },
  Result,
>(
  database: Database,
  operation: (transaction: TransactionOf<Database>) => Promise<Result>,
): Promise<Result> {
  const rollback = new RollbackAfterTest();
  let result!: Result;
  try {
    await database.transaction(async (transaction: TransactionOf<Database>) => {
      result = await operation(transaction);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result;
}
