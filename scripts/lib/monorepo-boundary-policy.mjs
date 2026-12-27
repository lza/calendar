import path from "node:path";
import ts from "typescript";

const IGNORED_DIRECTORIES = new Set([".git", ".next", "node_modules", "dist", "build", "coverage", "artifacts"]);
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const SERVER_ONLY_IMPORTS = new Set([
  "server-only", "pg", "pg-native", "drizzle-orm", "drizzle-orm/node-postgres",
  "@prisma/client", "better-sqlite3", "mysql2", "sqlite3",
  "fs", "fs/promises", "node:fs", "node:fs/promises", "node:crypto",
  "node:child_process", "node:net", "node:tls", "node:worker_threads",
]);
const GLOBAL_PATHS = [
  "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json",
  "tsconfig.base.json", ".github/", "docs/architecture/", "scripts/lib/",
  "scripts/check-monorepo-boundaries.mjs", "scripts/lib/monorepo-boundary-policy.mjs",
];

const normalize = value => value.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/$/, "");
const inside = (file, root) => root === "." || file === root || file.startsWith(root + "/");
const packageKind = root => {
  if (root === ".") return "root";
  if (root.startsWith("apps/")) return "app";
  if (root === "packages/sso-contracts" || root.endsWith("/sso-contracts") || root.endsWith("/contracts")) return "contracts";
  if (root === "packages/sso-sdk" || root.endsWith("/sso-sdk") || root.endsWith("/sdk")) return "sdk";
  if (root === "packages/config" || root.endsWith("/config")) return "config";
  return "package";
};

export function validatePackageGraph(manifests) {
  const errors = [];
  if (!Array.isArray(manifests) || manifests.length === 0) return ["At least the root package manifest is required."];
  const packages = manifests.map(item => ({
    path: normalize(item.path || "."),
    manifest: item.manifest,
  }));
  if (!packages.some(item => item.path === ".")) errors.push("The root package manifest is missing.");
  const names = new Map();
  for (const item of packages) {
    const name = item.manifest?.name;
    if (typeof name !== "string" || name.trim() === "") {
      errors.push("Package at " + item.path + " must declare a non-empty name.");
    } else if (names.has(name)) {
      errors.push("Duplicate package name " + name + " at " + item.path + " and " + names.get(name) + ".");
    } else {
      names.set(name, item.path);
    }
  }
  const edges = new Map(packages.map(item => [item.path, []]));
  for (const item of packages) {
    const manifest = item.manifest ?? {};
    const dependencies = Object.assign({}, manifest.dependencies, manifest.devDependencies, manifest.optionalDependencies, manifest.peerDependencies);
    for (const [name, version] of Object.entries(dependencies)) {
      if (typeof version !== "string") {
        errors.push("Dependency " + name + " in " + item.path + " must use a string version.");
        continue;
      }
      if (version.startsWith("workspace:")) {
        if (!names.has(name)) {
          errors.push("Unknown workspace dependency " + name + " in " + item.path + ".");
          continue;
        }
        const target = names.get(name);
        edges.get(item.path).push(target);
        const sourceKind = packageKind(item.path);
        const targetKind = packageKind(target);
        if (sourceKind === "app" && targetKind === "app") errors.push("App-to-app dependency is forbidden: " + item.path + " -> " + target + ".");
        if ((sourceKind === "contracts" || sourceKind === "sdk" || sourceKind === "config") && targetKind === "app") {
          errors.push("Shared package " + item.path + " must not depend on app " + target + ".");
        }
        if (sourceKind === "sdk" && targetKind !== "contracts") errors.push("SDK package " + item.path + " may depend only on contracts, not " + target + ".");
        if (sourceKind === "contracts") errors.push("Contracts package " + item.path + " must remain dependency-free, found " + target + ".");
      } else if (names.has(name) && item.path !== names.get(name)) {
        errors.push("Workspace package " + name + " in " + item.path + " must use the workspace: protocol.");
      }
    }
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(node, chain) {
    if (visiting.has(node)) {
      errors.push("Workspace dependency cycle: " + [...chain, node].join(" -> ") + ".");
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    for (const target of edges.get(node) ?? []) visit(target, [...chain, node]);
    visiting.delete(node);
    visited.add(node);
  }
  for (const node of edges.keys()) visit(node, []);
  return errors;
}

export function extractModuleSpecifiers(sourceText, fileName = "source.ts") {
  const scriptKind = /\.tsx$/.test(fileName) ? ts.ScriptKind.TSX :
    /\.jsx$/.test(fileName) ? ts.ScriptKind.JSX :
    /\.(?:js|mjs|cjs)$/.test(fileName) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
  const specifiers = [];
  function add(node) {
    if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) specifiers.push(node.text);
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) add(node.moduleSpecifier);
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length === 1) add(node.arguments[0]);
      if (ts.isIdentifier(node.expression) && node.expression.text === "require" && node.arguments.length === 1) add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return [...new Set(specifiers)];
}

function resolveAlias(specifier, aliases) {
  for (const [pattern, targets] of Object.entries(aliases ?? {})) {
    const star = pattern.indexOf("*");
    const prefix = star < 0 ? pattern : pattern.slice(0, star);
    const suffix = star < 0 ? "" : pattern.slice(star + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
    const middle = specifier.slice(prefix.length, specifier.length - suffix.length);
    const target = Array.isArray(targets) ? targets[0] : targets;
    if (typeof target === "string") return normalize(target.replace("*", middle));
  }
  return null;
}

function resolveLocalSpecifier(file, specifier, aliases) {
  if (specifier.startsWith(".")) return normalize(path.posix.join(path.posix.dirname(file), specifier));
  if (specifier.startsWith("@/")) return normalize(specifier.slice(2));
  return resolveAlias(specifier, aliases);
}

function findOwner(file, packages) {
  return [...packages].sort((a, b) => b.path.length - a.path.length).find(item => inside(file, item.path)) ?? null;
}

function isClientEntry(file) {
  const source = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true,
    file.path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  return source.statements.some(statement =>
    ts.isExpressionStatement(statement) &&
    ts.isStringLiteral(statement.expression) &&
    statement.expression.text === "use client",
  ) || file.browserEntry === true;
}

function isServerOnlySpecifier(specifier) {
  if (SERVER_ONLY_IMPORTS.has(specifier)) return true;
  if (/^(?:node:)?(?:fs|path|os|child_process|net|tls|worker_threads)(?:\/|$)/.test(specifier)) return true;
  if (/^(?:pg|drizzle-orm|@prisma\/client)(?:\/|$)/.test(specifier)) return true;
  return /(?:^|\/)(?:server-only|server|secrets?|private-config|db)(?:\/|$)/i.test(specifier);
}

export function validateSourceBoundaries({ files, packages, aliases = {} }) {
  const errors = [];
  const normalizedFiles = files.map(file => ({ ...file, path: normalize(file.path) }));
  const fileMap = new Map(normalizedFiles.map(file => [file.path, file]));
  const packageList = packages.map(item => ({ ...item, path: normalize(item.path || ".") }));
  const packageByName = new Map(packageList.filter(item => item.manifest?.name).map(item => [item.manifest.name, item]));
  const edges = new Map(normalizedFiles.map(file => [file.path, []]));
  for (const file of normalizedFiles) {
    const sourceOwner = findOwner(file.path, packageList);
    for (const specifier of extractModuleSpecifiers(file.content, file.path)) {
      const packageName = [...packageByName.keys()].sort((a, b) => b.length - a.length)
        .find(name => specifier === name || specifier.startsWith(name + "/"));
      let targetOwner = packageName ? packageByName.get(packageName) : null;
      const localTarget = resolveLocalSpecifier(file.path, specifier, aliases);
      if (!targetOwner && localTarget !== null) {
        const javascriptSuffix = /\.(?:js|jsx|mjs|cjs)$/.test(localTarget);
        const extensionless = javascriptSuffix ? localTarget.replace(/\.(?:js|jsx|mjs|cjs)$/, "") : localTarget;
        const candidates = [
          localTarget,
          ...SOURCE_EXTENSIONS.map(ext => localTarget + ext),
          ...SOURCE_EXTENSIONS.map(ext => localTarget + "/index" + ext),
          ...(javascriptSuffix ? [...SOURCE_EXTENSIONS.map(ext => extensionless + ext), ...SOURCE_EXTENSIONS.map(ext => extensionless + "/index" + ext)] : []),
        ];
        const targetFile = candidates.find(candidate => fileMap.has(candidate));
        if (targetFile) {
          edges.get(file.path).push(targetFile);
          targetOwner = findOwner(targetFile, packageList);
        } else {
          targetOwner = findOwner(localTarget, packageList);
        }
      }
      if (sourceOwner && targetOwner && sourceOwner.path !== targetOwner.path) {
        const sourceKind = packageKind(sourceOwner.path);
        const targetKind = packageKind(targetOwner.path);
        if (sourceKind === "app" && targetKind === "app") errors.push("Cross-app source import is forbidden: " + file.path + " -> " + specifier + ".");
        if ((sourceKind === "contracts" || sourceKind === "sdk" || sourceKind === "config") && targetKind === "app") {
          errors.push("Shared package " + sourceOwner.path + " must not import app source " + targetOwner.path + ": " + file.path + ".");
        }
        if (localTarget !== null) errors.push("Cross-package relative/alias import is forbidden; use an approved package contract: " + file.path + " -> " + specifier + ".");
      }
      if (isClientEntry(file) && isServerOnlySpecifier(specifier)) {
        errors.push("Browser entry imports server-only module " + specifier + ": " + file.path + ".");
      }
    }
  }
  const visited = new Set();
  const queue = normalizedFiles.filter(isClientEntry).map(file => file.path);
  while (queue.length > 0) {
    const current = queue.shift();
    if (visited.has(current)) continue;
    visited.add(current);
    const file = fileMap.get(current);
    for (const specifier of extractModuleSpecifiers(file.content, file.path)) {
      if (isServerOnlySpecifier(specifier)) {
        errors.push("Browser dependency graph reaches server-only module " + specifier + ": " + current + ".");
      }
    }
    for (const target of edges.get(current)) queue.push(target);
  }
  return [...new Set(errors)];
}

export function calculateChangeImpact({ changedPaths, packages, globalPaths = GLOBAL_PATHS }) {
  const errors = [];
  const normalizedChanges = [...new Set(changedPaths.map(normalize).filter(Boolean))];
  const normalizedPackages = packages.map(item => ({ ...item, path: normalize(item.path || ".") }));
  if (normalizedPackages.length === 0) return { requiredPackages: [], errors: ["No package ownership metadata is available."] };
  const required = new Set();
  const globalChange = normalizedChanges.some(file =>
    globalPaths.some(pattern => pattern.endsWith("/") ? file.startsWith(pattern) : file === pattern),
  );
  if (globalChange) for (const item of normalizedPackages) required.add(item.manifest.name);
  for (const file of normalizedChanges) {
    if (globalPaths.some(pattern => pattern.endsWith("/") ? file.startsWith(pattern) : file === pattern)) continue;
    const owner = findOwner(file, normalizedPackages);
    if (!owner) errors.push("Changed path has no package owner: " + file + ".");
    else required.add(owner.manifest.name);
  }
  const reverse = new Map(normalizedPackages.map(item => [item.manifest.name, []]));
  for (const item of normalizedPackages) {
    const deps = Object.assign({}, item.manifest.dependencies, item.manifest.devDependencies, item.manifest.optionalDependencies, item.manifest.peerDependencies);
    for (const [name, version] of Object.entries(deps)) {
      if (typeof version === "string" && version.startsWith("workspace:") && reverse.has(name)) reverse.get(name).push(item.manifest.name);
    }
  }
  const queue = [...required];
  while (queue.length) {
    const current = queue.shift();
    for (const consumer of reverse.get(current) ?? []) {
      if (!required.has(consumer)) {
        required.add(consumer);
        queue.push(consumer);
      }
    }
  }
  return { requiredPackages: [...required].sort(), errors };
}

export function validateRequiredJobCoverage({ requiredPackages, packages, jobOwners, observedJobs }) {
  const errors = [];
  const known = new Set(packages.map(item => item.manifest.name));
  const observed = new Set(observedJobs);
  const requiredJobs = new Set();
  for (const name of requiredPackages) {
    if (!known.has(name)) {
      errors.push("Required package is unknown: " + name + ".");
      continue;
    }
    const owners = jobOwners[name];
    if (!Array.isArray(owners) || owners.length === 0) {
      errors.push("Required package has no CI job owner: " + name + ".");
      continue;
    }
    for (const job of owners) {
      requiredJobs.add(job);
      if (!observed.has(job)) errors.push("Required CI job was not selected: " + job + " (package " + name + ").");
    }
  }
  return { requiredJobs: [...requiredJobs].sort(), errors };
}

export function isIgnoredDirectory(name) {
  return IGNORED_DIRECTORIES.has(name);
}

export function sourceExtensions() {
  return [...SOURCE_EXTENSIONS];
}

export function globalChangePaths() {
  return [...GLOBAL_PATHS];
}


export { packageKind, resolveAlias, resolveLocalSpecifier, findOwner, isClientEntry, isServerOnlySpecifier, inside };
