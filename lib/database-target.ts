export type DatabaseEnvironment = "development" | "test" | "production";
export type DatabaseTargetOperation = "development" | "seed" | "seed-reference" | "reset" | "deploy";

export interface DatabaseTargetEnvironment {
  DATABASE_URL?: string;
  MIGRATION_DATABASE_URL?: string;
  DATABASE_ENVIRONMENT?: string;
  AUTH_PERSISTENCE_TEST_DATABASE_URL?: string;
  DATABASE_RESET_CONFIRMATION?: string;
  DATABASE_SEED_CONFIRMATION?: string;
  DATABASE_EXPECTED_SERVER_ADDRESS?: string;
  NODE_ENV?: string;
  CI?: string;
}

export interface ValidatedDatabaseTarget {
  url: string;
  databaseName: string;
  hostname: string;
  environment: DatabaseEnvironment;
  operation: DatabaseTargetOperation;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const ENVIRONMENTS = new Set<DatabaseEnvironment>(["development", "test", "production"]);

export function validateDatabaseTarget(
  env: DatabaseTargetEnvironment,
  operation: DatabaseTargetOperation,
): ValidatedDatabaseTarget {
  const usesMigrationIdentity = operation === "deploy" || operation === "reset";
  const rawUrl = (usesMigrationIdentity ? env.MIGRATION_DATABASE_URL : env.DATABASE_URL)?.trim();
  if (!rawUrl) {
    throw new Error(usesMigrationIdentity
      ? "MIGRATION_DATABASE_URL is required for schema-changing database commands."
      : "DATABASE_URL is required. No database command may use an implicit fallback.");
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }

  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("DATABASE_URL must use the postgresql:// or postgres:// protocol.");
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!databaseName || databaseName.includes("/")) {
    throw new Error("DATABASE_URL must identify exactly one PostgreSQL database.");
  }

  const environment = env.DATABASE_ENVIRONMENT;
  if (!environment || !ENVIRONMENTS.has(environment as DatabaseEnvironment)) {
    throw new Error("DATABASE_ENVIRONMENT must explicitly be development, test, or production.");
  }

  const normalizedEnvironment = environment as DatabaseEnvironment;
  const hostname = url.hostname.toLowerCase();
  const runtimeRawUrl = env.DATABASE_URL?.trim();
  if (usesMigrationIdentity) {
    if (!runtimeRawUrl) throw new Error("DATABASE_URL is required alongside MIGRATION_DATABASE_URL.");
    let runtimeUrl: URL;
    try { runtimeUrl = new URL(runtimeRawUrl); }
    catch { throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL."); }
    const sameTarget = runtimeUrl.protocol === url.protocol &&
      runtimeUrl.hostname.toLowerCase() === hostname &&
      (runtimeUrl.port || "5432") === (url.port || "5432") &&
      decodeURIComponent(runtimeUrl.pathname.slice(1)) === databaseName;
    if (!sameTarget) throw new Error("DATABASE_URL and MIGRATION_DATABASE_URL must target the same PostgreSQL server and database.");
    if (decodeURIComponent(url.username) !== "calendar_migrator") {
      throw new Error("MIGRATION_DATABASE_URL must authenticate as the non-superuser calendar_migrator role.");
    }
    if (decodeURIComponent(runtimeUrl.username) !== "calendar_runtime") {
      throw new Error("DATABASE_URL must authenticate as the non-owner calendar_runtime role.");
    }
  } else if (decodeURIComponent(url.username) !== "calendar_runtime") {
    throw new Error("DATABASE_URL must authenticate as the non-owner calendar_runtime role.");
  }
  const isLoopback = LOOPBACK_HOSTS.has(hostname);

  if (operation === "development") {
    if (normalizedEnvironment !== "development" || !isLoopback) {
      throw new Error("Development database commands are restricted to an explicitly labeled local PostgreSQL database.");
    }
    if (databaseName.toLowerCase().endsWith("_test")) {
      throw new Error("A *_test database cannot be used as the development database target.");
    }
  }

  if (operation === "seed") {
    if (normalizedEnvironment === "production") {
      throw new Error("Seed scripts are blocked for production databases.");
    }
    if (normalizedEnvironment === "development" && !isLoopback) {
      throw new Error("Development seed scripts are restricted to local PostgreSQL.");
    }
    if (normalizedEnvironment === "test") {
      if (!databaseName.toLowerCase().endsWith("_test")) {
        throw new Error("Test seed scripts require a database name ending in _test.");
      }
      if (!env.AUTH_PERSISTENCE_TEST_DATABASE_URL || runtimeRawUrl !== env.AUTH_PERSISTENCE_TEST_DATABASE_URL) {
        throw new Error("For test seeding, DATABASE_URL must exactly match AUTH_PERSISTENCE_TEST_DATABASE_URL.");
      }
    }
  }


  if (operation === "seed-reference") {
    if (normalizedEnvironment === "development" && !isLoopback) {
      throw new Error("Development reference-data seeds are restricted to local PostgreSQL.");
    }
    if (normalizedEnvironment === "test") {
      if (!databaseName.toLowerCase().endsWith("_test")) {
        throw new Error("Test reference-data seeds require a database name ending in _test.");
      }
      if (!env.AUTH_PERSISTENCE_TEST_DATABASE_URL || runtimeRawUrl !== env.AUTH_PERSISTENCE_TEST_DATABASE_URL) {
        throw new Error("For test reference-data seeds, DATABASE_URL must exactly match AUTH_PERSISTENCE_TEST_DATABASE_URL.");
      }
    }
    if (normalizedEnvironment === "production" && env.DATABASE_SEED_CONFIRMATION !== databaseName) {
      throw new Error("Production reference-data seed refused. Set DATABASE_SEED_CONFIRMATION to the exact target database name.");
    }
  }

  if (operation === "reset") {
    if (normalizedEnvironment === "production" || env.NODE_ENV === "production") {
      throw new Error("Database reset is forbidden for production.");
    }
    if (env.DATABASE_RESET_CONFIRMATION !== databaseName) {
      throw new Error("Reset refused. Set DATABASE_RESET_CONFIRMATION to the exact target database name.");
    }
    if (normalizedEnvironment === "development" && !isLoopback) {
      throw new Error("Development database reset is restricted to local PostgreSQL.");
    }
    if (normalizedEnvironment === "test") {
      if (!databaseName.toLowerCase().endsWith("_test")) {
        throw new Error("Test database reset requires a database name ending in _test.");
      }
      if (!env.AUTH_PERSISTENCE_TEST_DATABASE_URL || runtimeRawUrl !== env.AUTH_PERSISTENCE_TEST_DATABASE_URL) {
        throw new Error("For test reset, DATABASE_URL must exactly match AUTH_PERSISTENCE_TEST_DATABASE_URL.");
      }
      if (env.CI !== "true" && !isLoopback) {
        throw new Error("Local test database reset is restricted to loopback PostgreSQL.");
      }
    }
  }

  if (operation === "deploy") {
    if (normalizedEnvironment === "test") {
      if (!databaseName.toLowerCase().endsWith("_test")) {
        throw new Error("A test deployment target must use a database name ending in _test.");
      }
      if (!env.AUTH_PERSISTENCE_TEST_DATABASE_URL || runtimeRawUrl !== env.AUTH_PERSISTENCE_TEST_DATABASE_URL) {
        throw new Error("For test migrations, DATABASE_URL must exactly match AUTH_PERSISTENCE_TEST_DATABASE_URL.");
      }
    }
    if (normalizedEnvironment === "development" && !isLoopback) {
      throw new Error("Development migrations are restricted to local PostgreSQL.");
    }
  }

  return {
    url: rawUrl,
    databaseName,
    hostname,
    environment: normalizedEnvironment,
    operation,
  };
}
