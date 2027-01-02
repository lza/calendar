export function validateMigrationAuthority({
  configPaths,
  outputDirectories,
  rootScripts,
  appManifests,
  schemaSources,
}) {
  const errors = [];
  if (!Array.isArray(configPaths) || configPaths.length !== 1 || configPaths[0] !== "drizzle.config.ts") {
    errors.push("Exactly one canonical root drizzle.config.ts must exist.");
  }
  if (!Array.isArray(outputDirectories) || outputDirectories.length !== 1 || outputDirectories[0] !== "drizzle/migrations") {
    errors.push("Exactly one canonical Drizzle migration output directory drizzle/migrations must exist.");
  }
  if (typeof rootScripts?.["db:migrate"] !== "string" || !rootScripts["db:migrate"].includes("drizzle-kit generate")) {
    errors.push("The root db:migrate command must own Drizzle Kit generation.");
  }
  if (typeof rootScripts?.["db:deploy"] !== "string" || !rootScripts["db:deploy"].includes("drizzle-kit migrate")) {
    errors.push("The root db:deploy command must own Drizzle Kit migration execution.");
  }
  if (!Array.isArray(appManifests) || appManifests.length !== 2) {
    errors.push("Exactly the SSO and Calendar app manifests must be supplied for migration-authority validation.");
  }
  const expectedApps = new Set(["apps/sso", "apps/calendar"]);
  for (const app of Array.isArray(appManifests) ? appManifests : []) {
    if (!expectedApps.has(app?.path)) {
      errors.push("Unexpected app manifest in Drizzle authority validation: " + String(app?.path));
      continue;
    }
    const dependencies = {
      ...app.manifest?.dependencies,
      ...app.manifest?.devDependencies,
      ...app.manifest?.optionalDependencies,
      ...app.manifest?.peerDependencies,
    };
    if (Object.hasOwn(dependencies, "drizzle-kit")) {
      errors.push(app.path + " must not depend on a package-local drizzle-kit.");
    }
    const scripts = app.manifest?.scripts ?? {};
    for (const [name, command] of Object.entries(scripts)) {
      if (/migrat|drizzle-kit|db:(?:init|reset|deploy|migrate|push|generate)/i.test(name + " " + String(command))) {
        errors.push(app.path + " must not define an independent migration command: " + name + ".");
      }
    }
  }
  const requiredSchemaSources = [
    "./lib/db/schema/index.ts",
    "./apps/sso/db/schema/**/*.ts",
    "./apps/calendar/db/schema/**/*.ts",
  ];
  if (!Array.isArray(schemaSources) || schemaSources.length === 0) {
    errors.push("The canonical Drizzle config must declare schema discovery sources.");
  }
  for (const requiredSource of requiredSchemaSources) {
    if (!Array.isArray(schemaSources) || !schemaSources.includes(requiredSource)) {
      errors.push("The canonical Drizzle config must discover schema source " + requiredSource + ".");
    }
  }
  return errors;
}

export function validateAppDatabaseImports(importEdges) {
  if (!Array.isArray(importEdges)) return ["App database import inventory must be an array."];
  const errors = [];
  for (const edge of importEdges) {
    const ownerMatch = /^(apps\/(sso|calendar))\//.exec(edge?.from ?? "");
    if (!ownerMatch) continue;
    const ownerRoot = ownerMatch[1];
    const ownerApp = ownerMatch[2];
    const specifier = typeof edge?.specifier === "string" ? edge.specifier : "";
    const resolvedPath = typeof edge?.resolvedPath === "string" ? edge.resolvedPath.replaceAll("\\", "/") : "";
    if (
      /^@\/lib\/db(?:\/|$)/.test(specifier) ||
      /^lib\/db(?:\/|$)/.test(specifier) ||
      /^lib\/db(?:\/|$)/.test(resolvedPath)
    ) {
      errors.push(ownerRoot + " must not import the root aggregate Drizzle client/schema: " + specifier + ".");
    }
    const targetMatch = /^(?:\.\/)?apps\/(sso|calendar)\//.exec(resolvedPath);
    if (targetMatch && targetMatch[1] !== ownerApp) {
      errors.push(ownerRoot + " must not import private database/source files from apps/" + targetMatch[1] + ".");
    }
  }
  return errors;
}


export function validateCanonicalSchemaOwnership({
  rootAuthSecuritySource,
  rootSchemaIndexSource,
  ssoAuthAuditEventSource,
  ssoSchemaIndexSource,
  rootCompatibilityAdapterSource,
} = {}) {
  const sources = [
    rootAuthSecuritySource,
    rootSchemaIndexSource,
    ssoAuthAuditEventSource,
    ssoSchemaIndexSource,
    rootCompatibilityAdapterSource,
  ];
  if (!sources.every((source) => typeof source === "string")) {
    return ["Canonical AuthAuditEvent schema ownership requires all five source files."];
  }

  const declarationPattern = /pgTable\s*\(\s*["']AuthAuditEvent["']/g;
  const rootDeclarations = [...rootAuthSecuritySource.matchAll(declarationPattern)];
  const ssoDeclarations = [...ssoAuthAuditEventSource.matchAll(declarationPattern)];
  const errors = [];

  if (rootDeclarations.length !== 0) {
    errors.push("The root auth-security schema must not declare AuthAuditEvent; SSO is its sole schema owner.");
  }
  if (ssoDeclarations.length !== 1) {
    errors.push("The SSO-owned schema must contain exactly one AuthAuditEvent table declaration.");
  }
  const rootPublicExport = /export\s*\{\s*authAuditEvent\s*,\s*authRateLimit\s*\}\s*from\s*["']@carve-time\/sso\/db-schema["']/;
  const compatibilityPublicExport = /export\s*\{\s*authAuditEvent\s*\}\s*from\s*["']@carve-time\/sso\/db-schema["']/;
  if (!rootPublicExport.test(rootSchemaIndexSource)) {
    errors.push("The root aggregate schema must re-export AuthAuditEvent and AuthRateLimit through @carve-time/sso/db-schema.");
  }
  if (!compatibilityPublicExport.test(rootCompatibilityAdapterSource)) {
    errors.push("The root AuthAuditEvent compatibility adapter must use @carve-time/sso/db-schema.");
  }
  if (
    !/import\s*\{\s*authAuditEvent\s*\}\s*from\s*["']\.\/auth-audit-event["']/.test(ssoSchemaIndexSource) ||
    !/import\s*\{\s*authRateLimit\s*\}\s*from\s*["']\.\/auth-rate-limit["']/.test(ssoSchemaIndexSource) ||
    !/ssoSchema\s*=\s*\{[^}]*\bauthAuditEvent\b[^}]*\bauthRateLimit\b[^}]*\}/.test(ssoSchemaIndexSource)
  ) {
    errors.push("The SSO runtime schema projection must include its canonical AuthAuditEvent and AuthRateLimit declarations.");
  }
  return errors;
}


export function validateSsoPublicSchemaExport(manifest) {
  const entry = manifest?.exports?.["./db-schema"];
  const target = "./db/schema/index.ts";
  if (entry?.types !== target || entry?.import !== target || entry?.require !== target) {
    return ["The SSO public db-schema export must resolve the canonical schema index for types, ESM import and CommonJS require."];
  }
  return [];
}
