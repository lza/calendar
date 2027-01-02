import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { extractModuleSpecifiers } from "./lib/monorepo-boundary-policy.mjs";
import {
  validateAppDatabaseImports,
  validateCanonicalSchemaOwnership,
  validateMigrationAuthority,
  validateSsoPublicSchemaExport,
} from "./lib/drizzle-runtime-ownership-policy.mjs";

const root = process.cwd();
const ignored = new Set([".git", ".next", "node_modules", "dist", "build", "coverage", "artifacts"]);
const sourceExtensions = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);

async function walk(directory, predicate, output = []) {
  let entries = [];
  try { entries = await readdir(path.join(root, directory), { withFileTypes: true }); } catch { return output; }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) await walk(path.posix.join(directory, entry.name), predicate, output);
    } else if (entry.isFile()) {
      const relative = path.posix.join(directory, entry.name);
      if (predicate(relative)) output.push(relative);
    }
  }
  return output;
}

const configPaths = (await walk(".", file => /^drizzle\.config\.[cm]?[jt]s$/.test(file)))
  .map(file => file.replace(/^\.\//, ""));
const configPath = configPaths[0];
const configSource = configPath ? await readFile(path.join(root, configPath), "utf8") : "";
const outputMatch = /out\s*:\s*["']([^"']+)["']/.exec(configSource);
const outputDirectories = outputMatch ? [outputMatch[1].replace(/^\.\//, "")] : [];
const schemaMatch = /schema\s*:\s*(\[[\s\S]*?\]|["'][^"']+["'])/.exec(configSource);
const schemaSources = schemaMatch
  ? [...schemaMatch[1].matchAll(/["']([^"']+)["']/g)].map(match => match[1])
  : [];

const rootPackage = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const appManifests = await Promise.all(["apps/sso", "apps/calendar"].map(async appPath => ({
  path: appPath,
  manifest: JSON.parse(await readFile(path.join(root, appPath, "package.json"), "utf8")),
})));

const sourceFiles = await walk("apps", file => sourceExtensions.has(path.extname(file)));
const importEdges = [];
for (const file of sourceFiles) {
  const source = await readFile(path.join(root, file), "utf8");
  for (const specifier of extractModuleSpecifiers(source, file)) {
    let resolvedPath = null;
    if (specifier.startsWith("@/")) resolvedPath = specifier.slice(2);
    else if (specifier.startsWith(".")) resolvedPath = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
    importEdges.push({ from: file, specifier, resolvedPath });
  }
}

const canonicalSchemaSources = {
  rootAuthSecuritySource: await readFile(path.join(root, "lib/db/schema/auth-security.ts"), "utf8"),
  rootSchemaIndexSource: await readFile(path.join(root, "lib/db/schema/index.ts"), "utf8"),
  ssoAuthAuditEventSource: await readFile(path.join(root, "apps/sso/db/schema/auth-audit-event.ts"), "utf8"),
  ssoSchemaIndexSource: await readFile(path.join(root, "apps/sso/db/schema/index.ts"), "utf8"),
  rootCompatibilityAdapterSource: await readFile(path.join(root, "lib/db/auth-audit-event.ts"), "utf8"),
};

const errors = [
  ...validateCanonicalSchemaOwnership(canonicalSchemaSources),
  ...validateSsoPublicSchemaExport(appManifests.find((app) => app.path === "apps/sso")?.manifest),
  ...validateMigrationAuthority({
    configPaths,
    outputDirectories,
    rootScripts: rootPackage.scripts ?? {},
    appManifests,
    schemaSources,
  }),
  ...validateAppDatabaseImports(importEdges),
];

if (errors.length > 0) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("ADR-037 Drizzle migration authority and app database import boundaries passed.");
  console.log("Canonical config: " + configPaths[0]);
  console.log("Migration output: " + outputDirectories[0]);
  console.log("App source files scanned: " + sourceFiles.length);
}
