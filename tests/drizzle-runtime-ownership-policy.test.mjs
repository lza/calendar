import assert from "node:assert/strict";
import { test } from "node:test";
import {
  validateAppDatabaseImports,
  validateMigrationAuthority,
} from "../scripts/lib/drizzle-runtime-ownership-policy.mjs";

const validInput = () => ({
  configPaths: ["drizzle.config.ts"],
  outputDirectories: ["drizzle/migrations"],
  rootScripts: {
    "db:migrate": "drizzle-kit generate",
    "db:deploy": "tsx scripts/assert-database-target.ts deploy && drizzle-kit migrate",
  },
  appManifests: [
    { path: "apps/sso", manifest: { name: "@carve-time/sso", scripts: {} } },
    { path: "apps/calendar", manifest: { name: "@carve-time/calendar", scripts: {} } },
  ],
  schemaSources: [
    "./lib/db/schema/index.ts",
    "./apps/sso/db/schema/**/*.ts",
    "./apps/calendar/db/schema/**/*.ts",
  ],
});

test("accepts the single root Drizzle authority discovering the transitional and both app schema trees", () => {
  assert.deepEqual(validateMigrationAuthority(validInput()), []);
});

test("rejects missing, duplicate, or app-local Drizzle configuration and migration outputs", () => {
  const input = validInput();
  input.configPaths = ["drizzle.config.ts", "apps/sso/drizzle.config.ts"];
  input.outputDirectories = ["drizzle/migrations", "apps/sso/db/migrations"];
  const errors = validateMigrationAuthority(input);
  assert.ok(errors.some(error => error.includes("Exactly one canonical root drizzle.config.ts")));
  assert.ok(errors.some(error => error.includes("Exactly one canonical Drizzle migration output")));
});

test("rejects wrong singleton config/output paths and absent schema/script declarations", () => {
  const input = validInput();
  input.configPaths = ["apps/sso/drizzle.config.ts"];
  input.outputDirectories = ["apps/calendar/db/migrations"];
  input.rootScripts = undefined;
  input.schemaSources = null;
  const errors = validateMigrationAuthority(input);
  assert.ok(errors.some(error => error.includes("canonical root drizzle.config.ts")));
  assert.ok(errors.some(error => error.includes("canonical Drizzle migration output")));
  assert.ok(errors.some(error => error.includes("root db:migrate")));
  assert.ok(errors.some(error => error.includes("root db:deploy")));
  assert.ok(errors.some(error => error.includes("schema discovery sources")));
  assert.equal(errors.filter(error => error.includes("must discover schema source")).length, 3);
});

test("rejects missing root migration command ownership and incomplete schema discovery", () => {
  const input = validInput();
  input.rootScripts = { "db:migrate": "echo no-op", "db:deploy": undefined };
  input.schemaSources = ["./lib/db/schema/index.ts"];
  const errors = validateMigrationAuthority(input);
  assert.ok(errors.some(error => error.includes("root db:migrate")));
  assert.ok(errors.some(error => error.includes("root db:deploy")));
  assert.equal(errors.filter(error => error.includes("must discover schema source")).length, 2);
});

test("rejects malformed app inventory, unexpected apps, and package-local migrators", () => {
  const malformed = validInput();
  malformed.appManifests = null;
  assert.ok(validateMigrationAuthority(malformed).some(error => error.includes("Exactly the SSO and Calendar")));

  const input = validInput();
  input.appManifests.push({ path: "apps/other", manifest: { name: "@carve-time/other" } });
  input.appManifests[0].manifest.devDependencies = { "drizzle-kit": "0.31.11" };
  input.appManifests[1].manifest.scripts = {
    migrate: "drizzle-kit migrate",
    "db:reset": "node reset.mjs",
  };
  const errors = validateMigrationAuthority(input);
  assert.ok(errors.some(error => error.includes("Unexpected app manifest")));
  assert.ok(errors.some(error => error.includes("package-local drizzle-kit")));
  assert.ok(errors.some(error => error.includes("independent migration command")));
});

test("rejects root aggregate DB imports from both apps and each supported root path form", () => {
  const errors = validateAppDatabaseImports([
    { from: "apps/sso/src/service.ts", specifier: "@/lib/db/client" },
    { from: "apps/calendar/src/service.ts", specifier: "lib/db/client" },
    { from: "apps/calendar/src/schema.ts", specifier: "../../../lib/db/schema/index.ts", resolvedPath: "lib/db/schema/index.ts" },
  ]);
  assert.equal(errors.length, 3);
  assert.ok(errors.every(error => error.includes("root aggregate Drizzle")));
});

test("rejects private cross-app imports but accepts same-app and non-app imports", () => {
  const errors = validateAppDatabaseImports([
    { from: "apps/sso/src/service.ts", specifier: "../calendar/db/client.js", resolvedPath: "apps/calendar/db/client.ts" },
    { from: "apps/calendar/src/service.ts", specifier: "./db/client.js", resolvedPath: "apps/calendar/db/client.ts" },
    { from: "lib/security/root.ts", specifier: "@/lib/db/client" },
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /must not import private database\/source files from apps\/calendar/);
});

test("handles malformed import inventories and unresolved specifiers without inventing ownership", () => {
  assert.deepEqual(validateAppDatabaseImports(undefined), ["App database import inventory must be an array."]);
  assert.deepEqual(validateAppDatabaseImports([
    undefined,
    { from: "apps/sso/src/service.ts", specifier: null },
    { from: "apps/calendar/src/service.ts", specifier: "./local.js", resolvedPath: null },
  ]), []);
});

test("rejects non-array config/output inventories and safely handles absent app manifests", () => {
  const input = validInput();
  input.configPaths = null;
  input.outputDirectories = null;
  input.appManifests = [
    { path: "apps/sso", manifest: null },
    { path: "apps/calendar", manifest: null },
  ];
  const errors = validateMigrationAuthority(input);
  assert.ok(errors.some(error => error.includes("canonical root drizzle.config.ts")));
  assert.ok(errors.some(error => error.includes("canonical Drizzle migration output")));
});
